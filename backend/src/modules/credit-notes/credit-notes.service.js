// Credit notes: money we give back to a client for a parcel that was damaged, lost... (admin: every client, branch login: own clients).
// It is taken off the client's bill (ACB, after GST) and is a credit line in its ledger. GST and GSTR-1 are not changed by it.
import { prisma } from '../../db.js';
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
  party: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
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
  note: c.note || '',
  party: c.party,
  docket: c.booking ? { id: c.booking.id, number: c.booking.docketNumber, date: isoDate(c.booking.bookingDate), receiver: c.booking.receiverName, city: c.booking.destCity, invoiceAmount: c.booking.invoiceAmount === null ? null : num(c.booking.invoiceAmount) } : null,
  by: c.createdBy?.name || '',
  editedBy: c.editedBy?.name || '',
});

const ownClients = (user) => (user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {});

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
  const b = await prisma.booking.findUnique({ where: { docketNumber }, select: { id: true, partyId: true, bookingType: true, currentStatus: true, docketNumber: true, bookingDate: true, receiverName: true, destCity: true, invoiceAmount: true, grandTotal: true } });
  if (!b || b.bookingType !== 'ACCOUNT' || b.partyId !== partyId) return { error: 'This docket is not an account booking of this client' };
  if (b.currentStatus === 'CANCELLED') return { error: 'This docket is cancelled' };
  return { booking: b };
}

async function party(partyId, user) {
  const p = Number.isInteger(partyId) && partyId > 0 ? await prisma.party.findFirst({ where: { id: partyId, ...ownClients(user) }, select: { id: true } }) : null;
  if (!p) throw new CreditNoteError('Client not found', 404, { partyId: 'Select a client' });
  return p;
}

// GET /docket: details shown in the form when a docket number is typed
export async function docketInfo(partyId, docketNumber, user) {
  await party(partyId, user);
  const { booking: b, error } = await findDocket(partyId, docketNumber);
  if (error) throw new CreditNoteError(error, 404, { docketNumber: error });
  const before = await prisma.creditNote.aggregate({ where: { bookingId: b.id }, _sum: { amount: true }, _count: true });
  return { number: b.docketNumber, date: isoDate(b.bookingDate), receiver: b.receiverName, city: b.destCity, invoiceAmount: b.invoiceAmount === null ? null : num(b.invoiceAmount), billed: num(b.grandTotal), notes: before._count, notesAmount: num(before._sum.amount) };
}

async function checked(body, user) {
  const { fields, docket, data } = validateNote(body);
  if (!fields.partyId) await party(data.partyId, user);
  if (docket && !fields.partyId) {
    const { booking, error } = await findDocket(data.partyId, docket);
    if (error) fields.docketNumber = error;
    else data.bookingId = booking.id;
  } else data.bookingId = null;
  if (Object.keys(fields).length) throw new CreditNoteError(Object.values(fields)[0], 400, fields);
  return data;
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
  return { notes, total: notes.reduce((s, n) => s + Math.round(n.amount * 100), 0) / 100, reasons: REASONS };
}

export async function getNote(id, user) {
  const c = Number.isInteger(id) ? await prisma.creditNote.findFirst({ where: { id, party: ownClients(user) }, select: { ...select, party: { select: { id: true, name: true, contactPerson: true, phone: true, gstNumber: true, address: true, city: true, state: true, branch: { select: { id: true, name: true } } } } } }) : null;
  if (!c) throw new CreditNoteError('Credit note not found', 404);
  const [bank, stamp] = await Promise.all([getBank(), getStamp()]);
  return { ...shape(c), bank, stamp };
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

// Credit notes of a client between two dates, for its bill and ledger
export async function notesOf(partyId, where) {
  const rows = await prisma.creditNote.findMany({ where: { partyId, noteDate: where }, orderBy: [{ noteDate: 'asc' }, { id: 'asc' }], select });
  return rows.map(shape);
}
