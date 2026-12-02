// Small helpers shared by every view. Nothing here knows about the app's data.

// Escape text before putting it into an HTML template string.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Short unique id for scouting sheets (time + random, same shape as the old app).
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export function median(a) {
  const s = a.filter(x => x != null && !isNaN(x)).sort((x, y) => x - y);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Whole number for display, en dash when missing.
export const num = n => (n == null || isNaN(n) ? '–' : String(Math.round(n)));

// OPR with one decimal and a real minus sign: 38.7, −1.3.
export const opr1 = n => (n == null || isNaN(n) ? '–' : (n < 0 ? '−' : '') + Math.abs(n).toFixed(1));

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Normalise a typed team number: trim and upper-case ("1940h " -> "1940H").
export const normTeam = s => String(s ?? '').trim().toUpperCase();

// A VEX V5 team number: up to six digits and one or two letters, like 93601Z or 1940H.
export const TEAM_RE = /^[0-9]{1,6}[A-Z]{1,2}$/;

// Offer a text file as a download.
export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Copy text; falls back to a rejected promise so callers can show the text instead.
export async function copyText(text) {
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500));
  await Promise.race([navigator.clipboard.writeText(text), timeout]);
}

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// "27/11/26" style date from an ISO string.
export function shortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}
