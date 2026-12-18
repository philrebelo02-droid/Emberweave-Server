/* Emberweave Heroes service worker.
   Network-first for the app so pushed updates reach players immediately,
   with a cache fallback so the installed app still opens offline.            */

/* 30 Aug (v308) — WHY THE GAME GOT SLOW TO OPEN.
   There used to be ONE cache, named after the build, and `activate` deleted every cache that
   wasn't the current one. Every deploy bumps the build, so every deploy threw away the ENTIRE
   art cache — about 20 MB of sprite sheets for a single campaign battle — and the next open
   re-downloaded all of it over the player's connection. Ship twice in an afternoon and the
   player pays that twice.
   The art does not change when the code does. So it now lives in its own cache that SURVIVES
   deploys, and only the shell (the HTML, icons, manifest) is versioned. Sheets are served from
   cache instantly and revalidated in the background, so a genuinely changed file is picked up on
   the next open instead of never — and a ?v= bumped URL is a new key anyway, so it is fetched
   immediately. */
const BUILD='1797609969616';
const SHELL_CACHE = 'ember-shell-' + BUILD;   // versioned: wiped on every deploy
const ASSET_CACHE = 'ember-assets-v1';        // persistent: survives deploys
/* v1491 FIRST DOWNLOAD (Phil 4 Dec 2026: "Increase ... the speed for download"): the install no longer pre-downloads the three big
   home-screen icons (icon-512 497 KB, icon-512-maskable 528 KB, apple-touch-icon 76 KB = 1.1 MB, a third of a new player's first screen
   after the page itself). They are only read when the game is added to a home screen, and the phone asks for them then (manifest /
   <link rel=apple-touch-icon>, Cloudflare-stored .png). icon-192 stays: it is the page's own tab icon (offline too). Same files, same art. */
const SHELL = ['/play', '/', '/manifest.webmanifest', '/icon-192.png?v=lumi1', '/hero-profiles.js?v=r1263', '/hero-paths.js?v=r1263'];

/* v1490 EDGE CACHE (Phil 4 Dec 2026: "Make all downloads go through either their own internet or cloudfare"). Cloudflare stores a file
   by its extension and skips .json / .glb / .m4a / .wav (cf-cache-status DYNAMIC: every phone's copy came from the house). The server
   answers the SAME file at <path>.bin, which Cloudflare does store, so the worker asks for that and hands the page the answer as if
   it were the original URL (same bytes, same Content-Type). An older server without the .bin path (404) -> the original URL, as before. */
const EDGE_ALIAS = /^\/(?:assets\/.+|lang\/[^/]+|patchnotes)\.(?:json|glb|gltf|m4a|wav)$/;
function edgeFetch(req) {
  const url = new URL(req.url);
  if (url.origin !== location.origin || !EDGE_ALIAS.test(url.pathname) || req.headers.has('range')) return fetch(req);
  if (url.pathname === '/patchnotes.json' && !url.searchParams.has('v')) return fetch(req);
  url.pathname += '.bin';
  return fetch(url.href, { credentials: 'same-origin', cache: req.cache === 'only-if-cached' ? 'default' : req.cache })
    .then(res => (res && res.ok) ? res : fetch(req), () => fetch(req));
}
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL_CACHE).then(c => c.addAll(SHELL).catch(()=>{})));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== SHELL_CACHE && k !== ASSET_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/')) return;                                   // never cache API calls
  if (url.pathname.endsWith('/version.json')) {                                   // always live
    e.respondWith(fetch(req).catch(()=>new Response('{}',{headers:{'Content-Type':'application/json'}})));
    return;
  }
  const isDoc = req.mode === 'navigate' || (req.destination === '' && url.pathname === '/') || req.destination === 'document';
  /* v1265: a language file (/lang/<code>.json?v=<hash>) is versioned like art - kept in the persistent cache, never re-fetched for the same ?v= */
  const isOwnAsset = url.origin === location.origin && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/lang/'));

  // ART: stale-while-revalidate out of the persistent cache. A hit returns with no network round
  // trip at all (this is what stops sprite sheets popping in on a slow phone); the refresh happens
  // afterwards and lands for the next open.
  // v605: video is streamed with Range requests; the Cache API cannot store a 206, so let the browser fetch it directly.
  if (isOwnAsset && /\.(mp4|webm)$/i.test(url.pathname)) return;
  // v1124: the same for any Range request (the lore narration's <audio> element streams .m4a by Range) - a 206 cannot be cached
  // and a cached whole file must not answer a Range. Ult lines are fetched whole (no Range) and stay cached like art.
  /* v1159: MUSIC streams by Range too (an <audio> element). Update all features saves each song whole; a Range read of a saved song is
     answered from that copy as a 206 slice, so a downloaded song plays from the device. Not saved -> the network, uncached, as before. */
  if (isOwnAsset && req.headers.has('range') && url.pathname.startsWith('/assets/audio/music/')) {
    e.respondWith(caches.open(ASSET_CACHE).then(c => c.match(req.url)).then(hit => {
      if (!hit) return fetch(req);
      return hit.arrayBuffer().then(buf => {
        const m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || ''), n = buf.byteLength;
        let a = m && m[1] !== '' ? +m[1] : 0, z = m && m[2] !== '' ? +m[2] : n - 1;
        if (m && m[1] === '' && m[2] !== '') { a = Math.max(0, n - +m[2]); z = n - 1; }
        if (!(a < n)) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + n } });
        z = Math.min(z, n - 1);
        return new Response(buf.slice(a, z + 1), { status: 206, headers: { 'Content-Type': hit.headers.get('Content-Type') || 'audio/mpeg',
          'Content-Range': 'bytes ' + a + '-' + z + '/' + n, 'Content-Length': String(z - a + 1), 'Accept-Ranges': 'bytes' } });
      });
    }).catch(() => fetch(req)));
    return;
  }
  if (isOwnAsset && req.headers.has('range')) return;
  if (isOwnAsset && /^\/lang\/[a-z]{2}(?:-[A-Za-z]{2,4})?\.talents\.json$/.test(url.pathname)) {
    e.respondWith(caches.open(ASSET_CACHE).then(async cache => {
      const current = await cache.match(req);
      if (current) return current;
      try {
        const response = await edgeFetch(req);
        if (response.ok) {
          await cache.put(req, response.clone()).catch(()=>{});
          return response;
        }
        if (response.status < 500) return response;
      } catch (_) {}
      const versions = await cache.keys(req, {ignoreSearch:true});
      const previous = versions.length ? await cache.match(versions[versions.length-1]) : null;
      if (!previous) return Response.error();
      return new Response(previous.body, {headers:{
        'Content-Type':'application/json; charset=utf-8',
        'Cache-Control':'no-store',
        'X-Emberweave-Lang-Stale':'1',
      }});
    }));
    return;
  }
  if (isOwnAsset) {
    // v576 (Phil: "it should only allow me to download new content"). A ?v= URL is IMMUTABLE by
    // protocol - SHIPPING RULE 2.5 forbids reusing a version number, so a bumped asset is a new
    // key, never new bytes under an old one. Revalidating one in the background re-downloaded the
    // whole library as the player played. A versioned hit is now served and left alone; only an
    // UNversioned asset still gets the stale-while-revalidate treatment.
    const versioned = url.searchParams.has('v');
    e.respondWith(
      caches.open(ASSET_CACHE).then(c => c.match(req).then(hit => {
        if (hit && versioned) return hit;                                          // immutable: done
        const net = edgeFetch(req).then(res => {
          if (res && res.ok) c.put(req, res.clone()).catch(()=>{});
          return res;
        }).catch(() => hit);
        if (hit) { e.waitUntil(net.catch(()=>{})); return hit; }                   // instant, refresh in background
        return net;
      }))
    );
    return;
  }

  /* v1490: the page's code + style chunks (/b/<build>/<sha256>.js|.css) never change under their URL - cache first, kept with this
     build's shell (wiped with it on the next deploy), so the installed app also opens offline. */
  if (url.origin === location.origin && url.pathname.startsWith('/b/')) {
    e.respondWith(caches.open(SHELL_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) c.put(req, res.clone()).catch(()=>{});
      return res;
    }))));
    return;
  }
  /* v1490: the patch notes at ?v=<build> come from Cloudflare (.bin, see edgeFetch); offline -> the last copy, as before */
  if (url.origin === location.origin && url.pathname === '/patchnotes.json' && url.searchParams.has('v')) {
    e.respondWith(edgeFetch(req).then(res => {
      const copy = res.clone();
      caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(()=>{});
      return res;
    }).catch(() => caches.match(req).then(m => m || Response.error())));
    return;
  }

  // APP SHELL: network-first so a pushed update always wins, cache as the offline fallback.
  /* v1141: 'no-cache' REVALIDATES the page (If-None-Match -> 304, no body, when nothing was deployed) where 'reload' downloaded the whole
     ~1 MB page on every launch. The server's ETag is a hash of the bytes, so a deploy always gets the new page. */
  const fetchOpts = isDoc ? { cache: 'no-cache' } : {};
  e.respondWith(
    fetch(new Request(req, fetchOpts)).then(res => {
      const copy = res.clone();
      caches.open(SHELL_CACHE).then(c => c.put(req, copy)).catch(()=>{});
      return res;
    }).catch(() => caches.match(req).then(m => m || caches.match(isDoc ? '/play' : '/')))
  );
});

/* vNEXT NOTIFICATIONS (Phil 12 Dec 2026: "we need to add a notification system that can be toggled on and off, and put it in settings").
   A phone notification sent by the server (Web Push, server/notify.js) while the game is closed or in the background. The text arrives
   already in the player's language; tag = the kind, so a newer one of the same kind replaces the last (3 attacks show as one line).
   Tapping it brings the game forward (or opens it) and the page goes to the right place (castle reports, Arena, Group Attack, the whisper). */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = {}; }
  const kind = String((d.data && d.data.kind) || d.tag || 'game').slice(0, 16);
  e.waitUntil(self.registration.showNotification(String(d.title || 'Emberweave Heroes').slice(0, 60), {
    body: String(d.body || '').slice(0, 200), tag: kind, renotify: true,
    icon: '/icon-192.png?v=lumi1', badge: '/icon-192.png?v=lumi1',
    data: Object.assign({ kind }, d.data || {})
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  const kind = /^[a-z]{1,16}$/.test(String(data.kind || '')) ? data.kind : '';
  const name = String(data.name || '').slice(0, 24);
  const sub = /^[a-z]{1,16}$/.test(String(data.sub || '')) ? data.sub : '';
  const url = '/play' + (kind ? ('?notify=' + kind + (name ? '&nname=' + encodeURIComponent(name) : '') + (sub ? '&nsub=' + sub : '')) : '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) {
      if (new URL(c.url).origin !== location.origin) continue;
      try { c.postMessage({ ewNotify: { kind, name, sub } }); } catch (_) {}
      if ('focus' in c) return c.focus();
    }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
