// #/home - the dashboard. One screen that answers: how long until Nationals, what is our next
// match, how is our robot doing, how much of the field have we scouted, and who should we watch.
import * as store from '../store.js';
import * as data from '../data.js';
import * as re from '../vexevents.js';
import { icon } from '../icons.js';
import { ratingChip, skillsBar } from '../charts.js';
import { pageHead, watermarkSVG, skeleton, countUp } from '../ui.js';
import { esc, $, num, normTeam } from '../util.js';

// Nationals 2026, Adelaide. Month is 0-based in JavaScript dates, so 11 = December.
const START = new Date(2026, 11, 5);
const DAYS = 3;

// Where are we relative to the event? Uses the phone's local date, so "today" is today for the student holding it.
export function eventStatus(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((START - today) / 86400000); // whole days until day one
  if (diff > 0) return `<b data-count="${diff}" data-key="days">${diff}</b><span>${diff === 1 ? 'day' : 'days'} to go</span>`;
  if (diff > -DAYS) return `<span>Day</span><b>${1 - diff}</b><span>of ${DAYS}</span>`;
  return '<span>Season complete</span>';
}

const ourNumber = () => store.getSettings().ourTeam || data.ourNumber || '69153C';

export function render(root) {
  const s = store.getSettings();
  const hello = (s.scout || '').trim();
  root.innerHTML = `<div class="page">
    ${pageHead('Braced scouting', hello ? `Hello, ${hello}` : 'Home', 'Our robot, the field and the next match in one place.')}
    <div class="home-grid">
      <section class="hero g-hero" aria-label="Event">
        ${watermarkSVG('wm')}
        <div>
          <p class="eyebrow">Nationals 2026</p>
          <h2>Australian National Championships</h2>
          <p class="hero-where">Adelaide · 5–7 Dec</p>
          ${s.reEventName ? `<p class="hero-ev">${esc(s.reEventName)}</p>` : ''}
        </div>
        <div class="hero-status" role="status">${eventStatus()}</div>
      </section>
      <section class="card g-next" id="next" aria-label="Next match"></section>
      <section class="card g-robot" id="robot" aria-label="Our robot"></section>
      <section class="card g-prog" id="prog" aria-label="Scouting progress"></section>
      <section class="card g-watch" id="watch" aria-label="Teams to watch"></section>
      <section class="card g-recent" id="recent" aria-label="Recent sheets"></section>
      <section class="card g-quick" id="quick" aria-label="Quick actions"></section>
    </div>
  </div>`;

  // ---- our robot ----
  function drawRobot() {
    const u = data.us();
    const sk = u?.skills;
    const tile = (label, value, sub, key) => `<div class="tile"><div class="l">${label}</div><div class="v">${value != null ? `<span data-count="${value}" data-key="${key}">${num(value)}</span>` : '<span class="faint">–</span>'}</div><div class="s">${sub}</div></div>`;
    $('#robot', root).innerHTML = `<div class="card-h"><span class="eyebrow">Our robot</span><a class="card-link" href="#/team/${esc(ourNumber())}">Profile ${icon('right', 16)}</a></div>
      <div class="tiles">
        ${tile('Skills total', sk?.total, sk ? `Driver ${num(sk.driver)} · Prog ${num(sk.prog)}${skillsBar(sk.driver, sk.prog)}` : 'No skills run yet', 'skills')}
        ${tile('Practice best', u?.practiceSkills, 'skills in practice', 'practice')}
        ${tile('Season average', u?.avg, 'points per match', 'avg')}
        ${tile('Highest match', u?.high, 'points in one match', 'high')}
      </div>
      <p class="awards"><b>Awards</b> <span class="muted">${esc(u?.awards || 'None recorded yet')}</span></p>`;
  }

  // ---- scouting progress ----
  function drawProgress() {
    const field = data.atNationals().filter(t => !t.us);
    const entries = store.getEntries();
    const scouted = field.filter(t => entries.some(e => e.team === t.number)).length;
    const mine = entries.filter(e => e.mine).length;
    const C = 2 * Math.PI * 40; // ring circumference for r = 40
    const frac = field.length ? scouted / field.length : 0;
    $('#prog', root).innerHTML = `<div class="card-h"><span class="eyebrow">Scouting progress</span></div>
      <div class="prog-top">
        <div class="ring" role="img" aria-label="${scouted} of ${field.length} teams scouted">
          <svg width="96" height="96" viewBox="0 0 96 96"><circle class="trk" cx="48" cy="48" r="40"/><circle class="val" cx="48" cy="48" r="40" style="--c:${C.toFixed(1)};--off:${(C * (1 - frac)).toFixed(1)}"/></svg>
          <div class="ring-c"><span data-count="${scouted}" data-key="scouted">${scouted}</span></div>
        </div>
        <p class="prog-txt"><b>${scouted} of ${field.length} Nationals teams scouted</b>A team counts once it has one sheet.</p>
      </div>
      <div class="prog-stats"><div><b>${entries.length}</b><span>Sheets in total</span></div><div><b>${mine}</b><span>Scouted by me</span></div></div>
      <a class="btn primary" href="#/scout">Scout a match</a>`;
  }

  // ---- teams to watch: best five by rating, then season average ----
  function drawWatch() {
    const top = data.atNationals().filter(t => !t.us)
      .sort((a, b) => (data.RATING_RANK[b.rating] || 0) - (data.RATING_RANK[a.rating] || 0) || (b.avg || 0) - (a.avg || 0)).slice(0, 5);
    $('#watch', root).innerHTML = `<div class="card-h"><span class="eyebrow">Teams to watch</span><a class="card-link" href="#/teams">All teams ${icon('right', 16)}</a></div>
      ${top.length ? top.map(t => `<a class="lrow" href="#/team/${esc(t.number)}"><span class="n">${esc(t.number)}</span>
        <span class="t">${esc(t.name || 'Name not in notebook')}<small>${t.avg != null ? `avg <span class="mono">${num(t.avg)}</span>` : 'no average yet'}</small></span>
        <span class="r">${ratingChip(t.rating)}</span></a>`).join('') : '<p class="empty">Team data is not loaded yet.</p>'}`;
  }

  // ---- recent sheets ----
  function drawRecent() {
    const list = [...store.getEntries()].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 5);
    $('#recent', root).innerHTML = `<div class="card-h"><span class="eyebrow">Recent sheets</span></div>
      ${list.length ? list.map(e => `<a class="lrow" href="#/team/${esc(e.team)}"><span class="n">${esc(e.team)}</span>
        <span class="t">${esc(e.match || e.event || 'No match name')}<small>${esc(e.scout || 'Unknown scout')}</small></span>
        <span class="r"><span class="sc">${esc(e.score ?? '–')}<span class="faint small">/100</span></span></span></a>`).join('')
        : '<p class="empty">No sheets yet. Watch a match and fill in your first one.</p>'}`;
  }

  function drawQuick() {
    const q = (href, ic, title, sub) => `<a class="qa" href="${href}"><span class="qi">${icon(ic, 22)}</span><span><b>${title}</b><small>${sub}</small></span>${icon('right', 18)}</a>`;
    $('#quick', root).innerHTML = `<div class="card-h"><span class="eyebrow">Quick actions</span></div>
      <div class="qa-list">${q('#/scout', 'scout', 'Scout a match', 'Fill in a new sheet')}${q('#/match', 'match', 'Plan a match', 'Compare alliances and get a plan')}${q('#/picks', 'picks', 'Pick list', 'Order teams for alliance selection')}</div>`;
  }

  // ---- next match (needs a VEX Events key and event, set up on the More page) ----
  async function drawNext() {
    const box = $('#next', root), st = store.getSettings();
    const head = '<div class="card-h"><span class="eyebrow">Next match</span></div>';
    if (!st.reKey || !st.reEventId || !(st.reDivisions || []).length) {
      box.innerHTML = `${head}<p class="empty">The match schedule appears here once it's published.</p><a class="btn" href="#/more">Set up VEX Events</a>`;
      return;
    }
    box.innerHTML = head + skeleton(3);
    try {
      const me = normTeam(ourNumber());
      const r = await re.ourMatchesAll(st.reEventId, st.reDivisions, await re.ourTeamId(me));
      if (!root.isConnected) return;
      const next = r.list.find(m => !(m.redScore || m.blueScore)); // no score yet = not played
      if (!next) { box.innerHTML = `${head}<p class="empty">${r.list.length ? 'Every match on our schedule has been played.' : 'No matches are listed for us yet.'}</p><a class="btn" href="#/match">Open the planner</a>`; return; }
      const when = next.scheduled ? new Date(next.scheduled).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'Time not set';
      const row = (color, label, teams) => `<div class="nxt-al ${color}"><span class="al-h">${label}</span><div class="chips">${teams.map(n => `<span class="tchip ${normTeam(n) === me ? 'us' : ''}">${esc(n)}</span>`).join('')}</div></div>`;
      box.innerHTML = `${head}<div class="nxt-name"><b>${esc(next.name)}</b><span class="nxt-time">${esc(when)}</span></div>
        ${row('red', 'Red', next.red)}${row('blue', 'Blue', next.blue)}
        <div class="nxt-act"><a class="btn primary" href="#/match" id="openPlan">Open plan</a></div>`;
      // Hand the match to the planner (match.js reads this once when it opens).
      $('#openPlan', box).addEventListener('click', () => {
        try { sessionStorage.setItem('match.prefill', JSON.stringify({ name: next.name, elim: next.elim, red: next.red, blue: next.blue })); } catch (e) { /* ignore */ }
      });
    } catch (err) {
      if (root.isConnected) box.innerHTML = `${head}<p class="empty">Could not load the schedule. ${esc(err.message)}</p><a class="btn" href="#/more">Check VEX Events</a>`;
    }
  }

  drawRobot(); drawProgress(); drawWatch(); drawRecent(); drawQuick();
  drawNext();
  countUp(root, 'home');
  // Sheets arriving from teammates (or this phone) update the progress and recent cards.
  const refresh = () => { drawProgress(); drawWatch(); drawRecent(); countUp(root, 'home'); };
  const offs = [store.on('entries', refresh), store.on('teams', refresh)];
  return () => offs.forEach(f => f());
}
