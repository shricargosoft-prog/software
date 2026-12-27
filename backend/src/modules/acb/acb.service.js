// ACB = Account Client Bill: one client's account bookings between two dates, added up for a printed bill.
// Same money rules as the client history (cancelled bookings never counted). Nothing is saved.
import { prisma } from '../../db.js';
import { getBank } from '../settings/bank.service.js';
import { getStamp } from '../settings/stamp.service.js';
import { notesOf } from '../credit-notes/credit-notes.service.js';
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

export async function clientBill(partyId, { from, to }, user) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new BillError('Enter From date and To date');
  if (a > b) throw new BillError('From date is after To date');
  const party = Number.isInteger(partyId) && partyId > 0
    ? await prisma.party.findFirst({
        where: { id: partyId, ...(user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {}) },
        select: { id: true, name: true, contactPerson: true, phone: true, email: true, gstNumber: true, address: true, city: true, state: true },
      })
    : null;
  if (!party) throw new BillError('Client not found', 404);

  const [bank, stamp, notes, bookings] = await Promise.all([getBank(), getStamp(), notesOf(partyId, { gte: a, lte: b }), prisma.booking.findMany({
    where: { partyId, bookingType: 'ACCOUNT', bookingDate: { gte: a, lte: b }, currentStatus: { not: 'CANCELLED' } },
    orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }],
    take: MAX_DOCKETS + 1,
    select: {
      id: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, destState: true, invoiceNumber: true,
      totalBoxes: true, chargeableWeight: true, gstRate: true, ...Object.fromEntries(Object.values(CHARGES).map((c) => [c, true])),
    },
  })]);
  if (bookings.length > MAX_DOCKETS) throw new BillError(`More than ${MAX_DOCKETS} dockets in one bill. Choose a shorter date range.`);
  return { number: billNumber(partyId, from, to), date: todayIST(), from, to, party, bank, stamp, ...withCredits(billLines(bookings), notes) };
}

// Credit notes dated in the bill's period are taken off the grand total (after GST): net = what the client pays
export function withCredits(bill, notes) {
  const credits = notes.map((n) => ({ id: n.id, number: n.number, date: n.date, reason: n.reasonText, docket: n.docket?.number || '', amount: n.total, taxable: n.amount, gst: n.gst }));
  const credit = credits.reduce((s, c) => s + Math.round(c.amount * 100), 0);
  return { ...bill, credits, totals: { ...bill.totals, credit: credit / 100, net: (Math.round(bill.totals.total * 100) - credit) / 100 } };
}
