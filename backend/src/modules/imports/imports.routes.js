// Import Bookings (Bookings → Import Bookings). Admin + branch; a branch only imports for and sees its own clients.
import express, { Router } from 'express';
import { scopeBranchId } from '../../lib/period.js';
import { completeRow, deleteRow, ImportError, importRows, pendingRows, previewRows, readExcel, template, MAX_ROWS, LABEL } from './imports.service.js';

export const importsRouter = Router();

// GET /api/imports/template  ->  the empty .xlsx to fill in
importsRouter.get('/template', async (_req, res) => {
  res.attachment('Import-Bookings-Template.xlsx');
  res.send(await template());
});

// POST /api/imports/preview?partyId=  (body = the .xlsx file)  ->  every row with what would happen; nothing is saved
importsRouter.post('/preview', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const { rows, found, unknown } = await readExcel(req.body);
  res.json({ rows: await previewRows(rows, req.query.partyId, req.user), found, unknown, labels: LABEL, max: MAX_ROWS });
});

// POST /api/imports  { rows: [{ row, values }], partyId, fileName }  ->  { booked, pending, skipped }
importsRouter.post('/', async (req, res) => res.json(await importRows(req.body || {}, req.user)));

// GET /api/imports/pending?branchId=  ->  rows still to complete
importsRouter.get('/pending', async (req, res) => res.json({ rows: await pendingRows(req.user, scopeBranchId(req.query, req.user)), labels: LABEL }));
importsRouter.patch('/:id', async (req, res) => res.json(await completeRow(Number(req.params.id), req.body?.values, req.user)));
importsRouter.delete('/:id', async (req, res) => res.json(await deleteRow(Number(req.params.id), req.user)));

importsRouter.use((err, _req, res, next) => {
  if (err instanceof ImportError) return res.status(err.status).json({ error: err.message });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The file is too big (at most 5 MB)' });
  next(err);
});
