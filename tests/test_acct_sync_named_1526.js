'use strict';
// v1526g ACCT_SYNC_NAMED (server.js acctStatusSync). Drill v1526f: Server 2 asked for 3 whole-world saves from the account status sync - the
// first sync after the rush notes passSeenAt on every new player. Two real servers: Server 1 (the account server) and Server 2 (syncs every
// 1 s). 6 players sign up through Server 2, the sync runs:
//   ON: no whole-world save from acctStatusSync (DB_STORE_TRACE_FULL) and, after a hard kill of Server 2, every new player's passSeenAt is
//   on disk (the named save wrote them).
//   CONTROL ACCT_SYNC_NAMED=0 (v1526f): the sync asks for a whole-world save.
// Also LONG TURNS (v1526g, same servers): a 700 ms block on Server 2's main thread (LONG_TURN_TEST_MS) shows in save-stats longTurns with
// its name, and (v1526h) the CPU profile window holding it is kept with longTurnTestBlock on its stack; LONG_TURN_TRACE=0 = neither.
// Asserts, exits non-zero.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const WS = require(path.join(root, 'server/world-store.js'));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SECRET = 'asn-link-secret-1526';
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const kids = new Set();
async function server(db, extra) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, PORT: String(port), DB_FILE: db, DB_STORE: 'split', NODE_ENV: 'test', SIM_WORKERS: '0', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', RL_MUL: '1000',
    DATABASE_URL: '', SMTP_HOST: '', BUSY_SHED: '0', ACCOUNT_LINK_SECRET: SECRET, DB_STORE_TRACE_FULL: '1', ...(extra || {}) };
  for (const k of ['CLOCK_FILE', 'ACCT_SYNC_NAMED', 'LONG_TURN_TRACE', 'LONG_TURN_TEST_MS', 'LONG_TURN_PROFILE']) if (!extra || !(k in extra)) delete env[k];
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: 'ignore', env }); kids.add(child);
  for (let i = 0; i < 600; i++) { if (child.exitCode !== null) throw Error('server exited'); try { if ((await fetch(base + '/health')).ok) break; } catch (_) {} await sleep(100); }
  const req = async (method, route, data, token) => { try { const r = await fetch(base + route, { method, headers: { 'x-forwarded-for': '10.6.' + (Math.random() * 250 | 0) + '.1', ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(60000) });
    return { status: r.status, body: await r.json().catch(() => ({})) }; } catch (e) { return { status: 0, body: {} }; } };
  const kill = async () => { child.kill('SIGKILL'); await new Promise(r => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); setTimeout(r, 3000); }); kids.delete(child); };
  return { base, req, kill };
}
const syncKey = k => /acctStatusSync/.test(k);
async function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-asn-')); for (const d of ['s1', 's2']) fs.mkdirSync(path.join(dir, d));
  const DB1 = path.join(dir, 's1', 'db1.json'), DB2 = path.join(dir, 's2', 'db2.json');
  const S1 = await server(DB1, {});
  const sat = extra => ({ ACCOUNT_AUTHORITY: S1.base, ACCOUNT_STATUS_MS: '1000', SERVER_NAME: 'Server 2', ...(mode === 'OFF' ? { ACCT_SYNC_NAMED: '0', LONG_TURN_TRACE: '0' } : {}), ...(extra || {}) });
  let S2 = await server(DB2, sat());
  const adm = await S2.req('POST', '/api/register', { name: 'asnAdm' + mode, pass: 'password1' }); assert.ok(adm.status === 200 && adm.body.profile, 'admin sign-up: ' + JSON.stringify(adm.body).slice(0, 200));
  await sleep(2500); await S2.kill();
  S2 = await server(DB2, sat({ ADMIN_IDS: adm.body.profile.id, LONG_TURN_TEST_MS: '700', LONG_TURN_TEST_AT_MS: '4000', LONG_TURN_TEST_REPEAT: '2', LONG_TURN_TEST_EVERY_MS: '2500', LONG_TURN_PROFILE: '1', LONG_TURN_PROFILE_MIN_MS: '300', LONG_TURN_PROFILE_GAP_MS: '0' }));   // MIN 300: the lag probe sees a 700 ms block as 499-579 ms   // v1526j: the profiler is opt-in and ARMED - the 1st block arms it, the 2nd is recorded
  const at = (await S2.req('POST', '/api/login', { name: 'asnAdm' + mode, pass: 'password1' })).body.token; assert.ok(at, 'admin login');
  await sleep(2500);
  const s0 = (await S2.req('GET', '/api/dev/save-stats', null, at)).body || {};
  const ids = [];
  for (let i = 0; i < 6; i++) { const r = await S2.req('POST', '/api/register', { name: 'asn' + mode + i, pass: 'password1' }); assert.ok(r.status === 200 && r.body.profile, 'sign-up ' + i + ': ' + r.status); ids.push(r.body.profile.id); }
  await sleep(6500);   // several syncs; both test blocks have run and the armed window has closed
  const s1 = (await S2.req('GET', '/api/dev/save-stats', null, at)).body || {};
  const prof = (s1.longTurns && s1.longTurns.profile) || null, profFiles = prof ? prof.files.filter(f => fs.existsSync(f)).length : 0;
  await S2.kill();   // hard: no exit save
  const w = WS.readWorld(DB2), seen = ids.filter(id => w.users[id] && typeof w.users[id].passSeenAt === 'number').length;
  await S1.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  const n = s => Object.entries((s && s.fullCallers) || {}).filter(([k]) => syncKey(k)).reduce((a, [, v]) => a + (typeof v === 'number' ? v : (v && v.n) || 0), 0);
  const lt = s1.longTurns || null;
  /* v1527 (13 Dec): when V8 has optimised Node's timer loop it can inline the test block into it - the kept window's busy stretch (689 ms)
     was then named 'listOnTimeout timers' (4 of 9 runs on 13 Dec, same profiler code as the live build). A window whose 500+ ms busy
     stretch is the block by name, or the timer callback that ran it, is the block. */
  const blk = prof && ((prof.recent || []).find(x => (x.stack || []).concat(x.top || []).some(f => /longTurnTestBlock/.test(f)))
    || (prof.recent || []).find(x => x.busyMs >= 500 && /^listOnTimeout /.test(String((x.top || [])[0] || ''))));
  return { mode, profile: prof ? { mode: prof.mode, armed: prof.armed, dropped: prof.dropped, saved: prof.saved, windows: prof.windows, filesOnDisk: profFiles, err: prof.err, recent: (prof.recent || []).map(x => ({ at: x.at, busyMs: x.busyMs, gap: x.maxGapMs, top: (x.top || []).slice(0, 2) })), block: blk ? { busyMs: blk.busyMs, top: (blk.top || []).slice(0, 3), stack: (blk.stack || []).slice(0, 4) } : null } : null, syncWhole: n(s1) - n(s0), seen, of: ids.length, longTurns: lt ? { n: lt.n, maxMs: lt.maxMs, slow: (lt.slow || []).slice(-2), gc: lt.gc && { n: lt.gc.n, maxMs: lt.gc.maxMs } } : null };
}
(async () => {
  try {
    const on = await run('ON'), off = await run('OFF');
    console.log('MEASURED ON:  ' + JSON.stringify(on)); console.log('MEASURED OFF: ' + JSON.stringify(off));
    ok(on.syncWhole === 0, 'ON: the account status sync asked for no whole-world save (' + on.syncWhole + ')');
    ok(on.seen === on.of && off.seen === off.of, 'every new player\'s synced state is on disk after a hard kill (ON ' + on.seen + '/' + on.of + ', OFF ' + off.seen + '/' + off.of + ')');
    ok(off.syncWhole >= 1, 'CONTROL ACCT_SYNC_NAMED=0 (v1526f): the sync asked for ' + off.syncWhole + ' whole-world save(s)');
    const blk = on.longTurns && (on.longTurns.slow || []).find(x => x.lagMs >= 500 && (x.work || []).some(w => /^test-block /.test(w)));
    ok(!!blk, 'LONG TURNS: the 700 ms block is noted with its name (' + JSON.stringify(blk || on.longTurns) + ')');
    ok(on.longTurns && on.longTurns.gc && on.longTurns.gc.n > 0, 'LONG TURNS: garbage collections are counted (' + JSON.stringify(on.longTurns && on.longTurns.gc) + ')');
    ok(on.profile && on.profile.mode === 'armed' && on.profile.armed >= 1 && on.profile.block && on.profile.block.busyMs >= 500 && on.profile.filesOnDisk >= 1, 'CPU PROFILE (v1526h, armed v1526j): the 1st 700 ms block armed it, the window with the 2nd was kept - its longest busy stretch ' + JSON.stringify(on.profile) + '');
    ok(off.longTurns === null && off.profile === null, 'CONTROL LONG_TURN_TRACE=0: no longTurns, no profile in save-stats');
    console.log('PASS test_acct_sync_named_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) {} } }
})();
