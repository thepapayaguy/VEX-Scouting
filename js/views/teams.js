// #/teams - the Nationals field as a dense list or a scatter plot (field map).
import * as store from '../store.js';
import * as data from '../data.js';
import { ratingMeter, scatter } from '../charts.js';
import { esc, $, $$, mean, num, debounce } from '../util.js';
import { tierOf } from '../rubric.js';

// Filter and sort choices live at module level so they survive a trip to a team page and back.
const ui = { mode: 'list', region: 'All', rating: 'All', nationals: true, q: '', sort: 'rating', dir: -1 };

export function render(root) {
  root.innerHTML = `
  <div class="page">
    <div class="page-head">
      <h1>Teams</h1>
      <div class="seg-tight" role="group" aria-label="View">
        <button type="button" data-mode="list" aria-pressed="false">List</button>
        <button type="button" data-mode="map" aria-pressed="false">Field map</button>
      </div>
    </div>
    <div class="filters">
      <label class="f search"><span class="sr">Search teams</span><input type="search" id="q" placeholder="Search number or name" autocomplete="off" value="${esc(ui.q)}"></label>
      <label class="f"><span class="sr">Region</span><select id="region">${['All', ...data.REGIONS].map(r => `<option ${r === ui.region ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
      <label class="f"><span class="sr">Rating</span><select id="rating"><option value="All">All ratings</option>${Object.entries(data.RATING_LABEL).map(([k, l]) => `<option value="${k}" ${k === ui.rating ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="check inline"><input type="checkbox" id="nat" ${ui.nationals ? 'checked' : ''}><span>At Nationals only</span></label>
    </div>
    <p class="muted small" id="count" role="status" aria-live="polite"></p>
    <div id="body"></div>
    <p class="muted small foot">Data from engineering notebook, updated ${esc(data.modified || 'date unknown')}. Skills are driver / programming. Season average is the alliance score per match.</p>
  </div>`;

  const body = $('#body', root);
  let ro = null;

  // Teams passing the current filters.
  function filtered() {
    const q = ui.q.trim().toLowerCase();
    return data.teams.filter(t =>
      (!ui.nationals || t.nationals !== false) &&
      (ui.region === 'All' || t.region === ui.region) &&
      (ui.rating === 'All' || t.rating === ui.rating) &&
      (!q || t.number.toLowerCase().includes(q) || (t.name || '').toLowerCase().includes(q) || (t.school || '').toLowerCase().includes(q)));
  }

  // Our scouting sheets for a team: count and average sheet score.
  const sheetStats = team => { const es = store.entriesFor(team); return { n: es.length, avg: es.length ? mean(es.map(e => e.score)) : null }; };

  const sorters = {
    rating: t => (data.RATING_RANK[t.rating] || 0) * 1000 + (t.avg || 0),
    avg: t => t.avg ?? -1,
    skills: t => t.skills?.total ?? -1,
    number: t => t.number,
  };

  function listHTML(list) {
    const key = sorters[ui.sort], dir = ui.dir;
    const rows = [...list].sort((a, b) => (b.us ? 1 : 0) - (a.us ? 1 : 0) || (key(a) > key(b) ? dir : key(a) < key(b) ? -dir : 0) || (b.avg || 0) - (a.avg || 0));
    const th = (k, label, cls = '') => `<th class="${cls}" aria-sort="${ui.sort === k ? (ui.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="thbtn" data-sort="${k}">${label}${ui.sort === k ? `<span aria-hidden="true">${ui.dir > 0 ? ' ↑' : ' ↓'}</span>` : ''}</button></th>`;
    return `<div class="tablewrap"><table class="grid-table">
      <thead><tr>${th('number', 'Team')}<th>Name</th><th>Region</th>${th('rating', 'Rating')}${th('avg', 'Avg', 'r')}${th('skills', 'Skills', 'r')}<th class="r">Our sheets</th></tr></thead>
      <tbody>${rows.map(t => {
        const st = sheetStats(t.number), sk = t.skills;
        return `<tr class="${t.us ? 'us' : ''}" data-team="${esc(t.number)}">
          <td class="num"><a href="#/team/${esc(t.number)}">${esc(t.number)}</a></td>
          <td class="nm">${esc(t.name || '–')}${t.us ? ' <span class="tag">us</span>' : ''}${t.nationals === false ? ' <span class="tag mute">not at Nationals</span>' : ''}</td>
          <td class="muted">${esc(t.region || '')}</td>
          <td>${t.rating ? `<span class="rt">${ratingMeter(t.rating)}<span>${data.RATING_LABEL[t.rating]}</span></span>${t.ratingNote ? `<span class="faint"> ${esc(t.ratingNote)}</span>` : ''}` : '<span class="faint">–</span>'}</td>
          <td class="r mono">${t.avg != null ? num(t.avg) : '<span class="faint">–</span>'}</td>
          <td class="r mono">${sk?.total != null ? num(sk.total) : '<span class="faint">–</span>'}${sk && (sk.driver != null || sk.prog != null) ? `<span class="faint dp"> ${num(sk.driver ?? 0)}/${num(sk.prog ?? 0)}</span>` : ''}</td>
          <td class="r mono">${st.n ? `${st.n}<span class="faint dp"> · ${num(st.avg)} ${esc(tierOf(st.avg))}</span>` : '<span class="faint">–</span>'}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function mapHTML() {
    return `<div class="mapwrap"><div class="maptip" id="tip" hidden></div><div id="chart"></div></div>
      <div class="legend" aria-label="Dot shade shows rating">${['competitor', 'good', 'mid', 'bad', 'poor'].map(r => `<span><i class="sw r${data.RATING_RANK[r]}"></i>${data.RATING_LABEL[r]}</span>`).join('')}<span><i class="sw us"></i>Us</span></div>
      <p class="caption">Up and right is better: higher season average and higher programming skill. Teams near the top left score well in matches but have a weak auton. Tap a dot for the team page.</p>
      <details class="field-read"><summary>Read of the field from the notebook</summary>
        ${['SA', 'AUS'].map(k => (data.sections[k]?.field || []).length ? `<h3>${k === 'SA' ? 'South Australia' : 'Interstate'}</h3>${data.sections[k].field.map(p => `<p>${esc(p)}</p>`).join('')}` : '').join('')}
      </details>`;
  }

  function drawChart(list) {
    const el = $('#chart', root); if (!el) return;
    const w = Math.max(300, Math.floor(el.clientWidth || 600));
    el.innerHTML = scatter(list, { width: w });
    const tip = $('#tip', root);
    $$('.pt', el).forEach(g => {
      g.addEventListener('pointerenter', e => {
        if (e.pointerType !== 'mouse') return;
        const t = data.getTeam(g.dataset.team);
        tip.hidden = false;
        tip.innerHTML = `<b class="mono">${esc(t.number)}</b> ${esc(t.name || '')}<br><span class="muted">${esc(t.region || '')} · ${data.RATING_LABEL[t.rating] || 'unrated'} · avg ${t.avg ?? 'not set'} · prog ${t.skills?.prog ?? 0}</span>`;
        const b = g.querySelector('.dot').getBoundingClientRect(), p = tip.parentElement.getBoundingClientRect();
        tip.style.left = Math.min(Math.max(8, b.left - p.left + 12), p.width - 220) + 'px';
        tip.style.top = Math.max(0, b.top - p.top - 48) + 'px';
      });
      g.addEventListener('pointerleave', () => { tip.hidden = true; });
    });
  }

  function draw() {
    $$('[data-mode]', root).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === ui.mode)));
    const list = filtered();
    $('#count', root).textContent = `${list.length} of ${data.teams.length} teams`;
    ro?.disconnect(); ro = null;
    if (!list.length) { body.innerHTML = '<p class="empty">No teams match these filters. Clear the search or untick At Nationals only.</p>'; return; }
    if (ui.mode === 'list') { body.innerHTML = listHTML(list); return; }
    body.innerHTML = mapHTML();
    drawChart(list);
    let last = $('#chart', root).clientWidth;
    ro = new ResizeObserver(() => { const w = $('#chart', root)?.clientWidth; if (w && Math.abs(w - last) > 4) { last = w; drawChart(filtered()); } });
    ro.observe($('#chart', root));
  }

  root.addEventListener('click', e => {
    const m = e.target.closest('[data-mode]');
    if (m) { ui.mode = m.dataset.mode; draw(); return; }
    const s = e.target.closest('[data-sort]');
    if (s) { const k = s.dataset.sort; ui.dir = ui.sort === k ? -ui.dir : (k === 'number' ? 1 : -1); ui.sort = k; draw(); return; }
    const tr = e.target.closest('tr[data-team]');
    if (tr && !e.target.closest('a')) location.hash = '#/team/' + encodeURIComponent(tr.dataset.team);
  });
  $('#q', root).addEventListener('input', debounce(e => { ui.q = e.target.value; draw(); }, 120));
  $('#region', root).addEventListener('change', e => { ui.region = e.target.value; draw(); });
  $('#rating', root).addEventListener('change', e => { ui.rating = e.target.value; draw(); });
  $('#nat', root).addEventListener('change', e => { ui.nationals = e.target.checked; draw(); });

  draw();
  const off = [store.on('entries', () => { if (ui.mode === 'list') draw(); })];
  return () => { ro?.disconnect(); off.forEach(f => f()); };
}
