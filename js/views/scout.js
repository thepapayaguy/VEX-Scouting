// #/scout - the scouting sheet. Same fields and scoring as the first version of the app.
import * as store from '../store.js';
import * as data from '../data.js';
import { compute, CHECKS } from '../rubric.js';
import { esc, $, $$, uid, normTeam } from '../util.js';
import { pageHead } from '../ui.js';

const blank = () => ({ alliance: null, autoPins: 0, autoResult: null, drivePins: 0, speed: null, reach: null, intake: null, toggle: null, defence: null, park: null, push: null, driver: null, pick: null });

// Markup helpers: a group of choice buttons, a +/- counter, a yes/no row.
const seg = (key, opts, cls = '') => `<div class="seg ${cls}" data-key="${key}" role="group">${opts.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</div>`;
const step = key => `<div class="step" data-key="${key}"><button type="button" data-d="-1" aria-label="One fewer">−</button><output aria-live="polite">0</output><button type="button" data-d="1" aria-label="One more">+</button></div>`;
const check = (id, label) => `<label class="check"><input type="checkbox" id="${id}"><span>${label}</span></label>`;
const q = (label, body, hint = '') => `<div class="q"><div class="q-l">${label}${hint ? ` <span class="hint">${hint}</span>` : ''}</div>${body}</div>`;
const rate5 = [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']];

export function render(root) {
  const state = blank();
  const s = store.getSettings();
  const events = [...new Set(['Nationals 2026', 'SA States MS 16 Nov', "St John's 21 Oct", ...store.getEntries().map(e => e.event).filter(Boolean)])];
  let lastScout = s.scout; try { lastScout = lastScout || localStorage.getItem('scoutName') || ''; } catch (e) { /* ignore */ }

  root.innerHTML = `
  <div class="page">
    ${pageHead('Scouting', 'Scout a match', 'One sheet per team per match, scored out of 100.', '<a class="btn sm" href="#/guide">Rubric guide</a>')}
    <div class="scout-grid">

    <section class="card form-sec">
      <h2>Match</h2>
      <div class="grid2">
        <label class="f">Event<input type="text" id="event" list="eventList" value="${esc(s.event)}" autocomplete="off"></label>
        <label class="f">Match<input type="text" id="match" placeholder="Q4, SF1, Pit" autocomplete="off"></label>
        <label class="f">Team number<input type="text" id="team" list="teamList" placeholder="e.g. 93601Z" autocapitalize="characters" autocomplete="off" spellcheck="false"><span class="f-note team-note" id="teamName" aria-live="polite"></span></label>
        <label class="f">Scout<input type="text" id="scout" placeholder="Your name" value="${esc(lastScout)}"></label>
      </div>
      ${q('Alliance', seg('alliance', [['red', 'Red'], ['blue', 'Blue']], 'seg-al'))}
    </section>

    <section class="card form-sec">
      <h2>Autonomous <small>max 20</small></h2>
      ${q('Pins this team scored in auton', step('autoPins'), 'count their pins, not their partner\'s')}
      ${q('How did the routine go?', seg('autoResult', [['none', 'No auton'], ['failed', 'Failed'], ['partial', 'Partly worked'], ['clean', 'Clean']]))}
      <div class="checks">${check('autoTwoGoals', 'Used 2+ goals')}${check('autoToggle', 'Flipped a toggle')}${check('autoWall', 'Touched the perimeter at the end')}</div>
    </section>

    <section class="card form-sec">
      <h2>Driver scoring <small>max 40</small></h2>
      ${q('Pins scored in driver control', step('drivePins'), 'best estimate')}
      ${q('Cycle speed', seg('speed', rate5), '1 slow, 5 very fast')}
      ${q('Highest place they can score', seg('reach', [['alliance', 'Alliance goal'], ['short', 'Short goal'], ['tall', 'Tall goal'], ['top', 'Top of a tall stack']]))}
      ${q('Intake type', seg('intake', [['claw', 'Claw'], ['roller', 'Roller intake'], ['other', 'Other']]))}
      <div class="checks">${check('yellows', 'Scored yellows with toggle control')}${check('capping', 'Capped stacks with opaque cups')}${check('loaders', 'Used match loads well')}</div>
    </section>

    <section class="card form-sec">
      <h2>Toggles and defence <small>max 15</small></h2>
      ${q('Toggle play', seg('toggle', [[0, 'Ignores toggles'], [1, 'Flips sometimes'], [2, 'Holds a toggle'], [3, 'Takes side toggles']]))}
      ${q('Defence', seg('defence', [[0, 'None'], [1, 'Some'], [2, 'Effective']]))}
    </section>

    <section class="card form-sec">
      <h2>Endgame and driving <small>max 15</small></h2>
      ${q('Midfield at the end', seg('park', [['no', 'Not in'], ['pushed', 'Got pushed out'], ['yes', 'In the Midfield']]))}
      ${q('Pushing strength', seg('push', [[1, 'Weak'], [2, 'Even'], [3, 'Strong']]))}
      ${q('Driver skill', seg('driver', rate5), '1 struggles, 5 smooth and fast')}
    </section>

    <section class="card form-sec">
      <h2>Reliability <small>penalties</small></h2>
      <div class="checks">${check('died', 'Died or disconnected')}${check('tipped', 'Tipped over')}${check('broke', 'Mechanism broke')}${check('fouls', 'Fouls or DQ risk')}</div>
    </section>

    <section class="card form-sec span2">
      <h2>Verdict</h2>
      ${q('Would we pick them?', seg('pick', [['first', 'First pick'], ['maybe', 'Maybe'], ['avoid', 'Avoid']]))}
      <label class="f">Notes<textarea id="notes" placeholder="Robot design, auton route, weaknesses, who drives"></textarea></label>
    </section>
    </div>

    <div class="scorebar" role="region" aria-label="Score">
      <div class="sb-score">
        <div class="sb-total"><span id="total">0</span><small> / 100</small></div>
        <div class="sb-parts" id="parts"></div>
      </div>
      <div class="sb-act"><button class="btn primary" id="save" type="button">Save sheet</button></div>
      <div class="sb-msg" id="saveMsg" role="status" aria-live="polite"></div>
    </div>
  </div>
  <datalist id="teamList">${data.teams.filter(t => !t.us).map(t => `<option value="${esc(t.number)}" label="${esc(t.name)}"></option>`).join('')}</datalist>
  <datalist id="eventList">${events.map(e => `<option value="${esc(e)}"></option>`).join('')}</datalist>`;

  const checks = () => Object.fromEntries(CHECKS.map(id => [id, $('#' + id, root).checked]));

  // Redraw pressed states and counters from `state`.
  function paint() {
    $$('.seg', root).forEach(g => $$('button', g).forEach(b => b.setAttribute('aria-pressed', String(state[g.dataset.key] === b.dataset.v))));
    $$('.step', root).forEach(st => { $('output', st).textContent = state[st.dataset.key]; });
  }
  // Recompute and show the running score.
  function score() {
    const r = compute(state, checks());
    $('#total', root).textContent = r.total;
    $('#parts', root).innerHTML = `<span>Auto <b>${r.auto}</b></span><span>Score <b>${r.sc}</b></span><span>Toggle <b>${r.tog}</b></span><span>End <b>${r.end}</b></span><span>Penalty <b>${r.pen ? '−' + r.pen : 0}</b></span>`;
    return r;
  }
  const say = (t, cls = '') => { const m = $('#saveMsg', root); m.textContent = t; m.className = 'sb-msg ' + cls; };

  // Show the team name next to the number when it matches the notebook.
  function showName() {
    const t = data.getTeam($('#team', root).value);
    $('#teamName', root).textContent = t ? `${t.name || 'Unnamed'}${t.region ? ' · ' + t.region : ''}` : '';
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const g = b.closest('.seg');
    if (g) { const k = g.dataset.key; const v = b.dataset.v; state[k] = state[k] === v ? null : v; paint(); score(); say(''); return; }
    const st = b.closest('.step');
    if (st) { const k = st.dataset.key; state[k] = Math.max(0, Math.min(30, state[k] + Number(b.dataset.d))); paint(); score(); }
  });
  root.addEventListener('change', e => { if (e.target.type === 'checkbox') score(); });
  $('#team', root).addEventListener('input', showName);

  $('#save', root).addEventListener('click', () => {
    const team = normTeam($('#team', root).value), event = $('#event', root).value.trim(), scout = $('#scout', root).value.trim();
    if (!team) { say('Add a team number first.', 'err'); $('#team', root).focus(); return; }
    if (!event) { say('Add the event name first.', 'err'); $('#event', root).focus(); return; }
    const c = checks(), r = compute(state, c);
    const doc = { id: uid(), team, event, match: $('#match', root).value.trim(), scout, notes: $('#notes', root).value.trim(), ...state, ...c, score: r.total, parts: { auto: r.auto, sc: r.sc, tog: r.tog, end: r.end, pen: r.pen }, at: new Date().toISOString(), mine: true };
    store.setSettings({ event, scout }); // remember for the next sheet
    const ok = store.addEntry(doc);
    // Reset the form but keep event and scout so the next sheet is quicker.
    Object.assign(state, blank());
    CHECKS.forEach(id => { $('#' + id, root).checked = false; });
    $('#team', root).value = ''; $('#match', root).value = ''; $('#notes', root).value = '';
    showName(); paint(); score();
    window.scrollTo({ top: 0 });
    say(ok ? `Saved ${team}${doc.match ? ' · ' + doc.match : ''} (${r.total}/100).` : 'Saved for now, but this browser is blocking storage, so it will be lost when you close the page. Copy your sheets from the More page before closing.', ok ? 'ok' : 'err');
  });

  // Arriving from a team page ("Scout this team") pre-fills the team number.
  try { const pre = sessionStorage.getItem('scout.team'); if (pre) { $('#team', root).value = pre; sessionStorage.removeItem('scout.team'); showName(); } } catch (e) { /* ignore */ }

  paint(); score();
}
