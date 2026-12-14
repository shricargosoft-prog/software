// "Login lasts only while the tab is open."
// After login the tab gets a mark in sessionStorage: it survives a refresh, and is gone when the tab is closed.
// A tab without the mark (website opened again after closing the tab) must log in again.
// Tabs opened from a logged-in tab (e.g. Print docket, which opens a new tab) ask the open tabs
// over a BroadcastChannel; if a logged-in tab answers, the new tab joins that login.

const KEY = 'sec_tab';
const CHANNEL = 'sec-tab';

export function markTabLoggedIn() {
  try { sessionStorage.setItem(KEY, '1'); } catch {}
}

export function clearTabLogin() {
  try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(ME_KEY); } catch {}
}

// The logged-in user (same shape as /auth/me), kept for this tab so the app opens instantly;
// it is checked again with the server in the background on every page load.
const ME_KEY = 'sec_me';
export function rememberMe(payload) {
  try { sessionStorage.setItem(ME_KEY, JSON.stringify(payload)); } catch {}
}
export function readMe() {
  try { return JSON.parse(sessionStorage.getItem(ME_KEY)); } catch { return null; }
}

export function tabHasLogin() {
  try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } // storage blocked: don't lock the user out
}

// Mounted on every page: answers other tabs asking "is anyone logged in?"
export function answerOtherTabs() {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  const ch = new BroadcastChannel(CHANNEL);
  ch.onmessage = (e) => { if (e.data === 'ping' && tabHasLogin()) ch.postMessage('pong'); };
  return () => ch.close();
}

function askOtherTabs(timeoutMs = 300) {
  return new Promise((resolve) => {
    if (typeof BroadcastChannel === 'undefined') return resolve(false);
    const ch = new BroadcastChannel(CHANNEL);
    const finish = (ok) => { clearTimeout(timer); ch.close(); resolve(ok); };
    const timer = setTimeout(() => finish(false), timeoutMs);
    ch.onmessage = (e) => { if (e.data === 'pong') finish(true); };
    ch.postMessage('ping');
  });
}

// true = this tab may use the existing login; false = it must log in again
export async function ensureTabLogin() {
  if (tabHasLogin()) return true;
  if (await askOtherTabs()) { markTabLoggedIn(); return true; }
  return false;
}
