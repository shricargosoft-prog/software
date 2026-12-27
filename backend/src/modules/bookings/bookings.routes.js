import { Router } from 'express';
import { requireRole } from '../auth/session.js';
import { validateAccountBooking, validateCashBooking } from './bookings.validation.js';
import { listBookings } from './bookings.list.js';
import { editBooking } from './bookings.edit.js';
import { BookingFieldError, createAccountBooking, createCashBooking, deleteBooking, docketExists, getBooking, DuplicateDocketError } from './bookings.service.js';

export const bookingsRouter = Router();

// GET /api/bookings/check-docket?docket=ABC123  ->  { exists: true|false }
bookingsRouter.get('/check-docket', async (req, res) => {
  const docket = String(req.query.docket || '').trim();
  if (!docket) return res.status(400).json({ error: 'docket is required' });
  res.json({ docket, exists: await docketExists(docket) });
});

// GET /api/bookings?month=2026-12|all&from=&to=&branchId=&partyId=&sender=&find=&type=CASH|ACCOUNT&q=&page=
// Booking history with totals. A branch sees only its own bookings.
bookingsRouter.get('/', async (req, res) => {
  res.json(await listBookings(req.query, req.user));
});

// POST /api/bookings/cash     ->  saves a cash booking
// POST /api/bookings/account  ->  saves an account (client) booking
bookingsRouter.post('/cash', (req, res) => saveBooking(req, res, validateCashBooking, createCashBooking));
bookingsRouter.post('/account', (req, res) => saveBooking(req, res, validateAccountBooking, createAccountBooking));

async function saveBooking(req, res, validate, create) {
  const { errors, data } = validate(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: 'Please fix the highlighted fields', fields: errors });
  }
  try {
    const booking = await create(data, req.user);
    res.status(201).json({ booking });
  } catch (err) {
    if (err instanceof BookingFieldError) {
      return res.status(400).json({ error: err.message, fields: err.fields });
    }
    if (err instanceof DuplicateDocketError) {
      return res.status(409).json({ error: err.message, fields: { docketNumber: 'This docket number already exists' } });
    }
    throw err;
  }
}

// PATCH /api/bookings/:id { field, value }  ->  one detail changed (Booking History), money worked out again
bookingsRouter.patch('/:id', async (req, res) => {
  try {
    res.json({ booking: await editBooking(req.params.id, String(req.body?.field || ''), req.body?.value, req.user) });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  }
});

// DELETE /api/bookings/:id  ->  admin only, permanent
bookingsRouter.delete('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id' });
  if (!(await deleteBooking(id))) return res.status(404).json({ error: 'Booking not found' });
  console.log(`Booking ${id} deleted by user ${req.user.id}`);
  res.json({ ok: true });
});

// GET /api/bookings/:id  ->  one booking with its box dimensions
bookingsRouter.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id' });
  const booking = await getBooking(id, req.user);
  if (!booking) return res.status(404).json({ error: 'Booking not found' });
  res.json({ booking });
});
