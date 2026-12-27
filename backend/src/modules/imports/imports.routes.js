// Import Bookings (Bookings → Import Bookings). Admin + branch; a branch only imports for and sees its own clients.
import express, { Router } from 'express';
import { scopeBranchId } from '../../lib/period.js';
import { completeRow, deleteRow, getFormat, ImportError, importRows, pendingRows, previewRows, readExcel, saveFormat, MAX_ROWS, LABEL, COLUMNS } from './imports.service.js';

export const importsRouter = Router();

// GET /api/imports/format?partyId=  ->  the saved column format of the client (none: the general one)
importsRouter.get('/format', async (req, res) => {
  const format = (req.query.partyId && await getFormat(req.query.partyId, req.user)) || await getFormat(null, req.user);
  res.json({ format, fields: COLUMNS.map((c) => ({ key: c.key, label: c.label, required: Boolean(c.required), check: Boolean(c.check) })) });
});
// PUT /api/imports/format  { partyId, format: { columns: { key: 'A' }, startRow } }
importsRouter.put('/format', async (req, res) => res.json({ format: await saveFormat(req.body?.partyId, req.body?.format, req.user) }));

// POST /api/imports/preview?partyId=&format=<json>  (body = the .xlsx file)  ->  every row with what would happen; nothing is saved
importsRouter.post('/preview', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  let format = null;
  try {
    format = req.query.format ? JSON.parse(String(req.query.format)) : null;
  } catch {
    throw new ImportError('Wrong column format');
  }
  const { rows, found, unknown } = await readExcel(req.body, format);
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
