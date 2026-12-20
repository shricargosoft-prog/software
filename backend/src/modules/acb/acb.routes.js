// Account Client Bill (admin: every client, branch login: own clients only)
import { Router } from 'express';
import { BillError, clientBill } from './acb.service.js';

export const acbRouter = Router();

// GET /api/acb/:partyId?from=2026-12-01&to=2026-12-31
acbRouter.get('/:partyId', async (req, res) => {
  try {
    res.json({ bill: await clientBill(Number(req.params.partyId), { from: String(req.query.from || ''), to: String(req.query.to || '') }, req.user) });
  } catch (err) {
    if (!(err instanceof BillError)) throw err;
    res.status(err.status).json({ error: err.message });
  }
});
