// Team edits made inside the app. Pure logic: no DOM, no storage, no network, so it can be
// tested with `node tools/test_edits.mjs`.
//
// The notebook (data/teams.json) plus data/overrides.json give every team a "base" record.
// Scouts can change that record in the app. Each change is stored per field:
//
//   edit document for one team:
//   { number: '14671B',
//     fields:  { 'name': { v: 'Techimmanuel A', by: 'Sam', at: 1764547200000 },
//                'play.stack': { v: 2, by: 'Sam', at: ... },
//                'seen': { v: null, reset: true, by: 'Alex', at: ... } },   // reset = back to notebook
//     created: { v: true, by, at },      // team that is not in the notebook
//     hidden:  { v: true, by, at } }     // team removed from lists (v: false = restored)
//
// Edits win over the base, but only for the fields that were edited. Two phones that edit
// different fields both keep their change; for the same field the later `at` wins.

export const RATING_LABEL = { competitor: 'Competitor', good: 'Good', mid: 'Mid', bad: 'Weak', poor: 'Poor' };
export const RISK_LABEL = { foul: 'Foul risk', tip: 'Tips over', breakdown: 'Breaks down', inconsistent: 'Inconsistent', noAuton: 'No auton' };
export const FLAG_LABEL = { flattered: 'Record helped by partners', judgingRival: 'Judging rival' };
export const REGION_LABEL = { SA: 'SA', NSW: 'NSW', VIC: 'VIC', WA: 'WA', other: 'Other' };
export const STACK = ['Does not stack', 'Short stacks', 'Solid stacker', 'Elite tall stacker'];
export const TOGGLE = ['Ignores toggles', 'Flips toggles sometimes', 'Holds a toggle', 'Takes side toggles'];
export const DEFENCE = ['No defence', 'Some defence', 'Plays strong defence'];

const RISKS = Object.keys(RISK_LABEL), FLAGS = Object.keys(FLAG_LABEL);

// Every field a scout can edit. `type` decides how values are cleaned and compared.
export const FIELDS = [
  { path: 'name', label: 'Team name', type: 'text' },
  { path: 'school', label: 'School', type: 'text' },
  { path: 'region', label: 'Region', type: 'text' },
  { path: 'nationals', label: 'At Nationals', type: 'nationals' },
  { path: 'rating', label: 'Rating', type: 'text' },
  { path: 'ratingNote', label: 'Rating note', type: 'text' },
  { path: 'seen', label: "What we've seen", type: 'text' },
  { path: 'forUs', label: 'General note (from the notebook)', type: 'text' },
  { path: 'forUsPartner', label: "If they're our partner", type: 'text' },
  { path: 'forUsOpponent', label: "If they're against us", type: 'text' },
  { path: 'forUsDraft', label: 'Notes are drafts', type: 'tri' },
  { path: 'awards', label: 'Awards', type: 'text' },
  { path: 'finish', label: 'Best finish', type: 'text' },
  { path: 'earlier', label: 'Earlier results', type: 'text' },
  { path: 'avg', label: 'Season average', type: 'num' },
  { path: 'high', label: 'Highest match', type: 'num' },
  { path: 'skills.driver', label: 'Driver skills', type: 'num' },
  { path: 'skills.prog', label: 'Programming skills', type: 'num' },
  { path: 'practiceSkills', label: 'Practice skills', type: 'num' },
  { path: 'play.stack', label: 'Stacking', type: 'scale', max: 3 },
  { path: 'play.toggle', label: 'Toggles', type: 'scale', max: 3 },
  { path: 'play.defence', label: 'Defence', type: 'scale', max: 2 },
  { path: 'play.park', label: 'Parks in Midfield', type: 'tri' },
  { path: 'risks', label: 'Risks', type: 'list', all: RISKS },
  { path: 'flags', label: 'Flags', type: 'list', all: FLAGS },
];
export const FIELD = Object.fromEntries(FIELDS.map(f => [f.path, f]));

// ---- small helpers ----
const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
function set(obj, path, v) {
  const ks = path.split('.');
  let o = obj;
  for (const k of ks.slice(0, -1)) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
  o[ks[ks.length - 1]] = v;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = o => JSON.parse(JSON.stringify(o));
const liveEntry = e => !!e && !e.reset;

// Clean a value so that "nothing" is always null (text), true/false/null (park), a sorted
// list (risks, flags). Used before comparing a form value with the notebook value.
export function norm(path, v) {
  const f = FIELD[path];
  switch (f?.type) {
    case 'nationals': return v === false ? false : true; // missing means "at Nationals"
    case 'tri': return v === true ? true : v === false ? false : null;
    case 'num': { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
    case 'scale': { if (v == null || v === '') return null; const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= f.max ? n : null; }
    case 'list': {
      const a = Array.isArray(v) ? [...new Set(v)] : [];
      return a.sort((x, y) => (f.all.indexOf(x) + 1 || 99) - (f.all.indexOf(y) + 1 || 99) || String(x).localeCompare(String(y)));
    }
    default: { if (v == null) return null; const s = String(v).trim(); return s === '' ? null : s; }
  }
}

// What a field's value looks like to a person. `blank` stands for nothing.
export function describeValue(path, v, blank = 'blank') {
  v = norm(path, v);
  const f = FIELD[path];
  if (f.type === 'list') return v.length ? v.map(x => (RISK_LABEL[x] || FLAG_LABEL[x] || x)).join(', ') : 'none';
  if (v == null) return blank;
  if (f.type === 'nationals') return v ? 'Yes' : 'No';
  if (path === 'forUsDraft') return v ? 'Draft' : 'Checked';
  if (f.type === 'tri') return v ? 'Yes' : 'No';
  if (path === 'rating') return RATING_LABEL[v] || v;
  if (path === 'region') return REGION_LABEL[v] || v;
  if (path === 'play.stack') return STACK[v];
  if (path === 'play.toggle') return TOGGLE[v];
  if (path === 'play.defence') return DEFENCE[v];
  return String(v);
}

// "Edited by Sam · 1 Dec"
export function editStamp(entry) {
  if (!entry) return '';
  const d = entry.at ? new Date(entry.at) : null;
  const date = d && !isNaN(d) ? d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '';
  return ['Edited by ' + (entry.by || 'a teammate'), date].filter(Boolean).join(' · ');
}

// ---- applying edits ----
// Returns { team, edited, hidden, created, meta }.
//   team    merged record (a copy; base is never changed), or null if base is missing and nobody created it
//   edited  { path: { by, at } } for every field that is currently edited
//   hidden  true when the team is removed from lists
//   created true when the team exists only because someone added it in the app
//   meta    { hidden, created } the raw hidden/created entries (who and when)
export function applyEdits(base, doc) {
  const fields = doc?.fields || {};
  const createdEntry = liveEntry(doc?.created) ? doc.created : null;
  const meta = { hidden: doc?.hidden || null, created: createdEntry };
  if (!base && !createdEntry) return { team: null, edited: {}, hidden: false, created: false, meta };
  const t = base ? clone(base) : { number: doc.number, name: '', nationals: true };
  const edited = {};
  for (const [path, e] of Object.entries(fields)) {
    if (!FIELD[path] || !liveEntry(e)) continue;
    set(t, path, clone({ v: e.v }).v ?? null);
    edited[path] = { by: e.by, at: e.at };
  }
  if (edited['skills.driver'] || edited['skills.prog']) {
    const sk = t.skills || {};
    const d = sk.driver ?? null, p = sk.prog ?? null;
    if (d == null && p == null) t.skills = null; else t.skills = { ...sk, total: (d || 0) + (p || 0) };
  }
  const hidden = doc?.hidden ? doc.hidden.v === true : base?.hidden === true;
  t.hidden = hidden;
  if (!base) t.created = true;
  return { team: t, edited, hidden, created: !base, meta };
}

// ---- turning a form into edits ----
// `form` maps field paths to the values now in the form. Returns only the fields that need
// writing: a value different from the notebook becomes an edit; a value equal to the notebook
// drops the edit (written as a reset entry when `existing` had one, so the removal syncs).
export function diffToFields(base, form, by, at, existing = null) {
  const out = {};
  const ex = existing?.fields || {};
  for (const { path } of FIELDS) {
    if (!(path in form)) continue;
    const want = norm(path, form[path]);
    const orig = norm(path, get(base || {}, path));
    const cur = liveEntry(ex[path]) ? ex[path] : null;
    if (same(want, orig)) { if (cur) out[path] = { v: null, reset: true, by, at }; }
    else if (!cur || !same(norm(path, cur.v), want)) out[path] = { v: want, by, at };
  }
  return out;
}

// A document that undoes one field / every edit of a team.
export const resetFieldDoc = (number, path, by, at) => ({ number, fields: { [path]: { v: null, reset: true, by, at } } });
export function resetAllDoc(doc, base, by, at) {
  const fields = {};
  for (const [p, e] of Object.entries(doc?.fields || {})) if (liveEntry(e)) fields[p] = { v: null, reset: true, by, at };
  const out = { number: doc.number, fields };
  if (doc?.hidden && doc.hidden.v !== (base?.hidden === true)) out.hidden = { v: base?.hidden === true, by, at };
  return out;
}

// ---- merging documents (two phones, or this phone and Firebase) ----
const stripEntry = e => { if (!e) return e; const { reset, ...rest } = e; return reset ? { ...rest, reset: true } : rest; };
function later(x, y) {
  if (!x) return y; if (!y) return x;
  if ((y.at || 0) !== (x.at || 0)) return (y.at || 0) > (x.at || 0) ? y : x;
  return JSON.stringify(y) > JSON.stringify(x) ? y : x; // same instant: pick the same winner on every phone
}
export function mergeEditDocs(a, b) {
  if (!a) return b ? clone(b) : null;
  if (!b) return clone(a);
  const out = { number: a.number || b.number, fields: {} };
  for (const p of new Set([...Object.keys(a.fields || {}), ...Object.keys(b.fields || {})])) {
    out.fields[p] = stripEntry(clone(later(a.fields?.[p], b.fields?.[p])));
  }
  for (const k of ['created', 'hidden']) {
    const w = later(a[k], b[k]);
    if (w) out[k] = stripEntry(clone(w));
  }
  return out;
}

// The part of `local` that is newer than `remote`, as a document, or null. Used to send
// Firebase only the fields it does not have yet, so an old value never overwrites a newer one.
export function newerThan(local, remote) {
  if (!local) return null;
  const out = { number: local.number, fields: {} };
  let any = false;
  const pick = (l, r) => { if (l && (!r || (later(r, l) === l && !same(stripEntry(l), stripEntry(r))))) return l; return null; };
  for (const [p, l] of Object.entries(local.fields || {})) { const w = pick(l, remote?.fields?.[p]); if (w) { out.fields[p] = w; any = true; } }
  for (const k of ['created', 'hidden']) { const w = pick(local[k], remote?.[k]); if (w) { out[k] = w; any = true; } }
  return any ? out : null;
}

// ---- counting and exporting ----
export function isEdited(doc) {
  return !!doc && (Object.values(doc.fields || {}).some(liveEntry) || liveEntry(doc.created) || doc.hidden?.v === true);
}
export const editedTeamCount = docs => Object.values(docs || {}).filter(isEdited).length;

// Edits in the data/overrides.json "teams" format. `baseTeams` is the notebook + overrides
// list (array or Map by number). Edited teams get only their edited fields; teams created in the
// app get a full record; hidden teams get "nationals": false and "hidden": true.
export function toOverridesJSON(editDocs, baseTeams) {
  const baseMap = baseTeams instanceof Map ? baseTeams : new Map((baseTeams || []).map(t => [t.number, t]));
  const docs = Array.isArray(editDocs) ? editDocs : Object.values(editDocs || {});
  const teams = {};
  for (const doc of docs) {
    if (!doc?.number) continue;
    const base = baseMap.get(doc.number) || null;
    const { team, edited, hidden, created, meta } = applyEdits(base, doc);
    if (!team) continue;
    const entry = {};
    if (created) {
      for (const { path } of FIELDS) {
        const v = norm(path, get(team, path));
        const empty = v == null || (Array.isArray(v) && !v.length);
        if (!empty) set(entry, path, v);
      }
      if (team.skills && team.skills.total != null && entry.skills) entry.skills.total = team.skills.total;
      entry.nationals = team.nationals !== false;
    } else {
      for (const path of Object.keys(edited)) set(entry, path, norm(path, get(team, path)));
      if ((edited['skills.driver'] || edited['skills.prog']) && team.skills) { entry.skills = entry.skills || {}; entry.skills.total = team.skills.total; }
      else if ((edited['skills.driver'] || edited['skills.prog'])) { entry.skills = null; }
    }
    if (hidden && (created || meta.hidden)) { entry.nationals = false; entry.hidden = true; }
    else if (!hidden && meta.hidden && base?.hidden === true) entry.hidden = false;
    if (Object.keys(entry).length) teams[doc.number] = entry;
  }
  return { teams };
}
