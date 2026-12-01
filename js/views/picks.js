// #/picks - alliance selection pick list. Drag (or use the arrows) to reorder, tap a team
// to mark it picked during selection, and move teams we never want into "Do not pick".
import * as store from '../store.js';
import * as data from '../data.js';
import { icon } from '../icons.js';
import { ratingChip } from '../charts.js';
import { mean, esc, num, $, $$, debounce } from '../util.js';
import { pageHead } from '../ui.js';

// Default order score (higher is better). A simple, explainable blend:
//   rating  : competitor 40, good 30, mid 18, weak 8, poor 0      (the notebook's judgement)
//   average : 0.35 x season average, capped at 120 (max 42)          (what they score in matches)
//   skills  : 0.10 x skills total, capped at 200 (max 20)             (auton and driver ability)
//   our sheets (if any): +0.2 x (average sheet score - 50)            (what we saw ourselves)
//   penalties: -5 if their record was "flattered", -4 per foul/breakdown/tip risk
const RATING_PTS = { competitor: 40, good: 30, mid: 18, bad: 8, poor: 0 };
export function defaultScore(t) {
  let s = RATING_PTS[t.rating] ?? 15;
  s += 0.35 * Math.min(t.avg ?? 50, 120);
  s += 0.1 * Math.min(t.skills?.total ?? 0, 200);
  const sheets = store.entriesFor(t.number);
  if (sheets.length) s += 0.2 * (mean(sheets.map(e => e.score)) - 50);
  if (t.flags?.includes('flattered')) s -= 5;
  s -= 4 * (t.risks || []).filter(r => ['foul', 'breakdown', 'tip'].includes(r)).length;
  return s;
}
const defaultOrder = () => data.atNationals().filter(t => !t.us).sort((a, b) => defaultScore(b) - defaultScore(a)).map(t => t.number);

export function render(root) {
  let pool = new Set(data.atNationals().filter(t => !t.us).map(t => t.number));
  // Load the saved list, dropping teams that left the field and appending new ones.
  let pl = store.getPicklist();
  if (!pl) pl = { order: defaultOrder(), picked: [], dnp: [], notes: {} };
  pl = { ...pl, order: pl.order.filter(n => pool.has(n)), picked: (pl.picked || []).filter(n => pool.has(n)), dnp: (pl.dnp || []).filter(n => pool.has(n)), notes: pl.notes || {} };
  defaultOrder().forEach(n => { if (!pl.order.includes(n)) pl.order.push(n); });

  let dragging = false, own = false, confirmReset = false, focusAfter = null;
  const save = () => { own = true; store.setPicklist(pl); own = false; };

  const isActive = n => !pl.picked.includes(n) && !pl.dnp.includes(n);

  function rowHTML(n, rank, kind) {
    const t = data.getTeam(n);
    const picked = kind === 'picked', dnp = kind === 'dnp';
    return `<li class="prow ${kind}" data-team="${esc(n)}">
      ${kind === 'active' ? `<button class="grip" type="button" data-grip aria-label="Drag ${esc(n)} to reorder">${icon('grip', 18)}</button>` : '<span class="grip-sp"></span>'}
      <span class="rk mono">${dnp ? '' : rank}</span>
      <button class="pmain" type="button" data-toggle aria-pressed="${picked}" ${dnp ? 'disabled' : ''}>
        <span class="pl1"><span class="mono">${esc(n)}</span> <span class="nm">${esc(t.name || '')}</span></span>
        <span class="pl2"><span class="mono">avg ${t.avg != null ? num(t.avg) : '–'}</span><span class="mono">skills ${t.skills?.total != null ? num(t.skills.total) : '–'}</span>${ratingChip(t.rating)}${picked ? '<span class="tag">picked</span>' : ''}</span>
      </button>
      <span class="pbtns">
        ${kind === 'active' ? `<button class="ib" type="button" data-up aria-label="Move ${esc(n)} up">${icon('up', 18)}</button><button class="ib" type="button" data-down aria-label="Move ${esc(n)} down">${icon('down', 18)}</button>` : ''}
        ${dnp ? `<button class="btn sm" type="button" data-restore>Restore</button>` : `<button class="ib" type="button" data-dnp aria-label="Move ${esc(n)} to do not pick" title="Do not pick">${icon('x', 18)}</button>`}
      </span>
      <input class="pnote" type="text" data-note placeholder="Note" aria-label="Note for ${esc(n)}" value="${esc(pl.notes[n] || '')}" maxlength="140">
    </li>`;
  }

  function draw() {
    const ranked = pl.order.filter(n => !pl.dnp.includes(n));
    const rank = n => ranked.indexOf(n) + 1;
    const active = pl.order.filter(isActive), picked = ranked.filter(n => pl.picked.includes(n)), dnp = pl.order.filter(n => pl.dnp.includes(n));
    const resetBtns = confirmReset ? '<button class="btn sm danger" id="resetYes">Reset order</button> <button class="btn sm" id="resetNo">Keep</button>' : '<button class="btn sm" id="reset">Reset to default order</button>';
    root.innerHTML = `<div class="page narrow">
      ${pageHead('Alliance selection', 'Pick list', 'Every team at Nationals except us. Drag the handle or use the arrows to reorder, and tap a team when another alliance picks it.', resetBtns)}
      <ol class="plist-active" id="active">${active.map(n => rowHTML(n, rank(n), 'active')).join('') || '<li class="empty">Everyone has been picked or removed.</li>'}</ol>
      ${picked.length ? `<h2 class="sec">Picked <small>${picked.length}</small></h2><ol class="plist-picked">${picked.map(n => rowHTML(n, rank(n), 'picked')).join('')}</ol>` : ''}
      <h2 class="sec">Do not pick <small>${dnp.length}</small></h2>
      ${dnp.length ? `<ol class="plist-dnp">${dnp.map(n => rowHTML(n, 0, 'dnp')).join('')}</ol>` : '<p class="muted">Teams you would turn down go here. Use the cross on a row.</p>'}
    </div>`;
    if (focusAfter) { $(focusAfter, root)?.focus(); focusAfter = null; }
  }

  // New full order after the visible active rows were rearranged: active teams fill the
  // slots that active teams held before, so picked and removed teams keep their places.
  function setActiveOrder(seq) {
    const slots = pl.order.map((n, i) => (isActive(n) ? i : -1)).filter(i => i >= 0);
    const next = [...pl.order];
    seq.forEach((n, k) => { next[slots[k]] = n; });
    pl.order = next;
    save();
  }

  function move(n, delta) {
    const act = pl.order.filter(isActive), i = act.indexOf(n), j = i + delta;
    if (j < 0 || j >= act.length) return;
    [act[i], act[j]] = [act[j], act[i]];
    setActiveOrder(act);
    focusAfter = `[data-team="${n}"] ${delta < 0 ? '[data-up]' : '[data-down]'}`;
    draw();
  }

  // ---- drag with pointer events (mouse, pen and touch) ----
  function startDrag(ev, row) {
    const list = row.parentElement;
    ev.preventDefault();
    dragging = true;
    const grip = ev.target.closest('[data-grip]');
    grip.setPointerCapture(ev.pointerId);
    let startPageY = ev.pageY, lastClientY = ev.clientY, raf = 0;
    row.classList.add('drag');
    // Move the row with the pointer; swap places in the DOM when it passes a neighbour's middle.
    const gap = parseFloat(getComputedStyle(row).marginBottom) || 0; // rows are cards with a gap between them
    const update = pageY => {
      row.style.transform = `translateY(${pageY - startPageY}px)`;
      const mid = row.getBoundingClientRect().top + row.offsetHeight / 2;
      const next = row.nextElementSibling, prev = row.previousElementSibling;
      if (next && mid > next.getBoundingClientRect().top + next.offsetHeight / 2) { startPageY += next.offsetHeight + gap; list.insertBefore(next, row); }
      else if (prev && mid < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { startPageY -= prev.offsetHeight + gap; list.insertBefore(row, prev); }
      row.style.transform = `translateY(${pageY - startPageY}px)`;
    };
    // Scroll the page when the pointer is near the top or bottom edge.
    const scrollLoop = () => {
      const y = lastClientY;
      const dy = y < 90 ? -12 : y > innerHeight - 120 ? 12 : 0;
      if (dy) { scrollBy(0, dy); update(lastClientY + scrollY); }
      raf = requestAnimationFrame(scrollLoop);
    };
    raf = requestAnimationFrame(scrollLoop);
    const move = e => { lastClientY = e.clientY; update(e.pageY); };
    const end = () => {
      cancelAnimationFrame(raf);
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', end);
      grip.removeEventListener('pointercancel', end);
      dragging = false;
      setActiveOrder($$('.prow', list).map(r => r.dataset.team));
      draw();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }

  root.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-grip]');
    if (g) startDrag(e, g.closest('.prow'));
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'reset') { confirmReset = true; draw(); return; }
    if (b.id === 'resetNo') { confirmReset = false; draw(); return; }
    if (b.id === 'resetYes') { pl.order = defaultOrder(); confirmReset = false; save(); draw(); return; }
    const row = b.closest('.prow'); if (!row) return;
    const n = row.dataset.team;
    if (b.hasAttribute('data-toggle')) {
      pl.picked = pl.picked.includes(n) ? pl.picked.filter(x => x !== n) : [...pl.picked, n];
      save(); focusAfter = `[data-team="${n}"] [data-toggle]`; draw();
    } else if (b.hasAttribute('data-up')) move(n, -1);
    else if (b.hasAttribute('data-down')) move(n, 1);
    else if (b.hasAttribute('data-dnp')) { pl.dnp = [...pl.dnp, n]; pl.picked = pl.picked.filter(x => x !== n); save(); draw(); }
    else if (b.hasAttribute('data-restore')) { pl.dnp = pl.dnp.filter(x => x !== n); save(); draw(); }
  });
  const saveNote = debounce(() => save(), 400);
  root.addEventListener('input', e => {
    if (!e.target.matches('[data-note]')) return;
    const n = e.target.closest('.prow').dataset.team;
    pl.notes = { ...pl.notes, [n]: e.target.value };
    saveNote();
  });

  draw();
  // A newer list from a teammate replaces ours (unless we are in the middle of dragging).
  const off = store.on('picklist', () => {
    if (own || dragging) return;
    const next = store.getPicklist(); if (!next) return;
    pl = { ...next, order: next.order.filter(n => pool.has(n)), picked: next.picked || [], dnp: next.dnp || [], notes: next.notes || {} };
    defaultOrder().forEach(n => { if (!pl.order.includes(n)) pl.order.push(n); });
    if (!root.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') draw();
  });
  // Teams hidden, restored or added by an edit leave or join the list.
  const offTeams = store.on('teams', () => {
    pool = new Set(data.atNationals().filter(t => !t.us).map(t => t.number));
    pl = { ...pl, order: pl.order.filter(n => pool.has(n)), picked: pl.picked.filter(n => pool.has(n)), dnp: pl.dnp.filter(n => pool.has(n)) };
    defaultOrder().forEach(n => { if (!pl.order.includes(n)) pl.order.push(n); });
    if (!dragging && document.activeElement?.tagName !== 'INPUT') draw();
  });
  return () => { off(); offTeams(); };
}
