// VEX Events API v2 client. Needs a personal API key (More page). Responses are
// cached in localStorage so the match list still shows with no signal.
import { getSettings } from './store.js';

const BASE = 'https://events.vex.com/api/v2';
const CACHE = 'scout69153C.re.';

// Fetch JSON with the bearer key; turn failures into messages a student can act on.
async function api(path) {
  const key = getSettings().reKey;
  if (!key) throw new Error('Add your VEX Events API key on the More page.');
  let res;
  try {
    res = await fetch(BASE + path, { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
  } catch (e) {
    throw new Error('Could not reach VEX Events. Check your signal and try again.');
  }
  if (res.status === 401 || res.status === 403) throw new Error('VEX Events rejected the API key. Check it on the More page.');
  if (res.status === 429) throw new Error('VEX Events says too many requests. Wait a minute and try again.');
  if (!res.ok) throw new Error('VEX Events returned an error (' + res.status + ').');
  return res.json();
}

export function cacheSet(k, v) { try { localStorage.setItem(CACHE + k, JSON.stringify({ at: Date.now(), v })); } catch (e) { /* ignore */ } }
export function cacheGet(k) { try { return JSON.parse(localStorage.getItem(CACHE + k)); } catch (e) { return null; } }

// Events matching a name. The API cannot filter by name, so search our own team's
// events (every event we are registered for), newest first. A SKU works too.
export async function searchEvents(name, ourNumber = '69153C') {
  const q = name.trim();
  if (/^RE-|^VE-/i.test(q)) {
    const e = await getEvent(q);
    return [{ id: e.id, sku: e.sku, name: e.name, start: e.start, city: e.city }];
  }
  const id = await ourTeamId(ourNumber);
  const res = await api(`/teams/${id}/events?per_page=100`);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (res.data || [])
    .filter(e => words.every(w => (e.name + ' ' + e.sku).toLowerCase().includes(w)))
    .sort((a, b) => (b.start || '').localeCompare(a.start || ''))
    .map(e => ({ id: e.id, sku: e.sku, name: e.name, start: e.start, city: e.location?.city }));
}

// One event by SKU: its id and divisions.
export async function getEvent(sku) {
  const res = await api('/events?sku%5B%5D=' + encodeURIComponent(sku.trim().toUpperCase()));
  const e = (res.data || [])[0];
  if (!e) throw new Error('No event found with SKU ' + sku + '.');
  return { id: e.id, sku: e.sku, name: e.name, start: e.start, city: e.location?.city, divisions: (e.divisions || []).map(d => ({ id: d.id, name: d.name })) };
}

// A team's VEX Events id from its number (matches filter on id, not number).
export async function findTeam(number) {
  const res = await api('/teams?number%5B%5D=' + encodeURIComponent(number) + '&program%5B%5D=1');
  const t = (res.data || [])[0] || (await api('/teams?number%5B%5D=' + encodeURIComponent(number))).data?.[0];
  if (!t) throw new Error('VEX Events has no team ' + number + '.');
  return { id: t.id, number: t.number, name: t.team_name };
}

// Short match label: Q12, SF1-2, F1.
export function shortName(m) {
  const code = { 1: 'P', 2: 'Q', 3: 'QF', 4: 'SF', 5: 'F', 6: 'R16' }[m.round];
  if (!code) return m.name || 'Match';
  return m.round === 1 || m.round === 2 ? code + m.matchnum : `${code}${m.instance}-${m.matchnum}`;
}

// Our matches at an event division, cleaned into { name, elim, scheduled, red:[], blue:[], redScore, blueScore }.
export async function ourMatches(eventId, divisionId, teamId) {
  const ck = `matches.${eventId}.${divisionId}.${teamId}`;
  try {
    const res = await api(`/events/${eventId}/divisions/${divisionId}/matches?team%5B%5D=${teamId}&per_page=250`);
    const list = (res.data || []).map(m => {
      const side = c => (m.alliances || []).find(a => a.color === c);
      const nums = a => (a?.teams || []).map(t => t.team?.name).filter(Boolean).slice(0, 2); // team.name is the number
      return { id: m.id, name: shortName(m), elim: m.round >= 3, scheduled: m.scheduled || m.started || null,
        red: nums(side('red')), blue: nums(side('blue')), redScore: side('red')?.score, blueScore: side('blue')?.score };
    }).sort((a, b) => (a.scheduled || '').localeCompare(b.scheduled || ''));
    cacheSet(ck, list);
    return { list, cached: false };
  } catch (err) {
    const c = cacheGet(ck);
    if (c) return { list: c.v, cached: true, at: c.at, error: err.message };
    throw err;
  }
}

// Our team's VEX Events id, remembered so we only look it up once.
export async function ourTeamId(number) {
  const c = cacheGet('team.' + number);
  if (c?.v) return c.v;
  const t = await findTeam(number);
  cacheSet('team.' + number, t.id);
  return t.id;
}

// Our matches across every division of the event (Nationals can have several).
export async function ourMatchesAll(eventId, divisions, teamId) {
  let all = [], cached = false, error = '', at = null;
  for (const d of divisions) {
    const r = await ourMatches(eventId, d.id, teamId);
    all = all.concat(r.list);
    if (r.cached) { cached = true; error = r.error; at = r.at; }
  }
  all.sort((a, b) => (a.scheduled || '').localeCompare(b.scheduled || ''));
  return { list: all, cached, error, at };
}
