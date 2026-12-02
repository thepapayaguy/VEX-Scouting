// Match strategy engine. Pure functions: no DOM, no storage, so they can be tested
// with `node tools/test_strategy.mjs`. The rules are written in docs/STRATEGY.md, which is
// the spec: if this file and that page disagree, the page is right.
//
// Vocabulary (from the game, VEX V5 "Override"):
//   stack  = how well a robot builds tall stacks (0 none ... 3 elite tall stacker)
//   toggle = how it plays toggles (0 ignores, 1 flips sometimes, 2 holds, 3 takes side toggles)
//   auton  = best programming skills score, used as a stand-in for autonomous strength
//   OPR    = points a team adds to its alliance's score per match (data/opr.json)

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const REACH_LEVEL = { alliance: 0, short: 1, tall: 2, top: 3 };

// ---- Thresholds from docs/STRATEGY.md ----
// "Gap" = opponents' expected score minus ours (positive: they are expected to score more).
export const ELIM_STRONGER_GAP = 10; // elims: opponents are stronger when the gap is MORE than this (rule 1); otherwise rule 2
export const MUCH_STRONGER_GAP = 35; // quals: a gap of this or more is "much stronger" (rule 3)
export const CLOSE_GAP = 10;         // "close" = gap within about this; close quals matches fall to rule 6 (everything else)
export const STRONG_STACK = 2;       // stacking rating of this or more is a "strong stacker"
export const HOLDS_TOGGLE = 2;       // toggle rating of this or more "can hold a toggle" (unknown counts as cannot)

// What a team can do, with each value falling back to the best evidence we have.
//   team   = merged team record (see data.js); sheets = our scouting sheets for it
//   median = field median OPR, used when a team has neither OPR nor a season average
export function strength(team, sheets = [], median = 28) {
  const play = team?.play || {};
  const est = {}; // which values are guesses

  // expected score: the team's own OPR, else half its season average (averages are alliance
  // scores, so about two teams' worth), else the field median OPR
  let expected, estimated = true;
  if (team?.opr != null) { expected = team.opr; estimated = false; }
  else if (team?.avg != null) expected = team.avg / 2;
  else expected = median;

  // stack: notebook rating first, then scouted speed + reach, then estimated from OPR
  let stack = play.stack;
  if (stack == null && sheets.length) {
    const sp = sheets.filter(s => s.speed).map(s => (Number(s.speed) - 1) * 0.75); // speed 1-5 -> 0-3
    const rc = sheets.filter(s => s.reach in REACH_LEVEL).map(s => REACH_LEVEL[s.reach]);
    const parts = [sp.length ? mean(sp) : null, rc.length ? mean(rc) : null].filter(x => x != null);
    if (parts.length) { stack = Math.max(0, Math.min(3, Math.round(mean(parts)))); est.stack = true; }
  }
  if (stack == null) {
    stack = expected >= 50 ? 3 : expected >= 38 ? 2 : expected >= 25 ? 1 : 0;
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
    expected,
    estimated,
    est,
    risks: team?.risks || [],
    flags: team?.flags || [],
  };
}

// Expected score of an alliance: the SUM of its members' expected scores (OPR is per team).
export function allianceExpected(strengths) {
  const list = strengths.filter(Boolean);
  if (!list.length) return { value: null, estimated: 0, count: 0 };
  return { value: list.reduce((x, s) => x + s.expected, 0), estimated: list.filter(s => s.estimated).length, count: list.length };
}

const label = t => t?.name ? `${t.number} ${t.name}` : (t?.number || 'partner');
const item = (text, why) => ({ text, why });

export const RULE_NAME = {
  1: 'stronger opponents',
  2: 'even or weaker opponents',
  3: 'much stronger opponents',
  4: 'weak partner',
  5: 'strong partner',
  6: 'everything else',
};

// Build the game plan for our robot, following docs/STRATEGY.md.
//   us, partner = team records;  opps = [teamA, teamB];  elim = true for elimination matches
//   sheetsFor(number) -> our scouting sheets for that team;  median = field median OPR
// Returns { rule, headline, start, switch?, late, endgame, partnerJob, auton, watch, numbers }.
// Each item is { text, why } (switch is { when, then, why }); `why` cites the rule.
export function recommend({ us, partner, opps, elim = false, sheetsFor = () => [], median = 28 }) {
  const S = t => strength(t, sheetsFor(t.number), median);
  const U = S(us), P = S(partner), O = opps.map(S);
  const ally = allianceExpected([U, P]).value;
  const opp = allianceExpected(O).value;
  const gap = opp - ally; // positive: opponents expected to score more
  const gapN = Math.round(gap);
  const scores = `${Math.round(opp)} v ${Math.round(ally)}`;

  // Facts the rules use
  const strongStacker = s => s.stack >= STRONG_STACK;
  const holdsToggle = s => (s.toggle ?? 0) >= HOLDS_TOGGLE;
  const partnerStrong = strongStacker(P);
  const oppStrongStacker = O.some(strongStacker);
  const partnerFoul = P.risks.includes('foul');

  // ---- Which rule fires: the first that fits ----
  let rule;
  if (elim) rule = gap > ELIM_STRONGER_GAP ? 1 : 2;
  else if (gap >= MUCH_STRONGER_GAP) rule = 3;
  else if (!partnerStrong) rule = 4;
  else if (!oppStrongStacker) rule = 5;
  else rule = 6;
  const R = `Rule ${rule}: ${RULE_NAME[rule]}`;
  const gapTxt = gap > 0 ? `Opponents are expected to score ${gapN} more (${scores}).` : gap < 0 ? `We are expected to score ${-gapN} more (${Math.round(ally)} v ${Math.round(opp)}).` : `Expected scores are level (${Math.round(ally)} each).`;
  const why = text => `${R}. ${text}`;

  // ---- Headline, start and switch ----
  let headline, start, sw = null;
  const yellowsSwitch = { when: 'they start stacking yellows, or they out-stack our colours', then: 'switch to yellows' };
  switch (rule) {
    case 1:
      headline = item('Elims, stronger opponents: steal their toggles.', why(`Elimination match and the opponents are expected to score more than ${ELIM_STRONGER_GAP} ahead. ${gapTxt}`));
      start = item('From 0:15, go for their toggles. Each one we steal moves their yellows onto our side.', why(`Elims, gap over ${ELIM_STRONGER_GAP}: steal their toggles.`));
      break;
    case 2:
      headline = item('Elims, even or weaker opponents: start on colours, ready to switch to yellows.', why(`Elimination match and the gap is ${ELIM_STRONGER_GAP} or less. ${gapTxt}`));
      start = item('Start on colours: build our colour stack on our alliance goal.', why(`Elims, gap ${ELIM_STRONGER_GAP} or less: start on colours.`));
      sw = yellowsSwitch;
      break;
    case 3:
      headline = item('Much stronger opponents: go for their toggle.', why(`Qualification match and the opponents are expected to score ${MUCH_STRONGER_GAP} or more ahead. ${gapTxt}`));
      start = item('From 0:15, go for their toggle.', why(`Quals, gap ${MUCH_STRONGER_GAP} or more: go for their toggle.`));
      sw = { when: 'they solo zone well, or they only stack colours', then: 'we solo zone instead' };
      break;
    case 4:
      headline = item('Weak partner: we solo zone and build a full colour stack.', why(`${label(partner)} stacks at ${P.stack} (needs ${STRONG_STACK} or more to count as a strong stacker).`));
      start = item('Solo zone: we build a full colour stack.', why(`Partner stacking is ${P.stack}, 0 to 1 is weak.`));
      break;
    case 5:
      headline = item('Two strong stackers: both of us stack colours, then side toggles.', why(`Partner stacks at ${P.stack} and neither opponent is a strong stacker.`));
      start = item('Both of us stack colours.', why(`Partner stacking is ${P.stack} and neither opponent stacks at ${STRONG_STACK} or more.`));
      break;
    default:
      headline = item('Start on colours, switch to yellows if they pull ahead.', why(`${gapTxt} Nothing earlier fits, so this is the default plan.`));
      start = item('Start on colours: build our colour stack on our alliance goal.', why('Default plan for everything the other rules do not cover.'));
      sw = yellowsSwitch;
  }
  const sw2 = sw && { when: sw.when, then: sw.then, why: why(rule === 3 ? 'What we do if they solo zone or only stack colours.' : 'What we change to if they pull ahead on yellows.') };

  // ---- Late match (from about 1:15) ----
  const late = rule === 5
    ? item('From about 1:15, one of us takes the side toggles (a 40 pt swing) while the other keeps stacking.', why('Two strong stackers can spare one robot for the side toggles.'))
    : item('Use lift height on stacks nobody else can reach. If spare, cap an opponent neutral stack with an opaque cup.', 'Notebook: cascade lift reaches tall stacks and the tall goal.');

  // ---- Endgame (notebook rule, unchanged) ----
  const endgame = item('Midfield is +8 per robot, but a toggle flip is worth more (20 pt swing). Only park if no toggle is in play.', 'Notebook endgame rule.');

  // ---- Partner's job ----
  let partnerJob;
  if (rule === 4) {
    if (holdsToggle(P)) partnerJob = item('Guard our toggle so they cannot flip it.', why(`Partner can hold a toggle (rated ${P.toggle}), so they guard ours.`));
    else if (partnerFoul) partnerJob = item('Guard our toggle, and keep clear of their goals.', why('Partner has a foul or DQ risk, so they stay near our toggle and away from contact.'));
    else partnerJob = item('Play defence and try to steal their toggle.', why(`Partner cannot hold a toggle (${P.toggle == null ? 'unknown' : 'rated ' + P.toggle}) and has no foul risk, so defence is their best use.`));
  } else if (rule === 5) {
    partnerJob = item('Stack colours with us. From about 1:15 one of us takes the side toggles while the other keeps stacking.', why('Both robots stack colours first.'));
  } else if (rule === 1 || rule === 3) {
    partnerJob = partnerStrong
      ? item('Keep stacking colours on our alliance goal while we go for their toggle.', why('Partner is a strong stacker, so our goal keeps scoring while we are away.'))
      : item('Park in the Midfield early and block one opponent. Keep the job simple.', why('Partner is a weak stacker, so a simple job suits them.'));
    if (partnerFoul) partnerJob.text += ' Keep them away from the goals.';
  } else {
    partnerJob = partnerStrong
      ? item('Stack colours on our alliance goal. If we switch to yellows, stack yellows behind our toggle.', why('Partner is a strong stacker, so they stack with us.'))
      : item('Park in the Midfield early and block one opponent. Keep the job simple.', why('Partner is a weak stacker, so a simple job suits them.'));
    if (partnerFoul) partnerJob.text += ' Keep them away from the goals.';
  }

  // ---- Auton: always go for the bonus; the line compares programming skills ----
  const bestOpp = Math.max(...O.map(o => o.auton));
  const route = 'preload plus 2 cup/pin units onto our alliance goal (3 pins), our half of the AWP';
  const cmp = bestOpp > U.auton
    ? `Their best programming skills score is ${bestOpp}, ours is ${U.auton}: expect a close auton or a loss, but still go for it.`
    : `Their best programming skills score is ${bestOpp}, ours is ${U.auton}: we should win auton.`;
  const auton = item(`Go for the auton bonus: ${route}. ${cmp}`, 'Auton rule: always go for the bonus (12 pts plus the tiebreaker). The numbers are for information.');

  // ---- Watch out for ----
  const watch = [];
  const RISK = { foul: 'foul risk', tip: 'tips over', breakdown: 'breaks down', inconsistent: 'inconsistent', noAuton: 'has no auton' };
  if (P.risks.length) watch.push({ text: `Partner ${label(partner)}: ${P.risks.map(r => RISK[r] || r).join(', ')}.`, why: 'Hand-scouted risks on the team record.' });
  O.forEach((o, i) => {
    const t = opps[i];
    if (o.auton > U.auton) watch.push({ text: `${label(t)} has programming skill ${o.auton} (ours ${U.auton}).`, why: 'They are likely to win auton.' });
    if (holdsToggle(o)) watch.push({ text: `${label(t)} ${o.toggle >= 3 ? 'takes side toggles' : 'holds toggles'}.`, why: o.est.toggle ? 'From our scouting sheets. They can flip yellows to their side.' : 'They can flip yellows to their side.' });
    if (t.flags?.includes('flattered')) watch.push({ text: `${label(t)}'s record was helped by partners.`, why: 'Their OPR may overstate them.' });
  });

  return {
    rule, headline, start, switch: sw2, late, endgame, partnerJob, auton, watch,
    numbers: { ally, opp, gap, estimated: [U, P, ...O].filter(s => s.estimated).length },
  };
}
