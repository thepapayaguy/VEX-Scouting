// Plain assertions for team edits. Run with: node tools/test_edits.mjs
import assert from 'node:assert/strict';
import { applyEdits, diffToFields, mergeEditDocs, newerThan, toOverridesJSON, resetAllDoc, editedTeamCount, describeValue, editStamp } from '../js/edits.js';
import { strength } from '../js/strategy.js';

const base = { number: '14671B', name: 'Techimmanuel', school: 'Immanuel College', region: 'SA', rating: 'competitor', nationals: true, avg: 78, skills: { total: 48, driver: 38, prog: 10 },
  seen: 'Good stacker.', forUs: 'Best partner.', play: { stack: 3, toggle: 3, defence: 2, park: true }, risks: ['inconsistent'], flags: [] };
const frozen = JSON.stringify(base);
const E = (v, at, by = 'Sam') => ({ v, by, at });
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

test('applyEdits overlays only edited fields and never changes the base', () => {
  const doc = { number: '14671B', fields: { name: E('Techimmanuel A', 5), 'play.stack': E(1, 5), forUs: E('', 6), risks: E(['foul', 'tip'], 7) } };
  const r = applyEdits(base, doc);
  assert.equal(r.team.name, 'Techimmanuel A');
  assert.equal(r.team.play.stack, 1);
  assert.equal(r.team.play.toggle, 3); // untouched siblings stay
  assert.equal(r.team.forUs, ''); // v '' kept as given; the form cleans it to null before saving
  assert.deepEqual(r.team.risks, ['foul', 'tip']);
  assert.deepEqual(Object.keys(r.edited).sort(), ['forUs', 'name', 'play.stack', 'risks']);
  assert.equal(r.edited.name.by, 'Sam');
  assert.equal(JSON.stringify(base), frozen);
  assert.equal(applyEdits(base, null).team.name, 'Techimmanuel');
  assert.deepEqual(applyEdits(base, null).edited, {});
});

test('reset entries are ignored when applying', () => {
  const r = applyEdits(base, { number: '14671B', fields: { name: { v: null, reset: true, by: 'x', at: 9 } } });
  assert.equal(r.team.name, 'Techimmanuel');
  assert.deepEqual(r.edited, {});
});

test('skills total is computed from driver + prog', () => {
  const r = applyEdits(base, { number: '14671B', fields: { 'skills.prog': E(20, 1) } });
  assert.deepEqual(r.team.skills, { total: 58, driver: 38, prog: 20 });
  const none = applyEdits({ number: 'X1A', skills: null }, { number: 'X1A', fields: { 'skills.driver': E(30, 1) } });
  assert.deepEqual(none.team.skills, { driver: 30, total: 30 });
});

test('diffToFields keeps only fields that differ from the notebook', () => {
  const form = { name: 'Techimmanuel', school: 'Immanuel College', forUs: 'Talk early.', 'play.stack': 3, 'play.park': true, risks: ['inconsistent'], flags: [], avg: '78', nationals: true, seen: ' Good stacker. ' };
  const d = diffToFields(base, form, 'Sam', 10);
  assert.deepEqual(Object.keys(d), ['forUs']);
  assert.deepEqual(d.forUs, { v: 'Talk early.', by: 'Sam', at: 10 });
});

test('diffToFields: unknown, blank and lists', () => {
  const d = diffToFields(base, { 'play.defence': null, 'play.park': false, risks: ['foul', 'inconsistent'], rating: '', ratingNote: '' }, 'Sam', 1);
  assert.deepEqual(d['play.defence'].v, null);
  assert.equal(d['play.park'].v, false);
  assert.deepEqual(d.risks.v, ['foul', 'inconsistent']);
  assert.equal(d.rating.v, null);
  assert.ok(!('ratingNote' in d)); // blank equals no notebook value
  const nat = diffToFields({ number: 'Q1A' }, { nationals: false }, 'Sam', 1);
  assert.equal(nat.nationals.v, false);
});

test('a value equal to the notebook drops an existing edit (as a reset entry)', () => {
  const existing = { number: '14671B', fields: { name: E('Other', 5) } };
  const d = diffToFields(base, { name: 'Techimmanuel' }, 'Alex', 8, existing);
  assert.equal(d.name.reset, true);
  const merged = mergeEditDocs(existing, { number: '14671B', fields: d });
  assert.deepEqual(applyEdits(base, merged).edited, {});
  // unchanged edit is not re-stamped
  assert.deepEqual(diffToFields(base, { name: 'Other' }, 'Alex', 9, existing), {});
});

test('mergeEditDocs: per-field latest wins, different fields both survive', () => {
  const a = { number: '1A', fields: { name: E('A-name', 5), seen: E('A-seen', 9) } };
  const b = { number: '1A', fields: { name: E('B-name', 7), school: E('B-school', 2) } };
  const m = mergeEditDocs(a, b);
  assert.equal(m.fields.name.v, 'B-name');
  assert.equal(m.fields.seen.v, 'A-seen');
  assert.equal(m.fields.school.v, 'B-school');
  assert.deepEqual(mergeEditDocs(b, a), m); // order does not matter
  assert.equal(mergeEditDocs(null, a).fields.name.v, 'A-name');
  const tie = mergeEditDocs({ number: '1A', fields: { name: E('x', 5) } }, { number: '1A', fields: { name: E('y', 5) } });
  assert.deepEqual(tie, mergeEditDocs({ number: '1A', fields: { name: E('y', 5) } }, { number: '1A', fields: { name: E('x', 5) } }));
  // a later reset beats an earlier edit, and a later edit beats an earlier reset
  const r = mergeEditDocs(a, { number: '1A', fields: { seen: { v: null, reset: true, by: 'z', at: 10 } } });
  assert.equal(r.fields.seen.reset, true);
  const r2 = mergeEditDocs(r, { number: '1A', fields: { seen: E('again', 11) } });
  assert.equal(r2.fields.seen.v, 'again'); assert.ok(!r2.fields.seen.reset);
});

test('newerThan sends only what the other side lacks', () => {
  const local = { number: '1A', fields: { name: E('n', 5), seen: E('s', 9) }, hidden: E(true, 4) };
  const remote = { number: '1A', fields: { name: E('n', 5), seen: E('old', 3) } };
  const d = newerThan(local, remote);
  assert.deepEqual(Object.keys(d.fields), ['seen']);
  assert.equal(d.hidden.v, true);
  assert.equal(newerThan(local, mergeEditDocs(local, remote)), null);
  assert.equal(Object.keys(newerThan(local, null).fields).length, 2);
});

test('hidden and created teams', () => {
  const hid = applyEdits(base, { number: '14671B', fields: {}, hidden: E(true, 3) });
  assert.equal(hid.hidden, true); assert.equal(hid.team.hidden, true);
  const back = applyEdits(base, mergeEditDocs({ number: '14671B', fields: {}, hidden: E(true, 3) }, { number: '14671B', fields: {}, hidden: E(false, 4) }));
  assert.equal(back.hidden, false);
  assert.equal(applyEdits(null, { number: '12345A', fields: {} }).team, null); // not created, no base
  const doc = { number: '12345A', fields: { name: E('Newbots', 2), region: E('NSW', 2), avg: E(55, 2), 'play.stack': E(2, 2) }, created: E(true, 2) };
  const c = applyEdits(null, doc);
  assert.equal(c.created, true); assert.equal(c.team.number, '12345A'); assert.equal(c.team.name, 'Newbots');
  assert.equal(c.team.nationals, true); assert.equal(c.team.play.stack, 2);
  // a base that appears later (notebook re-imported) is edited, not "created"
  assert.equal(applyEdits({ number: '12345A', name: 'Real' }, doc).created, false);
});

test('toOverridesJSON matches the overrides.json shape', () => {
  const docs = {
    '14671B': { number: '14671B', fields: { name: E('Techimmanuel A', 5), 'play.stack': E(1, 5), 'skills.prog': E(20, 5), risks: E(['foul'], 5), flags: E([], 5), 'play.defence': E(null, 5) } },
    '12345A': { number: '12345A', fields: { name: E('Newbots', 2), region: E('NSW', 2), avg: E(55, 2), 'skills.driver': E(20, 2), 'skills.prog': E(10, 2), 'play.stack': E(2, 2), risks: E(['tip'], 2) }, created: E(true, 2) },
    '41103Z': { number: '41103Z', fields: {}, hidden: E(true, 3) },
    '93601Z': { number: '93601Z', fields: { seen: { v: null, reset: true, by: 'a', at: 4 } } },
  };
  const out = toOverridesJSON(docs, [base, { number: '41103Z', name: 'Z' }, { number: '93601Z', name: 'V' }]);
  assert.deepEqual(Object.keys(out), ['teams']);
  assert.deepEqual(out.teams['14671B'], { name: 'Techimmanuel A', skills: { prog: 20, total: 58 }, play: { stack: 1, defence: null }, risks: ['foul'], flags: [] });
  assert.deepEqual(out.teams['12345A'], { name: 'Newbots', region: 'NSW', nationals: true, avg: 55, skills: { driver: 20, prog: 10, total: 30 }, play: { stack: 2 }, risks: ['tip'] });
  assert.deepEqual(out.teams['41103Z'], { nationals: false, hidden: true });
  assert.ok(!('93601Z' in out.teams));
  JSON.parse(JSON.stringify(out));
});

test('resetAllDoc undoes every edit and the hidden flag', () => {
  const doc = { number: '14671B', fields: { name: E('x', 1), seen: E('y', 2) }, hidden: E(true, 3) };
  const merged = mergeEditDocs(doc, resetAllDoc(doc, base, 'Sam', 9));
  const r = applyEdits(base, merged);
  assert.deepEqual(r.edited, {}); assert.equal(r.hidden, false);
  assert.equal(editedTeamCount({ a: doc, b: { number: 'b', fields: {} }, c: merged }), 1); // only doc; a fully reset team no longer counts
});

test('strategy picks up edited play style and risks', () => {
  const before = strength(applyEdits(base, null).team, [], 60);
  assert.equal(before.stack, 3);
  const t = applyEdits(base, { number: '14671B', fields: { 'play.stack': E(0, 1), 'play.park': E(false, 1), risks: E(['foul', 'breakdown'], 1) } }).team;
  const after = strength(t, [], 60);
  assert.equal(after.stack, 0); assert.equal(after.park, false); assert.deepEqual(after.risks, ['foul', 'breakdown']);
  assert.equal(after.toggle, 3); // unedited play fields still come from the notebook
  // clearing a value makes strategy estimate it again
  const t2 = applyEdits(base, { number: '14671B', fields: { 'play.stack': E(null, 2) } }).team;
  assert.equal(strength(t2, [], 60).est.stack, true);
});

test('For us notes: partner, opponent and draft flag are edit fields that export', () => {
  const b = { ...base, forUsPartner: '', forUsOpponent: 'Flip their toggle.', forUsDraft: true };
  const d = diffToFields(b, { forUsPartner: 'Let them stack.', forUsOpponent: 'Flip their toggle.', forUsDraft: false }, 'Sam', 3);
  assert.deepEqual(Object.keys(d).sort(), ['forUsDraft', 'forUsPartner']);
  assert.equal(d.forUsDraft.v, false);
  const r = applyEdits(b, { number: '14671B', fields: d });
  assert.equal(r.team.forUsPartner, 'Let them stack.');
  assert.equal(r.team.forUsDraft, false);
  assert.deepEqual(Object.keys(r.edited).sort(), ['forUsDraft', 'forUsPartner']);
  const out = toOverridesJSON([{ number: '14671B', fields: d }], [b]);
  assert.deepEqual(out.teams['14671B'], { forUsPartner: 'Let them stack.', forUsDraft: false });
  assert.equal(describeValue('forUsDraft', true), 'Draft');
  assert.equal(describeValue('forUsDraft', false), 'Checked');
  // clearing a note back to blank is an edit that exports as null
  const cleared = diffToFields({ ...b, forUsPartner: 'x' }, { forUsPartner: '' }, 'Sam', 4);
  assert.equal(cleared.forUsPartner.v, null);
});

test('labels', () => {
  assert.equal(describeValue('play.stack', 2), 'Solid stacker');
  assert.equal(describeValue('forUs', ''), 'blank');
  assert.equal(describeValue('risks', ['foul']), 'Foul risk');
  assert.match(editStamp({ by: 'Sam', at: Date.UTC(2026, 11, 1, 12) }), /^Edited by Sam · /);
});

console.log(`${n} tests passed`);
