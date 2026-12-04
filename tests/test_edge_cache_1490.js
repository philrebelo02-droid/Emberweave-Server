// v1490 EDGE CACHE (Phil 4 Dec 2026: "There should be almost nothing going through my internet except for having the servers themself
// up ... Make all downloads go through either their own internet or cloudfare"). Node only (no browser). Checks:
//   A. the split (server/edge-shell.js) on the real page: a small shell + .js/.css chunks; putting the chunks back rebuilds the file
//      BYTE FOR BYTE; every chunk compiles; same input -> same bytes; a new BUILD_ID changes EVERY versioned URL; a changed block
//      changes its own hash; the guard reloads once, then opens ?ew_full=1, and an eb script only recovers on a 404.
//   B. a real server.js: /play = the shell (no-cache), each chunk immutable with the right type, shell + served chunks = the file;
//      eb-tagged scripts immutable, a wrong eb -> 404 no-store; unknown chunk / other build -> 404 no-store; /play?ew_full=1 = the file;
//      headers per type (lang by its sha1 ?v=, .bin aliases for json/glb/m4a with Range, art, sound, video, patch notes, icons);
//      every /api/ answer is no-store; every URL the shell names ends in an extension Cloudflare stores by default.
//   C. sw.js in a sandbox: .json/.glb/.m4a under /assets and /lang (and versioned patch notes) are fetched at <path>.bin, a 404 falls
//      back to the original URL, Range requests and /api/ are left alone, /b/ chunks are cache-first, the precache list is unchanged.
//   D. tools/cluster/edge_warm.js against the local server: exit 0, every chunk + language pack answered.
// Usage: node tests/test_edge_cache_1490.js [repo dir]   exit 0 = every check passed.
// Control: on main (f0fb8b6fb, no server/edge-shell.js) the test stops at A with "server/edge-shell.js missing".
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), http = require('http'), zlib = require('zlib'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const done = () => { console.log((fail ? 'FAILED' : 'PASSED') + ': ' + pass + ' ok, ' + fail + ' failed'); process.exit(fail ? 1 : 0); };
const sha1_8 = b => crypto.createHash('sha1').update(b).digest('hex').slice(0, 8);
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');

if (!fs.existsSync(path.join(ROOT, 'server', 'edge-shell.js'))) { ok(false, 'server/edge-shell.js missing'); done(); }
const E = require(path.join(ROOT, 'server', 'edge-shell.js'));
const HTML = path.join(ROOT, 'emberweave-heroes.html');
const raw = fs.readFileSync(HTML), rawText = raw.toString('utf8');
const BUILD = E.buildIdOf(rawText);
const IMM = 'public, max-age=31536000, immutable';

// ------------------------------------------------------------------ A. THE SPLIT
console.log('A. split of the real page');
const tagOf = (p) => { const f = path.join(ROOT, p.replace(/^\//, '')); return fs.existsSync(f) ? sha256(fs.readFileSync(f)).slice(0, 10) : null; };
const A = E.split(raw, { fileTag: tagOf });
const shellA = A.shell.toString('utf8');
ok(!!BUILD && A.build === BUILD, 'the build in the URLs is the page\'s BUILD_ID (' + BUILD + ')');
ok(A.shell.length < 64 * 1024, 'the shell is small: ' + A.shell.length + ' B (the page is ' + raw.length + ' B)');
ok(zlib.brotliCompressSync(A.shell).length < 16 * 1024, 'the shell is under 16 KB brotli (' + zlib.brotliCompressSync(A.shell).length + ' B)');
const big = []; { const re = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi; let m; while ((m = re.exec(shellA))) if (Buffer.byteLength(m[3]) >= E.MOVE_MIN) big.push(m[1] + ' ' + m[3].length); }
ok(big.length === 0, 'no inline block of ' + E.MOVE_MIN + ' B or more is left in the shell', big.join(', '));
ok(A.moved.length >= 3 && A.moved.some(x => x.kind === 'style') && A.moved.reduce((a, x) => a + x.bytes, 0) > raw.length * 0.9, 'the big style + scripts moved out (' + A.moved.map(x => x.kind + ' ' + x.bytes).join(', ') + ')');
ok(E.inlineBack(A.shell, A.chunks) === rawText, 'shell + chunks put back = emberweave-heroes.html byte for byte (the browser runs the same program)');
let compiled = 0; for (const [n, c] of A.chunks) if (n.endsWith('.js')) { try { new vm.Script(c.buf.toString('utf8'), { filename: n }); compiled++; } catch (e) { ok(false, n + ' compiles', e.message); } }
ok(compiled === A.moved.filter(x => x.kind === 'script').length, 'every script chunk compiles (' + compiled + ')');
for (const [n, c] of A.chunks) ok(n === sha256(c.buf).slice(0, 16) + (n.endsWith('.js') ? '.js' : '.css'), 'chunk ' + n + ' is named by the sha256 of its bytes');
// order: the two head scripts (server switch, request timeout) still run first, inline, before the first chunk
const iSwitch = shellA.indexOf('window.EW_SVR=1'), iTimeout = shellA.indexOf('__ewTimeout'), iFirst = shellA.indexOf('/b/' + BUILD + '/'), iGuard = shellA.indexOf('window.__ewChunkFail=');
ok(iGuard > 0 && iGuard < iSwitch && iSwitch < iTimeout && iTimeout < iFirst, 'order: guard, server switch, request timeout (inline), then the chunks');
const srcOrder = (s) => [...s.matchAll(/<script[^>]*\ssrc="([^"?]+)/g)].map(m => m[1]);
const origSrc = srcOrder(rawText), shellSrc = srcOrder(shellA).filter(s => !s.startsWith('/b/'));
ok(JSON.stringify(origSrc) === JSON.stringify(shellSrc), 'every original <script src> is still there, in the same order (' + origSrc.length + ')');
ok(A.tagged.length === origSrc.filter(s => tagOf(s)).length && A.tagged.every(t => new RegExp('^' + BUILD + '-[0-9a-f]{10}$').test(t.eb)), 'each same-origin script carries eb=<build>-<sha256-10> (' + A.tagged.length + ')');
const A2 = E.split(raw, { fileTag: tagOf });
ok(A2.shell.equals(A.shell), 'the same file gives the same shell bytes (the ETag only moves with the file)');
// a new build changes every versioned URL
const B2 = '1999999999999';
const rawB = Buffer.from(rawText.replace(/const\s+BUILD_ID\s*=\s*'[^']+'/, "const BUILD_ID = '" + B2 + "'"), 'utf8');
const B = E.split(rawB, { fileTag: tagOf });
const urlsOf = (s) => [...s.toString('utf8').matchAll(/(?:src|href)="([^"]*(?:\/b\/|eb=)[^"]*)"/g)].map(m => m[1]);
const ua = urlsOf(A.shell), ub = urlsOf(B.shell);
ok(B.build === B2 && ua.length === ub.length && ua.length > 20 && ua.every(u => !ub.includes(u)), 'a new BUILD_ID changes EVERY versioned URL (' + ua.length + ' of ' + ua.length + ')');
ok([...A.chunks.keys()].filter(k => !B.chunks.has(k)).length === 1, 'only the chunk holding BUILD_ID changes its bytes; the others keep their hash (the build segment still moves their URL)');
const rawC = Buffer.from(rawText.replace('*{margin:0;padding:0;', '*{margin:0;padding:0px;'), 'utf8'), C = E.split(rawC, { fileTag: tagOf });
ok([...C.chunks.keys()].some(k => k.endsWith('.css') && !A.chunks.has(k)), 'one changed byte in the style gives the css chunk a new hash');
ok(E.ebMatches(A.tagged[0].eb, fs.readFileSync(path.join(ROOT, A.tagged[0].src.split('?')[0].slice(1)))) && !E.ebMatches(A.tagged[0].eb, Buffer.from('other bytes')) && !E.ebMatches('x', raw), 'ebMatches: true only for the bytes the tag was cut from');
ok(E.aliasTarget('assets/a/b.glb.bin') === 'assets/a/b.glb' && E.aliasTarget('lang/de.json.bin') === 'lang/de.json' && E.aliasTarget('assets/x.webp.bin') === null && E.aliasTarget('assets/x.glb') === null, 'aliasTarget: only json/glb/gltf/m4a/wav + .bin');
ok([...E.ALIAS_EXT].every(x => !E.EDGE_EXT.has(x)) && E.EDGE_EXT.has('bin') && E.EDGE_EXT.has('js') && E.EDGE_EXT.has('css'), 'the alias list is exactly the types Cloudflare skips; .bin/.js/.css are stored');
// the guard
function guardRun(state, fetchStatus) {
  const g = /<script>(\/\* v1490 edge shell guard \*\/[\s\S]*?)<\/script>/.exec(shellA)[1];
  const ss = state.ss; const nav = [];
  const win = { sessionStorage: { getItem: k => ss[k] === undefined ? null : ss[k], setItem: (k, v) => { ss[k] = String(v); } },
    location: { href: state.href, reload: () => nav.push('reload'), replace: (u) => nav.push('replace ' + u) }, URL,
    fetch: () => fetchStatus === 'reject' ? Promise.reject(new Error('net')) : Promise.resolve({ status: fetchStatus }) };
  win.window = win; vm.createContext(win); vm.runInContext(g, win); return { win, nav };
}
(() => {
  const ss = {};
  let r = guardRun({ ss, href: 'https://emberweaveheroes.com/play' }); r.win.__ewChunkFail({ src: '/b/x/y.js' }); r.win.__ewChunkFail({ src: '/b/x/z.js' });
  ok(r.nav.join('|') === 'reload', 'guard: a chunk that failed -> one reload (two failures on one page still one reload)', r.nav.join('|'));
  r = guardRun({ ss, href: 'https://emberweaveheroes.com/play?server=2' }); r.win.__ewChunkFail({ src: '/b/x/y.js' });
  ok(r.nav.join('|') === 'replace https://emberweaveheroes.com/play?server=2&ew_full=1', 'guard: fails again after the reload -> the one-file page (?ew_full=1, other params kept)', r.nav.join('|'));
  r = guardRun({ ss, href: 'https://emberweaveheroes.com/play?ew_full=1' }); r.win.__ewChunkFail({ src: '/b/x/y.js' });
  ok(r.nav.length === 0, 'guard: already on ?ew_full=1 -> no loop');
})();
const probe = async (st) => { const r = guardRun({ ss: {}, href: 'https://emberweaveheroes.com/play' }, st); r.win.__ewChunkFail({ src: '/talents.js?v=1&eb=x' }, 1); await sleep(20); return r.nav.join('|'); };

(async () => {
  ok(await probe(404) === 'reload', 'guard: an eb script answered 404 (page older than the files) -> reload');
  ok(await probe(200) === '' && await probe('reject') === '', 'guard: an eb script that merely dropped (200 on a re-ask / offline) -> nothing (fold-viewport keeps its own fallback)');

  // ------------------------------------------------------------------ C. SW SANDBOX
  console.log('C. sw.js in a sandbox');
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok(/const BUILD='\d+';/.test(swSrc), "sw.js keeps the stamp line const BUILD='<ms>'");
  const ORIGIN = 'https://emberweaveheroes.com';
  function sw(route) {
    const L = {}, stores = new Map(), log = [];
    const store = (n) => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n);
      return { match: async (r) => { const v = m.get(typeof r === 'string' ? new URL(r, ORIGIN).href : r.url); return v ? v.clone() : undefined; },
        put: async (r, res) => { m.set(typeof r === 'string' ? new URL(r, ORIGIN).href : r.url, res); }, keys: async () => [...m.keys()].map(u => new Request(u)), addAll: async () => {} }; };
    const ctx = { self: { addEventListener: (t, f) => { L[t] = f; }, skipWaiting() {}, clients: { claim: async () => {} } }, location: { origin: ORIGIN },
      URL, Request, Response, Headers, console, Promise,
      caches: { open: async (n) => store(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n), match: async (r) => { for (const n of stores.keys()) { const v = await store(n).match(r); if (v) return v; } } },
      fetch: async (r, o) => { const u = typeof r === 'string' ? r : r.url; log.push(u); return route(u, o); } };
    vm.createContext(ctx); vm.runInContext(swSrc, ctx);
    const go = async (url, headers) => { let p = null; const req = new Request(new URL(url, ORIGIN).href, { headers: headers || {} });
      L.fetch({ request: req, respondWith: (x) => { p = x; }, waitUntil: () => {} }); const res = p ? await p : null; await sleep(5); return { handled: !!p, res, log: log.splice(0) }; };
    return { go, stores };
  }
  const okBin = (u) => new Response(u.includes('.bin') ? 'alias' : 'orig', { status: 200, headers: { 'Content-Type': 'application/octet-stream' } });
  let S = sw(okBin), r;
  r = await S.go('/assets/survivors/models/tick-1k.glb?v=1');
  ok(r.handled && r.log[0] === ORIGIN + '/assets/survivors/models/tick-1k.glb.bin?v=1' && (await r.res.text()) === 'alias', 'a .glb under /assets/ is fetched at <path>.bin?v= (Cloudflare stores .bin)', r.log.join(' '));
  r = await S.go('/assets/audio/sfx/S0533.m4a?v=1165');
  ok(r.log[0] === ORIGIN + '/assets/audio/sfx/S0533.m4a.bin?v=1165', 'a whole .m4a (spell sound) goes to .bin', r.log.join(' '));
  r = await S.go('/assets/img/talents/index.json?v=7');
  ok(r.log[0] === ORIGIN + '/assets/img/talents/index.json.bin?v=7', 'an /assets/ .json goes to .bin', r.log.join(' '));
  r = await S.go('/lang/de.json?v=79773707'); const r2 = await S.go('/lang/de.content.json?v=1'), r3 = await S.go('/lang/de.talents.json?v=2');
  ok(r.log[0] === ORIGIN + '/lang/de.json.bin?v=79773707' && r2.log[0] === ORIGIN + '/lang/de.content.json.bin?v=1' && r3.log[0] === ORIGIN + '/lang/de.talents.json.bin?v=2', 'language packs (words, content, talents) go to .bin', [r.log, r2.log, r3.log].join(' '));
  r = await S.go('/patchnotes.json?v=' + BUILD);
  ok(r.handled && r.log[0] === ORIGIN + '/patchnotes.json.bin?v=' + BUILD, 'patch notes at ?v=<build> go to .bin', r.log.join(' '));
  r = await S.go('/assets/anim/absalie/absalie_attack.webp?v=3');
  ok(r.log[0] === ORIGIN + '/assets/anim/absalie/absalie_attack.webp?v=3', 'a .webp is asked as it is (Cloudflare already stores it)', r.log.join(' '));
  r = await S.go('/assets/audio/voice/lore/vael_lore.m4a?v=1', { range: 'bytes=0-' });
  ok(!r.handled && r.log.length === 0, 'a Range request (lore narration) is left to the browser, as before');
  r = await S.go('/api/front/status');
  ok(!r.handled && r.log.length === 0, '/api/ is never touched by the worker');
  S = sw((u) => u.includes('.bin') ? new Response('', { status: 404 }) : new Response('orig', { status: 200 }));
  r = await S.go('/assets/survivors/models/tick-1k.glb?v=1');
  ok(r.log.length === 2 && r.log[1] === ORIGIN + '/assets/survivors/models/tick-1k.glb?v=1' && (await r.res.text()) === 'orig', 'an older server without .bin (404) -> the original URL', r.log.join(' '));
  S = sw(() => new Response('chunk', { status: 200, headers: { 'Content-Type': 'application/javascript' } }));
  r = await S.go('/b/' + BUILD + '/0123456789abcdef.js'); const rr = await S.go('/b/' + BUILD + '/0123456789abcdef.js');
  ok(r.log.length === 1 && rr.log.length === 0 && (await rr.res.text()) === 'chunk', 'a /b/ chunk: fetched once, then from the worker cache (cache first)');
  ok([...S.stores.keys()].some(k => /^ember-shell-\d+$/.test(k) && S.stores.get(k).size === 1), 'the chunk is kept in this build\'s shell cache (wiped with it on the next deploy)');
  const shellList = (swSrc.match(/const SHELL = \[[^\]]*\]/) || [''])[0];
  ok(shellList.includes("'/play'") && !/audio\//.test(shellList), 'the precache list still holds /play (now the small shell) and no audio');

  // ------------------------------------------------------------------ B. REAL SERVER
  console.log('B. server.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edge1490-'));
  const port = 8800 + Math.floor(Math.random() * 90);
  const env = Object.assign({}, process.env, { PORT: String(port), DB_FILE: path.join(tmp, 'db.json'), DATABASE_URL: '', SMTP_HOST: '', BUSY_SHED: '0', GAME_URL: 'http://127.0.0.1:9' });
  delete env.EDGE_SHELL;
  const log = fs.openSync(path.join(tmp, 'server.log'), 'a');
  const srv = cp.spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', log, log], windowsHide: true });
  const get = (p, headers, method, body) => new Promise(res => {
    const rq = http.request({ host: '127.0.0.1', port, path: p, method: method || 'GET', headers: headers || {} }, x => { const b = []; x.on('data', c => b.push(c)); x.on('end', () => {
      let buf = Buffer.concat(b); const enc = x.headers['content-encoding']; try { if (enc === 'br') buf = zlib.brotliDecompressSync(buf); else if (enc === 'gzip') buf = zlib.gunzipSync(buf); } catch (e) {}
      res({ s: x.statusCode, h: x.headers, b: buf }); }); });
    rq.on('error', () => res({ s: 0, h: {}, b: Buffer.alloc(0) })); rq.setTimeout(30000, () => rq.destroy()); rq.end(body); });
  const cc = (x) => String(x.h['cache-control'] || '');
  try {
    let up = false; for (const t0 = Date.now(); Date.now() - t0 < 90000 && !up;) { up = (await get('/health')).s === 200; if (!up) await sleep(250); }
    ok(up, 'server started on ' + port);
    if (!up) throw new Error('no server');
    const play = await get('/play', { 'accept-encoding': 'br' });
    const shell = play.b.toString('utf8');
    ok(play.s === 200 && /text\/html/.test(play.h['content-type']) && cc(play) === 'no-cache, must-revalidate', '/play: 200 text/html, no-cache, must-revalidate (the shell comes from the house, ~10 KB)', play.s + ' ' + cc(play));
    ok(play.b.length < 64 * 1024 && shell.includes('/b/' + BUILD + '/'), '/play is the shell (' + play.b.length + ' B) with /b/' + BUILD + '/ chunks');
    const p304 = await get('/play', { 'accept-encoding': 'br', 'if-none-match': play.h.etag });
    ok(p304.s === 304, 'a launch with nothing deployed: If-None-Match -> 304 (no body)');
    const chunkUrls = [...shell.matchAll(/(?:src|href)="(\/b\/[^"]+)"/g)].map(m => m[1]);
    const served = new Map(); let allImm = true, types = true;
    for (const u of chunkUrls) { const x = await get(u, { 'accept-encoding': 'br' }); served.set(u.split('/').pop(), { buf: x.b });
      if (x.s !== 200 || (cc(x) !== IMM && !(cc(x) === 'no-store' && x.b.length > 262144))) allImm = false;   /* v1491: a big chunk whose q11 copy is not in yet is no-store (Cloudflare must not keep the q5 copy) - test_download_1491 B */ if (!(u.endsWith('.js') ? /^application\/javascript; charset=utf-8/ : /^text\/css; charset=utf-8/).test(x.h['content-type'])) types = false; }
    ok(chunkUrls.length >= 4 && allImm, 'every chunk: 200, ' + IMM + ' (v1491: or no-store while a big chunk q11 copy is being made) (' + chunkUrls.length + ')');
    ok(types, 'chunks: application/javascript / text/css with charset=utf-8 (the page is utf-8)');
    ok(E.inlineBack(play.b, served) === rawText, 'the SERVED shell + SERVED chunks put back = the file byte for byte');
    const gz = await get(chunkUrls.find(u => u.endsWith('.js')), { 'accept-encoding': 'gzip' }), idn = await get(chunkUrls.find(u => u.endsWith('.js')));
    ok(gz.h['content-encoding'] === 'gzip' && !idn.h['content-encoding'] && gz.b.equals(idn.b), 'chunks compress (br / gzip / identity give the same bytes)');
    const ebUrls = [...shell.matchAll(/<script[^>]*\ssrc="(\/(?!\/)[^"]*eb=[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
    let ebOk = 0; for (const u of ebUrls) { const x = await get(u); const f = fs.readFileSync(path.join(ROOT, u.split('?')[0].slice(1))); if (x.s === 200 && cc(x) === IMM && x.b.equals(f)) ebOk++; }
    ok(ebUrls.length > 20 && ebOk === ebUrls.length, 'every eb-tagged script: 200 immutable, the file\'s bytes (' + ebOk + '/' + ebUrls.length + ')');
    const bad = ebUrls[0].replace(/eb=([^&]+)-[0-9a-f]{10}/, 'eb=$1-0000000000'), xb = await get(bad);
    ok(xb.s === 404 && cc(xb) === 'no-store', 'an eb that names other bytes -> 404 no-store (never newer code under an older page\'s URL)', xb.s + ' ' + cc(xb));
    const plain = await get(ebUrls[0].split('&eb=')[0].split('?eb=')[0]);
    ok(plain.s === 200 && cc(plain) !== IMM, 'the same script without eb: as before (not immutable)', cc(plain));
    const replay = await get('/play', { 'accept-encoding': 'br' });
    ok(replay.b.equals(play.b), 'after a stale eb the next /play shell is the same bytes (a re-split of the same file)');
    for (const [u, why] of [['/b/' + BUILD + '/0000000000000000.js', 'an unknown hash'], [chunkUrls[0].replace('/b/' + BUILD + '/', '/b/1000000000000/'), 'a real hash under another build'], ['/b/' + BUILD + '/abc.js', 'not a 16-hex hash']]) {
      const x = await get(u); ok(x.s === 404 && cc(x) === 'no-store', u.slice(0, 40) + '... (' + why + ') -> 404 no-store', x.s + ' ' + cc(x)); }
    const full = await get('/play?ew_full=1');
    ok(full.s === 200 && full.b.equals(raw) && cc(full) === 'no-cache, must-revalidate', '/play?ew_full=1 = the one-file page byte for byte (the guard\'s last resort)');
    // per type
    const L = (f) => fs.readFileSync(path.join(ROOT, 'lang', f));
    for (const f of ['de.json', 'de.content.json', 'de.talents.json']) {
      const v = sha1_8(L(f)), a = await get('/lang/' + f + '?v=' + v), b = await get('/lang/' + f + '.bin?v=' + v), w = await get('/lang/' + f + '?v=00000000');
      ok(a.s === 200 && cc(a) === IMM && b.s === 200 && cc(b) === IMM && b.b.equals(L(f)) && /application\/json/.test(b.h['content-type']), '/lang/' + f + ' at its sha1 ?v= and at .bin: immutable, same bytes, JSON', cc(a) + ' / ' + cc(b));
      ok(w.s === 200 && cc(w) === 'no-cache', '/lang/' + f + ' at a ?v= that is not its hash: no-cache (as before)', cc(w));
    }
    const glbF = 'assets/survivors/models/tick-1k.glb';
    if (fs.existsSync(path.join(ROOT, glbF))) { const g = await get('/' + glbF + '.bin?v=1');
      ok(g.s === 200 && g.b.equals(fs.readFileSync(path.join(ROOT, glbF))) && /immutable/.test(cc(g)), '3D model at .glb.bin: the file\'s bytes, immutable', g.s + ' ' + cc(g)); }
    const m4 = 'assets/audio/sfx/S0533.m4a', m4b = fs.readFileSync(path.join(ROOT, m4));
    const ma = await get('/' + m4 + '.bin?v=1165'), mr = await get('/' + m4 + '.bin?v=1165', { range: 'bytes=0-99' });
    ok(ma.s === 200 && ma.b.equals(m4b) && ma.h['content-type'] === 'audio/mp4' && /immutable/.test(cc(ma)), 'sound at .m4a.bin: audio/mp4, the file\'s bytes, immutable');
    ok(mr.s === 206 && mr.b.length === 100 && /^bytes 0-99\//.test(mr.h['content-range']), 'sound at .m4a.bin still answers Range (206)');
    const ja = await get('/assets/anim/tiers_1141.json.bin?v=1158');
    ok(ja.s === 200 && ja.b.equals(fs.readFileSync(path.join(ROOT, 'assets/anim/tiers_1141.json'))) && /application\/json/.test(ja.h['content-type']), '/assets/ JSON at .json.bin: same bytes, JSON');
    const wb = await get('/assets/anim/absalie/absalie_attack.webp.bin');
    ok(wb.s === 404, 'a .webp.bin is not an alias (404) - only the types Cloudflare skips get one');
    for (const [u, want] of [['/assets/anim/absalie/absalie_attack.webp', 'public, max-age=2592000, immutable'], ['/assets/anim/konwu/konwu_attack.png', 'public, max-age=2592000, immutable'],
      ['/assets/img/battlefields/emberdraft/cinderforge.mp4', 'public, max-age=2592000, immutable'], ['/assets/ui/fold-viewport.js?v=1', 'public, max-age=86400'], ['/icon-192.png?v=lumi1', 'public, max-age=86400']]) {
      if (!fs.existsSync(path.join(ROOT, u.split('?')[0].replace(/^\/icon/, 'assets/icons/icon').replace(/^\//, '')))) continue;
      const x = await get(u); ok(x.s === 200 && cc(x) === want, u + ' -> ' + want, x.s + ' ' + cc(x)); }
    const mus = fs.readdirSync(path.join(ROOT, 'assets/audio/music')).find(f => f.endsWith('.mp3'));
    if (mus) { const x = await get('/assets/audio/music/' + mus, { range: 'bytes=0-9' }); ok(x.s === 206 && /immutable/.test(cc(x)), 'music .mp3 (Range) -> 206 immutable'); }
    const pn = await get('/patchnotes.json?v=' + BUILD), pnb = await get('/patchnotes.json.bin?v=' + BUILD), pno = await get('/patchnotes.json?v=123');
    ok(pn.s === 200 && cc(pn) === 'public, max-age=3600' && pnb.s === 200 && pnb.b.equals(pn.b) && cc(pno) === 'no-cache', 'patch notes: ?v=<this build> stored 1 h (also at .bin); another ?v= no-cache', cc(pn) + ' / ' + cc(pnb) + ' / ' + cc(pno));
    const sw1 = await get('/sw.js'), vj = await get('/version.json'), man = await get('/manifest.webmanifest'), site = await get('/');
    ok(sw1.b.equals(fs.readFileSync(path.join(ROOT, 'sw.js'))) && cc(sw1) === 'no-cache' && cc(vj) === 'no-store' && man.b.equals(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'))) && site.b.equals(fs.readFileSync(path.join(ROOT, 'emberweave-site.html'))),
      'sw.js, version.json, the manifest and / are unchanged (deploy_box "served" byte check still holds)');
    // API never cached
    const apis = [await get('/api/health'), await get('/api/front/status'), await get('/api/no-such-route'), await get('/api/register', { 'content-type': 'application/json' }, 'POST', '{}')];
    ok(apis.every(x => x.s > 0 && cc(x) === 'no-store'), 'every /api/ answer is Cache-Control: no-store (health, front/status, an unknown route, a POST)', apis.map(x => x.s + ':' + cc(x)).join(' '));
    // every static URL the shell names ends in an extension Cloudflare stores by default
    const named = [...shell.matchAll(/<(?:script|link)[^>]*\s(?:src|href)="(\/(?!\/)[^"]+)"/g)].map(m => m[1].split('?')[0]).filter(u => !/manifest\.webmanifest$/.test(u));
    const ext = (u) => (u.match(/\.([a-z0-9]+)$/i) || [])[1];
    ok(named.length > 25 && named.every(u => E.EDGE_EXT.has(String(ext(u)).toLowerCase())), 'every file the shell names ends in .js/.css/.png (Cloudflare stores them by default) - ' + named.length, named.filter(u => !E.EDGE_EXT.has(String(ext(u)).toLowerCase())).join(' '));

    // ------------------------------------------------------------------ D. WARM SCRIPT
    console.log('D. tools/cluster/edge_warm.js against this server');
    const w = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools/cluster/edge_warm.js'), '--base', 'http://127.0.0.1:' + port], { encoding: 'utf8', timeout: 180000 });
    const wout = (w.stdout || '') + (w.stderr || '');
    const chunkLines = chunkUrls.filter(u => new RegExp('200 +origin +\\d+ B  ' + u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(wout)).length;
    const langLines = (wout.match(/200 +origin +\d+ B  \/lang\/[^ ]+\.json\.bin\?v=/g) || []).length;
    ok(w.status === 0 && /EDGE WARM: all files answered/.test(wout), 'edge_warm.js exits 0 (every file answered)', wout.slice(-400));
    ok(chunkLines === chunkUrls.length && langLines >= 40 && /patchnotes\.json\.bin\?v=/.test(wout), 'it asked every chunk (' + chunkLines + '), every language pack at .bin (' + langLines + ') and the patch notes');
  } catch (e) { ok(false, 'server section ran', e && e.stack); }
  finally {
    srv.kill(); for (let i = 0; i < 200 && srv.exitCode === null && srv.signalCode === null; i++) { if (i === 100) try { srv.kill('SIGKILL'); } catch (_) {} await sleep(50); }
  }
  done();
})();
