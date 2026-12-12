'use strict';
// v1526e CAMPAIGN RESOLVE UNDER 1 S (CAMP_RESOLVE_WAIT_MS, server.js). Launch drill 12 Dec: 18 first campaign fights answered at up to
// 1.25 s - each waited the whole SIM_RESOLVE_WAIT_MS (1.2 s) for its replay on the battle helpers. Phil: "No delays more than 1 second".
// One battle worker (SIM_WORKERS=1) and 100 players resolving their first fight at once - far more replays than one worker does in a
// second:
//   ON: every resolve answers in under 1 s, paid exactly as the CONTROL pays (same gold for the same fights), the replays that missed the
//   wait are checked later (none lost) and no replay runs on the main thread.
//   CONTROL CAMP_RESOLVE_FAST=0 (v1526d): resolves wait up to 1.2 s.
// Asserts, exits non-zero.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const WS = require(path.join(root, 'server/world-store.js'));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const SQUAD = ['vael', 'sylthaine', 'vireo'];
const WON = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: SQUAD.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8')) || [])[1];
const N = 100;
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const kids = [];
async function server(db, extra) {
  const port = await freePort(), base = 'http://127.0.0.1:' + port;
  const req = async (method, route, data, token) => { const t0 = Date.now();
    try { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(60000) });
      return { status: r.status, body: await r.json().catch(() => ({})), ms: Date.now() - t0 }; } catch (e) { return { status: 0, body: {}, ms: Date.now() - t0 }; } };
  const child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(port), DB_FILE: db, DB_STORE: 'split', NODE_ENV: 'test', SIM_WORKERS: '1',
    REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'crw-secret', RL_MUL: '1000', DATABASE_URL: '', ...(extra || {}) } }); kids.push(child);
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited'); try { if ((await fetch(base + '/health')).ok) break; } catch (_) {} await sleep(100); }
  await sleep(3000);   // the battle worker loads the engine
  const kill = async () => { child.kill('SIGKILL'); await new Promise(r => { if (child.exitCode !== null || child.signalCode !== null) r(); else child.once('exit', r); setTimeout(r, 3000); }); };
  return { req, kill };
}
async function world(dir) {   // N players with stamina and tokens, cloned from one registered account; an admin for save-stats
  const db = path.join(dir, 'db.json'); let S = await server(db);
  const adm = (await S.req('POST', '/api/register', { name: 'crwAdm', pass: 'password1' })).body;
  const tpl = (await S.req('POST', '/api/register', { name: 'crwTpl', pass: 'password1' })).body;
  await S.req('GET', '/api/ledger', null, tpl.token); await sleep(600); await S.kill();
  const w = WS.readWorld(db), base = w.users[tpl.profile.id], players = [];
  for (let i = 0; i < N; i++) { const id = 'crw' + String(i).padStart(4, '0'), u = JSON.parse(JSON.stringify(base)); u.id = id; u.name = 'crwPlayer' + i; u.led.stam = { v: 999, ts: Date.now() };
    w.users[id] = u; w.byName[u.name.toLowerCase()] = id; const raw = crypto.randomBytes(16).toString('hex');
    w.tokens[crypto.createHash('sha256').update(raw).digest('hex')] = { id, iat: Date.now(), exp: Date.now() + 86400000 }; players.push({ id, token: raw }); }
  WS.writeWorld(db, w);
  return { db, adminId: adm.profile.id, players };
}
async function run(mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-crw-')), W = await world(dir);
  const S = await server(W.db, { ADMIN_IDS: W.adminId, CAMP_RESOLVE_FAST: mode === 'ON' ? '1' : '0' });
  const starts = await Promise.all(W.players.map((p, i) => S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1, heroIds: SQUAD, requestId: 'crw' + mode + i + 's' }, p.token)));
  const res = await Promise.all(W.players.map((p, i) => starts[i].status === 200
    ? S.req('POST', '/api/campaign/resolve', { attemptId: starts[i].body.attemptId, requestId: 'crw' + mode + i + 'r', inputLog: [[1, 'auto', -1, 1]], digest: WON, won: true, stars: 3, build: BUILD }, p.token)
    : Promise.resolve({ status: starts[i].status, body: {}, ms: 0 })));
  const at = (await S.req('POST', '/api/login', { name: 'crwAdm', pass: 'password1' })).body.token;
  await sleep(12000);   // the checks that missed the wait finish on the one worker
  const st = (await S.req('GET', '/api/dev/save-stats', null, at)).body.battles || {};
  await S.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  const ms = res.map(r => r.ms), v = st.verify || {};
  return { mode, started: starts.filter(s => s.status === 200).length, ok: res.filter(r => r.status === 200 && r.body && r.body.ok).length,
    max: Math.max(...ms), p95: pct(ms, 0.95), p50: pct(ms, 0.5), over1s: ms.filter(x => x >= 1000).length,
    pending: res.filter(r => r.body && r.body.verify === 'pending').length, gold: res.reduce((a, r) => a + ((r.body && r.body.reward && r.body.reward.gold) | 0), 0),
    stars: res.reduce((a, r) => a + ((r.body && r.body.stars) | 0), 0), mainThread: st.mainThread | 0,
    verify: { queued: v.queued | 0, accepted: v.accepted | 0, flagged: v.flagged | 0, backlog: v.backlog | 0, inFlight: v.inFlight | 0, attached: v.attached | 0 } };
}
(async () => {
  try {
    const on = await run('ON'), off = await run('OFF');
    console.log('MEASURED ON:  ' + JSON.stringify(on)); console.log('MEASURED OFF: ' + JSON.stringify(off));
    ok(on.started === N && on.ok === N && off.ok === N, 'all ' + N + ' first fights resolved in both runs (' + on.ok + ' / ' + off.ok + ')');
    ok(on.max < 1000 && on.over1s === 0, 'ON: every resolve under 1 s with ' + N + ' replays on one worker (max ' + on.max + ' ms, p95 ' + on.p95 + ', p50 ' + on.p50 + '; ' + on.pending + ' answered first, checked later)');
    ok(on.gold === off.gold && on.stars === off.stars && on.gold > 0, 'ON pays exactly what the control pays (gold ' + on.gold + ' / ' + off.gold + ', stars ' + on.stars + ' / ' + off.stars + ')');
    const left = x => x.backlog + x.inFlight + x.attached;
    ok(on.verify.queued >= on.pending && on.verify.accepted + on.verify.flagged + left(on.verify) >= on.verify.queued, 'ON: no check lost - every fight answered first is checked or waiting (' + JSON.stringify(on.verify) + ')');
    ok(on.mainThread === 0 && off.mainThread === 0, 'no replay ran on the main thread (' + on.mainThread + ' / ' + off.mainThread + ')');
    ok(off.max >= 1100, 'CONTROL CAMP_RESOLVE_FAST=0 (v1526d): resolves waited up to ' + off.max + ' ms (the 1.2 s wait; ' + off.over1s + ' over 1 s)');
    console.log('PASS test_camp_resolve_wait_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) {} } }
})();
