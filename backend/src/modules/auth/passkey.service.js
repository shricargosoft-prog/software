// Passkeys (WebAuthn): login with Touch ID, fingerprint, Windows Hello or phone.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { randomToken } from '../../lib/security.js';
import { AuthError } from './auth.service.js';
import { USER_INCLUDE } from './session.js';

const CHALLENGE_MINUTES = 5;

async function saveChallenge(challenge, type, userId = null) {
  const id = randomToken(16);
  await prisma.webauthnChallenge.create({
    data: { id, challenge, type, userId, expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60_000) },
  });
  return id;
}

// Each challenge can be used only once: it is deleted when read
async function takeChallenge(id, type, userId = null) {
  const expired = new AuthError('This request has expired. Please try again.');
  if (typeof id !== 'string' || !id) throw expired;
  const c = await prisma.webauthnChallenge.delete({ where: { id } }).catch(() => null);
  if (!c || c.type !== type || c.expiresAt < new Date() || c.userId !== userId) throw expired;
  return c.challenge;
}

export async function registrationOptions(user) {
  const existing = await prisma.passkey.findMany({ where: { userId: user.id }, select: { id: true, transports: true } });
  const options = await generateRegistrationOptions({
    rpName: config.rpName,
    rpID: config.rpID,
    userName: user.username,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(`sec-user-${user.id}`),
    attestationType: 'none',
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  const challengeId = await saveChallenge(options.challenge, 'register', user.id);
  return { challengeId, options };
}

export async function registrationVerify(user, { challengeId, response, deviceName }) {
  const expectedChallenge = await takeChallenge(challengeId, 'register', user.id);
  let result;
  try {
    result = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: config.appOrigin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    throw new AuthError(`Could not verify this device: ${err.message}`);
  }
  if (!result.verified) throw new AuthError('Could not verify this device');

  const { credential, credentialBackedUp } = result.registrationInfo;
  const name = String(deviceName || '').trim().slice(0, 60) || 'My device';
  try {
    await prisma.passkey.create({
      data: {
        id: credential.id,
        userId: user.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports || [],
        deviceName: name,
        backedUp: credentialBackedUp,
      },
    });
  } catch {
    throw new AuthError('This device is already registered');
  }
}

export async function loginOptions() {
  // No allowCredentials: the browser shows the passkeys saved on this device
  const options = await generateAuthenticationOptions({ rpID: config.rpID, userVerification: 'required' });
  const challengeId = await saveChallenge(options.challenge, 'login');
  return { challengeId, options };
}

export async function loginVerify({ challengeId, response }) {
  const expectedChallenge = await takeChallenge(challengeId, 'login');
  const passkey = response?.id
    ? await prisma.passkey.findUnique({ where: { id: String(response.id) }, include: { user: { include: USER_INCLUDE } } })
    : null;
  if (!passkey) throw new AuthError('This fingerprint/passkey is not registered. Log in with your password and add it from "My Account".', 401);
  if (!passkey.user.isActive) throw new AuthError('This account is disabled. Contact your admin.', 403);

  let result;
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: config.appOrigin,
      expectedRPID: config.rpID,
      requireUserVerification: true,
      credential: {
        id: passkey.id,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
    });
  } catch (err) {
    throw new AuthError(`Login failed: ${err.message}`, 401);
  }
  if (!result.verified) throw new AuthError('Login failed', 401);

  await prisma.passkey.update({
    where: { id: passkey.id },
    data: { counter: result.authenticationInfo.newCounter, lastUsedAt: new Date() },
  });
  return passkey.user;
}

export async function listPasskeys(userId) {
  return prisma.passkey.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true, backedUp: true },
  });
}

export async function deletePasskey(userId, id) {
  const { count } = await prisma.passkey.deleteMany({ where: { id, userId } });
  if (!count) throw new AuthError('Passkey not found', 404);
}
