// Team data. data/teams.json is generated from the engineering notebook;
// data/overrides.json is edited by hand (our own team, play style, risks, photos).
// load() merges the two by team number so the rest of the app sees one list.
import { median, normTeam } from './util.js';
import * as store from './store.js';
import { mergeBundled } from './store.js';
import { applyEdits, RATING_LABEL, RISK_LABEL, FLAG_LABEL } from './edits.js';

export { RATING_LABEL, RISK_LABEL, FLAG_LABEL };
export const RATING_RANK = { competitor: 5, good: 4, mid: 3, bad: 2, poor: 1 }; // 5-step meter
export const REGIONS = ['SA', 'NSW', 'VIC', 'WA'];

// `teams` is the visible list (hidden teams left out). `allTeams` also has the hidden ones.
// Both are rebuilt whenever team edits change, so read them through the module (data.teams)
// rather than keeping a copy.
export let teams = [];
export let allTeams = [];
export let sections = {};
export let modified = '';
export let ourNumber = '';
export let photoMap = {};
let oprData = null;          // data/opr.json, or null when the file is missing
const byNum = new Map();
let baseTeams = new Map();   // notebook + overrides, before any in-app edits
const editedMap = new Map(); // number -> { path: { by, at } } for fields edited in the app
const metaMap = new Map();   // number -> { hidden, created } entries (who and when)

export const getTeam = n => byNum.get(normTeam(n)) || null;
// The record without in-app edits (notebook + overrides), or null for teams created in the app.
export const getBase = n => baseTeams.get(normTeam(n)) || null;
export const baseList = () => [...baseTeams.values()];
// { path: { by, at } } for each field edited in the app; {} when none.
export const editedPaths = n => editedMap.get(normTeam(n)) || {};
export const editMeta = n => metaMap.get(normTeam(n)) || { hidden: null, created: null };
export const isHidden = n => !!getTeam(n)?.hidden;
export const nameOf = n => getTeam(n)?.name || '';

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}

async function load() {
  const [base, ov, opr] = await Promise.all([getJSON('data/teams.json'), getJSON('data/overrides.json').catch(() => ({ teams: {}, photos: {} })), getJSON('data/opr.json').catch(() => null)]); // OPR is optional
  oprData = opr?.teams ? opr : null;
  sections = base.sections || {};
  modified = sections.SA?.modified || sections.AUS?.modified || '';
  ourNumber = ov.us || '';
  photoMap = ov.photos || {};
  const over = ov.teams || {};
  const merged = new Map();
  for (const t of base.teams) merged.set(t.number, t);
  // Overrides win field by field; skills and play are merged one level deeper.
  for (const [num, o] of Object.entries(over)) {
    const t = merged.get(num) || { number: num, name: '', nationals: true };
    merged.set(num, { ...t, ...o, number: num, skills: { ...(t.skills || {}), ...(o.skills || {}) }, play: { ...(t.play || {}), ...(o.play || {}) } });
  }
  for (const t of merged.values()) {
    t.us = t.number === ourNumber || !!t.us;
    if (t.skills && !Object.keys(t.skills).length) t.skills = null;
    withOpr(t);
    baseTeams.set(t.number, t);
  }
  rebuild();
  return teams;
}

// OPR (points a team adds to its alliance per match) and how many matches it is based on.
function withOpr(t) {
  const o = oprData?.teams?.[t.number];
  t.opr = o?.opr ?? null;
  t.oprMatches = o?.matches ?? null;
  return t;
}

// Apply the in-app edits on top of the base. Runs after load and again whenever edits change.
function rebuild() {
  const docs = store.getTeamEdits();
  byNum.clear(); editedMap.clear(); metaMap.clear();
  const list = [];
  for (const [num, base] of baseTeams) {
    const r = applyEdits(base, docs[num]);
    byNum.set(num, withOpr(r.team)); editedMap.set(num, r.edited); metaMap.set(num, r.meta);
    list.push(r.team);
  }
  for (const [num, doc] of Object.entries(docs)) { // teams added in the app
    if (baseTeams.has(num)) continue;
    const r = applyEdits(null, doc);
    if (!r.team) continue;
    r.team.us = num === ourNumber;
    byNum.set(num, withOpr(r.team)); editedMap.set(num, r.edited); metaMap.set(num, r.meta);
    list.push(r.team);
  }
  allTeams = list;
  teams = list.filter(t => !t.hidden);
}

// Open views listen for 'teams' to redraw after an edit, here or from a teammate.
store.on('teamEdits', () => { if (baseTeams.size) { rebuild(); store.emit('teams'); } });

// Resolves when the data is merged. Views await this before drawing.
// Judges' view: load the team's published snapshot (sheets, team edits, pick list, plans) into
// memory before any page draws. Export it from More > Data on a team phone and commit it.
async function loadSnapshot() {
  if (!store.JUDGE) return;
  try {
    const snap = await getJSON('data/judge-snapshot.json');
    store.mergeRemoteEntries(snap.entries || []);
    store.mergeRemoteTeamEdits(Object.values(snap.teamEdits || {}));
    if (snap.picklist) store.mergeRemotePicklist(snap.picklist);
    store.mergeRemotePlans(Object.values(snap.plans || {}));
    if (snap.generated) snapshotInfo = { generated: snap.generated, sheets: (snap.entries || []).length };
  } catch (e) { /* no snapshot published yet: notebook data only */ }
}
export let snapshotInfo = null;

export const ready = load().then(async t => { await loadSnapshot(); return t; }).catch(err => { console.error('Could not load team data', err); return []; });

// Sheets filled in from match videos ship with the app (see docs/VIDEO-SCOUTING.md).
getJSON('data/video-sheets.json').then(d => mergeBundled(d.sheets)).catch(() => { /* file optional */ });

export const us = () => teams.find(t => t.us) || null;
export const atNationals = () => teams.filter(t => t.nationals !== false);

// Middle value of every season average we know. Stands in for teams with no average.
export const fieldMedian = () => median(teams.filter(t => !t.us).map(t => t.avg)) ?? 60;

// Middle value of every team's OPR. Stands in for teams with no OPR and no season average.
export const fieldMedianOpr = () => median(teams.filter(t => !t.us).map(t => t.opr)) ?? oprData?.average ?? 28;

export const skillsTotal = t => t.skills?.total ?? null;
export const progSkill = t => t.skills?.prog ?? 0;
