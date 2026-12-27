// Credit notes (admin: every client, branch login: own clients). Only the admin deletes one.
import { Router } from 'express';
import { requireRole } from '../auth/session.js';
import { addNote, clientGst, CreditNoteError, deleteNote, docketInfo, editNote, getNote, listNotes } from './credit-notes.service.js';

export const creditNotesRouter = Router();

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (!(err instanceof CreditNoteError)) throw err;
    res.status(err.status).json({ error: err.message, ...(err.fields ? { fields: err.fields } : {}) });
  }
};

// GET /api/credit-notes?partyId=&q=
creditNotesRouter.get('/', handle(async (req, res) => res.json(await listNotes(req.query, req.user))));
// GET /api/credit-notes/docket?partyId=&number=  ->  the docket shown in the form
creditNotesRouter.get('/docket', handle(async (req, res) => res.json({ docket: await docketInfo(Number(req.query.partyId), String(req.query.number || '').trim(), req.user) })));
// GET /api/credit-notes/gst?partyId=  ->  GST of a credit note without a docket
creditNotesRouter.get('/gst', handle(async (req, res) => res.json({ gst: await clientGst(Number(req.query.partyId), req.user) })));
creditNotesRouter.get('/:id', handle(async (req, res) => res.json({ note: await getNote(Number(req.params.id), req.user) })));
creditNotesRouter.post('/', handle(async (req, res) => res.status(201).json({ note: await addNote(req.body || {}, req.user) })));
creditNotesRouter.patch('/:id', handle(async (req, res) => res.json({ note: await editNote(Number(req.params.id), req.body || {}, req.user) })));
creditNotesRouter.delete('/:id', requireRole('ADMIN'), handle(async (req, res) => {
  await deleteNote(Number(req.params.id));
  res.json({ ok: true });
}));
