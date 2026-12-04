#!/usr/bin/env node
/* v1490 EDGE WARM (Phil 4 Dec 2026: "Make all downloads go through either their own internet or cloudfare").
   Asks the PUBLIC address for every static file of the build it is serving, so Cloudflare holds them before players ask, then asks
   again and reports what Cloudflare answered (cf-cache-status). Run it after every deploy and the day before launch.

     node tools/cluster/edge_warm.js                       # emberweaveheroes.com: the page's code + style, scripts, every language pack, patch notes
     node tools/cluster/edge_warm.js --all-servers         # + s2..s5.emberweaveheroes.com (each address is its own Cloudflare key)
     node tools/cluster/edge_warm.js --assets --max-mb 400 # + every /assets/ file the page names literally (art, sound, 3D), up to 400 MB
     node tools/cluster/edge_warm.js --base http://127.0.0.1:8080   # a server directly (no Cloudflare: reports "origin")
     --json                                                # one JSON line per URL instead of the table

   What a warm costs: each file goes through the house ONCE per Cloudflare data centre that it warms (the one nearest the machine that
   runs this). Smart Tiered Cache (dashboard, see the blueprint) makes that once for the whole world.
   Exit: 0 = every URL answered 200 and (behind Cloudflare) the second ask was a HIT; 1 = something to look at (listed). Node only. */
'use strict';
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const BASE = opt('--base', 'https://emberweaveheroes.com').replace(/\/+$/, '');
const MAX_BYTES = (+opt('--max-mb', 300)) * 1e6;
const CONC = Math.max(1, Math.min(16, +opt('--concurrency', 6)));
const ALIAS = /\.(json|glb|gltf|m4a|wav)$/;   // the same list as sw.js EDGE_ALIAS: these go out as <path>.bin

async function ask(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { 'accept-encoding': 'br, gzip', 'user-agent': 'EmberweaveEdgeWarm/1.0' }, redirect: 'follow' });
    const body = Buffer.from(await r.arrayBuffer());
    return { url, status: r.status, cf: r.headers.get('cf-cache-status') || (r.headers.get('cf-ray') ? 'none' : 'origin'),
      cc: r.headers.get('cache-control') || '', type: r.headers.get('content-type') || '', bytes: body.length, ms: Date.now() - t0, body };
  } catch (e) { return { url, status: 0, cf: 'error', cc: '', type: '', bytes: 0, ms: Date.now() - t0, err: String(e && e.message || e) }; }
}
async function pool(items, fn) { const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: CONC }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; }
const decode = (s) => s.replace(/&amp;/g, '&');
function langUrls(code) {
  const out = [];
  const map = (name) => { const m = new RegExp('const ' + name + '\\s*=\\s*(\\{[^}]*\\})').exec(code); try { return m ? JSON.parse(m[1]) : {}; } catch (e) { return {}; } };
  for (const [c, v] of Object.entries(map('EW_LANG_V'))) out.push('/lang/' + c + '.json.bin?v=' + v);
  for (const [c, v] of Object.entries(map('EW_LANG_CV'))) out.push('/lang/' + (c === 'qps' ? 'en-XA' : c) + '.content.json.bin?v=' + v);
  for (const [c, v] of Object.entries(map('EW_LANG_TALV'))) out.push('/lang/' + c + '.talents.json.bin?v=' + v);
  return out;
}
function assetUrls(code) {
  const set = new Set(), re = /\/assets\/[A-Za-z0-9_\-/.]+\.(?:webp|png|jpe?g|gif|svg|mp3|mp4|webm|glb|m4a|json|js|css|woff2?)(?:\?v=[A-Za-z0-9._-]+)?/g;
  let m; while ((m = re.exec(code))) { let u = m[0]; const q = u.indexOf('?'), p = q < 0 ? u : u.slice(0, q), s = q < 0 ? '' : u.slice(q);
    if (ALIAS.test(p)) u = p + '.bin' + s; set.add(u); }
  return [...set];
}

async function warmSite(site) {
  const shell = await ask(site + '/play');
  if (shell.status !== 200) return { site, rows: [shell], problems: ['the page /play answered ' + shell.status] };
  const html = shell.body.toString('utf8');
  const build = (/\/b\/([A-Za-z0-9._-]+)\//.exec(html) || [])[1] || null;
  const urls = new Set();
  for (const m of html.matchAll(/(?:src|href)="(\/b\/[^"]+)"/g)) urls.add(m[1]);
  for (const m of html.matchAll(/<script[^>]*\ssrc="(\/(?!\/)[^"]*[?&](?:amp;)?eb=[^"]+)"/g)) urls.add(decode(m[1]));
  // the code chunks hold the language hashes and the literal asset paths
  const chunks = await pool([...urls].filter(u => u.startsWith('/b/') && u.endsWith('.js')), (u) => ask(site + u));
  const code = chunks.map(r => r.body ? r.body.toString('utf8') : '').join('\n');
  for (const u of langUrls(code)) urls.add(u);
  if (build) urls.add('/patchnotes.json.bin?v=' + encodeURIComponent(build));
  for (const u of ['/manifest.webmanifest', '/icon-192.png?v=lumi1', '/icon-512.png?v=lumi1', '/icon-512-maskable.png?v=lumi1', '/apple-touch-icon.png?v=lumi1']) urls.add(u);
  let list = [...urls];
  if (flag('--assets')) {
    let budget = MAX_BYTES; const extra = assetUrls(code).filter(u => !urls.has(u)); let skipped = 0;
    const got = await pool(extra, async (u) => { if (budget <= 0) { skipped++; return null; } const r = await ask(site + u); budget -= r.bytes; return r; });
    list = list.concat(got.filter(Boolean).map(r => r.url.slice(site.length)));
    if (skipped) console.log('  (' + site + ': ' + skipped + ' asset files left out - over --max-mb ' + (MAX_BYTES / 1e6) + ')');
  }
  await pool(list, (u) => ask(site + u));                 // first ask: fills the edge (MISS) or is already there (HIT)
  const rows = await pool(list, (u) => ask(site + u));    // second ask: what a player now gets
  const behindCf = rows.some(r => r.cf !== 'origin');
  const problems = [];
  if (!build) problems.push('the page has no /b/<build>/ chunks (EDGE_SHELL=0 or an older server)');
  for (const r of rows) {
    if (r.status !== 200) problems.push(r.url + ' answered ' + r.status + (r.err ? ' (' + r.err + ')' : ''));
    else if (behindCf && r.cf !== 'HIT' && !/manifest\.webmanifest$/.test(r.url)) problems.push(r.url + ' is ' + r.cf + ' on the second ask (cache-control: ' + r.cc + ')');
  }
  return { site, build, shell, rows, problems };
}

(async () => {
  const sites = [BASE];
  if (flag('--all-servers') && /emberweaveheroes\.com$/.test(BASE)) for (const n of [2, 3, 4, 5]) sites.push('https://s' + n + '.emberweaveheroes.com');
  let bad = 0;
  for (const site of sites) {
    const t0 = Date.now(), w = await warmSite(site);
    const rows = w.rows || [];
    if (flag('--json')) for (const r of rows) console.log(JSON.stringify({ site, url: r.url.slice(site.length), status: r.status, cf: r.cf, bytes: r.bytes, cc: r.cc }));
    else {
      console.log('\n' + site + '  build ' + (w.build || '?') + '  shell ' + (w.shell ? w.shell.bytes : 0) + ' B (cf ' + (w.shell ? w.shell.cf : '?') + ')');
      for (const r of rows) console.log('  ' + String(r.status).padEnd(4) + String(r.cf).padEnd(8) + String(r.bytes).padStart(10) + ' B  ' + r.url.slice(site.length));
    }
    const by = {}; let bytes = 0; for (const r of rows) { by[r.cf] = (by[r.cf] || 0) + 1; bytes += r.bytes; }
    console.log('  ' + rows.length + ' files, ' + (bytes / 1e6).toFixed(1) + ' MB as sent, ' + Object.entries(by).map(([k, v]) => k + ' ' + v).join(', ') + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    for (const p of w.problems) console.log('  PROBLEM ' + p);
    if (w.problems.length) bad++;
  }
  console.log(bad ? '\nEDGE WARM: ' + bad + ' site(s) need a look' : '\nEDGE WARM: all files answered' + (BASE.startsWith('https://') ? ' and Cloudflare holds them' : ''));
  process.exit(bad ? 1 : 0);
})();
