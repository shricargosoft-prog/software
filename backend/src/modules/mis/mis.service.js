// MIS report: one row per docket (who, from, to, boxes, EDD / ADD, status), as a list, an Excel file and by email.
import writeExcelFile from 'write-excel-file/node';
import { prisma } from '../../db.js';
import { COMPANY } from '../../lib/company.js';
import { sendMail } from '../../lib/mailer.js';
import { isoDate, parseDate, scopeBranchId, todayIST } from '../../lib/period.js';
import { bookingWhere } from '../bookings/bookings.list.js';
import { getSettings } from '../settings/settings.service.js';
import { expectedDelivery } from './edd.js';

const PAGE_SIZE = 50;
export const MAX_EXPORT = 20_000;

// Same words as frontend/lib/tracking.js (a test checks)
export const STATUS_LABELS = {
  BOOKED: 'Booked',
  OUTWARD: 'In Transit',
  INWARD: 'Reached at Godown',
  OUT_FOR_DELIVERY: 'Out for Delivery',
  CROSSING: 'Handed to delivery partner',
  DELIVERY_FAILED: 'Delivery attempt failed',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const select = {
  id: true, docketNumber: true, bookingDate: true, bookingType: true, senderName: true, receiverName: true,
  originState: true, destCity: true, destState: true, invoiceNumber: true, totalBoxes: true, actualWeight: true,
  currentStatus: true,
  branch: { select: { city: true } },
  party: { select: { id: true, name: true } },
  pod: { select: { bookingId: true } },
  trackingEvents: { where: { status: 'DELIVERED' }, orderBy: { createdAt: 'desc' }, take: 1, select: { createdAt: true } },
};

export function toRow(b, serial, settings) {
  const edd = expectedDelivery(b.bookingDate, b.originState, b.destState, settings);
  const delivered = b.currentStatus === 'DELIVERED' ? b.trackingEvents[0]?.createdAt : null;
  return {
    serial,
    id: b.id,
    docketNumber: b.docketNumber,
    bookingDate: isoDate(b.bookingDate),
    partyId: b.party?.id ?? null, // null = walk-in sender
    sender: b.party?.name || b.senderName,
    from: b.branch?.city || b.originState,
    receiver: b.receiverName,
    to: `${b.destCity}, ${b.destState}`,
    invoiceNumber: b.invoiceNumber || '',
    boxes: b.totalBoxes,
    weight: Number(b.actualWeight),
    edd: isoDate(edd),
    add: delivered ? todayIST(delivered) : null, // the date in India
    status: b.currentStatus,
    hasPod: Boolean(b.pod),
  };
}

// query: from, to, and one of find (docket / party text), partyId, sender (walk-in name)
const misWhere = (query, user) => bookingWhere({ ...query, month: 'all' }, user);
const orderBy = [{ bookingDate: 'desc' }, { id: 'desc' }];

export async function misPage(query, user) {
  const where = misWhere(query, user);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [settings, count, rows] = await Promise.all([
    getSettings(),
    prisma.booking.count({ where }),
    prisma.booking.findMany({ where, orderBy, select, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  const start = (page - 1) * PAGE_SIZE;
  return { rows: rows.map((b, i) => toRow(b, start + i + 1, settings)), count, page, pageSize: PAGE_SIZE, pages: Math.max(1, Math.ceil(count / PAGE_SIZE)) };
}

// Every row of the filter, or null when there are too many for one file
export async function misAll(query, user) {
  const [settings, rows] = await Promise.all([
    getSettings(),
    prisma.booking.findMany({ where: misWhere(query, user), orderBy, select, take: MAX_EXPORT + 1 }),
  ]);
  return rows.length > MAX_EXPORT ? null : rows.map((b, i) => toRow(b, i + 1, settings));
}

const day = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
// heading, column width, value, Excel type
const COLUMNS = [
  ['Sr. No.', 8, (r) => r.serial, Number],
  ['Docket No.', 16, (r) => r.docketNumber, String],
  ['Booking Date', 14, (r) => day(r.bookingDate), Date],
  ['Sender Party Name', 28, (r) => r.sender, String],
  ['From', 16, (r) => r.from, String],
  ['Receiver Party Name', 28, (r) => r.receiver, String],
  ['To', 26, (r) => r.to, String],
  ['Invoice No.', 16, (r) => r.invoiceNumber, String],
  ['Boxes', 8, (r) => r.boxes, Number],
  ['Weight (kg)', 12, (r) => r.weight, Number],
  ['EDD', 14, (r) => day(r.edd), Date],
  ['ADD', 14, (r) => day(r.add), Date],
  ['Status', 22, (r) => STATUS_LABELS[r.status], String],
];

export function misExcel(rows) {
  const head = COLUMNS.map(([value]) => ({ value, type: String, fontWeight: 'bold', backgroundColor: '#dbe7fb', borderStyle: 'thin' }));
  const body = rows.map((r) => COLUMNS.map(([, , get, type]) => {
    const value = get(r);
    if (value === null || value === '') return { value: null, borderStyle: 'thin' };
    return { value, type, borderStyle: 'thin', ...(type === Date ? { format: 'dd-mmm-yyyy' } : {}) };
  }));
  return writeExcelFile([head, ...body], {
    sheet: 'MIS Report', stickyRowsCount: 1, orientation: 'landscape', columns: COLUMNS.map(([, width]) => ({ width })),
  }).toBuffer();
}

const niceDate = (d) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
export function periodText({ from, to }) {
  const a = parseDate(from);
  const b = parseDate(to);
  if (a && b) return `${niceDate(a)} to ${niceDate(b)}`;
  if (a) return `from ${niceDate(a)}`;
  return b ? `up to ${niceDate(b)}` : 'all dates';
}

export const misFileName = (name = '') =>
  `MIS-Report${name ? `-${name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)}` : ''}-${todayIST()}.xlsx`.replace('--', '-');

// Names for the party search: clients, then walk-in (cash) senders
export async function misParties(query, user) {
  const branchId = scopeBranchId(query, user);
  const scope = branchId ? { branchId } : {};
  const [clients, rows] = await Promise.all([
    prisma.party.findMany({ where: scope, orderBy: { name: 'asc' }, select: { id: true, name: true, email: true, extraEmails: true, isActive: true, branch: { select: { code: true } } } }),
    prisma.booking.groupBy({ by: ['senderName'], where: { bookingType: 'CASH', ...scope }, _max: { id: true }, orderBy: { _max: { id: 'desc' } }, take: 2000 }),
  ]);
  // "Ramesh" and "RAMESH" are one customer (the filter ignores capitals too)
  const senders = new Map();
  for (const { senderName } of rows) {
    const key = senderName.trim().toLowerCase();
    if (!senders.has(key)) senders.set(key, senderName.trim());
  }
  return { clients, senders: [...senders.values()] };
}

// One party's report as an email with the Excel file. Returns the number of dockets (0 = nothing sent).
export async function mailReport({ to, cc = [], party, dates }, user) {
  const query = { ...dates, ...(party.id ? { partyId: party.id } : { sender: party.name }) };
  const rows = await misAll(query, user);
  if (!rows) throw Object.assign(new Error('Too many bookings for one file. Choose a shorter date range.'), { status: 400 });
  if (!rows.length) return 0;
  const period = periodText(dates);
  await sendMail({
    to,
    cc,
    subject: `MIS Report – ${party.name} (${period})`,
    text: `Dear ${party.name},\n\nPlease find attached your MIS report (${period}) with ${rows.length} docket${rows.length === 1 ? '' : 's'}.\n\nRegards,\n${COMPANY.name}`,
    attachments: [{ filename: misFileName(party.name), content: await misExcel(rows) }],
  });
  return rows.length;
}

// Each address (main or one of its more emails) belongs to a client: that client gets only its own report
export async function mailClients({ emails, dates }, user) {
  const branchId = scopeBranchId({}, user);
  const clients = await prisma.party.findMany({
    where: { OR: [{ email: { in: emails } }, { extraEmails: { hasSome: emails } }], isActive: true, ...(branchId ? { branchId } : {}) },
    select: { id: true, name: true, email: true, extraEmails: true },
  });
  const jobs = emails.flatMap((email) => {
    const own = clients.filter((c) => c.email === email || c.extraEmails.includes(email));
    return own.length ? own.map((party) => ({ email, party })) : [{ email, party: null }];
  });
  const results = [];
  for (let i = 0; i < jobs.length; i += 5) {
    results.push(...await Promise.all(jobs.slice(i, i + 5).map(async ({ email, party }) => {
      if (!party) return { email, result: 'unknown' };
      try {
        const dockets = await mailReport({ to: [email], party, dates }, user);
        return { email, party: party.name, dockets, result: dockets ? 'sent' : 'empty' };
      } catch (err) {
        console.error(`[mis] mail to client ${party.id} failed:`, err.message);
        return { email, party: party.name, result: 'failed' };
      }
    })));
  }
  return results;
}
