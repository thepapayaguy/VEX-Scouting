// Optional Firebase sync (Firestore, anonymous sign-in). Local-first: every save is
// written to this phone first (store.js) and then copied here. If the config is
// missing, the sync code is empty, or the Firebase scripts cannot load (offline),
// nothing breaks and the app just keeps working locally.
//
// Firestore layout (all under one team sync code):
//   squads/{code}/entries/{id}      one scouting sheet
//   squads/{code}/state/picklist    the alliance pick list
//   squads/{code}/plans/{key}       saved match plans
//   squads/{code}/photos/{team}     robot photo as a small JPEG data URL
import * as store from './store.js';
import * as photos from './photos.js';
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

let fb = null;          // { fs, db } once connected
let code = '';
let state = 'off';      // off | connecting | synced | offline | error
let inflight = 0;       // writes waiting for the server to confirm
let lastError = '';
let unsubs = [];
let starting = null;

export const isConfigured = () => !!firebaseConfig;
export const status = () => ({ state, pending: inflight, error: lastError, code });

function setState(s, err = '') { state = s; lastError = err; store.emit('sync', status()); }

// Start or restart sync using the saved sync code. Safe to call any time.
export async function init() {
  const wanted = (store.getSettings().syncCode || '').trim();
  if (!firebaseConfig || !wanted) { stop(); setState('off'); return; }
  if (wanted === code && fb) return;
  if (starting) return starting;
  starting = connect(wanted).finally(() => { starting = null; });
  return starting;
}

function stop() {
  unsubs.forEach(u => { try { u(); } catch (e) { /* ignore */ } });
  unsubs = []; fb = null; code = '';
}

async function connect(wanted) {
  stop();
  setState('connecting');
  try {
    // Dynamic import: nothing is requested until sync is configured and turned on.
    const [app, auth, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
    const a = app.initializeApp(firebaseConfig);
    await auth.signInAnonymously(auth.getAuth(a));
    let db;
    try { db = fs.initializeFirestore(a, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch (e) { db = fs.getFirestore(a); } // already initialised or cache unsupported
    fb = { fs, db }; code = wanted;
    listen();
    pushAll();
    setState(navigator.onLine ? 'synced' : 'offline');
  } catch (e) {
    console.warn('Sync could not start', e);
    fb = null;
    setState(navigator.onLine ? 'error' : 'offline', friendlyError(e));
  }
}

const friendlyError = e => /permission|insufficient/i.test(e?.message || '') ? 'Firebase rules refused the request. Check the rules in docs/SETUP.md.'
  : /api-key|auth\//i.test(e?.message || '') ? 'Firebase sign-in failed. Check the config and that Anonymous sign-in is enabled.'
  : 'Could not reach Firebase. Sync will retry when you are online.';

const col = name => fb.fs.collection(fb.db, 'squads', code, name);
const docRef = (name, id) => fb.fs.doc(fb.db, 'squads', code, name, id);
const safeId = s => String(s).replace(/[\/\\#?\[\]]/g, '-');

// Start listening to the squad's data. Remote changes are merged into the local store.
function listen() {
  const { fs } = fb;
  const onErr = e => { console.warn('Sync listener error', e); setState(navigator.onLine ? 'error' : 'offline', friendlyError(e)); };

  unsubs.push(fs.onSnapshot(col('entries'), snap => {
    const up = [], gone = [];
    snap.docChanges().forEach(ch => { if (ch.type === 'removed') gone.push(ch.doc.id); else up.push({ ...ch.doc.data(), id: ch.doc.id }); });
    store.mergeRemoteEntries(up, gone);
    if (!snap.metadata.fromCache && state !== 'synced') setState('synced');
  }, onErr));

  unsubs.push(fs.onSnapshot(docRef('state', 'picklist'), snap => {
    if (snap.exists()) store.mergeRemotePicklist(snap.data());
  }, onErr));

  unsubs.push(fs.onSnapshot(col('plans'), snap => {
    const up = [], gone = [];
    snap.docChanges().forEach(ch => { if (ch.type === 'removed') gone.push(ch.doc.id); else up.push(ch.doc.data()); });
    store.mergeRemotePlans(up, gone.map(id => id));
  }, onErr));

  unsubs.push(fs.onSnapshot(col('photos'), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') return;
      const d = ch.doc.data();
      if (d?.team && d?.data) photos.setPhoto(d.team, d.data, { local: false });
    });
  }, onErr));
}

// Wrap a write so the status pill can count writes the server has not confirmed yet.
// While offline the promise stays pending (Firestore queues it), which is what we want to show.
function track(promise) {
  inflight++; store.emit('sync', status());
  Promise.resolve(promise).then(() => { if (state !== 'error') setState(navigator.onLine ? 'synced' : state); })
    .catch(e => { console.warn('Sync write failed', e); setState('error', friendlyError(e)); })
    .finally(() => { inflight = Math.max(0, inflight - 1); store.emit('sync', status()); });
}

const clean = o => JSON.parse(JSON.stringify(o)); // Firestore rejects undefined

function pushEntry(e) { if (fb) try { const { mine, ...rest } = e; track(fb.fs.setDoc(docRef('entries', e.id), clean(rest))); } catch (err) { console.warn(err); } }
function pushPlan(p) { if (fb) try { track(fb.fs.setDoc(docRef('plans', safeId(p.key)), clean(p))); } catch (err) { console.warn(err); } }
function pushPicklist(p) { if (fb) try { track(fb.fs.setDoc(docRef('state', 'picklist'), clean(p))); } catch (err) { console.warn(err); } }
function pushPhoto(team, data) { if (fb) try { track(fb.fs.setDoc(docRef('photos', safeId(team)), { team, data, at: Date.now() })); } catch (err) { console.warn(err); } }

// Send everything on this phone (idempotent). Used on connect and by "Sync now".
export function pushAll() {
  if (!fb) return;
  store.getEntries().forEach(pushEntry);
  Object.values(store.getPlans()).forEach(pushPlan);
  const pl = store.getPicklist();
  if (pl) pushPicklist(pl);
}

export async function syncNow() {
  if (!firebaseConfig) return 'Firebase is not set up yet. See docs/SETUP.md.';
  if (!store.getSettings().syncCode) return 'Enter a sync code first.';
  await init();
  if (!fb) return lastError || 'Sync is not connected.';
  pushAll();
  return 'Sync started.';
}

// Local changes (from store.js / photos.js) are copied up as they happen.
store.on('local:entry', pushEntry);
store.on('local:entryDelete', id => { if (fb) try { track(fb.fs.deleteDoc(docRef('entries', id))); } catch (e) { console.warn(e); } });
store.on('local:plan', pushPlan);
store.on('local:planDelete', key => { if (fb) try { track(fb.fs.deleteDoc(docRef('plans', safeId(key)))); } catch (e) { console.warn(e); } });
store.on('local:picklist', pushPicklist);
store.on('local:photo', ({ team, data }) => pushPhoto(team, data));
store.on('settings', () => init());
addEventListener('online', () => { if (fb) setState('synced'); else init(); });
addEventListener('offline', () => { if (fb) setState('offline'); });
