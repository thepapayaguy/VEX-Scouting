// Team data. data/teams.json is generated from the engineering notebook;
// data/overrides.json is edited by hand (our own team, play style, risks, photos).
// load() merges the two by team number so the rest of the app sees one list.
import { median, normTeam } from './util.js';
import { mergeBundled } from './store.js';

export const RATING_LABEL = { competitor: 'Competitor', good: 'Good', mid: 'Mid', bad: 'Weak', poor: 'Poor' };
export const RATING_RANK = { competitor: 5, good: 4, mid: 3, bad: 2, poor: 1 }; // 5-step meter
export const RISK_LABEL = { foul: 'Foul risk', tip: 'Tips over', breakdown: 'Breaks down', inconsistent: 'Inconsistent', noAuton: 'No auton' };
export const FLAG_LABEL = { flattered: 'Record helped by partners', judgingRival: 'Judging rival' };
export const REGIONS = ['SA', 'NSW', 'VIC', 'WA'];

export let teams = [];
export let sections = {};
export let modified = '';
export let ourNumber = '';
export let photoMap = {};
const byNum = new Map();

export const getTeam = n => byNum.get(normTeam(n)) || null;
export const nameOf = n => getTeam(n)?.name || '';

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}

async function load() {
  const [base, ov] = await Promise.all([getJSON('data/teams.json'), getJSON('data/overrides.json').catch(() => ({ teams: {}, photos: {} }))]);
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
  teams = [...merged.values()];
  for (const t of teams) {
    t.us = t.number === ourNumber || !!t.us;
    if (t.skills && !Object.keys(t.skills).length) t.skills = null;
    byNum.set(t.number, t);
  }
  return teams;
}

// Resolves when the data is merged. Views await this before drawing.
export const ready = load().catch(err => { console.error('Could not load team data', err); return []; });

// Sheets filled in from match videos ship with the app (see docs/VIDEO-SCOUTING.md).
getJSON('data/video-sheets.json').then(d => mergeBundled(d.sheets)).catch(() => { /* file optional */ });

export const us = () => teams.find(t => t.us) || null;
export const atNationals = () => teams.filter(t => t.nationals !== false);

// Middle value of every season average we know. Stands in for teams with no average.
export const fieldMedian = () => median(teams.filter(t => !t.us).map(t => t.avg)) ?? 60;

export const skillsTotal = t => t.skills?.total ?? null;
export const progSkill = t => t.skills?.prog ?? 0;
