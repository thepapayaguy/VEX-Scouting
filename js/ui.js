// Small UI helpers shared by the views: page header, brand mark, skeletons,
// count-up numbers and haptic feedback. Nothing here knows about team data.
import { esc, prefersReducedMotion } from './util.js';

// The two Braced chevrons (orange above, white below). Same shapes as brand/mark.svg.
// `tone` 'light' = white lower chevron (use on blue), 'dark' = blue lower chevron (use on light).
export function markSVG(cls = '', tone = 'light') {
  return `<svg class="${cls}" viewBox="616 159 768 528" aria-hidden="true" focusable="false">
    <polygon fill="#F38C46" points="626,441 1000,169 1374,441 1320,517 1000,285 681,517"/>
    <polygon fill="${tone === 'dark' ? '#0A3F9F' : '#FFFFFF'}" points="626,602 1000,329 1374,602 1320,677 1000,445 681,677"/></svg>`;
}

// One-colour chevrons used as a large faint watermark on blue cards.
export function watermarkSVG(cls = 'wm') {
  return `<svg class="${cls}" viewBox="616 159 768 528" aria-hidden="true" focusable="false">
    <polygon fill="currentColor" points="626,441 1000,169 1374,441 1320,517 1000,285 681,517"/>
    <polygon fill="currentColor" points="626,602 1000,329 1374,602 1320,677 1000,445 681,677"/></svg>`;
}

// Every page starts with this block: eyebrow, title, one-line subtitle, optional actions on the right.
export function pageHead(eyebrow, title, sub = '', actions = '') {
  return `<header class="ph"><div class="ph-text"><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1>${sub ? `<p class="ph-sub">${esc(sub)}</p>` : ''}</div>${actions ? `<div class="ph-actions">${actions}</div>` : ''}</header>`;
}

// Shimmering placeholder blocks, shown while a page or a card is loading.
export const skeleton = (lines = 3, cls = '') =>
  `<div class="skel-wrap ${cls}" aria-hidden="true">${Array.from({ length: lines }, (_, i) => `<div class="skel" style="width:${[100, 82, 64, 90][i % 4]}%"></div>`).join('')}</div>`;

export const pageSkeleton = () =>
  `<div class="page" role="status" aria-label="Loading"><div class="skel skel-eyebrow"></div><div class="skel skel-title"></div><div class="skel skel-sub"></div>
   <div class="skel-grid"><div class="skel skel-card"></div><div class="skel skel-card"></div><div class="skel skel-card"></div></div></div>`;

// Short buzz on primary actions, where the browser supports it (not iOS Safari).
export function vibrate(ms = 10) {
  try { navigator.vibrate?.(ms); } catch (e) { /* not supported */ }
}

// ---- count-up numbers ----
// Elements carry data-count="<final number>" and already show that number in their text, so
// the page is right even if this never runs. Each key animates once per page load ("first render").
const counted = new Set();
export function countUp(root, prefix = '') {
  root.querySelectorAll('[data-count]').forEach((el, i) => {
    const key = prefix + ':' + (el.dataset.key || i);
    const to = Number(el.dataset.count);
    if (counted.has(key) || !isFinite(to) || prefersReducedMotion()) { counted.add(key); return; }
    counted.add(key);
    const t0 = performance.now(), dur = 600;
    el.textContent = '0';
    const tick = now => {
      const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); // ease-out
      el.textContent = String(Math.round(to * e));
      if (p < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = String(Math.round(to));
    };
    requestAnimationFrame(tick);
  });
}
