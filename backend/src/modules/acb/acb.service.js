// ACB = Account Client Bill: one client's account bookings between two dates, added up for a printed bill.
// Same money rules as the client history (cancelled bookings never counted). A generated bill is saved
// (account_bills) exactly as it was made; see generateBill.
import { prisma } from '../../db.js';
import { getBank } from '../settings/bank.service.js';
import { getStamp } from '../settings/stamp.service.js';
import { notesOf } from '../credit-notes/credit-notes.service.js';
import { Prisma } from '@prisma/client';
import { isoDate, num, parseDate, todayIST } from '../../lib/period.js';

const MAX_DOCKETS = 3000;
const CHARGES = { freight: 'freightCharge', fuel: 'fuelCharge', docket: 'docketCharge', handling: 'handlingCharge', oda: 'odaCharge', taxable: 'totalCharge', cgst: 'cgstAmount', sgst: 'sgstAmount', igst: 'igstAmount', gst: 'gstAmount', total: 'grandTotal' };

export class BillError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Same client + same dates = same number, so a bill printed again is never a "new" bill
export const billNumber = (partyId, from, to) => `ACB-${String(partyId).padStart(3, '0')}-${from.slice(2).replaceAll('-', '')}-${to.slice(2).replaceAll('-', '')}`;

// Database rows -> bill lines and totals (added in paise, so no rounding drift)
export function billLines(bookings) {
  const items = bookings.map((b, n) => ({
    sr: n + 1,
    id: b.id,
    docketNumber: b.docketNumber,
    date: isoDate(b.bookingDate),
    receiver: b.receiverName,
    city: b.destCity,
    state: b.destState,
    invoiceNumber: b.invoiceNumber || '',
    boxes: b.totalBoxes,
    weight: num(b.chargeableWeight),
    ...Object.fromEntries(Object.entries(CHARGES).map(([k, col]) => [k, num(b[col])])),
  }));
  const add = (k) => items.reduce((s, i) => s + Math.round(i[k] * 100), 0) / 100;
  const totals = { dockets: items.length, boxes: add('boxes'), weight: add('weight') };
  for (const k of Object.keys(CHARGES)) totals[k] = add(k);
  const rates = new Set(bookings.map((b) => num(b.gstRate)));
  return { items, totals, gstRate: rates.size === 1 ? [...rates][0] : null }; // null = different rates in one bill
}

const PARTY = { id: true, name: true, contactPerson: true, phone: true, email: true, gstNumber: true, address: true, city: true, state: true, branchId: true };
const nice = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const scope = (user) => (user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {});

function readDates({ from, to }) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new BillError('Enter From date and To date');
  if (a > b) throw new BillError('From date is after To date');
  return { a, b, from: isoDate(a), to: isoDate(b) };
}

async function findParty(partyId, user) {
  const party = Number.isInteger(partyId) && partyId > 0 ? await prisma.party.findFirst({ where: { id: partyId, ...scope(user) }, select: PARTY }) : null;
  if (!party) throw new BillError('Client not found', 404);
  return party;
}

// The date printed on the bill: chosen on the page (ACB → Automatic / Manual), empty = today.
// It cannot be before the bill's To date, nor after today.
export function readBillDate(raw, to, today = todayIST()) {
  const text = String(raw ?? '').trim();
  if (!text) return today;
  const d = parseDate(text);
  if (!d || isoDate(d) !== text) throw new BillError('Enter a valid bill date');
  if (text < to) throw new BillError('Bill date cannot be before the To date');
  if (text > today) throw new BillError('Bill date cannot be after today');
  return text;
}

// The bill as it is today (lines, totals, credit notes), without bank details and stamp
async function buildBill(party, { a, b, from, to }, billDate = todayIST()) {
  const [notes, bookings] = await Promise.all([notesOf(party.id, { gte: a, lte: b }), prisma.booking.findMany({
    where: { partyId: party.id, bookingType: 'ACCOUNT', bookingDate: { gte: a, lte: b }, currentStatus: { not: 'CANCELLED' } },
    orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }],
    take: MAX_DOCKETS + 1,
    select: {
      id: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, destState: true, invoiceNumber: true,
      totalBoxes: true, chargeableWeight: true, gstRate: true, ...Object.fromEntries(Object.values(CHARGES).map((c) => [c, true])),
    },
  })]);
  if (bookings.length > MAX_DOCKETS) throw new BillError(`More than ${MAX_DOCKETS} dockets in one bill. Choose a shorter date range.`);
  const { branchId: _b, ...details } = party;
  return { number: billNumber(party.id, from, to), date: billDate, from, to, party: details, ...withCredits(billLines(bookings), notes) };
}

// Live bill (not saved): only for a look before generating
export async function clientBill(partyId, dates, user) {
  const d = readDates(dates);
  const [party, bank, stamp] = await Promise.all([findParty(partyId, user), getBank(), getStamp()]);
  return { ...(await buildBill(party, d)), bank, stamp };
}

// ---------- Generated (saved) bills ----------
const BILL_LIST = {
  id: true, number: true, fromDate: true, toDate: true, billDate: true, dockets: true, total: true, net: true, createdAt: true,
  party: { select: { id: true, name: true } }, createdBy: { select: { name: true } },
  deleteRequestedAt: true, deleteReason: true, deleteRejectedAt: true, deleteRequestedBy: { select: { name: true } },
};
const BILL_INCLUDE = { party: { select: { id: true, name: true } }, createdBy: { select: { name: true } }, deleteRequestedBy: { select: { name: true } } };
const summary = (x) => ({
  id: x.id, number: x.number, from: isoDate(x.fromDate), to: isoDate(x.toDate), billDate: isoDate(x.billDate), dockets: x.dockets,
  total: num(x.total), net: num(x.net), createdAt: x.createdAt, party: x.party, by: x.createdBy?.name || '',
  deleteRequest: x.deleteRequestedAt ? { at: x.deleteRequestedAt, reason: x.deleteReason || '', by: x.deleteRequestedBy?.name || '' } : null,
  deleteRejectedAt: x.deleteRequestedAt ? null : x.deleteRejectedAt || null,
});

// The saved bill with today's bank details and stamp
async function shownBill(row) {
  const [bank, stamp] = await Promise.all([getBank(), getStamp()]);
  return { ...row.data, id: row.id, saved: summary(row), bank, stamp };
}

// Generate one client's bill: the same client + dates again = that bill; dates overlapping another bill = refused.
// -> { bill, existing }
export async function generateBill(partyId, dates, user) {
  const d = readDates(dates);
  if (d.to > todayIST()) throw new BillError('To date cannot be after today (later bookings could not be billed any more)');
  const billDate = readBillDate(dates.billDate, d.to);
  const party = await findParty(partyId, user);
  const same = await prisma.accountBill.findFirst({ where: { partyId: party.id, fromDate: d.a, toDate: d.b }, include: BILL_INCLUDE });
  if (same) return { bill: await shownBill(same), existing: true };
  const other = await prisma.accountBill.findFirst({ where: { partyId: party.id, fromDate: { lte: d.b }, toDate: { gte: d.a } }, select: BILL_LIST, orderBy: { fromDate: 'asc' } });
  if (other) {
    const s = summary(other);
    throw Object.assign(new BillError(`${party.name} already has bill ${s.number} for ${nice(s.from)} to ${nice(s.to)}, which overlaps these dates. Open that bill, or choose dates outside it.`, 409), { bill: s });
  }
  const data = await buildBill(party, d, billDate);
  if (!data.items.length) throw new BillError(`${party.name} has no account bookings from ${nice(d.from)} to ${nice(d.to)}`);
  try {
    const row = await prisma.accountBill.create({
      data: {
        number: data.number, partyId: party.id, branchId: party.branchId, fromDate: d.a, toDate: d.b, billDate: parseDate(data.date),
        dockets: data.totals.dockets, total: data.totals.total, net: data.totals.net, data, createdById: user.id,
      },
      include: BILL_INCLUDE,
    });
    return { bill: await shownBill(row), existing: false };
  } catch (err) {
    // two people pressed Generate together: the first one's bill
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return generateBill(partyId, dates, user);
    throw err;
  }
}

// Automatic: every client (of this login) with account bookings in the dates gets its bill
export async function generateAll(dates, user) {
  const d = readDates(dates);
  if (d.to > todayIST()) throw new BillError('To date cannot be after today (later bookings could not be billed any more)');
  const billDate = readBillDate(dates.billDate, d.to);
  const groups = await prisma.booking.groupBy({
    by: ['partyId'],
    where: { bookingType: 'ACCOUNT', partyId: { not: null }, bookingDate: { gte: d.a, lte: d.b }, currentStatus: { not: 'CANCELLED' }, party: scope(user) },
  });
  const parties = await prisma.party.findMany({ where: { id: { in: groups.map((g) => g.partyId) } }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  const results = [];
  for (const p of parties) {
    try {
      const { bill, existing } = await generateBill(p.id, { ...d, billDate }, user);
      results.push({ party: p, result: existing ? 'existing' : 'created', bill: bill.saved });
    } catch (err) {
      if (!(err instanceof BillError)) throw err;
      results.push({ party: p, result: 'skipped', reason: err.message, bill: err.bill || null });
    }
  }
  return { from: d.from, to: d.to, billDate, results };
}

// History: generated bills, newest first. query: q (client or bill no.), from / to (bill date), partyId, page
export async function listBills(query, user) {
  const where = { party: scope(user) };
  const q = String(query.q || '').trim().slice(0, 60);
  if (q) where.OR = [{ number: { contains: q, mode: 'insensitive' } }, { party: { name: { contains: q, mode: 'insensitive' } } }];
  const pid = Number(query.partyId);
  if (Number.isInteger(pid) && pid > 0) where.partyId = pid;
  const a = parseDate(query.from);
  const b = parseDate(query.to);
  if (a || b) where.billDate = { ...(a ? { gte: a } : {}), ...(b ? { lte: b } : {}) };
  if (query.requests === '1') where.deleteRequestedAt = { not: null };
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [count, rows, requests] = await Promise.all([
    prisma.accountBill.count({ where }),
    prisma.accountBill.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 50, take: 50, select: BILL_LIST }),
    prisma.accountBill.count({ where: { party: scope(user), deleteRequestedAt: { not: null } } }),
  ]);
  return { bills: rows.map(summary), count, page, pages: Math.max(1, Math.ceil(count / 50)), requests };
}

export async function savedBill(id, user) {
  const row = Number.isInteger(id) && id > 0
    ? await prisma.accountBill.findFirst({ where: { id, party: scope(user) }, include: BILL_INCLUDE })
    : null;
  if (!row) throw new BillError('Bill not found', 404);
  return shownBill(row);
}

// Many generated bills at once (Automatic -> print all), in the order of ids; bank details and stamp read once
export async function savedBills(ids, user) {
  const list = [...new Set(ids)].filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
  const [rows, bank, stamp] = await Promise.all([
    prisma.accountBill.findMany({ where: { id: { in: list }, party: scope(user) }, include: BILL_INCLUDE }),
    getBank(),
    getStamp(),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return list.filter((id) => byId.has(id)).map((id) => ({ ...byId.get(id).data, id, saved: summary(byId.get(id)), bank, stamp }));
}

// The generated bill of exactly this client and these dates, or null
export async function findBill(partyId, dates, user) {
  const d = readDates(dates);
  const row = await prisma.accountBill.findFirst({ where: { partyId, fromDate: d.a, toDate: d.b, party: scope(user) }, select: { id: true } });
  return row?.id ?? null;
}

// Only the admin deletes a bill (also = approving a branch's delete request); then those dates can be generated again
export async function deleteBill(id) {
  const { count } = await prisma.accountBill.deleteMany({ where: { id } });
  return count > 0;
}

// A branch login asks the admin to delete one of its bills (a reason is needed)
export async function requestDelete(id, reason, user) {
  const why = String(reason || '').trim().replace(/\s+/g, ' ');
  if (why.length < 3) throw new BillError('Write why this bill should be deleted');
  if (why.length > 300) throw new BillError('Reason: at most 300 characters');
  const bill = await prisma.accountBill.findFirst({ where: { id, party: scope(user) }, select: { id: true } });
  if (!bill) throw new BillError('Bill not found', 404);
  const { count } = await prisma.accountBill.updateMany({
    where: { id, deleteRequestedAt: null },
    data: { deleteRequestedAt: new Date(), deleteRequestedById: user.id, deleteReason: why, deleteRejectedAt: null },
  });
  if (!count) throw new BillError('Delete was already asked for this bill: waiting for the admin', 409);
  return savedBill(id, user);
}

// The admin rejects the request (the bill stays), or the branch takes its own request back
export async function dropRequest(id, user) {
  const where = { id, deleteRequestedAt: { not: null }, party: scope(user) };
  const { count } = await prisma.accountBill.updateMany({
    where,
    data: { deleteRequestedAt: null, deleteRequestedById: null, deleteReason: null, deleteRejectedAt: user.role === 'ADMIN' ? new Date() : null },
  });
  if (!count) throw new BillError('No delete request on this bill', 404);
  return savedBill(id, user);
}

// Dashboard: bills waiting for the admin's OK to be deleted (branchId = that branch's bills)
export const deleteRequestCount = (branchId) => prisma.accountBill.count({ where: { deleteRequestedAt: { not: null }, ...(branchId ? { branchId } : {}) } });

// Credit notes dated in the bill's period are taken off the grand total (after GST): net = what the client pays
export function withCredits(bill, notes) {
  const credits = notes.map((n) => ({ id: n.id, number: n.number, date: n.date, reason: n.reasonText, docket: n.docket?.number || '', amount: n.total, taxable: n.amount, gst: n.gst }));
  const credit = credits.reduce((s, c) => s + Math.round(c.amount * 100), 0);
  return { ...bill, credits, totals: { ...bill.totals, credit: credit / 100, net: (Math.round(bill.totals.total * 100) - credit) / 100 } };
}
