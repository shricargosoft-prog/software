import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { applyClientTerms, calculateBooking } from '../../lib/calc.js';
import { chargesOf, ratesOf } from '../rates/rates.service.js';
import { getSettings } from '../settings/settings.service.js';
import { bookingBranchFor } from '../branches/branches.service.js';

export class DuplicateDocketError extends Error {}

// e.g. no freight rate set for the destination state
export class BookingFieldError extends Error {
  constructor(fields) {
    super(Object.values(fields)[0]);
    this.fields = fields;
  }
}

export async function docketExists(docketNumber) {
  const found = await prisma.booking.findUnique({ where: { docketNumber }, select: { id: true } });
  return Boolean(found);
}

// Totals are always recalculated here on the server — the browser's numbers
// are only for display.
export function createCashBooking(data, user) {
  return createBooking(data, user, 'CASH');
}

// Account booking: billed to a client (party) monthly. A branch can book only
// for its own clients; the admin for any active client.
// branch: the booking branch when it is not the login's own (admin completing a branch's imported row)
export async function createAccountBooking(data, user, branch = null) {
  const party = await prisma.party.findUnique({ where: { id: data.partyId } });
  if (!party || (user.role === 'BRANCH' && party.branchId !== user.branch?.id)) {
    throw new BookingFieldError({ partyId: 'Client not found' });
  }
  if (!party.isActive) throw new BookingFieldError({ partyId: 'This client is deactivated' });
  return createBooking(data, user, 'ACCOUNT', party, branch);
}

async function createBooking(data, user, bookingType, party = null, bookingBranch = null) {
  const userId = user.id;
  const branch = bookingBranch || await bookingBranchFor(user);
  if (!branch) throw new BookingFieldError({ branch: 'Your login is not linked to a branch' });
  // GST: the type ticked on the client; none = same state as the booking branch -> CGST + SGST, otherwise IGST
  const settings = { ...(await getSettings()), branchState: branch.state, gstType: party?.gstType ?? null };
  // Account booking: the client's own rate for this destination and its fixed charges; none = general ones
  const terms = party ? applyClientTerms(data, settings, { rates: await ratesOf(party.id), charges: chargesOf(party) }) : { input: data, settings };
  // The form asks the rate only while there is none; if it was set meanwhile, never save another amount than the one on the screen
  const justSet = () => new BookingFieldError({ customRate: `The rate for ${data.destCity} was just set by someone else. Please check the new total and save again.` });
  if (terms.ownRate && data.customRate !== null && data.customRate !== terms.ownRate.rate) throw justSet();
  const calc = calculateBooking(terms.input, terms.settings);
  if (calc.ratePerKg === null) {
    throw new BookingFieldError({
      customRate: bookingType === 'CASH' ? 'Enter the rate (₹ per kg)' : `This client has no rate for ${data.destCity} yet. Enter the rate (₹ per kg).`,
    });
  }

  // First booking to this destination: the typed rate becomes the client's rate (saved together with the booking)
  const newRate = party && !terms.ownRate && terms.input.customRate !== null
    ? [prisma.clientRate.create({ data: { partyId: party.id, state: data.destState, city: data.destCity.replace(/\s+/g, ' '), ratePerKg: calc.ratePerKg } })]
    : [];

  const bookingDate = new Date(`${data.bookingDate}T00:00:00Z`);
  try {
    const saved = await prisma.$transaction([...newRate, prisma.booking.create({
      data: {
        bookingType,
        partyId: party?.id ?? null,
        createdById: userId,
        branchId: branch.id,
        docketNumber: data.docketNumber,
        bookingDate,
        originState: branch.state,
        destState: data.destState,
        destCity: data.destCity,
        senderName: data.senderName,
        receiverName: data.receiverName,
        invoiceNumber: data.invoiceNumber,
        invoiceAmount: data.invoiceAmount,
        invoices: data.invoices,
        totalBoxes: data.totalBoxes,
        actualWeight: calc.actualWeight,
        volumetricWeight: calc.volumetricWeight,
        chargeableWeight: calc.chargeableWeight,
        freightCharge: calc.freightCharge,
        fuelCharge: calc.fuelCharge,
        docketCharge: calc.docketCharge,
        handlingCharge: calc.handlingCharge,
        odaCharge: calc.odaCharge,
        totalCharge: calc.totalCharge,
        toPay: bookingType === 'CASH' && data.toPay,
        gstType: calc.gstType,
        gstRate: calc.gstRate,
        cgstAmount: calc.cgstAmount,
        sgstAmount: calc.sgstAmount,
        igstAmount: calc.igstAmount,
        gstAmount: calc.gstAmount,
        grandTotal: calc.grandTotal,
        volDivisor: Math.round(settings.volumetricDivisor),
        volMultiplier: settings.volumetricMultiplier,
        weightRoundStep: calc.weightRoundStep,
        ratePerKg: calc.ratePerKg,
        fuelPercent: calc.fuelPercent,
        ewayBills: { create: data.ewayBills.map((ewayBillNumber) => ({ ewayBillNumber })) },
        currentStatus: 'BOOKED',
        trackingEvents: {
          create: { status: 'BOOKED', location: `${branch.city}, ${branch.state}`, createdById: userId },
        },
        dimensions: {
          create: calc.dimensions.map((d) => ({
            lengthCm: d.length,
            widthCm: d.width,
            heightCm: d.height,
            quantity: d.quantity,
            volumetricWeight: d.rowTotal,
          })),
        },
      },
      include: { dimensions: true, ewayBills: true, party: { select: { id: true, name: true } } },
    })]);
    return saved.at(-1);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      if (err.meta?.modelName === 'ClientRate') throw justSet();
      throw new DuplicateDocketError(`Docket ${data.docketNumber} already exists`);
    }
    throw err;
  }
}

// Removes the booking for good, with its boxes, e-way bills and tracking history (database cascade).
// Admin only (see the route). Returns false if it is already gone.
export async function deleteBooking(id) {
  const { count } = await prisma.booking.deleteMany({ where: { id } });
  return count > 0;
}

// Branch logins only see their own branch's bookings
export async function getBooking(id, user) {
  return prisma.booking.findFirst({
    where: { id, ...(user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {}) },
    include: {
      dimensions: { orderBy: { id: 'asc' } },
      ewayBills: { orderBy: { id: 'asc' } },
      createdBy: { select: { name: true } },
      branch: { select: { name: true, city: true, state: true, phone: true } },
      party: { select: { id: true, name: true, gstNumber: true, phone: true, address: true } },
    },
  });
}
