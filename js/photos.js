// Robot photos added on a phone. Stored in IndexedDB (localStorage is too small for
// images) as resized JPEG data URLs, and shared through sync.js when sync is on.
import { emit } from './store.js';

const DB = 'scout69153C', STORE = 'photos';
let dbp;

function open() {
  dbp ||= new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('no indexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(r && r.result);
    t.onerror = () => reject(t.error);
  });
};

// In-memory copy so views can read photos without waiting.
const cache = {};
export const photoFor = team => cache[team] || null;

export async function loadPhotos() {
  try {
    const db = await open();
    await new Promise(resolve => {
      const req = db.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (c) { cache[c.key] = c.value; c.continue(); } else resolve();
      };
      req.onerror = () => resolve();
    });
  } catch (e) { /* private window: photos just are not remembered */ }
  emit('photos');
}

// Store a photo. local = true means "added on this phone", so sync should upload it.
export async function setPhoto(team, dataUrl, { local = true } = {}) {
  if (document.documentElement.classList.contains('judge')) return false; // read-only judges' view
  cache[team] = dataUrl;
  try { await tx('readwrite', s => s.put(dataUrl, team)); } catch (e) { /* keep the in-memory copy */ }
  emit('photos');
  if (local) emit('local:photo', { team, data: dataUrl });
}

export async function removePhoto(team) {
  delete cache[team];
  try { await tx('readwrite', s => s.delete(team)); } catch (e) { /* ignore */ }
  emit('photos');
}

// Resize a picked/captured image to max 1024px JPEG, quality 0.75 (lower if still large).
export function resizeImage(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      // Firestore documents are limited to 1 MB, so keep the data URL under ~700 KB.
      while (out.length > 700 * 1024 && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image.')); };
    img.src = url;
  });
}
