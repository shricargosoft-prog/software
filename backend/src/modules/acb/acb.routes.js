// Account Client Bill (admin: every client, branch login: own clients only)
import { Router } from 'express';
import { requireRole } from '../auth/session.js';
import { BillError, clientBill, deleteBill, dropRequest, findBill, generateAll, generateBill, listBills, requestDelete, savedBill, savedBills } from './acb.service.js';

export const acbRouter = Router();

const run = (fn) => async (req, res) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    if (!(err instanceof BillError)) throw err;
    res.status(err.status).json({ error: err.message, ...(err.bill ? { bill: err.bill } : {}) });
  }
};
const dates = (o) => ({ from: String(o?.from || ''), to: String(o?.to || ''), billDate: String(o?.billDate || '') });

// History of generated bills: GET /api/acb/bills?q=&from=&to=&partyId=&page=
acbRouter.get('/bills', run((req) => listBills(req.query, req.user)));
// POST /api/acb/bills { partyId, from, to, billDate }  ->  { bill, existing }  (Manual)
acbRouter.post('/bills', run((req) => generateBill(Number(req.body?.partyId), dates(req.body), req.user)));
// POST /api/acb/bills/auto { from, to, billDate }  ->  every client with bookings in the dates (Automatic)
acbRouter.post('/bills/auto', run((req) => generateAll(dates(req.body), req.user)));
// GET /api/acb/bills/many?ids=1,2,3  ->  { bills } (print all)
acbRouter.get('/bills/many', run(async (req) => ({ bills: await savedBills(String(req.query.ids || '').split(',').map(Number), req.user) })));
// GET /api/acb/bills/:id  ->  a generated bill
acbRouter.get('/bills/:id', run(async (req) => ({ bill: await savedBill(Number(req.params.id), req.user) })));
// DELETE /api/acb/bills/:id  ->  admin only (also = approving a delete request); then the same dates can be generated again
acbRouter.delete('/bills/:id', requireRole('ADMIN'), run(async (req) => {
  if (!(await deleteBill(Number(req.params.id)))) throw new BillError('Bill not found', 404);
  return { ok: true };
}));
// POST /api/acb/bills/:id/delete-request { reason }  ->  a branch login asks the admin to delete its bill
acbRouter.post('/bills/:id/delete-request', requireRole('BRANCH'), run(async (req) => ({ bill: await requestDelete(Number(req.params.id), req.body?.reason, req.user) })));
// DELETE /api/acb/bills/:id/delete-request  ->  admin: reject (the bill stays); branch: take its own request back
acbRouter.delete('/bills/:id/delete-request', run(async (req) => ({ bill: await dropRequest(Number(req.params.id), req.user) })));

// GET /api/acb/:partyId?from=&to=  ->  { bill (live, not saved), savedId (the generated bill of these dates, if any) }
acbRouter.get('/:partyId', run(async (req) => {
  const partyId = Number(req.params.partyId);
  const savedId = await findBill(partyId, dates(req.query), req.user);
  return { savedId, bill: savedId ? null : await clientBill(partyId, dates(req.query), req.user) };
}));
