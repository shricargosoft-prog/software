// Small helper for calling the backend.
// "/api/..." is forwarded to the Express backend by next.config.mjs.

// ---------- Fast loading: remember GET answers in this tab ----------
// apiSWR() shows the last answer at once (if any) and then the fresh one from the server.
// Any change (POST/PATCH/DELETE) clears the memory, so a page never keeps showing old data after a save.
const cache = new Map();     // path -> { data, at }
const inflight = new Map();  // path -> promise (two callers asking at once share one request)
const CACHE_MS = 10 * 60_000;

function getFresh(path) {
  if (inflight.has(path)) return inflight.get(path);
  const p = api(path)
    .then((data) => {
      cache.set(path, { data, at: Date.now() });
      return data;
    })
    .finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}

// onData(data, fromCache) runs once with the remembered answer (if there is one) and again with the fresh one
export function apiSWR(path, onData) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < CACHE_MS) onData(hit.data, true);
  return getFresh(path).then((data) => {
    if (!hit || hit.data !== data) onData(data, false);
    return data;
  });
}

// Load pages the user is likely to open next, in the background
export function prefetch(...paths) {
  for (const p of paths) if (!cache.has(p) && !inflight.has(p)) getFresh(p).catch(() => {});
}

export function clearApiCache() {
  cache.clear();
}

export async function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Is the backend running?'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  // Session expired: go to the login page (auth calls handle 401 themselves)
  if (res.status === 401 && !path.startsWith('/auth/') && typeof window !== 'undefined') {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  }
  if (res.ok && method !== 'GET') cache.clear();
  if (!res.ok) {
    const fallback = res.status >= 500 ? 'Cannot reach the server. Is the backend running?' : `Request failed (${res.status})`;
    throw Object.assign(new Error(data.error || fallback), { status: res.status, fields: data.fields || {}, bill: data.bill || null });
  }
  return data;
}

export function formatDateTime(iso) {
  return iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
}

export function formatINR(n) {
  const v = Number(n || 0);
  const text = Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? '−' : ''}₹ ${text}`;
}

export function formatKg(n) {
  return `${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })} kg`;
}

// Today's date as YYYY-MM-DD in the user's local time zone
export function todayLocal() {
  const d = new Date();
  const pad = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Short Indian money: ₹ 950 · ₹ 12.5K · ₹ 3.4 L · ₹ 1.2 Cr
export function formatINRShort(n) {
  const v = Number(n || 0);
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  const fmt = (x, unit) => `${sign}₹ ${x.toLocaleString('en-IN', { maximumFractionDigits: x < 10 ? 1 : 0 })}${unit}`;
  if (a >= 1e7) return fmt(a / 1e7, ' Cr');
  if (a >= 1e5) return fmt(a / 1e5, ' L');
  if (a >= 1e4) return fmt(a / 1e3, 'K');
  return `${sign}₹ ${a.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

// "2026-12-05" or ISO date-time -> "05 Dec 2026" (dates are stored without time, read as UTC)
export function formatDate(value) {
  if (!value) return '—';
  const d = new Date(String(value).length === 10 ? `${value}T00:00:00Z` : value);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// "2026-12" -> "December 2026" (short: "Dec 26")
export function monthLabel(month, short = false) {
  const [y, m] = String(month).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, 1));
  return short
    ? d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' })
    : d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function currentMonthLocal() {
  return todayLocal().slice(0, 7);
}

export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Downloads rows as a CSV file (opens in Excel)
export function downloadCSV(filename, header, rows) {
  const cell = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Guard against spreadsheet formulas in typed text
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Saves a file made by the server (Excel), with the name the server gives it
export async function downloadFile(url, fallbackName) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not make the Excel file. Please try again.');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = /filename="?([^";]+)/.exec(res.headers.get('content-disposition') || '')?.[1] || fallbackName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
