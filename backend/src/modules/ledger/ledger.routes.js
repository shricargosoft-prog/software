// Client ledger (admin: every client, branch login: own clients only). Lines are deleted by the admin only.
import { Router } from 'express';
import { scopeBranchId } from '../../lib/period.js';
import { requireRole } from '../auth/session.js';
import { addEntry, clientBills, clientLedger, deleteEntry, editEntry, LedgerError, ledgerExcel, ledgerList } from './ledger.service.js';

export const ledgerRouter = Router();

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (!(err instanceof LedgerError)) throw err;
    res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
  }
};
const load = (req) => clientLedger(Number(req.params.partyId), { from: String(req.query.from || ''), to: String(req.query.to || ''), view: req.query.view }, req.user);

// GET /api/ledger  ->  every client with its balance
ledgerRouter.get('/', handle(async (req, res) => res.json(await ledgerList(scopeBranchId(req.query, req.user)))));

// GET /api/ledger/:partyId?from=&to=&view=bills|dockets
ledgerRouter.get('/:partyId', handle(async (req, res) => res.json(await load(req))));

// GET /api/ledger/:partyId/excel?from=&to=&view=
ledgerRouter.get('/:partyId/excel', handle(async (req, res) => {
  const ledger = await load(req);
  res.attachment(`Ledger-${ledger.party.name.replace(/[^\w]+/g, '-').slice(0, 60)}-${ledger.from}-to-${ledger.to}.xlsx`);
  res.send(await ledgerExcel(ledger));
}));

// GET /api/ledger/:partyId/bills  ->  monthly bills to choose from when a payment is typed
ledgerRouter.get('/:partyId/bills', handle(async (req, res) => res.json({ bills: await clientBills(Number(req.params.partyId), req.user) })));

// POST /api/ledger/:partyId  { kind, entryDate, amount, mode, reference, note, billNumber, tdsAmount, tdsReason }
ledgerRouter.post('/:partyId', handle(async (req, res) => res.status(201).json({ entries: await addEntry(Number(req.params.partyId), req.body || {}, req.user) })));

ledgerRouter.patch('/entries/:id', handle(async (req, res) => res.json({ entries: [await editEntry(Number(req.params.id), req.body || {}, req.user)] })));

ledgerRouter.delete('/entries/:id', requireRole('ADMIN'), handle(async (req, res) => {
  await deleteEntry(Number(req.params.id));
  res.json({ ok: true });
}));
