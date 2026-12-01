// Local-first storage. Everything the app saves goes into localStorage first, so it
// works with no signal. sync.js listens to the "local:*" events and copies changes to
// Firebase when sync is on. Remote changes come back in through the merge* functions,
// which do not fire "local:*" events (so nothing is sent back out in a loop).
import { CSV_COLS } from './rubric.js';
import { mergeEditDocs, newerThan } from './edits.js';

// Keep the original entries key so sheets saved by the first version still load.
const KEY = {
  entries: 'scout69153C.entries',
  settings: 'scout69153C.settings',
  picklist: 'scout69153C.picklist',
  plans: 'scout69153C.plans',
  hidden: 'scout69153C.hiddenBundled',
  teamEdits: 'scout69153C.teamEdits',
};

// ---- tiny event emitter ----
const listeners = {};
export const on = (ev, fn) => { (listeners[ev] ||= new Set()).add(fn); return () => listeners[ev].delete(fn); };
export const emit = (ev, payload) => listeners[ev]?.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } });

// ---- judges' read-only view ----
// index.html sets html.judge before any module loads (link: #/judges). In that mode nothing is read
// from or written to the judge's browser storage, and every save function below returns early.
// The data shown comes from the committed snapshot (data/judge-snapshot.json, loaded in data.js).
export const JUDGE = typeof document !== 'undefined' && document.documentElement.classList.contains('judge');

// ---- safe localStorage ----
export let storageOK = true;
function read(key, fallback) {
  if (JUDGE) return fallback;
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch (e) { storageOK = false; return fallback; }
}
function write(key, value) {
  if (JUDGE) return true;
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch (e) { storageOK = false; return false; }
}

// ---------------- scouting sheets ----------------
let entries = read(KEY.entries, []);
if (!Array.isArray(entries)) entries = [];

export const getEntries = () => entries;
export const entriesFor = team => entries.filter(e => e.team === team);

// Save a sheet made on this phone. Returns false if the browser refused to store it.
export function addEntry(doc) {
  if (JUDGE) return false; // read-only judges' view
  entries.push(doc);
  const ok = write(KEY.entries, entries);
  emit('entries'); emit('local:entry', doc);
  return ok;
}

export function deleteEntry(id) {
  if (JUDGE) return false; // read-only judges' view
  const e = entries.find(x => x.id === id);
  entries = entries.filter(x => x.id !== id);
  write(KEY.entries, entries);
  // Sheets bundled with the app (data/video-sheets.json) come back on every load,
  // so remember that this phone deleted one and skip it from then on.
  if (e?.source === 'video') { hidden.add(id); write(KEY.hidden, [...hidden]); emit('entries'); return; }
  emit('entries'); emit('local:entryDelete', id);
}

// ---- sheets bundled with the app ----
// data/video-sheets.json holds sheets filled in from match videos. They are merged in
// like synced sheets (no sync traffic), corrected copies replace older ones, and any
// that this phone deleted stay hidden.
let hidden = new Set(read(KEY.hidden, []));
export function mergeBundled(list) {
  const keep = (Array.isArray(list) ? list : []).filter(e => e && e.id && !hidden.has(e.id)).map(e => ({ ...e, source: 'video' }));
  const ids = new Set(keep.map(e => e.id));
  // Drop bundled sheets that were removed from the file.
  const gone = entries.filter(e => e.source === 'video' && !ids.has(e.id)).map(e => e.id);
  mergeRemoteEntries(keep, gone);
}

// Remote sheets arrive here. Add new ids, replace changed ones, remove deleted ones.
// Local-only sheets are never removed by a merge.
export function mergeRemoteEntries(upserts, removedIds = []) {
  let changed = false;
  for (const e of upserts) {
    if (!e || !e.id || !e.team) continue;
    const i = entries.findIndex(x => x.id === e.id);
    if (i === -1) { entries.push({ ...e, mine: false }); changed = true; }
    else if (JSON.stringify({ ...entries[i], mine: 0 }) !== JSON.stringify({ ...e, mine: 0 })) { entries[i] = { ...e, mine: entries[i].mine }; changed = true; }
  }
  for (const id of removedIds) {
    const n = entries.length;
    entries = entries.filter(x => x.id !== id);
    if (entries.length !== n) changed = true;
  }
  if (changed) { write(KEY.entries, entries); emit('entries'); }
}

// ---- share codes (SCOUT1:<base64 of JSON>), same format as the first version ----
export function encodeCode(list) {
  const clean = list.map(({ mine, ...rest }) => rest);
  return 'SCOUT1:' + btoa(unescape(encodeURIComponent(JSON.stringify(clean))));
}

export function importCode(raw) {
  const blocks = String(raw).trim().match(/SCOUT1:[A-Za-z0-9+/=]+/g);
  if (!blocks) return { error: 'That does not look like a scouting code. It should start with SCOUT1:' };
  let added = 0, skipped = 0;
  try {
    for (const bk of blocks) {
      const list = JSON.parse(decodeURIComponent(escape(atob(bk.slice(7)))));
      for (const e of list) {
        if (!e || !e.id || !e.team) continue;
        if (entries.some(x => x.id === e.id)) { skipped++; continue; }
        const doc = { ...e, mine: false };
        entries.push(doc); added++;
        emit('local:entry', doc); // imported sheets are shared with the squad too
      }
    }
  } catch (e) { return { error: 'That code is damaged or incomplete. Ask your teammate to copy it again.' }; }
  write(KEY.entries, entries);
  emit('entries');
  return { added, skipped };
}

export function toCSV() {
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [CSV_COLS.join(',')].concat(entries.map(e => CSV_COLS.map(c => q(e[c])).join(','))).join('\n');
}

// ---------------- settings ----------------
const DEFAULTS = { theme: 'system', syncCode: '', scout: '', event: 'Nationals 2026', reKey: '', reSku: 'RE-V5RC-26-4589', // 2026 Australian Nationals (MS)
   reEventId: null, reDivisions: [], reEventName: '', ourTeam: '' };
let settings = { ...DEFAULTS, ...read(KEY.settings, {}) };
export const getSettings = () => settings;
export function setSettings(patch) {
  if (JUDGE) return false; // read-only judges' view
  settings = { ...settings, ...patch };
  write(KEY.settings, settings);
  emit('settings', settings);
}

// ---------------- pick list (alliance selection) ----------------
// { order:[team...], picked:[team...], dnp:[team...], notes:{team:text}, updatedAt:number }
let picklist = read(KEY.picklist, null);
export const getPicklist = () => picklist;
export function setPicklist(next) {
  if (JUDGE) return false; // read-only judges' view
  picklist = { ...next, updatedAt: Date.now() };
  write(KEY.picklist, picklist);
  emit('picklist'); emit('local:picklist', picklist);
}
// Remote list wins only if it is newer than ours.
export function mergeRemotePicklist(remote) {
  if (!remote || !Array.isArray(remote.order)) return false;
  if (picklist && (picklist.updatedAt || 0) >= (remote.updatedAt || 0)) return false;
  picklist = remote;
  write(KEY.picklist, picklist);
  emit('picklist');
  return true;
}

// ---------------- saved match plans ----------------
let plans = read(KEY.plans, {});
export const getPlans = () => plans;
export function savePlan(plan) {
  if (JUDGE) return false; // read-only judges' view
  plans[plan.key] = plan;
  write(KEY.plans, plans);
  emit('plans'); emit('local:plan', plan);
}
export function deletePlan(key) {
  if (JUDGE) return false; // read-only judges' view
  delete plans[key];
  write(KEY.plans, plans);
  emit('plans'); emit('local:planDelete', key);
}
export function mergeRemotePlans(upserts, removedKeys = []) {
  let changed = false;
  for (const p of upserts) {
    if (!p || !p.key) continue;
    if (!plans[p.key] || (plans[p.key].savedAt || 0) < (p.savedAt || 0)) { plans[p.key] = p; changed = true; }
  }
  for (const k of removedKeys) if (plans[k]) { delete plans[k]; changed = true; }
  if (changed) { write(KEY.plans, plans); emit('plans'); }
}

// ---------------- team edits ----------------
// One document per team number (see edits.js). Edits made here are saved on this phone first;
// sync.js copies the changed fields to Firebase and merges teammates' edits back in.
let teamEdits = read(KEY.teamEdits, {});
if (!teamEdits || typeof teamEdits !== 'object' || Array.isArray(teamEdits)) teamEdits = {};
export const getTeamEdits = () => teamEdits;
export const getTeamEdit = number => teamEdits[number] || null;

// `delta` holds only the fields just changed. It is merged into what is saved, and the delta
// itself is what gets sent to Firebase.
export function saveTeamEdit(delta) {
  if (JUDGE) return false; // read-only judges' view
  if (!delta?.number) return false;
  teamEdits[delta.number] = mergeEditDocs(teamEdits[delta.number], delta);
  const ok = write(KEY.teamEdits, teamEdits);
  emit('teamEdits'); emit('local:teamEdit', delta);
  return ok;
}

// Remote documents arrive here. Per-field latest wins; nothing is sent back out from here.
export function mergeRemoteTeamEdits(list) {
  let changed = false;
  for (const doc of list) {
    if (!doc || !doc.number) continue;
    const merged = mergeEditDocs(teamEdits[doc.number], doc);
    if (JSON.stringify(merged) !== JSON.stringify(teamEdits[doc.number])) { teamEdits[doc.number] = merged; changed = true; }
  }
  if (changed) { write(KEY.teamEdits, teamEdits); emit('teamEdits'); }
  return changed;
}
// What this phone has that `remote` (a doc or null) lacks or has older. For sync.js.
export const teamEditNewerThan = (number, remote) => newerThan(teamEdits[number], remote);
