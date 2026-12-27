// Clients (account holders / parties).
// Admin: all clients. Branch: only its own clients (add / edit too).
// Client login: only GET /me/history (its own shipments and bills, read-only).
import { Router } from 'express';
import { prisma } from '../../db.js';
import { INDIA_STATES } from '../../lib/india-states.js';
import { isValidEmail, normalizeEmail } from '../../lib/security.js';
import { scopeBranchId } from '../../lib/period.js';
import { partyHistory } from '../reports/reports.service.js';

export const partiesRouter = Router();

export const MAX_EXTRA = 10;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const partySelect = {
  id: true,
  name: true,
  contactPerson: true,
  phone: true,
  email: true,
  extraEmails: true,
  gstNumber: true,
  gstType: true,
  address: true,
  city: true,
  state: true,
  creditLimit: true,
  isActive: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true, city: true, state: true } },
  login: { select: { id: true, username: true, isActive: true } },
};

// A client login: its own history
partiesRouter.get('/me/history', async (req, res) => {
  if (req.user.role !== 'PARTY' || !req.user.party) return res.status(403).json({ error: 'Only for client logins' });
  const party = await prisma.party.findUnique({ where: { id: req.user.party.id }, select: partySelect });
  res.json(await partyHistory(party, req.query.month));
});

// Everything below: admin and branch logins only
partiesRouter.use((req, res, next) => {
  if (req.user.role === 'PARTY') return res.status(403).json({ error: 'You do not have permission for this' });
  next();
});

// Finds a client the logged-in admin/branch may see
async function findParty(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return null;
  const party = await prisma.party.findUnique({ where: { id }, select: partySelect });
  if (!party || (req.user.role === 'BRANCH' && party.branch.id !== req.user.branch?.id)) return null;
  return party;
}

function validate(b, user, { partial = false } = {}) {
  const fields = {};
  const data = {};
  const text = (k, label, { required = false, max = 120 } = {}) => {
    if (b[k] === undefined && partial) return;
    const v = String(b[k] ?? '').trim();
    if (!v && required) fields[k] = `${label} is required`;
    else if (v.length > max) fields[k] = `${label} is too long`;
    else data[k] = v || null;
  };
  text('name', 'Client name', { required: true });
  text('contactPerson', 'Contact person');
  text('phone', 'Phone', { max: 30 });
  text('address', 'Billing address', { max: 400 });
  text('city', 'City');
  if (!(b.state === undefined && partial)) {
    const st = String(b.state ?? '').trim();
    if (st && !INDIA_STATES.includes(st)) fields.state = 'Select a state from the list';
    else data.state = st || null;
  }
  if (!(b.email === undefined && partial)) {
    const email = normalizeEmail(b.email);
    if (email && !isValidEmail(email)) fields.email = 'Enter a valid email';
    else data.email = email || null;
  }
  // more email IDs (+ Add more email): clean, no repeats, not the main one again
  if (!(b.extraEmails === undefined && partial)) {
    const list = [...new Set((Array.isArray(b.extraEmails) ? b.extraEmails : []).map(normalizeEmail).filter(Boolean))];
    const bad = list.find((e) => !isValidEmail(e));
    if (bad) fields.extraEmails = `"${bad}" is not a valid email`;
    else if (list.length > MAX_EXTRA) fields.extraEmails = `At most ${MAX_EXTRA} more email IDs`;
    else data.extraEmails = list.filter((e) => e !== (data.email ?? normalizeEmail(b.email ?? '')));
  }
  if (!(b.gstNumber === undefined && partial)) {
    const g = String(b.gstNumber ?? '').trim().toUpperCase();
    if (g && !GSTIN_RE.test(g)) fields.gstNumber = 'GST number must be 15 characters, e.g. 24ABCDE1234F1Z5';
    else data.gstNumber = g || null;
  }
  if (!(b.gstType === undefined && partial)) {
    if (b.gstType && !['CGST_SGST', 'IGST'].includes(b.gstType)) fields.gstType = 'Tick CGST + SGST, or IGST';
    else data.gstType = b.gstType || null;
  }
  if (!(b.creditLimit === undefined && partial)) {
    if (b.creditLimit === '' || b.creditLimit === null || b.creditLimit === undefined) data.creditLimit = null;
    else if (!(Number(b.creditLimit) >= 0) || Number(b.creditLimit) > 1e10) fields.creditLimit = 'Credit limit must be 0 or more';
    else data.creditLimit = Number(b.creditLimit);
  }
  // Branch: the admin chooses; a branch login always adds to its own branch
  if (user.role === 'BRANCH') {
    if (!partial) data.branchId = user.branch?.id;
  } else if (!(b.branchId === undefined && partial)) {
    const id = Number(b.branchId);
    if (!Number.isInteger(id) || id < 1) fields.branchId = 'Select a branch';
    else data.branchId = id;
  }
  if (b.isActive !== undefined) data.isActive = b.isActive === true;
  return { fields, data };
}

// The client's GST type also goes on its saved account bookings, so old and new dockets on a bill agree.
// No type = automatic again (booking branch's state against the destination). Only the GST split and grand total change.
const applyClientGst = (partyId) => prisma.$executeRaw`
  UPDATE bookings b SET
    gst_type = w.type, cgst_amount = w.half, sgst_amount = w.half, igst_amount = w.igst,
    gst_amount = 2 * w.half + w.igst, grand_total = b.total_charge + 2 * w.half + w.igst, updated_at = now()
  FROM (
    SELECT x.id, x.type,
      CASE WHEN x.type = 'CGST_SGST' THEN ROUND(x.total_charge * x.gst_rate / 200, 2) ELSE 0 END AS half,
      CASE WHEN x.type = 'IGST' THEN ROUND(x.total_charge * x.gst_rate / 100, 2) ELSE 0 END AS igst
    FROM (
      SELECT k.id, k.total_charge, k.gst_rate, COALESCE(p.gst_type,
        (CASE WHEN LOWER(TRIM(k.origin_state)) = LOWER(TRIM(k.dest_state)) THEN 'CGST_SGST' ELSE 'IGST' END)::"GstType") AS type
      FROM bookings k JOIN parties p ON p.id = k.party_id
      WHERE p.id = ${partyId} AND k.booking_type = 'ACCOUNT'
    ) x
  ) w
  WHERE b.id = w.id AND b.gst_type <> w.type`;

async function checkBranch(fields, branchId) {
  if (!branchId || fields.branchId) return;
  const br = await prisma.branch.findUnique({ where: { id: branchId } });
  if (!br) fields.branchId = 'Select a branch';
  else if (!br.isActive) fields.branchId = 'This branch is disabled';
}

// GET /api/parties?active=1  ->  clients for lists and dropdowns
partiesRouter.get('/', async (req, res) => {
  const branchId = scopeBranchId(req.query, req.user);
  const parties = await prisma.party.findMany({
    where: { ...(branchId ? { branchId } : {}), ...(req.query.active === '1' ? { isActive: true } : {}) },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, isActive: true, gstType: true, branch: { select: { id: true, name: true, code: true } }, login: { select: { id: true } } },
  });
  res.json({ parties });
});

partiesRouter.get('/:id', async (req, res) => {
  const party = await findParty(req);
  if (!party) return res.status(404).json({ error: 'Client not found' });
  res.json({ party });
});

// GET /api/parties/:id/history?month=2026-12
partiesRouter.get('/:id/history', async (req, res) => {
  const party = await findParty(req);
  if (!party) return res.status(404).json({ error: 'Client not found' });
  res.json(await partyHistory(party, req.query.month));
});

partiesRouter.post('/', async (req, res) => {
  const { fields, data } = validate(req.body || {}, req.user);
  await checkBranch(fields, data.branchId);
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });
  const party = await prisma.party.create({ data, select: partySelect });
  res.status(201).json({ party });
});

partiesRouter.patch('/:id', async (req, res) => {
  const current = await findParty(req);
  if (!current) return res.status(404).json({ error: 'Client not found' });
  const { fields, data } = validate(req.body || {}, req.user, { partial: true });
  if (data.branchId) await checkBranch(fields, data.branchId);
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });

  const ops = [prisma.party.update({ where: { id: current.id }, data, select: partySelect })];
  // Deactivating a client also blocks its login right away (and the other way round)
  if (data.isActive !== undefined && current.login) {
    ops.push(prisma.user.update({ where: { id: current.login.id }, data: { isActive: data.isActive } }));
    if (!data.isActive) ops.push(prisma.session.deleteMany({ where: { userId: current.login.id } }));
  }
  if (data.gstType !== undefined && (data.gstType || current.gstType)) ops.push(applyClientGst(current.id));
  const [party] = await prisma.$transaction(ops);
  res.json({ party });
});
