import * as cloud from './cloud.js';
import * as store from './db.js';
import * as ads from './ads.js';
import { Player, EQ_BANDS, EQ_PRESETS } from './player.js';
import { APP } from './config.js';

/* ═════════════ helpers ═════════════ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = s => { if (!isFinite(s) || s < 0) s = 0; s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const fmtSize = b => !b ? '' : b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const uid = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|mp4|webm|3gp|amr|weba)$/i;
const isAudio = f => (f.type && (f.type.startsWith('audio/') || f.type === 'video/mp4' || f.type === 'video/webm')) || AUDIO_EXT.test(f.name || '');

function hue(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const coverStyle = t => { const h = hue((t.title || '') + (t.artist || '')); return `--c1:hsl(${h} 72% 52%);--c2:hsl(${(h + 55) % 360} 70% 30%)`; };
const initial = t => esc((t.title || '?').trim().charAt(0).toUpperCase() || '♪');

function parseName(filename) {
  let n = filename.replace(AUDIO_EXT, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  n = n.replace(/^\d{1,3}[\s.\-]+(?=\D)/, '');           // leading track number
  const m = n.split(/\s+[-–—]\s+/);
  if (m.length >= 2) return { artist: m[0].trim(), title: m.slice(1).join(' - ').trim() };
  return { artist: 'Unknown artist', title: n || 'Untitled' };
}

let toastT;
function toast(msg, ms = 2800) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

const I = (p, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true" ${extra}>${p}</svg>`;
const ic = {
  menu: I('<path d="M4 6.5h16M4 12h16M4 17.5h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>'),
  play: I('<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>'),
  pause: I('<path d="M7 5h3.8v14H7zm6.2 0H17v14h-3.8z" fill="currentColor"/>'),
  next: I('<path d="M6 6l9 6-9 6zM17 6h2v12h-2z" fill="currentColor"/>'),
  prev: I('<path d="M18 6l-9 6 9 6zM5 6h2v12H5z" fill="currentColor"/>'),
  repeat: I('<path d="M7 7h10l-2.5-2.5M17 17H7l2.5 2.5M17 7v4M7 17v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  repeat1: I('<path d="M7 7h10l-2.5-2.5M17 17H7l2.5 2.5M17 7v4M7 17v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M11 10.2l1.5-.9v5.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  shuffle: I('<path d="M4 7h3c4 0 5 10 9 10h4M4 17h3c1.6 0 2.6-1.6 3.5-3.2M13.5 10.2C14.4 8.6 15.4 7 17 7h3M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  volup: I('<path d="M5 9.5v5h3.5L13 18V6L8.5 9.5zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="currentColor" fill-opacity=".9"/>'),
  voldown: I('<path d="M5 9.5v5h3.5L13 18V6L8.5 9.5zM16.5 10a3.2 3.2 0 010 4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="currentColor" fill-opacity=".9"/>'),
  download: I('<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19.5h14" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  more: I('<circle cx="12" cy="5.5" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="18.5" r="1.9" fill="currentColor"/>'),
  share: I('<circle cx="6.5" cy="12" r="2.4" fill="currentColor"/><circle cx="17" cy="6" r="2.4" fill="currentColor"/><circle cx="17" cy="18" r="2.4" fill="currentColor"/><path d="M8.6 10.8l6.3-3.6M8.6 13.2l6.3 3.6" stroke="currentColor" stroke-width="1.7" fill="none"/>'),
  eq: I('<path d="M6 4v16M12 4v16M18 4v16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="6" cy="14" r="2.3" fill="currentColor"/><circle cx="12" cy="8" r="2.3" fill="currentColor"/><circle cx="18" cy="12.5" r="2.3" fill="currentColor"/>'),
  trash: I('<path d="M5 7h14M10 7V5h4v2M7 7l.8 12h8.4L17 7M10.5 11v5M13.5 11v5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
  down: I('<path d="M6 9.5l6 6 6-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  admin: I('<path d="M12 3l7 3v5.5c0 4.4-3 7.8-7 9.5-4-1.7-7-5.1-7-9.5V6z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" fill="none"/><path d="M9.2 12l2 2 3.6-4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  dup: I('<rect x="8" y="8" width="11" height="12" rx="2.2" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M5 15V6.2C5 5.5 5.5 5 6.2 5H14" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>'),
  gear: I('<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  out: I('<path d="M10 5H6.5C5.7 5 5 5.7 5 6.5v11c0 .8.7 1.5 1.5 1.5H10M14.5 8l4 4-4 4M18.5 12H9.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  user: I('<circle cx="12" cy="8.5" r="3.6" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M5 19.5c.8-3.4 3.6-5 7-5s6.2 1.6 7 5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>'),
  restore: I('<path d="M5 12a7 7 0 107-7H8.5M8.5 5L6 7.5 8.5 10" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  plus: I('<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
  minus: I('<path d="M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>'),
  phone: I('<rect x="7" y="3" width="10" height="18" rx="2.4" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M10.5 18h3" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>'),
  cloud: I('<path d="M7 18a4 4 0 01-.6-7.95A5.5 5.5 0 0117 9.2 3.9 3.9 0 0117 18z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" fill="none"/>'),
  note: I('<path d="M9 17.5V6.5l9-2v11M9 17.5a2.5 2.5 0 11-2.5-2.5A2.5 2.5 0 019 17.5zm9-2a2.5 2.5 0 11-2.5-2.5 2.5 2.5 0 012.5 2.5z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" fill="none"/>'),
  wa: I('<path d="M12 3.5a8.5 8.5 0 00-7.3 12.8L3.5 20.5l4.3-1.1A8.5 8.5 0 1012 3.5z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="none"/><path d="M9 8.5c.3 3 2.5 5.5 6 6.5l1.2-1.6-2-1-1 .8c-1-.5-1.9-1.4-2.3-2.4l.8-1-.9-2z" fill="currentColor"/>'),
  tg: I('<path d="M20.5 4.5L3.8 11.2c-.6.3-.6 1 .1 1.2l4.1 1.3 1.6 4.9c.2.6.8.7 1.2.3l2.3-2.1 4.2 3.1c.6.4 1.3.1 1.4-.6l2.6-14.2c.1-.8-.5-1.2-1.3-.9z" fill="currentColor"/>'),
  fb: I('<path d="M14 21v-7.5h2.6l.5-3H14V8.6c0-.9.4-1.6 1.7-1.6h1.5V4.3C16.6 4.2 15.7 4 14.8 4 12.5 4 11 5.4 11 7.8v2.7H8.5v3H11V21z" fill="currentColor"/>'),
  link: I('<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" fill="none"/>'),
  bt: I('<path d="M7 7.5l10 9-5 4.5v-18l5 4.5-10 9" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  info: I('<circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.9" fill="none"/><path d="M12 11v5.2M12 7.8v.1" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>')
};
const GOOGLE = `<svg viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>`;

const THEMES = [
  { id: 'sky', name: 'Dark sky blue', c: '#38bdf8', bg: '#06121b', meta: '#06121b' },
  { id: 'red', name: 'Dark red', c: '#f0525a', bg: '#190608', meta: '#190608' },
  { id: 'blue', name: 'Dark blue', c: '#5b86ff', bg: '#050a1e', meta: '#050a1e' },
  { id: 'pink', name: 'Dark pink', c: '#ff4fa3', bg: '#1b0613', meta: '#1b0613' },
  { id: 'orange', name: 'Dark orange', c: '#ff8a1f', bg: '#1a0d03', meta: '#1a0d03' },
  { id: 'white', name: 'White', c: '#2563eb', bg: '#f4f6fb', meta: '#f4f6fb' }
];

/* ═════════════ state ═════════════ */
const state = {
  user: null,
  tab: 'online',
  query: '',
  catalog: [],
  catalogLoaded: false,
  all: [],                    // every track record (incl. trashed) for current owner
  byId: new Map(),
  busy: new Map(),            // song id -> progress 0..1 while downloading
  folders: [],                // phone folders the user allowed
  scanning: false,
  installEvt: null
};
const player = new Player();

// Audio for a song: our own stored copy, or – for phone songs – the file itself, read straight from the phone
async function blobOf(t) {
  const rec = t.handle ? t : (state.byId.get(t.id) || await store.getTrack(t.key));
  if (rec?.handle) {
    try {
      let p = await rec.handle.queryPermission({ mode: 'read' });
      if (p !== 'granted') p = await rec.handle.requestPermission({ mode: 'read' });
      if (p !== 'granted') return null;
      return await rec.handle.getFile();
    } catch (e) { console.warn('phone file unavailable', e); return null; }
  }
  return store.getBlob((rec || t).key);
}
player.loader = item => blobOf(item);

const owner = () => state.user?.uid || 'guest';
const live = () => state.all.filter(t => !t.trashedAt);
const isCloudUser = () => state.user?.mode === 'firebase';

async function refreshTracks() {
  state.all = await store.listTracks(owner());
  state.all.sort((a, b) => b.addedAt - a.addedAt);
  state.byId = new Map(state.all.map(t => [t.id, t]));
}

/* ═════════════ overlays + Android back button ═════════════ */
const overlays = [];
let ignorePop = 0;
function registerOverlay(close) {
  const o = { close };
  overlays.push(o);
  history.pushState({ fp: overlays.length }, '');
  return () => {                       // programmatic close
    const i = overlays.indexOf(o);
    if (i < 0) return;
    overlays.splice(i, 1);
    if (i === overlays.length) { ignorePop++; history.back(); }
  };
}
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  const o = overlays.pop();
  if (o) o.close();
});

function sheet(title, html, { onMount, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="sheet-head"><h3>${esc(title)}</h3><button class="icon" data-x aria-label="Close">${ic.close}</button></div>
    <div class="sheet-body">${html}</div></div>`;
  $('#sheetRoot').appendChild(wrap);
  let unreg;
  const api = {
    el: $('.sheet-body', wrap),
    close() { if (!wrap.isConnected) return; wrap.remove(); unreg && unreg(); onClose && onClose(); },
    set(html2) { $('.sheet-body', wrap).innerHTML = html2; }
  };
  unreg = registerOverlay(() => { wrap.remove(); onClose && onClose(); });
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x]')) api.close(); });
  onMount && onMount(api);
  return api;
}

function confirmBox(title, msg, okLabel = 'OK', danger = false) {
  return new Promise(resolve => {
    let answered = false;
    const s = sheet(title, `<p class="muted" style="margin:6px 0 18px;line-height:1.5">${msg}</p>
      <div class="stack"><button class="btn ${danger ? 'danger' : ''} full" data-ok>${esc(okLabel)}</button><button class="btn ghost full" data-no>Cancel</button></div>`, {
      onClose: () => { if (!answered) { answered = true; resolve(false); } }
    });
    s.el.querySelector('[data-ok]').onclick = () => { answered = true; s.close(); resolve(true); };
    s.el.querySelector('[data-no]').onclick = () => s.close();
  });
}

/* ═════════════ theme ═════════════ */
function applyTheme(id) {
  const t = THEMES.find(x => x.id === id) || THEMES[0];
  document.documentElement.setAttribute('data-theme', t.id);
  try { localStorage.setItem('fp_theme', JSON.stringify(t.id)); } catch {}
  let m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = t.meta;
}
const currentTheme = () => document.documentElement.getAttribute('data-theme') || 'sky';

/* ═════════════ welcome / sign-in ═════════════ */
function friendly(e) {
  const c = e?.code || '';
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return '';
  if (c === 'fp/no-cloud') return 'Google & cloud sign-in is not switched on yet. Add your Firebase settings in config.js (see README).';
  if (c === 'auth/invalid-credential' || c === 'auth/wrong-password' || c === 'auth/user-not-found') return 'Wrong email or password.';
  if (c === 'auth/email-already-in-use') return 'That email already has an account – choose “Sign in”.';
  if (c === 'auth/weak-password') return 'Password must be at least 6 characters.';
  if (c === 'auth/invalid-email') return 'That email address does not look right.';
  if (c === 'auth/network-request-failed' || c === 'fp/offline') return 'No internet connection. Turn on data and try again.';
  if (c === 'auth/too-many-requests') return 'Too many attempts. Try again in a few minutes.';
  if (c === 'auth/unauthorized-domain') return 'This website address is not authorised in Firebase (Authentication → Settings → Authorised domains).';
  return e?.message || 'Something went wrong.';
}

function showWelcome() {
  while (overlays.length) { const o = overlays.pop(); o.close(); }
  player.stop();
  $('#app').hidden = true; $('#player').hidden = true;
  const w = $('#welcome'); w.hidden = false;
  let mode = 'signin';
  const iosHint = /iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone;

  const draw = () => {
    w.innerHTML = `<div class="welcome-in">
      <img class="logo" src="icon-512.png" alt="Fast Play">
      <h1>Fast Play</h1>
      <p class="lead">Download music, play it offline, share it anywhere.</p>
      <button class="gbtn" id="gBtn" type="button">${GOOGLE}<span>Continue with Google</span></button>
      <div class="or">or use your email</div>
      <form id="emailForm" class="stack" novalidate>
        ${cloud.isCloud ? `<div class="seg"><button type="button" data-m="signin" class="${mode === 'signin' ? 'on' : ''}">Sign in</button><button type="button" data-m="signup" class="${mode === 'signup' ? 'on' : ''}">Create account</button></div>` : ''}
        ${cloud.isCloud && mode === 'signup' ? `<input class="field" name="name" placeholder="Your name" autocomplete="name">` : ''}
        ${!cloud.isCloud ? `<input class="field" name="name" placeholder="Your name (optional)" autocomplete="name">` : ''}
        <input class="field" name="email" type="email" placeholder="Email address" autocomplete="email" required>
        ${cloud.isCloud ? `<input class="field" name="password" type="password" placeholder="Password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required>` : ''}
        <button class="btn full" type="submit">${cloud.isCloud ? (mode === 'signup' ? 'Create account' : 'Sign in') : 'Continue with email'}</button>
        ${cloud.isCloud && mode === 'signin' ? `<button class="linkbtn" type="button" id="forgot">Forgot password?</button>` : ''}
      </form>
      <button class="linkbtn" id="guestBtn" type="button">Continue without an account</button>
      ${!cloud.isCloud ? `<div class="notice"><b>Demo mode.</b> Accounts here live on this phone only. Add your Firebase settings (README, step 1) to turn on real Google sign-in and “restore my music on a new phone”.</div>` : `<div class="notice">Sign in with Google or email and your downloaded music is restored automatically on any new phone. Without an account, your music stays on this phone only.</div>`}
      ${state.installEvt ? `<button class="btn ghost full" id="installBtn" type="button">Install Fast Play</button>` : ''}
      ${iosHint ? `<div class="notice">To install on iPhone: tap Share, then “Add to Home Screen”.</div>` : ''}
    </div>`;
    bind();
  };

  const go = async (fn, fresh = true) => {
    const btns = $$('button, input', w); btns.forEach(b => b.disabled = true);
    try { const u = await fn(); if (u) await enter(u, { fresh }); }
    catch (e) { const m = friendly(e); if (m) toast(m, 4200); }
    finally { $$('button, input', w).forEach(b => b.disabled = false); }
  };

  function bind() {
    $('#gBtn', w).onclick = () => go(() => cloud.signInGoogle());
    $('#guestBtn', w).onclick = () => go(() => cloud.signInGuest(), false);
    $('#installBtn', w)?.addEventListener('click', promptInstall);
    $$('[data-m]', w).forEach(b => b.onclick = () => { mode = b.dataset.m; draw(); });
    $('#forgot', w)?.addEventListener('click', async () => {
      const email = $('[name=email]', w).value.trim();
      if (!email) return toast('Type your email first, then tap “Forgot password?”');
      try { await cloud.resetPassword(email); toast('Password reset email sent'); } catch (e) { toast(friendly(e)); }
    });
    $('#emailForm', w).onsubmit = ev => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const email = String(f.get('email') || '').trim(), name = String(f.get('name') || '').trim(), pw = String(f.get('password') || '');
      if (!/^\S+@\S+\.\S+$/.test(email)) return toast('Enter a valid email address');
      if (cloud.isCloud) {
        if (!pw) return toast('Enter your password');
        go(() => mode === 'signup' ? cloud.registerEmail(email, pw, name) : cloud.signInEmail(email, pw));
      } else go(() => cloud.signInLocalEmail(email, name), false);
    };
  }
  draw();
}

/* ═════════════ entering the app ═════════════ */
async function enter(user, { fresh = false } = {}) {
  state.user = user;
  $('#welcome').hidden = true; $('#app').hidden = false;
  store.requestPersistence();
  await refreshTracks();
  state.folders = await store.listFolders(owner());
  render(); renderMini();
  loadCatalog();
  purgeOldTrash();
  scanPhone({ quiet: true });
  if (isCloudUser()) {
    if (fresh) restoreFromCloud({ auto: true }); else checkRestoreBanner();
    syncPending();
  }
  handleLaunch();
}

async function loadCatalog() {
  try { state.catalog = await cloud.getCatalog(); } catch { state.catalog = []; }
  state.catalogLoaded = true;
  if (state.tab === 'online') renderList();
  resolveSharedSong();
}

/* ═════════════ main UI ═════════════ */
function render() {
  $('#menuBtn').innerHTML = ic.menu;
  renderTabs(); renderAddBtn(); renderList();
}

function renderTabs() {
  const t = [
    ['online', 'Online', ic.cloud, state.catalog.length],
    ['offline', 'Offline', ic.download, offlineList().length],
    ['phone', 'Phone', ic.phone, phoneList().length]
  ];
  $('#tabs').innerHTML = t.map(([id, label, , n]) => `<button role="tab" data-tab="${id}" class="${state.tab === id ? 'on' : ''}">${label}${n ? `<span class="count">${n}</span>` : ''}</button>`).join('');
}
function renderAddBtn() {
  const b = $('#addBtn');
  b.hidden = state.tab === 'online';
  b.innerHTML = state.tab === 'phone' ? (CAN_SCAN ? 'Allow local music' : 'Add from phone') : 'Upload';
}
const offlineList = () => live().filter(t => t.source !== 'phone');
const phoneList = () => live().filter(t => t.source === 'phone');
const matchQ = t => !state.query || norm(t.title + ' ' + t.artist).includes(norm(state.query));

function renderList() {
  renderTabs();
  const el = $('#list'), q = state.query;
  const cur = player.current?.key;
  let html = '';
  if (state.tab === 'online') {
    const items = state.catalog.filter(matchQ);
    if (!items.length) {
      html = emptyState(ic.cloud, q ? 'No matches' : 'No online songs yet',
        q ? 'Try a different search.' : (navigator.onLine ? 'Songs added by the admin will show up here.' : 'Turn on mobile data or Wi-Fi to see the online library.'));
    } else {
      html = (navigator.onLine ? '' : `<div class="notice" style="margin:4px 6px 10px">You’re offline – downloads need mobile data or Wi-Fi.</div>`) + items.map(s => {
        const t = state.byId.get(s.id);
        const have = t && !t.trashedAt;
        const prog = state.busy.get(s.id);
        const meta = [s.artist, s.duration ? fmtTime(s.duration) : '', fmtSize(s.size)].filter(Boolean).join(' · ');
        return `<div class="row ${have && t.key === cur ? 'now' : ''}" data-kind="song" data-id="${esc(s.id)}">
          <div class="cover" style="${coverStyle(s)}">${initial(s)}</div>
          <div class="meta"><b>${esc(s.title)}</b><span>${esc(meta)}</span></div>
          ${have ? `<button class="act ok" data-act="play" aria-label="Play">${ic.check}</button>`
          : prog != null ? `<span class="act muted small">${Math.round(prog * 100)}%</span>`
          : `<button class="act dl" data-act="download" aria-label="Download">${ic.download}</button>`}
          ${prog != null ? `<div class="pbar"><i style="width:${Math.round(prog * 100)}%"></i></div>` : ''}
        </div>`;
      }).join('');
    }
  } else {
    const items = (state.tab === 'offline' ? offlineList() : phoneList()).filter(matchQ);
    if (state.tab === 'phone') html += phoneStrip();
    if (!items.length) {
      html += q ? emptyState(ic.note, 'No matches', 'Try a different search.')
        : state.tab === 'offline'
          ? emptyState(ic.download, 'No offline music yet', 'Songs you download from the Online tab, or upload, play here with no internet.', 'Upload music', 'upload')
          : state.scanning ? emptyState(ic.phone, 'Looking for your music…', 'This can take a moment for large folders.')
          : state.folders.length ? emptyState(ic.phone, 'No songs found', 'No audio files were found in the allowed folder. Add music to it, then tap Rescan.')
          : CAN_SCAN ? emptyState(ic.phone, 'Show your phone music here', 'Allow Fast Play to read your music folder once. Every song in it appears in this list automatically, and new songs show up each time you open the app.', 'Allow local music', 'allow')
          : emptyState(ic.phone, 'No phone music yet', 'Pick songs stored on your phone and play them inside Fast Play.', 'Add from phone', 'upload');
    } else {
      html += items.map(t => `<div class="row ${t.key === cur ? 'now' : ''}" data-kind="track" data-id="${esc(t.key)}">
        <div class="cover" style="${coverStyle(t)}">${initial(t)}</div>
        <div class="meta"><b>${esc(t.title)}</b><span>${esc([t.artist, t.duration ? fmtTime(t.duration) : '', fmtSize(t.size)].filter(Boolean).join(' · '))}${t.cloudPending ? '<i class="tag">waiting to sync</i>' : ''}</span></div>
        <button class="act" data-act="more" aria-label="More">${ic.more}</button>
      </div>`).join('');
    }
  }
  el.innerHTML = html;
}

/* ═════════════ phone music: allow once, always in the list ═════════════ */
const IN_FRAME = (() => { try { return window.self !== window.top; } catch { return true; } })();   // preview inside another app/page
const CAN_SCAN = typeof window.showDirectoryPicker === 'function' && !IN_FRAME;
const SCAN_MIN_GAP = 45000;
let lastScan = 0;

function phoneStrip() {
  if (!state.folders.length) return '';
  const need = state.folders.some(f => f.perm && f.perm !== 'granted');
  return `<div class="notice" style="margin:2px 6px 10px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
    <span style="flex:1;min-width:150px">${state.scanning ? 'Scanning your music…' : need ? 'Tap Refresh so Android lets Fast Play read your music folder again.' : `${phoneList().length} song${phoneList().length === 1 ? '' : 's'} from ${state.folders.length} folder${state.folders.length > 1 ? 's' : ''}`}</span>
    <button class="chip ${need ? 'on' : ''}" data-act="rescan" ${state.scanning ? 'disabled' : ''}>${need ? 'Refresh' : 'Rescan'}</button>
    <button class="chip" data-act="folders">Folders</button></div>`;
}

const hash36 = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

async function walkFolder(dir, path, out, depth = 0) {
  if (depth > 8) return;
  for await (const [name, h] of dir.entries()) {
    if (name.startsWith('.')) continue;
    if (h.kind === 'directory') { if (depth === 0 && /^android$/i.test(name)) continue; await walkFolder(h, path + '/' + name, out, depth + 1); }
    else if (AUDIO_EXT.test(name)) out.push({ h, path: path + '/' + name, name });
  }
}

async function folderPerm(f, ask) {
  try {
    let p = await f.handle.queryPermission({ mode: 'read' });
    if (p !== 'granted' && ask) p = await f.handle.requestPermission({ mode: 'read' });
    return p;
  } catch { return 'denied'; }
}

// Finds songs in every allowed folder and keeps the Phone list in step with them
async function scanPhone({ ask = false, quiet = false } = {}) {
  if (!CAN_SCAN || state.scanning || !state.user) return;
  state.folders = await store.listFolders(owner());
  if (!state.folders.length) return;
  state.scanning = true; if (state.tab === 'phone') renderList();
  let added = 0, removed = 0;
  try {
    for (const f of state.folders) {
      f.perm = await folderPerm(f, ask);
      if (f.perm !== 'granted') continue;
      const found = [];
      try { await walkFolder(f.handle, f.name, found); } catch (e) { console.warn('scan failed', e); f.perm = 'denied'; continue; }
      const seen = new Set();
      const fresh = [];
      for (const x of found) {
        const id = 'ph-' + hash36(f.key + '|' + x.path);
        seen.add(id);
        if (state.byId.has(id)) { const old = state.byId.get(id); if (!old.handle) fresh.push({ id, ...x, again: true }); continue; }
        fresh.push({ id, ...x });
      }
      // read size for newly found files, a few at a time
      const recs = [];
      for (let i = 0; i < fresh.length; i += 8) {
        await Promise.all(fresh.slice(i, i + 8).map(async x => {
          let size = 0, mime = '';
          try { const file = await x.h.getFile(); size = file.size; mime = file.type; } catch { return; }
          const { title, artist } = parseName(x.name);
          recs.push({ owner: owner(), id: x.id, title, artist, source: 'phone', size, duration: 0, mime: mime || 'audio/mpeg', hash: '', addedAt: Date.now(), remoteId: null, cloudUrl: null, cloudPending: false, handle: x.h, folderKey: f.key, path: x.path });
        }));
      }
      if (recs.length) { await store.addTrackRefs(recs); added += recs.filter(r => !state.byId.has(r.id)).length; }
      // songs that were deleted from the phone
      const gone = state.all.filter(t => t.folderKey === f.key && !seen.has(t.id));
      if (gone.length) { await store.deleteTracks(gone.map(t => t.key)); removed += gone.filter(t => !t.trashedAt).length; gone.forEach(t => player.remove(t.key)); }
      await refreshTracks();
    }
  } finally { state.scanning = false; }
  lastScan = Date.now();
  render(); renderMini();
  if (!quiet || added) {
    if (state.folders.some(f => f.perm && f.perm !== 'granted')) toast('Android needs your permission again – tap Refresh', 3800);
    else if (added || removed) toast(`${added ? added + ' new song' + (added > 1 ? 's' : '') : ''}${added && removed ? ' · ' : ''}${removed ? removed + ' removed' : ''}`);
    else if (!quiet) toast('Your phone music is up to date ✓');
  }
}

function allowLocalMusic() {
  if (!CAN_SCAN) {
    return sheet('Add music from your phone', `<p class="muted" style="margin:6px 0 16px;line-height:1.5">${IN_FRAME ? 'Folder access is blocked while Fast Play runs inside a preview in another app. It works once Fast Play is hosted on its own web address and opened or installed from there.' : 'This browser can’t read a whole folder.'} You can still pick songs from your phone one batch at a time – they are added to this list and play inside Fast Play.</p>
      <button class="btn full" id="pickFiles">Choose songs</button>`, { onMount: s => { $('#pickFiles', s.el).onclick = () => { s.close(); $('#filePick').click(); }; } });
  }
  const s = sheet('Allow local music', `
    <p style="margin:6px 0 10px;line-height:1.55">Fast Play will ask Android for <b>read-only</b> access to one folder, for example <b>Music</b>.</p>
    <div class="group"><div class="row-d"><span>✓ Songs stay where they are – Fast Play does not copy them</span></div>
      <div class="row-d"><span>✓ Every song in the folder (and sub-folders) joins your Phone list automatically</span></div>
      <div class="row-d"><span>✓ New songs are added each time you open the app</span></div></div>
    <p class="muted small" style="margin:0 0 14px">You can stop this any time in Phone → Folders.</p>
    <button class="btn full" id="pickDir">Choose music folder</button>`);
  $('#pickDir', s.el).onclick = async () => {
    s.close();
    let handle;
    try { handle = await window.showDirectoryPicker({ id: 'fastplay-music', mode: 'read', startIn: 'music' }); }
    catch (e) {
      if (e?.name === 'AbortError') return;
      console.warn('folder picker failed', e);
      toast(e?.name === 'SecurityError' ? 'Android blocks folders for protected locations such as Downloads or the storage root. Choose Music or a sub-folder.' : `Folder access failed (${e?.name || 'error'}). Try the Music folder.`, 5000);
      return;
    }
    const key = owner() + '|' + hash36(handle.name + Date.now());
    const dup = [];
    for (const f of await store.listFolders(owner())) { try { if (await f.handle.isSameEntry(handle)) dup.push(f); } catch {} }
    if (dup.length) { toast('That folder is already added'); return scanPhone({ ask: true }); }
    await store.saveFolder({ key, owner: owner(), name: handle.name, handle, addedAt: Date.now() });
    state.tab = 'phone'; state.folders = await store.listFolders(owner());
    render();
    await scanPhone({ ask: true });
  };
}

function openFolders() {
  const draw = s => {
    s.set(`<p class="muted small" style="margin:0 0 10px">Fast Play reads these folders for songs. It never changes or copies your files.</p>
      ${state.folders.length ? `<div class="group">${state.folders.map(f => `<div class="row-d"><span style="flex:1;min-width:0"><b>${esc(f.name)}</b><br><span class="muted small">${state.all.filter(t => t.folderKey === f.key && !t.trashedAt).length} songs${f.perm && f.perm !== 'granted' ? ' · needs permission' : ''}</span></span><button class="chip" data-forget="${esc(f.key)}" style="color:var(--danger)">Remove</button></div>`).join('')}</div>` : '<p class="muted">No folders yet.</p>'}
      <div class="stack"><button class="btn full" data-addf>Add another folder</button><button class="btn ghost full" data-files>Add single songs</button></div>`);
  };
  const s = sheet('Phone folders', '', { onMount: draw });
  s.el.addEventListener('click', async e => {
    const fg = e.target.closest('[data-forget]')?.dataset.forget;
    if (fg) {
      if (!(await confirmBox('Remove this folder?', 'Its songs leave your Fast Play list. The files stay on your phone.', 'Remove', true))) return;
      const mine = state.all.filter(t => t.folderKey === fg);
      mine.forEach(t => player.remove(t.key));
      await store.deleteTracks(mine.map(t => t.key)); await store.deleteFolder(fg);
      state.folders = await store.listFolders(owner()); await refreshTracks(); render(); renderMini();
    }
    if (e.target.closest('[data-addf]')) { s.close(); allowLocalMusic(); }
    if (e.target.closest('[data-files]')) { s.close(); $('#filePick').click(); }
  });
}

const emptyState = (icon, h, p, btn, act) => `<div class="empty"><div class="big" style="font-size:54px;width:54px;margin:0 auto">${icon}</div><h3>${h}</h3><div>${p}</div>${btn ? `<button class="btn" data-act="${act}">${btn}</button>` : ''}</div>`;

/* list + tab events */
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  state.tab = b.dataset.tab; render(); $('#list').scrollTop = 0;
});
$('#search').addEventListener('input', e => { state.query = e.target.value; renderList(); });
$('#addBtn').addEventListener('click', () => { if (state.tab === 'phone') allowLocalMusic(); else $('#filePick').click(); });
$('#filePick').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (files.length) await importFiles(files, state.tab === 'phone' ? 'phone' : 'uploaded');
});
$('#list').addEventListener('click', e => {
  const act = e.target.closest('[data-act]');
  const row = e.target.closest('.row');
  const a0 = act?.dataset.act;
  if (a0 === 'upload') return $('#filePick').click();
  if (a0 === 'allow') return allowLocalMusic();
  if (a0 === 'rescan') return scanPhone({ ask: true });
  if (a0 === 'folders') return openFolders();
  if (!row) return;
  const kind = row.dataset.kind, id = row.dataset.id;
  const a = act?.dataset.act;
  if (kind === 'song') {
    const song = state.catalog.find(s => s.id === id); if (!song) return;
    const t = state.byId.get(song.id);
    if (t && !t.trashedAt) return playFromList(offlineList(), t.key);
    if (a === 'download' || !a) return downloadSong(song);
  } else {
    const t = state.byId.get(id) || state.all.find(x => x.key === id); if (!t) return;
    if (a === 'more') return trackMenu(t);
    const list = (state.tab === 'phone' ? phoneList() : offlineList()).filter(matchQ);
    playFromList(list, t.key);
  }
});

function playFromList(list, key) {
  const idx = list.findIndex(t => t.key === key);
  if (idx < 0) return;
  player.setQueue(list.map(t => ({ key: t.key, title: t.title, artist: t.artist, id: t.id })), idx);
}

/* ═════════════ downloading (ad first) ═════════════ */
async function fetchBlob(url, onProgress, hintSize, hintMime) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Download failed (' + res.status + ')');
  const total = +res.headers.get('content-length') || hintSize || 0;
  let type = res.headers.get('content-type') || '';
  if (!/^audio\//.test(type)) type = hintMime || (/\.wav/i.test(url) ? 'audio/wav' : 'audio/mpeg');
  if (!res.body || !total) { const b = await res.blob(); onProgress && onProgress(1); return new Blob([b], { type }); }
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    chunks.push(value); got += value.length; onProgress && onProgress(Math.min(1, got / total));
  }
  return new Blob(chunks, { type });
}

async function downloadSong(song) {
  if (state.busy.has(song.id)) return;
  const old = state.byId.get(song.id);
  if (old?.trashedAt) { await restoreTrack(old); return toast('Brought back from trash'); }
  if (!navigator.onLine) return toast('Turn on mobile data or Wi-Fi to download');
  state.busy.set(song.id, 0); renderList();
  try {
    const gate = await ads.runAdGate();
    if (!gate.ok) { toast(gate.cancelled ? 'Download cancelled' : 'The ad could not be shown, so the download was not started'); return; }
    const blob = await fetchBlob(song.url, p => { state.busy.set(song.id, p); updateProgress(song.id, p); }, song.size, song.mime);
    const hash = await store.sha256(blob);
    const dur = song.duration || await store.probeDuration(blob);
    const rec = await store.addTrack({
      owner: owner(), id: song.id, title: song.title, artist: song.artist || 'Unknown artist', source: 'downloaded',
      size: blob.size, duration: dur, mime: blob.type, hash, addedAt: Date.now(), remoteId: song.id, cloudUrl: song.url, cloudPending: false
    }, blob);
    if (isCloudUser()) {
      cloud.saveDownload(owner(), { id: rec.id, title: rec.title, artist: rec.artist, source: 'downloaded', url: song.url, size: rec.size, duration: dur, mime: rec.mime, hash, addedAt: rec.addedAt, remoteId: song.id, trashed: false })
        .catch(e => console.warn('cloud record failed', e));
    }
    await refreshTracks();
    toast(`“${song.title}” is ready to play offline`);
  } catch (e) {
    console.warn(e);
    toast(navigator.onLine ? 'Download failed. Please try again.' : 'Connection lost. Please try again.');
  } finally {
    state.busy.delete(song.id); render();
  }
}
function updateProgress(id, p) {
  const row = $(`.row[data-id="${CSS.escape(id)}"]`);
  if (!row) return;
  const bar = $('.pbar i', row); if (bar) bar.style.width = Math.round(p * 100) + '%';
  const sp = $('span.act', row); if (sp) sp.textContent = Math.round(p * 100) + '%';
}

/* ═════════════ importing / uploading ═════════════ */
async function importFiles(files, source) {
  const list = [...files].filter(isAudio);
  if (!list.length) return toast('No audio files found');
  let added = 0, dup = 0;
  const toast0 = toast;
  for (const f of list) {
    const hash = await store.sha256(f);
    if (hash && live().some(t => t.hash === hash)) { dup++; continue; }
    const dur = await store.probeDuration(f);
    const { title, artist } = parseName(f.name);
    const rec = await store.addTrack({
      owner: owner(), id: uid(), title, artist, source, size: f.size, duration: dur, mime: f.type || 'audio/mpeg',
      hash, addedAt: Date.now(), remoteId: null, cloudUrl: null, cloudPending: false
    }, f);
    added++;
    await refreshTracks();
    if (source === 'uploaded' && isCloudUser() && cloud.storageOn) await uploadToCloud(rec, f);
  }
  await refreshTracks(); render();
  if (added) toast0(`${added} song${added > 1 ? 's' : ''} added${dup ? ` · ${dup} already in your library` : ''}`);
  else if (dup) toast0('Already in your library');
}

async function uploadToCloud(rec, blob) {
  if (!navigator.onLine) { await store.updateTrack(rec.key, { cloudPending: true }); return; }
  try {
    const url = await cloud.uploadUserFile(rec.owner, rec.id, blob);
    await cloud.saveDownload(rec.owner, { id: rec.id, title: rec.title, artist: rec.artist, source: 'uploaded', url, size: rec.size, duration: rec.duration, mime: rec.mime, hash: rec.hash, addedAt: rec.addedAt, trashed: false });
    await store.updateTrack(rec.key, { cloudUrl: url, cloudPending: false });
  } catch (e) { console.warn('upload failed', e); await store.updateTrack(rec.key, { cloudPending: true }); }
}

async function syncPending() {
  if (!isCloudUser() || !cloud.storageOn || !navigator.onLine) return;
  const pending = state.all.filter(t => t.cloudPending && t.source === 'uploaded' && !t.trashedAt);
  for (const t of pending) { const blob = await store.getBlob(t.key); if (blob) await uploadToCloud(t, blob); }
  if (pending.length) { await refreshTracks(); renderList(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.user && Date.now() - lastScan > SCAN_MIN_GAP) scanPhone({ quiet: true }); });
addEventListener('online', () => { syncPending(); if (state.user) loadCatalog(); });
addEventListener('offline', () => { if (state.tab === 'online') renderList(); });

/* ═════════════ restore (new phone / switch account) ═════════════ */
async function checkRestoreBanner() {
  if (!isCloudUser() || !navigator.onLine) return;
  try {
    const recs = await cloud.listDownloads(owner());
    const missing = recs.filter(r => !r.trashed && !state.byId.has(r.id));
    const b = $('#banner');
    if (!missing.length) { b.hidden = true; return; }
    b.hidden = false;
    b.innerHTML = `<span>${missing.length} song${missing.length > 1 ? 's' : ''} from your account ${missing.length > 1 ? 'are' : 'is'} not on this phone yet.</span><button id="rbBtn">Restore</button>`;
    $('#rbBtn').onclick = () => restoreFromCloud();
  } catch {}
}

async function restoreFromCloud({ auto = false } = {}) {
  if (!isCloudUser()) return toast('Sign in with Google or email to restore your music');
  if (!navigator.onLine) return toast('Connect to the internet to restore your music');
  let recs;
  try { recs = await cloud.listDownloads(owner()); } catch (e) { console.warn(e); return toast('Could not reach your music library. Try again.'); }
  const missing = recs.filter(r => !r.trashed && !state.byId.has(r.id));
  $('#banner').hidden = true;
  if (!missing.length) { if (!auto) toast('Everything is already on this phone ✓'); return; }

  let cancelled = false;
  const s = sheet('Restoring your music', `<p class="muted" id="rsMsg" style="margin:6px 0">Getting ready…</p><div class="progress"><i id="rsBar"></i></div><p class="muted small" id="rsName" style="margin:0 0 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></p><button class="btn ghost full" id="rsCancel">Stop</button>`, { onClose: () => { cancelled = true; } });
  $('#rsCancel', s.el).onclick = () => s.close();
  let ok = 0, fail = 0;
  for (let i = 0; i < missing.length && !cancelled; i++) {
    const r = missing[i];
    $('#rsMsg', s.el) && ($('#rsMsg', s.el).textContent = `Restoring ${i + 1} of ${missing.length}`);
    $('#rsName', s.el) && ($('#rsName', s.el).textContent = r.title || '');
    try {
      const blob = await fetchBlob(r.url, p => { const bar = $('#rsBar', s.el); if (bar) bar.style.width = Math.round(((i + p) / missing.length) * 100) + '%'; }, r.size, r.mime);
      await store.addTrack({
        owner: owner(), id: r.id, title: r.title || 'Untitled', artist: r.artist || 'Unknown artist', source: r.source || 'downloaded',
        size: blob.size, duration: r.duration || 0, mime: blob.type, hash: r.hash || '', addedAt: r.addedAt || Date.now(),
        remoteId: r.remoteId || null, cloudUrl: r.url, cloudPending: false
      }, blob);
      ok++;
    } catch (e) { console.warn('restore failed', r.id, e); fail++; }
  }
  s.close();
  await refreshTracks(); render();
  toast(ok ? `Restored ${ok} song${ok > 1 ? 's' : ''}${fail ? ` · ${fail} failed` : ''}` : 'Nothing could be restored. Check your connection.', 3600);
  if (fail) checkRestoreBanner();
}

/* ═════════════ track menu, share, trash, duplicates ═════════════ */
function trackMenu(t) {
  const s = sheet(t.title, `
    <p class="muted small" style="margin:0 0 6px">${esc(t.artist)} · ${esc(fmtSize(t.size))}</p>
    <button class="opt" data-a="play">${ic.play}<span>Play</span></button>
    <button class="opt" data-a="share">${ic.share}<span>Share</span></button>
    <button class="opt" data-a="trash">${ic.trash}<span>Move to trash</span></button>`);
  s.el.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    s.close();
    if (a === 'play') playFromList((t.source === 'phone' ? phoneList() : offlineList()), t.key);
    if (a === 'share') shareTrack(t);
    if (a === 'trash') trashTrack(t);
  });
}

async function trashTrack(t) {
  await store.updateTrack(t.key, { trashedAt: Date.now() });
  player.remove(t.key);
  if (isCloudUser() && t.source !== 'phone') cloud.patchDownload(owner(), t.id, { trashed: true });
  await refreshTracks(); render(); renderMini();
  toast('Moved to trash');
}
async function restoreTrack(t) {
  await store.updateTrack(t.key, { trashedAt: null });
  if (isCloudUser() && t.source !== 'phone') cloud.patchDownload(owner(), t.id, { trashed: false });
  await refreshTracks(); render();
}
async function deleteForever(t) {
  if (t.handle) { await store.updateTrack(t.key, { hidden: true, trashedAt: t.trashedAt || Date.now() }); return; }   // phone file: just hide it, the file stays on the phone
  await store.deleteTrack(t.key);
  if (isCloudUser() && t.source !== 'phone') cloud.removeDownload(owner(), t.id, t.source === 'uploaded');
}
async function purgeOldTrash() {
  const cutoff = Date.now() - APP.trashDays * 86400000;
  const old = state.all.filter(t => t.trashedAt && !t.hidden && t.trashedAt < cutoff);
  for (const t of old) await deleteForever(t);
  if (old.length) await refreshTracks();
}

function openTrash() {
  const draw = s => {
    const items = state.all.filter(t => t.trashedAt && !t.hidden);
    s.set(!items.length ? `<div class="empty"><div class="big" style="width:54px;font-size:54px;margin:0 auto">${ic.trash}</div><h3>Trash is empty</h3><div>Deleted songs stay here for ${APP.trashDays} days.</div></div>` :
      `<div class="stack">${items.map(t => `<div class="row" data-k="${esc(t.key)}"><div class="cover" style="${coverStyle(t)}">${initial(t)}</div><div class="meta"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div>
        <button class="chip" data-r="${esc(t.key)}">Restore</button><button class="act" data-d="${esc(t.key)}" aria-label="Delete forever" style="color:var(--danger)">${ic.trash}</button></div>`).join('')}
        <button class="btn danger full" data-empty style="margin-top:8px">Empty trash</button></div>`);
  };
  const s = sheet('Trash', '', { onMount: draw });
  s.el.addEventListener('click', async e => {
    const r = e.target.closest('[data-r]'), d = e.target.closest('[data-d]'), em = e.target.closest('[data-empty]');
    if (r) { await restoreTrack(state.all.find(t => t.key === r.dataset.r)); draw(s); }
    if (d) { await deleteForever(state.all.find(t => t.key === d.dataset.d)); await refreshTracks(); render(); draw(s); }
    if (em && await confirmBox('Empty trash?', 'These songs will be deleted for good.', 'Delete all', true)) {
      for (const t of state.all.filter(t => t.trashedAt && !t.hidden)) await deleteForever(t);
      await refreshTracks(); render(); draw(s);
    }
  });
}

function findDuplicateGroups() {
  const items = live();
  const parent = items.map((_, i) => i);
  const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
  const uni = (a, b) => { parent[find(a)] = find(b); };
  const byHash = new Map(), byTitle = new Map();
  const artistOf = t => (t.artist === 'Unknown artist' ? '' : norm(t.artist));
  items.forEach((t, i) => {
    if (t.hash) { if (byHash.has(t.hash)) uni(i, byHash.get(t.hash)); else byHash.set(t.hash, i); }
    // same title + compatible artist (equal, or one unknown) + similar length = same song
    const k = norm(t.title);
    if (!k) return;
    const peers = byTitle.get(k) || byTitle.set(k, []).get(k);
    for (const j of peers) {
      const o = items[j], a1 = artistOf(t), a2 = artistOf(o);
      const artistOk = !a1 || !a2 || a1 === a2;
      const lenOk = !o.duration || !t.duration || Math.abs(o.duration - t.duration) < 3;
      if (artistOk && lenOk) uni(i, j);
    }
    peers.push(i);
  });
  const groups = new Map();
  items.forEach((t, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(t); });
  return [...groups.values()].filter(g => g.length > 1);
}

function openDuplicates() {
  const draw = s => {
    const groups = findDuplicateGroups();
    if (!groups.length) { s.set(`<div class="empty"><div class="big" style="width:54px;font-size:54px;margin:0 auto">${ic.check}</div><h3>No duplicates found</h3><div>Every song in your library is unique.</div></div>`); return; }
    s.set(`<p class="muted small" style="margin:0 0 10px">${groups.length} set${groups.length > 1 ? 's' : ''} of the same song. Pick the one to keep – the rest go to trash.</p>` +
      groups.map((g, gi) => `<div class="group" data-g="${gi}">${g.map((t, i) => `<div class="row-d"><label><input type="radio" name="g${gi}" value="${esc(t.key)}" ${i === 0 ? 'checked' : ''}><span class="meta"><b>${esc(t.title)}</b><span>${esc(t.artist)} · ${esc(fmtSize(t.size))} · ${esc({ downloaded: 'Downloaded', uploaded: 'Uploaded', phone: 'Phone' }[t.source] || '')}</span></span></label></div>`).join('')}
        <div style="padding:8px 0 6px"><button class="btn ghost full" data-clean="${gi}">Keep selected, trash the rest</button></div></div>`).join('') +
      (groups.length > 1 ? `<button class="btn full" data-all>Clean up all</button>` : ''));
    s._groups = groups;
  };
  const s = sheet('Find duplicates', '', { onMount: draw });
  s.el.addEventListener('click', async e => {
    const one = e.target.closest('[data-clean]'), all = e.target.closest('[data-all]');
    const clean = async gi => {
      const g = s._groups[gi]; const keep = $(`input[name=g${gi}]:checked`, s.el)?.value || g[0].key;
      for (const t of g) if (t.key !== keep) { await trashTrack(t); }
    };
    if (one) { await clean(+one.dataset.clean); draw(s); }
    if (all) { for (let i = 0; i < s._groups.length; i++) await clean(i); draw(s); }
  });
}

/* ── share ── */
function shareLink(t) {
  const base = location.origin + location.pathname.replace(/index\.html$/, '');
  const song = t.remoteId && state.catalog.some(s => s.id === t.remoteId);
  return song ? `${base}?song=${encodeURIComponent(t.remoteId)}` : base;
}

async function shareTrack(t) {
  const link = shareLink(t);
  const text = `🎵 ${t.title}${t.artist && t.artist !== 'Unknown artist' ? ' – ' + t.artist : ''}`;
  let file = null;
  const s = sheet('Share', `<p class="muted small" style="margin:0 0 4px">${esc(t.title)}</p>
    <div class="share-grid">
      <button data-s="file" id="shFile">${ic.share}<span>Song file<br><span class="muted small">WhatsApp, Bluetooth &amp; more</span></span></button>
      <button data-s="wa">${ic.wa}<span>WhatsApp<br><span class="muted small">link</span></span></button>
      <button data-s="tg">${ic.tg}<span>Telegram<br><span class="muted small">link</span></span></button>
      <button data-s="fb">${ic.fb}<span>Facebook<br><span class="muted small">link</span></span></button>
      <button data-s="copy">${ic.link}<span>Copy link</span></button>
      <button data-s="sys">${ic.bt}<span>Other apps</span></button>
    </div>
    <p class="muted small" style="margin:14px 2px 0">“Song file” opens your phone’s share sheet so you can send the actual music through WhatsApp, Bluetooth, Telegram, Facebook, email and any chat app. A link opens Fast Play for the other person.</p>`);
  // pre-build the File so the share call stays inside the tap gesture
  blobOf(t).then(b => { if (b) { const ext = b.type.includes('wav') ? '.wav' : b.type.includes('ogg') || b.type.includes('opus') ? '.ogg' : b.type.includes('mp4') || b.type.includes('m4a') || b.type.includes('aac') ? '.m4a' : '.mp3'; file = new File([b], (t.title.replace(/[\\/:*?"<>|]+/g, '').slice(0, 80) || 'song') + ext, { type: b.type || 'audio/mpeg' }); } });
  s.el.addEventListener('click', async e => {
    const a = e.target.closest('[data-s]')?.dataset.s; if (!a) return;
    const enc = encodeURIComponent;
    try {
      if (a === 'file') {
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: t.title, text: `${text}\nGet Fast Play: ${link}` }); s.close(); }
        else toast('Sending the file isn’t supported in this browser – use a link instead.', 3800);
      } else if (a === 'sys') {
        if (navigator.share) { await navigator.share({ title: t.title, text, url: link }); s.close(); } else toast('Not supported here – use “Copy link”.');
      } else if (a === 'wa') window.open(`https://wa.me/?text=${enc(text + '\n' + link)}`, '_blank', 'noopener');
      else if (a === 'tg') window.open(`https://t.me/share/url?url=${enc(link)}&text=${enc(text)}`, '_blank', 'noopener');
      else if (a === 'fb') window.open(`https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`, '_blank', 'noopener');
      else if (a === 'copy') { await navigator.clipboard.writeText(link); toast('Link copied'); }
    } catch (err) { if (err?.name !== 'AbortError') toast('Could not share. Try another option.'); }
  });
}

/* ═════════════ links shared by other users + files shared into the app ═════════════ */
let pendingSong = null;
async function handleLaunch() {
  const p = new URLSearchParams(location.search);
  if (p.has('song')) { pendingSong = p.get('song'); }
  if (p.has('shared')) { await importSharedFiles(); }
  if (p.has('song') || p.has('shared') || p.has('sharedtext')) history.replaceState({}, '', location.pathname);
  if (p.has('sharedtext')) toast('That link can’t be added – Fast Play plays audio files. Share the audio file itself.', 5200);
  resolveSharedSong();
}

async function resolveSharedSong() {
  if (!pendingSong || !state.catalogLoaded || !state.user) return;
  const id = pendingSong; pendingSong = null;
  sessionStorage.removeItem('fp_pending_song');
  const song = state.catalog.find(s => s.id === id);
  if (!song) return toast('That shared song is no longer available');
  const have = state.byId.get(song.id);
  const s = sheet('Shared with you', `<div style="display:flex;gap:14px;align-items:center;margin:4px 0 16px"><div class="cover" style="width:64px;height:64px;font-size:26px;${coverStyle(song)}">${initial(song)}</div><div class="meta"><b style="font-size:17px">${esc(song.title)}</b><span>${esc(song.artist || '')}</span></div></div>
    <button class="btn full" id="ssGo">${have && !have.trashedAt ? 'Play' : 'Download'}</button>`);
  $('#ssGo', s.el).onclick = () => {
    s.close();
    if (have && !have.trashedAt) playFromList(offlineList(), have.key); else { state.tab = 'online'; render(); downloadSong(song); }
  };
}

async function importSharedFiles() {
  try {
    const cache = await caches.open('fp-share');
    const reqs = await cache.keys();
    const files = [];
    for (const r of reqs) {
      const res = await cache.match(r);
      if (!res) continue;
      if (r.url.endsWith('/meta.json')) { await cache.delete(r); continue; }
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get('x-filename') || 'shared-song.mp3');
      files.push(new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }));
      await cache.delete(r);
    }
    if (files.length) { state.tab = 'offline'; await importFiles(files, 'uploaded'); }
  } catch (e) { console.warn('shared import failed', e); }
}

/* ═════════════ the 3-line menu ═════════════ */
$('#menuBtn').addEventListener('click', openMenu);
function openMenu() {
  const u = state.user;
  const label = u.mode === 'firebase' ? u.email : u.mode === 'local' ? (u.email || 'Profile on this phone') : 'Not signed in';
  const wrap = document.createElement('div');
  wrap.className = 'menu-wrap';
  wrap.innerHTML = `<div class="menu" role="menu">
    <div class="who"><div class="avatar">${u.photo ? `<img src="${esc(u.photo)}" alt="" referrerpolicy="no-referrer">` : esc((u.name || '?').charAt(0).toUpperCase())}</div><div><b>${esc(u.name)}</b><span>${esc(label)}</span></div></div>
    <button data-m="admin">${ic.admin}<span>Admin page</span></button>
    <button data-m="dups">${ic.dup}<span>Find duplicates</span></button>
    <button data-m="trash">${ic.trash}<span>Trash</span></button>
    <button data-m="settings">${ic.gear}<span>App settings</span></button>
    <hr>
    <button data-m="logout">${ic.out}<span>${u.mode === 'guest' ? 'Exit guest mode' : 'Log out'}</span></button>
    <button data-m="delete" class="danger">${ic.trash}<span>Delete account</span></button>
  </div>`;
  document.body.appendChild(wrap);
  const unreg = registerOverlay(() => wrap.remove());
  const close = () => { wrap.remove(); unreg(); };
  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (!b) { if (e.target === wrap) close(); return; }
    const m = b.dataset.m;
    if (m === 'admin') { location.href = 'admin.html'; return; }
    close();
    setTimeout(() => ({ dups: openDuplicates, trash: openTrash, settings: openSettings, logout: doLogout, delete: doDeleteAccount }[m])(), 30);
  });
}

function openSettings() {
  const s = sheet('App settings', `
    <div class="h4" style="margin-top:4px">Colour theme</div>
    <div class="themes">${THEMES.map(t => `<button class="theme ${currentTheme() === t.id ? 'on' : ''}" data-t="${t.id}"><i style="background:linear-gradient(135deg,${t.bg} 0 50%,${t.c} 50% 100%);border:1px solid #8884"></i>${t.name}${t.id === 'sky' ? ' <span class="muted small">(default)</span>' : ''}</button>`).join('')}</div>
    <div class="h4">Your music</div>
    <div class="group"><div class="kv"><span>Songs on this phone</span><b>${live().length}</b></div><div class="kv"><span>Space used by Fast Play</span><b id="stUse">…</b></div></div>
    ${isCloudUser() ? `<button class="opt" data-a="restore">${ic.restore}<span>Restore my music from my account</span></button>` : `<p class="muted small" style="margin:0 0 6px">Sign in with Google or email to back up your downloads and restore them on a new phone.</p>`}
    <div class="h4">App</div>
    ${state.installEvt ? `<button class="opt" data-a="install">${ic.download}<span>Install Fast Play on this phone</span></button>` : ''}
    <div class="group"><div class="kv"><span>Version</span><span>${esc(APP.version)}</span></div><div class="kv"><span>Mode</span><span>${cloud.isCloud ? 'Cloud (Google / email)' : 'Demo (this phone only)'}</span></div></div>`);
  s.el.addEventListener('click', e => {
    const t = e.target.closest('[data-t]'), a = e.target.closest('[data-a]')?.dataset.a;
    if (t) { applyTheme(t.dataset.t); $$('.theme', s.el).forEach(x => x.classList.toggle('on', x === t)); }
    if (a === 'restore') { s.close(); restoreFromCloud(); }
    if (a === 'install') promptInstall();
  });
  store.usage().then(u => { const el = $('#stUse', s.el); if (el) el.textContent = u?.usage ? fmtSize(u.usage) : '—'; });
}

async function promptInstall() {
  const e = state.installEvt; if (!e) return;
  e.prompt(); try { await e.userChoice; } catch {}
  state.installEvt = null;
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); state.installEvt = e; if (!$('#welcome').hidden) showWelcome(); });
addEventListener('appinstalled', () => { state.installEvt = null; toast('Fast Play installed 🎉'); });

async function doLogout() {
  const u = state.user;
  if (u.mode === 'firebase') {
    await syncPending();
    // uploaded songs are only backed up when cloud Storage is on; otherwise they exist on this phone only
    const unsynced = state.all.filter(t => !t.trashedAt && t.source === 'uploaded' && (cloud.storageOn ? t.cloudPending : true)).length;
    const why = cloud.storageOn ? 'not synced yet' : 'only on this phone (not backed up)';
    const ok = await confirmBox('Log out?', `Songs downloaded with this account will be removed from this phone and restored the next time you sign in${unsynced ? `.<br><br><b>${unsynced} uploaded song${unsynced > 1 ? 's are' : ' is'} ${why} and would be lost.</b>` : '.'}`, 'Log out', true);
    if (!ok) return;
    await store.deleteOwner(owner());
  } else if (u.mode === 'guest') {
    if (!(await confirmBox('Exit guest mode?', 'Your music stays on this phone. Choose “Continue without an account” later to get back to it.', 'Exit'))) return;
  } else if (!(await confirmBox('Log out?', 'Your music stays on this phone for this profile.', 'Log out'))) return;
  await cloud.signOut();
  state.user = null; state.all = []; state.byId = new Map(); state.catalog = []; state.catalogLoaded = false;
  showWelcome();
}

async function doDeleteAccount() {
  const u = state.user;
  const needPw = u.mode === 'firebase' && cloud.usesPassword();
  const msg = u.mode === 'firebase' ? 'This permanently deletes your account and every song saved in the cloud. It cannot be undone.' : 'This removes all Fast Play music from this phone. It cannot be undone.';
  const s = sheet('Delete account', `<p class="muted" style="margin:6px 0 14px;line-height:1.5">${msg}</p>
    ${needPw ? `<input class="field" id="delPw" type="password" placeholder="Confirm your password" autocomplete="current-password" style="margin-bottom:12px">` : ''}
    ${u.mode === 'firebase' && !needPw ? `<p class="muted small">You’ll be asked to confirm with Google.</p>` : ''}
    <div class="stack"><button class="btn danger full" id="delGo">Delete everything</button><button class="btn ghost full" data-x>Cancel</button></div>`);
  $('#delGo', s.el).onclick = async () => {
    const btn = $('#delGo', s.el); btn.disabled = true; btn.textContent = 'Deleting…';
    try {
      if (u.mode === 'firebase') await cloud.deleteAccount(needPw ? $('#delPw', s.el).value : '');
      await store.deleteOwner(owner()); await store.deleteFolders(owner());
      await cloud.signOut();
      s.close();
      state.user = null; state.all = []; state.byId = new Map(); state.catalog = [];
      showWelcome(); toast('Account deleted');
    } catch (e) { console.warn(e); btn.disabled = false; btn.textContent = 'Delete everything'; toast(friendly(e) || 'Could not delete the account', 4200); }
  };
}

/* ═════════════ mini player + full player ═════════════ */
function renderMini() {
  const c = player.current, el = $('#mini');
  if (!c) { el.hidden = true; return; }
  const t = state.byId.get(c.id) || c;
  el.hidden = false;
  el.innerHTML = `<div class="cover" style="${coverStyle(t)}">${initial(t)}</div>
    <div class="meta" data-open><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></div>
    <button class="icon" data-c="prev" aria-label="Previous">${ic.prev}</button>
    <button class="icon" data-c="toggle" aria-label="Play or pause">${player.playing ? ic.pause : ic.play}</button>
    <button class="icon" data-c="next" aria-label="Next">${ic.next}</button>
    <div class="prog" id="miniProg"></div>`;
}
$('#mini').addEventListener('click', e => {
  const c = e.target.closest('[data-c]')?.dataset.c;
  if (c === 'toggle') return player.toggle();
  if (c === 'next') return player.next();
  if (c === 'prev') return player.prev();
  if (e.target.closest('[data-open]') || e.target === $('#mini')) openPlayer();
});

let closePlayerReg = null;
function openPlayer() {
  const p = $('#player');
  if (!p.hidden || !player.current) return;
  p.hidden = false;
  closePlayerReg = registerOverlay(() => { p.hidden = true; closePlayerReg = null; });
  drawPlayer();
}
function closePlayer() { const p = $('#player'); if (p.hidden) return; p.hidden = true; closePlayerReg && closePlayerReg(); closePlayerReg = null; }

function drawPlayer() {
  const c = player.current; if (!c) return closePlayer();
  const t = state.byId.get(c.id) || c;
  $('#player').innerHTML = `
    <div class="p-top"><button class="icon" id="pClose" aria-label="Close player">${ic.down}</button><span>Now playing</span><button class="icon" id="pShare" aria-label="Share">${ic.share}</button></div>
    <div class="p-art ${player.playing ? 'playing' : ''}" id="pArt"><div class="cover" style="${coverStyle(t)}">${initial(t)}</div></div>
    <div class="p-info"><h2>${esc(t.title)}</h2><p>${esc(t.artist)}</p></div>
    <input type="range" id="pSeek" min="0" max="1000" value="0" aria-label="Seek">
    <div class="times"><span id="pCur">0:00</span><span id="pDur">0:00</span></div>
    <div class="ctrls">
      <button class="icon ${player.shuffle ? 'on' : 'dim'}" id="pShuf" aria-label="Shuffle">${ic.shuffle}</button>
      <button class="icon" id="pPrev" aria-label="Previous">${ic.prev}</button>
      <button class="icon main" id="pPlay" aria-label="Play or pause">${player.playing ? ic.pause : ic.play}</button>
      <button class="icon" id="pNext" aria-label="Next">${ic.next}</button>
      <button class="icon ${player.repeat !== 'off' ? 'on' : 'dim'}" id="pRep" aria-label="Repeat">${player.repeat === 'one' ? ic.repeat1 : ic.repeat}</button>
    </div>
    <div class="volrow"><button class="icon" id="vDown" aria-label="Volume down">${ic.minus}</button><input type="range" id="pVol" min="0" max="100" value="${Math.round(player.volume * 100)}" aria-label="Volume"><button class="icon" id="vUp" aria-label="Volume up">${ic.plus}</button></div>
    <div class="p-actions"><button class="chip" id="pEq">${ic.eq}<span>Equalizer</span></button></div>`;
  const q = s => $(s, $('#player'));
  q('#pClose').onclick = closePlayer;
  q('#pShare').onclick = () => { const tr = state.byId.get(player.current?.id); tr && shareTrack(tr); };
  q('#pPlay').onclick = () => player.toggle();
  q('#pNext').onclick = () => player.next();
  q('#pPrev').onclick = () => player.prev();
  q('#pShuf').onclick = () => player.toggleShuffle();
  q('#pRep').onclick = () => player.cycleRepeat();
  q('#pEq').onclick = openEq;
  const seek = q('#pSeek');
  let dragging = false;
  seek.addEventListener('input', () => { dragging = true; paintRange(seek); q('#pCur').textContent = fmtTime(seek.value / 1000 * (player.audio.duration || 0)); });
  seek.addEventListener('change', () => { player.seek(seek.value / 1000 * (player.audio.duration || 0)); dragging = false; });
  const vol = q('#pVol');
  paintRange(vol);
  vol.addEventListener('input', () => { player.setVolume(vol.value / 100); paintRange(vol); });
  q('#vDown').onclick = () => player.setVolume(player.volume - 0.1);
  q('#vUp').onclick = () => player.setVolume(player.volume + 0.1);
  player._dragging = () => dragging;
  updateTime();
}
const paintRange = r => r.style.setProperty('--v', ((r.value - r.min) / (r.max - r.min) * 100) + '%');

function updateTime() {
  const a = player.audio, d = a.duration || 0, t = a.currentTime || 0;
  const mp = $('#miniProg'); if (mp) mp.style.width = d ? (t / d * 100) + '%' : '0';
  if ($('#player').hidden) return;
  const seek = $('#pSeek'); if (!seek) return;
  if (!(player._dragging && player._dragging())) { seek.value = d ? Math.round(t / d * 1000) : 0; paintRange(seek); $('#pCur').textContent = fmtTime(t); }
  $('#pDur').textContent = fmtTime(d);
}

player.addEventListener('time', updateTime);
player.addEventListener('state', () => {
  renderMini();
  if (!$('#player').hidden) {
    const b = $('#pPlay'); if (b) b.innerHTML = player.playing ? ic.pause : ic.play;
    $('#pArt')?.classList.toggle('playing', player.playing);
  }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
});
player.addEventListener('track', () => {
  renderMini(); renderList();
  if (!$('#player').hidden) drawPlayer();
  const c = player.current;
  if (c && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: c.title, artist: c.artist, album: 'Fast Play', artwork: [{ src: new URL('icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }] });
    } catch {}
  }
});
player.addEventListener('mode', () => {
  if ($('#player').hidden) return;
  $('#pShuf').className = 'icon ' + (player.shuffle ? 'on' : 'dim');
  $('#pRep').className = 'icon ' + (player.repeat !== 'off' ? 'on' : 'dim');
  $('#pRep').innerHTML = player.repeat === 'one' ? ic.repeat1 : ic.repeat;
  toast(player.repeat === 'one' ? 'Repeat: this song' : player.repeat === 'all' ? 'Repeat: all songs' : 'Repeat off', 1200);
});
player.addEventListener('volume', () => {
  const v = $('#pVol'); if (v) { v.value = Math.round(player.volume * 100); paintRange(v); }
});
player.addEventListener('error', e => { if (e.detail === 'missing') toast('This song can’t be opened. For phone songs open Phone → Refresh; for downloads use Restore in App settings.', 4200); else toast('Could not play this song'); });
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  const set = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  set('play', () => player.play()); set('pause', () => player.pause());
  set('previoustrack', () => player.prev()); set('nexttrack', () => player.next());
  set('seekto', d => player.seek(d.seekTime));
}

function openEq() {
  const draw = () => {
    const g = player.gains;
    return `<div style="display:flex;align-items:center;justify-content:space-between;margin:2px 0 8px"><b>Equalizer</b><button class="sw ${player.eqOn ? 'on' : ''}" id="eqOn" aria-label="Turn equalizer on or off" role="switch" aria-checked="${player.eqOn}"></button></div>
    <div class="presets">${Object.keys(EQ_PRESETS).map(n => `<button class="chip ${JSON.stringify(EQ_PRESETS[n]) === JSON.stringify(g) ? 'on' : ''}" data-p="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    ${EQ_BANDS.map((f, i) => `<div class="eqrow"><span>${f >= 1000 ? (f / 1000) + ' kHz' : f + ' Hz'}</span><input type="range" min="-12" max="12" step="1" value="${g[i]}" data-b="${i}" aria-label="${f} Hz"><span id="eqv${i}">${g[i] > 0 ? '+' : ''}${g[i]} dB</span></div>`).join('')}`;
  };
  const s = sheet('Equalizer', draw());
  const rerender = () => { s.set(draw()); $$('input[type=range]', s.el).forEach(paintEq); };
  const paintEq = r => r.style.setProperty('--v', ((+r.value + 12) / 24 * 100) + '%');
  $$('input[type=range]', s.el).forEach(paintEq);
  s.el.addEventListener('input', e => {
    const r = e.target.closest('[data-b]'); if (!r) return;
    const g = player.gains.slice(); g[+r.dataset.b] = +r.value;
    player.setEq(g); paintEq(r);
    $('#eqv' + r.dataset.b, s.el).textContent = (+r.value > 0 ? '+' : '') + r.value + ' dB';
    $$('[data-p]', s.el).forEach(c => c.classList.remove('on'));
  });
  s.el.addEventListener('click', e => {
    if (e.target.closest('#eqOn')) { player.setEq(player.gains, !player.eqOn); rerender(); return; }
    const p = e.target.closest('[data-p]'); if (p) { player.setEq(EQ_PRESETS[p.dataset.p], true); rerender(); }
  });
}

/* ═════════════ boot ═════════════ */
async function boot() {
  applyTheme(currentTheme());
  $('#menuBtn').innerHTML = ic.menu;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW failed', e));

  const p = new URLSearchParams(location.search);
  if (p.has('song')) sessionStorage.setItem('fp_pending_song', p.get('song'));
  pendingSong = sessionStorage.getItem('fp_pending_song');

  if (['offline', 'phone', 'online'].includes(p.get('tab'))) state.tab = p.get('tab');
  const cached = cloud.cachedUser();
  if (cached) { await enter(cached); } else { showWelcome(); }

  // keep Firebase session in sync in the background (never blocks offline use)
  cloud.watchAuth(async u => {
    const c = cloud.cachedUser();
    if (!u && c?.mode === 'firebase' && navigator.onLine) {   // session ended elsewhere
      await cloud.signOut(); if (state.user) { state.user = null; showWelcome(); }
    } else if (u && !c) {                                     // signed in via redirect
      cloud.LS.set('fp_user', u); if (!state.user) await enter(u, { fresh: true });
    }
  });
}
boot();
