// #/judges - start page of the read-only judges' view (link and QR code in the notebook).
// Explains what the app is, how data flows, and where to look first.
import * as data from '../data.js';
import * as store from '../store.js';
import { esc, num } from '../util.js';
import { pageHead, watermarkSVG } from '../ui.js';
import { icon } from '../icons.js';

// An example match for the planner: us and a weak partner against the two strongest NSW teams.
const EXAMPLE = { name: 'Example', elim: false, red: ['69153C', '14671D'], blue: ['93601Z', '1940H'] };

export function render(root) {
  const teams = data.atNationals();
  const scouted = new Set(store.getEntries().map(e => e.team));
  const snap = data.snapshotInfo;
  const snapLine = snap
    ? `Scouting data published ${esc(snap.generated.slice(0, 10))}: ${num(snap.sheets)} sheet${snap.sheets === 1 ? '' : 's'}.`
    : 'No scouting snapshot has been published yet, so profiles show notebook data only.';

  root.innerHTML = `
  <div class="page judges">
    ${pageHead('For judges', 'Braced Scouting', 'The scouting and match strategy app built by 69153C Braced. This is a read-only copy: browse anything, nothing can be changed.')}

    <section class="hero jg-hero">
      ${watermarkSVG()}
      <p class="eyebrow on-blue">What it does</p>
      <h2>Scout every match, see the whole field, plan each match.</h2>
      <ul class="jg-points">
        <li>Scouts fill one sheet per team per match on their phones. Sheets sync to the whole team.</li>
        <li>Team profiles combine our engineering notebook's scouting with those sheets.</li>
        <li>The match planner turns our notebook's strategy rules into a plan for each match, and shows the reason for every step.</li>
      </ul>
      <p class="jg-meta">${num(teams.length)} Nationals teams · ${num(scouted.size)} scouted · ${snapLine}</p>
    </section>

    <section class="jg-grid">
      <a class="card jg-link" href="#/teams">${icon('teams', 22)}<span><b>The field</b><span class="muted">Every Nationals team, as a list or a map of match average against programming skills.</span></span></a>
      <a class="card jg-link" href="#/team/41103Z">${icon('info', 22)}<span><b>A team profile</b><span class="muted">Outstanding Warrants: notebook notes, results, play style and our sheets.</span></span></a>
      <a class="card jg-link" href="#/match" data-example>${icon('match', 22)}<span><b>A planned match</b><span class="muted">Us and a weak partner against the two strongest NSW teams.</span></span></a>
      <a class="card jg-link" href="#/picks">${icon('picks', 22)}<span><b>Alliance selection</b><span class="muted">Our ranked pick list, as used live during selection.</span></span></a>
      <a class="card jg-link" href="#/guide">${icon('scout', 22)}<span><b>How a sheet is scored</b><span class="muted">The rubric scouts use, out of 100.</span></span></a>
      <a class="card jg-link" href="#/home">${icon('home', 22)}<span><b>Team dashboard</b><span class="muted">What our team sees when it opens the app.</span></span></a>
    </section>

    <section class="card">
      <h2>How the data flows</h2>
      <ol class="jg-flow">
        <li><b>Engineering notebook</b> → a script turns the Scouting - SA and Scouting - AUS tabs into the team data.</li>
        <li><b>Scouts' phones</b> → sheets and team edits save on the phone first, then sync through Firebase.</li>
        <li><b>VEX Events</b> → our match schedule and results, for planning the next match.</li>
        <li><b>Strategy rules</b> → written from the notebook's Strategy section, with tests that check each rule.</li>
      </ol>
      <p class="muted">Built by 69153C Braced with AI assistance (Claude). Ratings and notes are our own scouting opinions, written for our strategy.</p>
    </section>
  </div>`;

  root.querySelector('[data-example]').addEventListener('click', () => {
    try { sessionStorage.setItem('match.prefill', JSON.stringify(EXAMPLE)); } catch (e) { /* ignore */ }
  });
}
