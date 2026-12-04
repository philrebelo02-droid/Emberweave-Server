/* v1491 FIRST DOWNLOAD (Phil 4 Dec 2026: "Increase ... the speed for download"). Needs playwright (one headless Chromium), ~3-4 min.
   Measures what a BRAND NEW player downloads, file by file, from opening /play to the first fight (Campaign 1-1), on a throwaway server
   with this tree, and prints it. Run on the cluster only (never a browser on PC 1).

   How it counts. The browser talks to a small recording proxy in front of the game server, so EVERY request is seen - the page, the
   service worker's install, sounds, 3D, the API - with its phase and time. Wire size = what Cloudflare hands a phone:
     - a full static answer (200): the same URL asked again of the game server with "Accept-Encoding: br" - the exact bytes the edge
       stores on its first fetch (the browser on http://127.0.0.1 may not ask for br, so its own count is not used);
     - a part answer (206, a sound or video streamed by Range), an /api/ answer, a 304: the bytes the proxy really passed.
   Phases: 1 splash (the very first screen), 2 sign-in gate (after Play), 3 home (account created), 4 campaign map, 5 the first fight
   (1-1 running). Each phase ends when the network has been quiet for QUIET ms.
   Modes: "full" = EDGE_SHELL=0 (the one-file page, what is live on 4 Dec), "edge" = the page shell + /b/ chunks (v1490+).
   Prints "DLREPORT <json>" per mode (every file) and a summary table: MB per phase and seconds on a 20 Mbit/s phone line (2.5 MB/s).
   Asserts only that the walk itself worked (each phase reached, no page error); the byte budgets live in test_download_1491.js. */
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), http = require('http');
const { spawn } = require('child_process');
const ROOT = process.env.EW_ROOT ? path.resolve(process.env.EW_ROOT) : path.join(__dirname, '..');
const { chromium } = require(require.resolve('playwright', { paths: [ROOT, __dirname] }));
const QUIET = +process.env.DL_QUIET || 2500, LINE = 20e6 / 8;   // bytes/s on a 20 Mbit/s line
const MODES = (process.env.DL_MODES || 'full,edge').split(',').filter(Boolean);
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.once('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
let fails = 0, checks = 0; const procs = [];
const ok = (c, msg, d) => { checks++; if (c) console.log('  ok   ' + msg); else { fails++; console.log('  FAIL ' + msg + (d !== undefined ? ' - ' + JSON.stringify(d).slice(0, 400) : '')); } };
const mb = b => (b / 1e6).toFixed(2);

function startServer(port, temp, extra) {
  const env = { ...process.env, PORT: String(port), DB_FILE: path.join(temp, 'db-' + port + '.json'), DATABASE_URL: '', DB_STORE: '', ALLOW_NEW_GUESTS: '',
    REG_PER_MIN: '500', REG_ACCOUNTS_PER_IP: '500', RL_MUL: '100000', SIM_WORKERS: '0', ...extra };
  const log = fs.openSync(path.join(temp, 'srv-' + port + '.log'), 'a');
  const c = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', log, log], windowsHide: true }); procs.push(c); return c;
}
async function up(port) { for (const t0 = Date.now(); Date.now() - t0 < 90000;) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return true; } catch (_) {} await delay(150); } return false; }

/* the recording proxy: forwards everything to the game server, counts the body bytes it passes back */
function recorder(target) {
  const R = { rows: [], inflight: 0, last: Date.now(), phase: 'splash', t0: Date.now() };
  const srv = http.createServer((req, res) => {
    const row = { phase: R.phase, t: Date.now() - R.t0, method: req.method, url: req.url, range: req.headers.range || '', status: 0, enc: '', type: '', bytes: 0 };
    const bg = /^\/api\/|^\/version\.json/.test(req.url);   // the game's own polling (version.json every 10 s, the API) never ends a phase early or keeps it open
    R.rows.push(row); if (!bg) { R.inflight++; R.last = Date.now(); }
    const done = () => { if (row._done) return; row._done = 1; if (!bg) { R.inflight--; R.last = Date.now(); } };
    const up = http.request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers: req.headers }, ur => {
      row.status = ur.statusCode; row.enc = ur.headers['content-encoding'] || ''; row.type = ur.headers['content-type'] || ''; row.cc = ur.headers['cache-control'] || '';
      res.writeHead(ur.statusCode, ur.headers);
      ur.on('data', d => { row.bytes += d.length; if (!bg) R.last = Date.now(); res.write(d); });
      ur.on('end', () => { res.end(); done(); }); ur.on('error', () => { res.end(); done(); });
    });
    up.on('error', () => { try { res.writeHead(502); res.end(); } catch (_) {} done(); });
    req.pipe(up); res.on('close', done);
  });
  return { R, srv };
}
async function quiet(R, maxMs) { const t0 = Date.now(); while (Date.now() - t0 < (maxMs || 90000)) { if (R.inflight <= 0 && Date.now() - R.last >= QUIET) return true; await delay(200); } return false; }

/* the bytes Cloudflare would hand a phone for this URL (br as the server answers a fresh br request) */
function brSize(port, url) {
  return new Promise(res => { const rq = http.get({ host: '127.0.0.1', port, path: url, headers: { 'accept-encoding': 'br' } }, r => { let n = 0; r.on('data', d => n += d.length); r.on('end', () => res({ status: r.statusCode, n, enc: r.headers['content-encoding'] || '' })); });
    rq.on('error', () => res(null)); rq.setTimeout(60000, () => { rq.destroy(); res(null); }); });
}

async function walk(browser, mode, temp) {
  console.log('\n== mode ' + mode + (mode === 'full' ? ' (EDGE_SHELL=0: the one-file page, as live on 4 Dec)' : ' (page shell + /b/ chunks)') + ' ==');
  const port = await freePort(), pport = await freePort();
  const wtemp = fs.mkdtempSync(path.join(temp, mode + '-'));   // its own folder: the world store refuses to start a new world beside another's backups
  const child = startServer(port, wtemp, mode === 'full' ? { EDGE_SHELL: '0' } : {});
  const isUp = await up(port); ok(isUp, mode + ': throwaway server up');
  if (!isUp) { try { console.log(fs.readFileSync(path.join(wtemp, 'srv-' + port + '.log'), 'utf8').split(/\r?\n/).slice(-25).join(' | ')); } catch (e) {} }
  const { R, srv } = recorder(port); await new Promise(r => srv.listen(pport, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + pport;
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,   // a phone held sideways
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
  /* a stand-in AudioContext (no sound card on a CT): the game still FETCHES every sound a real phone would, only the decode is faked */
  await ctx.addInitScript(() => { const node = () => ({ connect() {}, disconnect() {}, start() {}, stop() {}, onended: null, buffer: null, gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} }, frequency: { value: 0, setValueAtTime() {} }, pan: { value: 0 }, playbackRate: { value: 1 } });
    function AC() { return { state: 'running', currentTime: 0, sampleRate: 44100, destination: {}, resume() { return Promise.resolve(); }, suspend() { return Promise.resolve(); }, close() { return Promise.resolve(); },
      createGain: node, createBufferSource: node, createOscillator: node, createBiquadFilter: node, createDynamicsCompressor: node, createStereoPanner: node, createMediaElementSource: node, createBuffer() { return { duration: 1, getChannelData() { return new Float32Array(1); } }; },
      decodeAudioData(a, ok) { const b = { duration: 1, length: 44100, numberOfChannels: 2, sampleRate: 44100, getChannelData() { return new Float32Array(1); } }; if (ok) ok(b); return Promise.resolve(b); } }; }
    try { window.AudioContext = AC; window.webkitAudioContext = AC; } catch (e) {} });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(String(e.message || e)));
  const reached = {};
  try {
    R.t0 = Date.now(); R.phase = 'splash';
    await page.goto(base + '/play', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => document.querySelector('.splashPlay'), null, { timeout: 120000 });
    await quiet(R); reached.splash = Date.now() - R.t0;

    R.phase = 'signin';
    await page.click('.splashPlay', { force: true }).catch(() => page.evaluate(() => { const p = document.querySelector('.splashPlay'); if (p) p.click(); }));   // a real tap: it also unlocks sound (pointerdown), as on a phone
    await page.waitForFunction(() => { const g = document.getElementById('authGate'); return !!(g && getComputedStyle(g).display !== 'none' && g.getBoundingClientRect().width > 0); }, null, { timeout: 60000 }).catch(() => {});
    await quiet(R); reached.signin = Date.now() - R.t0;

    R.phase = 'home';
    const nm = 'Dl' + Date.now().toString(36).slice(-7);
    if (await page.$('#agTabNew')) await page.click('#agTabNew');
    await page.fill('#agName', nm); await page.fill('#agPass', 'password1491'); await page.fill('#agPass2', 'password1491');
    await page.click('#agGo');
    await page.waitForFunction(() => document.getElementById('tosAccept') || (typeof ACC !== 'undefined' && ACC && ACC.token), null, { timeout: 30000 }).catch(() => {});
    { const b = await page.$('#tosAccept'); if (b) { await b.click(); } }
    await page.waitForFunction(() => typeof ACC !== 'undefined' && ACC && ACC.token && !ACC.guest, null, { timeout: 30000 }).catch(() => {});
    await quiet(R); reached.home = await page.evaluate(() => !!(ACC && ACC.token)) ? Date.now() - R.t0 : 0;

    R.phase = 'campaign';
    await page.evaluate(() => { try { (TUTORIAL_STEPS[0].go)(); } catch (e) { show('campaign'); } });
    await quiet(R); reached.campaign = (await page.evaluate(() => state)) === 'campaign' ? Date.now() - R.t0 : 0;

    R.phase = 'fight';
    await page.evaluate(() => { try { openStageModal(1, 'normal'); } catch (e) {} });
    await delay(600);
    if (await page.$('#smBattle')) await page.click('#smBattle', { force: true }).catch(() => {});
    await delay(800);
    await page.evaluate(() => { try { if (state === 'menu' && (!G.team || !G.team.filter(Boolean).length)) { const sq = ['vael', 'sylthaine', 'vireo']; G.squads = G.squads || {}; G.squads.campaign = sq.slice(); G.team = sq.slice(); } } catch (e) {} });
    if (await page.$('#startBtn')) await page.click('#startBtn', { force: true }).catch(() => {});
    const inB = () => page.waitForFunction(() => typeof state !== 'undefined' && state === 'battle' && typeof units !== 'undefined' && units.some(u => u.team === 'ally'), null, { timeout: 60000 }).then(() => true, () => false);
    if (!(await inB())) {   /* the Battle button path did not open the fight here: start 1-1 the way the button does (test_live_campaign) */
      console.log('  (fight via the button did not open: state ' + await page.evaluate(() => state + ' modal ' + !!document.querySelector('#smBattle') + ' startBtn ' + !!document.querySelector('#startBtn')) + ' - starting 1-1 as the button does)');
      await page.evaluate(async () => { try { document.querySelectorAll('#stageModal').forEach(m => m.classList.remove('active')); } catch (e) {} const sq = ['vael', 'sylthaine', 'vireo']; CUR = { node: 1, mode: 'campaign', portal: 'normal' };
        const s = await api('/api/campaign/start', 'POST', { mode: 'normal', node: 1, heroIds: sq, requestId: 'dl' + Date.now() }); if (!s || !s.ok) return;
        CUR.attemptId = s.attemptId; CUR.cwaves = (s.stage && s.stage.waves) || null; CUR.serverSnaps = s.snaps; CUR.seed = s.seed >>> 0; CUR.engine = s.engine;
        G.squads = G.squads || {}; G.squads.campaign = sq.slice(); G.team = sq.slice(); startBattle(); });
      await inB(); }
    const inFight = await page.evaluate(() => state === 'battle');
    await delay(4000); await quiet(R); reached.fight = inFight ? Date.now() - R.t0 : 0;
  } catch (e) { console.log('  walk error: ' + (e && e.message)); }
  for (const k of ['splash', 'signin', 'home', 'campaign', 'fight']) ok(!!reached[k], mode + ': reached ' + k + (reached[k] ? ' (' + (reached[k] / 1000).toFixed(1) + ' s)' : ''));
  ok(errs.length === 0, mode + ': no page errors', errs.slice(0, 3));
  await ctx.close();

  /* wire sizes */
  const seen = new Map();
  for (const r of R.rows) {
    r.wire = r.bytes;
    const isStatic = r.method === 'GET' && !/^\/api\//.test(r.url) && r.status === 200 && !r.range;
    if (isStatic) { if (!seen.has(r.url)) seen.set(r.url, await brSize(port, r.url)); const b = seen.get(r.url); if (b && b.status === 200) { r.wire = b.n; r.brEnc = b.enc; } }
  }
  srv.close(); child.kill(); await new Promise(r => { child.once('exit', r); setTimeout(r, 4000); });
  const phases = ['splash', 'signin', 'home', 'campaign', 'fight'], sum = {}; let cum = 0; const cumBy = {};
  for (const p of phases) { const rows = R.rows.filter(r => r.phase === p); sum[p] = { n: rows.length, bytes: rows.reduce((a, r) => a + r.wire, 0) }; cum += sum[p].bytes; cumBy[p] = cum; }
  const kind = u => { const p = u.split('?')[0]; if (p === '/play' || p === '/') return 'page'; if (/^\/b\//.test(p)) return 'page chunk'; if (/^\/api\//.test(p)) return 'api';
    const m = /\.([a-z0-9]+)(?:\.bin)?$/i.exec(p); return m ? m[1].toLowerCase() : 'other'; };
  const byKind = {}; for (const r of R.rows) { const k = kind(r.url); byKind[k] = byKind[k] || { n: 0, bytes: 0 }; byKind[k].n++; byKind[k].bytes += r.wire; }
  console.log('  phase      files   MB(phase)  MB(total)  s@20Mbit(total)');
  for (const p of phases) console.log('  ' + p.padEnd(10) + String(sum[p].n).padStart(5) + mb(sum[p].bytes).padStart(11) + mb(cumBy[p]).padStart(11) + (cumBy[p] / LINE).toFixed(1).padStart(13));
  console.log('  by kind: ' + Object.entries(byKind).sort((a, b) => b[1].bytes - a[1].bytes).map(([k, v]) => k + ' ' + v.n + ' / ' + mb(v.bytes) + ' MB').join(', '));
  const top = R.rows.slice().sort((a, b) => b.wire - a.wire).slice(0, 25);
  console.log('  biggest: ' + top.map(r => r.phase + ' ' + r.url.split('?')[0] + ' ' + (r.wire / 1024).toFixed(0) + 'K' + (r.brEnc ? '(' + r.brEnc + ')' : '')).join(' | '));
  console.log('DLREPORT ' + JSON.stringify({ mode, reached, sum, cumBy, byKind, rows: R.rows.map(r => ({ p: r.phase, t: r.t, m: r.method, u: r.url, s: r.status, w: r.wire, e: r.brEnc || r.enc, ty: r.type, cc: r.cc, rg: r.range ? 1 : 0 })) }));
  return { mode, sum, cumBy };
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-dl1491-'));
  let browser;
  try {
    try { browser = await chromium.launch({ args: ['--mute-audio', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }); } catch (_) { browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] }); }
    const out = []; for (const m of MODES) out.push(await walk(browser, m, temp));
    console.log('\nSUMMARY (MB on the wire to the end of each phase; seconds on a 20 Mbit/s line)');
    for (const o of out) console.log('  ' + o.mode.padEnd(5) + ' first screen ' + mb(o.cumBy.splash) + ' MB (' + (o.cumBy.splash / LINE).toFixed(1) + ' s), sign-in ' + mb(o.cumBy.signin) + ' MB, home ' + mb(o.cumBy.home) + ' MB, first fight ' + mb(o.cumBy.fight) + ' MB (' + (o.cumBy.fight / LINE).toFixed(1) + ' s)');
  } catch (e) { fails++; console.log('  FAIL ' + (e && e.stack || e)); }
  finally { try { if (browser) await browser.close(); } catch (_) {} for (const c of procs) { try { c.kill(); } catch (_) {} } try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {} }
  console.log('\n' + (checks - fails) + '/' + checks + ' checks passed');
  process.exit(fails ? 1 : 0);
})();
