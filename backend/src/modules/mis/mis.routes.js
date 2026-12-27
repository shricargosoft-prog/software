// MIS report (admin: every branch, branch login: own branch only)
import { Router } from 'express';
import { config } from '../../config.js';
import { prisma } from '../../db.js';
import { mailConfigured } from '../../lib/mailer.js';
import { parseDate } from '../../lib/period.js';
import { isValidEmail, normalizeEmail } from '../../lib/security.js';
import { mailClients, mailReport, misAll, misExcel, misFileName, misPage, misParties, saveEdit, setHidden } from './mis.service.js';

export const misRouter = Router();
const MAX_EMAILS = 50;

// GET /api/mis?find=&partyId=&sender=&from=&to=&page=
misRouter.get('/', async (req, res) => res.json(await misPage(req.query, req.user)));

misRouter.get('/parties', async (req, res) => {
  res.json({ ...(await misParties(req.query, req.user)), mailReady: mailConfigured() });
});

// GET /api/mis/excel?(same filters)&name=  ->  .xlsx file
misRouter.get('/excel', async (req, res) => {
  const rows = await misAll(req.query, req.user);
  if (!rows) return res.status(400).json({ error: 'Too many bookings for one file. Choose a shorter date range.' });
  res.attachment(misFileName(String(req.query.name || '')));
  res.send(await misExcel(rows));
});

// ["A@x.com", ...] -> { emails (clean, no repeats), bad }
export function readEmails(value) {
  const emails = [...new Set((Array.isArray(value) ? value : []).map(normalizeEmail).filter(Boolean))];
  return { emails, bad: emails.find((e) => !isValidEmail(e)) };
}

function readDates(b) {
  const dates = {};
  if (parseDate(b.from)) dates.from = b.from;
  if (parseDate(b.to)) dates.to = b.to;
  return dates;
}

// Checks shared by both send buttons
misRouter.use(['/email', '/email-clients'], (req, res, next) => {
  if (!mailConfigured() && config.isProd) {
    return res.status(503).json({ error: 'Email is not set up on the server yet, so nothing was sent. Download the Excel file instead.' });
  }
  const b = (req.body ??= {});
  if (b.from && b.to && b.from > b.to) return res.status(400).json({ error: 'From date is after To date' });
  next();
});

// POST { emails: [], cc: [], partyId or sender, from, to } -> one party's report to the typed addresses
misRouter.post('/email', async (req, res) => {
  const b = req.body;
  const to = readEmails(b.emails);
  const cc = readEmails(b.cc);
  if (!to.emails.length) return res.status(400).json({ error: 'Enter at least one email ID' });
  const bad = to.bad || cc.bad;
  if (bad) return res.status(400).json({ error: `"${bad}" is not a valid email ID` });
  if (to.emails.length + cc.emails.length > MAX_EMAILS) return res.status(400).json({ error: `At most ${MAX_EMAILS} email IDs at a time` });

  let party = null;
  const id = Number(b.partyId);
  if (Number.isInteger(id) && id > 0) {
    party = await prisma.party.findFirst({
      where: { id, ...(req.user.role === 'BRANCH' ? { branchId: req.user.branch?.id ?? -1 } : {}) },
      select: { id: true, name: true },
    });
  } else if (String(b.sender || '').trim()) party = { name: String(b.sender).trim().slice(0, 200) };
  if (!party) return res.status(400).json({ error: 'Select the party' });

  try {
    const dockets = await mailReport({ to: to.emails, cc: cc.emails, party, dates: readDates(b) }, req.user);
    if (!dockets) return res.status(400).json({ error: `${party.name} has no bookings in these dates, so nothing was sent` });
    res.json({ dockets, party: party.name, printed: !mailConfigured() });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('[mis] mail failed:', err.message);
    res.status(502).json({ error: 'The email could not be sent. Please try again.' });
  }
});

// POST { emails: [], from, to } -> every client gets its own report
misRouter.post('/email-clients', async (req, res) => {
  const { emails, bad } = readEmails(req.body.emails);
  if (!emails.length) return res.status(400).json({ error: 'Enter at least one party email' });
  if (bad) return res.status(400).json({ error: `"${bad}" is not a valid email ID` });
  if (emails.length > MAX_EMAILS) return res.status(400).json({ error: `At most ${MAX_EMAILS} parties at a time` });
  res.json({ results: await mailClients({ emails, dates: readDates(req.body) }, req.user), printed: !mailConfigured() });
});

// Edits in the report are only what the client sees: the booking, bills, ledger and status never change
const sendError = (res, err) => {
  if (err.status) return res.status(err.status).json({ error: err.message });
  throw err;
};
// PATCH /api/mis/rows/:id { values: { docketNumber, bookingDate, ..., status } }  ({} = back to the real values)
misRouter.patch('/rows/:id', async (req, res) => {
  try { res.json(await saveEdit(req.params.id, req.body?.values, req.user)); } catch (err) { sendError(res, err); }
});
// DELETE /api/mis/rows/:id = take the row out of the MIS report; POST /rows/:id/restore = bring it back
misRouter.delete('/rows/:id', async (req, res) => {
  try { res.json(await setHidden(req.params.id, true, req.user)); } catch (err) { sendError(res, err); }
});
misRouter.post('/rows/:id/restore', async (req, res) => {
  try { res.json(await setHidden(req.params.id, false, req.user)); } catch (err) { sendError(res, err); }
});
