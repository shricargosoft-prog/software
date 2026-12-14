import { Router } from 'express';
import { prisma } from '../../db.js';
import { createLimiter } from '../../lib/security.js';
import { AuthError, changePassword, checkLoginType, loginWithPassword, requestPasswordReset, resetPasswordWithOtp } from './auth.service.js';
import { bookingBranchFor } from '../branches/branches.service.js';
import {
  deletePasskey,
  listPasskeys,
  loginOptions,
  loginVerify,
  registrationOptions,
  registrationVerify,
} from './passkey.service.js';
import { createSession, destroySession, publicUser, requireAuth } from './session.js';

export const authRouter = Router();

const MIN15 = 15 * 60_000;
const loginByEmail = createLimiter({ max: 10, windowMs: MIN15 });
const loginByIp = createLimiter({ max: 50, windowMs: MIN15 });
const otpByEmail = createLimiter({ max: 3, windowMs: MIN15 });
const otpByIp = createLimiter({ max: 10, windowMs: MIN15 });
const resetByIp = createLimiter({ max: 20, windowMs: MIN15 });

const tooMany = (res) => res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });

// Turns AuthError into a clean JSON error
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
    throw err;
  }
};

// ---------- Email + password ----------

const loginIdOf = (body) => String(body?.loginId ?? body?.email ?? '').trim().toLowerCase();

authRouter.post('/login', handle(async (req, res) => {
  const loginId = loginIdOf(req.body);
  if (!loginId || !req.body?.password) return res.status(400).json({ error: 'Enter login ID and password' });
  if (!loginByIp.hit(req.ip) || !loginByEmail.hit(loginId)) return tooMany(res);
  const user = await loginWithPassword(loginId, req.body.password, req.body.loginAs);
  loginByEmail.reset(loginId);
  await createSession(req, res, user);
  res.json(await mePayload(publicUser(user)));
}));

authRouter.post('/logout', handle(async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
}));

// What the app needs about the logged-in user (also sent right after login, so the app can open without another call)
async function mePayload(user) {
  const [passkeyCount, bookingBranch] = await Promise.all([
    prisma.passkey.count({ where: { userId: user.id } }),
    bookingBranchFor(user),
  ]);
  return { user, passkeyCount, bookingBranch };
}

authRouter.get('/me', requireAuth, handle(async (req, res) => {
  res.json(await mePayload(req.user));
}));

authRouter.post('/change-password', requireAuth, handle(async (req, res) => {
  await changePassword(req.user.id, req.body?.currentPassword, req.body?.newPassword, req.sessionId);
  res.json({ ok: true });
}));

// ---------- Forgot password (email OTP) ----------

authRouter.post('/forgot-password', handle(async (req, res) => {
  const loginId = loginIdOf(req.body);
  if (!loginId) return res.status(400).json({ error: 'Enter your login ID or email' });
  if (!otpByIp.hit(req.ip) || !otpByEmail.hit(loginId)) return tooMany(res);
  await requestPasswordReset(loginId);
  // Same answer whether or not the account exists
  res.json({ ok: true, message: 'If this account has an email address, a 6-digit code has been sent to it.' });
}));

authRouter.post('/reset-password', handle(async (req, res) => {
  if (!resetByIp.hit(req.ip)) return tooMany(res);
  await resetPasswordWithOtp(loginIdOf(req.body), req.body?.otp, req.body?.newPassword);
  res.json({ ok: true });
}));

// ---------- Passkeys (Touch ID / fingerprint) ----------

authRouter.post('/passkey/register/options', requireAuth, handle(async (req, res) => {
  res.json(await registrationOptions(req.user));
}));

authRouter.post('/passkey/register/verify', requireAuth, handle(async (req, res) => {
  await registrationVerify(req.user, req.body || {});
  res.json({ ok: true });
}));

authRouter.post('/passkey/login/options', handle(async (req, res) => {
  if (!loginByIp.hit(req.ip)) return tooMany(res);
  res.json(await loginOptions());
}));

authRouter.post('/passkey/login/verify', handle(async (req, res) => {
  const user = await loginVerify(req.body || {});
  checkLoginType(user, req.body?.loginAs);
  await createSession(req, res, user);
  res.json(await mePayload(publicUser(user)));
}));

authRouter.get('/passkeys', requireAuth, handle(async (req, res) => {
  res.json({ passkeys: await listPasskeys(req.user.id) });
}));

authRouter.delete('/passkeys/:id', requireAuth, handle(async (req, res) => {
  await deletePasskey(req.user.id, req.params.id);
  res.json({ ok: true });
}));
