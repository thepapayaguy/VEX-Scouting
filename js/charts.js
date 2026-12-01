// Hand-written charts. SVG for the scatter plot and sparkline, plain HTML/CSS for
// the small bars and the rating meter. Colours come from CSS variables, so dark
// mode needs no extra code here.
import { esc } from './util.js';
import { RATING_RANK, RATING_LABEL } from './data.js';

// Five small bars, filled according to the notebook rating (competitor = 5 ... poor = 1).
export function ratingMeter(rating) {
  const n = RATING_RANK[rating] || 0;
  return `<span class="meter" role="img" aria-label="${n} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
}

// Rating as a pill: meter plus label. Strong ratings are filled blue, weak ones grey (see .rchip in app.css).
export function ratingChip(rating) {
  if (!rating) return '<span class="rchip r0">Not rated</span>';
  return `<span class="rchip r${RATING_RANK[rating]}">${ratingMeter(rating)}<span>${RATING_LABEL[rating]}</span></span>`;
}

// Horizontal bar: value against its maximum.
export function hbar(value, max, label, shown) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="hbar"><span class="hbar-l">${esc(label)}</span><span class="hbar-t" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="hbar-v">${esc(shown ?? Math.round(value))}<small> /${max}</small></span></div>`;
}

// Driver/prog split of a skills total as one stacked bar.
export function skillsBar(driver, prog) {
  const d = driver || 0, p = prog || 0, tot = d + p;
  if (!tot) return '';
  return `<span class="split" role="img" aria-label="Driver ${d}, programming ${p}"><i class="d" style="flex:${d}"></i><i class="p" style="flex:${p}"></i></span>`;
}

// Tiny line of scores over time. Returns '' with fewer than 2 points.
export function sparkline(values, { w = 160, h = 36, max = 100 } = {}) {
  if (values.length < 2) return '';
  const pad = 3, step = (w - pad * 2) / (values.length - 1);
  const pts = values.map((v, i) => [pad + i * step, h - pad - (Math.min(v, max) / max) * (h - pad * 2)]);
  const last = pts[pts.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Sheet scores over time: ${values.join(', ')}">
    <polyline pathLength="1" points="${pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="currentColor"/></svg>`;
}

// ---- Field map ----
// x = programming skills (points), y = season match average (points per match).
// Each dot is a link to the team page. Labels are placed greedily and skipped on collision.
export function scatter(list, { width = 640, ourAvgMissing = true, animate = false } = {}) {
  const H = Math.round(Math.max(340, Math.min(480, width * 0.8)));
  const m = { l: 46, r: 14, t: 14, b: 44 };
  const pw = width - m.l - m.r, ph = H - m.t - m.b;
  const prog = t => t.skills?.prog ?? 0;
  const pts = list.map(t => ({ t, x: prog(t), y: t.avg, miss: t.avg == null }));
  const maxX = Math.max(20, Math.ceil(Math.max(...pts.map(p => p.x), 0) / 10) * 10 + 10);
  const maxY = Math.max(40, Math.ceil(Math.max(...pts.map(p => p.y || 0), 0) / 20) * 20);
  const X = v => m.l + (v / maxX) * pw, Y = v => m.t + ph - (v / maxY) * ph;

  const xt = [], yt = [];
  const xs = maxX <= 60 ? 10 : 20, ys = 20;
  for (let v = 0; v <= maxX; v += xs) xt.push(v);
  for (let v = 0; v <= maxY; v += ys) yt.push(v);

  // Place labels: important teams first so they win collisions.
  const order = [...pts].sort((a, b) => (b.t.us ? 1 : 0) - (a.t.us ? 1 : 0) || (RATING_RANK[b.t.rating] || 0) - (RATING_RANK[a.t.rating] || 0));
  const boxes = pts.map(p => ({ x: X(p.x) - 6, y: (p.miss ? Y(0) : Y(p.y)) - 6, w: 12, h: 12 }));
  const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const placed = [];
  const labels = new Map();
  for (const p of order) {
    const txt = p.t.number + (p.t.us && p.miss && ourAvgMissing ? ' · avg not set' : '');
    const w = txt.length * 6.6 + 2, h = 13;
    const cx = X(p.x), cy = p.miss ? Y(0) : Y(p.y);
    const cands = [[8, 4, 'start'], [-8 - w + 2, 4, 'start'], [-w / 2, -9, 'start'], [-w / 2, 17, 'start']];
    if (p.t.us) cands.unshift([8, -10, 'start']);
    for (const [dx, dy] of cands) {
      const b = { x: cx + dx, y: cy + dy - 10, w, h };
      const inside = b.x >= 2 && b.x + b.w <= width - 2 && b.y >= m.t - 4 && b.y + b.h <= H - m.b + 16;
      if (!inside) continue;
      if (placed.some(q => hit(b, q)) || boxes.some((q, i) => pts[i] !== p && hit(b, q))) continue;
      placed.push(b); labels.set(p, { x: cx + dx, y: cy + dy, txt }); break;
    }
    if (p.t.us && !labels.has(p)) { const b = { x: Math.min(cx + 8, width - w - 2), y: cy - 20, w, h }; placed.push(b); labels.set(p, { x: b.x, y: cy - 10, txt }); }
  }

  let idx = 0; // position in draw order, drives the staggered scale-in
  const dot = p => {
    const i = idx++;
    const cx = X(p.x), cy = p.miss ? Y(0) : Y(p.y), t = p.t;
    const lab = labels.get(p);
    const title = `${t.number} ${t.name || ''} · ${t.region || ''} · ${RATING_LABEL[t.rating] || 'unrated'} · avg ${p.miss ? 'not set' : p.y} · programming ${p.x}`;
    const stem = t.us && p.miss ? `<line class="stem" x1="${cx}" x2="${cx}" y1="${cy}" y2="${m.t}"/>` : '';
    return `<g class="pt ${t.us ? 'us' : 'r' + (RATING_RANK[t.rating] || 0)}" style="--i:${Math.min(i, 40)}" data-team="${esc(t.number)}">${stem}
      <a href="#/team/${esc(t.number)}" aria-label="${esc(title)}"><circle class="hitarea" cx="${cx}" cy="${cy}" r="14"/><circle class="dot" cx="${cx}" cy="${cy}" r="${t.us ? 6.5 : 5}"/></a>
      ${lab ? `<text class="lab" x="${lab.x.toFixed(1)}" y="${lab.y.toFixed(1)}">${esc(lab.txt)}</text>` : ''}</g>`;
  };

  return `<svg class="scatter${animate ? ' animate' : ''}" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" role="group" aria-label="Field map: programming skills against season match average">
    ${yt.map(v => `<line class="grid" x1="${m.l}" x2="${width - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="tick" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    ${xt.map(v => `<line class="grid v" x1="${X(v)}" x2="${X(v)}" y1="${m.t}" y2="${m.t + ph}"/><text class="tick" x="${X(v)}" y="${m.t + ph + 16}" text-anchor="middle">${v}</text>`).join('')}
    <line class="axis" x1="${m.l}" x2="${width - m.r}" y1="${m.t + ph}" y2="${m.t + ph}"/>
    <text class="axt" x="${m.l + pw / 2}" y="${H - 8}" text-anchor="middle">Programming skills (points)</text>
    <text class="axt" transform="translate(12 ${m.t + ph / 2}) rotate(-90)" text-anchor="middle">Season average (points per match)</text>
    ${pts.filter(p => !p.t.us).map(dot).join('')}${pts.filter(p => p.t.us).map(dot).join('')}
  </svg>`;
}
