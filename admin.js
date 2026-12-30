import * as cloud from './cloud.js';
import { testProvider, adDebug } from './ads.js';
import { APP, ADMIN_PIN_SHA256 } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let tT; const toast = (m, ms = 3000) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('show'), ms); };

const GOOGLE_TEST_TAG = 'https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/single_ad_samples&sz=640x480&cust_params=sample_ct%3Dlinear&ciu_szs=300x250%2C728x90&gdfp_req=1&output=vast&unviewed_position_start=1&env=vp&impl=s&correlator=';

let cfg = null;         // ad settings being edited
let tab = 'ads';
let adminEmail = '';

/* ═════ access gate ═════ */
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }

function gate(html) { $('#panel').hidden = true; const g = $('#gate'); g.hidden = false; g.innerHTML = `<div class="welcome-in">${html}</div>`; return g; }

async function showGate() {
  if (cloud.isCloud) {
    const g = gate(`<img class="logo" src="icon-512.png" alt=""><h1 style="text-align:center;margin:0">Admin sign-in</h1>
      <p class="lead muted" style="text-align:center;margin:0">Only accounts listed under <code>admins</code> in your database can open this page.</p>
      <button class="btn full" id="gIn">Sign in with Google</button>
      <form id="eForm" class="stack"><input class="field" name="e" type="email" placeholder="Admin email" required><input class="field" name="p" type="password" placeholder="Password" required><button class="btn ghost full">Sign in with email</button></form>
      <div id="gMsg" class="notice" hidden></div>`);
    const fail = m => { const x = $('#gMsg', g); x.hidden = false; x.textContent = m; };
    $('#gIn', g).onclick = async () => { try { await cloud.signInGoogle(); await afterSignIn(); } catch (e) { if (e.code !== 'auth/popup-closed-by-user') fail(e.message); } };
    $('#eForm', g).onsubmit = async ev => { ev.preventDefault(); const f = new FormData(ev.target); try { await cloud.signInEmail(f.get('e'), f.get('p')); await afterSignIn(); } catch (e) { fail(e.message); } };
  } else {
    open();
  }
}

/* ═════ admin password (asked first, in demo and in cloud mode) ═════ */
let wrong = 0, lockUntil = 0;
function showPassword() {
  const g = gate(`<img class="logo" src="icon-512.png" alt=""><h1 style="text-align:center;margin:0">Admin</h1>
    <p class="muted" style="text-align:center;margin:0">Enter the admin password.</p>
    <form id="pwForm" class="stack"><input class="field" name="pw" type="password" inputmode="numeric" placeholder="Password" autocomplete="off" required autofocus><button class="btn full">Open admin</button></form>`);
  $('#pwForm', g).onsubmit = async ev => {
    ev.preventDefault();
    if (Date.now() < lockUntil) return toast(`Too many wrong tries. Wait ${Math.ceil((lockUntil - Date.now()) / 1000)} seconds.`);
    const pw = String(new FormData(ev.target).get('pw'));
    if (await sha(pw) === ADMIN_PIN_SHA256) { sessionStorage.setItem('fp_admin_pw_ok', '1'); wrong = 0; continueStart(); }
    else { wrong++; if (wrong >= 5) { lockUntil = Date.now() + 30000 * (wrong - 4); } toast('Wrong password'); ev.target.reset(); }
  };
}

async function afterSignIn() {
  if (await cloud.adminIsAllowed()) { adminEmail = cloud.cachedUser()?.email || ''; open(); }
  else {
    const g = gate(`<h1 style="text-align:center;margin:0">Not an admin</h1><div class="notice"><b>${esc(cloud.cachedUser()?.email || 'This account')}</b> is not on the admin list. In Firebase → Firestore, create a document with ID <code>${esc(cloud.cachedUser()?.email || 'your@email')}</code> in a collection named <code>admins</code>, then sign in again.</div><div class="notice" style="margin-top:10px"><b>Reason:</b> ${esc(cloud.adminError || 'unknown')}<br><small style="opacity:.8;word-break:break-all">${esc(cloud.adminInfo || '')}</small></div><button class="btn full" id="bk">Use a different account</button>`);
    $('#bk', g).onclick = async () => { await cloud.signOut(); showGate(); };
  }
}

async function open() {
  $('#gate').hidden = true; $('#panel').hidden = false;
  cfg = JSON.parse(JSON.stringify(await cloud.getAdsConfig()));
  cfg.providers = cfg.providers || [];
  draw();
}

$('#aOut').onclick = async () => { sessionStorage.removeItem('fp_admin_ok'); sessionStorage.removeItem('fp_admin_pw_ok'); await cloud.signOut(); showPassword(); };
$('#aTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tab = b.dataset.t; $$('#aTabs button').forEach(x => x.classList.toggle('on', x === b)); draw(); };

function draw() { ({ ads: drawAds, songs: drawSongs, setup: drawSetup }[tab])(); }

/* ═════ ADS ═════ */
function drawAds() {
  const m = $('#aMain');
  m.innerHTML = `
  <div class="card">
    <h3>Ads before downloads</h3>
    <p>When someone taps Download, Fast Play shows a short ad first and starts the download after it finishes.</p>
    <div class="trow"><div>Show ads before downloads<small>Master switch</small></div><button class="sw ${cfg.enabled ? 'on' : ''}" data-k="enabled" role="switch" aria-checked="${cfg.enabled}"></button></div>
    <div class="trow"><div>Require the ad to finish<small>The download only starts after the ad is watched</small></div><button class="sw ${cfg.requireBeforeDownload ? 'on' : ''}" data-k="requireBeforeDownload" role="switch" aria-checked="${cfg.requireBeforeDownload}"></button></div>
    <div class="grid2">
      <div><label class="l">Show an ad every</label><select class="field" id="evN">${[1, 2, 3, 5].map(n => `<option value="${n}" ${+cfg.everyN === n ? 'selected' : ''}>${n === 1 ? 'download' : n + ' downloads'}</option>`).join('')}</select></div>
      <div><label class="l">If no ad can load</label><select class="field" id="onFail"><option value="allow" ${cfg.onFail !== 'block' ? 'selected' : ''}>Let the download continue</option><option value="block" ${cfg.onFail === 'block' ? 'selected' : ''}>Block the download</option></select></div>
    </div>
  </div>

  <div class="card">
    <h3>Changes reach users without an app update</h3>
    <p style="margin:0">${cloud.isCloud ? 'Ad settings are stored online and read by every phone each time someone taps Download. Save here and the next download uses the new settings. If a phone is offline it uses the last settings it received.' : 'Demo mode: settings are saved on this device only. Connect Firebase (README, step 1) and the same settings will reach every user\'s phone automatically, with no app update.'}</p>
  </div>
  <div class="card">
    <h3>Ad providers</h3>
    <p>Providers are tried in order until one plays. <b>Video ad (VAST tag)</b> works with Google Ad Manager / AdSense for video and any network that gives you a VAST tag URL. <b>Your own ad</b> is a banner or video you host yourself.<br><br>
    Note: an AdMob <i>app</i> ad-unit ID only works inside a native Android/iOS app, not in a web app – to monetise through Google use a Google Ad Manager / AdSense video tag, or wrap the app natively later (see README).</p>
    <div id="provs">${cfg.providers.map(provHtml).join('') || '<p class="muted" style="margin:0">No providers yet – downloads start immediately with no ad.</p>'}</div>
    <div class="mini-btns">
      <button data-add="vast">+ Video ad (VAST tag)</button>
      <button data-add="script">+ Ad network script (Monetag…)</button>
      <button data-add="custom">+ My own image / video ad</button>
      <button data-add="test">+ Google test tag</button>
    </div>
  </div>
  <button class="btn full" id="saveAds">Save ad settings</button>
  <p class="muted small" style="text-align:center;margin:10px 0 0">${cloud.isCloud ? 'Saved settings apply to every phone the next time it is online.' : 'Demo mode: saved on this device only.'}</p>`;
}

function provHtml(p, i) {
  const isV = p.type === 'vast', isS = p.type === 'script';
  return `<div class="prov" data-i="${i}">
    <div class="prov-h"><b>${esc(p.name || (isV ? 'Video ad' : isS ? 'Ad network' : 'Custom ad'))}</b><span class="badge">${isV ? 'VAST' : isS ? 'SCRIPT' : 'OWN AD'}</span></div>
    <label class="l">Name</label><input class="field" data-f="name" value="${esc(p.name)}" placeholder="e.g. Main video ads">
    ${isS ? `<label class="l">Script URL (from your ad network)</label><input class="field" data-f="scriptUrl" value="${esc(p.scriptUrl)}" placeholder="https://…/sdk.js">
         <label class="l">Script attributes (one per line, optional)</label><textarea class="field" data-f="attrs" placeholder="data-zone=1234567&#10;data-sdk=show_1234567">${esc(p.attrs)}</textarea>
         <label class="l">Function that shows an ad</label><input class="field" data-f="callFn" value="${esc(p.callFn)}" placeholder="show_1234567">
         <p style="margin:8px 0 0">Copy these three values from the code your network gives you: the <code>src</code> of its script, any <code>data-…</code> attributes on that tag, and the function name your code calls to show an ad.</p>` : ''}
    ${isV ? `<label class="l">VAST tag URL</label><textarea class="field" data-f="tagUrl" placeholder="https://…">${esc(p.tagUrl)}</textarea>`
      : `<label class="l">Image or video URL</label><input class="field" data-f="mediaUrl" value="${esc(p.mediaUrl)}" placeholder="https://…/ad.jpg or .mp4">
         <div class="grid2"><div><label class="l">Click-through link (optional)</label><input class="field" data-f="clickUrl" value="${esc(p.clickUrl)}" placeholder="https://…"></div>
         <div><label class="l">Show for (seconds)</label><input class="field" data-f="seconds" type="number" min="3" max="60" value="${esc(p.seconds || 8)}"></div></div>`}
    <div class="trow" style="margin-top:6px"><div>Enabled</div><button class="sw ${p.enabled !== false ? 'on' : ''}" data-en role="switch" aria-checked="${p.enabled !== false}"></button></div>
    <div class="mini-btns"><button data-test>▶ Test</button><button data-up ${i === 0 ? 'disabled' : ''}>↑</button><button data-dn ${i === cfg.providers.length - 1 ? 'disabled' : ''}>↓</button><button class="del" data-rm>Remove</button></div>
  </div>`;
}

function syncFields() {
  cfg.everyN = +($('#evN')?.value || cfg.everyN || 1);
  cfg.onFail = $('#onFail')?.value || cfg.onFail;
  $$('.prov').forEach(el => {
    const p = cfg.providers[+el.dataset.i];
    $$('[data-f]', el).forEach(f => { p[f.dataset.f] = f.type === 'number' ? +f.value : f.value.trim(); });
  });
}

$('#aMain').addEventListener('click', async e => {
  if (tab !== 'ads') return;
  const sw = e.target.closest('.sw[data-k]');
  if (sw) { syncFields(); cfg[sw.dataset.k] = !cfg[sw.dataset.k]; return drawAds(); }
  const add = e.target.closest('[data-add]')?.dataset.add;
  if (add) {
    syncFields();
    cfg.providers.push(add === 'vast' ? { id: 'p' + Date.now(), type: 'vast', name: 'Video ad', tagUrl: '', enabled: true }
      : add === 'script' ? { id: 'p' + Date.now(), type: 'script', name: 'Ad network', scriptUrl: '', attrs: '', callFn: '', enabled: true }
      : add === 'custom' ? { id: 'p' + Date.now(), type: 'custom', name: 'My ad', mediaUrl: '', clickUrl: '', seconds: 8, enabled: true }
      : { id: 'p' + Date.now(), type: 'vast', name: 'Google test ad (testing only)', tagUrl: GOOGLE_TEST_TAG, enabled: true });
    return drawAds();
  }
  const prov = e.target.closest('.prov'); if (!prov) { if (e.target.id === 'saveAds') save(); return; }
  const i = +prov.dataset.i;
  syncFields();
  if (e.target.closest('[data-en]')) { cfg.providers[i].enabled = cfg.providers[i].enabled === false; drawAds(); }
  else if (e.target.closest('[data-rm]')) { cfg.providers.splice(i, 1); drawAds(); }
  else if (e.target.closest('[data-up]') && i > 0) { [cfg.providers[i - 1], cfg.providers[i]] = [cfg.providers[i], cfg.providers[i - 1]]; drawAds(); }
  else if (e.target.closest('[data-dn]') && i < cfg.providers.length - 1) { [cfg.providers[i + 1], cfg.providers[i]] = [cfg.providers[i], cfg.providers[i + 1]]; drawAds(); }
  else if (e.target.closest('[data-test]')) {
    const p = cfg.providers[i];
    if ((p.type === 'vast' && !p.tagUrl) || (p.type === 'custom' && !p.mediaUrl) || (p.type === 'script' && (!p.scriptUrl || !p.callFn))) return toast('Fill in the ad details first');
    const r = await testProvider(p);
    toast(r === 'done' ? 'Ad played successfully ✓' : r === 'cancel' ? 'Test closed' : (adDebug.error || 'The ad could not be loaded.'), r === 'error' ? 7000 : 3600);
  }
});

async function save() {
  syncFields();
  for (const p of cfg.providers) {
    if (p.enabled !== false && ((p.type === 'vast' && !/^https:\/\//.test(p.tagUrl || '')) || (p.type === 'script' && (!/^(https:)?\/\//.test(p.scriptUrl || '') || !/^[A-Za-z_$][\w$.]*$/.test(p.callFn || ''))) || (p.type === 'custom' && !/^https?:\/\//.test(p.mediaUrl || '')))) return toast(`“${p.name || 'A provider'}” needs a valid https:// link (or switch it off)`, 4200);
  }
  const b = $('#saveAds'); b.disabled = true; b.textContent = 'Saving…';
  try { await cloud.saveAdsConfig(cfg); toast('Ad settings saved ✓'); }
  catch (e) { console.warn(e); toast('Could not save: ' + (e.code === 'permission-denied' ? 'this account is not an admin in Firestore' : e.message), 5000); }
  finally { b.disabled = false; b.textContent = 'Save ad settings'; }
}

/* ═════ SONGS ═════ */
async function drawSongs() {
  const m = $('#aMain');
  m.innerHTML = `<div class="card"><h3>Add a song to the online library</h3>
    <p>${cloud.storageOn ? 'Upload an audio file, or paste a direct link to one. Everyone sees it in the Online tab.' : cloud.isCloud ? 'Paste a direct link to an audio file (it must allow cross-origin downloads). Everyone sees it in the Online tab. File upload is off on the free Firebase plan.' : 'Demo mode: paste a direct link to an audio file (it must allow cross-origin downloads).'}</p>
    <form id="songForm"><label class="l">Title</label><input class="field" name="title" required placeholder="Song title">
    <label class="l">Artist</label><input class="field" name="artist" placeholder="Artist name">
    ${cloud.storageOn ? `<label class="l">Audio file</label><input class="field" name="file" type="file" accept="audio/*">` : ''}
    <label class="l">${cloud.storageOn ? 'Or direct audio link' : 'Direct audio link'}</label><input class="field" name="url" type="url" placeholder="https://…/song.mp3">
    <div class="progress" id="upProg" hidden><i></i></div>
    <button class="btn full" style="margin-top:14px" id="songBtn">Add song</button></form></div>
    <div class="card"><h3>Import many songs at once</h3>
    <p>Upload songs to a <b>public</b> GitHub repo (many at a time), name them like <code>artist-song-title.mp3</code>, then add them all here in one go. Only songs you have permission to share.</p>
    <label class="l">GitHub repo</label><input class="field" id="repoIn" value="${esc(defaultRepo())}" placeholder="owner/repo" autocapitalize="off" spellcheck="false">
    <button class="btn full" style="margin-top:12px" id="repoFind">Find songs</button><div id="repoOut" style="margin-top:12px"></div></div>
    <div class="card"><h3>Library</h3><div id="songList"><p class="muted">Loading…</p></div></div>`;
  loadSongList();
  $('#repoFind').onclick = findRepoSongs;
  $('#songForm').onsubmit = async ev => {
    ev.preventDefault();
    const f = new FormData(ev.target); const file = f.get('file'); const url = String(f.get('url') || '').trim();
    const hasFile = file && file.size > 0;
    if (!hasFile && !url) return toast('Choose a file or paste a link');
    const btn = $('#songBtn'), prog = $('#upProg');
    btn.disabled = true; btn.textContent = 'Adding…'; prog.hidden = !hasFile;
    try {
      await cloud.adminAddSong({ title: String(f.get('title')).trim(), artist: String(f.get('artist') || '').trim() || 'Unknown artist', url, file: hasFile ? file : null },
        p => { $('i', prog).style.width = Math.round(p * 100) + '%'; });
      toast('Song added ✓'); ev.target.reset(); prog.hidden = true; loadSongList();
    } catch (e) { console.warn(e); toast(e.code === 'storage/unauthorized' || e.code === 'permission-denied' ? 'This account is not an admin' : e.message, 5000); }
    finally { btn.disabled = false; btn.textContent = 'Add song'; }
  };
}

const defaultRepo = () => { try { const v = localStorage.getItem('fp_admin_repo'); if (v) return v; } catch {} return (location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : 'owner') + '/fast-play-music'; };
let found = [];
async function findRepoSongs() {
  const btn = $('#repoFind'), out = $('#repoOut'), spec = $('#repoIn').value.trim();
  btn.disabled = true; btn.textContent = 'Looking…'; out.innerHTML = '';
  try {
    found = await cloud.listRepoSongs(spec);
    try { localStorage.setItem('fp_admin_repo', spec); } catch {}
    const fresh = found.filter(x => !x.exists).length;
    if (!found.length) out.innerHTML = '<p class="muted" style="margin:0">No audio files (mp3, m4a, wav, ogg…) found in the top folder of that repo.</p>';
    else out.innerHTML = `<p class="muted small" style="margin:0 0 6px">${found.length} song file${found.length > 1 ? 's' : ''} found · ${fresh} new</p>` +
      found.map((x, i) => `<label class="songrow" style="cursor:pointer"><input type="checkbox" data-i="${i}" ${x.exists ? 'disabled' : 'checked'} style="width:20px;height:20px;flex:none"><div class="meta"><b>${esc(x.title)}</b><span>${esc(x.artist)} · ${esc(x.name)}${x.exists ? ' · already added' : ''}</span></div></label>`).join('') +
      (fresh ? `<button class="btn full" style="margin-top:12px" id="repoAdd">Add selected songs</button>` : '');
    const add = $('#repoAdd');
    if (add) add.onclick = async () => {
      const pick = [...out.querySelectorAll('input[type=checkbox]:checked')].map(c => found[+c.dataset.i]);
      if (!pick.length) return toast('Tick at least one song');
      add.disabled = true; add.textContent = 'Adding…';
      try { await cloud.adminAddSongs(pick); toast(`${pick.length} song${pick.length > 1 ? 's' : ''} added ✓`); out.innerHTML = ''; loadSongList(); }
      catch (e) { console.warn(e); toast(e.code === 'permission-denied' ? 'This account is not an admin' : e.message, 5000); add.disabled = false; add.textContent = 'Add selected songs'; }
    };
  } catch (e) { out.innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
  finally { btn.disabled = false; btn.textContent = 'Find songs'; }
}

let songMap = new Map();
async function loadSongList() {
  const box = $('#songList'); if (!box) return;
  const list = await cloud.getCatalog();
  songMap = new Map(list.map(x => [x.id, x]));
  const own = list.filter(s => !String(s.id).startsWith('demo-'));
  const demo = list.filter(s => String(s.id).startsWith('demo-'));
  box.innerHTML = (own.length ? own.map(songRow).join('') : '<p class="muted" style="margin:0">No songs yet.</p>') +
    (demo.length ? `<p class="muted small" style="margin:14px 0 4px">Built-in demo songs (shown only in demo mode)</p>${demo.map(s => songRow(s, true)).join('')}` : '');
  box.onclick = async e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) {
      const s0 = songMap.get(ed.dataset.edit); if (!s0) return;
      const title = prompt('Song title', s0.title); if (title === null) return;
      const artist = prompt('Artist', s0.artist || ''); if (artist === null) return;
      if (!title.trim()) return toast('The title can not be empty');
      try { await cloud.adminUpdateSong(s0.id, { title: title.trim(), artist: artist.trim() || 'Unknown artist' }); toast('Saved ✓'); loadSongList(); }
      catch (err) { toast(err.code === 'permission-denied' ? 'This account is not an admin' : err.message, 5000); }
      return;
    }
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (!confirm('Remove this song from the online library? People who already downloaded it keep their copy.')) return;
    try { await cloud.adminDeleteSong(b.dataset.del); toast('Removed'); loadSongList(); } catch (err) { toast(err.message); }
  };
}
const songRow = (s, demo) => `<div class="songrow"><div class="meta"><b>${esc(s.title)}</b><span>${esc(s.artist || '')}</span></div>${demo ? '' : `<button class="chip" data-edit="${esc(s.id)}">Edit</button><button class="chip" data-del="${esc(s.id)}" style="color:var(--danger)">Remove</button>`}</div>`;

/* ═════ SETUP ═════ */
function drawSetup() {
  const base = location.origin + location.pathname.replace(/admin(\.html)?\/?$/, '');
  const row = (ok, t, d) => `<li><span class="${ok ? 'ok' : 'bad'}">${ok ? '●' : '○'}</span><div><b>${t}</b><div class="muted small">${d}</div></div></li>`;
  $('#aMain').innerHTML = `<div class="card"><h3>Status</h3><ul class="status">
    ${row(cloud.isCloud, 'Cloud connection (Firebase)', cloud.isCloud ? 'Connected – Google sign-in, restore on new phones and the shared library are active.' : 'Not set up – app runs in demo mode. Paste your Firebase config in <code>config.js</code>.')}
    ${row(cloud.isCloud ? !!adminEmail : true, 'Admin account', cloud.isCloud ? esc(adminEmail || 'Not signed in') : 'Demo mode PIN')}
    ${row(location.protocol === 'https:' || location.hostname === 'localhost', 'Secure hosting (https)', location.protocol === 'https:' ? 'Yes – the app can be installed on phones.' : 'Host the folder on https (e.g. Netlify) so phones can install the app.')}
    ${row((cfg?.providers || []).some(p => p.enabled !== false), 'Ad provider', (cfg?.providers || []).filter(p => p.enabled !== false).length + ' active provider(s)')}
  </ul></div>
  <div class="card"><h3>Share the app</h3><p>Send this link to your users. Opening it on Android Chrome offers “Install app”.</p><div class="field" style="user-select:all;word-break:break-all">${esc(base)}</div>
    <div class="mini-btns"><button id="cp">Copy link</button><a href="${esc(base)}" style="text-decoration:none"><button type="button">Open app</button></a></div></div>
  <div class="card"><h3>About</h3><p style="margin:0">Fast Play ${esc(APP.version)}</p></div>`;
  $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(base); toast('Link copied'); } catch { toast('Select the link and copy it'); } };
}

/* ═════ start ═════ */
(function start() {
  if (sessionStorage.getItem('fp_admin_pw_ok') === '1') return continueStart();
  showPassword();
})();

async function continueStart() {
  if (cloud.isCloud) {
    await cloud.init();
    const u = cloud.cachedUser();
    if (u?.mode === 'firebase') {
      // Wait for Firebase to restore its session, then check the admin list
      await new Promise(res => { let done = false; cloud.watchAuth(fu => { if (!done) { done = true; res(fu); } }); setTimeout(() => { if (!done) { done = true; res(null); } }, 4000); });
      if (await cloud.adminIsAllowed()) { adminEmail = u.email; return open(); }
    }
    return showGate();
  }
  showGate();
}
