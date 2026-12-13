// Month / date helpers for reports and lists, plus the branch scope of a login.
// Booking dates are stored as plain dates (no time), so everything works on
// "YYYY-MM-DD" strings in India time.

const MONTH_RE = /^(\d{4})-(\d{2})$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n) => String(n).padStart(2, '0');

// Today's date in India (the server may run in UTC, e.g. on Vercel)
export function todayIST(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
}

export function currentMonth(now = new Date()) {
  return todayIST(now).slice(0, 7);
}

// "2026-12" -> { month, from: Date(2026-12-01), to: Date(2027-01-01) (exclusive), days: 31 }
export function parseMonth(value, now = new Date()) {
  const m = MONTH_RE.exec(String(value || ''));
  let y;
  let mo;
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    y = Number(m[1]);
    mo = Number(m[2]);
  } else {
    [y, mo] = currentMonth(now).split('-').map(Number);
  }
  const from = new Date(Date.UTC(y, mo - 1, 1));
  const to = new Date(Date.UTC(y, mo, 1));
  return { month: `${y}-${pad(mo)}`, from, to, days: Math.round((to - from) / 86400000) };
}

// The month n months before "YYYY-MM" (n can be negative)
export function shiftMonth(month, n) {
  const [y, mo] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 - n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function parseDate(value) {
  return DATE_RE.test(String(value || '')) ? new Date(`${value}T00:00:00Z`) : null;
}

export const isoDate = (d) => d.toISOString().slice(0, 10);

// Which branch a request may see: a branch login only its own; the admin all
// branches (null) or the one asked for with ?branchId=.
export function scopeBranchId(query, user) {
  if (user.role === 'BRANCH') return user.branch?.id ?? -1;
  const id = Number(query?.branchId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// Prisma Decimal / BigInt / null -> plain number
export const num = (v) => (v === null || v === undefined ? 0 : Number(v));
