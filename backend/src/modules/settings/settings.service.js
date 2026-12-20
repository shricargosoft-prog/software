import { prisma } from '../../db.js';
import { DEFAULT_SETTINGS } from '../../lib/calc.js';

// DB keys -> app setting names
const KEYS = {
  volumetric_divisor: 'volumetricDivisor',
  volumetric_multiplier: 'volumetricMultiplier',
  gst_rate: 'gstRate',
  weight_round_step: 'weightRoundStep',
  fuel_percent: 'fuelPercent',
  freight_rate: 'freightRate',
  edd_same_state_days: 'eddSameStateDays',
  edd_other_state_days: 'eddOtherStateDays',
};
const DB_KEY = Object.fromEntries(Object.entries(KEYS).map(([db, name]) => [name, db]));

// These settings may be 0 (0 GST, or no weight rounding)
const ZERO_ALLOWED = new Set(['gstRate', 'weightRoundStep', 'fuelPercent', 'freightRate', 'eddSameStateDays', 'eddOtherStateDays']);

export async function getSettings() {
  const rows = await prisma.setting.findMany({ where: { key: { in: Object.keys(KEYS) } } });
  // branchState is not a setting any more: GST uses the booking branch's state
  const { branchState: _unused, ...settings } = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const name = KEYS[row.key];
    if (!name) continue;
    const n = Number(row.value);
    if (Number.isFinite(n) && (n > 0 || (n === 0 && ZERO_ALLOWED.has(name)))) settings[name] = n;
  }
  return settings;
}

// Allowed range for each number setting
const NUMBER_RULES = {
  volumetricDivisor: { min: 1, max: 1_000_000, integer: true, label: 'Volumetric divisor' },
  volumetricMultiplier: { min: 0.001, max: 1000, label: 'Volumetric multiplier' },
  gstRate: { min: 0, max: 100, label: 'GST rate' },
  weightRoundStep: { min: 0, max: 100, label: 'Weight rounding step' },
  fuelPercent: { min: 0, max: 100, label: 'Fuel charge %' },
  freightRate: { min: 0, max: 100_000, label: 'Freight rate' },
  eddSameStateDays: { min: 0, max: 90, integer: true, label: 'Days for same state' },
  eddOtherStateDays: { min: 0, max: 90, integer: true, label: 'Days for other states' },
};

// Checks the admin's input. Returns { errors, values } with only valid, changed-or-not fields.
export function validateSettings(body = {}) {
  const errors = {};
  const values = {};
  for (const [name, rule] of Object.entries(NUMBER_RULES)) {
    if (body[name] === undefined) continue;
    const n = body[name] === '' || body[name] === null ? NaN : Number(body[name]);
    if (!Number.isFinite(n)) errors[name] = `${rule.label} must be a number`;
    else if (rule.integer && !Number.isInteger(n)) errors[name] = `${rule.label} must be a whole number`;
    else if (n < rule.min || n > rule.max) errors[name] = `${rule.label} must be between ${rule.min} and ${rule.max}`;
    else values[name] = n;
  }
  return { errors, values };
}

export async function updateSettings(values) {
  await prisma.$transaction(
    Object.entries(values).map(([name, value]) =>
      prisma.setting.upsert({
        where: { key: DB_KEY[name] },
        update: { value: String(value) },
        create: { key: DB_KEY[name], value: String(value) },
      }),
    ),
  );
  return getSettings();
}

export async function lastUpdatedAt() {
  const row = await prisma.setting.findFirst({ where: { key: { in: Object.keys(KEYS) } }, orderBy: { updatedAt: 'desc' }, select: { updatedAt: true } });
  return row?.updatedAt ?? null;
}
