// Booking history: filter by month (or date range), branch, client, type,
// status and text; returns one page plus totals for the whole filter.
import { prisma } from '../../db.js';
import { num, parseDate, parseMonth, scopeBranchId } from '../../lib/period.js';

const PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 5000; // CSV export asks for everything at once
const TYPES = ['CASH', 'ACCOUNT'];
const STATUSES = ['BOOKED', 'OUTWARD', 'INWARD', 'OUT_FOR_DELIVERY', 'CROSSING', 'DELIVERY_FAILED', 'DELIVERED', 'CANCELLED'];

export function bookingWhere(query, user) {
  const where = {};
  const from = parseDate(query.from);
  const to = parseDate(query.to);
  if (from || to) {
    where.bookingDate = {};
    if (from) where.bookingDate.gte = from;
    if (to) where.bookingDate.lte = to;
  } else if (query.month !== 'all') {
    const m = parseMonth(query.month);
    where.bookingDate = { gte: m.from, lt: m.to };
  }
  const branchId = scopeBranchId(query, user);
  if (branchId) where.branchId = branchId;
  const partyId = Number(query.partyId);
  if (Number.isInteger(partyId) && partyId > 0) where.partyId = partyId;
  if (TYPES.includes(query.type)) where.bookingType = query.type;
  if (STATUSES.includes(query.status)) where.currentStatus = query.status;
  if (query.toPay === 'true') where.toPay = true;
  // One search box for docket number or party name (a client, or the sender of a cash booking)
  const find = String(query.find || '').trim().slice(0, 60);
  if (find) {
    const has = { contains: find, mode: 'insensitive' };
    where.AND = [{ OR: [{ docketNumber: has }, { party: { name: has } }, { bookingType: 'CASH', senderName: has }] }];
  }
  // One walk-in customer: they have no client record, only the sender name
  const sender = String(query.sender || '').trim().slice(0, 200);
  if (sender) {
    where.bookingType = 'CASH';
    where.senderName = { equals: sender, mode: 'insensitive' };
  }
  const q = String(query.q || '').trim().slice(0, 60);
  if (q) {
    where.OR = ['docketNumber', 'senderName', 'receiverName', 'destCity', 'destState', 'invoiceNumber'].map((f) => ({
      [f]: { contains: q, mode: 'insensitive' },
    }));
    where.OR.push({ ewayBills: { some: { ewayBillNumber: { contains: q } } } });
  }
  return where;
}

// One row of the booking history (also returned after a cell is changed)
export const LIST_SELECT = {
  id: true,
  docketNumber: true,
  bookingDate: true,
  bookingType: true,
  senderName: true,
  receiverName: true,
  destCity: true,
  destState: true,
  totalBoxes: true,
  actualWeight: true,
  chargeableWeight: true,
  totalCharge: true,
  gstAmount: true,
  grandTotal: true,
  toPay: true,
  currentStatus: true,
  branch: { select: { id: true, name: true, code: true } },
  party: { select: { id: true, name: true } },
};

export async function listBookings(query, user) {
  const where = bookingWhere(query, user);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize) || PAGE_SIZE));
  const page = Math.max(1, Number(query.page) || 1);
  // Totals leave out cancelled bookings (none to add up when only cancelled ones are listed)
  const cancelledOnly = where.currentStatus === 'CANCELLED';
  const sumWhere = where.currentStatus ? where : { ...where, currentStatus: { not: 'CANCELLED' } };

  const [rows, count, sums] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: [{ bookingDate: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * size,
      take: size,
      select: LIST_SELECT,
    }),
    prisma.booking.count({ where }),
    cancelledOnly
      ? null
      : prisma.booking.aggregate({
          where: sumWhere,
          _count: true,
          _sum: { totalBoxes: true, chargeableWeight: true, totalCharge: true, gstAmount: true, grandTotal: true },
        }),
  ]);

  return {
    bookings: rows,
    page,
    pageSize: size,
    count,
    pages: Math.max(1, Math.ceil(count / size)),
    totals: {
      bookings: sums ? sums._count : 0,
      parcels: num(sums?._sum.totalBoxes),
      weight: num(sums?._sum.chargeableWeight),
      revenue: num(sums?._sum.totalCharge),
      gst: num(sums?._sum.gstAmount),
      grandTotal: num(sums?._sum.grandTotal),
    },
  };
}
