// Login sessions: a random token in an httpOnly cookie, its SHA-256 stored in the DB.
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { randomToken, sha256 } from '../../lib/security.js';

export const SESSION_COOKIE = 'sec_session';

// Include these relations when loading a user for publicUser()
export const USER_INCLUDE = {
  branch: { select: { id: true, name: true, code: true, city: true, state: true } },
  party: { select: { id: true, name: true, branchId: true } },
};

export function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    email: u.email,
    role: u.role,
    branch: u.branch || null,
    party: u.party || null,
    isDefaultPassword: u.isDefaultPassword,
    // On the live server a temporary password must be changed before anything else
    mustChangePassword: config.isProd && u.isDefaultPassword,
  };
}

function readToken(req) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === SESSION_COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

// Browser-session cookie (no expiry): closing the browser forgets the login
function cookieOptions() {
  return { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };
}

export async function createSession(req, res, user) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + config.sessionHours * 3600_000);
  await prisma.session.create({
    data: { id: sha256(token), userId: user.id, expiresAt, userAgent: req.get('user-agent')?.slice(0, 300) },
  });
  // No expiry on the cookie: the browser forgets it when it is closed (the DB session still ends after SESSION_HOURS)
  res.cookie(SESSION_COOKIE, token, cookieOptions());
}

export async function destroySession(req, res) {
  const token = readToken(req);
  if (token) await prisma.session.deleteMany({ where: { id: sha256(token) } });
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

// Runs on every request: sets req.user if the cookie belongs to a valid session
export async function loadUser(req, res, next) {
  const token = readToken(req);
  if (!token) return next();
  const id = sha256(token);
  const session = await prisma.session.findUnique({ where: { id }, include: { user: { include: USER_INCLUDE } } });
  if (!session || session.expiresAt < new Date() || !session.user.isActive) {
    if (session) await prisma.session.deleteMany({ where: { id } });
    res.clearCookie(SESSION_COOKIE, cookieOptions());
    return next();
  }
  req.user = publicUser(session.user);
  req.sessionId = id;
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    prisma.session.update({ where: { id }, data: { lastSeenAt: new Date() } }).catch(() => {});
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please log in' });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission for this' });
    next();
  };
}

// Live server: a user with a temporary password can only change it (My Account)
export function requirePasswordChanged(req, res, next) {
  if (req.user?.mustChangePassword) {
    return res.status(403).json({ error: 'Please change your temporary password first (My Account).', code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  next();
}

// Blocks form posts coming from other websites (CSRF protection)
export function checkOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== config.appOrigin) {
    return res.status(403).json({ error: `Requests are only allowed from ${config.appOrigin}` });
  }
  next();
}

// Deletes expired sessions, challenges and OTPs
export async function cleanupExpired() {
  const now = new Date();
  await prisma.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.webauthnChallenge.deleteMany({ where: { expiresAt: { lt: now } } });
  await prisma.passwordResetOtp.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 3600_000) } } });
}
