// Client ledger: bills (debit, worked out from the account bookings) and typed lines like payments (credit), with a running balance.
// Balance above 0 = the client has to pay (Dr), below 0 = the client paid in advance (Cr).
import writeExcelFile from 'write-excel-file/node';
import { prisma } from '../../db.js';
import { COMPANY } from '../../lib/company.js';
import { isoDate, num, parseDate, todayIST } from '../../lib/period.js';
import { billNumber } from '../acb/acb.service.js';
import { notesOf } from '../credit-notes/credit-notes.service.js';

const MAX_DOCKETS = 20_000;
export const KINDS = {
  PAYMENT: { label: 'Payment received', side: 'credit' },
  TDS: { label: 'TDS deducted', side: 'credit' },
  DISCOUNT: { label: 'Discount / claim', side: 'credit' },
  OLD_BALANCE: { label: 'Old balance', side: 'debit' },
  CHARGE: { label: 'Other charge', side: 'debit' },
};
export const MODES = ['Bank transfer', 'UPI', 'Cash', 'Cheque'];

export class LedgerError extends Error {
  constructor(message, status = 400, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Money is added in paise, so no rounding drift
const paise = (v) => Math.round(num(v) * 100);
const signed = (kind, amount) => (KINDS[kind]?.side === 'debit' ? 1 : -1) * paise(amount);
const billed = { bookingType: 'ACCOUNT', currentStatus: { not: 'CANCELLED' } };
const lastDay = (month) => isoDate(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)));

// One line per docket, or one bill per month (cut to the chosen dates, same number as in ACB for those dates)
function billRows(partyId, bookings, { from, to, view }) {
  if (view === 'dockets') {
    return bookings.map((b) => ({ key: `b${b.id}`, date: isoDate(b.bookingDate), text: `Docket · ${b.destCity}`, number: b.docketNumber, bookingId: b.id, debit: paise(b.grandTotal), credit: 0 }));
  }
  const months = new Map();
  for (const b of bookings) {
    const month = isoDate(b.bookingDate).slice(0, 7);
    const m = months.get(month) || { dockets: 0, debit: 0 };
    m.dockets += 1;
    m.debit += paise(b.grandTotal);
    months.set(month, m);
  }
  return [...months].map(([month, m]) => {
    const start = `${month}-01` < from ? from : `${month}-01`;
    const end = lastDay(month) > to ? to : lastDay(month);
    return { key: `m${month}`, date: end, text: `Bill · ${m.dockets} docket${m.dockets === 1 ? '' : 's'}`, number: billNumber(partyId, start, end), bill: { from: start, to: end }, debit: m.debit, credit: 0 };
  });
}

// opening in paise; bookings and entries of the chosen dates -> lines with running balance (₹)
export function buildLedger({ partyId, opening, bookings, entries, notes = [], from, to, view }) {
  const rows = [
    ...billRows(partyId, bookings, { from, to, view }),
    ...notes.map((n) => ({
      key: `c${n.id}`, date: n.date, text: `Credit note · ${n.reasonText}`, number: n.number, creditNoteId: n.id, note: [n.docket && `Docket ${n.docket.number}`, n.note].filter(Boolean).join(' · '),
      billNumber: '', by: n.by, editedBy: n.editedBy, debit: 0, credit: Math.round(n.total * 100),
    })),
    ...entries.map((e) => {
      const value = signed(e.kind, e.amount);
      return {
        key: `e${e.id}`, date: isoDate(e.entryDate), text: [KINDS[e.kind]?.label || e.kind, e.mode].filter(Boolean).join(' · '),
        number: e.reference || '', note: e.note || '', billNumber: e.billNumber || '', by: e.createdBy?.name || '', editedBy: e.editedBy?.name || '',
        entry: { id: e.id, kind: e.kind, entryDate: isoDate(e.entryDate), amount: num(e.amount), mode: e.mode || '', reference: e.reference || '', note: e.note || '', billNumber: e.billNumber || '' },
        debit: Math.max(value, 0), credit: Math.max(-value, 0),
      };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date)); // same day: bills first, then payments (sort is stable)
  let balance = opening;
  let debit = 0;
  let credit = 0;
  const lines = rows.map((r) => {
    balance += r.debit - r.credit;
    debit += r.debit;
    credit += r.credit;
    return { ...r, debit: r.debit / 100, credit: r.credit / 100, balance: balance / 100 };
  });
  return { opening: opening / 100, debit: debit / 100, credit: credit / 100, closing: balance / 100, rows: lines };
}

export async function ledgerParty(partyId, user) {
  const party = Number.isInteger(partyId) && partyId > 0
    ? await prisma.party.findFirst({
        where: { id: partyId, ...(user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {}) },
        select: { id: true, name: true, phone: true, gstNumber: true, address: true, city: true, state: true },
      })
    : null;
  if (!party) throw new LedgerError('Client not found', 404);
  return party;
}

export async function clientLedger(partyId, { from, to, view }, user) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new LedgerError('Enter From date and To date');
  if (a > b) throw new LedgerError('From date is after To date');
  const party = await ledgerParty(partyId, user);
  const [billsBefore, entriesBefore, notesBefore, notes, bookings, entries] = await Promise.all([
    prisma.booking.aggregate({ where: { ...billed, partyId, bookingDate: { lt: a } }, _sum: { grandTotal: true } }),
    prisma.ledgerEntry.groupBy({ by: ['kind'], where: { partyId, entryDate: { lt: a } }, _sum: { amount: true } }),
    prisma.creditNote.aggregate({ where: { partyId, noteDate: { lt: a } }, _sum: { totalAmount: true } }),
    notesOf(partyId, { gte: a, lte: b }),
    prisma.booking.findMany({
      where: { ...billed, partyId, bookingDate: { gte: a, lte: b } },
      orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }],
      take: MAX_DOCKETS + 1,
      select: { id: true, docketNumber: true, bookingDate: true, destCity: true, grandTotal: true },
    }),
    prisma.ledgerEntry.findMany({ where: { partyId, entryDate: { gte: a, lte: b } }, orderBy: [{ entryDate: 'asc' }, { id: 'asc' }], include: { createdBy: { select: { name: true } }, editedBy: { select: { name: true } } } }),
  ]);
  if (bookings.length > MAX_DOCKETS) throw new LedgerError(`More than ${MAX_DOCKETS} dockets in these dates. Choose a shorter date range.`);
  const opening = paise(billsBefore._sum.grandTotal) - paise(notesBefore._sum.totalAmount) + entriesBefore.reduce((s, e) => s + signed(e.kind, e._sum.amount), 0);
  const shownAs = view === 'dockets' ? 'dockets' : 'bills';
  return { party, from, to, view: shownAs, ...buildLedger({ partyId, opening, bookings, entries, notes, from, to, view: shownAs }) };
}

// Monthly bills of a client to choose from, newest first. left = not yet paid by lines written against a bill of that month.
export function openBills(partyId, days, credits, today, notes = []) {
  const months = new Map();
  for (const d of days) {
    const month = isoDate(d.bookingDate).slice(0, 7);
    months.set(month, (months.get(month) || 0) + paise(d._sum.grandTotal));
  }
  const paid = new Map();
  for (const c of credits) {
    // ACB-<client>-YYMMDD-YYMMDD with both dates in one month; any other typed number is not counted on a bill here
    const m = /^ACB-0*(\d+)-(\d{4})\d{2}-(\d{4})\d{2}$/i.exec(c.billNumber || '');
    if (!m || Number(m[1]) !== partyId || m[2] !== m[3]) continue;
    const month = `20${m[2].slice(0, 2)}-${m[2].slice(2)}`;
    paid.set(month, (paid.get(month) || 0) - signed(c.kind, c._sum.amount));
  }
  for (const n of notes) {
    const month = isoDate(n.noteDate).slice(0, 7);
    paid.set(month, (paid.get(month) || 0) + paise(n._sum.totalAmount));
  }
  return [...months].sort(([a], [b]) => b.localeCompare(a)).map(([month, total]) => ({
    month,
    number: billNumber(partyId, `${month}-01`, month === today.slice(0, 7) ? today : lastDay(month)),
    amount: total / 100,
    left: (total - (paid.get(month) || 0)) / 100,
  }));
}

export async function clientBills(partyId, user) {
  const party = await ledgerParty(partyId, user);
  const [days, credits, notes] = await Promise.all([
    prisma.booking.groupBy({ by: ['bookingDate'], where: { ...billed, partyId: party.id }, _sum: { grandTotal: true } }),
    prisma.ledgerEntry.groupBy({ by: ['billNumber', 'kind'], where: { partyId: party.id, billNumber: { not: null } }, _sum: { amount: true } }),
    prisma.creditNote.groupBy({ by: ['noteDate'], where: { partyId: party.id }, _sum: { totalAmount: true } }),
  ]);
  return openBills(party.id, days, credits, todayIST(), notes);
}

// Every client with its balance till now
export async function ledgerList(branchId) {
  const where = branchId ? { party: { branchId } } : {};
  const [parties, bills, entries, notes] = await Promise.all([
    prisma.party.findMany({ where: branchId ? { branchId } : {}, orderBy: { name: 'asc' }, select: { id: true, name: true, isActive: true, branch: { select: { id: true, name: true } } } }),
    prisma.booking.groupBy({ by: ['partyId'], where: { ...billed, partyId: { not: null }, ...where }, _sum: { grandTotal: true } }),
    prisma.ledgerEntry.groupBy({ by: ['partyId', 'kind'], where, _sum: { amount: true }, _max: { entryDate: true } }),
    prisma.creditNote.groupBy({ by: ['partyId'], where, _sum: { totalAmount: true } }),
  ]);
  const sums = new Map(parties.map((p) => [p.id, { debit: 0, credit: 0, lastPayment: null }]));
  for (const b of bills) if (sums.has(b.partyId)) sums.get(b.partyId).debit += paise(b._sum.grandTotal);
  for (const n of notes) if (sums.has(n.partyId)) sums.get(n.partyId).credit += paise(n._sum.totalAmount);
  for (const e of entries) {
    const s = sums.get(e.partyId);
    if (!s) continue;
    const value = signed(e.kind, e._sum.amount);
    if (value > 0) s.debit += value;
    else s.credit -= value;
    if (e.kind === 'PAYMENT') s.lastPayment = isoDate(e._max.entryDate);
  }
  const clients = parties.map((p) => {
    const s = sums.get(p.id);
    return { ...p, debit: s.debit / 100, credit: s.credit / 100, balance: (s.debit - s.credit) / 100, lastPayment: s.lastPayment };
  });
  const add = (f) => clients.reduce((t, c) => t + Math.max(f(Math.round(c.balance * 100)), 0), 0) / 100;
  return { clients, toReceive: add((v) => v), advance: add((v) => -v) };
}

export function validateEntry(body, today = todayIST()) {
  const fields = {};
  const text = (k, max) => {
    const v = String(body[k] ?? '').trim();
    if (v.length > max) fields[k] = `Keep it under ${max} letters`;
    return v || null;
  };
  const kind = String(body.kind ?? '');
  if (!Object.hasOwn(KINDS, kind)) fields.kind = 'Select a type';
  const entryDate = parseDate(body.entryDate);
  if (!entryDate || Number.isNaN(entryDate.getTime())) fields.entryDate = 'Select a date';
  else if (String(body.entryDate) > today) fields.entryDate = 'Date cannot be in the future';
  const amount = Math.round(Number(body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) fields.amount = 'Enter an amount more than 0';
  else if (amount >= 1e10) fields.amount = 'Amount is too large';
  const mode = kind === 'PAYMENT' ? String(body.mode ?? '') : null;
  if (mode !== null && !MODES.includes(mode)) fields.mode = 'Select how it was paid';
  const billNo = text('billNumber', 60);
  const data = { kind, entryDate, amount, mode, reference: text('reference', 60), note: text('note', 200), billNumber: KINDS[kind]?.side === 'credit' ? billNo : null };
  if (kind === 'TDS' && !data.note && !fields.note) fields.note = 'Write why TDS is deducted';
  return { fields, data };
}

// A new payment can come with TDS cut by the client: that becomes a TDS line of its own (same date and bill)
export function entryLines(body, today) {
  const { fields, data } = validateEntry(body, today);
  const lines = [data];
  if (data.kind === 'PAYMENT' && String(body.tdsAmount ?? '').trim()) {
    const tds = validateEntry({ kind: 'TDS', entryDate: body.entryDate, amount: body.tdsAmount, note: body.tdsReason, billNumber: body.billNumber }, today);
    if (tds.fields.amount) fields.tdsAmount = tds.fields.amount;
    if (tds.fields.note) fields.tdsReason = tds.fields.note;
    lines.push(tds.data);
  }
  return { fields, lines };
}

const brief = (e) => ({ id: e.id, kind: e.kind, label: KINDS[e.kind].label, amount: num(e.amount), entryDate: isoDate(e.entryDate) });

export async function addEntry(partyId, body, user) {
  const party = await ledgerParty(partyId, user);
  const { fields, lines } = entryLines(body);
  if (Object.keys(fields).length) throw new LedgerError(Object.values(fields)[0], 400, fields);
  const saved = await prisma.$transaction(lines.map((data) => prisma.ledgerEntry.create({ data: { ...data, partyId: party.id, createdById: user.id } })));
  return saved.map(brief);
}

// Admin: every line, branch login: lines of its own clients
export async function editEntry(id, body, user) {
  const entry = Number.isInteger(id) ? await prisma.ledgerEntry.findUnique({ where: { id }, select: { id: true, party: { select: { branchId: true } } } }) : null;
  if (!entry || (user.role === 'BRANCH' && entry.party.branchId !== user.branch?.id)) throw new LedgerError('Entry not found', 404);
  const { fields, data } = validateEntry(body);
  if (Object.keys(fields).length) throw new LedgerError(Object.values(fields)[0], 400, fields);
  return brief(await prisma.ledgerEntry.update({ where: { id: entry.id }, data: { ...data, editedById: user.id, editedAt: new Date() } }));
}

export async function deleteEntry(id) {
  const { count } = await prisma.ledgerEntry.deleteMany({ where: { id: Number.isInteger(id) ? id : 0 } });
  if (!count) throw new LedgerError('This entry is already deleted', 404);
}

// ---------- Excel ----------
export function ledgerExcel(l) {
  const bold = { fontWeight: 'bold' };
  const head = { ...bold, backgroundColor: '#dbe7fb', borderStyle: 'thin' };
  const s = (value, o = {}) => (value ? { value, type: String, ...o } : { value: null, ...o });
  const day = (iso) => ({ value: new Date(`${iso}T00:00:00Z`), type: Date, format: 'dd-mmm-yyyy', borderStyle: 'thin' });
  const money = (value, o = {}) => ({ value, type: Number, format: '#,##0.00', borderStyle: 'thin', ...o });
  const side = (v) => (v > 0 ? 'Dr' : v < 0 ? 'Cr' : '');
  const t = { borderStyle: 'thin' };
  const balance = (v, o = {}) => [money(Math.abs(v), o), s(side(v), { ...t, ...o })];
  const blank = (v, o) => (v ? money(v, o) : s('', t));
  return writeExcelFile([{
    sheet: 'Ledger',
    orientation: 'landscape',
    columns: [14, 34, 30, 30, 30, 15, 15, 16, 6].map((width) => ({ width })),
    data: [
      [s(COMPANY.name, bold)],
      [s(`Ledger of ${l.party.name}`, bold)],
      [s(`${l.from.split('-').reverse().join('-')} to ${l.to.split('-').reverse().join('-')}`)],
      [],
      ['Date', 'Particulars', 'Bill / Ref. No.', 'Against Bill', 'Note', 'Debit', 'Credit', 'Balance', ''].map((h) => s(h, head)),
      [day(l.from), s('Opening balance', t), s('', t), s('', t), s('', t), s('', t), s('', t), ...balance(l.opening)],
      ...l.rows.map((r) => [day(r.date), s(r.text, t), s(r.number, t), s(r.billNumber, t), s(r.note, t), blank(r.debit), blank(r.credit), ...balance(r.balance)]),
      [day(l.to), s('Closing balance', head), s('', head), s('', head), s('', head), money(l.debit, head), money(l.credit, head), ...balance(l.closing, head)],
    ],
  }]).toBuffer();
}
