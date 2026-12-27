// GSTR-1 return register: GST charged between two dates, arranged like the return (B2B, B2C large, B2C others, SAC).
// One document = a client's bill for these dates (same number as in ACB) or one cash docket. Cancelled bookings never counted.
import writeExcelFile from 'write-excel-file/node';
import { prisma } from '../../db.js';
import { SAC_CODE } from '../../lib/company.js';
import { STATE_CODES, stateOfGstin } from '../../lib/india-states.js';
import { isoDate, num, parseDate, scopeBranchId } from '../../lib/period.js';
import { billNumber } from '../acb/acb.service.js';
import { notesBetween } from '../credit-notes/credit-notes.service.js';

const MAX_BOOKINGS = 20_000;
export const B2C_LARGE = 100_000; // other-state document above this value to a customer without GST number: listed one by one
const MONEY = { taxable: 'totalCharge', cgst: 'cgstAmount', sgst: 'sgstAmount', igst: 'igstAmount', total: 'grandTotal' };
const KEYS = Object.keys(MONEY);

export class Gstr1Error extends Error {}

// Added in paise, so no rounding drift
function sum(rows, key) {
  return rows.reduce((s, r) => s + Math.round(r[key] * 100), 0) / 100;
}
const sums = (rows) => ({ ...Object.fromEntries(KEYS.map((k) => [k, sum(rows, k)])), dockets: rows.reduce((s, r) => s + (r.dockets ?? 1), 0) });

function groupBy(rows, key) {
  const groups = new Map();
  for (const r of rows) {
    const k = key(r);
    if (groups.has(k)) groups.get(k).push(r);
    else groups.set(k, [r]);
  }
  return [...groups.values()];
}

const placeText = (state) => (STATE_CODES[state] ? `${STATE_CODES[state]}-${state}` : state);

// Database rows -> the parts of the register
export function buildRegister(bookings, { from, to }, notes = []) {
  const dockets = bookings.map((b) => ({
    id: b.id,
    docketNumber: b.docketNumber,
    date: isoDate(b.bookingDate),
    type: b.bookingType,
    partyId: b.party?.id ?? null,
    name: b.party?.name || b.senderName,
    gstin: b.party?.gstNumber || '',
    // Place of supply: a client with GST number = the state of that number, everybody else = destination
    place: stateOfGstin(b.party?.gstNumber) || b.destState,
    origin: b.originState,
    gstType: b.gstType,
    rate: num(b.gstRate),
    ...Object.fromEntries(Object.entries(MONEY).map(([k, col]) => [k, num(b[col])])),
  }));

  // Client dockets with the same tax and place are one line of that client's bill; a cash docket is a document of its own
  const documents = groupBy(dockets, (d) => (d.type === 'ACCOUNT' && d.partyId ? [d.partyId, d.gstType, d.rate, d.place].join('|') : `docket ${d.id}`)).map((rows) => {
    const [d] = rows;
    const client = d.type === 'ACCOUNT' && d.partyId;
    return {
      key: client ? `${d.partyId}|${d.gstType}|${d.rate}|${d.place}` : `docket ${d.id}`,
      number: client ? billNumber(d.partyId, from, to) : d.docketNumber,
      date: client ? to : d.date,
      name: d.name,
      gstin: d.gstin,
      place: placeText(d.place),
      gstType: d.gstType,
      rate: d.rate,
      ...sums(rows),
      // Same state needs CGST + SGST, another state IGST. Anything else has to be checked before filing.
      check: Boolean(d.gstin) && rows.some((r) => r.rate > 0 && (r.origin === r.place) !== (r.gstType === 'CGST_SGST')),
    };
  });

  const b2b = documents.filter((d) => d.gstin).sort((a, b) => a.name.localeCompare(b.name) || a.gstType.localeCompare(b.gstType) || a.rate - b.rate);
  const noGstin = documents.filter((d) => !d.gstin);
  const isLarge = (d) => d.gstType === 'IGST' && d.total > B2C_LARGE;
  const b2cLarge = noGstin.filter(isLarge).sort((a, b) => a.date.localeCompare(b.date));
  const b2cOthers = groupBy(noGstin.filter((d) => !isLarge(d)), (d) => [d.place, d.gstType, d.rate].join('|'))
    .map((rows) => ({ key: [rows[0].place, rows[0].gstType, rows[0].rate].join('|'), place: rows[0].place, gstType: rows[0].gstType, rate: rows[0].rate, ...sums(rows) }))
    .sort((a, b) => a.place.localeCompare(b.place) || a.gstType.localeCompare(b.gstType) || a.rate - b.rate);
  const sac = groupBy(dockets, (d) => d.rate).map((rows) => ({ key: rows[0].rate, sac: SAC_CODE, rate: rows[0].rate, ...sums(rows) })).sort((a, b) => a.rate - b.rate);
  const total = (rows) => ({ rows, totals: sums(rows) });
  // Credit notes we gave (damage / loss), with the GST they take back; CDNR = client with a GST number, CDNUR = without
  const cdn = notes.map((n) => ({
    key: `cn ${n.id}`, number: n.number, date: n.date, name: n.party.name, gstin: n.party.gstNumber || '', kind: n.party.gstNumber ? 'CDNR' : 'CDNUR',
    place: placeText(stateOfGstin(n.party.gstNumber) || n.party.state || n.party.branch.state), docket: n.docket?.number || '', reason: n.reasonText,
    gstType: n.gstType, rate: n.gstRate, taxable: n.amount, cgst: n.cgst, sgst: n.sgst, igst: n.igst, total: n.total, dockets: 1,
  }));

  return {
    from,
    to,
    totals: sums(dockets),
    b2b: total(b2b),
    b2cLarge: total(b2cLarge),
    b2cOthers: total(b2cOthers),
    sac: total(sac),
    cdn: total(cdn),
    noGstClients: [...new Set(dockets.filter((d) => d.type === 'ACCOUNT' && !d.gstin).map((d) => d.name))].sort(),
    dockets,
  };
}

export async function gstr1({ from, to, ...query }, user) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (!a || !b || Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) throw new Gstr1Error('Enter From date and To date');
  if (a > b) throw new Gstr1Error('From date is after To date');
  const branchId = scopeBranchId(query, user);
  const bookings = await prisma.booking.findMany({
    where: { bookingDate: { gte: a, lte: b }, currentStatus: { not: 'CANCELLED' }, ...(branchId ? { branchId } : {}) },
    orderBy: [{ bookingDate: 'asc' }, { id: 'asc' }],
    take: MAX_BOOKINGS + 1,
    select: {
      id: true, docketNumber: true, bookingDate: true, bookingType: true, senderName: true, originState: true, destState: true, gstType: true, gstRate: true,
      ...Object.fromEntries(Object.values(MONEY).map((c) => [c, true])),
      party: { select: { id: true, name: true, gstNumber: true } },
    },
  });
  if (bookings.length > MAX_BOOKINGS) throw new Gstr1Error(`More than ${MAX_BOOKINGS} dockets in these dates. Choose a shorter date range.`);
  return buildRegister(bookings, { from, to }, await notesBetween({ gte: a, lte: b }, branchId));
}

// ---------- Excel: one sheet per part, like the return ----------
const day = (iso) => new Date(`${iso}T00:00:00Z`);
// heading, width, value, Excel type
const AMOUNTS = [['Taxable Value', 'taxable'], ['CGST', 'cgst'], ['SGST', 'sgst'], ['IGST', 'igst'], ['Total Value', 'total']].map(([head, k]) => [head, 15, (r) => r[k], Number, k]);
const RATE = ['GST Rate %', 11, (r) => r.rate, Number];
const PLACE = ['Place of Supply', 24, (r) => r.place, String];
const COUNT = ['Dockets', 9, (r) => r.dockets, Number, 'dockets'];
const DOC = [['Bill / Docket No.', 25, (r) => r.number, String], ['Date', 13, (r) => day(r.date), Date]];
const SHEETS = [
  ['B2B', 'b2b', [['Client GSTIN', 19, (r) => r.gstin, String], ['Client Name', 32, (r) => r.name, String], ...DOC, PLACE, RATE, COUNT, ...AMOUNTS, ['Check', 30, (r) => (r.check ? 'GST type does not match the state' : ''), String]]],
  ['B2C Large', 'b2cLarge', [['Customer Name', 32, (r) => r.name, String], ...DOC, PLACE, RATE, COUNT, ...AMOUNTS]],
  ['B2C Others', 'b2cOthers', [PLACE, RATE, COUNT, ...AMOUNTS]],
  ['SAC Summary', 'sac', [['SAC Code', 12, (r) => r.sac, String], RATE, COUNT, ...AMOUNTS]],
  ['Credit Notes', 'cdn', [['Type', 8, (r) => r.kind, String], ['Client GSTIN', 19, (r) => r.gstin, String], ['Client Name', 32, (r) => r.name, String], ['Note No.', 12, (r) => r.number, String], ['Note Date', 13, (r) => day(r.date), Date], ['Docket', 16, (r) => r.docket, String], ['Reason', 24, (r) => r.reason, String], PLACE, RATE, ...AMOUNTS]],
];
const DOCKETS = [
  ['Docket No.', 18, (r) => r.docketNumber, String], ['Date', 13, (r) => day(r.date), Date], ['Type', 11, (r) => (r.type === 'CASH' ? 'Cash' : 'Account'), String],
  ['Party Name', 32, (r) => r.name, String], ['GSTIN', 19, (r) => r.gstin, String], ['Place of Supply', 24, (r) => placeText(r.place), String], RATE, ...AMOUNTS,
];

function sheet(name, columns, rows, totals) {
  const cell = (value, type, extra) => (value === '' || value === undefined ? { value: null, borderStyle: 'thin', ...extra }
    : { value, type, borderStyle: 'thin', ...(type === Date ? { format: 'dd-mmm-yyyy' } : {}), ...extra });
  const bold = { fontWeight: 'bold', backgroundColor: '#dbe7fb' };
  return {
    sheet: name,
    stickyRowsCount: 1,
    orientation: 'landscape',
    columns: columns.map(([, width]) => ({ width })),
    data: [
      columns.map(([head]) => cell(head, String, bold)),
      ...rows.map((r) => columns.map(([, , get, type, k]) => cell(get(r), type, k && k !== 'dockets' ? { format: '#,##0.00' } : {}))),
      columns.map(([, , , type, k], i) => (k ? cell(totals[k], type, { ...bold, ...(k === 'dockets' ? {} : { format: '#,##0.00' }) }) : cell(i === 0 ? 'Total' : '', String, bold))),
    ],
  };
}

export const gstr1Excel = (reg) => writeExcelFile([
  ...SHEETS.map(([name, part, columns]) => sheet(name, columns, reg[part].rows, reg[part].totals)),
  sheet('All Dockets', DOCKETS, reg.dockets, reg.totals),
]).toBuffer();
