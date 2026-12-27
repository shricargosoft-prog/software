// Import Bookings: account bookings from an Excel file (.xlsx).
// Every row is checked. A complete row is booked at once (the same server rules as the Account Booking form);
// a row with a missing or wrong detail is kept in booking_imports ("Import pending" on the dashboard) until someone
// fills it in. A docket that is already booked is skipped, so the same file can be imported again.
import { readSheet } from 'read-excel-file/node';
import { prisma } from '../../db.js';
import { applyClientTerms, calculateBooking } from '../../lib/calc.js';
import { INDIA_STATES } from '../../lib/india-states.js';
import { bookingBranchFor } from '../branches/branches.service.js';
import { validateAccountBooking } from '../bookings/bookings.validation.js';
import { BookingFieldError, createAccountBooking, DuplicateDocketError } from '../bookings/bookings.service.js';
import { chargesOf, ratesOf } from '../rates/rates.service.js';
import { getSettings } from '../settings/settings.service.js';

export class ImportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const MAX_ROWS = 1000;

// The Excel columns. required = the booking cannot be made without it. check = only compared with our own amount
// (freight and fuel always come from the client's rate; a different amount sends the row to Import pending). Other names people use for the same column
// are accepted too (spaces, dots, case and * do not matter).
export const COLUMNS = [
  { key: 'docketNumber', label: 'Docket No', required: true, also: ['docket', 'docketnumber', 'awb', 'awbno', 'cnno', 'cnote', 'consignmentno'] },
  { key: 'bookingDate', label: 'Booking Date', required: true, also: ['date', 'bookingdate', 'docketdate'] },
  { key: 'client', label: 'Client', required: true, also: ['party', 'partyname', 'clientname', 'customer', 'customername'] },
  { key: 'destState', label: 'Destination State', required: true, also: ['state', 'tostate', 'deststate'] },
  { key: 'destCity', label: 'Destination City', required: true, also: ['city', 'tocity', 'destcity', 'destination'] },
  { key: 'senderName', label: 'Sender Name', also: ['sender', 'consignor', 'consignorname'] },
  { key: 'receiverName', label: 'Receiver Name', required: true, also: ['receiver', 'consignee', 'consigneename'] },
  { key: 'invoiceNumber', label: 'Invoice No', also: ['invoice', 'invoicenumber', 'billno'] },
  { key: 'invoiceAmount', label: 'Invoice Amount', also: ['invoicevalue', 'value', 'goodsvalue', 'declaredvalue'] },
  { key: 'totalBoxes', label: 'Total Boxes', required: true, also: ['boxes', 'pcs', 'pieces', 'qty', 'quantity', 'noofboxes'] },
  { key: 'actualWeight', label: 'Actual Weight (kg)', required: true, also: ['weight', 'actualweight', 'wt', 'weightkg'] },
  { key: 'customRate', label: 'Rate (Rs per kg)', also: ['rate', 'rateperkg', 'ratekg'] },
  { key: 'docketCharge', label: 'Docket Charge', also: ['docketcharges'] },
  { key: 'handlingCharge', label: 'Handling Charge', also: ['handling', 'handlingcharges'] },
  { key: 'odaCharge', label: 'ODA Charge', also: ['oda', 'odacharges'] },
  { key: 'fuelCharge', label: 'Fuel Charge', check: true, also: ['fuel', 'fuelcharges', 'fsc'] },
  { key: 'amount', label: 'Amount (Total)', check: true, also: ['total', 'totalamount', 'netamount', 'grandtotal', 'freightamount'] },
  { key: 'ewayBills', label: 'E-way Bill Nos', also: ['ewaybill', 'ewaybillno', 'ewaybillnumber', 'ewaybills', 'eway'] },
];
export const KEYS = COLUMNS.map((c) => c.key);
export const LABEL = Object.fromEntries(COLUMNS.map((c) => [c.key, c.label]));
LABEL.customRate = 'Rate (₹ per kg)';
const flat = (s) => String(s ?? '').toLowerCase().replace(/rs\.?|₹/g, 'rs').replace(/[^a-z0-9]/g, '');
const HEADER = new Map(COLUMNS.flatMap((c) => [flat(c.label), c.key, ...c.also].map((n, i) => [i === 1 ? flat(c.key) : flat(n), c.key])));
const STATE = new Map([...INDIA_STATES.map((s) => [flat(s), s]), ['newdelhi', 'Delhi'], ['nctofdelhi', 'Delhi'], ['orissa', 'Odisha'], ['pondicherry', 'Puducherry'], ['uttaranchal', 'Uttarakhand'], ['jk', 'Jammu and Kashmir'], ['jammukashmir', 'Jammu and Kashmir'], ['up', 'Uttar Pradesh'], ['mp', 'Madhya Pradesh'], ['ap', 'Andhra Pradesh'], ['wb', 'West Bengal'], ['tn', 'Tamil Nadu'], ['gujrat', 'Gujarat']]);
export const stateName = (v) => STATE.get(flat(v)) || null;

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
// A date as Excel gives it: a date cell, a number (Excel day count) or text like 05/12/2026, 5-12-26, 2026-12-05 (day first)
export function toDate(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

// One cell as text (numbers without float noise, dates as yyyy-mm-dd)
function cellText(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return toDate(v) || '';
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'boolean') return v ? 'yes' : '';
  return String(v).replace(/\s+/g, ' ').trim().slice(0, 300);
}

// Excel column letter -> index (A = 0, Z = 25, AA = 26)
export const colIndex = (l) => (/^[A-Z]{1,2}$/.test(l) ? [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : -1);

// The column format built on the page: { columns: { bookingDate: 'A', docketNumber: 'B', ... }, startRow: 2 }
export function cleanFormat(format) {
  const columns = {};
  const used = new Set();
  for (const [k, l] of Object.entries(format?.columns || {})) {
    const letter = String(l || '').toUpperCase();
    if (KEYS.includes(k) && colIndex(letter) >= 0 && !used.has(letter)) {
      columns[k] = letter;
      used.add(letter);
    }
  }
  const startRow = Math.min(Math.max(Math.floor(Number(format?.startRow) || 2), 1), 1000);
  return { columns, startRow };
}

// Sheet rows -> [{ row, values }]. With a column format: the letters of the format, data from its start row.
// Without one: the header row is the first row with a docket column (a title above it is fine).
export function parseRows(sheet, format = null) {
  const fmt = format && Object.keys(format.columns || {}).length ? cleanFormat(format) : null;
  let at;
  let head;
  let unknown = [];
  if (fmt) {
    at = fmt.startRow - 2;
    head = [];
    for (const [k, l] of Object.entries(fmt.columns)) head[colIndex(l)] = k;
  } else {
    at = sheet.findIndex((r) => r.some((c) => HEADER.get(flat(c)) === 'docketNumber'));
    if (at < 0) throw new ImportError('No "Docket No" column found. Build the column format above (field + column letter), or give the file a header row.');
    head = sheet[at].map((c) => HEADER.get(flat(c)) || null);
    unknown = sheet[at].filter((c, i) => cellText(c) && !head[i]).map(cellText);
  }
  const found = [...new Set(head.filter(Boolean))];
  const rows = [];
  sheet.slice(at + 1).forEach((r, i) => {
    const values = Object.fromEntries(KEYS.map((k) => [k, '']));
    head.forEach((k, c) => {
      if (!k || values[k] || !r) return;
      values[k] = k === 'bookingDate' && r[c] !== null && r[c] !== undefined ? (toDate(r[c]) || cellText(r[c])) : cellText(r[c]);
    });
    if (KEYS.some((k) => values[k])) rows.push({ row: at + i + 2, values });
  });
  if (rows.length > MAX_ROWS) throw new ImportError(`The file has ${rows.length} rows. Import at most ${MAX_ROWS} at a time.`);
  return { rows, found, unknown };
}

export async function readExcel(buffer, format = null) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new ImportError('Choose an Excel file (.xlsx). An old .xls file: open it in Excel and save it as .xlsx.');
  let sheet;
  try {
    sheet = await readSheet(buffer);
  } catch {
    throw new ImportError('This Excel file cannot be read. Save it again as .xlsx and try again.');
  }
  return parseRows(sheet, format);
}

// Who may import / see which rows. Admin: all rows, books at the hub. Branch: own rows and own clients.
const own = (user) => (user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {});

// What the checks need, loaded once per request
// branch: the booking branch (its state decides CGST + SGST or IGST)
export async function context(user, branch = null) {
  const [parties, settings, own_] = await Promise.all([
    prisma.party.findMany({ where: own(user), select: { id: true, name: true, isActive: true, branchId: true, gstType: true, fuelPercent: true, fuelAmount: true, docketCharge: true } }),
    getSettings(),
    branch || bookingBranchFor(user),
  ]);
  const byName = new Map(parties.map((p) => [flat(p.name), p]));
  const rates = new Map();
  return {
    settings, parties, byName, branchState: own_?.state || '',
    ratesOf: async (id) => (rates.has(id) ? rates.get(id) : rates.set(id, await ratesOf(id)).get(id)),
  };
}

// Text of the row -> the Account Booking body, with what is missing and what is wrong.
// party: the client chosen above the file (used when the row has no Client).
export async function checkRow(values, ctx, party = null) {
  const v = Object.fromEntries(KEYS.map((k) => [k, String(values?.[k] ?? '').trim()]));
  const missing = [];
  const problems = [];
  const bad = (key, text) => problems.push({ key, text });

  let client = party;
  if (v.client) {
    client = ctx.byName.get(flat(v.client)) || null;
    if (!client) bad('client', `No client named "${v.client}"`);
  }
  if (!v.client && !client) missing.push('client');
  if (client && !client.isActive) bad('client', `${client.name} is deactivated`);

  const date = v.bookingDate ? toDate(v.bookingDate) : '';
  if (v.bookingDate && !date) bad('bookingDate', `"${v.bookingDate}" is not a date (write it as 05/12/2026)`);
  const state = v.destState ? stateName(v.destState) : '';
  if (v.destState && !state) bad('destState', `"${v.destState}" is not a state of India`);
  const ewayBills = v.ewayBills ? v.ewayBills.split(/[,;/\s]+/).filter(Boolean) : [];
  const given = {};
  for (const k of ['amount', 'fuelCharge']) {
    if (!v[k]) continue;
    const n = Number(v[k].replace(/[,₹\s]|rs\.?/gi, ''));
    if (Number.isFinite(n) && n >= 0) given[k] = n;
    else bad(k, `"${v[k]}" is not an amount`);
  }

  const body = {
    partyId: client?.id ?? 0, docketNumber: v.docketNumber, bookingDate: date || '', destState: state || '', destCity: v.destCity,
    senderName: v.senderName || client?.name || '', receiverName: v.receiverName, invoiceNumber: v.invoiceNumber, invoiceAmount: v.invoiceAmount.replace(/,/g, ''),
    totalBoxes: v.totalBoxes, actualWeight: v.actualWeight, customRate: v.customRate.replace(/,/g, ''), docketCharge: v.docketCharge, handlingCharge: v.handlingCharge, odaCharge: v.odaCharge,
    ewayBills, dimensions: [],
  };
  const { errors, data } = validateAccountBooking(body);
  for (const c of COLUMNS) {
    if (c.key === 'client' || problems.some((p) => p.key === c.key)) continue;
    if (!v[c.key]) {
      if (c.required) missing.push(c.key);
    } else if (errors[c.key]) bad(c.key, errors[c.key]);
  }
  // the freight rate: the client's own rate for this place, else the one in the file, else the general one of Settings
  if (client && !missing.length && !problems.length) {
    const settings = { ...ctx.settings, branchState: ctx.branchState, gstType: client.gstType ?? null };
    const terms = applyClientTerms(data, settings, { rates: await ctx.ratesOf(client.id), charges: chargesOf(client) });
    if (terms.ownRate) data.customRate = null; // a fixed client rate always wins over the file
    const calc = calculateBooking(terms.input, terms.settings);
    if (calc.ratePerKg === null) missing.push('customRate');
    else {
      // the file's amounts must agree with ours (within ₹1); the total may be before or with GST
      const off = (a, b) => Math.abs(a - b) > 1;
      if (given.fuelCharge !== undefined && off(given.fuelCharge, calc.fuelCharge)) bad('fuelCharge', `Excel ${rs(given.fuelCharge)}, our fuel charge ${rs(calc.fuelCharge)}`);
      if (given.amount !== undefined && off(given.amount, calc.totalCharge) && off(given.amount, calc.grandTotal)) {
        bad('amount', `Excel ${rs(given.amount)}, our amount ${rs(calc.totalCharge)} before GST (${rs(calc.grandTotal)} with GST)`);
      }
      // a rate typed for a new place becomes the client's rate when booked: the next rows of the file to that place use it
      if (!problems.length && !terms.ownRate && data.customRate !== null) (await ctx.ratesOf(client.id)).push({ state: data.destState, city: data.destCity.replace(/\s+/g, ' '), rate: data.customRate });
    }
  }
  return { data, client, missing: KEYS.filter((k) => missing.includes(k)), problems };
}

const rs = (n) => `₹ ${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// For the preview: what would happen to each row (nothing is saved)
export async function previewRows(rows, partyId, user) {
  const ctx = await context(user);
  const party = partyId ? ctx.parties.find((p) => p.id === Number(partyId)) || null : null;
  const dockets = rows.map((r) => String(r.values?.docketNumber || '').trim()).filter(Boolean);
  const booked = new Set((await prisma.booking.findMany({ where: { docketNumber: { in: dockets } }, select: { docketNumber: true } })).map((b) => b.docketNumber));
  const seen = new Map();
  const out = [];
  for (const r of rows) {
    const c = await checkRow(r.values, ctx, party);
    const d = c.data.docketNumber;
    let status = c.missing.length || c.problems.length ? 'pending' : 'ready';
    if (d && booked.has(d)) {
      status = 'skip';
      c.missing = [];
      c.problems = [];
    }
    else if (d && seen.has(d)) {
      c.problems.push({ key: 'docketNumber', text: `Docket ${d} is also in row ${seen.get(d)} of this file` });
      status = 'pending';
    }
    if (d && !seen.has(d)) seen.set(d, r.row);
    out.push({ row: r.row, values: r.values, client: c.client?.name || '', missing: c.missing, problems: c.problems, status });
  }
  return out;
}

const shape = (r) => ({ id: r.id, row: r.rowNumber, fileName: r.fileName, docketNumber: r.docketNumber, values: r.values, missing: r.missing, problems: r.problems, createdAt: r.createdAt, branch: r.branch?.name });

async function keepPending(tx, { branchId, user, fileName, row, values, missing, problems }) {
  const docketNumber = String(values.docketNumber || '').trim() || null;
  // the same docket imported again: update its pending row instead of a second one
  const old = docketNumber ? await tx.bookingImport.findFirst({ where: { branchId, docketNumber }, select: { id: true } }) : null;
  const data = { branchId, createdById: user.id, fileName, rowNumber: row, docketNumber, values, missing, problems };
  return old ? tx.bookingImport.update({ where: { id: old.id }, data }) : tx.bookingImport.create({ data });
}

// Books the ready rows, keeps the others as pending. Sent by the page in parts of up to 100 rows.
export async function importRows({ rows, partyId, fileName }, user) {
  if (!Array.isArray(rows) || !rows.length) throw new ImportError('No rows to import');
  if (rows.length > 100) throw new ImportError('Send at most 100 rows at a time');
  const branch = await bookingBranchFor(user);
  if (!branch) throw new ImportError('Your login is not linked to a branch');
  const name = String(fileName || '').slice(0, 120) || null;
  const ctx = await context(user);
  const party = partyId ? ctx.parties.find((p) => p.id === Number(partyId)) || null : null;
  if (partyId && !party) throw new ImportError('Client not found');
  // the client chosen on the page is written into the row, so a pending row keeps it
  const clean = rows.map((r) => {
    const values = Object.fromEntries(KEYS.map((k) => [k, String(r.values?.[k] ?? '').trim().slice(0, 300)]));
    if (!values.client && party) values.client = party.name;
    return { row: Number(r.row) || 0, values };
  });
  const checked = await previewRows(clean, null, user);
  const result = { booked: [], pending: [], skipped: [] };
  for (const r of checked) {
    if (r.status === 'skip') {
      result.skipped.push({ row: r.row, docketNumber: r.values.docketNumber });
      await prisma.bookingImport.deleteMany({ where: { branchId: branch.id, docketNumber: r.values.docketNumber } }); // booked meanwhile
      continue;
    }
    let { missing, problems } = r;
    if (r.status === 'ready') {
      const c = await checkRow(r.values, ctx);
      const made = await book(c, user, null);
      if (made.booking) {
        result.booked.push({ row: r.row, docketNumber: made.booking.docketNumber });
        await prisma.bookingImport.deleteMany({ where: { branchId: branch.id, docketNumber: made.booking.docketNumber } });
        continue;
      }
      ({ missing, problems } = made);
    }
    // its docket was booked by an earlier row of this file: nothing left to do
    if (r.values.docketNumber && await prisma.booking.findUnique({ where: { docketNumber: r.values.docketNumber }, select: { id: true } })) {
      result.skipped.push({ row: r.row, docketNumber: r.values.docketNumber });
      continue;
    }
    await keepPending(prisma, { branchId: branch.id, user, fileName: name, row: r.row, values: r.values, missing, problems });
    result.pending.push({ row: r.row, docketNumber: r.values.docketNumber, missing, problems });
  }
  return result;
}

// Makes the booking; a rule of the booking itself (rate, docket taken meanwhile) turns into missing / problems
async function book(c, user, branch) {
  try {
    return { booking: await createAccountBooking({ ...c.data, partyId: c.client.id }, user, branch) };
  } catch (err) {
    if (err instanceof DuplicateDocketError) return { missing: [], problems: [{ key: 'docketNumber', text: err.message }] };
    if (err instanceof BookingFieldError) {
      const [key, text] = Object.entries(err.fields)[0];
      if (key === 'customRate' && !c.data.customRate) return { missing: ['customRate'], problems: [] };
      return { missing: [], problems: [{ key: KEYS.includes(key) ? key : key === 'partyId' ? 'client' : 'docketNumber', text }] };
    }
    throw err;
  }
}

export async function pendingCount(branchId) {
  return prisma.bookingImport.count({ where: branchId ? { branchId } : {} });
}

export async function pendingRows(user, branchId = null) {
  const where = user.role === 'BRANCH' ? own(user) : branchId ? { branchId } : {};
  const rows = await prisma.bookingImport.findMany({ where, orderBy: [{ createdAt: 'asc' }, { rowNumber: 'asc' }], take: 1000, include: { branch: { select: { name: true } } } });
  return rows.map(shape);
}

async function ownRow(id, user) {
  const r = Number.isInteger(id) && id > 0 ? await prisma.bookingImport.findFirst({ where: { id, ...own(user) }, include: { branch: true } }) : null;
  if (!r) throw new ImportError('This imported row is not there any more. It may be booked or deleted already.', 404);
  return r;
}

// The filled-in row from the pending list: booked now, or saved again with what is still missing
export async function completeRow(id, values, user) {
  const r = await ownRow(id, user);
  const clean = Object.fromEntries(KEYS.map((k) => [k, String(values?.[k] ?? '').trim().slice(0, 300)]));
  const ctx = await context(user, r.branch);
  const c = await checkRow(clean, ctx);
  let { missing, problems } = c;
  if (!missing.length && !problems.length) {
    const made = await book(c, user, r.branch);
    if (made.booking) {
      await prisma.bookingImport.delete({ where: { id: r.id } }).catch(() => {});
      return { booked: { id: made.booking.id, docketNumber: made.booking.docketNumber, grandTotal: Number(made.booking.grandTotal) } };
    }
    ({ missing, problems } = made);
  }
  const saved = await prisma.bookingImport.update({
    where: { id: r.id }, data: { values: clean, missing, problems, docketNumber: clean.docketNumber || null }, include: { branch: { select: { name: true } } },
  });
  return { row: shape(saved) };
}

export async function deleteRow(id, user) {
  const r = await ownRow(id, user);
  await prisma.bookingImport.delete({ where: { id: r.id } });
  return { ok: true };
}

// The column format of a client (or the general one, partyId null), kept for the next import
export async function getFormat(partyId, user) {
  const id = Number(partyId) || null;
  if (id && !(await prisma.party.findFirst({ where: { id, ...own(user) }, select: { id: true } }))) throw new ImportError('Client not found', 404);
  const f = await prisma.importFormat.findFirst({ where: { partyId: id } });
  return f ? cleanFormat(f) : null;
}

export async function saveFormat(partyId, format, user) {
  const id = Number(partyId) || null;
  if (id && !(await prisma.party.findFirst({ where: { id, ...own(user) }, select: { id: true } }))) throw new ImportError('Client not found', 404);
  const data = { ...cleanFormat(format), updatedById: user.id };
  const old = await prisma.importFormat.findFirst({ where: { partyId: id }, select: { id: true } });
  if (old) await prisma.importFormat.update({ where: { id: old.id }, data });
  else await prisma.importFormat.create({ data: { partyId: id, ...data } });
  return cleanFormat(data);
}
