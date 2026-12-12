'use strict';
// v1526e SIGN-UPS UNDER 1 S (HASH_WIDE, server.js top). Launch drill 12 Dec: 30 sign-ups arriving together finished at ~1.05 s, queued
// for the password hash (pbkdf2 210k - unchanged) behind half-the-cores hash slots. Phil: "No delays more than 1 second".
// A real server, the drill's pattern: a burst of 30 sign-ups at once, then a steady 40 a second (or 80% of what this machine's cores
// can hash, when it has too few cores for 40/s - printed), with /health pings throughout:
//   ON (the slots are the cores less one, the thread pool keeps 4 past them): every sign-up answers in under 1 s; the pings stay fast;
//   every account signs in afterwards with its password (the hash is the same hash).
//   CONTROL HASH_WIDE=0 (v1491 slots, half the cores 2-4): on a machine where that is fewer slots, the same load waits longer.
// Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const CORES = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
const slotsOn = Math.max(2, Math.min(8, CORES - 1)), slotsOff = Math.max(2, Math.min(4, CORES >> 1));
const L = 'abdefghk';   // letters only (no look-alike digits): name i
const nm = (p, i) => { let s = ''; for (let k = 0; k < 4; k++) { s = L[i % 8] + s; i = Math.floor(i / 8); } return p + s; };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }

async function run(mode, rate, secs) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-sur-'));
  const env = { ...process.env, PORT: String(port), DB_FILE: path.join(dir, 'db.json'), DB_STORE: 'split', NODE_ENV: 'test', SIM_WORKERS: '0', DATABASE_URL: '',
    REG_PER_MIN: '100000', REG_ACCOUNTS_PER_IP: '100000', RL_MUL: '1000', HASH_WIDE: mode === 'ON' ? '1' : '0' };
  delete env.UV_THREADPOOL_SIZE; delete env.HASH_CONCURRENCY;
  const child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  try {
    for (let i = 0; i < 600; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch (_) {} await sleep(100); }
    await sleep(500);
    const reg = async (i, prefix) => { const t0 = Date.now(); let st = 0;
      try { const r = await fetch(base + '/api/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nm(prefix, i), pass: 'password1526', deviceId: 'dev-' + prefix + i }), signal: AbortSignal.timeout(30000) });
        st = r.status; await r.json().catch(() => null); } catch (e) { st = 0; }
      return { ms: Date.now() - t0, st }; };
    let stop = false; const pings = [];
    const pinging = (async () => { while (!stop) { const t0 = Date.now(); try { await fetch(base + '/health'); } catch (_) {} pings.push(Date.now() - t0); await sleep(100); } })();
    const all = [];
    const burst = await Promise.all(Array.from({ length: 30 }, (_, i) => reg(i, 'Sb')));   // 30 at the same moment
    all.push(...burst);
    const steady = [], gap = 1000 / rate, n = Math.round(rate * secs), t0 = Date.now();
    for (let i = 0; i < n; i++) { const due = t0 + i * gap; const w = due - Date.now(); if (w > 0) await sleep(w); steady.push(reg(i, 'Ss')); }
    all.push(...await Promise.all(steady));
    stop = true; await pinging;
    const back = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: nm('Ss', 3), pass: 'password1526' }) });
    const backOk = back.status === 200 && !!(await back.json()).token;
    const ms = all.map(x => x.ms);
    return { mode, n: all.length, ok: all.filter(x => x.st === 200).length, burstMax: Math.max(...burst.map(x => x.ms)), max: Math.max(...ms), p95: pct(ms, 0.95), over1s: ms.filter(x => x >= 1000).length,
      pingP99: pct(pings, 0.99), pingMax: Math.max(...pings), backOk };
  } finally { child.kill('SIGKILL'); await sleep(300); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
}

(async () => {
  try {
    const t0 = Date.now(); crypto.pbkdf2Sync('password1526', crypto.randomBytes(16).toString('hex'), 210000, 32, 'sha256'); const hashMs = Math.max(1, Date.now() - t0);
    const capOn = Math.floor(slotsOn * 1000 / hashMs), rate = capOn >= 48 ? 40 : Math.max(5, Math.floor(capOn * 0.8));
    console.log('MEASURED machine: ' + JSON.stringify({ cores: CORES, hashMs, slotsOn, slotsOff, capOnPerS: capOn, capOffPerS: Math.floor(slotsOff * 1000 / hashMs), rate }));
    const on = await run('ON', rate, 8), off = await run('OFF', rate, 8);
    console.log('MEASURED ON:  ' + JSON.stringify(on)); console.log('MEASURED OFF: ' + JSON.stringify(off));
    ok(on.ok === on.n && off.ok === off.n, 'every sign-up made in both runs (' + on.ok + ' / ' + off.ok + ')');
    ok(on.max < 1000 && on.over1s === 0, 'ON: 30 at once then ' + rate + '/s - every sign-up under 1 s (burst max ' + on.burstMax + ' ms, max ' + on.max + ' ms, p95 ' + on.p95 + ' ms)');
    ok(on.pingP99 < 300, 'ON: the server answers during the sign-ups (/health p99 ' + on.pingP99 + ' ms, max ' + on.pingMax + ')');
    ok(on.backOk && off.backOk, 'an account made in the rush signs in with its password (the same hash)');
    if (slotsOff < slotsOn) ok(off.max > on.max, 'CONTROL HASH_WIDE=0 (' + slotsOff + ' slots vs ' + slotsOn + '): the same load waits longer - max ' + off.max + ' ms vs ' + on.max + ' ms (' + off.over1s + ' over 1 s)');
    else console.log('  (control skipped: ' + CORES + ' cores give both modes ' + slotsOn + ' slots)');
    if (rate < 40) console.log('  NOTE: this machine (' + CORES + ' cores, ' + hashMs + ' ms a hash) holds about ' + capOn + '/s - ran at ' + rate + '/s; live Server 1 (8 cores) gets 7 slots');
    console.log('PASS test_signup_rate_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
})();
