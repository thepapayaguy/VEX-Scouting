// Service worker: the app shell loads from cache (so it opens with no signal);
// team data is fetched fresh when online and falls back to the cache offline.
// Firebase and RobotEvents requests are never cached.
// Bump VERSION whenever you change a file, so phones pick up the new copy.
const VERSION = 'v4';
const SHELL = `scout-shell-${VERSION}`;
const DATA = `scout-data-${VERSION}`;
const FONTS = `scout-fonts-${VERSION}`;

const SHELL_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/icons.js', 'js/rubric.js', 'js/store.js', 'js/photos.js', 'js/data.js', 'js/strategy.js',
  'js/charts.js', 'js/sync.js', 'js/robotevents.js', 'js/firebase-config.js',
  'js/views/scout.js', 'js/views/teams.js', 'js/views/team.js', 'js/views/match.js', 'js/views/picks.js', 'js/views/more.js', 'js/views/guide.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'data/teams.json', 'data/overrides.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(SHELL_FILES.map(f => c.add(f).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, DATA, FONTS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Answer from cache and refresh the cache in the background.
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  const refresh = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await refresh) || Response.error();
}

// Try the network first; use the last copy when offline.
async function networkFirst(req) {
  const cache = await caches.open(DATA);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req)) || Response.error();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never touch Firebase or RobotEvents traffic: let the browser handle it directly.
  if (/(firestore|identitytoolkit|securetoken|firebase)[a-z.]*\.googleapis\.com|robotevents\.com|gstatic\.com\/firebasejs/.test(url.href)) return;
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req, FONTS)); return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) { e.respondWith(networkFirst(req)); return; }
  if (req.mode === 'navigate') { e.respondWith(cacheFirst(new Request('index.html'), SHELL).then(r => r)); return; }
  e.respondWith(cacheFirst(req, SHELL));
});
