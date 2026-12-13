import { prisma } from '../../db.js';
import { sendMail } from '../../lib/mailer.js';
import { USER_INCLUDE } from './session.js';
import {
  DUMMY_HASH,
  hashPassword,
  passwordProblem,
  safeEqualHex,
  sha256,
  sixDigitCode,
  verifyPassword,
} from '../../lib/security.js';

export class AuthError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const OTP_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

export const LOGIN_TYPES = { ADMIN: 'Admin', BRANCH: 'Branch', PARTY: 'Client' };

// Login ID (username) or email
export function findUserByLoginId(loginId) {
  const id = String(loginId || '').trim().toLowerCase();
  if (!id) return null;
  return prisma.user.findFirst({ where: { OR: [{ username: id }, { email: id }] }, include: USER_INCLUDE });
}

// The login page has separate Admin / Branch / Client forms: the account must match the form used
export function checkLoginType(user, loginAs) {
  if (loginAs && LOGIN_TYPES[loginAs] && user.role !== loginAs) {
    throw new AuthError(`This is a ${LOGIN_TYPES[user.role]} account, not ${LOGIN_TYPES[loginAs]}. Please use the ${LOGIN_TYPES[user.role]} Login.`, 403);
  }
}

export async function loginWithPassword(loginId, password, loginAs) {
  const user = await findUserByLoginId(loginId);
  // Always run the hash check, so wrong IDs and wrong passwords take the same time
  const ok = await verifyPassword(String(password || ''), user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) throw new AuthError('Wrong login ID or password', 401);
  if (!user.isActive) throw new AuthError('This account is disabled. Contact the admin.', 403);
  checkLoginType(user, loginAs);
  return user;
}

export async function changePassword(userId, currentPassword, newPassword, keepSessionId) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await verifyPassword(String(currentPassword || ''), user.passwordHash))) {
    throw new AuthError('Current password is wrong');
  }
  const problem = passwordProblem(newPassword);
  if (problem) throw new AuthError(problem);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(newPassword), isDefaultPassword: false },
    }),
    // log out all other browsers
    prisma.session.deleteMany({ where: { userId, NOT: { id: keepSessionId } } }),
  ]);
}

const otpHash = (userId, code) => sha256(`${userId}:${code}`);

// Sends a 6-digit OTP. Does nothing (silently) for unknown emails,
// so nobody can find out which emails are registered.
export async function requestPasswordReset(loginId) {
  const user = await findUserByLoginId(loginId);
  if (!user || !user.isActive || !user.email) return;
  const code = sixDigitCode();
  await prisma.$transaction([
    prisma.passwordResetOtp.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.passwordResetOtp.create({
      data: { userId: user.id, codeHash: otpHash(user.id, code), expiresAt: new Date(Date.now() + OTP_MINUTES * 60_000) },
    }),
  ]);
  await sendMail({
    to: user.email,
    subject: `${code} is your Shree Express Cargo password reset code`,
    text: `Hello ${user.name},\n\nYour password reset code is: ${code}\n\nIt is valid for ${OTP_MINUTES} minutes. If you did not ask for this, you can ignore this email.\n\n— Shree Express Cargo`,
  });
}

export async function resetPasswordWithOtp(loginId, code, newPassword) {
  const invalid = new AuthError('The code is wrong or has expired. Please request a new one.');
  const user = await findUserByLoginId(loginId);
  if (!user || !user.isActive) throw invalid;
  const otp = await prisma.passwordResetOtp.findFirst({
    where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw invalid;

  if (!safeEqualHex(otp.codeHash, otpHash(user.id, String(code || '').trim()))) {
    const attempts = otp.attempts + 1;
    await prisma.passwordResetOtp.update({
      where: { id: otp.id },
      data: { attempts, ...(attempts >= OTP_MAX_ATTEMPTS ? { usedAt: new Date() } : {}) },
    });
    throw attempts >= OTP_MAX_ATTEMPTS ? invalid : new AuthError(`Wrong code. ${OTP_MAX_ATTEMPTS - attempts} attempt(s) left.`);
  }

  const problem = passwordProblem(newPassword);
  if (problem) throw new AuthError(problem);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(newPassword), isDefaultPassword: false },
    }),
    prisma.passwordResetOtp.update({ where: { id: otp.id }, data: { usedAt: new Date() } }),
    prisma.session.deleteMany({ where: { userId: user.id } }), // log out everywhere
  ]);
}
