// App shell: hash router, navigation, theme, sync status pill, splash, welcome screen, service worker.
import * as store from './store.js';
import * as data from './data.js';
import * as sync from './sync.js';
import './install.js'; // starts listening for the browser's "install app" offer right away
import { loadPhotos } from './photos.js';
import { icon } from './icons.js';
import { esc, $, $$, prefersReducedMotion } from './util.js';
import { markSVG, pageSkeleton, vibrate } from './ui.js';

// The five tabs. Settings (More) is the gear on phones and sits at the bottom of the sidebar on wide screens.
const JUDGE = store.JUDGE; // read-only judges' view (see store.js)
const NAV = JUDGE ? [
  { id: 'judges', label: 'About', icon: 'info' },
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'teams', label: 'Teams', icon: 'teams' },
  { id: 'match', label: 'Match', icon: 'match' },
  { id: 'picks', label: 'Picks', icon: 'picks' },
] : [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'scout', label: 'Scout', icon: 'scout' },
  { id: 'teams', label: 'Teams', icon: 'teams' },
  { id: 'match', label: 'Match', icon: 'match' },
  { id: 'picks', label: 'Picks', icon: 'picks' },
];
// Views load on demand so the first screen appears quickly.
const VIEWS = {
  home: () => import('./views/home.js'),
  scout: () => import('./views/scout.js'),
  teams: () => import('./views/teams.js'),
  team: () => import('./views/team.js'),
  match: () => import('./views/match.js'),
  picks: () => import('./views/picks.js'),
  more: () => import('./views/more.js'),
  guide: () => import('./views/guide.js'),
  judges: () => import('./views/judges.js'),
};
// Pages a judge cannot open: they only exist to change data.
const JUDGE_BLOCKED = new Set(['scout', 'more']);
const NAV_FOR = { team: 'teams', guide: 'more' }; // which tab is lit for sub-pages
const TITLES = { home: 'Home', scout: 'Scout', teams: 'Teams', team: 'Team', match: 'Match planner', picks: 'Pick list', more: 'More', guide: 'Rubric guide', judges: 'For judges' };
const PRODUCT = 'Braced Scouting';

const root = $('#view');
let cleanup = null;
let token = 0;
let firstRoute = true;

// ---- navigation ----
function drawNav() {
  const item = n => `<a class="nav-item" href="#/${n.id}" data-nav="${n.id}"><span class="nav-ic">${icon(n.icon, 22)}</span><span class="nav-label">${n.label}</span></a>`;
  $('#nav').innerHTML =
    `<div class="nav-brand">${markSVG('')}<div><div class="nav-word">Braced</div><div class="nav-sub">69153C · Scouting</div></div></div>` +
    NAV.map(item).join('') +
    (JUDGE
      ? `<div class="nav-foot"><p class="nav-note">Read-only view for judges</p><button class="pill" type="button" data-judge-exit>Exit judges' view</button></div>`
      : `<div class="nav-foot">${item({ id: 'more', label: 'More', icon: 'gear' })}<a class="pill" data-sync href="#/more" aria-live="polite">Sync off</a></div>`);
  $('#topGear').innerHTML = icon('gear', 22);
}

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  let name = VIEWS[parts[0]] ? parts[0] : (JUDGE ? 'judges' : 'home');
  let args = parts.slice(1);
  // Judges: no scouting, settings, editing or adding teams.
  if (JUDGE && (JUDGE_BLOCKED.has(name) || (name === 'team' && (args[0] === 'new' || args[1] === 'edit')))) { name = 'judges'; args = []; }
  if (!JUDGE && name === 'judges') name = 'home';
  return { name, args };
}

// Swap the page body. Browsers with the View Transitions API crossfade and slide it;
// others get a short CSS enter animation on the new page element.
async function swapPage(draw) {
  const html = document.documentElement;
  if (!firstRoute && document.startViewTransition && !prefersReducedMotion()) {
    html.classList.add('vt-active'); // names #view for the transition (see app.css)
    const t = document.startViewTransition(() => draw(false));
    t.finished.catch(() => {}).then(() => html.classList.remove('vt-active'));
    await t.updateCallbackDone;
    return;
  }
  await draw(!firstRoute && !prefersReducedMotion());
}

async function route() {
  const { name, args } = parseHash();
  const my = ++token;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  const active = NAV_FOR[name] || name;
  $$('[data-nav]').forEach(a => {
    if (a.dataset.nav === active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (active === 'more') $('#topGear').setAttribute('aria-current', 'page');
  else $('#topGear').removeAttribute('aria-current');
  $('#topTitle').textContent = TITLES[name];
  document.title = (name === 'home' ? '' : TITLES[name] + ' · ') + PRODUCT;
  // Only show the skeleton if loading takes a moment, so quick pages do not flash it.
  const skel = setTimeout(() => { if (my === token && !firstRoute) root.innerHTML = pageSkeleton(); }, 150);
  try {
    const [mod] = await Promise.all([VIEWS[name](), data.ready]);
    clearTimeout(skel);
    if (my !== token) return; // user navigated away while loading
    await swapPage(async animateIn => {
      if (my !== token) return;
      // Each route gets a fresh host element, so its event listeners disappear with it.
      const host = document.createElement('div');
      if (animateIn) host.classList.add('view-enter');
      root.replaceChildren(host);
      const result = await mod.render(host, args);
      if (my !== token) { if (result) result(); return; }
      cleanup = result || null;
      window.scrollTo(0, 0);
      root.focus({ preventScroll: true });
    });
  } catch (err) {
    clearTimeout(skel);
    console.error(err);
    root.innerHTML = `<div class="pad"><h1>Something went wrong</h1><p class="muted">This page could not be drawn: ${esc(err.message)}. Reload the page. Your saved sheets are not affected.</p></div>`;
  }
  if (firstRoute && my === token) { firstRoute = false; await firstRouteDone(); }
}

// ---- splash and welcome ----
// The splash is plain markup in index.html. Once the first page is drawn we let the intro
// finish (full animation) or fade straight away (repeat loads), then take it out of the page.
function hideSplash() {
  const sp = $('#splash');
  if (!sp) return;
  const quick = sp.classList.contains('quick') || prefersReducedMotion();
  const wait = quick ? 0 : Math.max(0, 850 - performance.now()); // performance.now() = time since page start
  setTimeout(() => { sp.classList.add('leave'); setTimeout(() => sp.remove(), 450); }, wait);
}

async function firstRouteDone() {
  if (JUDGE) { hideSplash(); return; } // judges skip the welcome screen
  try {
    const ob = await import('./views/onboarding.js');
    if (ob.shouldShow()) ob.open(); // opens under the splash, so the splash fades into it
  } catch (e) { console.error(e); }
  hideSplash();
}

// ---- theme ----
function applyTheme() {
  const t = store.getSettings().theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else document.documentElement.removeAttribute('data-theme');
}

// ---- sync status pill (one in the app bar, one in the sidebar) ----
function drawPill() {
  const s = sync.status();
  const text = {
    off: 'Sync off', connecting: 'Connecting', synced: s.pending ? `Syncing · ${s.pending}` : 'Synced',
    offline: s.pending ? `Offline · ${s.pending} waiting` : 'Offline', error: 'Sync error',
  }[s.state] || 'Sync off';
  $$('[data-sync]').forEach(p => { p.textContent = text; p.dataset.state = s.state; p.title = s.error || ''; });
}

// ---- judges' view banner and exit ----
function setupJudge() {
  const bar = document.createElement('div');
  bar.className = 'judge-bar';
  bar.innerHTML = `<span><b>Judges' view</b> · read-only. Nothing here can be changed or saved.</span><button type="button" data-judge-exit>Exit</button>`;
  $('.main').prepend(bar);
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-judge-exit]')) return;
    try { sessionStorage.removeItem('braced.judge'); } catch (er) { /* ignore */ }
    location.replace(location.pathname + '#/home');
    location.reload();
  });
}

// ---- start ----
if (JUDGE) setupJudge();
drawNav();
applyTheme();
drawPill();
store.on('settings', applyTheme);
store.on('sync', drawPill);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
addEventListener('hashchange', route);
// Short buzz on primary buttons where the browser allows it.
document.addEventListener('click', e => { if (e.target.closest('.btn.primary, [data-haptic]')) vibrate(10); });
if (!location.hash) location.replace(JUDGE ? '#/judges' : '#/home');
route();
loadPhotos();
if (!JUDGE) sync.init(); // judges never connect to the team's Firebase

if ('serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service worker not registered', e)));
}
