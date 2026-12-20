// Validates the Cash Booking form payload.
// Returns { errors: {field: message}, data } — data is cleaned input.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function text(v) {
  return typeof v === 'string' ? v.trim() : v === null || v === undefined ? '' : String(v).trim();
}

function optionalNumber(v) {
  if (v === null || v === undefined || v === '') return { value: null };
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return { error: 'Must be a number 0 or more' };
  return { value: n };
}

export function validateCashBooking(body = {}) {
  const errors = {};
  const data = {};

  data.docketNumber = text(body.docketNumber);
  if (!data.docketNumber) errors.docketNumber = 'Docket number is required';
  else if (data.docketNumber.length > 50) errors.docketNumber = 'Docket number is too long';

  data.bookingDate = text(body.bookingDate);
  if (!data.bookingDate) errors.bookingDate = 'Date is required';
  else if (!DATE_RE.test(data.bookingDate) || Number.isNaN(Date.parse(data.bookingDate))) errors.bookingDate = 'Invalid date';

  for (const [field, label] of [
    ['destState', 'State'],
    ['destCity', 'City'],
    ['senderName', 'Sender name'],
    ['receiverName', 'Receiver name'],
  ]) {
    data[field] = text(body[field]);
    if (!data[field]) errors[field] = `${label} is required`;
    else if (data[field].length > 120) errors[field] = `${label} is too long`;
  }

  data.invoiceNumber = text(body.invoiceNumber) || null;

  const invoiceAmount = optionalNumber(body.invoiceAmount);
  if (invoiceAmount.error) errors.invoiceAmount = invoiceAmount.error;
  data.invoiceAmount = invoiceAmount.value;

  const boxes = Number(body.totalBoxes);
  if (body.totalBoxes === '' || body.totalBoxes === null || body.totalBoxes === undefined) errors.totalBoxes = 'Total boxes is required';
  else if (!Number.isInteger(boxes) || boxes < 1) errors.totalBoxes = 'Total boxes must be a whole number, 1 or more';
  data.totalBoxes = boxes;

  const actual = optionalNumber(body.actualWeight);
  if (body.actualWeight === '' || body.actualWeight === null || body.actualWeight === undefined) errors.actualWeight = 'Actual weight is required';
  else if (actual.error) errors.actualWeight = actual.error;
  else if (actual.value <= 0) errors.actualWeight = 'Actual weight must be more than 0';
  data.actualWeight = actual.value;

  // Cash booking only: rate (₹/kg) and fuel charge (₹) typed by hand. Empty = automatic, from Settings.
  for (const k of ['customRate', 'customFuel']) {
    const n = optionalNumber(body[k]);
    if (n.error) errors[k] = n.error;
    else if (n.value > 100_000) errors[k] = 'Must be 1,00,000 or less';
    data[k] = n.value;
  }

  // Freight is always calculated on the server
  const docket = optionalNumber(body.docketCharge);
  if (docket.error) errors.docketCharge = docket.error;
  data.docketCharge = docket.value ?? 0;

  // E-way bills: list of 12-digit numbers (optional, any number of them)
  data.ewayBills = [];
  if (body.ewayBills !== undefined && !Array.isArray(body.ewayBills)) {
    errors.ewayBills = 'E-way bills must be a list';
  } else if ((body.ewayBills || []).length > 100) {
    errors.ewayBills = 'Too many e-way bills';
  } else {
    for (const raw of body.ewayBills || []) {
      const n = String(raw ?? '').replace(/\s+/g, '');
      if (!/^\d{12}$/.test(n)) {
        errors.ewayBills = `E-way bill number must be 12 digits (got "${String(raw).slice(0, 30)}")`;
        break;
      }
      if (data.ewayBills.includes(n)) {
        errors.ewayBills = `E-way bill ${n} is added twice`;
        break;
      }
      data.ewayBills.push(n);
    }
  }

  data.toPay = body.toPay === true;

  data.dimensions = [];
  if (body.dimensions !== undefined && !Array.isArray(body.dimensions)) {
    errors.dimensions = 'Dimensions must be a list';
  } else {
    (body.dimensions || []).forEach((d, i) => {
      const vals = ['length', 'width', 'height'].map((k) => d?.[k]);
      const allEmpty = vals.every((v) => v === '' || v === null || v === undefined);
      if (allEmpty) return; // empty row, ignore
      const nums = vals.map(Number);
      if (nums.some((n) => !Number.isFinite(n) || n <= 0)) {
        errors[`dimensions.${i}`] = `Row ${i + 1}: enter length, width and height (more than 0)`;
        return;
      }
      const qty = d.quantity === '' || d.quantity === undefined || d.quantity === null ? 1 : Number(d.quantity);
      if (!Number.isInteger(qty) || qty < 1) {
        errors[`dimensions.${i}`] = `Row ${i + 1}: quantity must be a whole number, 1 or more`;
        return;
      }
      data.dimensions.push({ length: nums[0], width: nums[1], height: nums[2], quantity: qty });
    });
  }

  return { errors, data };
}

// Account booking = cash booking fields + client + handling / ODA charges.
// No "To Pay": the amount goes to the client's monthly bill.
// Fuel stays automatic here, whatever the browser sends; a typed rate counts only for a destination without a client rate.
export function validateAccountBooking(body = {}) {
  const { errors, data } = validateCashBooking({ ...body, customFuel: null });
  const partyId = Number(body.partyId);
  if (!Number.isInteger(partyId) || partyId < 1) errors.partyId = 'Select a client';
  data.partyId = partyId;
  if (data.customRate !== null && !errors.customRate && !(data.customRate >= 0.01)) errors.customRate = 'Enter the rate in ₹ per kg, more than 0';
  for (const k of ['handlingCharge', 'odaCharge']) {
    const n = optionalNumber(body[k]);
    if (n.error) errors[k] = n.error;
    data[k] = n.value ?? 0;
  }
  data.toPay = false;
  return { errors, data };
}
