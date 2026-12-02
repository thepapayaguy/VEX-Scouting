// #/match - match planner. Pick four teams (by hand or from the VEX Events schedule),
// see the expected scores, and get a short game plan with the reason for each step.
import * as store from '../store.js';
import * as data from '../data.js';
import * as re from '../vexevents.js';
import { strength, allianceExpected, recommend } from '../strategy.js';
import { icon } from '../icons.js';
import { pageHead, skeleton } from '../ui.js';
import { esc, $, $$, num, opr1, normTeam, debounce } from '../util.js';

// Planner state is module-level so it survives a trip to a team page and back.
const m = { match: '', red: ['', ''], blue: ['', ''], elim: false };
const safeKey = s => s.replace(/[\/\\#?\[\]]/g, '-');

const ourNumber = () => store.getSettings().ourTeam || data.ourNumber || '69153C';
const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
// A typed number that is not in the notebook still takes part, with estimates.
const lookup = n => data.getTeam(n) || { number: n, name: '', nationals: true, play: {}, risks: [], flags: [] };

export function render(root) {
  // Coming from a team page ("Plan a match with this team"): us plus that team as partner.
  try {
    const partner = sessionStorage.getItem('match.partner');
    if (partner) { m.red = [ourNumber(), partner]; m.blue = ['', '']; m.match = ''; sessionStorage.removeItem('match.partner'); }
  } catch (e) { /* ignore */ }
  // Coming from the Home dashboard ("Open plan"): fill in the next scheduled match.
  try {
    const pre = JSON.parse(sessionStorage.getItem('match.prefill') || 'null');
    if (pre) { m.match = pre.name || ''; m.elim = !!pre.elim; m.red = [pre.red?.[0] || '', pre.red?.[1] || '']; m.blue = [pre.blue?.[0] || '', pre.blue?.[1] || '']; sessionStorage.removeItem('match.prefill'); }
  } catch (e) { /* ignore */ }

  root.innerHTML = `
  <div class="page">
    ${pageHead('Strategy', 'Match planner', 'Pick four teams and get expected scores and a short game plan.')}
    <div class="m-layout">
    <section class="blk" id="schedule"></section>

    <section class="blk" id="planner">
      <h2>Teams in the match</h2>
      <div class="m-top">
        <label class="f">Match name<input type="text" id="mname" placeholder="Q12, SF1-2" value="${esc(m.match)}" autocomplete="off"></label>
        <label class="check inline"><input type="checkbox" id="elim" ${m.elim ? 'checked' : ''}><span>Elimination match</span></label>
      </div>
      <div class="m-teams">
        <div class="alliance red"><span class="al-h">Red</span>
          <label class="f">Red 1<input type="text" data-slot="red0" list="mTeams" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(m.red[0])}"><span class="f-note"></span></label>
          <label class="f">Red 2<input type="text" data-slot="red1" list="mTeams" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(m.red[1])}"><span class="f-note"></span></label></div>
        <button class="btn icon-btn" id="swap" type="button" aria-label="Swap red and blue">${icon('swap')}</button>
        <div class="alliance blue"><span class="al-h">Blue</span>
          <label class="f">Blue 1<input type="text" data-slot="blue0" list="mTeams" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(m.blue[0])}"><span class="f-note"></span></label>
          <label class="f">Blue 2<input type="text" data-slot="blue1" list="mTeams" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(m.blue[1])}"><span class="f-note"></span></label></div>
      </div>
    </section>

    <div id="out"></div>
    <section class="blk" id="saved"></section>
    </div>
    <datalist id="mTeams">${data.teams.map(t => `<option value="${esc(t.number)}" label="${esc(t.name)}"></option>`).join('')}</datalist>
  </div>`;

  const out = $('#out', root);

  // ---------- VEX Events schedule ----------
  async function drawSchedule() {
    const box = $('#schedule', root), s = store.getSettings();
    if (!s.reKey || !s.reEventId || !(s.reDivisions || []).length) {
      box.innerHTML = `<h2>Our matches</h2><p class="muted">Add a VEX Events key and event on the <a href="#/more">More page</a> to list our schedule here. You can always enter a match by hand below.</p>`;
      return;
    }
    box.innerHTML = `<h2>Our matches <small>${esc(s.reEventName || s.reSku)}</small></h2><div role="status" aria-label="Loading schedule">${skeleton(3)}</div>`;
    try {
      const teamId = await re.ourTeamId(ourNumber());
      const r = await re.ourMatchesAll(s.reEventId, s.reDivisions, teamId);
      if (!root.isConnected) return;
      const when = iso => iso ? new Date(iso).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'time not set';
      box.innerHTML = `<h2>Our matches <small>${esc(s.reEventName || s.reSku)}</small></h2>
        ${r.cached ? `<p class="note">Showing the last saved schedule${r.at ? ' from ' + new Date(r.at).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}. ${esc(r.error || '')}</p>` : ''}
        ${r.list.length ? `<ul class="mlist">${r.list.map((x, i) => `<li><button type="button" class="mrow" data-i="${i}">
          <span class="mn mono">${esc(x.name)}</span><span class="mt">${esc(when(x.scheduled))}</span>
          <span class="mal"><span class="al red">${x.red.map(esc).join(' ')}</span> <span class="faint">v</span> <span class="al blue">${x.blue.map(esc).join(' ')}</span></span>
          ${x.redScore != null && x.blueScore != null && (x.redScore || x.blueScore) ? `<span class="msc mono small muted">${x.redScore}–${x.blueScore}</span>` : ''}</button></li>`).join('')}</ul>` : '<p class="muted">No matches listed for our team yet. The schedule is usually posted before the event starts.</p>'}`;
      $$('.mrow', box).forEach(b => b.addEventListener('click', () => {
        const x = r.list[Number(b.dataset.i)];
        m.match = x.name; m.elim = x.elim; m.red = [x.red[0] || '', x.red[1] || '']; m.blue = [x.blue[0] || '', x.blue[1] || ''];
        fillInputs(); update(); $('#planner', root).scrollIntoView({ behavior: 'smooth', block: 'start' });
      }));
    } catch (err) {
      box.innerHTML = `<h2>Our matches</h2><p class="note" role="alert">${esc(err.message)}</p>`;
    }
  }

  function fillInputs() {
    $('#mname', root).value = m.match; $('#elim', root).checked = m.elim;
    $$('[data-slot]', root).forEach(i => { const [c, k] = [i.dataset.slot.slice(0, -1), Number(i.dataset.slot.slice(-1))]; i.value = m[c][k]; });
  }

  // ---------- the plan ----------
  const sheetsFor = n => store.entriesFor(n);

  // The "For us" note for a team, by the side it is on relative to us:
// 'partner' -> forUsPartner, 'opp' -> forUsOpponent, 'neutral' (we are not in the match) -> both.
// An empty note falls back to the original notebook note, labelled as a general note.
// Notes still marked as drafts (and not edited in the app) get a small Draft chip.
function forUsHTML(t, rel) {
  if (t.us || rel === 'us') return '';
  const draft = path => t.forUsDraft === true && !data.editedPaths(t.number)[path] ? ' <span class="tag draft">Draft</span>' : '';
  const one = (path, lead) => {
    if (t[path]) return `<p class="small foru-n"><b>${lead}</b> ${esc(t[path])}${draft(path)}</p>`;
    return '';
  };
  const general = lead => t.forUs ? `<p class="small foru-n"><b>${lead}</b> ${esc(t.forUs)} <span class="muted">(general note)</span></p>` : '';
  if (rel === 'partner') return one('forUsPartner', 'For us:') || general('For us:');
  if (rel === 'opp') return one('forUsOpponent', 'For us:') || general('For us:');
  const a = one('forUsPartner', 'As our partner:'), b = one('forUsOpponent', 'Against us:');
  return (a || b) ? a + b : general('For us:');
}

function teamCard(n, color, rel) {
    const t = lookup(n), S = strength(t, sheetsFor(n), data.fieldMedianOpr()), play = t.play || {};
    const chips = [];
    const STACK = ['Does not stack', 'Short stacks', 'Solid stacker', 'Elite stacker'], TOG = ['Ignores toggles', 'Flips sometimes', 'Holds a toggle', 'Takes side toggles'];
    chips.push(`${STACK[S.stack]}${play.stack == null ? ' (est.)' : ''}`);
    if (S.toggle != null) chips.push(TOG[S.toggle]);
    if (play.park) chips.push('Parks');
    if (play.defence) chips.push(play.defence === 2 ? 'Strong defence' : 'Some defence');
    const warn = [...(t.risks || []).map(r => data.RISK_LABEL[r] || r), ...(t.flags || []).map(f => data.FLAG_LABEL[f] || f)];
    return `<article class="tcard ${color}"><header><span class="al ${color}">${color}</span><a class="mono" href="#/team/${esc(n)}">${esc(n)}</a><span class="nm">${esc(t.name || (data.getTeam(n) ? '' : 'Not in the notebook'))}</span>${t.us ? ' <span class="tag">us</span>' : ''}</header>
      <dl class="tstats"><div><dt>Rating</dt><dd>${data.RATING_LABEL[t.rating] || '–'}</dd></div><div><dt>OPR</dt><dd class="mono">${t.opr != null ? esc(opr1(t.opr)) : 'est. ' + esc(opr1(S.expected))}</dd></div><div><dt>Avg</dt><dd class="mono">${t.avg != null ? num(t.avg) : '–'}</dd></div><div><dt>Skills</dt><dd class="mono">${t.skills?.total != null ? num(t.skills.total) : '–'}</dd></div></dl>
      <ul class="chips">${chips.map(c => `<li class="chip">${esc(c)}</li>`).join('')}${warn.map(c => `<li class="chip warn">${esc(c)}</li>`).join('')}</ul>
      ${forUsHTML(t, rel)}</article>`;
  }

  let current = null; // last plan, for Save
  function update() {
    const filled = [...m.red, ...m.blue].map(normTeam);
    // team name under each input
    $$('[data-slot]', root).forEach(i => { const t = data.getTeam(i.value); i.nextElementSibling.textContent = t ? t.name || '' : (i.value ? 'Not in the notebook' : ''); });
    const median = data.fieldMedianOpr();
    const side = (arr, c) => arr.map(normTeam).filter(Boolean).map(n => ({ n, c }));
    const red = side(m.red, 'red'), blue = side(m.blue, 'blue');
    if (!red.length || !blue.length) { out.innerHTML = '<p class="empty">Enter at least one team on each alliance to compare them.</p>'; current = null; renderSaved(); return; }

    const S = n => strength(lookup(n), sheetsFor(n), median);
    const R = allianceExpected(red.map(x => S(x.n))), B = allianceExpected(blue.map(x => S(x.n)));
    const est = R.estimated + B.estimated, cnt = R.count + B.count;
    const conf = est === 0 ? 'OPR is known for all teams listed.' : `${est} of ${cnt} teams have no OPR, so half their season average or the field median OPR (${opr1(median)}) stands in. Treat the numbers as rough.`;
    const sumLine = (list, c) => `${c === 'red' ? 'Red' : 'Blue'} ${num(c === 'red' ? R.value : B.value)} = ${list.map(x => { const s = S(x.n); return (s.estimated ? '~' : '') + opr1(s.expected); }).join(' + ')}`;
    const total = R.value + B.value, rp = total ? (R.value / total) * 100 : 50;

    // Which alliance are we on?
    const me = normTeam(ourNumber());
    const meSide = filled.slice(0, 2).includes(me) ? 'red' : filled.slice(2).includes(me) ? 'blue' : null;

    const relOf = c => !meSide ? 'neutral' : normTeam(c.n) === me ? 'us' : c.c === meSide ? 'partner' : 'opp';
    let planHTML = '';
    current = null;
    if (meSide) {
      const mine = (meSide === 'red' ? red : blue).map(x => x.n), theirs = (meSide === 'red' ? blue : red).map(x => x.n);
      const partnerN = mine.find(n => n !== me);
      if (partnerN && theirs.length === 2) {
        const r = recommend({ us: lookup(me), partner: lookup(partnerN), opps: theirs.map(lookup), elim: m.elim, sheetsFor, median });
        current = { r, meSide, me, partnerN, theirs };
        const row = (label, it) => `<li><h3>${label}</h3><p>${esc(it.text)}</p><p class="why">${esc(it.why)}</p></li>`;
        const switchRow = sw => sw ? `<li class="swif"><h3>Switch if</h3><div class="swif-box"><p><b>Watch for:</b> ${esc(sw.when)}.</p><p><b>Then:</b> ${esc(cap(sw.then))}.</p></div><p class="why">${esc(sw.why)}</p></li>` : '';
        planHTML = `<section class="blk plan"><h2>Plan for ${esc(me)} <small>${meSide === 'red' ? 'Red' : 'Blue'} alliance${m.elim ? ' · elimination' : ''}</small></h2>
          <p class="headline">${esc(r.headline.text)}</p><p class="why">${esc(r.headline.why)}</p>
          <ol class="steps">${row('Auton', r.auton)}${row('Start (0:15)', r.start)}${switchRow(r.switch)}${row('Late match', r.late)}${row('Endgame', r.endgame)}${row(`Partner's job <span class="mono">${esc(partnerN)}</span>`, r.partnerJob)}</ol>
          ${r.watch.length ? `<h3 class="wh">Watch out for</h3><ul class="watch">${r.watch.map(w => `<li><span>${esc(w.text)}</span> <span class="why">${esc(w.why)}</span></li>`).join('')}</ul>` : ''}
          <div class="row-btns"><button class="btn primary" id="savePlan" type="button">Save plan</button><span class="muted small" id="planMsg" role="status" aria-live="polite"></span></div></section>`;
      } else planHTML = `<p class="note">Fill in both opponents and our partner to get a plan.</p>`;
    } else planHTML = `<p class="note">${esc(me)} is not in this match, so this is a neutral comparison with no plan.</p>`;

    out.innerHTML = `
      <section class="blk"><h2>Expected scores</h2>
        <div class="exp"><div class="exp-n red"><span>Red</span><b class="mono">${num(R.value)}</b></div><div class="exp-n blue"><span>Blue</span><b class="mono">${num(B.value)}</b></div></div>
        <div class="exp-sum mono small"><span class="red">${esc(sumLine(red, 'red'))}</span><span class="blue">${esc(sumLine(blue, 'blue'))}</span></div>
        <div class="exp-bar" role="img" aria-label="Red ${num(R.value)}, blue ${num(B.value)}"><i class="red" style="width:${rp}%"></i><i class="blue" style="width:${100 - rp}%"></i></div>
        <p class="muted small">${est ? '<b>Estimate.</b> ' : ''}${esc(conf)} Each alliance's expected score is the sum of the two teams' OPR from this season's results, and OPR is the points a team adds to its alliance per match.</p>
      </section>
      ${planHTML}
      <section class="blk"><h2>The teams</h2><div class="tgrid">${red.map(x => teamCard(x.n, 'red', relOf({ n: x.n, c: 'red' }))).join('')}${blue.map(x => teamCard(x.n, 'blue', relOf({ n: x.n, c: 'blue' }))).join('')}</div></section>`;
    renderSaved();
  }

  // ---------- saved plans ----------
  let confirmKey = null;
  function renderSaved() {
    const list = Object.values(store.getPlans()).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    $('#saved', root).innerHTML = `<h2>Saved plans</h2>${list.length ? `<ul class="plist">${list.map(p => `<li><div><strong>${esc(p.match)}</strong> <span class="muted small">${esc(p.event)}</span><br>
      <span class="small"><span class="al red">${p.red.map(esc).join(' ')}</span> <span class="faint">v</span> <span class="al blue">${p.blue.map(esc).join(' ')}</span> ${p.elim ? '<span class="tag mute">elim</span>' : ''}</span>
      <br><span class="muted small">${esc(p.plan?.headline?.text || '')}</span></div>
      <div class="p-act"><button class="btn sm" data-open="${esc(p.key)}">Open</button>${confirmKey === p.key ? `<button class="btn sm danger" data-rm="${esc(p.key)}">Delete plan</button><button class="btn sm" data-no>Keep</button>` : `<button class="btn sm ghost" data-ask="${esc(p.key)}" aria-label="Delete plan ${esc(p.match)}">${icon('trash', 16)}</button>`}</div></li>`).join('')}</ul>` : '<p class="muted">Plans you save show up here and sync to the team.</p>'}`;
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'swap') { [m.red, m.blue] = [m.blue, m.red]; fillInputs(); update(); return; }
    if (b.id === 'savePlan' && current) {
      const name = m.match.trim(), event = store.getSettings().event || 'Nationals 2026';
      const msg = $('#planMsg', root);
      if (!name) { msg.textContent = 'Give the match a name first, like Q12.'; $('#mname', root).focus(); return; }
      store.savePlan({ key: safeKey(`${event}__${name}`), event, match: name, red: m.red.map(normTeam).filter(Boolean), blue: m.blue.map(normTeam).filter(Boolean), elim: m.elim, plan: current.r, savedAt: Date.now() });
      msg.textContent = `Saved ${name}.`;
      return;
    }
    if (b.dataset.open) {
      const p = store.getPlans()[b.dataset.open];
      if (p) { m.match = p.match; m.elim = !!p.elim; m.red = [p.red[0] || '', p.red[1] || '']; m.blue = [p.blue[0] || '', p.blue[1] || '']; fillInputs(); update(); window.scrollTo({ top: 0 }); }
    }
    if (b.dataset.ask) { confirmKey = b.dataset.ask; renderSaved(); }
    if (b.dataset.no !== undefined) { confirmKey = null; renderSaved(); }
    if (b.dataset.rm) { store.deletePlan(b.dataset.rm); confirmKey = null; }
  });
  const input = debounce(() => update(), 80);
  root.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'mname') { m.match = t.value; return; }
    if (t.dataset.slot) { m[t.dataset.slot.slice(0, -1)][Number(t.dataset.slot.slice(-1))] = t.value; input(); }
  });
  root.addEventListener('change', e => { if (e.target.id === 'elim') { m.elim = e.target.checked; update(); } });

  update();
  drawSchedule();
  const off = [store.on('plans', renderSaved), store.on('entries', () => { if (document.activeElement?.tagName !== 'INPUT') update(); })];
  return () => off.forEach(f => f());
}
