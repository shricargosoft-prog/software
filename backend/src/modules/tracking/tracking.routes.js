// Public shipment tracking (no login). Shows only status, places and dates —
// never names, phone numbers, addresses or amounts.
import { Router } from 'express';
import { prisma } from '../../db.js';
import { createLimiter } from '../../lib/security.js';

export const publicTrackingRouter = Router();

// Stops people from guessing many docket numbers quickly
const trackByIp = createLimiter({ max: 60, windowMs: 10 * 60_000 });

publicTrackingRouter.get('/:docket', async (req, res) => {
  if (!trackByIp.hit(req.ip)) {
    return res.status(429).json({ error: 'Too many searches. Please wait a few minutes and try again.' });
  }
  const docket = String(req.params.docket || '').trim();
  if (!docket || docket.length > 50) return res.status(400).json({ error: 'Enter a valid docket number' });

  const booking = await prisma.booking.findUnique({
    where: { docketNumber: docket },
    select: {
      docketNumber: true,
      bookingDate: true,
      originState: true,
      destCity: true,
      destState: true,
      totalBoxes: true,
      currentStatus: true,
      trackingEvents: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { status: true, location: true, note: true, createdAt: true },
      },
    },
  });
  if (!booking) return res.status(404).json({ error: 'No shipment found with this docket number.' });
  res.json({ shipment: booking });
});
