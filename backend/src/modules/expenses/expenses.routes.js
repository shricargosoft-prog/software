// Expenses (rent, salary, fuel...) used for profit / loss.
// Admin: all, and can add head-office expenses (no branch). Branch: only its own.
import { Router } from 'express';
import { prisma } from '../../db.js';
import { num, parseDate, parseMonth, scopeBranchId, todayIST } from '../../lib/period.js';

export const expensesRouter = Router();

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Salary',
  'Fuel',
  'Vehicle / Transport',
  'Line haul (freight paid)',
  'Loading / Labour',
  'Electricity',
  'Office',
  'Packing material',
  'Other',
];

const select = {
  id: true,
  expenseDate: true,
  category: true,
  description: true,
  amount: true,
  createdAt: true,
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { name: true } },
  editedBy: { select: { name: true } },
  editedAt: true,
};

// GET /api/expenses?month=2026-12&branchId=  (branchId=head = head office only)
expensesRouter.get('/', async (req, res) => {
  const m = parseMonth(req.query.month);
  const where = { expenseDate: { gte: m.from, lt: m.to } };
  if (req.user.role === 'ADMIN' && req.query.branchId === 'head') where.branchId = null;
  else {
    const branchId = scopeBranchId(req.query, req.user);
    if (branchId) where.branchId = branchId;
  }
  const expenses = await prisma.expense.findMany({ where, orderBy: [{ expenseDate: 'desc' }, { id: 'desc' }], select });
  const byCategory = {};
  for (const e of expenses) byCategory[e.category] = (byCategory[e.category] || 0) + num(e.amount);
  res.json({
    month: m.month,
    expenses,
    total: Math.round(expenses.reduce((s, e) => s + num(e.amount), 0) * 100) / 100,
    byCategory: Object.entries(byCategory)
      .map(([category, amount]) => ({ category, amount: Math.round(amount * 100) / 100 }))
      .sort((a, b) => b.amount - a.amount),
    categories: EXPENSE_CATEGORIES,
  });
});

expensesRouter.post('/', async (req, res) => {
  const b = req.body || {};
  const fields = {};
  const data = { createdById: req.user.id };

  const date = parseDate(b.expenseDate);
  if (!date) fields.expenseDate = 'Select a date';
  else if (String(b.expenseDate) > todayIST()) fields.expenseDate = 'Date cannot be in the future';
  else data.expenseDate = date;

  const category = String(b.category ?? '').trim();
  if (!category) fields.category = 'Select a category';
  else if (category.length > 60) fields.category = 'Category is too long';
  else data.category = category;

  const description = String(b.description ?? '').trim();
  if (description.length > 300) fields.description = 'Description is too long';
  else data.description = description || null;

  const amount = Number(b.amount);
  if (b.amount === '' || b.amount === undefined || !Number.isFinite(amount) || amount <= 0) fields.amount = 'Enter an amount more than 0';
  else if (amount > 1e10) fields.amount = 'Amount is too large';
  else data.amount = Math.round(amount * 100) / 100;

  // Branch login: always its own branch. Admin: a branch, or empty = head office
  if (req.user.role === 'BRANCH') data.branchId = req.user.branch?.id;
  else if (b.branchId !== '' && b.branchId !== null && b.branchId !== undefined) {
    const br = await prisma.branch.findUnique({ where: { id: Number(b.branchId) || 0 } });
    if (!br) fields.branchId = 'Select a branch';
    else data.branchId = br.id;
  } else data.branchId = null;

  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });
  const expense = await prisma.expense.create({ data, select });
  res.status(201).json({ expense });
});

expensesRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const expense = Number.isInteger(id) ? await prisma.expense.findUnique({ where: { id } }) : null;
  if (!expense || (req.user.role === 'BRANCH' && expense.branchId !== req.user.branch?.id)) {
    return res.status(404).json({ error: 'Expense not found' });
  }
  await prisma.expense.delete({ where: { id } });
  res.json({ ok: true });
});

// PATCH /api/expenses/:id { field, value }  ->  one detail changed (double-click a cell). Branch: own expenses only.
const FIELDS = ['expenseDate', 'category', 'description', 'amount', 'branchId'];
expensesRouter.patch('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const expense = Number.isInteger(id) ? await prisma.expense.findUnique({ where: { id } }) : null;
  if (!expense || (req.user.role === 'BRANCH' && expense.branchId !== req.user.branch?.id)) {
    return res.status(404).json({ error: 'Expense not found' });
  }
  const field = String(req.body?.field || '');
  const raw = req.body?.value;
  const value = String(raw ?? '').trim();
  if (!FIELDS.includes(field) || (field === 'branchId' && req.user.role !== 'ADMIN')) return res.status(400).json({ error: 'This detail cannot be changed here' });
  const data = {};
  if (field === 'expenseDate') {
    const date = parseDate(value);
    if (!date) return res.status(400).json({ error: 'Select a date' });
    if (value > todayIST()) return res.status(400).json({ error: 'Date cannot be in the future' });
    data.expenseDate = date;
  } else if (field === 'category') {
    if (!value) return res.status(400).json({ error: 'Select a category' });
    if (value.length > 60) return res.status(400).json({ error: 'Category is too long' });
    data.category = value;
  } else if (field === 'description') {
    if (value.length > 300) return res.status(400).json({ error: 'Description is too long' });
    data.description = value || null;
  } else if (field === 'amount') {
    const amount = Number(value);
    if (!value || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Enter an amount more than 0' });
    if (amount > 1e10) return res.status(400).json({ error: 'Amount is too large' });
    data.amount = Math.round(amount * 100) / 100;
  } else if (value) {
    const br = await prisma.branch.findUnique({ where: { id: Number(value) || 0 } });
    if (!br) return res.status(400).json({ error: 'Select a branch' });
    data.branchId = br.id;
  } else data.branchId = null; // head office
  const saved = await prisma.expense.update({ where: { id }, data: { ...data, editedById: req.user.id, editedAt: new Date() }, select });
  res.json({ expense: saved });
});
