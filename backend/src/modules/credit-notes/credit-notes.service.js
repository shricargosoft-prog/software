// Credit notes: money we give back to a client for a parcel that was damaged, lost... (admin: every client, branch login: own clients).
// GST is added on top of the amount: the docket's GST type and rate, without a docket the type the client's bookings get and the GST rate of Settings.
// The total (with GST) is taken off the client's bill (ACB) and is a credit line in its ledger; GSTR-1 lists it as a credit note.
import { prisma } from '../../db.js';
import { round2, sameState } from '../../lib/calc.js';
import { getSettings } from '../settings/settings.service.js';
import { isoDate, num, parseDate, todayIST } from '../../lib/period.js';
import { getBank } from '../settings/bank.service.js';
import { getStamp } from '../settings/stamp.service.js';

export const REASONS = {
  DAMAGED: 'Parcel damaged',
  LOST: 'Parcel lost',
  SHORT: 'Short delivery (items missing)',
  LATE: 'Late delivery',
  OTHER: 'Other',
};

export class CreditNoteError extends Error {
  constructor(message, status = 400, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export const cnNumber = (id) => `CN-${String(id).padStart(4, '0')}`;

const select = {
  id: true, noteDate: true, reason: true, amount: true, note: true, createdAt: true, editedAt: true,
  gstType: true, gstRate: true, cgstAmount: true, sgstAmount: true, igstAmount: true, gstAmount: true, totalAmount: true,
  party: { select: { id: true, name: true, gstNumber: true, state: true, branch: { select: { id: true, name: true, state: true } } } },
  booking: { select: { id: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, invoiceAmount: true } },
  createdBy: { select: { name: true } },
  editedBy: { select: { name: true } },
};

// Database row -> what the screens need
export const shape = (c) => ({
  id: c.id,
  number: cnNumber(c.id),
  date: isoDate(c.noteDate),
  reason: c.reason,
  reasonText: REASONS[c.reason] || c.reason,
  amount: num(c.amount),
  gstType: c.gstType,
  gstRate: num(c.gstRate),
  cgst: num(c.cgstAmount),
  sgst: num(c.sgstAmount),
  igst: num(c.igstAmount),
  gst: num(c.gstAmount),
  total: num(c.totalAmount),
  note: c.note || '',
  party: c.party,
  docket: c.booking ? { id: c.booking.id, number: c.booking.docketNumber, date: isoDate(c.booking.bookingDate), receiver: c.booking.receiverName, city: c.booking.destCity, invoiceAmount: c.booking.invoiceAmount === null ? null : num(c.booking.invoiceAmount) } : null,
  by: c.createdBy?.name || '',
  editedBy: c.editedBy?.name || '',
});

const ownClients = (user) => (user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {});

// GST on a credit note, worked out like the GST of a booking (calc.js)
export function noteGst(amount, gstType, gstRate) {
  const rate = Number(gstRate) || 0;
  const cgst = gstType === 'CGST_SGST' ? round2((amount * rate) / 2 / 100) : 0;
  const igst = gstType === 'IGST' ? round2((amount * rate) / 100) : 0;
  const gst = round2(cgst * 2 + igst);
  return { gstType: rate > 0 ? gstType : null, gstRate: rate, cgstAmount: cgst, sgstAmount: cgst, igstAmount: igst, gstAmount: gst, totalAmount: round2(amount + gst) };
}

// The docket's GST; without one the type the client's bookings get (ticked type, else its state against its branch) and today's rate
async function gstFor(partyId, booking) {
  if (booking) return { gstType: booking.gstType, gstRate: num(booking.gstRate) };
  const [p, settings] = await Promise.all([prisma.party.findUnique({ where: { id: partyId }, select: { gstType: true, state: true, branch: { select: { state: true } } } }), getSettings()]);
  return { gstType: p.gstType || (sameState(p.state || p.branch.state, p.branch.state) ? 'CGST_SGST' : 'IGST'), gstRate: Number(settings.gstRate) || 0 };
}

export function validateNote(body, today = todayIST()) {
  const fields = {};
  const partyId = Number(body.partyId);
  if (!Number.isInteger(partyId) || partyId <= 0) fields.partyId = 'Select a client';
  const noteDate = parseDate(body.noteDate);
  if (!noteDate || Number.isNaN(noteDate.getTime())) fields.noteDate = 'Select a date';
  else if (String(body.noteDate) > today) fields.noteDate = 'Date cannot be in the future';
  const reason = String(body.reason ?? '');
  if (!Object.hasOwn(REASONS, reason)) fields.reason = 'Select a reason';
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (String(body.amount ?? '').trim() === '' || !Number.isFinite(amount) || amount <= 0) fields.amount = 'Enter an amount more than 0';
  else if (amount >= 1e10) fields.amount = 'Amount is too large';
  const note = String(body.note ?? '').trim();
  if (note.length > 300) fields.note = 'Keep it under 300 letters';
  else if (reason === 'OTHER' && !note) fields.note = 'Write the reason';
  const docket = String(body.docketNumber ?? '').trim();
  if (docket.length > 40) fields.docketNumber = 'Docket number is too long';
  return { fields, docket, data: { partyId, noteDate, reason, amount, note: note || null } };
}

// The client's own account docket (not cancelled), or an error for the form
async function findDocket(partyId, docketNumber) {
  const b = await prisma.booking.findUnique({ where: { docketNumber }, select: { id: true, partyId: true, bookingType: true, currentStatus: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, invoiceAmount: true, grandTotal: true, gstType: true, gstRate: true } });
  if (!b || b.bookingType !== 'ACCOUNT' || b.partyId !== partyId) return { error: 'This docket is not an account booking of this client' };
  if (b.currentStatus === 'CANCELLED') return { error: 'This docket is cancelled' };
  return { booking: b };
}

async function party(partyId, user) {
  const p = Number.isInteger(partyId) && partyId > 0 ? await prisma.party.findFirst({ where: { id: partyId, ...ownClients(user) }, select: { id: true } }) : null;
  if (!p) throw new CreditNoteError('Client not found', 404, { partyId: 'Select a client' });
  return p;
}

// GET /gst: the GST a credit note of this client gets without a docket
export async function clientGst(partyId, user) {
  await party(partyId, user);
  return gstFor(partyId, null);
}

// GET /docket: details shown in the form when a docket number is typed
export async function docketInfo(partyId, docketNumber, user) {
  await party(partyId, user);
  const { booking: b, error } = await findDocket(partyId, docketNumber);
  if (error) throw new CreditNoteError(error, 404, { docketNumber: error });
  const before = await prisma.creditNote.aggregate({ where: { bookingId: b.id }, _sum: { totalAmount: true }, _count: true });
  return { number: b.docketNumber, date: isoDate(b.bookingDate), receiver: b.receiverName, city: b.destCity, invoiceAmount: b.invoiceAmount === null ? null : num(b.invoiceAmount), billed: num(b.grandTotal), notes: before._count, notesAmount: num(before._sum.totalAmount), gstType: b.gstType, gstRate: num(b.gstRate) };
}

async function checked(body, user) {
  const { fields, docket, data } = validateNote(body);
  if (!fields.partyId) await party(data.partyId, user);
  let booking = null;
  if (docket && !fields.partyId) {
    const found = await findDocket(data.partyId, docket);
    if (found.error) fields.docketNumber = found.error;
    else booking = found.booking;
  }
  data.bookingId = booking?.id ?? null;
  if (Object.keys(fields).length) throw new CreditNoteError(Object.values(fields)[0], 400, fields);
  const { gstType, gstRate } = await gstFor(data.partyId, booking);
  return { ...data, ...noteGst(data.amount, gstType, gstRate) };
}

export async function listNotes({ partyId, q }, user) {
  const find = String(q || '').trim();
  const rows = await prisma.creditNote.findMany({
    where: {
      party: ownClients(user),
      ...(Number(partyId) > 0 ? { partyId: Number(partyId) } : {}),
      ...(find ? { OR: [
        { party: { name: { contains: find, mode: 'insensitive' } } },
        { booking: { docketNumber: { contains: find, mode: 'insensitive' } } },
        ...(/^(cn-?)?\d+$/i.test(find) ? [{ id: Number(find.replace(/\D/g, '')) }] : []),
      ] } : {}),
    },
    orderBy: [{ noteDate: 'desc' }, { id: 'desc' }],
    take: 500,
    select,
  });
  const notes = rows.map(shape);
  return { notes, total: notes.reduce((s, n) => s + Math.round(n.total * 100), 0) / 100, reasons: REASONS };
}

// Everything about the parcel, for the printed credit note (the client's own docket: no limits)
const PARCEL = {
  id: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, destState: true, senderName: true, originState: true,
  invoiceNumber: true, invoiceAmount: true, totalBoxes: true, actualWeight: true, volumetricWeight: true, chargeableWeight: true,
  freightCharge: true, fuelCharge: true, docketCharge: true, handlingCharge: true, odaCharge: true, totalCharge: true, gstAmount: true, grandTotal: true, currentStatus: true,
  branch: { select: { name: true, city: true, state: true } },
  ewayBills: { select: { ewayBillNumber: true }, orderBy: { id: 'asc' } },
  dimensions: { select: { lengthCm: true, widthCm: true, heightCm: true, quantity: true }, orderBy: { id: 'asc' } },
  trackingEvents: { where: { status: 'DELIVERED' }, select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
};
function parcel(b) {
  if (!b) return null;
  return {
    number: b.docketNumber, date: isoDate(b.bookingDate), status: b.currentStatus, deliveredAt: b.trackingEvents[0]?.createdAt ?? null,
    from: b.branch ? `${b.branch.name} (${b.branch.city}, ${b.branch.state})` : b.originState, to: `${b.destCity}, ${b.destState}`,
    sender: b.senderName, receiver: b.receiverName, invoiceNumber: b.invoiceNumber || '', invoiceAmount: b.invoiceAmount === null ? null : num(b.invoiceAmount),
    ewayBills: b.ewayBills.map((e) => e.ewayBillNumber), boxes: b.totalBoxes,
    boxSizes: b.dimensions.map((d) => `${num(d.lengthCm)} × ${num(d.widthCm)} × ${num(d.heightCm)} cm × ${d.quantity}`),
    actualWeight: num(b.actualWeight), volumetricWeight: num(b.volumetricWeight), chargeableWeight: num(b.chargeableWeight),
    charges: { freight: num(b.freightCharge), fuel: num(b.fuelCharge), docket: num(b.docketCharge), handling: num(b.handlingCharge), oda: num(b.odaCharge), taxable: num(b.totalCharge), gst: num(b.gstAmount), total: num(b.grandTotal) },
  };
}

export async function getNote(id, user) {
  const c = Number.isInteger(id) ? await prisma.creditNote.findFirst({
    where: { id, party: ownClients(user) },
    select: {
      ...select,
      party: { select: { id: true, name: true, contactPerson: true, phone: true, gstNumber: true, address: true, city: true, state: true, branch: { select: { id: true, name: true, state: true } } } },
      booking: { select: PARCEL },
    },
  }) : null;
  if (!c) throw new CreditNoteError('Credit note not found', 404);
  const [bank, stamp] = await Promise.all([getBank(), getStamp()]);
  return { ...shape(c), parcel: parcel(c.booking), bank, stamp };
}

export async function addNote(body, user) {
  const data = await checked(body, user);
  return shape(await prisma.creditNote.create({ data: { ...data, createdById: user.id }, select }));
}

export async function editNote(id, body, user) {
  const current = Number.isInteger(id) ? await prisma.creditNote.findFirst({ where: { id, party: ownClients(user) }, select: { id: true } }) : null;
  if (!current) throw new CreditNoteError('Credit note not found', 404);
  const data = await checked(body, user);
  return shape(await prisma.creditNote.update({ where: { id }, data: { ...data, editedById: user.id, editedAt: new Date() }, select }));
}

export async function deleteNote(id) {
  const { count } = await prisma.creditNote.deleteMany({ where: { id: Number.isInteger(id) ? id : 0 } });
  if (!count) throw new CreditNoteError('This credit note is already deleted', 404);
}

// Credit notes between two dates for the GSTR-1 register (branch = the client's branch)
export async function notesBetween(where, branchId) {
  const rows = await prisma.creditNote.findMany({ where: { noteDate: where, ...(branchId ? { party: { branchId } } : {}) }, orderBy: [{ noteDate: 'asc' }, { id: 'asc' }], select });
  return rows.map(shape);
}

// Credit notes of a client between two dates, for its bill and ledger
export async function notesOf(partyId, where) {
  const rows = await prisma.creditNote.findMany({ where: { partyId, noteDate: where }, orderBy: [{ noteDate: 'asc' }, { id: 'asc' }], select });
  return rows.map(shape);
}
