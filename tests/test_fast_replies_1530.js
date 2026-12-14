'use strict';
// v1530 FAST REPLIES (10k load drill 13 Dec 2026, "LOAD DRILL 10K 13DEC2026.md"; Phil 11 Dec: no player waits over 1 s for any reply).
// (a) MAP FIGHTS ON A HELPER FIRST (server/sim-pool.js runMap, MAP_FIGHT_HELPER_FIRST): the REAL battle pool (a real battle worker on
//     the shipped engine) and a stub helper on the same engine fingerprint:
//     1. fast helper, a worker free here: the map fight goes to the helper FIRST (v1528 fought it here); control
//        mapHelperFirst:false = v1528, fought here and the helper never asked;
//     2. helper refuses (503): the fight falls back to this server;
//     3. helper hangs: this server's hedge (150 ms) fights it and wins;
//     4. no helper free (other engine): fought here at once, the helper never asked;
//     every answer is the same fight, byte for byte, as the ordinary engine on the main thread.
// (b) NO-HOLD SAVES (server.js saveSoon {noHold}, SAVE_NOHOLD): with a slow disk (every journal commit DB_STORE_SYNC_TEST_MS = 1200 ms)
//     the first-session funnel event (/api/funnel) answers without waiting for the disk, and its change is still saved: after the
//     commit, a hard kill and a read of the world on disk the event is there. CONTROL SAVE_NOHOLD=0 (v1529): the reply waits.
// Asserts, exits non-zero. Runs on the cluster.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..'), GAME = path.join(root, 'emberweave-heroes.html');
const SH = require(path.join(root, 'server/sim-host.js')), POOL = require(path.join(root, 'server/sim-pool.js')), WS = require(path.join(root, 'server/world-store.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

/* ---------------- (a) map fights on a helper first ---------------- */
const host = SH.load(GAME), FP = SH.fingerprint(GAME), KEY = 'fast-replies-1530-' + 'k'.repeat(16);
const spec = (key, level) => ({ key, level, stars: 3, pips: 0, ref: 0, glyphRank: 6, tt: {}, ex: { techCrit: 0, techCritRes: 0, techHeal: 0, equip: {} }, fAtk: 40, fHp: 300, fApow: 20,
  techArmor: 60, techMr: 40, techHeal: 0, apMul: 1, skillLv: [10, 10, 10, 10], gearSkill: null, templeBonuses: null });
const snaps = (keys, lv) => JSON.parse(JSON.stringify(host.snapFromSpecs(keys.map(k => spec(k, lv)))));
const A = snaps(['vael', 'sylthaine', 'vireo', 'vex', 'gruel'], 60), B = snaps(['rhukk', 'astra', 'lumi', 'hollow', 'grosk'], 60);
const SEED = 1530001, liveArgs = () => [A, B, SEED];
const mainResult = JSON.stringify(host.auto(JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(B)), SEED));

function stubHelper(mode) {   // fast: fights and answers at once; busy: 503; hang: never answers; otherfp: reports another engine
  const S = { mode, liveSeen: 0, url: null };
  const srv = http.createServer((req, res) => {
    const out = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'GET' && req.url.startsWith('/health')) return out(200, { ok: true, fp: S.mode === 'otherfp' ? 'not-' + FP : FP, role: 'pc', serves: 'any', limit: 4, inFlight: 0, busy: false, ready: 1, others: 0 });
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      let m = {}; try { m = JSON.parse(body); } catch (e) {}
      S.liveSeen++;
      if (S.mode === 'busy' || S.mode === 'otherfp') return out(503, { busy: true });
      if (S.mode === 'hang') return;   // the request stays open
      out(200, { result: host.auto(m.args[0], m.args[1], m.args[2]) }); });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => { S.url = 'http://127.0.0.1:' + srv.address().port;
    S.close = () => { try { srv.closeAllConnections && srv.closeAllConnections(); } catch (e) {} srv.close(); }; r(S); }));
}
async function mapFight(mode, extra) {
  const stub = await stubHelper(mode);
  const pool = POOL.create(GAME, { size: 1, maxSize: 1, fp: FP, key: KEY, helperTimeoutMs: 20000, helpers: [{ url: stub.url, tier: 1, role: 'live' }], mapFast: true, ...(extra || {}) });
  try {
    for (let i = 0; i < 600 && !(pool.stats.ready > 0 && pool.stats.helper.helpers[0] && pool.stats.helper.helpers[0].why !== 'not checked'); i++) await sleep(100);
    ok(pool.stats.ready > 0, mode + ': the battle worker here is ready (helper ' + (pool.stats.helper.helpers[0].ok ? 'up' : 'not usable: ' + pool.stats.helper.helpers[0].why) + ')');
    const t0 = Date.now(), r = await pool.run('auto', liveArgs(), { mode: 'map' }), ms = Date.now() - t0;
    return { ms, same: JSON.stringify(r) === mainResult, M: { ...pool.stats.mapFast }, liveSeen: stub.liveSeen };
  } finally { pool.close(); stub.close(); }
}

/* ---------------- (b) no-hold saves ---------------- */
const SLOW = 1200;
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const kids = [];
async function server(db, extra) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const req = async (method, route, data, token) => { const t0 = Date.now();
    try { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(60000) });
      return { status: r.status, body: await r.json().catch(() => ({})), ms: Date.now() - t0 }; } catch (e) { return { status: 0, body: {}, ms: Date.now() - t0 }; } };
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(port), DB_FILE: db, DB_STORE: 'split', NODE_ENV: 'test', SIM_WORKERS: '1',
    REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'fr1530-secret', RL_MUL: '1000', DATABASE_URL: '', SAVE_NOHOLD: '', DB_STORE_SYNC_TEST_MS: '', ...(extra || {}) } }); kids.push(child);
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited'); try { if ((await fetch(base + '/health')).ok) break; } catch (_) {} await sleep(100); }
  await sleep(1500);
  const kill = async () => { child.kill('SIGKILL'); await new Promise(r => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); setTimeout(r, 3000); }); };
  return { req, kill };
}
async function funnelRun(noHold) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-fr1530-')), db = path.join(dir, 'db.json');
  let S = await server(db);
  const reg = (await S.req('POST', '/api/register', { name: 'frPl' + (noHold ? 'On' : 'Off'), pass: 'password1' })).body;   // the reply waits for its save: on disk
  await S.kill();
  S = await server(db, { SAVE_NOHOLD: noHold ? '1' : '0', DB_STORE_SYNC_TEST_MS: String(SLOW) });
  const evs = ['tut-open', 'coach-wait', 'go:fr1530'];
  const r = []; for (const ev of evs) r.push(await S.req('POST', '/api/funnel', { ev }, reg.token));
  await sleep(SLOW * evs.length + 2500);   // the group saves reach the disk
  await S.kill();   // hard: no exit save
  const u = WS.readWorld(db).users[reg.profile.id] || {};
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  return { statuses: r.map(x => x.status), maxMs: Math.max(...r.map(x => x.ms)), minMs: Math.min(...r.map(x => x.ms)), onDisk: (u.funnel || []).map(x => x.e), want: evs };
}

(async () => {
  try {
    // (a)
    const fast = await mapFight('fast', { hedgeMs: 5000 }), v1528 = await mapFight('fast', { mapHelperFirst: false });   // the stub fights on this test's own thread: no hedge race here (the hang case below covers the hedge)
    console.log('MEASURED fast helper: helper-first ' + fast.ms + ' ms ' + JSON.stringify(fast.M) + '; v1528 ' + v1528.ms + ' ms');
    ok(fast.same && fast.liveSeen === 1 && fast.M.helperFirst === 1 && fast.M.local === 0 && fast.M.helper === 1,
      'fast helper, a worker free here: the map fight went to the helper FIRST and its answer is the same fight as the main thread\'s');
    ok(fast.M.hedged === 0 && fast.M.hedgeLocalWon === 0, 'fast helper: the helper\'s answer was used, nothing fought here (hedged ' + fast.M.hedged + ')');
    ok(v1528.same && v1528.liveSeen === 0 && v1528.M.local === 1 && v1528.M.helperFirstOn === false, 'MAP_FIGHT_HELPER_FIRST off (v1528): fought here, the helper never asked, same fight');
    const busy = await mapFight('busy');
    console.log('MEASURED busy helper: ' + busy.ms + ' ms ' + JSON.stringify(busy.M));
    ok(busy.same && busy.liveSeen >= 1 && busy.M.helperFirst === 1 && busy.M.failed === 0, 'helper refuses (503): asked first, then fought here - same fight (' + busy.ms + ' ms)');
    const hang = await mapFight('hang');
    console.log('MEASURED hung helper: ' + hang.ms + ' ms ' + JSON.stringify(hang.M));
    ok(hang.same && hang.liveSeen === 1 && hang.M.hedged === 1 && hang.M.hedgeLocalWon === 1, 'helper never answers: hedged here after ' + hang.M.hedgeMs + ' ms and this server\'s answer won - same fight (' + hang.ms + ' ms)');
    ok(hang.ms < 10000, 'hung helper: the landing did not wait for the helper\'s 20 s timeout (' + hang.ms + ' ms; a fight here on this host: ' + v1528.ms + ' ms)');   // full suite 14 Dec: a loaded CT took 2.7 s for one fight here - the bound is the timeout, not the host's speed
    const other = await mapFight('otherfp');
    ok(other.same && other.liveSeen === 0 && other.M.noHelperFree === 1 && other.M.local === 1, 'no helper free (other engine): fought here at once, the helper never asked - same fight');
    // (b)
    const on = await funnelRun(true), off = await funnelRun(false);
    console.log('MEASURED funnel ON:  ' + JSON.stringify(on)); console.log('MEASURED funnel OFF: ' + JSON.stringify(off));
    ok(on.statuses.every(s => s === 200) && off.statuses.every(s => s === 200), 'every funnel event answered 200 in both runs');
    ok(on.maxMs + SLOW / 2 < off.minMs, 'SAVE_NOHOLD on: the funnel replies did not wait for the ' + SLOW + ' ms disk (max ' + on.maxMs + ' ms vs control fastest ' + off.minMs + ' ms)');
    ok(off.minMs >= SLOW - 100, 'CONTROL SAVE_NOHOLD=0 (v1529): the funnel reply waited for its save (min ' + off.minMs + ' ms)');
    ok(JSON.stringify(on.onDisk) === JSON.stringify(on.want), 'SAVE_NOHOLD on: after the commit and a hard kill every funnel event is in the world on disk (' + on.onDisk.join(', ') + ')');
    ok(JSON.stringify(off.onDisk) === JSON.stringify(off.want), 'CONTROL: the same events are on disk');
    console.log('PASS test_fast_replies_1530 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL after ' + pass + ' checks: ' + (e && e.stack || e)); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) {} } }
})();
