// Fast Play service worker: makes the app open offline and receives songs shared from WhatsApp & other apps.
const VERSION = 'fp-v1.3.1';
const SHELL = [
  './', 'index.html', 'app.css',
  'app.js', 'cloud.js', 'db.js', 'ads.js', 'player.js', 'config.js',
  'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'admin.html', 'admin.js', 'admin.css', 'songs.json'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== 'fp-share' && k !== 'fp-runtime') await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // A song / link shared into Fast Play from another app (Android share sheet)
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith(handleShare(req));
    return;
  }
  if (req.method !== 'GET') return;

  // Firebase SDK files: cache so sign-in screens still load offline
  if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) {
    e.respondWith(caches.open('fp-runtime').then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
    }));
    return;
  }

  if (url.origin !== location.origin) return;          // ads, firebase APIs, storage: always network
  if (/\.(wav|mp3|m4a|ogg|opus|aac|flac)$/i.test(url.pathname)) return; // demo audio is stored by the app itself

  // Pages: network first, fall back to the cached copy when offline
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        const c = await caches.open(VERSION); c.put(req, res.clone()).catch(() => {});
        return res;
      } catch {
        const c = await caches.open(VERSION);
        return (await c.match(req, { ignoreSearch: true })) || (await c.match(url.pathname.includes('/admin') ? 'admin.html' : 'index.html')) || Response.error();
      }
    })());
    return;
  }

  // Everything else: cached copy right away, refreshed in the background
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || Response.error();
  })());
});

async function handleShare(req) {
  try {
    const form = await req.formData();
    const cache = await caches.open('fp-share');
    let n = 0;
    for (const f of form.getAll('audio')) {
      if (!(f instanceof File)) continue;
      await cache.put(new Request(new URL(`./shared/${Date.now()}-${n++}`, self.registration.scope)), new Response(f, {
        headers: { 'content-type': f.type || 'audio/mpeg', 'x-filename': encodeURIComponent(f.name || 'shared-song') }
      }));
    }
    const text = [form.get('text'), form.get('url')].filter(Boolean).join(' ');
    const m = text.match(/[?&]song=([^&\s]+)/);
    const base = self.registration.scope;
    if (n > 0) return Response.redirect(base + '?shared=1', 303);
    if (m) return Response.redirect(base + '?song=' + m[1], 303);
    return Response.redirect(base + '?sharedtext=1', 303);
  } catch (e) {
    return Response.redirect(self.registration.scope, 303);
  }
}
