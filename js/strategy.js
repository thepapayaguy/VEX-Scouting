// Match strategy engine. Pure functions: no DOM, no storage, so they can be tested
// with `node tools/test_strategy.mjs`. The rules come from the team's engineering
// notebook; each rule below names where it came from and why it is there.
//
// Vocabulary (from the game, VEX V5 "Override"):
//   stack  = how well a robot builds tall stacks (0 none ... 3 elite tall stacker)
//   toggle = how it plays toggles (0 ignores, 1 flips sometimes, 2 holds, 3 takes side toggles)
//   auton  = best programming skills score, used as a stand-in for autonomous strength

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const REACH_LEVEL = { alliance: 0, short: 1, tall: 2, top: 3 };

// What a team can do, with each value falling back to the best evidence we have.
//   team   = merged team record (see data.js); sheets = our scouting sheets for it
//   median = field median season average, used when a team has no average
export function strength(team, sheets = [], median = 60) {
  const play = team?.play || {};
  const est = {}; // which values are guesses
  const avgKnown = team?.avg != null;

  // stack: notebook rating first, then scouted speed + reach, then the season average
  let stack = play.stack;
  if (stack == null && sheets.length) {
    const sp = sheets.filter(s => s.speed).map(s => (Number(s.speed) - 1) * 0.75); // speed 1-5 -> 0-3
    const rc = sheets.filter(s => s.reach in REACH_LEVEL).map(s => REACH_LEVEL[s.reach]);
    const parts = [sp.length ? mean(sp) : null, rc.length ? mean(rc) : null].filter(x => x != null);
    if (parts.length) { stack = Math.max(0, Math.min(3, Math.round(mean(parts)))); est.stack = true; }
  }
  if (stack == null) {
    const a = avgKnown ? team.avg : median;
    stack = a >= 90 ? 3 : a >= 72 ? 2 : a >= 50 ? 1 : 0;
    est.stack = true;
  }

  // toggle: notebook rating, else scouted toggle play, else unknown (null)
  let toggle = play.toggle;
  if (toggle == null) {
    const t = sheets.filter(s => s.toggle != null && s.toggle !== '').map(s => Number(s.toggle));
    if (t.length) { toggle = Math.round(mean(t)); est.toggle = true; } else toggle = null;
  }

  return {
    stack, toggle,
    auton: team?.skills?.prog ?? 0,
    defence: play.defence ?? null,
    park: play.park ?? null,
    expected: avgKnown ? team.avg : median,
    estimated: !avgKnown,
    est,
    risks: team?.risks || [],
    flags: team?.flags || [],
  };
}

// Expected score of an alliance: mean of its members' season averages.
// Season averages are alliance scores, so this is a rough guide, not a prediction.
export function allianceExpected(strengths) {
  const list = strengths.filter(Boolean);
  if (!list.length) return { value: null, estimated: 0, count: 0 };
  return { value: mean(list.map(s => s.expected)), estimated: list.filter(s => s.estimated).length, count: list.length };
}

const label = t => t?.name ? `${t.number} ${t.name}` : (t?.number || 'partner');
const pushWhy = (parts, text, why) => parts.push({ text, why });
const join = parts => ({ text: parts.map(p => p.text).join(' '), why: [...new Set(parts.map(p => p.why).filter(Boolean))].join(' ') });

// Build the game plan for our robot.
//   us, partner = team records;  opps = [teamA, teamB];  elim = true for elimination matches
//   sheetsFor(number) -> our scouting sheets for that team;  median = field median average
export function recommend({ us, partner, opps, elim = false, sheetsFor = () => [], median = 60 }) {
  const S = t => strength(t, sheetsFor(t.number), median);
  const U = S(us), P = S(partner), O = opps.map(S);
  const ally = allianceExpected([U, P]).value;
  const opp = allianceExpected(O).value;
  const gap = opp - ally;                    // positive: opponents expected to score more
  const maxOppProg = Math.max(...O.map(o => o.auton));

  // Facts the rules use
  const partnerStrong = P.stack >= 2;
  const partnerWeak = P.stack <= 1;
  const partnerBetter = P.stack > U.stack;
  const oppReachesToggle = O.some(o => (o.toggle ?? 0) >= 2);
  const oppTwoStrong = O.every(o => o.stack >= 2);
  const oppYellows = O.some(o => o.stack >= 2 && (o.toggle ?? 0) >= 2); // stacking yellows needs toggle control
  const stronger = gap > 25, close = Math.abs(gap) < 15;
  const partnerFoul = P.risks.includes('foul');

  // ---- Auton ----
  // Base: notebook "Our role: home quadrant tall stacker" - preload + 2 cup/pin units, half the AWP.
  // Always try to win auton (12 pts + the tiebreaker), but say honestly when we probably won't.
  const route = 'preload plus 2 cup/pin units onto our alliance goal (3 pins), our half of the AWP';
  const auton = [];
  if (maxOppProg > U.auton + 10) pushWhy(auton, `Run the reliable route: ${route}. We will probably lose the auton bonus, so do not risk the AWP half chasing it.`, `Best opposing programming skill is ${maxOppProg}, ours is ${U.auton}.`);
  else if (U.auton >= maxOppProg) pushWhy(auton, `Run ${route}. We should win auton.`, `Our programming skill ${U.auton} is at least the best opposing ${maxOppProg}. Auton win is 12 pts plus the tiebreaker.`);
  else pushWhy(auton, `Run ${route}. Auton is close, so it is worth going for the bonus.`, 'Winning auton is 12 pts plus the tiebreaker.');

  // ---- Early (0:15 to 1:15) ----
  // One main instruction, picked by priority so the plan never asks for two jobs at once.
  // Order follows the notebook: elims rule first, then the situation rules from
  // "Adjusting to the partner" and "Update after States", then the base plan.
  const early = [];
  const gapTxt = `Opponents are expected to score ${Math.round(gap)} more.`;
  const reacher = opps.find((t, i) => (O[i].toggle ?? 0) >= 2);
  if (elim)
    pushWhy(early, 'Colours on our alliance goal all match. Match loads go in pre-nested as cup+pin units.', "Elims rule. St John's final: the other alliance took the toggle and colours still won 88-38.");
  else if (stronger && oppYellows)
    pushWhy(early, 'Start on colours. As soon as they have yellows under their toggle, leave the stack and steal that toggle.', `${gapTxt} A stolen toggle under 4 yellows is an 80 pt swing.`);
  else if (stronger)
    pushWhy(early, 'Solo zone: we build a full colour stack while our partner screens their loaders for the first 20 s.', `${gapTxt} Slowing their loaders is our best chance.`);
  else if (oppYellows && partnerWeak)
    pushWhy(early, 'Build our colour stack first, then go and steal their toggle once their yellow stack is worth it.', 'Opponents stack yellows behind a toggle and our partner cannot out-stack them.');
  else if (oppTwoStrong && partnerWeak && !oppReachesToggle)
    pushWhy(early, 'Go yellows in our quadrant once the toggle is ours. Colours alone will be outpaced.', 'Both opponents are strong stackers and our partner is not.');
  else if (partnerStrong && partnerBetter)
    pushWhy(early, `${label(partner)} stacks; we take toggle control (our quadrant first, then the opposite toggle if it is free).`, 'Partner is the better stacker, so our toggle mechanism is worth more than a second stack.');
  else if (partnerStrong && !oppReachesToggle)
    pushWhy(early, 'Partner stacks yellows while we hold the quadrant toggle. If they would rather stack colours, both stack colours and we take toggle control later.', 'Two stackers: the toggle holder protects the yellow stack.');
  else if (oppReachesToggle)
    pushWhy(early, 'Stack our colour on the alliance goal and stay on colours, no yellows.', `${label(reacher)} can reach our toggle, so yellows could be flipped to them.`);
  else if (partnerWeak)
    pushWhy(early, 'We carry the scoring: our colour on the alliance goal first, yellows only once our toggle is held.', 'Partner is a weak stacker, so their time is better spent on a simple job.');
  else
    pushWhy(early, 'Stack our colour on the alliance goal first. Go to yellows only if we or our partner hold the quadrant toggle; if it gets flipped, go back to colours.', 'Notebook base plan.');

  // ---- Late ----
  const late = [{ text: 'Use lift height on stacks nobody else can reach. If spare, cap an opponent neutral stack with an opaque cup.', why: 'Notebook: cascade lift reaches tall stacks and the tall goal.' }];
  if (close) pushWhy(late, 'Side toggles are an extra 40 pt swing in a game this close, so send the toggle to a side toggle once our stack is safe.', `Expected scores are within ${Math.round(Math.abs(gap))} pts.`);

  // ---- Endgame ----
  const endgame = [{ text: 'Midfield is +8 per robot, but a toggle flip is worth more (20 pt swing). Only park if no toggle is in play.', why: 'Notebook endgame rule.' }];

  // ---- Partner's job ----
  const partnerJob = [];
  if (partnerStrong && partnerBetter) pushWhy(partnerJob, 'Main stacker. Keep stacking and let us handle the toggle.', `Their stacking is rated ${P.stack}, ours ${U.stack}.`);
  else if (partnerStrong) pushWhy(partnerJob, 'Stack yellows behind our toggle, or build a second colour stack.', 'Partner can stack (rated 2 or higher).');
  else if (stronger && !oppYellows && !elim) {
    // Solo zone (Leading Strategies): the partner screens their loaders, then parks.
    pushWhy(partnerJob, 'Screen their loaders for the first 20 s, then park in the Midfield.', 'Solo zone needs the partner to slow their match loads.');
    if (partnerFoul) pushWhy(partnerJob, 'Screen from a distance and stay out of their goal zones.', "A partner foul DQ'd us at St John's.");
  }
  else {
    pushWhy(partnerJob, 'Park in the Midfield early and block one opponent. Keep the job simple.', 'Partner is rated 1 or lower as a stacker.');
    if (partnerFoul) pushWhy(partnerJob, 'Keep them away from the goals.', "A partner foul DQ'd us at St John's.");
  }

  // ---- Watch out for ----
  const watch = [];
  const RISK = { foul: 'foul risk', tip: 'tips over', breakdown: 'breaks down', inconsistent: 'inconsistent', noAuton: 'has no auton' };
  if (P.risks.length) watch.push({ text: `Partner ${label(partner)}: ${P.risks.map(r => RISK[r] || r).join(', ')}.`, why: 'Hand-scouted risks on the team record.' });
  O.forEach((o, i) => {
    const t = opps[i];
    if (o.auton > U.auton) watch.push({ text: `${label(t)} has programming skill ${o.auton} (ours ${U.auton}).`, why: 'They are likely to win auton.' });
    if ((o.toggle ?? 0) >= 2) watch.push({ text: `${label(t)} ${o.toggle >= 3 ? 'takes side toggles' : 'holds toggles'}.`, why: o.estimated?.toggle ? 'From our scouting sheets. They can flip yellows to their side.' : 'They can flip yellows to their side.' });
    if (t.flags?.includes('flattered')) watch.push({ text: `${label(t)}'s record was helped by partners.`, why: 'Their average may overstate them.' });
  });

  // ---- Headline ----
  let headline;
  if (elim) headline = { text: 'Elimination match: colours first and do not gamble on yellows.', why: 'Notebook elimination rule.' };
  else if (stronger) headline = { text: 'Underdog match: slow them down with a stolen toggle or a solo zone.', why: `Opponents are expected to score ${Math.round(gap)} more.` };
  else if (partnerWeak) headline = { text: 'We carry the scoring; give the partner a simple job.', why: 'Partner is rated 1 or lower as a stacker.' };
  else if (partnerBetter) headline = { text: 'Partner is the better stacker, so we play toggle control.', why: `Their stacking is rated ${P.stack}, ours ${U.stack}.` };
  else headline = { text: 'Two stackers: split yellows and toggle control.', why: 'Both robots can stack.' };

  return {
    headline, auton: join(auton), early: join(early), late: join(late), endgame: join(endgame), partnerJob: join(partnerJob), watch,
    numbers: { ally, opp, gap, estimated: [U, P, ...O].filter(s => s.estimated).length },
  };
}
