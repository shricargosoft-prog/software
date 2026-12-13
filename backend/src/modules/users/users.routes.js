// Admin only: logins.
// - Exactly ONE admin (cannot be created here).
// - Branch logins: one per branch.
// - Client (party) logins: one per client; creating one also creates the client.
import { Router } from 'express';
import { prisma } from '../../db.js';
import { hashPassword, isValidEmail, normalizeEmail, passwordProblem } from '../../lib/security.js';

export const usersRouter = Router();

const userSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  role: true,
  isActive: true,
  isDefaultPassword: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  party: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
  _count: { select: { passkeys: true, sessions: true } },
};

const shape = ({ _count, ...u }) => ({ ...u, passkeyCount: _count.passkeys, sessionCount: _count.sessions });

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

// Login ID + email checks shared by create and edit
async function checkLoginFields(b, fields, data, currentId = null) {
  if (b.username !== undefined) {
    const username = String(b.username).trim().toLowerCase();
    if (!USERNAME_RE.test(username)) fields.username = 'Login ID: 3–40 letters, numbers, dot, dash or underscore';
    else {
      const taken = await prisma.user.findFirst({ where: { OR: [{ username }, { email: username }], NOT: currentId ? { id: currentId } : undefined } });
      if (taken) fields.username = 'This login ID is already used';
      else data.username = username;
    }
  }
  if (b.email !== undefined) {
    const email = normalizeEmail(b.email);
    if (!email) data.email = null;
    else if (!isValidEmail(email)) fields.email = 'Enter a valid email (or leave it empty)';
    else {
      const taken = await prisma.user.findFirst({ where: { OR: [{ email }, { username: email }], NOT: currentId ? { id: currentId } : undefined } });
      if (taken) fields.email = 'This email is already used';
      else data.email = email;
    }
  }
}

usersRouter.get('/', async (_req, res) => {
  const users = await prisma.user.findMany({ orderBy: [{ role: 'asc' }, { name: 'asc' }], select: userSelect });
  res.json({ users: users.map(shape) });
});

// Body: { type: 'BRANCH', branchId, username, email?, password }
//    or { type: 'PARTY', partyId, username, email?, password }            (existing client)
//    or { type: 'PARTY', partyName, branchId, username, email?, password } (new client)
usersRouter.post('/', async (req, res) => {
  const b = req.body || {};
  const fields = {};
  const data = {};
  if (!['BRANCH', 'PARTY'].includes(b.type)) {
    return res.status(400).json({ error: 'Choose Branch or Client login (there is only one Admin)', fields: { type: 'Invalid type' } });
  }
  await checkLoginFields({ username: b.username ?? '', email: b.email ?? '' }, fields, data);
  const pw = passwordProblem(b.password);
  if (pw) fields.password = pw;

  // Client login for an existing client (partyId), or a new client (partyName + branchId)
  const existingPartyId = b.type === 'PARTY' && b.partyId ? Number(b.partyId) : null;
  let existingParty = null;
  if (existingPartyId) {
    existingParty = await prisma.party.findUnique({ where: { id: existingPartyId }, include: { login: true } });
    if (!existingParty) fields.partyId = 'Select a client';
    else if (existingParty.login) fields.partyId = 'This client already has a login';
    else if (!existingParty.isActive) fields.partyId = 'This client is deactivated';
  }
  const branch = existingPartyId
    ? null
    : Number.isInteger(Number(b.branchId))
      ? await prisma.branch.findUnique({ where: { id: Number(b.branchId) } })
      : null;
  if (!existingPartyId) {
    if (!branch) fields.branchId = 'Select a branch';
    else if (!branch.isActive) fields.branchId = 'This branch is disabled';
    else if (b.type === 'BRANCH' && (await prisma.user.findUnique({ where: { branchId: branch.id } }))) {
      fields.branchId = 'This branch already has a login';
    }
  }
  const partyName = String(b.partyName || '').trim();
  if (b.type === 'PARTY' && !existingPartyId && !partyName) fields.partyName = 'Client name is required';
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });

  const passwordHash = await hashPassword(b.password);
  // The client must change the password the admin gave them
  const common = { ...data, passwordHash, isDefaultPassword: true };
  const user =
    b.type === 'BRANCH'
      ? await prisma.user.create({ data: { ...common, role: 'BRANCH', name: branch.name, branchId: branch.id }, select: userSelect })
      : existingParty
        ? await prisma.user.create({
            data: { ...common, role: 'PARTY', name: existingParty.name, party: { connect: { id: existingParty.id } } },
            select: userSelect,
          })
        : await prisma.user.create({
            data: { ...common, role: 'PARTY', name: partyName, party: { create: { name: partyName, branchId: branch.id } } },
            select: userSelect,
          });
  res.status(201).json({ user: shape(user) });
});

// Edit login ID / email, block/unblock, or set a new password
usersRouter.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const target = Number.isInteger(id) ? await prisma.user.findUnique({ where: { id } }) : null;
  if (!target) return res.status(404).json({ error: 'User not found' });

  const b = req.body || {};
  const fields = {};
  const data = {};
  await checkLoginFields({ username: b.username, email: b.email }, fields, data, id);
  if (b.isActive !== undefined) data.isActive = b.isActive === true;
  if (b.password !== undefined) {
    const problem = passwordProblem(b.password);
    if (problem) fields.password = problem;
    else {
      data.passwordHash = await hashPassword(b.password);
      data.isDefaultPassword = target.id !== req.user.id; // others must change a password set by the admin
    }
  }
  if (target.role === 'ADMIN' && data.isActive === false) fields.isActive = 'The admin account cannot be blocked';
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });

  const ops = [prisma.user.update({ where: { id }, data, select: userSelect })];
  if (data.isActive === false || (data.passwordHash && target.id !== req.user.id)) {
    ops.push(prisma.session.deleteMany({ where: { userId: id } }));
  }
  if (b.isActive !== undefined && target.partyId) {
    ops.push(prisma.party.update({ where: { id: target.partyId }, data: { isActive: data.isActive } }));
  }
  const [user] = await prisma.$transaction(ops);
  res.json({ user: shape(user) });
});

// Log a user out from all devices right now
usersRouter.post('/:id/logout', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid id' });
  const keep = id === req.user.id ? { NOT: { id: req.sessionId } } : {};
  const { count } = await prisma.session.deleteMany({ where: { userId: id, ...keep } });
  res.json({ ok: true, loggedOut: count });
});
