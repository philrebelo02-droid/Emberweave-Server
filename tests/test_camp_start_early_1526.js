'use strict';
// v1526g CAMPAIGN START DOES NOT WAIT FOR THE DISK (CAMP_START_EARLY, server.js). Drill v1526f, S1 copy: five ~10 s bursts of campaign
// start / resolve replies over 1 s, all released by one save - a journal fsync on the copy's shared SATA SSD took 0.9-1.6 s.
// A slow disk here: every journal commit takes DB_STORE_SYNC_TEST_MS (1200 ms). 10 players start and resolve their first fight:
//   ON: every start answers under 500 ms; the resolve (it pays) still waits for its own save; after a hard kill and a restart every
//   player's gold is what it was when the resolves answered (nothing acked was lost).
//   CONTROL CAMP_START_EARLY=0 (v1526f): the starts wait for the disk too.
// Asserts, exits non-zero.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const WS = require(path.join(root, 'server/world-store.js'));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SQUAD = ['vael', 'sylthaine', 'vireo'];
const WON = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: SQUAD.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8')) || [])[1];
const N = 10, SLOW = 1200;
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const kids = [];
async function server(db, extra) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const req = async (method, route, data, token) => { const t0 = Date.now();
    try { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(60000) });
      return { status: r.status, body: await r.json().catch(() => ({})), ms: Date.now() - t0 }; } catch (e) { return { status: 0, body: {}, ms: Date.now() - t0 }; } };
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(port), DB_FILE: db, DB_STORE: 'split', NODE_ENV: 'test', SIM_WORKERS: '1',
    REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'cse-secret', RL_MUL: '1000', DATABASE_URL: '', CAMP_START_EARLY: '', DB_STORE_SYNC_TEST_MS: '', ...(extra || {}) } }); kids.push(child);
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited'); try { if ((await fetch(base + '/health')).ok) break; } catch (_) {} await sleep(100); }
  await sleep(3000);   // the battle worker loads the engine
  const kill = async () => { child.kill('SIGKILL'); await new Promise(r => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); setTimeout(r, 3000); }); };
  return { req, kill };
}
async function world(dir) {   // N players with stamina and tokens, cloned from one registered account; an admin for save-stats
  const db = path.join(dir, 'db.json'); const S = await server(db);
  const adm = (await S.req('POST', '/api/register', { name: 'cseAdm', pass: 'password1' })).body;
  const tpl = (await S.req('POST', '/api/register', { name: 'cseTpl', pass: 'password1' })).body;
  await S.req('GET', '/api/ledger', null, tpl.token); await sleep(600); await S.kill();
  const w = WS.readWorld(db), base = w.users[tpl.profile.id], players = [];
  for (let i = 0; i < N; i++) { const id = 'cse' + String(i).padStart(4, '0'), u = JSON.parse(JSON.stringify(base)); u.id = id; u.name = 'csePl' + i; u.led.stam = { v: 999, ts: Date.now() };
    w.users[id] = u; w.byName[u.name.toLowerCase()] = id; const raw = crypto.randomBytes(16).toString('hex');
    w.tokens[crypto.createHash('sha256').update(raw).digest('hex')] = { id, iat: Date.now(), exp: Date.now() + 86400000 }; players.push({ id, token: raw }); }
  WS.writeWorld(db, w);
  return { db, adminId: adm.profile.id, players };
}
async function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-cse-')), W = await world(dir);
  let S = await server(W.db, { ADMIN_IDS: W.adminId, CAMP_START_EARLY: mode === 'ON' ? '1' : '0', DB_STORE_SYNC_TEST_MS: String(SLOW) });
  const starts = await Promise.all(W.players.map((p, i) => S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1, heroIds: SQUAD, requestId: 'cse' + mode + i + 's' }, p.token)));
  const res = await Promise.all(W.players.map((p, i) => starts[i].status === 200
    ? S.req('POST', '/api/campaign/resolve', { attemptId: starts[i].body.attemptId, requestId: 'cse' + mode + i + 'r', inputLog: [[1, 'auto', -1, 1]], digest: WON, won: true, stars: 3, build: BUILD }, p.token)
    : Promise.resolve({ status: starts[i].status, body: {}, ms: 0 })));
  const before = await Promise.all(W.players.map(p => S.req('GET', '/api/ledger', null, p.token)));
  const at = (await S.req('POST', '/api/login', { name: 'cseAdm', pass: 'password1' })).body.token;
  const st = (await S.req('GET', '/api/dev/save-stats', null, at)).body || {};
  await S.kill();   // hard: no exit save
  S = await server(W.db, {});
  const after = await Promise.all(W.players.map(p => S.req('GET', '/api/ledger', null, p.token)));
  await S.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  const g = a => a.map(r => (r.body && r.body.gold) | 0);
  return { mode, started: starts.filter(s => s.status === 200).length, resolved: res.filter(r => r.status === 200 && r.body && r.body.ok).length,
    startMax: Math.max(...starts.map(r => r.ms)), startMin: Math.min(...starts.map(r => r.ms)), resolveMin: Math.min(...res.map(r => r.ms)), resolveMax: Math.max(...res.map(r => r.ms)),
    gold: res.reduce((a, r) => a + ((r.body && r.body.reward && r.body.reward.gold) | 0), 0), goldBefore: g(before), goldAfter: g(after), early: ((st.campStart || {}).early) | 0 };
}
(async () => {
  try {
    const on = await run('ON'), off = await run('OFF');
    const show = x => JSON.stringify(Object.assign({}, x, { goldBefore: x.goldBefore.slice(0, 3), goldAfter: x.goldAfter.slice(0, 3) }));
    console.log('MEASURED ON:  ' + show(on)); console.log('MEASURED OFF: ' + show(off));
    ok(on.started === N && on.resolved === N && off.started === N && off.resolved === N, 'all ' + N + ' fights started and resolved in both runs');
    ok(on.startMax + SLOW / 2 < off.startMin && on.early === N,   /* v1527: no absolute bound - a busy host added ~1 s to every start ON and OFF alike (ON min 999, OFF min 2453); the disk wait is the gap to the control */
       'ON: every start answered without waiting for the ' + SLOW + ' ms disk (max ' + on.startMax + ' ms vs the control fastest ' + off.startMin + ' ms; ' + on.early + ' early)');   // v1526: was < 500 ms - a busy cluster host adds ~520 ms to every cold start ON and OFF alike (ON min 517, OFF min 1805 = 1200 + ~600), so the bound is the disk wait itself
    ok(on.resolveMin >= SLOW - 100, 'ON: the resolve (it pays) still waits for its own save (min ' + on.resolveMin + ' ms)');
    ok(on.gold === off.gold && on.gold > 0, 'ON pays exactly what the control pays (gold ' + on.gold + ' / ' + off.gold + ')');
    ok(JSON.stringify(on.goldAfter) === JSON.stringify(on.goldBefore) && on.goldBefore.every(x => x > 0), 'ON: after a hard kill and a restart every player has the gold the resolves answered with (nothing acked lost)');
    ok(JSON.stringify(off.goldAfter) === JSON.stringify(off.goldBefore), 'CONTROL: the same after the restart');
    ok(off.startMin >= SLOW - 100 && off.early === 0, 'CONTROL CAMP_START_EARLY=0 (v1526f): the starts waited for the disk (min ' + off.startMin + ' ms)');
    console.log('PASS test_camp_start_early_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) {} } }
})();
