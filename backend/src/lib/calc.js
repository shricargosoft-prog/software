// Booking calculations: volumetric weight, chargeable weight, GST, totals.
//
// IMPORTANT: this exact file is also copied at frontend/lib/calc.js so the
// form can show live totals. Keep both copies identical
// (backend test "calc files are identical" checks this).

export const DEFAULT_SETTINGS = {
  volumetricDivisor: 27000,
  volumetricMultiplier: 6,
  gstRate: 18,
  branchState: 'Maharashtra',
  weightRoundStep: 0.5, // chargeable weight is rounded UP to this step (0 = no rounding)
  fuelPercent: 10, // fuel charge = freight × this %
  freightRate: null, // ₹ per kg, same for every destination; null = not set yet
  eddSameStateDays: 3, // expected delivery date = booking date + days
  eddOtherStateDays: 7,
};

export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function toNum(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Round UP to the next multiple of step, e.g. step 0.5: 12.1 -> 12.5, 12.5 -> 12.5, 12.6 -> 13
export function roundUpTo(n, step) {
  if (!(step > 0)) return round2(n);
  const units = Number((n / step).toFixed(6)); // avoid floating point noise
  return round2(Math.ceil(units) * step);
}

// A dimension row counts only if L, W, H are > 0. Quantity defaults to 1.
export function isFilledDimension(d) {
  return toNum(d.length) > 0 && toNum(d.width) > 0 && toNum(d.height) > 0;
}

// Volumetric weight of ONE box = (L × W × H) ÷ divisor × multiplier
export function boxVolumetricWeight(d, settings) {
  return (toNum(d.length) * toNum(d.width) * toNum(d.height)) / settings.volumetricDivisor * settings.volumetricMultiplier;
}

export function sameState(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

// Client's rate for a destination: its city, else its whole state, else "all other destinations"; null = none.
// rates: [{ state, city, rate }], city '' = whole state, state '' too = all other destinations
export function findClientRate(rates, state, city) {
  const at = (s, c) => rates.find((r) => sameState(r.state, s) && sameState(r.city, c));
  return (state && city && at(state, city)) || (state && at(state, '')) || at('', '') || null;
}

// Account booking: puts the client's own rate and fixed charges over the general ones.
// charges: { fuelPercent, fuelAmount, docketCharge }, the same for every destination; null = not fixed
// A typed rate (customRate) counts only while the client has no rate for the destination (then it is saved as its rate).
export function applyClientTerms(input, settings, { rates = [], charges = {} } = {}) {
  const ownRate = findClientRate(rates, input.destState, input.destCity);
  return {
    ownRate,
    input: { ...input, customRate: ownRate ? null : input.customRate, customFuel: charges.fuelAmount ?? null, docketCharge: charges.docketCharge ?? input.docketCharge },
    settings: { ...settings, freightRate: ownRate ? ownRate.rate : settings.freightRate, fuelPercent: charges.fuelPercent ?? settings.fuelPercent },
  };
}

export function calculateBooking(input, settingsIn = DEFAULT_SETTINGS) {
  const settings = { ...DEFAULT_SETTINGS, ...settingsIn };

  const dimensions = (input.dimensions || [])
    .filter(isFilledDimension)
    .map((d) => {
      const quantity = Math.max(1, Math.floor(toNum(d.quantity) || 1));
      const perBox = boxVolumetricWeight(d, settings);
      return {
        length: toNum(d.length),
        width: toNum(d.width),
        height: toNum(d.height),
        quantity,
        perBox: round2(perBox),
        rowTotal: round2(perBox * quantity),
      };
    });

  const volumetricWeight = round2(dimensions.reduce((sum, d) => sum + d.rowTotal, 0));
  const actualWeight = round2(toNum(input.actualWeight));
  const weightRoundStep = toNum(settings.weightRoundStep);
  const chargeableWeight = roundUpTo(Math.max(actualWeight, volumetricWeight), weightRoundStep);
  const chargedBy = volumetricWeight > actualWeight ? 'VOLUMETRIC' : 'ACTUAL';
  const dimensionBoxes = dimensions.reduce((sum, d) => sum + d.quantity, 0);

  // Freight is automatic: charge for actual weight vs charge for volumetric weight,
  // whichever is MORE. The rate (₹/kg) comes from Settings; a cash booking may type its own (customRate).
  const typed = (v) => v !== null && v !== undefined && v !== '' && Number(v) >= 0;
  const rawRate = typed(input.customRate) ? round2(Number(input.customRate)) : settings.freightRate;
  const ratePerKg = rawRate === null || rawRate === undefined || rawRate === '' || !(Number(rawRate) >= 0) ? null : Number(rawRate);
  const rate = ratePerKg ?? 0;
  const actualCharge = round2(roundUpTo(actualWeight, weightRoundStep) * rate);
  const volumetricCharge = round2(roundUpTo(volumetricWeight, weightRoundStep) * rate);
  const freightCharge = Math.max(actualCharge, volumetricCharge);

  // Fuel is a % of freight; a cash booking may type its own amount (customFuel), then there is no %
  const ownFuel = typed(input.customFuel);
  const fuelPercent = ownFuel ? 0 : toNum(settings.fuelPercent);
  const fuelCharge = ownFuel ? round2(Number(input.customFuel)) : round2((freightCharge * fuelPercent) / 100);

  const docketCharge = round2(toNum(input.docketCharge));
  // Account bookings only (0 for cash): handling and ODA (out of delivery area)
  const handlingCharge = round2(toNum(input.handlingCharge));
  const odaCharge = round2(toNum(input.odaCharge));
  const totalCharge = round2(freightCharge + fuelCharge + docketCharge + handlingCharge + odaCharge);

  const gstRate = toNum(settings.gstRate);
  let gstType = null;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  if (input.destState) {
    // settings.gstType = fixed for this client; otherwise same state as the booking branch -> CGST + SGST
    if (settings.gstType ? settings.gstType === 'CGST_SGST' : sameState(input.destState, settings.branchState)) {
      gstType = 'CGST_SGST';
      cgstAmount = round2((totalCharge * gstRate) / 2 / 100);
      sgstAmount = round2((totalCharge * gstRate) / 2 / 100);
    } else {
      gstType = 'IGST';
      igstAmount = round2((totalCharge * gstRate) / 100);
    }
  }
  const gstAmount = round2(cgstAmount + sgstAmount + igstAmount);
  const grandTotal = round2(totalCharge + gstAmount);

  return {
    dimensions,
    dimensionBoxes,
    actualWeight,
    volumetricWeight,
    chargeableWeight,
    chargedBy,
    weightRoundStep,
    ratePerKg,
    actualCharge,
    volumetricCharge,
    freightCharge,
    fuelPercent,
    fuelCharge,
    docketCharge,
    handlingCharge,
    odaCharge,
    totalCharge,
    gstType,
    gstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount,
    grandTotal,
  };
}
