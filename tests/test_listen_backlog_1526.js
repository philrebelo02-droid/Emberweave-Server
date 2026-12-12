/* v1526c LISTEN BACKLOG: the game server's accept queue is LISTEN_BACKLOG (default 4096, capped by net.core.somaxconn), not Node's 511.
   The load copy's ~16 s stalls at the Skyfall round opens: the game thread idle, the kernel's accept queue for :8080 full (ListenOverflows),
   new connections' handshakes dropped and resent after 1+2+4+8 s. Linux only (reads the queue with `ss`, the kernel's own figure).
   1. ON: the listening socket's queue is min(4096, somaxconn); LISTEN_BACKLOG=0: min(511, somaxconn) - the old listen(PORT).
   2. A burst of new connections (900 at once) while the game thread is busy 600 ms a turn (SKY_TEST_BUSY_MS): the slowest handshake ON vs OFF.
      With 511 the queue overflows and some handshakes wait for the client's 1 s resend; with 4096 none do (asserted when somaxconn > 900). */
'use strict';
const assert = require('assert'), path = require('path'), fs = require('fs'), os = require('os'), net = require('net'), { spawn, execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok   ' + m); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
async function start(dir, env) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port; let log = '';
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
    env: { ...process.env, PORT: String(port), DB_FILE: path.join(dir, 'db.json'), NODE_ENV: 'test', DATABASE_URL: '', ...env } });
  child.stderr.on('data', d => { log = (log + d).slice(-3000); });
  for (const t0 = Date.now(); Date.now() - t0 < 120000;) { if (child.exitCode !== null) throw Error('server exited: ' + log);
    try { if ((await fetch(base + '/health')).ok) return { port, child }; } catch (_) {} await sleep(150); }
  throw Error('server not ready: ' + log);
}
async function stop(f) { if (!f || !f.child || f.child.exitCode !== null) return; const ex = new Promise(r => f.child.once('exit', r)); f.child.kill(); await Promise.race([ex, sleep(20000)]); }
const queueOf = port => { const out = execFileSync('ss', ['-ltnH', 'sport = :' + port], { encoding: 'utf8' }).trim().split('\n')[0] || ''; const c = out.trim().split(/\s+/); return +c[2]; };   // LISTEN: Send-Q = the backlog
/* N connections opened together; the slowest handshake (ms) and how many took a second or more */
async function burst(port, N) {
  const times = await Promise.all(Array.from({ length: N }, () => new Promise(res => { const t0 = Date.now();
    const s = net.connect({ port, host: '127.0.0.1' }); s.setTimeout(30000);
    s.once('connect', () => { const ms = Date.now() - t0; s.destroy(); res(ms); }); s.once('error', () => res(-1)); s.once('timeout', () => { s.destroy(); res(30000); }); })));
  return { max: Math.max(...times), over1s: times.filter(x => x >= 1000).length, failed: times.filter(x => x < 0).length };
}
(async () => {
  if (process.platform !== 'linux') { console.log('SKIP test_listen_backlog_1526 (Linux only: ss and the kernel accept queue)'); return; }
  const som = +fs.readFileSync('/proc/sys/net/core/somaxconn', 'utf8').trim();
  console.log('  .. net.core.somaxconn = ' + som);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-backlog-')), out = {};
  try {
    for (const mode of ['ON', 'OFF']) {
      const dir = path.join(tmp, mode); fs.mkdirSync(dir);
      const f = await start(dir, Object.assign({ SKY_TEST_BUSY_MS: '600' }, mode === 'OFF' ? { LISTEN_BACKLOG: '0' } : {}));
      try { out[mode] = { queue: queueOf(f.port), burst: await burst(f.port, 900) }; } finally { await stop(f); }
      console.log('MEASURED ' + mode + ': ' + JSON.stringify(out[mode]));
    }
    ok(out.ON.queue === Math.min(4096, som), 'ON: the accept queue is min(4096, somaxconn) = ' + out.ON.queue);
    ok(out.OFF.queue === Math.min(511, som), 'LISTEN_BACKLOG=0: the accept queue is Node\'s default min(511, somaxconn) = ' + out.OFF.queue);
    ok(out.ON.burst.failed === 0, 'ON: all 900 connections opened (' + out.ON.burst.failed + ' failed)');
    if (som > 900) ok(out.ON.burst.over1s === 0, '900 new connections with the game thread busy 600 ms a turn: ' + out.OFF.burst.over1s + ' waited 1 s or more OFF (slowest ' + out.OFF.burst.max + ' ms) -> ' + out.ON.burst.over1s + ' ON (slowest ' + out.ON.burst.max + ' ms)');
    else console.log('  .. somaxconn ' + som + ' <= 900: the burst cannot show the difference here (OFF slowest ' + out.OFF.burst.max + ' ms, ON ' + out.ON.burst.max + ' ms)');
    console.log('PASS test_listen_backlog_1526 (' + pass + ' checks)');
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exitCode = 1; });
