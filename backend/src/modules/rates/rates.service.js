// Client rates: ₹ per kg for each client and destination, used by Account Booking.
// city + state = that city; state only = the whole state; both empty = all other destinations.
import { prisma } from '../../db.js';
import { INDIA_STATES } from '../../lib/india-states.js';

const select = { id: true, state: true, city: true, ratePerKg: true };
const orderBy = [{ state: 'asc' }, { city: 'asc' }];
const plain = (r) => ({ id: r.id, state: r.state, city: r.city, rate: Number(r.ratePerKg) });

export const ratesOf = async (partyId) => (await prisma.clientRate.findMany({ where: { partyId }, select, orderBy })).map(plain);

// Fixed fuel (either % or ₹) and docket charge of a client, the same for every destination; null = not fixed
const orNull = (v) => (v === null ? null : Number(v));
export const chargesOf = (p) => ({ fuelPercent: orNull(p.fuelPercent), fuelAmount: orNull(p.fuelAmount), docketCharge: orNull(p.docketCharge) });

// { fuel, fuelType: 'PERCENT' | 'AMOUNT', docketCharge }; an empty box = not fixed, 0 = no charge
export function validateCharges(body = {}) {
  const fields = {};
  const read = (key, max, text) => {
    const v = String(body?.[key] ?? '').trim();
    if (!v) return null;
    const n = Math.round(Number(v) * 100) / 100;
    if (!(n >= 0 && n <= max)) fields[key] = text;
    return n;
  };
  const isAmount = body?.fuelType === 'AMOUNT';
  const fuel = read('fuel', isAmount ? 100_000 : 100, isAmount ? 'Fuel charge must be 0 to 1,00,000' : 'Fuel charge must be 0 to 100 %');
  const docketCharge = read('docketCharge', 100_000, 'Docket charge must be 0 to 1,00,000');
  return { fields, data: { fuelPercent: isAmount ? null : fuel, fuelAmount: isAmount ? fuel : null, docketCharge } };
}

// Every client (branch login: its own) with its rates
export async function clientsWithRates(user) {
  const parties = await prisma.party.findMany({
    where: user.role === 'BRANCH' ? { branchId: user.branch?.id ?? -1 } : {},
    orderBy: { name: 'asc' },
    select: { id: true, name: true, isActive: true, branch: { select: { name: true, code: true } }, fuelPercent: true, fuelAmount: true, docketCharge: true, rates: { select, orderBy } },
  });
  return parties.map(({ fuelPercent, fuelAmount, docketCharge, rates, ...p }) => ({ ...p, charges: chargesOf({ fuelPercent, fuelAmount, docketCharge }), rates: rates.map(plain) }));
}

export function validateRate(body = {}) {
  const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
  const state = clean(body?.state);
  const city = clean(body?.city);
  const fields = {};
  if (state && !INDIA_STATES.includes(state)) fields.destination = 'Select the destination from the list';
  else if (city && !state) fields.destination = 'Select the state of this city';
  else if (city.length > 120) fields.destination = 'City name is too long';
  const rate = clean(body?.rate) === '' ? NaN : Math.round(Number(body.rate) * 100) / 100;
  if (!(rate > 0 && rate <= 100_000)) fields.rate = 'Enter the rate in ₹ per kg, more than 0';
  return { fields, data: { state, city, rate } };
}

// New destination = added, known destination (capitals do not matter) = rate changed
export async function saveRate(partyId, { state, city, rate }) {
  const old = await prisma.clientRate.findFirst({ where: { partyId, state, city: { equals: city, mode: 'insensitive' } }, select: { id: true } });
  if (old) await prisma.clientRate.update({ where: { id: old.id }, data: { ratePerKg: rate } });
  else {
    await prisma.clientRate.upsert({
      where: { partyId_state_city: { partyId, state, city } },
      update: { ratePerKg: rate },
      create: { partyId, state, city, ratePerKg: rate },
    });
  }
}

// Copies the destinations this client does not have yet; its own rates stay as they are
export async function copyRates(partyId, fromId) {
  const [own, from] = await Promise.all([ratesOf(partyId), ratesOf(fromId)]);
  const key = (r) => `${r.state}|${r.city}`.toLowerCase();
  const have = new Set(own.map(key));
  const { count } = await prisma.clientRate.createMany({
    data: from.filter((r) => !have.has(key(r))).map((r) => ({ partyId, state: r.state, city: r.city, ratePerKg: r.rate })),
    skipDuplicates: true,
  });
  return count;
}
