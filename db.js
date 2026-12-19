// Private on-device library (IndexedDB).
// Songs live inside the app's own storage – they do not appear in the phone's
// gallery, Music folder or file manager, and can only be played inside Fast Play.

const DB_NAME = 'fastplay';
const DB_VER = 2;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) {
        const s = db.createObjectStore('tracks', { keyPath: 'key' });
        s.createIndex('owner', 'owner');
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'key' });
      // folders the user allowed Fast Play to read (phone music)
      if (!db.objectStoreNames.contains('folders')) {
        const f = db.createObjectStore('folders', { keyPath: 'key' });
        f.createIndex('owner', 'owner');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(stores, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    let result;
    Promise.resolve(fn(t)).then(r => { result = r; }).catch(reject);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage transaction aborted'));
  }));
}

const wrap = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const keyOf = (owner, id) => owner + '|' + id;

export async function listTracks(owner) {
  return tx(['tracks'], 'readonly', t => wrap(t.objectStore('tracks').index('owner').getAll(owner)));
}

export async function getTrack(key) {
  return tx(['tracks'], 'readonly', t => wrap(t.objectStore('tracks').get(key)));
}

export async function getBlob(key) {
  const row = await tx(['blobs'], 'readonly', t => wrap(t.objectStore('blobs').get(key)));
  return row ? row.blob : null;
}

export async function addTrack(meta, blob) {
  const rec = { trashedAt: null, ...meta, key: keyOf(meta.owner, meta.id) };
  await tx(['tracks', 'blobs'], 'readwrite', t => {
    t.objectStore('tracks').put(rec);
    t.objectStore('blobs').put({ key: rec.key, blob });
  });
  return rec;
}

// A song that stays where it is on the phone: we keep only a handle to it, not a copy
export async function addTrackRef(meta) {
  const rec = { trashedAt: null, ...meta, key: keyOf(meta.owner, meta.id) };
  await tx(['tracks'], 'readwrite', t => { t.objectStore('tracks').put(rec); });
  return rec;
}
export async function addTrackRefs(list) {
  await tx(['tracks'], 'readwrite', t => { for (const m of list) t.objectStore('tracks').put({ trashedAt: null, ...m, key: keyOf(m.owner, m.id) }); });
}
export async function deleteTracks(keys) {
  await tx(['tracks', 'blobs'], 'readwrite', t => { for (const k of keys) { t.objectStore('tracks').delete(k); t.objectStore('blobs').delete(k); } });
}

export async function listFolders(owner) {
  return tx(['folders'], 'readonly', t => wrap(t.objectStore('folders').index('owner').getAll(owner)));
}
export async function saveFolder(rec) {
  await tx(['folders'], 'readwrite', t => { t.objectStore('folders').put(rec); });
  return rec;
}
export async function deleteFolder(key) {
  await tx(['folders'], 'readwrite', t => { t.objectStore('folders').delete(key); });
}
export async function deleteFolders(owner) {
  for (const f of await listFolders(owner)) await deleteFolder(f.key);
}

export async function updateTrack(key, patch) {
  return tx(['tracks'], 'readwrite', async t => {
    const store = t.objectStore('tracks');
    const cur = await wrap(store.get(key));
    if (!cur) return null;
    const next = { ...cur, ...patch };
    store.put(next);
    return next;
  });
}

export async function deleteTrack(key) {
  return tx(['tracks', 'blobs'], 'readwrite', t => {
    t.objectStore('tracks').delete(key);
    t.objectStore('blobs').delete(key);
  });
}

export async function deleteOwner(owner) {
  const all = await listTracks(owner);
  for (const t of all) await deleteTrack(t.key);
  return all.length;
}

export async function sha256(blob) {
  try {
    const buf = await blob.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}

export function probeDuration(blob) {
  return new Promise(resolve => {
    const a = new Audio();
    const url = URL.createObjectURL(blob);
    const done = v => { URL.revokeObjectURL(url); resolve(v); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? a.duration : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 6000);
    a.src = url;
  });
}

export async function requestPersistence() {
  try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch {}
  return false;
}

export async function usage() {
  try { return await navigator.storage.estimate(); } catch { return null; }
}
