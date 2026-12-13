'use strict';
// v1527 CHECK_IDLE_PUMP_MS (drill v1526j: once the fights stopped, the check backlog drained at ~2/s instead of speeding up). A real
// server (SIM_WORKERS 1) whose only helper is a proxy in front of a real server/sim-helper.js: it refuses every fight (503) while the
// players fight - so every check waits - and then lets every other request through (a helper shared with another server, often full).
// No fight arrives after that: only the dispatcher's own wakes (onFree, the fallback timer) drain the backlog.
//  - save-stats checks names what drives the dispatcher (enqueue / onFree / timer wakes, refusals) and every helper's view;
//  - ON (250 ms idle fallback) the quiet backlog empties sooner than CHECK_IDLE_PUMP_MS=0 (v1127's 2 s fallback);
//  - every check ran in both (receipts done, nothing waiting).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { spawn } = require('node:child_process');
const R = require('./helpers/split-rig.cjs');
const KEY = 'idlepump-test-key-' + 'p'.repeat(16), SQUAD = ['vael', 'sylthaine', 'vireo'], FIGHTS = 12;
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(fs.readFileSync(path.join(R.root, 'emberweave-heroes.html'), 'utf8')) || [])[1];
const WON = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: SQUAD.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL ' + m); } };

async function realHelper() {
  const port = await R.freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-ip-helper-')), cfg = path.join(dir, 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify({ key: KEY, port, host: '127.0.0.1', workers: 2, busyCpu: 5 }));
  const child = spawn(process.execPath, [path.join(R.root, 'server/sim-helper.js')], { env: { ...process.env, SIM_HELPER_CONFIG: cfg }, stdio: 'ignore', windowsHide: true });
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 150; i++) { try { const j = await (await fetch(url + '/health')).json(); if (j.ready > 0) return { url, close: () => child.kill() }; } catch (e) {} await R.sleep(200); }
  child.kill(); throw Error('helper did not start');
}
function proxy(target) {   // mode 'refuse': every /battle 503; 'flaky': every other /battle 503 (a helper another server keeps full)
  const P = { mode: 'refuse', n: 0, refused: 0, passed: 0, url: null };
  const srv = http.createServer((req, res) => {
    let body = []; req.on('data', d => body.push(d)); req.on('end', async () => {
      const isBattle = req.url.startsWith('/battle');
      if (isBattle && (P.mode === 'refuse' || (P.mode === 'flaky' && (P.n++ % 2 === 0)))) { P.refused++; res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"busy":true}'); }
      if (isBattle) P.passed++;
      try { const r = await fetch(target + req.url, { method: req.method, headers: { 'content-type': 'application/json', 'x-helper-key': req.headers['x-helper-key'] || '' }, body: req.method === 'POST' ? Buffer.concat(body) : undefined });
        const t = await r.text(); res.writeHead(r.status, { 'content-type': 'application/json' }); res.end(t); } catch (e) { res.writeHead(502); res.end('{}'); }
    });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => { P.url = 'http://127.0.0.1:' + srv.address().port; P.close = () => srv.close(); r(P); }));
}
async function run(idleMs, help) {
  const px = await proxy(help.url);
  const env = { SIM_WORKERS: '1', SIM_RESOLVE_WAIT_MS: '0', SIM_HELPERS: px.url, SIM_HELPER_KEY: KEY, SERVER_ID: '1', CHECK_IDLE_PUMP_MS: String(idleMs) };
  const S = await R.server({ env });
  try {
    const B = await R.boot(S, 'ip' + idleMs, 2, { world: false });
    await S.kill(); await S.start(B.adminId, env); await R.sleep(1500);
    for (const p of B.players) for (let i = 0; i < FIGHTS; i++) {
      const st = await S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1, heroIds: SQUAD, requestId: 'ip-s-' + idleMs + p.id + i }, p.token, p.ip);
      if (st.status !== 200) throw Error('start ' + JSON.stringify(st.body).slice(0, 120));
      await S.req('POST', '/api/campaign/resolve', { attemptId: st.body.attemptId, requestId: 'ip-r-' + idleMs + p.id + i, inputLog: [[1, 'auto', -1, 1]], digest: WON, won: true, stars: 3, build: BUILD }, p.token, p.ip);
    }
    const tok = (await S.req('POST', '/api/login', { name: 'ip' + idleMs + 'Adm', pass: 'password1' }, null, '10.77.0.9')).body.token || B.A;
    const stat = async () => (await S.req('GET', '/api/dev/save-stats', null, tok)).body || {};
    await R.sleep(2500);   // quiet: no fight for 2 s
    const s0 = await stat(); const waiting0 = s0.checks ? s0.checks.waiting : -1;
    px.mode = 'flaky'; const t0 = Date.now(); let s1 = s0;
    for (let i = 0; i < 240; i++) { await R.sleep(250); s1 = await stat(); if (s1.checks && s1.checks.waiting === 0 && s1.checks.inFlight === 0) break; }
    return { idleMs, waiting0, drainMs: Date.now() - t0, left: s1.checks && s1.checks.waiting, verify: s1.checks && s1.checks.verify, refused: px.refused, passed: px.passed, checks: !!s0.checks, helpers: s1.checks && s1.checks.pool && s1.checks.pool.helpers.length };
  } finally { await S.kill(); px.close(); }
}

(async () => {
  const help = await realHelper();
  try {
    const on = await run(250, help), off = await run(0, help);
    console.log('MEASURED ON:  ' + JSON.stringify(on));
    console.log('MEASURED OFF: ' + JSON.stringify(off));
    ok(on.checks && on.helpers === 1 && on.verify && typeof on.verify.timerWakes === 'number', 'save-stats checks: the dispatcher counters and the helper view (' + JSON.stringify(on.verify && { timer: on.verify.timerWakes, onFree: on.verify.wakeups, enqueue: on.verify.enqueueWakes, noHelper: on.verify.refusedNoHelper }) + ')');
    ok(on.waiting0 >= 2 * FIGHTS - 2 && off.waiting0 >= 2 * FIGHTS - 2, 'every fight waited for its check while the helper refused (' + on.waiting0 + ' / ' + off.waiting0 + ')');
    ok(on.left === 0 && off.left === 0, 'quiet, with the helper free every other time: every check ran in both (ON ' + on.drainMs + ' ms, OFF ' + off.drainMs + ' ms)');
    ok(on.drainMs < off.drainMs, 'ON the quiet backlog empties sooner: ' + on.drainMs + ' ms vs ' + off.drainMs + ' ms with the 2 s fallback (CHECK_IDLE_PUMP_MS=0)');
  } finally { help.close(); }
  console.log('test_idle_pump_1527: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
