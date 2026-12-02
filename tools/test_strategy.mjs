// Plain assertions for the strategy rules in docs/STRATEGY.md. Run with: node tools/test_strategy.mjs
import assert from 'node:assert/strict';
import { strength, allianceExpected, recommend, ELIM_STRONGER_GAP, MUCH_STRONGER_GAP, CLOSE_GAP, STRONG_STACK, HOLDS_TOGGLE } from '../js/strategy.js';

const T = (number, o = {}) => ({ number, name: o.name || '', avg: o.avg, opr: o.opr, skills: o.prog != null ? { prog: o.prog } : null, play: o.play || {}, risks: o.risks || [], flags: o.flags || [] });
// Us: OPR 40, stacks 3, holds a toggle, programming skills 48.
const us = T('69153C', { name: 'Braced', opr: 40, prog: 48, play: { stack: 3, toggle: 2, park: true } });
const strongP = (o = {}) => T('1111A', { opr: 40, play: { stack: 2 }, ...o });
const weakP = (o = {}) => T('1111A', { opr: 5, play: { stack: 0 }, ...o });
const opp = (n, opr, o = {}) => T(n, { opr, prog: 0, play: { stack: 1, toggle: 0 }, ...o });
const weakOpps = (opr = 30) => [opp('2222B', opr), opp('3333C', opr)];

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

test('constants match docs/STRATEGY.md', () => {
  assert.deepEqual([ELIM_STRONGER_GAP, MUCH_STRONGER_GAP, CLOSE_GAP, STRONG_STACK, HOLDS_TOGGLE], [10, 35, 10, 2, 2]);
});

// ---- strength and OPR ----
test('expected is the team OPR, not estimated', () => {
  const s = strength(T('A', { opr: 38.7, avg: 61 }));
  assert.equal(s.expected, 38.7);
  assert.equal(s.estimated, false);
});

test('expected falls back to half the season average, then the field median OPR', () => {
  const a = strength(T('B', { avg: 60 }), [], 28);
  assert.equal(a.expected, 30);
  assert.equal(a.estimated, true);
  const m = strength(T('C'), [], 28);
  assert.equal(m.expected, 28);
  assert.equal(m.estimated, true);
});

test('alliance expected is the SUM of the two teams', () => {
  const a = strength(T('A', { opr: 38.7 })), b = strength(T('B', { opr: -1.3 }));
  const r = allianceExpected([a, b]);
  assert.ok(Math.abs(r.value - 37.4) < 1e-9);
  assert.equal(r.estimated, 0);
  assert.equal(allianceExpected([a, strength(T('C'), [], 20)]).estimated, 1);
  assert.equal(allianceExpected([]).value, null);
});

test('stacking falls back from the notebook to sheets to OPR', () => {
  assert.equal(strength(T('A', { opr: 55 })).stack, 3);
  assert.equal(strength(T('B', { opr: 50 })).stack, 3);
  assert.equal(strength(T('C', { opr: 42 })).stack, 2);
  assert.equal(strength(T('D', { opr: 38 })).stack, 2);
  assert.equal(strength(T('E', { opr: 30 })).stack, 1);
  assert.equal(strength(T('F', { opr: 25 })).stack, 1);
  assert.equal(strength(T('G', { opr: 10 })).stack, 0);
  assert.equal(strength(T('H', { opr: -1.3 })).stack, 0);
  assert.equal(strength(T('I', { opr: 10, play: { stack: 3 } })).stack, 3);
  assert.equal(strength(T('J', { opr: 10 }), [{ speed: '5', reach: 'top' }]).stack, 3);
  assert.equal(strength(T('K', { opr: 10 })).est.stack, true);
});

test('toggle falls back from the notebook to sheets to unknown', () => {
  assert.equal(strength(T('H', { play: {} }), [{ toggle: '2' }]).toggle, 2);
  assert.equal(strength(T('H', { play: {} })).toggle, null);
  assert.equal(strength(T('H', { play: { toggle: 0 } }), [{ toggle: '3' }]).toggle, 0);
});

// ---- Elimination matches ----
test('rule 1: elims, gap over 10: steal their toggles', () => {
  const opps = [opp('2222B', 50), opp('3333C', 45)]; // 95 v 80: gap 15
  const r = recommend({ us, partner: strongP(), opps, elim: true });
  assert.equal(r.rule, 1);
  assert.match(r.start.text, /their toggles/);
  assert.equal(r.switch, null);
  assert.match(r.start.why, /Rule 1: stronger opponents/);
  assert.match(r.headline.why, /Rule 1/);
});

test('rule 2: elims, gap 10 or less: start on colours, switch to yellows', () => {
  const opps = [opp('2222B', 45), opp('3333C', 45)]; // 90 v 80: gap exactly 10
  const r = recommend({ us, partner: strongP(), opps, elim: true });
  assert.equal(r.rule, 2);
  assert.match(r.start.text, /Start on colours/);
  assert.match(r.switch.when, /start stacking yellows, or they out-stack our colours/);
  assert.match(r.switch.then, /switch to yellows/);
  assert.match(r.start.why, /Rule 2: even or weaker opponents/);
  assert.equal(recommend({ us, partner: strongP(), opps: weakOpps(10), elim: true }).rule, 2); // weaker opponents too
});

test('elims ignore a weak partner: rule 1 or 2 still decide', () => {
  assert.equal(recommend({ us, partner: weakP(), opps: weakOpps(20), elim: true }).rule, 2);
});

// ---- Qualification matches ----
test('rule 3: quals, gap 35 or more: go for their toggle, switch to solo zone', () => {
  const opps = [opp('2222B', 60), opp('3333C', 60)]; // 120 v 80: gap 40
  const r = recommend({ us, partner: strongP(), opps });
  assert.equal(r.rule, 3);
  assert.match(r.start.text, /go for their toggle/);
  assert.match(r.switch.when, /solo zone well, or they only stack colours/);
  assert.match(r.switch.then, /we solo zone instead/);
  assert.match(r.start.why, /Rule 3: much stronger opponents/);
  // exactly 35 counts; just under does not
  assert.equal(recommend({ us, partner: strongP(), opps: [opp('2', 57.5), opp('3', 57.5)] }).rule, 3); // 115 v 80
  assert.notEqual(recommend({ us, partner: strongP(), opps: [opp('2', 57), opp('3', 57)] }).rule, 3); // gap 34
});

test('rule 3 beats rule 4: a weak partner against much stronger opponents', () => {
  assert.equal(recommend({ us, partner: weakP(), opps: [opp('2', 60), opp('3', 60)] }).rule, 3);
});

test('rule 4: weak partner (stacking 0 or 1): we solo zone', () => {
  const r = recommend({ us, partner: weakP(), opps: weakOpps() });
  assert.equal(r.rule, 4);
  assert.match(r.start.text, /Solo zone/);
  assert.equal(r.switch, null);
  assert.match(r.start.why, /Rule 4: weak partner/);
  assert.equal(recommend({ us, partner: strongP({ play: { stack: 1 } }), opps: weakOpps() }).rule, 4);
});

test('rule 4 partner job: can hold a toggle: guard our toggle', () => {
  const r = recommend({ us, partner: weakP({ play: { stack: 1, toggle: 2 } }), opps: weakOpps() });
  assert.equal(r.rule, 4);
  assert.match(r.partnerJob.text, /Guard our toggle/);
  assert.match(r.partnerJob.why, /Rule 4: weak partner/);
});

test('rule 4 partner job: cannot hold a toggle and no foul risk: defence and steal', () => {
  for (const play of [{ stack: 0 }, { stack: 0, toggle: 1 }, { stack: 0, toggle: 0 }]) { // null counts as cannot
    const r = recommend({ us, partner: weakP({ play }), opps: weakOpps() });
    assert.match(r.partnerJob.text, /Play defence and try to steal their toggle/);
  }
});

test('rule 4 partner job: foul or DQ risk: guard our toggle', () => {
  const r = recommend({ us, partner: weakP({ risks: ['foul'] }), opps: weakOpps() });
  assert.match(r.partnerJob.text, /Guard our toggle/);
  assert.match(r.partnerJob.why, /foul/);
  assert.ok(r.watch.some(w => /foul risk/.test(w.text)));
  // another risk is not a foul risk
  assert.match(recommend({ us, partner: weakP({ risks: ['tip'] }), opps: weakOpps() }).partnerJob.text, /defence/);
});

test('rule 5: strong partner and no strong opposing stacker: both stack colours, side toggles late', () => {
  const r = recommend({ us, partner: strongP(), opps: [opp('2', 35), opp('3', 35, { play: { stack: 1 } })] }); // 70 v 80: we lead
  assert.equal(r.rule, 5);
  assert.match(r.start.text, /Both of us stack colours/);
  assert.equal(r.switch, null);
  assert.match(r.late.text, /1:15/);
  assert.match(r.late.text, /side toggles/);
  assert.match(r.late.text, /40 pt/);
  assert.match(r.partnerJob.text, /Stack colours/);
  assert.match(r.partnerJob.text, /side toggles/);
  assert.match(r.start.why, /Rule 5: strong partner/);
});

test('other rules do not get the side toggle late plan', () => {
  const r = recommend({ us, partner: weakP(), opps: weakOpps() });
  assert.doesNotMatch(r.late.text, /side toggles/);
  assert.match(r.late.text, /lift height/);
  assert.match(r.late.text, /opaque cup/);
});

test('rule 6: a strong opposing stacker, close match: colours, switch to yellows', () => {
  const opps = [opp('2', 40, { play: { stack: 3, toggle: 0 } }), opp('3', 40)]; // 80 v 80
  const r = recommend({ us, partner: strongP(), opps });
  assert.equal(r.rule, 6);
  assert.match(r.start.text, /Start on colours/);
  assert.match(r.switch.when, /start stacking yellows, or they out-stack our colours/);
  assert.match(r.switch.then, /switch to yellows/);
  assert.match(r.start.why, /Rule 6: everything else/);
  // gap 20 (not close, not much stronger) lands here too
  assert.equal(recommend({ us, partner: strongP(), opps: [opp('2', 50, { play: { stack: 3 } }), opp('3', 50)] }).rule, 6);
});

test('strong stacker means stacking 2 or more, estimated from OPR when nothing else is known', () => {
  const unrated = (num, opr) => T(num, { opr, prog: 0 }); // no play style: stack comes from OPR
  // opponent OPR 38 estimates stack 2: strong stacker, so rule 6 not 5
  assert.equal(recommend({ us, partner: strongP(), opps: [unrated('2', 38), unrated('3', 10)] }).rule, 6);
  assert.equal(recommend({ us, partner: strongP(), opps: [unrated('2', 37), unrated('3', 10)] }).rule, 5);
  // partner with no play style and OPR 25 estimates stack 1: weak partner
  assert.equal(recommend({ us, partner: unrated('P', 25), opps: weakOpps() }).rule, 4);
  assert.equal(recommend({ us, partner: unrated('P', 38), opps: weakOpps() }).rule, 5);
});

test('gap is opponents minus us, using the sum of OPRs', () => {
  const r = recommend({ us, partner: strongP(), opps: [opp('2', 50), opp('3', 40)] });
  assert.equal(r.numbers.ally, 80);
  assert.equal(r.numbers.opp, 90);
  assert.equal(r.numbers.gap, 10);
});

// ---- Every match ----
test('auton: always go for the bonus, and compare programming skills', () => {
  const behind = recommend({ us, partner: strongP(), opps: [opp('2', 30, { prog: 78 }), opp('3', 30, { prog: 20 })] });
  assert.match(behind.auton.text, /Go for the auton bonus/);
  assert.match(behind.auton.text, /Their best programming skills score is 78, ours is 48: expect a close auton or a loss, but still go for it\./);
  const ahead = recommend({ us, partner: strongP(), opps: [opp('2', 30, { prog: 10 }), opp('3', 30, { prog: 0 })] });
  assert.match(ahead.auton.text, /Go for the auton bonus/);
  assert.match(ahead.auton.text, /Their best programming skills score is 10, ours is 48: we should win auton/);
  assert.doesNotMatch(behind.auton.text + ahead.auton.text, /play safe|do not risk/i);
});

test('endgame keeps the notebook rule', () => {
  const r = recommend({ us, partner: strongP(), opps: weakOpps() });
  assert.match(r.endgame.text, /Midfield is \+8 per robot/);
});

test('watch-outs: partner risks, toggle holders, better programmers, flattered records', () => {
  const opps = [opp('2222B', 30, { prog: 70, play: { stack: 1, toggle: 3 } }), opp('3333C', 30, { flags: ['flattered'], play: { stack: 1, toggle: 2 } })];
  const r = recommend({ us, partner: weakP({ risks: ['breakdown'] }), opps });
  const texts = r.watch.map(w => w.text).join(' | ');
  assert.match(texts, /breaks down/);
  assert.match(texts, /takes side toggles/);
  assert.match(texts, /holds toggles/);
  assert.match(texts, /programming skill 70/);
  assert.match(texts, /helped by partners/);
});

test('every plan item has a why that names its rule; no standalone rule for reachable toggles', () => {
  const cases = [
    recommend({ us, partner: strongP(), opps: [opp('2', 50), opp('3', 45)], elim: true }),
    recommend({ us, partner: strongP(), opps: [opp('2', 45), opp('3', 45)], elim: true }),
    recommend({ us, partner: strongP(), opps: [opp('2', 60), opp('3', 60)] }),
    recommend({ us, partner: weakP(), opps: weakOpps() }),
    recommend({ us, partner: strongP(), opps: weakOpps(35) }),
    recommend({ us, partner: strongP(), opps: [opp('2', 40, { play: { stack: 3 } }), opp('3', 40)] }),
  ];
  assert.deepEqual(cases.map(c => c.rule), [1, 2, 3, 4, 5, 6]);
  for (const r of cases) {
    for (const k of ['headline', 'start', 'partnerJob']) assert.match(r[k].why, new RegExp(`^Rule ${r.rule}: `), k);
    if (r.switch) assert.match(r.switch.why, new RegExp(`^Rule ${r.rule}: `));
    for (const k of ['late', 'endgame', 'auton']) assert.ok(r[k].text && r[k].why, k);
  }
  const toggler = recommend({ us, partner: strongP(), opps: [opp('2', 35, { play: { stack: 1, toggle: 3 } }), opp('3', 35)] });
  assert.equal(toggler.rule, 5); // opponents reaching toggles no longer changes the rule
});

console.log(`\n${n} tests passed`);
