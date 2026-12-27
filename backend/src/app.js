import express from 'express';
import { prisma } from './db.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { checkOrigin, loadUser, requireAuth, requirePasswordChanged, requireRole } from './modules/auth/session.js';
import { branchesRouter } from './modules/branches/branches.routes.js';
import { bookingsRouter } from './modules/bookings/bookings.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { publicTrackingRouter } from './modules/tracking/tracking.routes.js';
import { importsRouter } from './modules/imports/imports.routes.js';
import { partiesRouter } from './modules/parties/parties.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { operationsRouter } from './modules/operations/operations.routes.js';
import { misRouter } from './modules/mis/mis.routes.js';
import { dailyReportRouter } from './modules/daily-report/daily-report.routes.js';
import { acbRouter } from './modules/acb/acb.routes.js';
import { ledgerRouter } from './modules/ledger/ledger.routes.js';
import { creditNotesRouter } from './modules/credit-notes/credit-notes.routes.js';
import { gstr1Router } from './modules/gstr1/gstr1.routes.js';
import { ratesRouter } from './modules/rates/rates.routes.js';
import { expensesRouter } from './modules/expenses/expenses.routes.js';

export const app = express();

// Which proxies to trust for the real client IP (rate limits) and HTTPS.
// VPS behind nginx on the same machine: loopback (default). Vercel: TRUST_PROXY=true.
const trustProxy = process.env.TRUST_PROXY;
app.set('trust proxy', trustProxy === 'true' ? true : /^\d+$/.test(trustProxy || '') ? Number(trustProxy) : trustProxy || 'loopback');
app.disable('x-powered-by');
// Server-Timing header: how long the API itself took (visible in the browser's Network tab)
app.use((req, res, next) => {
  const start = process.hrtime.bigint();
  const writeHead = res.writeHead;
  res.writeHead = function (...args) {
    if (!res.headersSent) res.setHeader('Server-Timing', `app;dur=${(Number(process.hrtime.bigint() - start) / 1e6).toFixed(1)}`);
    return writeHead.apply(this, args);
  };
  next();
});
app.use(express.json({ limit: '1mb' }));
app.use(checkOrigin);
app.use(loadUser);

// Health check that also proves the database answers (no details leaked)
// Health + speed check: dbMs = one round trip to the database from where the API runs
// Only the cloud region name of the DB host (e.g. "ap-southeast-1"), never the URL itself.
const dbRegion = (() => {
  try {
    return new URL(process.env.DATABASE_URL).hostname.match(/\b([a-z]{2}-[a-z]+-\d)\b/)?.[1] || 'unknown';
  } catch {
    return 'unknown';
  }
})();

app.get('/api/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const t = process.hrtime.bigint();
    await prisma.$queryRaw`SELECT 1`;
    const dbMs = Math.round(Number(process.hrtime.bigint() - t) / 1e5) / 10;
    res.json({ ok: true, db: 'ok', dbMs, region: process.env.VERCEL_REGION || 'local', dbRegion });
  } catch {
    res.status(503).json({ ok: false, db: 'error' });
  }
});
app.use('/api/auth', authRouter);
app.use('/api/public/track', publicTrackingRouter); // no login

// Logged-in software. Roles: ADMIN (one, everything), BRANCH (own branch), PARTY (own data, read-only)
app.use('/api', requireAuth, requirePasswordChanged);
app.use('/api/users', requireRole('ADMIN'), usersRouter);
app.use('/api/branches', requireRole('ADMIN'), branchesRouter);
app.use('/api/settings', settingsRouter); // GET: admin + branch, changes: admin
app.use('/api/bookings', requireRole('ADMIN', 'BRANCH'), bookingsRouter);
app.use('/api/parties', requireRole('ADMIN', 'BRANCH', 'PARTY'), partiesRouter); // client login: only /me/history
app.use('/api/reports', requireRole('ADMIN', 'BRANCH'), reportsRouter); // branch: own branch only
app.use('/api/expenses', requireRole('ADMIN', 'BRANCH'), expensesRouter);
app.use('/api/mis', requireRole('ADMIN', 'BRANCH'), misRouter); // branch: own branch only
app.use('/api/daily-report', requireRole('ADMIN', 'BRANCH'), dailyReportRouter); // Operations → Daily Booking Report; branch: own branch only
app.use('/api/acb', requireRole('ADMIN', 'BRANCH'), acbRouter); // client bills; branch: own clients only
app.use('/api/ledger', requireRole('ADMIN', 'BRANCH'), ledgerRouter); // client ledger + payments; branch: own clients only
app.use('/api/credit-notes', requireRole('ADMIN', 'BRANCH'), creditNotesRouter); // damaged / lost parcels: taken off the client's bill
app.use('/api/gstr1', requireRole('ADMIN', 'BRANCH'), gstr1Router); // GST return register; branch: own branch only
app.use('/api/rates', requireRole('ADMIN', 'BRANCH'), ratesRouter); // client rates; changes: admin
app.use('/api/operations', requireRole('ADMIN', 'BRANCH'), operationsRouter); // outward, inward, DRS, POD
app.use('/api/imports', requireRole('ADMIN', 'BRANCH'), importsRouter); // account bookings from an Excel file; branch: own clients
// Future modules plug in here

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Express 5 forwards errors from async handlers here automatically
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

// Vercel's Express preset uses this file (src/app.js) and needs a default export.
// Locally and on the VPS, src/server.js imports the app and calls app.listen().
export default app;
