// Plain assertions for the strategy rules. Run with: node tools/test_strategy.mjs
import assert from 'node:assert/strict';
import { strength, recommend } from '../js/strategy.js';

const T = (number, o = {}) => ({ number, name: o.name || '', avg: o.avg, skills: o.prog != null ? { prog: o.prog } : null, play: o.play || {}, risks: o.risks || [], flags: o.flags || [] });
const us = T('69153C', { name: 'Braced', avg: 80, prog: 48, play: { stack: 3, toggle: 2, park: true } });

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

test('strength falls back from play to sheets to average', () => {
  assert.equal(strength(T('A', { avg: 95 })).stack, 3);
  assert.equal(strength(T('B', { avg: 75 })).stack, 2);
  assert.equal(strength(T('C', { avg: 55 })).stack, 1);
  assert.equal(strength(T('D', { avg: 20 })).stack, 0);
  assert.equal(strength(T('E', { avg: 20, play: { stack: 3 } })).stack, 3);
  assert.equal(strength(T('F', { avg: 20 }), [{ speed: '5', reach: 'top' }]).stack, 3);
  assert.equal(strength(T('G'), [], 60).expected, 60);
  assert.equal(strength(T('G'), [], 60).estimated, true);
  assert.equal(strength(T('H', { play: {} }), [{ toggle: '2' }]).toggle, 2);
});

test('weak partner: partner parks, we carry, foul risk keeps them off goals', () => {
  const partner = T('1111A', { avg: 30, play: { stack: 0 }, risks: ['foul'] });
  const opps = [T('2222B', { avg: 60, prog: 0 }), T('3333C', { avg: 60, prog: 0 })];
  const r = recommend({ us, partner, opps });
  assert.match(r.partnerJob.text, /Park in the Midfield/);
  assert.match(r.partnerJob.text, /away from the goals/);
  assert.match(r.early.text, /We carry the scoring/);
  assert.match(r.headline.text, /carry the scoring/);
});

test('strong partner: yellows behind our toggle', () => {
  const partner = T('1111A', { avg: 80, play: { stack: 2 } });
  const opps = [T('2222B', { avg: 60, prog: 0 }), T('3333C', { avg: 60, prog: 0 })];
  const r = recommend({ us, partner, opps });
  assert.match(r.early.text, /stacks yellows while we hold the quadrant toggle/);
  assert.match(r.partnerJob.text, /yellows/);
});

test('partner who out-stacks us: we take toggle control', () => {
  const lowUs = T('69153C', { avg: 60, play: { stack: 2, toggle: 2 } });
  const partner = T('1111A', { avg: 95, play: { stack: 3 } });
  const r = recommend({ us: lowUs, partner, opps: [T('2', { avg: 60 }), T('3', { avg: 60 })] });
  assert.match(r.early.text, /take toggle control/);
});

test('elimination: colours first, never suggests yellows as the plan', () => {
  const partner = T('1111A', { avg: 80, play: { stack: 2 } });
  const opps = [T('2222B', { avg: 60 }), T('3333C', { avg: 60 })];
  const r = recommend({ us, partner, opps, elim: true });
  assert.match(r.early.text, /Colours on our alliance goal all match/);
  assert.doesNotMatch(r.early.text, /Go to yellows only if/);
  assert.match(r.early.why, /88-38/);
  assert.match(r.headline.text, /Elimination/);
});

test('opponent toggle reach keeps us on colours', () => {
  const partner = T('1111A', { avg: 80, play: { stack: 2 } });
  const opps = [T('2222B', { avg: 60, play: { toggle: 3 } }), T('3333C', { avg: 60 })];
  const r = recommend({ us, partner, opps });
  assert.match(r.early.text, /stay on colours/);
  assert.ok(r.watch.some(w => /holds toggles|takes side toggles/.test(w.text)));
});

test('stronger opponents: steal the toggle or run a solo zone, expect to lose auton', () => {
  const partner = T('1111A', { avg: 40, play: { stack: 1 } });
  const opps = [T('2222B', { avg: 130, prog: 70, play: { stack: 3, toggle: 0 } }), T('3333C', { avg: 120, prog: 60, play: { stack: 3, toggle: 0 } })];
  const r = recommend({ us, partner, opps });
  assert.match(r.early.text, /Solo zone/);
  assert.match(r.auton.text, /probably lose the auton bonus/);
  assert.match(r.headline.text, /Underdog/);
  assert.ok(r.numbers.gap > 25);
  const withToggle = opps.map(o => ({ ...o, play: { stack: 3, toggle: 2 } }));
  assert.match(recommend({ us, partner, opps: withToggle }).early.text, /steal that toggle/);
});

test('close game mentions side toggles; we win auton when ours is highest', () => {
  const partner = T('1111A', { avg: 80, play: { stack: 2 } });
  const opps = [T('2222B', { avg: 80, prog: 10 }), T('3333C', { avg: 80, prog: 0 })];
  const r = recommend({ us, partner, opps });
  assert.match(r.late.text, /Side toggles are an extra 40 pt/);
  assert.match(r.auton.text, /We should win auton/);
});

console.log(`\n${n} tests passed`);
