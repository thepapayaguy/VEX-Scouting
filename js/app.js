// App shell: hash router, navigation, theme, sync status pill, service worker.
import * as store from './store.js';
import * as data from './data.js';
import * as sync from './sync.js';
import { loadPhotos } from './photos.js';
import { icon } from './icons.js';
import { esc, $, $$ } from './util.js';

const NAV = [
  { id: 'scout', label: 'Scout', icon: 'scout' },
  { id: 'teams', label: 'Teams', icon: 'teams' },
  { id: 'match', label: 'Match', icon: 'match' },
  { id: 'picks', label: 'Picks', icon: 'picks' },
  { id: 'more', label: 'More', icon: 'more' },
];
// Views load on demand so the first screen appears quickly.
const VIEWS = {
  scout: () => import('./views/scout.js'),
  teams: () => import('./views/teams.js'),
  team: () => import('./views/team.js'),
  match: () => import('./views/match.js'),
  picks: () => import('./views/picks.js'),
  more: () => import('./views/more.js'),
  guide: () => import('./views/guide.js'),
};
const NAV_FOR = { team: 'teams', guide: 'more' }; // which tab is lit for sub-pages
const TITLES = { scout: 'Scout', teams: 'Teams', team: 'Team', match: 'Match planner', picks: 'Pick list', more: 'More', guide: 'Rubric guide' };

const root = $('#view');
let cleanup = null;
let token = 0;

// ---- navigation ----
function drawNav() {
  $('#nav').innerHTML = `<div class="nav-brand"><strong>69153C</strong><span>Scouting</span><small>VEX V5 Override</small></div>` +
    NAV.map(n => `<a class="nav-item" href="#/${n.id}" data-nav="${n.id}">${icon(n.icon)}<span>${n.label}</span></a>`).join('');
}

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const name = VIEWS[parts[0]] ? parts[0] : 'scout';
  return { name, args: parts.slice(1) };
}

async function route() {
  const { name, args } = parseHash();
  const my = ++token;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const active = NAV_FOR[name] || name;
  $$('.nav-item').forEach(a => {
    if (a.dataset.nav === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.title = (name === 'scout' ? '' : TITLES[name] + ' · ') + '69153C Scouting';
  root.innerHTML = '<p class="muted pad">Loading…</p>';
  try {
    const [mod] = await Promise.all([VIEWS[name](), data.ready]);
    if (my !== token) return; // user navigated away while loading
    // Each route gets a fresh host element, so its event listeners disappear with it.
    const host = document.createElement('div');
    root.replaceChildren(host);
    const result = await mod.render(host, args);
    if (my !== token) { if (result) result(); return; }
    cleanup = result || null;
    window.scrollTo(0, 0);
    root.focus({ preventScroll: true });
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="pad"><h1>Something went wrong</h1><p class="muted">This page could not be drawn: ${esc(err.message)}. Reload the page. Your saved sheets are not affected.</p></div>`;
  }
}

// ---- theme ----
function applyTheme() {
  const t = store.getSettings().theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else document.documentElement.removeAttribute('data-theme');
  // Browser bar colour follows the page background.
  requestAnimationFrame(() => { $('#themeColor')?.setAttribute('content', getComputedStyle(document.body).backgroundColor); });
}

// ---- sync status pill ----
function drawPill() {
  const s = sync.status(), p = $('#syncPill');
  const text = {
    off: 'Sync off', connecting: 'Connecting', synced: s.pending ? `Syncing · ${s.pending}` : 'Synced',
    offline: s.pending ? `Offline · ${s.pending} waiting` : 'Offline', error: 'Sync error',
  }[s.state] || 'Sync off';
  p.textContent = text;
  p.dataset.state = s.state;
  p.title = s.error || '';
}

// ---- start ----
drawNav();
applyTheme();
drawPill();
store.on('settings', applyTheme);
store.on('sync', drawPill);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
addEventListener('hashchange', route);
if (!location.hash) location.replace('#/scout');
route();
loadPhotos();
sync.init();

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker not registered', e)));
}
