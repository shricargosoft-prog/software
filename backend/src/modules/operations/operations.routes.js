// Outward, inward, DRS and POD. ?branchId= / body.branchId: admin only, a branch login always works as itself.
import express, { Router } from 'express';
import { prisma } from '../../db.js';
import { scopeBranchId } from '../../lib/period.js';
import {
  createManifest, deleteDrs, deletePod, failDelivery, FAIL_REASONS, getManifest, getPod, incoming, lastDelivered, OpsError, opsBranch, outForDelivery, PENDING, pendingList, readyDocket, readyList, receive, recentManifests, savePod,
} from './operations.service.js';

export const operationsRouter = Router();
const TYPES = ['OUTWARD', 'DRS', 'CROSSING'];

operationsRouter.get('/branches', async (req, res) => {
  const branches = await prisma.branch.findMany({ where: { isActive: true }, orderBy: [{ isHub: 'desc' }, { name: 'asc' }], select: { id: true, name: true, city: true } });
  res.json({ branches, mine: (await opsBranch('', req.user)).id });
});

// DRS / POD still to do. Admin: every branch, or the one asked for.
operationsRouter.get('/pending', async (req, res) => {
  const type = PENDING.includes(req.query.type) ? req.query.type : 'drs';
  res.json(await pendingList(type, scopeBranchId(req.query, req.user)));
});

// Parcels in this branch's godown, and the last manifests made
operationsRouter.get('/manifests', async (req, res) => {
  const type = TYPES.includes(req.query.type) ? req.query.type : 'OUTWARD';
  const branch = await opsBranch(req.query.branchId, req.user);
  const [ready, manifests] = await Promise.all([readyList(branch), recentManifests(type, branch)]);
  res.json({ ready, manifests });
});
operationsRouter.get('/ready', async (req, res) => {
  res.json({ docket: await readyDocket(req.query.docket, await opsBranch(req.query.branchId, req.user)) });
});
operationsRouter.post('/manifests', async (req, res) => {
  const b = req.body || {};
  if (!TYPES.includes(b.type)) throw new OpsError('Wrong manifest type');
  res.status(201).json({ manifest: await createManifest(b.type, b, await opsBranch(b.branchId, req.user), req.user) });
});
operationsRouter.get('/manifests/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw new OpsError('Manifest not found', 404);
  res.json({ manifest: await getManifest(id, req.user) });
});
// Admin: any DRS / crossing. Branch: its own.
operationsRouter.delete('/manifests/:id', async (req, res) => res.json(await deleteDrs(Number(req.params.id), req.user)));

operationsRouter.get('/incoming', async (req, res) => res.json(await incoming(await opsBranch(req.query.branchId, req.user))));
operationsRouter.post('/inward', async (req, res) => {
  const b = req.body || {};
  res.json(await receive(b.docket, await opsBranch(b.branchId, req.user), req.user));
});

operationsRouter.get('/out-for-delivery', async (req, res) => {
  const branch = await opsBranch(req.query.branchId, req.user);
  const [dockets, delivered] = await Promise.all([outForDelivery(branch), lastDelivered(branch)]);
  res.json({ dockets, delivered, reasons: FAIL_REASONS });
});
operationsRouter.post('/failed/:id', async (req, res) => {
  await failDelivery(Number(req.params.id), req.body?.reason, req.user);
  res.json({ ok: true });
});

// The photo itself is the request body (JPEG)
operationsRouter.post('/pod/:id', express.raw({ type: 'image/jpeg', limit: '3mb' }), async (req, res) => {
  res.json(await savePod(Number(req.params.id), req.body, req.query.receivedBy, req.user));
});
// Admin, or the branch that has the parcel
operationsRouter.delete('/pod/:id', async (req, res) => res.json(await deletePod(Number(req.params.id), req.user)));
operationsRouter.get('/pod/:id', async (req, res) => {
  const id = Number(req.params.id);
  const pod = Number.isInteger(id) ? await getPod(id, req.user) : null;
  if (!pod) throw new OpsError('POD not found', 404);
  res.set({ 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  res.send(Buffer.from(pod.image));
});

operationsRouter.use((err, _req, res, next) => {
  if (err instanceof OpsError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The photo is too big' });
  next(err);
});
