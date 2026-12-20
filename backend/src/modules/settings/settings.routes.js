import { Router } from 'express';
import { requireRole } from '../auth/session.js';
import { getBank, saveBank, validateBank } from './bank.service.js';
import { getStamp, removeStamp, saveStamp, stampError } from './stamp.service.js';
import { getSettings, lastUpdatedAt, updateSettings, validateSettings } from './settings.service.js';

export const settingsRouter = Router();

// Admin and branch logins (the booking form needs these for live totals)
settingsRouter.get('/', requireRole('ADMIN', 'BRANCH'), async (_req, res) => {
  res.json(await getSettings());
});

// Admin screen: settings + when they were last changed
settingsRouter.get('/admin', requireRole('ADMIN'), async (_req, res) => {
  res.json({ settings: await getSettings(), updatedAt: await lastUpdatedAt() });
});

// Our bank details (My Account, admin only). Branches see them only on the bills.
settingsRouter.get('/bank', requireRole('ADMIN'), async (_req, res) => res.json({ bank: await getBank() }));
settingsRouter.put('/bank', requireRole('ADMIN'), async (req, res) => {
  const { errors, values } = validateBank(req.body);
  if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields', fields: errors });
  const bank = await saveBank(values);
  console.log(`[settings] bank details changed by user ${req.user.id}`);
  res.json({ bank });
});

// Our stamp + signature (My Account, admin only). Branches get it only with a bill.
settingsRouter.get('/stamp', requireRole('ADMIN'), async (_req, res) => res.json({ stamp: await getStamp() }));
settingsRouter.put('/stamp', requireRole('ADMIN'), async (req, res) => {
  const error = stampError(req.body?.image);
  if (error) return res.status(400).json({ error });
  await saveStamp(req.body.image);
  console.log(`[settings] stamp & signature changed by user ${req.user.id}`);
  res.json({ ok: true });
});
settingsRouter.delete('/stamp', requireRole('ADMIN'), async (req, res) => {
  await removeStamp();
  console.log(`[settings] stamp & signature removed by user ${req.user.id}`);
  res.json({ ok: true });
});

// Admin only: change one or more settings
settingsRouter.put('/', requireRole('ADMIN'), async (req, res) => {
  const { errors, values } = validateSettings(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: 'Please fix the highlighted fields', fields: errors });
  }
  if (!Object.keys(values).length) return res.status(400).json({ error: 'Nothing to save' });
  const settings = await updateSettings(values);
  console.log(`[settings] changed by ${req.user.email}:`, values);
  res.json({ settings, updatedAt: await lastUpdatedAt() });
});
