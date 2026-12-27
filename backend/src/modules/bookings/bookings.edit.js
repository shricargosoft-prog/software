// Booking History: change one detail of a saved booking (double-click a cell). It is the real booking, so the
// change shows everywhere (bills, ledger, GSTR-1, MIS, tracking). Money is never typed here: when the weight or
// the destination changes, freight, fuel, GST and totals are worked out again with the booking's own terms
// (its rate, fuel %, GST rate, weight rounding); an account booking sent to another place takes the client's rate
// for that place when it has one. Every change is kept in booking_edits (who, when, from what to what).
import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { calculateBooking, findClientRate } from '../../lib/calc.js';
import { INDIA_STATES } from '../../lib/india-states.js';
import { isoDate, parseDate } from '../../lib/period.js';
import { ratesOf } from '../rates/rates.service.js';
import { LIST_SELECT } from './bookings.list.js';

export const EDIT_FIELDS = ['docketNumber', 'bookingDate', 'senderName', 'receiverName', 'destination', 'totalBoxes', 'actualWeight'];

const fail = (text, status = 400) => Object.assign(new Error(text), { status });
const n = (v) => (v === null || v === undefined ? 0 : Number(v));

// "Surat, Gujarat" -> { destCity, destState } (the state as in our list)
export function readDestination(value) {
  const text = String(value ?? '').trim().replace(/\s+/g, ' ');
  const cut = text.lastIndexOf(',');
  if (cut < 1) throw fail('Write the destination as City, State (e.g. Surat, Gujarat)');
  const city = text.slice(0, cut).trim();
  const typed = text.slice(cut + 1).trim().toLowerCase();
  const state = INDIA_STATES.find((s) => s.toLowerCase() === typed);
  if (!city) throw fail('Write the city before the comma');
  if (!state) throw fail(`"${text.slice(cut + 1).trim()}" is not a state of India`);
  if (city.length > 120) throw fail('City is too long');
  return { destCity: city, destState: state };
}

// The typed value -> { data for the booking, old and new text for the log } (no money yet)
export function readChange(b, field, raw) {
  const value = String(raw ?? '').trim();
  switch (field) {
    case 'docketNumber':
      if (!value) throw fail('Docket number cannot be empty');
      if (value.length > 50) throw fail('Docket number is too long');
      return { data: { docketNumber: value }, from: b.docketNumber, to: value };
    case 'bookingDate': {
      const d = parseDate(value);
      if (!d || isoDate(d) !== value) throw fail('Enter a valid date');
      return { data: { bookingDate: d }, from: isoDate(b.bookingDate), to: value };
    }
    case 'senderName':
    case 'receiverName': {
      const label = field === 'senderName' ? 'Sender name' : 'Receiver name';
      if (field === 'senderName' && b.bookingType === 'ACCOUNT') throw fail('The client of an account booking cannot be changed here');
      if (!value) throw fail(`${label} cannot be empty`);
      if (value.length > 120) throw fail(`${label} is too long`);
      return { data: { [field]: value }, from: b[field], to: value };
    }
    case 'destination': {
      const dest = readDestination(value);
      return { data: dest, from: `${b.destCity}, ${b.destState}`, to: `${dest.destCity}, ${dest.destState}` };
    }
    case 'totalBoxes': {
      const boxes = Number(value);
      if (!value || !Number.isInteger(boxes) || boxes < 1 || boxes > 100000) throw fail('Total boxes must be a whole number, 1 or more');
      return { data: { totalBoxes: boxes }, from: String(b.totalBoxes), to: String(boxes) };
    }
    case 'actualWeight': {
      const kg = Number(value);
      if (!value || !Number.isFinite(kg) || kg <= 0 || kg > 1e6) throw fail('Actual weight must be more than 0');
      return { data: { actualWeight: Math.round(kg * 100) / 100 }, from: String(n(b.actualWeight)), to: String(Math.round(kg * 100) / 100) };
    }
    default:
      throw fail('This detail cannot be changed here');
  }
}

// Money again for a new weight or destination, with the booking's own terms
export function recalculate(b, change, clientRates = []) {
  const destState = change.destState ?? b.destState;
  const destCity = change.destCity ?? b.destCity;
  const moved = change.destState !== undefined;
  let rate = n(b.ratePerKg);
  if (moved && b.bookingType === 'ACCOUNT') rate = findClientRate(clientRates, destState, destCity)?.rate ?? rate;
  const fixedFuel = n(b.fuelPercent) === 0; // a typed / fixed fuel amount stays the same
  const input = {
    actualWeight: change.actualWeight ?? n(b.actualWeight),
    dimensions: b.dimensions.map((d) => ({ length: n(d.lengthCm), width: n(d.widthCm), height: n(d.heightCm), quantity: d.quantity })),
    destState,
    destCity,
    customRate: rate,
    customFuel: fixedFuel ? n(b.fuelCharge) : null,
    docketCharge: n(b.docketCharge),
    handlingCharge: n(b.handlingCharge),
    odaCharge: n(b.odaCharge),
  };
  const settings = {
    volumetricDivisor: b.volDivisor,
    volumetricMultiplier: n(b.volMultiplier),
    weightRoundStep: n(b.weightRoundStep),
    gstRate: n(b.gstRate),
    fuelPercent: n(b.fuelPercent),
    branchState: b.branch.state,
    gstType: b.party?.gstType ?? null,
  };
  const c = calculateBooking(input, settings);
  return {
    actualWeight: c.actualWeight, volumetricWeight: c.volumetricWeight, chargeableWeight: c.chargeableWeight, ratePerKg: c.ratePerKg,
    freightCharge: c.freightCharge, fuelCharge: c.fuelCharge, fuelPercent: c.fuelPercent, totalCharge: c.totalCharge,
    gstType: c.gstType, cgstAmount: c.cgstAmount, sgstAmount: c.sgstAmount, igstAmount: c.igstAmount, gstAmount: c.gstAmount, grandTotal: c.grandTotal,
  };
}

// Admin: any booking; branch login: its own branch's bookings
export async function editBooking(id, field, value, user) {
  if (!EDIT_FIELDS.includes(field)) throw fail('This detail cannot be changed here');
  const b = await prisma.booking.findFirst({
    where: { id: Number(id) || 0, ...(user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {}) },
    include: { dimensions: true, branch: { select: { state: true } }, party: { select: { id: true, gstType: true } } },
  });
  if (!b) throw fail('Booking not found', 404);
  const { data, from, to } = readChange(b, field, value);
  if (from === to) return prisma.booking.findUnique({ where: { id: b.id }, select: LIST_SELECT }); // nothing changed
  const money = field === 'actualWeight' || field === 'destination'
    ? recalculate(b, data, b.bookingType === 'ACCOUNT' && field === 'destination' ? await ratesOf(b.partyId) : [])
    : {};
  try {
    const [saved] = await prisma.$transaction([
      prisma.booking.update({ where: { id: b.id }, data: { ...data, ...money }, select: LIST_SELECT }),
      prisma.bookingEdit.create({ data: { bookingId: b.id, userId: user.id, field, oldValue: from, newValue: to } }),
    ]);
    return saved;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw fail(`Docket ${to} already exists`, 409);
    throw err;
  }
}
