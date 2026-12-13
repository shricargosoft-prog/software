// Admin + branch. A branch login always sees only its own branch.
import { Router } from 'express';
import { scopeBranchId } from '../../lib/period.js';
import { clients, overview, revenue } from './reports.service.js';

export const reportsRouter = Router();

// GET /api/reports/overview?month=2026-12&branchId=
reportsRouter.get('/overview', async (req, res) => {
  res.json(await overview(req.query.month, scopeBranchId(req.query, req.user)));
});

// GET /api/reports/revenue?month=2026-12
reportsRouter.get('/revenue', async (req, res) => {
  res.json(await revenue(req.query.month, scopeBranchId(req.query, req.user)));
});

// GET /api/reports/clients?month=2026-12&branchId=&q=
reportsRouter.get('/clients', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const data = await clients(req.query.month, scopeBranchId(req.query, req.user), q);
  // Branch tabs: a branch login sees only its own branch
  if (req.user.role === 'BRANCH') data.branches = data.branches.filter((b) => b.id === req.user.branch?.id);
  res.json(data);
});
