// Daily Booking Report (Operations): every booking of one day with every saved detail, and the day's totals.
// Admin: every branch or one (?branchId=), branch login: its own branch only. Cancelled bookings are listed
// (marked) but never counted in the totals.
import writeExcelFile from 'write-excel-file/node';
import { prisma } from '../../db.js';
import { isoDate, num, parseDate, scopeBranchId, todayIST } from '../../lib/period.js';
import { STATUS_LABELS } from '../mis/mis.service.js';

export const MAX_ROWS = 5000;
const TYPES = ['CASH', 'ACCOUNT'];

export class ReportError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// "2026-12-27" (empty = today); a day after today is refused
export function readDay(raw, today = todayIST()) {
  const value = String(raw || '').trim() || today;
  const d = parseDate(value);
  if (!d || isoDate(d) !== value) throw new ReportError('Choose a valid date');
  if (value > today) throw new ReportError('The date cannot be after today');
  return { day: value, d };
}

const select = {
  id: true, docketNumber: true, bookingDate: true, bookingType: true, toPay: true, createdAt: true,
  senderName: true, receiverName: true, originState: true, destCity: true, destState: true,
  invoiceNumber: true, invoiceAmount: true, invoices: true,
  totalBoxes: true, actualWeight: true, volumetricWeight: true, chargeableWeight: true,
  ratePerKg: true, fuelPercent: true, freightCharge: true, fuelCharge: true, docketCharge: true, handlingCharge: true, odaCharge: true, totalCharge: true,
  gstType: true, gstRate: true, cgstAmount: true, sgstAmount: true, igstAmount: true, gstAmount: true, grandTotal: true,
  currentStatus: true,
  branch: { select: { name: true, city: true } },
  party: { select: { name: true } },
  createdBy: { select: { name: true } },
  dimensions: { select: { lengthCm: true, widthCm: true, heightCm: true, quantity: true }, orderBy: { id: 'asc' } },
  ewayBills: { select: { ewayBillNumber: true }, orderBy: { id: 'asc' } },
};

const time = (d) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const size = (v) => String(num(v)).replace(/\.0+$/, '');

export function toRow(b, serial) {
  const invoices = Array.isArray(b.invoices) && b.invoices.length
    ? b.invoices.map((i) => ({ number: String(i.number || ''), amount: num(i.amount) }))
    : b.invoiceNumber || b.invoiceAmount ? [{ number: b.invoiceNumber || '', amount: num(b.invoiceAmount) }] : [];
  return {
    serial,
    id: b.id,
    docket: b.docketNumber,
    time: time(b.createdAt),
    type: b.bookingType,
    toPay: b.toPay,
    client: b.bookingType === 'ACCOUNT' ? b.party?.name || b.senderName : b.senderName,
    receiver: b.receiverName,
    from: b.branch?.city || b.originState,
    branch: b.branch?.name || '',
    to: `${b.destCity}, ${b.destState}`,
    invoices,
    invoiceNumber: invoices.map((i) => i.number).filter(Boolean).join(', '),
    invoiceAmount: invoices.reduce((s, i) => s + i.amount, 0),
    eway: b.ewayBills.map((e) => e.ewayBillNumber),
    boxes: b.totalBoxes,
    dims: b.dimensions.map((x) => `${size(x.lengthCm)}×${size(x.widthCm)}×${size(x.heightCm)}${x.quantity > 1 ? ` ×${x.quantity}` : ''}`),
    actual: num(b.actualWeight),
    volumetric: num(b.volumetricWeight),
    chargeable: num(b.chargeableWeight),
    rate: num(b.ratePerKg),
    fuelPercent: num(b.fuelPercent),
    freight: num(b.freightCharge),
    fuel: num(b.fuelCharge),
    docketCharge: num(b.docketCharge),
    handling: num(b.handlingCharge),
    oda: num(b.odaCharge),
    taxable: num(b.totalCharge),
    gstType: b.gstType,
    gstRate: num(b.gstRate),
    cgst: num(b.cgstAmount),
    sgst: num(b.sgstAmount),
    igst: num(b.igstAmount),
    gst: num(b.gstAmount),
    total: num(b.grandTotal),
    status: b.currentStatus,
    statusText: STATUS_LABELS[b.currentStatus] || b.currentStatus,
    cancelled: b.currentStatus === 'CANCELLED',
    by: b.createdBy?.name || '',
  };
}

// Totals in paise (no rounding drift); cancelled bookings are left out
const MONEY = ['freight', 'fuel', 'docketCharge', 'handling', 'oda', 'taxable', 'cgst', 'sgst', 'igst', 'gst', 'total', 'invoiceAmount'];
export function dayTotals(rows) {
  const t = { bookings: 0, cancelled: 0, boxes: 0, actual: 0, chargeable: 0, cash: { bookings: 0, total: 0 }, account: { bookings: 0, total: 0 }, toPay: { bookings: 0, total: 0 } };
  const paise = Object.fromEntries(MONEY.map((k) => [k, 0]));
  const kg = { actual: 0, chargeable: 0 };
  const part = { cash: 0, account: 0, toPay: 0 };
  for (const r of rows) {
    if (r.cancelled) { t.cancelled += 1; continue; }
    t.bookings += 1;
    t.boxes += r.boxes;
    kg.actual += Math.round(r.actual * 100);
    kg.chargeable += Math.round(r.chargeable * 100);
    for (const k of MONEY) paise[k] += Math.round(r[k] * 100);
    const kind = r.type === 'ACCOUNT' ? 'account' : 'cash';
    t[kind].bookings += 1;
    part[kind] += Math.round(r.total * 100);
    if (r.toPay) { t.toPay.bookings += 1; part.toPay += Math.round(r.total * 100); }
  }
  for (const k of MONEY) t[k] = paise[k] / 100;
  t.actual = kg.actual / 100;
  t.chargeable = kg.chargeable / 100;
  for (const k of ['cash', 'account', 'toPay']) t[k].total = part[k] / 100;
  return t;
}

// query: date, branchId (admin), type (CASH / ACCOUNT), find (docket, client / sender, receiver, city)
export async function dailyReport(query, user) {
  const { day, d } = readDay(query.date);
  const where = { bookingDate: d };
  const branchId = scopeBranchId(query, user);
  if (branchId) where.branchId = branchId;
  if (TYPES.includes(query.type)) where.bookingType = query.type;
  const find = String(query.find || '').trim().slice(0, 60);
  if (find) {
    const has = { contains: find, mode: 'insensitive' };
    where.OR = [{ docketNumber: has }, { senderName: has }, { receiverName: has }, { party: { name: has } }, { destCity: has }, { invoiceNumber: has }];
  }
  const found = await prisma.booking.findMany({ where, select, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_ROWS + 1 });
  if (found.length > MAX_ROWS) throw new ReportError(`More than ${MAX_ROWS} bookings on this day: choose one branch or type`);
  const rows = found.map((b, i) => toRow(b, i + 1));
  const branch = branchId ? await prisma.branch.findUnique({ where: { id: branchId }, select: { name: true } }) : null;
  return { date: day, branch: branch?.name || null, rows, totals: dayTotals(rows) };
}

// ---------- Excel ----------
const GST_TEXT = { CGST_SGST: 'CGST + SGST', IGST: 'IGST' };
const COLUMNS = [
  ['Sr.', 6, (r) => r.serial, Number],
  ['Docket No.', 16, (r) => r.docket, String],
  ['Time', 10, (r) => r.time, String],
  ['Type', 10, (r) => (r.type === 'ACCOUNT' ? 'Account' : 'Cash'), String],
  ['To Pay', 8, (r) => (r.toPay ? 'TO PAY' : ''), String],
  ['Client / Sender', 28, (r) => r.client, String],
  ['Receiver', 26, (r) => r.receiver, String],
  ['From', 14, (r) => r.from, String],
  ['To', 26, (r) => r.to, String],
  ['Invoice No.', 18, (r) => r.invoiceNumber, String],
  ['Invoice Amount', 14, (r) => r.invoiceAmount || null, Number],
  ['E-way Bills', 18, (r) => r.eway.join(', '), String],
  ['Boxes', 7, (r) => r.boxes, Number],
  ['Dimensions (cm)', 20, (r) => r.dims.join(', '), String],
  ['Actual Wt (kg)', 12, (r) => r.actual, Number],
  ['Vol. Wt (kg)', 12, (r) => r.volumetric, Number],
  ['Chg. Wt (kg)', 12, (r) => r.chargeable, Number],
  ['Rate / kg', 10, (r) => r.rate || null, Number],
  ['Freight', 12, (r) => r.freight, Number],
  ['Fuel', 10, (r) => r.fuel, Number],
  ['Docket Charge', 10, (r) => r.docketCharge, Number],
  ['Handling', 10, (r) => r.handling, Number],
  ['ODA', 10, (r) => r.oda, Number],
  ['Total (before GST)', 14, (r) => r.taxable, Number],
  ['GST Type', 12, (r) => `${GST_TEXT[r.gstType] || r.gstType} ${r.gstRate}%`, String],
  ['CGST', 10, (r) => r.cgst, Number],
  ['SGST', 10, (r) => r.sgst, Number],
  ['IGST', 10, (r) => r.igst, Number],
  ['Grand Total', 14, (r) => r.total, Number],
  ['Status', 20, (r) => r.statusText, String],
  ['Branch', 16, (r) => r.branch, String],
  ['Booked By', 16, (r) => r.by, String],
];
const TOTAL_OF = { 'Boxes': 'boxes', 'Actual Wt (kg)': 'actual', 'Chg. Wt (kg)': 'chargeable', 'Invoice Amount': 'invoiceAmount', 'Freight': 'freight', 'Fuel': 'fuel', 'Docket Charge': 'docketCharge', 'Handling': 'handling', 'ODA': 'oda', 'Total (before GST)': 'taxable', 'CGST': 'cgst', 'SGST': 'sgst', 'IGST': 'igst', 'Grand Total': 'total' };

export function dailyExcel({ rows, totals }) {
  const cell = (value, type, extra = {}) => (value === null || value === '' ? { value: null, borderStyle: 'thin', ...extra } : { value, type, borderStyle: 'thin', ...extra });
  const head = COLUMNS.map(([value]) => ({ value, type: String, fontWeight: 'bold', backgroundColor: '#dbe7fb', borderStyle: 'thin', wrap: true }));
  const body = rows.map((r) => COLUMNS.map(([, , get, type]) => cell(get(r), type, r.cancelled ? { color: '#9a9a9a' } : {})));
  const foot = COLUMNS.map(([name], i) => (i === 1
    ? cell(`Total: ${totals.bookings} booking${totals.bookings === 1 ? '' : 's'}${totals.cancelled ? ` (${totals.cancelled} cancelled not counted)` : ''}`, String, { fontWeight: 'bold' })
    : cell(TOTAL_OF[name] ? totals[TOTAL_OF[name]] : null, Number, { fontWeight: 'bold', backgroundColor: '#f2f4f7' })));
  return writeExcelFile([head, ...body, foot], {
    sheet: 'Daily Booking Report', stickyRowsCount: 1, orientation: 'landscape', columns: COLUMNS.map(([, width]) => ({ width })),
  }).toBuffer();
}

export const dailyFileName = (day, branch) =>
  `Daily-Booking-Report-${day}${branch ? `-${branch.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}` : ''}.xlsx`;

