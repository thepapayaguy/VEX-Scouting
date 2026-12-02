// Service worker: everything from our own site is fetched fresh when online and
// falls back to the last saved copy offline, so a new deploy reaches phones on the
// next load and the app still opens with no signal. Fonts are cache-first.
// Firebase and VEX Events requests are never cached.
// Bumping VERSION clears old caches (worth doing after big changes, not required).
const VERSION = 'v10';
const SHELL = `scout-shell-${VERSION}`;
const DATA = `scout-data-${VERSION}`;
const FONTS = `scout-fonts-${VERSION}`;

const SHELL_FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/ui.js', 'js/install.js', 'js/util.js', 'js/icons.js', 'js/rubric.js', 'js/store.js', 'js/photos.js', 'js/data.js', 'js/edits.js', 'js/strategy.js',
  'js/charts.js', 'js/sync.js', 'js/vexevents.js', 'js/firebase-config.js',
  'js/views/home.js', 'js/views/onboarding.js', 'js/views/scout.js', 'js/views/teams.js', 'js/views/team.js', 'js/views/edit.js', 'js/views/match.js', 'js/views/picks.js', 'js/views/more.js', 'js/views/guide.js', 'js/views/judges.js',
  'icons/icon.svg', 'icons/icon-maskable.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'brand/mark.svg', 'brand/mark-on-light.svg',
  'data/teams.json', 'data/overrides.json', 'data/opr.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(SHELL_FILES.map(f => c.add(f).catch(() => null)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => ![SHELL, DATA, FONTS].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Fonts: answer from cache and refresh the cache in the background.
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const hit = await cache.match(req, { ignoreSearch: true });
  const refresh = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await refresh) || Response.error();
}

// Try the network first; use the last copy when offline.
async function networkFirst(req, name, key = req) {
  const cache = await caches.open(name);
  try {
    // 'no-cache' revalidates with GitHub Pages instead of trusting the browser's HTTP cache.
    // Navigation requests can't be copied with options, so rebuild those from the URL.
    const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache' }) : new Request(req, { cache: 'no-cache' });
    const res = await fetch(fresh);
    if (res && res.ok) cache.put(key, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(key, { ignoreSearch: true })) || Response.error();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never touch Firebase or VEX Events traffic: let the browser handle it directly.
  if (/(firestore|identitytoolkit|securetoken|firebase)[a-z.]*\.googleapis\.com|robotevents\.com|events\.vex\.com\/api|gstatic\.com\/firebasejs/.test(url.href)) return;
  if (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com') { e.respondWith(cacheFirst(req, FONTS)); return; }
  if (url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) { e.respondWith(networkFirst(req, DATA)); return; }
  // Page loads: fresh index.html when online, saved copy offline.
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, SHELL, 'index.html')); return; }
  e.respondWith(networkFirst(req, SHELL));
});
