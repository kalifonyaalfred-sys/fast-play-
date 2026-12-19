// Short ad shown before every download (rules come from the admin site).
//
// Provider types
//   vast   – a video-ad tag URL (VAST/VMAP). Played with Google's IMA SDK, which works with
//            Google Ad Manager / AdSense-for-video tags and any network that gives you a VAST tag.
//   script – an ad network's own SDK (e.g. Monetag): their script URL + the function it provides to show an ad
//   custom – your own image or video ad (with optional click-through link) shown for N seconds.

import * as cloud from './cloud.js';

// Why the last ad failed (shown by the admin page's Test button)
export const adDebug = { error: '' };

const STYLE = `
.fp-ad{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:16px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.fp-ad *{box-sizing:border-box}
.fp-ad-card{width:100%;max-width:560px;background:#111;border-radius:18px;overflow:hidden;color:#fff;box-shadow:0 20px 60px #000a}
.fp-ad-top{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;font-size:13px;color:#cbd5e1}
.fp-ad-top b{background:#facc15;color:#111;border-radius:6px;padding:2px 7px;font-size:11px;letter-spacing:.04em}
.fp-ad-x{background:none;border:0;color:#cbd5e1;font-size:22px;line-height:1;padding:2px 8px;cursor:pointer}
.fp-ad-stage{position:relative;width:100%;aspect-ratio:16/9;background:#000;display:flex;align-items:center;justify-content:center;overflow:hidden}
.fp-ad-stage video,.fp-ad-stage img{width:100%;height:100%;object-fit:contain;display:block}
.fp-ad-ima{position:absolute;inset:0}
.fp-ad-foot{padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px}
.fp-ad-btn{background:#38bdf8;color:#04121c;border:0;border-radius:999px;padding:10px 18px;font-weight:700;font-size:14px;cursor:pointer}
.fp-ad-btn[disabled]{opacity:.45;cursor:not-allowed}
`;

function overlay(label) {
  if (!document.getElementById('fp-ad-style')) {
    const s = document.createElement('style'); s.id = 'fp-ad-style'; s.textContent = STYLE; document.head.appendChild(s);
  }
  const root = document.createElement('div');
  root.className = 'fp-ad';
  root.innerHTML = `
    <div class="fp-ad-card" role="dialog" aria-modal="true" aria-label="Advertisement">
      <div class="fp-ad-top"><span><b>AD</b>&nbsp; ${label}</span><button class="fp-ad-x" aria-label="Cancel">×</button></div>
      <div class="fp-ad-stage"><video playsinline muted style="display:none"></video><div class="fp-ad-ima"></div><div class="fp-ad-custom"></div></div>
      <div class="fp-ad-foot"><span class="fp-ad-msg">Loading ad…</span><button class="fp-ad-btn" disabled>Continue</button></div>
    </div>`;
  document.body.appendChild(root);
  const ui = {
    root,
    stage: root.querySelector('.fp-ad-ima'),
    video: root.querySelector('video'),
    custom: root.querySelector('.fp-ad-custom'),
    msg: root.querySelector('.fp-ad-msg'),
    btn: root.querySelector('.fp-ad-btn'),
    cancelled: false,
    onCancel: null,
    close() { root.remove(); }
  };
  root.querySelector('.fp-ad-x').onclick = () => { ui.cancelled = true; ui.onCancel && ui.onCancel(); };
  return ui;
}

/* ── IMA (VAST) ── */
function loadIma() {
  if (window.google?.ima) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://imasdk.googleapis.com/js/sdkloader/ima3.js';
    s.onload = res; s.onerror = () => rej(new Error('IMA blocked'));
    document.head.appendChild(s);
    setTimeout(() => rej(new Error('IMA timeout')), 8000);
  });
}

function prepTag(tag) {
  return tag.replace(/\{\{timestamp\}\}|\[timestamp\]|\[CACHEBUSTER\]/gi, Date.now())
            .replace(/correlator=(&|$)/, `correlator=${Date.now()}$1`);
}

async function showVast(ui, p) {
  ui.msg.textContent = 'Loading ad…';
  await loadIma();
  return new Promise(resolve => {
    let done = false, started = false, mgr = null;
    const finish = r => {
      if (done) return; done = true;
      clearTimeout(t1); clearTimeout(t2);
      try { mgr && mgr.destroy(); } catch {}
      resolve(r);
    };
    const t1 = setTimeout(() => { if (!started) { adDebug.error = 'The ad took too long to start (12 s). Check the tag and your connection.'; finish('error'); } }, 12000);
    const t2 = setTimeout(() => finish('done'), 150000);
    ui.onCancel = () => finish('cancel');
    ui.video.style.display = 'block';
    ui.video.muted = false;
    const rect = ui.stage.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width)), h = Math.max(170, Math.round(rect.height));
    const ima = window.google.ima;
    const adc = new ima.AdDisplayContainer(ui.stage, ui.video);
    adc.initialize();
    const loader = new ima.AdsLoader(adc);
    loader.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, e => { adDebug.error = 'The ad network returned no ad: ' + (e?.getError?.()?.getMessage?.() || 'unknown reason') + '. Check the VAST tag.'; finish('error'); }, false);
    loader.addEventListener(ima.AdsManagerLoadedEvent.Type.ADS_MANAGER_LOADED, e => {
      mgr = e.getAdsManager(ui.video);
      mgr.addEventListener(ima.AdErrorEvent.Type.AD_ERROR, e => { adDebug.error = 'The ad could not play: ' + (e?.getError?.()?.getMessage?.() || 'unknown reason'); finish('error'); });
      mgr.addEventListener(ima.AdEvent.Type.STARTED, () => { started = true; ui.msg.textContent = 'Your download starts right after this ad'; });
      mgr.addEventListener(ima.AdEvent.Type.ALL_ADS_COMPLETED, () => finish('done'));
      mgr.addEventListener(ima.AdEvent.Type.SKIPPED, () => finish('done'));
      try { mgr.init(w, h, ima.ViewMode.NORMAL); mgr.start(); } catch { finish('error'); }
    });
    const req = new ima.AdsRequest();
    req.adTagUrl = prepTag(p.tagUrl);
    req.linearAdSlotWidth = w; req.linearAdSlotHeight = h;
    req.nonLinearAdSlotWidth = w; req.nonLinearAdSlotHeight = Math.round(h / 3);
    loader.requestAds(req);
  });
}

/* ── ad-network script (Monetag and similar): load their script, call their show function ── */
function loadAdScript(p) {
  return new Promise((res, rej) => {
    const id = 'fp-adscript-' + (String(p.id || '') + String(p.scriptUrl) + String(p.attrs || '')).replace(/\W+/g, '').slice(-80);
    if (document.getElementById(id)) return res();
    const s = document.createElement('script');
    s.id = id; s.src = p.scriptUrl; s.async = true;
    String(p.attrs || '').split('\n').forEach(line => {
      const m = line.trim().match(/^([\w-]+)\s*=\s*(.+)$/);
      if (m) s.setAttribute(m[1], m[2].trim().replace(/^["']|["']$/g, ''));
    });
    s.onload = () => res();
    s.onerror = () => { s.remove(); rej(new Error('The ad script could not load. Check the script URL, or an ad blocker / network is blocking it.')); };
    document.head.appendChild(s);
  });
}

async function showScript(ui, p) {
  ui.root.style.visibility = 'hidden';            // the network draws its own full-screen ad
  try {
    await loadAdScript(p);
    const fn = window[p.callFn];
    if (typeof fn !== 'function') throw new Error('The script loaded, but the function "' + p.callFn + '" was not found. Check the function name.');
    await Promise.race([Promise.resolve(fn()), new Promise((_, rej) => setTimeout(() => rej(new Error('The ad network did not answer within 90 seconds.')), 90000))]);
    return 'done';
  } catch (e) { adDebug.error = e.message; console.warn('Ad script failed:', e.message); return 'error'; }
  finally { ui.root.style.visibility = ''; }
}

/* ── custom image / video ── */
function showCustom(ui, p) {
  return new Promise(resolve => {
    let done = false;
    const finish = r => { if (!done) { done = true; clearInterval(timer); resolve(r); } };
    ui.onCancel = () => finish('cancel');
    const secs = Math.max(3, Math.min(60, +p.seconds || 8));
    let left = secs, timer = null;
    const isVideo = p.mediaType === 'video' || /\.(mp4|webm|m4v)(\?|$)/i.test(p.mediaUrl || '');
    const link = p.clickUrl ? (inner) => `<a href="${p.clickUrl}" target="_blank" rel="noopener" style="display:block;width:100%;height:100%">${inner}</a>` : (x) => x;
    if (!p.mediaUrl) { adDebug.error = 'No image or video link set.'; return finish('error'); }
    ui.custom.style.cssText = 'position:absolute;inset:0';
    if (isVideo) {
      ui.custom.innerHTML = link(`<video src="${p.mediaUrl}" autoplay playsinline style="width:100%;height:100%;object-fit:contain"></video>`);
      const v = ui.custom.querySelector('video');
      v.onerror = () => { adDebug.error = 'The ad video could not be loaded. Check the link.'; finish('error'); };
      v.onended = () => { left = 0; tick(); };
      v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    } else {
      ui.custom.innerHTML = link(`<img alt="Advertisement" src="${p.mediaUrl}" style="width:100%;height:100%;object-fit:contain">`);
      ui.custom.querySelector('img').onerror = () => { adDebug.error = 'The ad image could not be loaded. Check the link.'; finish('error'); };
    }
    function tick() {
      if (left > 0) { ui.msg.textContent = `Download starts in ${left}s`; ui.btn.disabled = true; }
      else { ui.msg.textContent = 'Thanks for watching!'; ui.btn.disabled = false; clearInterval(timer); }
    }
    tick();
    timer = setInterval(() => { left--; tick(); }, 1000);
    ui.btn.onclick = () => finish('done');
  });
}

async function show(ui, p) {
  try {
    adDebug.error = ''; ui.custom.innerHTML = ''; ui.custom.style.cssText = ''; ui.video.style.display = 'none'; ui.btn.disabled = true; ui.btn.onclick = null;
    return p.type === 'vast' ? await showVast(ui, p) : p.type === 'script' ? await showScript(ui, p) : await showCustom(ui, p);
  } catch (e) { adDebug.error = adDebug.error || e.message; console.warn('Ad failed:', e.message); return 'error'; }
}

/** Plays a single provider on its own (used by the admin "Test" button). */
export async function testProvider(p) {
  const ui = overlay(p.name || 'Test ad');
  const r = await show(ui, p);
  ui.close();
  return r;
}

/**
 * Call before a download. Resolves { ok:boolean, cancelled?:boolean, failed?:boolean }.
 * ok === true → go ahead and download.
 */
export async function runAdGate() {
  let cfg;
  try { cfg = await cloud.getAdsConfig(); } catch { cfg = cloud.DEFAULT_ADS; }
  if (!cfg.enabled || !cfg.requireBeforeDownload) return { ok: true, skipped: true };

  const n = +localStorage.getItem('fp_dl_count') || 0;
  localStorage.setItem('fp_dl_count', String(n + 1));
  if (n % Math.max(1, +cfg.everyN || 1) !== 0) return { ok: true, skipped: true };

  const list = (cfg.providers || []).filter(p => p.enabled !== false);
  if (!list.length) return { ok: true, skipped: true };

  const ui = overlay('Sponsored');
  try {
    for (const p of list) {
      const r = await show(ui, p);
      if (r === 'done') return { ok: true };
      if (r === 'cancel' || ui.cancelled) return { ok: false, cancelled: true };
    }
    return { ok: cfg.onFail !== 'block', failed: true };
  } finally { ui.close(); }
}
