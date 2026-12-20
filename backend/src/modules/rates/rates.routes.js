// Client rates. Reading: admin and branch (own clients). Changing: admin only.
import { Router } from 'express';
import { prisma } from '../../db.js';
import { requireRole } from '../auth/session.js';
import { getSettings } from '../settings/settings.service.js';
import { chargesOf, clientsWithRates, copyRates, ratesOf, saveRate, validateCharges, validateRate } from './rates.service.js';

export const ratesRouter = Router();

const toId = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2 ** 31 ? Number(v) : 0);
const exists = (id) => prisma.party.findUnique({ where: { id }, select: { id: true } });

ratesRouter.get('/', async (req, res) => {
  const [clients, settings] = await Promise.all([clientsWithRates(req.user), getSettings()]);
  res.json({ clients, generalRate: settings.freightRate, generalFuel: settings.fuelPercent });
});

ratesRouter.use('/:partyId', requireRole('ADMIN'), async (req, res, next) => {
  req.partyId = toId(req.params.partyId);
  if (!(await exists(req.partyId))) return res.status(404).json({ error: 'Client not found' });
  next();
});

// PUT { state, city, rate }  ->  adds the destination or changes its rate
ratesRouter.put('/:partyId', async (req, res) => {
  const { fields, data } = validateRate(req.body);
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });
  await saveRate(req.partyId, data);
  console.log(`[rates] client ${req.partyId} changed by user ${req.user.id}`);
  res.json({ rates: await ratesOf(req.partyId) });
});

// PUT { fuel, fuelType, docketCharge }  ->  fixed charges for every destination
ratesRouter.put('/:partyId/charges', async (req, res) => {
  const { fields, data } = validateCharges(req.body);
  if (Object.keys(fields).length) return res.status(400).json({ error: Object.values(fields)[0], fields });
  const party = await prisma.party.update({ where: { id: req.partyId }, data });
  console.log(`[rates] fixed charges of client ${req.partyId} changed by user ${req.user.id}`);
  res.json({ charges: chargesOf(party) });
});

// POST { from: other client's id }
ratesRouter.post('/:partyId/copy', async (req, res) => {
  const from = toId(req.body?.from);
  if (from === req.partyId || !(await exists(from))) return res.status(400).json({ error: 'Select another client' });
  const copied = await copyRates(req.partyId, from);
  res.json({ copied, rates: await ratesOf(req.partyId) });
});

ratesRouter.delete('/:partyId/:id', async (req, res) => {
  await prisma.clientRate.deleteMany({ where: { id: toId(req.params.id), partyId: req.partyId } });
  res.json({ rates: await ratesOf(req.partyId) });
});
