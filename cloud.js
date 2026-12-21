// Account + cloud layer.
//  • Firebase configured  → real Google / email accounts, cloud restore, shared catalog, admin login
//  • Firebase not set up  → DEMO MODE: local profile / guest, catalog + ad settings kept on this device

import { firebaseConfig, STORAGE_ENABLED } from './config.js';

export const isCloud = !!(firebaseConfig && firebaseConfig.apiKey && firebaseConfig.projectId);
// true only when Firebase is connected AND Storage has been switched on (paid Blaze plan)
export const storageOn = isCloud && STORAGE_ENABLED === true;

const V = '10.12.2';
const SDK = ['app', 'auth', 'firestore', ...(storageOn ? ['storage'] : [])].map(n => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}-compat.js`);

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};
export { LS };

let fb = null, auth = null, db = null, st = null, initP = null;

function loadScript(src) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
    document.head.appendChild(s);
  });
}

export function init() {
  if (!isCloud) return Promise.resolve(false);
  if (!initP) initP = (async () => {
    try {
      for (const s of SDK) await loadScript(s);   // sequential: app first
      fb = window.firebase;
      if (!fb.apps.length) fb.initializeApp(firebaseConfig);
      auth = fb.auth(); db = fb.firestore(); st = storageOn ? fb.storage() : null;
      try { await db.enablePersistence({ synchronizeTabs: true }); } catch {}
      try { await auth.getRedirectResult(); } catch {}
      return true;
    } catch (e) { console.warn('Cloud unavailable:', e.message); initP = null; return false; }
  })();
  return initP;
}

/* ───────── users ───────── */
export const cachedUser = () => LS.get('fp_user', null);
const setUser = u => { u ? LS.set('fp_user', u) : LS.del('fp_user'); return u; };

const fromFb = u => ({
  uid: u.uid, email: u.email || '', name: u.displayName || (u.email || '').split('@')[0] || 'Music lover',
  photo: u.photoURL || '', mode: 'firebase'
});

async function needCloud() {
  if (!isCloud) { const e = new Error('Cloud sign-in is not set up yet'); e.code = 'fp/no-cloud'; throw e; }
  if (!(await init())) { const e = new Error('Could not reach the sign-in service. Check your connection.'); e.code = 'fp/offline'; throw e; }
}

export async function signInGoogle() {
  await needCloud();
  const p = new fb.auth.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try {
    const r = await auth.signInWithPopup(p);
    return setUser(fromFb(r.user));
  } catch (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
      await auth.signInWithRedirect(p);
      return new Promise(() => {});
    }
    throw e;
  }
}

export async function signInEmail(email, password) {
  await needCloud();
  const r = await auth.signInWithEmailAndPassword(email, password);
  return setUser(fromFb(r.user));
}

export async function registerEmail(email, password, name) {
  await needCloud();
  const r = await auth.createUserWithEmailAndPassword(email, password);
  if (name) { try { await r.user.updateProfile({ displayName: name }); } catch {} }
  return setUser(fromFb(r.user));
}

export async function resetPassword(email) { await needCloud(); await auth.sendPasswordResetEmail(email); }

// Demo-mode accounts (no server): stored on this phone only
export function signInLocalEmail(email, name) {
  const id = 'local-' + btoa(unescape(encodeURIComponent(email.toLowerCase()))).replace(/[^a-z0-9]/gi, '').slice(0, 24);
  return setUser({ uid: id, email, name: name || email.split('@')[0], photo: '', mode: 'local' });
}
export function signInGuest() { return setUser({ uid: 'guest', email: '', name: 'Guest', photo: '', mode: 'guest' }); }

export async function signOut() {
  const u = cachedUser();
  if (u?.mode === 'firebase' && await init()) { try { await auth.signOut(); } catch {} }
  setUser(null);
}

export async function watchAuth(cb) {
  if (!(await init())) return;
  auth.onAuthStateChanged(u => cb(u ? fromFb(u) : null));
}

export async function reauth(password) {
  await needCloud();
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  const google = u.providerData.some(p => p.providerId === 'google.com');
  if (google) await u.reauthenticateWithPopup(new fb.auth.GoogleAuthProvider());
  else await u.reauthenticateWithCredential(fb.auth.EmailAuthProvider.credential(u.email, password));
}

export const usesPassword = () => !!auth?.currentUser && !auth.currentUser.providerData.some(p => p.providerId === 'google.com');

/* ───────── online catalog ───────── */
export async function getCatalog() {
  if (isCloud) {
    if (navigator.onLine && await init()) {
      try {
        const snap = await db.collection('songs').get();
        const list = snap.docs.map(d => { const x = d.data(); return { id: d.id, ...x, createdAt: x.createdAt?.toMillis?.() || 0 }; })
          .sort((a, b) => b.createdAt - a.createdAt);
        LS.set('fp_catalog_cache', list);
        return list;
      } catch (e) { console.warn(e); }
    }
    return LS.get('fp_catalog_cache', []);
  }
  let demo = [];
  try { demo = await (await fetch(new URL('./songs.json', import.meta.url))).json(); } catch {}
  return [...LS.get('fp_local_songs', []), ...demo];
}

/* ───────── ad settings ───────── */
export const DEFAULT_ADS = { enabled: true, requireBeforeDownload: true, everyN: 1, onFail: 'allow', providers: [] };

export async function getAdsConfig() {
  if (isCloud) {
    if (navigator.onLine && await init()) {
      try {
        const d = await db.collection('config').doc('ads').get();
        const cfg = d.exists ? { ...DEFAULT_ADS, ...d.data() } : DEFAULT_ADS;
        LS.set('fp_ads_cache', cfg);
        return cfg;
      } catch (e) { console.warn(e); }
    }
    return LS.get('fp_ads_cache', DEFAULT_ADS);
  }
  return { ...DEFAULT_ADS, ...LS.get('fp_ads_cfg', {}) };
}

/* ───────── per-user library records (this is what makes restore possible) ───────── */
const dl = uid => db.collection('users').doc(uid).collection('downloads');

export async function listDownloads(uid) {
  await needCloud();
  const snap = await dl(uid).get();
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
export async function saveDownload(uid, rec) {
  await needCloud();
  const clean = JSON.parse(JSON.stringify(rec));
  await dl(uid).doc(rec.id).set(clean, { merge: true });
}
export async function patchDownload(uid, id, patch) {
  await needCloud();
  try { await dl(uid).doc(id).set(patch, { merge: true }); } catch (e) { console.warn(e); }
}
export async function removeDownload(uid, id, uploaded) {
  await needCloud();
  try { await dl(uid).doc(id).delete(); } catch (e) { console.warn(e); }
  if (uploaded && st) { try { await st.ref(`users/${uid}/music/${id}`).delete(); } catch {} }
}
export async function uploadUserFile(uid, id, file, onProgress) {
  await needCloud();
  if (!st) { const e = new Error('Cloud backup of uploads is not switched on'); e.code = 'fp/no-storage'; throw e; }
  const ref = st.ref(`users/${uid}/music/${id}`);
  const task = ref.put(file, { contentType: file.type || 'audio/mpeg' });
  task.on('state_changed', s => onProgress && onProgress(s.bytesTransferred / s.totalBytes));
  await task;
  return ref.getDownloadURL();
}

// Re-confirms the password / Google login, erases the cloud library, then deletes the account itself
export async function deleteAccount(password) {
  await needCloud();
  const u = auth.currentUser;
  if (!u) throw new Error('Not signed in');
  await reauth(password);
  await wipeUserData(u.uid);
  await u.delete();
  setUser(null);
}

async function wipeUserData(uid) {
  await needCloud();
  try {
    const snap = await dl(uid).get();
    const batch = db.batch();
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  } catch (e) { console.warn(e); }
  if (st) {
    try {
      const list = await st.ref(`users/${uid}/music`).listAll();
      await Promise.all(list.items.map(i => i.delete().catch(() => {})));
    } catch (e) { console.warn(e); }
  }
}

/* ───────── admin ───────── */
export let adminError = '';   // why the last admin check failed (shown on the admin page)
export let adminInfo = '';    // exact values the check used (for troubleshooting)
export async function adminIsAllowed() {
  adminError = ''; adminInfo = '';
  if (!isCloud) return true;
  if (!(await init())) { adminError = 'Could not load the Firebase scripts (check your connection)'; return false; }
  const email = (auth.currentUser?.email || '').toLowerCase();
  if (!email) { adminError = 'Not signed in'; return false; }
  try { adminInfo = `project=${fb.app().options.projectId} | id=[${email}] length=${email.length} | codes=${[...email].some(c => c.charCodeAt(0) > 126 || c.charCodeAt(0) < 33) ? 'HAS odd characters' : 'plain'}`; } catch {}
  try {
    const d = await db.collection('admins').doc(email).get({ source: 'server' });   // never trust a cached answer
    if (!d.exists) adminError = 'No document with this ID in the admins collection';
    return d.exists;
  } catch (e) { adminError = (e.code || 'error') + ': ' + (e.message || ''); console.warn(e); return false; }
}

export async function saveAdsConfig(cfg) {
  if (isCloud) { await needCloud(); await db.collection('config').doc('ads').set(cfg); LS.set('fp_ads_cache', cfg); }
  else LS.set('fp_ads_cfg', cfg);
}

export async function adminAddSong({ title, artist, url, file, duration }, onProgress) {
  const id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (isCloud) {
    await needCloud();
    let finalUrl = url, size = 0, mime = '';
    if (file) {
      if (!st) throw new Error('File upload needs Firebase Storage (paid Blaze plan). Paste a direct audio link instead.');
      const ref = st.ref(`songs/${id}-${file.name.replace(/[^\w.\-]+/g, '_')}`);
      const task = ref.put(file, { contentType: file.type || 'audio/mpeg' });
      task.on('state_changed', s => onProgress && onProgress(s.bytesTransferred / s.totalBytes));
      await task;
      finalUrl = await ref.getDownloadURL(); size = file.size; mime = file.type;
    }
    await db.collection('songs').doc(id).set({
      title, artist, url: finalUrl, size, mime, duration: duration || 0,
      createdAt: fb.firestore.FieldValue.serverTimestamp()
    });
  } else {
    if (!url) throw new Error('In demo mode add a song by pasting a direct audio link.');
    const list = LS.get('fp_local_songs', []);
    list.unshift({ id, title, artist, url, size: 0, mime: '', duration: duration || 0, createdAt: Date.now() });
    LS.set('fp_local_songs', list);
  }
  return id;
}

export async function adminDeleteSong(id) {
  if (isCloud) { await needCloud(); await db.collection('songs').doc(id).delete(); }
  else LS.set('fp_local_songs', LS.get('fp_local_songs', []).filter(s => s.id !== id));
}

export async function adminSignInGoogle() { return signInGoogle(); }
