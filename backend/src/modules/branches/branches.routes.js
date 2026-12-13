// Admin only: list, add and edit branches
import { Router } from 'express';
import { prisma } from '../../db.js';
import { INDIA_STATES } from '../../lib/india-states.js';

export const branchesRouter = Router();

const select = {
  id: true,
  name: true,
  code: true,
  city: true,
  state: true,
  address: true,
  phone: true,
  isHub: true,
  isActive: true,
  login: { select: { id: true, username: true, isActive: true } },
  _count: { select: { parties: true, bookings: true } },
};

function validate(b, { partial = false } = {}) {
  const fields = {};
  const data = {};
  const text = (k, label, { required = true, max = 120 } = {}) => {
    if (b[k] === undefined && partial) return;
    const v = String(b[k] ?? '').trim();
    if (!v && required) fields[k] = `${label} is required`;
    else if (v.length > max) fields[k] = `${label} is too long`;
    else data[k] = v || null;
  };
  text('name', 'Branch name');
  text('city', 'City');
  text('address', 'Address', { required: false, max: 300 });
  text('phone', 'Phone', { required: false, max: 30 });
  if (!(b.code === undefined && partial)) {
    const code = String(b.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(code)) fields.code = 'Code must be 2–10 letters/numbers, e.g. SRT';
    else data.code = code;
  }
  if (!(b.state === undefined && partial)) {
    const state = INDIA_STATES.find((s) => s.toLowerCase() === String(b.state ?? '').trim().toLowerCase());
    if (!state) fields.state = 'Select a valid state';
    else data.state = state;
  }
  if (b.isActive !== undefined) data.isActive = b.isActive === true;
  return { fields, data };
}

branchesRouter.get('/', async (_req, res) => {
  const branches = await prisma.branch.findMany({ orderBy: [{ isHub: 'desc' }, { name: 'asc' }], select });
  res.json({ branches });
});

branchesRouter.post('/', async (req, res) => {
  const { fields, data } = validate(req.body || {});
  if (!fields.code && (await prisma.branch.findUnique({ where: { code: data.code } }))) fields.code = 'This code is already used';
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });
  const branch = await prisma.branch.create({ data, select });
  res.status(201).json({ branch });
});

branchesRouter.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const current = Number.isInteger(id) ? await prisma.branch.findUnique({ where: { id } }) : null;
  if (!current) return res.status(404).json({ error: 'Branch not found' });
  const { fields, data } = validate(req.body || {}, { partial: true });
  if (data.code && data.code !== current.code && (await prisma.branch.findUnique({ where: { code: data.code } }))) {
    fields.code = 'This code is already used';
  }
  if (current.isHub && data.isActive === false) fields.isActive = 'The main hub cannot be disabled';
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });

  const ops = [prisma.branch.update({ where: { id }, data, select })];
  // Disabling a branch also blocks its login right away
  if (data.isActive === false) {
    ops.push(prisma.user.updateMany({ where: { branchId: id }, data: { isActive: false } }));
    ops.push(prisma.session.deleteMany({ where: { user: { branchId: id } } }));
  }
  const [branch] = await prisma.$transaction(ops);
  res.json({ branch });
});
