import express from 'express';
import { authRouter } from './modules/auth/auth.routes.js';
import { checkOrigin, loadUser, requireAuth, requirePasswordChanged, requireRole } from './modules/auth/session.js';
import { branchesRouter } from './modules/branches/branches.routes.js';
import { bookingsRouter } from './modules/bookings/bookings.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { usersRouter } from './modules/users/users.routes.js';
import { publicTrackingRouter } from './modules/tracking/tracking.routes.js';
import { partiesRouter } from './modules/parties/parties.routes.js';
import { reportsRouter } from './modules/reports/reports.routes.js';
import { expensesRouter } from './modules/expenses/expenses.routes.js';

export const app = express();

// Requests come through Next.js (and nginx on the VPS) on the same machine
// Which proxies to trust for the real client IP (rate limits) and HTTPS.
// VPS behind nginx on the same machine: loopback (default). Vercel: TRUST_PROXY=true.
const trustProxy = process.env.TRUST_PROXY;
app.set('trust proxy', trustProxy === 'true' ? true : /^\d+$/.test(trustProxy || '') ? Number(trustProxy) : trustProxy || 'loopback');
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use(checkOrigin);
app.use(loadUser);

app.get('/api/health', (_req, res) => res.json({ ok: true }));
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
// Future modules plug in here, e.g. app.use('/api/manifests', requireRole('ADMIN', 'BRANCH'), manifestsRouter);

app.use((_req, res) => res.status(404).json({ error: 'Not found' }));

// Express 5 forwards errors from async handlers here automatically
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});
