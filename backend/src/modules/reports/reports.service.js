// Figures for the dashboards, Revenue and Clients pages.
//
// Definitions (used everywhere):
//   Revenue  = total charge of bookings BEFORE GST (freight + fuel + docket +
//              handling + ODA). GST is collected for the government, not income.
//   Expenses = rows in the expenses table.
//   Profit   = revenue - expenses (negative = loss).
//   Cancelled bookings are never counted.
import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { pendingCounts } from '../operations/operations.service.js';
import { pendingCount as importPending } from '../imports/imports.service.js';
import { deleteRequestCount } from '../acb/acb.service.js';
import { isoDate, num, parseMonth, shiftMonth, todayIST } from '../../lib/period.js';

const { sql, empty, raw } = Prisma;

// "AND <column> = id" when a branch is chosen
const andBranch = (branchId, column) => (branchId ? sql`AND ${raw(column)} = ${branchId}` : empty);
const range = (column, m) => sql`${raw(column)} >= ${isoDate(m.from)}::date AND ${raw(column)} < ${isoDate(m.to)}::date`;
const NOT_CANCELLED = raw(`current_status <> 'CANCELLED'`);

const money = (v) => Math.round(num(v) * 100) / 100;

function withProfit(row) {
  const revenue = money(row.revenue);
  const expenses = money(row.expenses);
  return { ...row, revenue, expenses, profit: money(revenue - expenses) };
}

// Day-by-day revenue / expenses for one month
async function dailySeries(m, branchId) {
  const rows = await prisma.$queryRaw`
    WITH days AS (
      SELECT generate_series(${isoDate(m.from)}::date, ${isoDate(m.to)}::date - 1, interval '1 day')::date AS d
    ), bk AS (
      SELECT booking_date AS d, COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels, SUM(total_charge) AS revenue
      FROM bookings WHERE ${range('booking_date', m)} AND ${NOT_CANCELLED} ${andBranch(branchId, 'branch_id')}
      GROUP BY 1
    ), ex AS (
      SELECT expense_date AS d, SUM(amount) AS expenses
      FROM expenses WHERE ${range('expense_date', m)} ${andBranch(branchId, 'branch_id')}
      GROUP BY 1
    )
    SELECT to_char(days.d, 'YYYY-MM-DD') AS date,
           COALESCE(bk.bookings, 0) AS bookings, COALESCE(bk.parcels, 0) AS parcels,
           COALESCE(bk.revenue, 0) AS revenue, COALESCE(ex.expenses, 0) AS expenses
    FROM days LEFT JOIN bk USING (d) LEFT JOIN ex USING (d)
    ORDER BY days.d`;
  return rows.map(withProfit);
}

// Month-by-month for the 12 months ending with month m
async function monthlySeries(m, branchId, partyId = null) {
  const start = parseMonth(shiftMonth(m.month, 11));
  const span = { from: start.from, to: m.to };
  const party = partyId ? sql`AND party_id = ${partyId}` : empty;
  const rows = await prisma.$queryRaw`
    WITH months AS (
      SELECT generate_series(${isoDate(start.from)}::date, ${isoDate(m.from)}::date, interval '1 month')::date AS d
    ), bk AS (
      SELECT date_trunc('month', booking_date)::date AS d, COUNT(*)::int AS bookings,
             COALESCE(SUM(total_boxes), 0)::int AS parcels, SUM(total_charge) AS revenue, SUM(grand_total) AS billed
      FROM bookings WHERE ${range('booking_date', span)} AND ${NOT_CANCELLED} ${andBranch(branchId, 'branch_id')} ${party}
      GROUP BY 1
    ), ex AS (
      SELECT date_trunc('month', expense_date)::date AS d, SUM(amount) AS expenses
      FROM expenses WHERE ${range('expense_date', span)} ${andBranch(branchId, 'branch_id')}
      GROUP BY 1
    )
    SELECT to_char(months.d, 'YYYY-MM') AS month,
           COALESCE(bk.bookings, 0) AS bookings, COALESCE(bk.parcels, 0) AS parcels,
           COALESCE(bk.revenue, 0) AS revenue, COALESCE(bk.billed, 0) AS billed,
           ${partyId ? sql`0` : sql`COALESCE(ex.expenses, 0)`} AS expenses
    FROM months LEFT JOIN bk USING (d) LEFT JOIN ex USING (d)
    ORDER BY months.d`;
  return rows.map((r) => ({ ...withProfit(r), billed: money(r.billed) }));
}

// One row per branch for month m (branchId = only that branch)
export async function branchBreakdown(m, branchId = null) {
  const rows = await prisma.$queryRaw`
    SELECT br.id, br.name, br.code, br.city, br.state, br.is_hub AS "isHub", br.is_active AS "isActive",
           COALESCE(bk.bookings, 0) AS bookings, COALESCE(bk.parcels, 0) AS parcels,
           COALESCE(bk.revenue, 0) AS revenue, COALESCE(bk.cash, 0) AS cash, COALESCE(bk.to_pay, 0) AS "toPay",
           COALESCE(bk.account, 0) AS account, COALESCE(bk.gst, 0) AS gst,
           COALESCE(ex.expenses, 0) AS expenses,
           (SELECT COUNT(*)::int FROM parties p WHERE p.branch_id = br.id AND p.is_active) AS clients
    FROM branches br
    LEFT JOIN (
      SELECT branch_id, COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels,
             SUM(total_charge) AS revenue,
             SUM(total_charge) FILTER (WHERE booking_type = 'CASH' AND NOT to_pay) AS cash,
             SUM(total_charge) FILTER (WHERE booking_type = 'CASH' AND to_pay) AS to_pay,
             SUM(total_charge) FILTER (WHERE booking_type = 'ACCOUNT') AS account,
             SUM(gst_amount) AS gst
      FROM bookings WHERE ${range('booking_date', m)} AND ${NOT_CANCELLED}
      GROUP BY branch_id
    ) bk ON bk.branch_id = br.id
    LEFT JOIN (
      SELECT branch_id, SUM(amount) AS expenses FROM expenses WHERE ${range('expense_date', m)} GROUP BY branch_id
    ) ex ON ex.branch_id = br.id
    WHERE (br.is_active OR bk.bookings > 0 OR ex.expenses > 0) ${andBranch(branchId, 'br.id')}
    ORDER BY br.is_hub DESC, COALESCE(bk.revenue, 0) DESC, br.name`;
  return rows.map((r) => ({
    ...withProfit(r),
    cash: money(r.cash),
    toPay: money(r.toPay),
    account: money(r.account),
    gst: money(r.gst),
  }));
}

// Expenses not linked to a branch (head office / company-wide)
async function headOfficeExpenses(m) {
  const [r] = await prisma.$queryRaw`
    SELECT COALESCE(SUM(amount), 0) AS amount FROM expenses WHERE branch_id IS NULL AND ${range('expense_date', m)}`;
  return money(r.amount);
}

function sumBranches(rows, headOffice = 0) {
  const t = { bookings: 0, parcels: 0, revenue: 0, cash: 0, toPay: 0, account: 0, gst: 0, expenses: headOffice };
  for (const r of rows) for (const k of Object.keys(t)) t[k] += num(r[k]);
  for (const k of Object.keys(t)) t[k] = money(t[k]);
  return { ...t, profit: money(t.revenue - t.expenses) };
}

// Dashboard: KPIs, daily and monthly profit/loss, branch-wise, top clients
export async function overview(month, branchId) {
  const m = parseMonth(month);
  const prev = parseMonth(shiftMonth(m.month, 1));
  const today = todayIST();
  const clientBranch = andBranch(branchId, 'p.branch_id');

  const [daily, monthly, branches, prevBranches, headOffice, prevHeadOffice, todayRow, statusRows, topClients, categories, counts, pending, recent] =
    await Promise.all([
      dailySeries(m, branchId),
      monthlySeries(m, branchId),
      branchBreakdown(m, branchId),
      branchBreakdown(prev, branchId),
      branchId ? 0 : headOfficeExpenses(m),
      branchId ? 0 : headOfficeExpenses(prev),
      prisma.$queryRaw`
        SELECT COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels, COALESCE(SUM(total_charge), 0) AS revenue
        FROM bookings WHERE booking_date = ${today}::date AND ${NOT_CANCELLED} ${andBranch(branchId, 'branch_id')}`,
      prisma.$queryRaw`
        SELECT current_status::text AS status, COUNT(*)::int AS count
        FROM bookings WHERE ${range('booking_date', m)} ${andBranch(branchId, 'branch_id')} GROUP BY 1`,
      prisma.$queryRaw`
        SELECT p.id, p.name, br.name AS branch, COUNT(*)::int AS bookings, COALESCE(SUM(b.total_boxes), 0)::int AS parcels,
               SUM(b.total_charge) AS revenue, SUM(b.grand_total) AS billed
        FROM bookings b JOIN parties p ON p.id = b.party_id JOIN branches br ON br.id = p.branch_id
        WHERE ${range('b.booking_date', m)} AND b.current_status <> 'CANCELLED' ${clientBranch}
        GROUP BY p.id, p.name, br.name ORDER BY revenue DESC LIMIT 6`,
      prisma.$queryRaw`
        SELECT category, SUM(amount) AS amount FROM expenses
        WHERE ${range('expense_date', m)} ${andBranch(branchId, 'branch_id')}
        GROUP BY category ORDER BY amount DESC`,
      prisma.$queryRaw`
        SELECT (SELECT COUNT(*)::int FROM parties p WHERE p.is_active ${clientBranch}) AS clients,
               (SELECT COUNT(*)::int FROM branches WHERE is_active) AS branches`,
      Promise.all([pendingCounts(branchId), importPending(branchId), deleteRequestCount(branchId)]).then(([p, imports, billDeletes]) => ({ ...p, imports, ...(billDeletes ? { billDeletes } : {}) })),
      prisma.booking.findMany({
        where: { ...(branchId ? { branchId } : {}) },
        orderBy: { id: 'desc' },
        take: 8,
        select: {
          id: true,
          docketNumber: true,
          bookingDate: true,
          bookingType: true,
          destCity: true,
          destState: true,
          totalBoxes: true,
          totalCharge: true,
          toPay: true,
          currentStatus: true,
          senderName: true,
          branch: { select: { code: true } },
          party: { select: { id: true, name: true } },
        },
      }),
    ]);

  const month_ = sumBranches(branches, headOffice);
  const prev_ = sumBranches(prevBranches, prevHeadOffice);
  return {
    month: m.month,
    today: { date: today, bookings: todayRow[0].bookings, parcels: todayRow[0].parcels, revenue: money(todayRow[0].revenue) },
    totals: { ...month_, headOfficeExpenses: headOffice },
    previous: { month: prev.month, revenue: prev_.revenue, expenses: prev_.expenses, profit: prev_.profit, bookings: prev_.bookings },
    daily,
    monthly,
    branches,
    status: Object.fromEntries(statusRows.map((r) => [r.status, r.count])),
    topClients: topClients.map((r) => ({ ...r, revenue: money(r.revenue), billed: money(r.billed) })),
    expenseCategories: categories.map((r) => ({ category: r.category, amount: money(r.amount) })),
    counts: counts[0],
    pending, // DRS / POD / imported bookings still to do now, not only this month
    recent,
  };
}

// Revenue page: every branch this month vs last month, and the grand total
export async function revenue(month, branchId) {
  const m = parseMonth(month);
  const prev = parseMonth(shiftMonth(m.month, 1));
  const [branches, prevBranches, headOffice, monthly] = await Promise.all([
    branchBreakdown(m, branchId),
    branchBreakdown(prev, branchId),
    branchId ? 0 : headOfficeExpenses(m),
    monthlySeries(m, branchId),
  ]);
  const prevById = Object.fromEntries(prevBranches.map((b) => [b.id, b]));
  return {
    month: m.month,
    previousMonth: prev.month,
    branches: branches.map((b) => ({ ...b, previousRevenue: prevById[b.id]?.revenue ?? 0 })),
    headOfficeExpenses: headOffice,
    totals: sumBranches(branches, headOffice),
    previousTotals: sumBranches(prevBranches, branchId ? 0 : await headOfficeExpenses(prev)),
    monthly,
  };
}

// Clients page: every client with this month's and all-time figures
export async function clients(month, branchId, q = '') {
  const m = parseMonth(month);
  const search = q ? sql`AND (p.name ILIKE ${`%${q}%`} OR p.phone ILIKE ${`%${q}%`} OR p.gst_number ILIKE ${`%${q}%`})` : empty;
  const [rows, branchTabs] = await Promise.all([
    prisma.$queryRaw`
      SELECT p.id, p.name, p.contact_person AS "contactPerson", p.phone, p.gst_number AS "gstNumber", p.city,
             p.is_active AS "isActive", br.id AS "branchId", br.name AS "branchName", br.code AS "branchCode",
             u.username AS login,
             COALESCE(mb.bookings, 0) AS "monthBookings", COALESCE(mb.parcels, 0) AS "monthParcels",
             COALESCE(mb.weight, 0) AS "monthWeight", COALESCE(mb.revenue, 0) AS "monthRevenue",
             COALESCE(mb.billed, 0) AS "monthBilled",
             COALESCE(ab.bookings, 0) AS "totalBookings", COALESCE(ab.billed, 0) AS "totalBilled",
             to_char(ab.last_date, 'YYYY-MM-DD') AS "lastBooking"
      FROM parties p
      JOIN branches br ON br.id = p.branch_id
      LEFT JOIN users u ON u.party_id = p.id
      LEFT JOIN (
        SELECT party_id, COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels,
               SUM(chargeable_weight) AS weight, SUM(total_charge) AS revenue, SUM(grand_total) AS billed
        FROM bookings WHERE party_id IS NOT NULL AND ${range('booking_date', m)} AND ${NOT_CANCELLED}
        GROUP BY party_id
      ) mb ON mb.party_id = p.id
      LEFT JOIN (
        SELECT party_id, COUNT(*)::int AS bookings, SUM(grand_total) AS billed, MAX(booking_date) AS last_date
        FROM bookings WHERE party_id IS NOT NULL AND ${NOT_CANCELLED}
        GROUP BY party_id
      ) ab ON ab.party_id = p.id
      WHERE TRUE ${andBranch(branchId, 'p.branch_id')} ${search}
      ORDER BY p.is_active DESC, COALESCE(mb.revenue, 0) DESC, p.name`,
    prisma.$queryRaw`
      SELECT br.id, br.name, br.code, br.is_hub AS "isHub", COUNT(p.id)::int AS clients
      FROM branches br LEFT JOIN parties p ON p.branch_id = br.id
      WHERE br.is_active OR p.id IS NOT NULL
      GROUP BY br.id ORDER BY br.is_hub DESC, br.name`,
  ]);
  const list = rows.map((r) => ({
    ...r,
    monthWeight: money(r.monthWeight),
    monthRevenue: money(r.monthRevenue),
    monthBilled: money(r.monthBilled),
    totalBilled: money(r.totalBilled),
  }));
  const totals = list.reduce(
    (t, r) => ({
      clients: t.clients + 1,
      active: t.active + (r.isActive ? 1 : 0),
      monthBookings: t.monthBookings + r.monthBookings,
      monthParcels: t.monthParcels + r.monthParcels,
      monthRevenue: money(t.monthRevenue + r.monthRevenue),
      monthBilled: money(t.monthBilled + r.monthBilled),
    }),
    { clients: 0, active: 0, monthBookings: 0, monthParcels: 0, monthRevenue: 0, monthBilled: 0 },
  );
  return { month: m.month, clients: list, totals, branches: branchTabs };
}

// One client's month: every booking + totals, 12-month history, destinations
export async function partyHistory(party, month) {
  const m = parseMonth(month);
  const [bookings, monthly, allTime, destinations] = await Promise.all([
    prisma.booking.findMany({
      where: { partyId: party.id, bookingDate: { gte: m.from, lt: m.to } },
      orderBy: [{ bookingDate: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        docketNumber: true,
        bookingDate: true,
        senderName: true,
        receiverName: true,
        destCity: true,
        destState: true,
        invoiceNumber: true,
        bookingType: true,
        totalBoxes: true,
        actualWeight: true,
        chargeableWeight: true,
        freightCharge: true,
        fuelCharge: true,
        docketCharge: true,
        handlingCharge: true,
        odaCharge: true,
        totalCharge: true,
        gstAmount: true,
        grandTotal: true,
        currentStatus: true,
        branch: { select: { code: true, name: true } },
        _count: { select: { ewayBills: true } },
      },
    }),
    monthlySeries(m, null, party.id),
    prisma.$queryRaw`
      SELECT COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels,
             COALESCE(SUM(grand_total), 0) AS billed, to_char(MIN(booking_date), 'YYYY-MM-DD') AS "firstBooking"
      FROM bookings WHERE party_id = ${party.id} AND ${NOT_CANCELLED}`,
    prisma.$queryRaw`
      SELECT dest_state AS state, COUNT(*)::int AS bookings, COALESCE(SUM(total_boxes), 0)::int AS parcels, SUM(grand_total) AS billed
      FROM bookings WHERE party_id = ${party.id} AND ${range('booking_date', m)} AND ${NOT_CANCELLED}
      GROUP BY dest_state ORDER BY billed DESC`,
  ]);

  const counted = bookings.filter((b) => b.currentStatus !== 'CANCELLED');
  const sum = (k) => money(counted.reduce((s, b) => s + num(b[k]), 0));
  return {
    month: m.month,
    party,
    bookings,
    totals: {
      bookings: counted.length,
      parcels: counted.reduce((s, b) => s + b.totalBoxes, 0),
      weight: sum('chargeableWeight'),
      freight: sum('freightCharge'),
      fuel: sum('fuelCharge'),
      docket: sum('docketCharge'),
      handling: sum('handlingCharge'),
      oda: sum('odaCharge'),
      revenue: sum('totalCharge'),
      gst: sum('gstAmount'),
      billed: sum('grandTotal'),
      delivered: counted.filter((b) => b.currentStatus === 'DELIVERED').length,
    },
    monthly,
    allTime: { ...allTime[0], billed: money(allTime[0].billed) },
    destinations: destinations.map((d) => ({ ...d, billed: money(d.billed) })),
  };
}
