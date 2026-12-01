// #/guide - how the scouting score works (text moved over from the first version of the app).
import { TIERS } from '../rubric.js';
import { esc } from '../util.js';
import { pageHead } from '../ui.js';
import { icon } from '../icons.js';

export function render(root) {
  root.innerHTML = `
  <div class="page narrow guide">
    <a class="back" href="#/more">${icon('back', 16)} More</a>
    ${pageHead('Scoring', 'Rubric guide', 'How a sheet is scored out of 100, and what each level means.')}
    <section class="blk"><h2>How the score works</h2>
      <p>Each sheet scores one team in one match out of 100. A team's profile averages every sheet for that team, so scout as many of their matches as you can and do not round up.</p>
      <dl class="defs">
        <dt>Auto 20</dt><dd>3 points per auton pin (max 15), +3 clean run or +1 partly worked, +2 if they used 2+ goals without touching the perimeter (an AWP-ready routine).</dd>
        <dt>Score 40</dt><dd>2 points per driver pin (max 24), +2 per cycle-speed level above 1 (max 8), +2 tall goal / +4 top of a tall stack, +2 yellows with toggle control, +1 capping, +1 match loads.</dd>
        <dt>Toggle 15</dt><dd>Toggle play 0 / 3 / 7 / 10, defence 0 / 2 / 5.</dd>
        <dt>End 15</dt><dd>Midfield 8 (pushed out 3), pushing 0 / 2 / 4, driver skill adds 0–3.</dd>
        <dt>Penalty</dt><dd>−8 died, −5 tipped, −4 mechanism broke, −4 fouls. Minimum total is 0.</dd>
      </dl></section>
    <section class="blk"><h2>Cycle speed</h2>
      <dl class="defs">
        <dt>1</dt><dd>Under one pin per 20 s, or gets stuck often.</dd>
        <dt>2</dt><dd>About one pin per 15–20 s.</dd>
        <dt>3</dt><dd>About one pin per 10–15 s; steady SA middle school level.</dd>
        <dt>4</dt><dd>About one pin per 7–10 s, rarely drops pieces.</dd>
        <dt>5</dt><dd>Under 7 s per pin, picks stacks off the ground; NSW top-team level.</dd>
      </dl></section>
    <section class="blk"><h2>Driver skill</h2>
      <dl class="defs">
        <dt>1</dt><dd>Struggles to line up on goals, drives into other robots.</dd>
        <dt>3</dt><dd>Lines up reliably, some wasted movement.</dd>
        <dt>5</dt><dd>Smooth, fast lines, reads the field and avoids defence.</dd>
      </dl></section>
    <section class="blk"><h2>Score tiers</h2>
      <dl class="defs">${TIERS.map((t, i) => `<dt>${i === 0 ? t.min + '+' : `${t.min}–${TIERS[i - 1].min - 1}`}</dt><dd><b>${esc(t.label)}.</b> ${esc(t.note)}</dd>`).join('')}</dl>
      <p>Before alliance selection, sort by score, then check reliability penalties and the notes. A 55 that never breaks beats a 65 that died twice.</p></section>
  </div>`;
}
