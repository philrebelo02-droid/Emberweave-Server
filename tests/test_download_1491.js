// v1491 SMALLER FIRST DOWNLOAD (Phil 4 Dec 2026: "Increase ... the speed for download"; never cut visual or sound quality). Node only.
//   A. 3D models (.glb) are brotli/gzip compressed: model/gltf-binary, the unpacked bytes are the file EXACTLY, the same answer at .glb.bin,
//      Cache-Control unchanged (30 days immutable), identity still gets the raw file, a 304 on the ETag; a survivors hero is <= 45% of the file.
//   B. the copy Cloudflare keeps is the best one: the page's big code chunk is brotli'd at boot; once its q11 copy is in, the chunk answers
//      immutable and smaller than q5; a long-lived br answer is never "immutable" while it is still the q5 copy (no-store instead).
//   C. a tiny compression cache (ZCACHE_MAX_MB=1) still answers every file correctly (eviction, not wrong bytes).
//   E. sw.js no longer pre-downloads the 3 big home-screen icons at install (1.1 MB); the manifest still names all 4 and they are served.
//   D. art, sounds and video are NOT re-encoded or compressed (the same bytes, the same headers as before) - lossless means untouched.
// Control: on v1490 (bc8ad6884) A fails (.glb is application/octet-stream, uncompressed).
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), http = require('http'), zlib = require('zlib');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const procs = [];
function start(extra) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dl1491-'));
  const port = 8700 + Math.floor(Math.random() * 90);
  const env = Object.assign({}, process.env, { PORT: String(port), DB_FILE: path.join(tmp, 'db.json'), DATABASE_URL: '', SMTP_HOST: '', BUSY_SHED: '0', GAME_URL: 'http://127.0.0.1:9', SIM_WORKERS: '0' }, extra || {});
  delete env.EDGE_SHELL; if (extra && extra.EDGE_SHELL) env.EDGE_SHELL = extra.EDGE_SHELL;
  const log = fs.openSync(path.join(tmp, 'server.log'), 'a');
  const c = cp.spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', log, log], windowsHide: true }); procs.push(c);
  const get = (p, headers) => new Promise(res => {
    const rq = http.request({ host: '127.0.0.1', port, path: p, headers: headers || {} }, x => { const b = []; x.on('data', d => b.push(d)); x.on('end', () => {
      const wire = Buffer.concat(b); let buf = wire; const enc = x.headers['content-encoding'];
      try { if (enc === 'br') buf = zlib.brotliDecompressSync(wire); else if (enc === 'gzip') buf = zlib.gunzipSync(wire); } catch (e) { buf = null; }
      res({ s: x.statusCode, h: x.headers, wire, b: buf }); }); });
    rq.on('error', () => res({ s: 0, h: {}, wire: Buffer.alloc(0), b: Buffer.alloc(0) })); rq.setTimeout(90000, () => rq.destroy()); rq.end(); });
  return { c, get, tmp };
}
const cc = x => String(x.h['cache-control'] || '');

(async () => {
  const S = start();
  try {
    let up = false; for (const t0 = Date.now(); Date.now() - t0 < 90000 && !up;) { up = (await S.get('/health')).s === 200; if (!up) await sleep(250); }
    ok(up, 'server started');

    console.log('A. 3D models compressed, byte for byte');
    const glbs = ['assets/survivors/models/tick-1k.glb', 'assets/models/avatars/mossling.glb'].filter(f => fs.existsSync(path.join(ROOT, f)));
    ok(glbs.length === 2, 'the two sample models are in the tree', glbs.join(','));
    for (const f of glbs) {
      const file = fs.readFileSync(path.join(ROOT, f));
      const br = await S.get('/' + f + '?v=1', { 'accept-encoding': 'gzip, deflate, br' });
      ok(br.s === 200 && br.h['content-encoding'] === 'br' && br.h['content-type'] === 'model/gltf-binary', f + ': brotli, model/gltf-binary', br.s + ' ' + br.h['content-encoding'] + ' ' + br.h['content-type']);
      ok(br.b && br.b.equals(file), f + ': unpacked = the file exactly (' + file.length + ' -> ' + br.wire.length + ' bytes, ' + Math.round(100 * br.wire.length / file.length) + '%)');
      ok(/max-age=2592000/.test(cc(br)) && /immutable/.test(cc(br)), f + ': Cache-Control unchanged (30 days immutable)', cc(br));
      if (/survivors/.test(f)) ok(br.wire.length <= file.length * 0.45, f + ': a survivors hero goes out at <= 45% of its size', br.wire.length + '/' + file.length);
      const bin = await S.get('/' + f + '.bin?v=1', { 'accept-encoding': 'br' });
      ok(bin.s === 200 && bin.h['content-encoding'] === 'br' && bin.b && bin.b.equals(file), f + '.bin (the Cloudflare path): the same, compressed');
      const gz = await S.get('/' + f + '?v=1', { 'accept-encoding': 'gzip' });
      ok(gz.h['content-encoding'] === 'gzip' && gz.b && gz.b.equals(file), f + ': gzip for a phone without brotli, the file exactly');
      const id = await S.get('/' + f + '?v=1');
      ok(id.s === 200 && !id.h['content-encoding'] && id.wire.equals(file), f + ': no Accept-Encoding -> the raw file');
      const nm = await S.get('/' + f + '?v=1', { 'accept-encoding': 'br', 'if-none-match': br.h.etag });
      ok(br.h.etag && nm.s === 304, f + ': its ETag answers 304 Not Modified', nm.s);
    }

    console.log('D. art, sound, video untouched');
    const media = [['assets/img/miscellaneous/splashvid-v5.mp4', 'video/mp4'], ['assets/img/ui/screen-bg.webp', 'image/webp']];
    const m4a = (() => { const d = path.join(ROOT, 'assets/audio/sfx'); try { const f = fs.readdirSync(d).find(n => n.endsWith('.m4a')); return f ? 'assets/audio/sfx/' + f : null; } catch (e) { return null; } })();
    if (m4a) media.push([m4a, 'audio/mp4']);
    for (const [f, ty] of media) { if (!fs.existsSync(path.join(ROOT, f))) { ok(false, f + ' in the tree'); continue; }
      const r = await S.get('/' + f, { 'accept-encoding': 'gzip, deflate, br' });
      ok(r.s === 200 && !r.h['content-encoding'] && r.wire.equals(fs.readFileSync(path.join(ROOT, f))) && r.h['content-type'] === ty, f + ': the file\'s own bytes, not re-encoded or compressed (' + ty + ')'); }

    console.log('E. the install does not pre-download the home-screen icons');
    { const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), shellList = (sw.match(/const SHELL = \[[^\]]*\]/) || [''])[0];
      ok(/'\/play'/.test(shellList) && /icon-192\.png/.test(shellList) && /manifest\.webmanifest/.test(shellList), 'sw.js precache still holds /play, the manifest and the tab icon (icon-192)', shellList);
      ok(!/icon-512|apple-touch-icon/.test(shellList), 'sw.js precache no longer holds icon-512, icon-512-maskable, apple-touch-icon (1.1 MB)', shellList);
      const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8')), srcs = (man.icons || []).map(i => i.src);
      ok(['/icon-192.png?v=lumi1', '/icon-512.png?v=lumi1', '/icon-512-maskable.png?v=lumi1', '/apple-touch-icon.png?v=lumi1'].every(u => srcs.includes(u)), 'the manifest still names all four icons (home-screen install unchanged)', srcs.join(','));
      for (const u of srcs) { const r = await S.get(u); const f = path.join(ROOT, 'assets/icons', u.split('?')[0].slice(1)); ok(r.s === 200 && r.wire.equals(fs.readFileSync(f)), u + ': still served, the same file'); } }

    console.log('B. the copy Cloudflare keeps is the q11 one');
    const shell = await S.get('/play', { 'accept-encoding': 'br' });
    const urls = [...String(shell.b || '').matchAll(/\/b\/[^"']+?\.(?:js|css)/g)].map(m => m[0]);
    ok(urls.length >= 3, 'the shell names its chunks (' + urls.length + ')');
    let biggest = null; for (const u of urls) { const r = await S.get(u); if (!biggest || r.wire.length > biggest.len) biggest = { u, len: r.wire.length, raw: r.wire }; }
    const q5 = zlib.brotliCompressSync(biggest.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: biggest.raw.length } }).length;
    let last = null, sawNoStoreOrImm = true; const t0 = Date.now();
    for (; Date.now() - t0 < 120000;) { last = await S.get(biggest.u, { 'accept-encoding': 'br' });
      const c = cc(last); if (!(c === 'no-store' || /immutable/.test(c))) sawNoStoreOrImm = false;
      if (/immutable/.test(c) && last.wire.length < q5) break;
      if (/immutable/.test(c) && last.wire.length >= q5) { sawNoStoreOrImm = false; break; }   // an immutable q5 copy = the bug
      await sleep(1000); }
    ok(sawNoStoreOrImm, 'every br answer of the big chunk was either no-store (q5 still) or immutable q11 - never an immutable q5 copy');
    ok(last && /immutable/.test(cc(last)) && last.wire.length < q5 && last.b.equals(biggest.raw), 'the big chunk (' + (biggest.raw.length / 1e6).toFixed(2) + ' MB) answers immutable at q11: ' + (last ? last.wire.length : '?') + ' bytes < q5 ' + q5 + ' (' + Math.round((Date.now() - t0) / 1000) + ' s after the first ask)');
  } finally { for (const c of procs) { try { c.kill(); } catch (e) {} } await sleep(600); }

  console.log('C. a tiny compression cache still answers right');
  const T = start({ ZCACHE_MAX_MB: '1' });
  try {
    let up = false; for (const t0 = Date.now(); Date.now() - t0 < 90000 && !up;) { up = (await T.get('/health')).s === 200; if (!up) await sleep(250); }
    const files = ['assets/survivors/models/tick-1k.glb', 'assets/models/avatars/mossling.glb', 'assets/survivors/models/tick-1k.glb'];
    let all = true; for (const f of files) { const r = await T.get('/' + f, { 'accept-encoding': 'br' }); if (!(r.b && r.b.equals(fs.readFileSync(path.join(ROOT, f))))) all = false; }
    const pg = await T.get('/play?ew_full=1', { 'accept-encoding': 'br' });
    ok(all && pg.b && pg.b.equals(fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'))), 'with a 1 MB cache every model and the full page still unpack to their exact bytes');
  } finally { for (const c of procs) { try { c.kill(); } catch (e) {} } }
  console.log((fail ? 'FAILED' : 'PASSED') + ': ' + pass + ' ok, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('  FAIL ' + (e && e.stack || e)); for (const c of procs) { try { c.kill(); } catch (_) {} } process.exit(1); });
