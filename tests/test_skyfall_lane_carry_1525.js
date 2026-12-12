'use strict';
/* v1525 A TOWER PICKED BETWEEN TOURNAMENTS (load test 11 Dec 21:26: members "placed" before sign-up opened and no line stood at the lock).
   The pick is held on the member (u.skyLane, /api/guild-war/place) and the 18:00 lock seats every unplaced line of a member who has one
   (warLockMatch STANDING_LANE). This test, on the journal store, ON (v1525 defaults) and OFF (SKY_LOCK_SLICE=0 SKY_DEEP_SAVE=0
   SKY_VIEW_CACHE=0 SAVE_NAMED=0):
     1. a place call BEFORE sign-up opens is refused (400) - the window opens at sign-up - and leaves no pick;
     2. a pick already on the member from an earlier tournament (written to the world while the server is down) survives a restart,
        sign-up, the Monday lock, the 18:00 lock and another restart: the line stands in that tower and a march from it lands;
     3. a pick made in the sign-up window does the same.
   Both modes must give the same boards. */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok   ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const kids = new Set();
function fixture(dir, env) {
  const f = { db: path.join(dir, 'db.json'), child: null, base: null, log: '' };
  f.req = async (method, route, data, token) => { for (let i = 0; ; i++) {
    const r = await fetch(f.base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({ error: 'no JSON (' + r.status + ')' })); j._status = r.status; if (r.status !== 503 || i > 100) return j; await sleep(500); } };
  f.start = async adminId => { const n = await freePort(); f.base = 'http://127.0.0.1:' + n;
    f.child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(n), DB_FILE: f.db, ADMIN_IDS: adminId || '', NODE_ENV: 'test', REG_PER_MIN: '200', REG_ACCOUNTS_PER_IP: '200', DATABASE_URL: '', DB_STORE: f.split ? 'split' : '', ...env } });   // one-file world until the picks are written into it, then the journal store
    kids.add(f); f.child.stderr.on('data', d => { f.log = (f.log + d).slice(-3000); });
    for (const t0 = Date.now(); Date.now() - t0 < 90000;) { if (f.child.exitCode !== null) throw Error('server exited: ' + f.log); try { if ((await fetch(f.base + '/health')).ok) return; } catch (_) {} await sleep(150); }
    throw Error('server not ready: ' + f.log); };
  f.stop = async () => { if (!f.child) return; const c = f.child; f.child = null; kids.delete(f); const gone = () => c.exitCode !== null || c.signalCode !== null;
    const ex = new Promise(r => { if (gone()) r(); else c.once('exit', r); }); c.kill(); await Promise.race([ex, sleep(20000)]); if (!gone()) { try { c.kill('SIGKILL'); } catch (_) {} await ex; } };
  return f;
}
async function run(mode, env) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lane1525-')), F = fixture(tmp, env), out = {};
  try {
    await F.start('');
    const dev = await F.req('POST', '/api/register', { name: 'lnDev' + mode, pass: 'password1' }); assert.ok(dev.profile, 'dev account: ' + JSON.stringify(dev));   // names: 10 letters at most (v1510)
    await F.stop(); await F.start(dev.profile.id);
    const keys = ['vael', 'sylthaine', 'vireo', 'vex', 'gruel'], P = [];
    for (let i = 0; i < 4; i++) { const u = await F.req('POST', '/api/register', { name: 'ln' + mode + i, pass: 'password1' }); assert.ok(u.profile, 'player: ' + JSON.stringify(u));
      assert.equal((await F.req('POST', '/api/admin/led-grant', { userId: u.profile.id, unlock: keys, heroKeys: keys, heroXp: 200000, px: 900000 }, dev.token)).ok, true);
      P.push({ id: u.profile.id, token: u.token }); }
    // two guilds of two: P0 + P1, P2 + P3
    const gA = (await F.req('POST', '/api/guild/create', { name: 'Lane A ' + mode }, P[0].token)).guild, gB = (await F.req('POST', '/api/guild/create', { name: 'Lane B ' + mode }, P[2].token)).guild;
    assert.ok(gA && gB, 'guilds made');
    const warp = at => F.req('POST', '/api/guild-war/debug-warp', { offsetMs: at - Date.now() }, dev.token);
    const st = (await F.req('GET', '/api/guild-war/status', null, P[0].token)).tournament, now = Date.now();
    let opening = st.registrationOpensAt; if (now >= st.registrationLocksAt) opening = st.nextRegistrationOpensAt || opening + 14 * 86400000;
    // 1. before sign-up opens: refused
    await warp(opening - 3600000);
    const early = await F.req('POST', '/api/guild-war/place', { lane: 1 }, P[1].token);
    out.early = [early._status, early.error];
    await sleep(400); await F.stop();
    // 2. picks carried from an earlier tournament: on the member in the world file; P1 has none (its early place was refused)
    { const db = JSON.parse(fs.readFileSync(F.db, 'utf8'));
      out.earlyLeftPick = db.users[P[1].id].skyLane;
      db.guilds[gA.id].members.push(P[1].id); db.users[P[1].id].guildId = gA.id;
      db.guilds[gB.id].members.push(P[3].id); db.users[P[3].id].guildId = gB.id;
      db.users[P[0].id].skyLane = 2; db.users[P[2].id].skyLane = 4;
      fs.writeFileSync(F.db, JSON.stringify(db)); }
    F.split = true;
    await F.start(dev.profile.id);
    assert.equal((await warp(opening + 60000)).state, 'registration');
    for (const p of [P[0], P[2]]) assert.equal((await F.req('POST', '/api/guild-war/register', {}, p.token)).ok, true, 'registered');
    // 3. a pick made in the sign-up window (P3); P1 never picks
    out.windowPick = (await F.req('POST', '/api/guild-war/place', { lane: 3 }, P[3].token)).ok;
    const act = (await F.req('GET', '/api/guild-war/status', null, P[0].token)).tournament;
    assert.equal((await warp(act.registrationLocksAt + 60000)).state, 'bracket');
    await sleep(400); await F.stop(); await F.start(dev.profile.id);   // a restart between the Monday lock and 18:00
    const first = (await F.req('GET', '/api/guild-war/status', null, P[0].token)).tournament.bracket[0];
    await warp(first.schedule.lockAt + 60000);
    let m = null; for (let i = 0; i < 60 && !(m && m.state === 'live'); i++) { m = (await F.req('GET', '/api/guild-war/match', null, P[0].token)).match; if (!(m && m.state === 'live')) await sleep(250); }
    await sleep(400); await F.stop(); await F.start(dev.profile.id);   // and one after the 18:00 lock
    m = (await F.req('GET', '/api/guild-war/match', null, P[0].token)).match;
    const towersOf = s => s.citadels.map(c => c.defenders.map(d => d.name).sort().join('+'));
    out.state = m && m.state; out.you = towersOf(m.you); out.foe = towersOf(m.foe); out.missed = [m.you.missedMembers, m.foe.missedMembers];
    out.mineLane = m.you.citadels.findIndex(c => c.defenders.some(d => d.you));
    const a = await F.req('POST', '/api/guild-war/assault', { fromLane: 2, requestId: 'lane-' + mode }, P[0].token);
    out.march = [a._status, a.ok === true, a.error || null];
    const mB = (await F.req('GET', '/api/guild-war/match', null, P[3].token)).match;
    out.p3Lane = mB.you.citadels.findIndex(c => c.defenders.some(d => d.you));
    console.log('  .. ' + mode + ': ' + JSON.stringify(out));
    return out;
  } finally { await F.stop(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
}
(async () => {
  const ON = await run('ON', {}), OFF = await run('OFF', { SKY_LOCK_SLICE: '0', SKY_DEEP_SAVE: '0', SKY_VIEW_CACHE: '0', SAVE_NAMED: '0' });
  for (const [mode, R] of [['ON', ON], ['OFF', OFF]]) {
    ok(R.early[0] === 400 && R.earlyLeftPick == null, mode + ': a place call before sign-up opens is refused (' + R.early[0] + ' "' + R.early[1] + '") and leaves no pick');
    ok(R.state === 'live', mode + ': the war is live after the 18:00 lock and two restarts');
    ok(R.mineLane === 2, mode + ': a pick carried from an earlier tournament stands in its tower at the lock (lane ' + R.mineLane + ')');
    ok(R.p3Lane === 3 && R.windowPick === true, mode + ': a pick made in the sign-up window stands in its tower (lane ' + R.p3Lane + ')');
    ok(R.march[1] === true, mode + ': a march from that tower lands (' + JSON.stringify(R.march) + ')');
    ok(R.missed[0] === 1, mode + ': only the member who never picked (P1) is a no-show (' + R.missed[0] + ')');
  }
  ok(JSON.stringify([ON.you, ON.foe, ON.missed]) === JSON.stringify([OFF.you.map((x, i) => x.replace(/OFF/g, 'ON')), OFF.foe.map(x => x.replace(/OFF/g, 'ON')), OFF.missed]), 'the boards are the same ON and OFF');
  console.log('PASS test_skyfall_lane_carry_1525 (' + pass + ' checks)');
})().catch(async e => { console.error('FAIL', e && e.stack || e); for (const f of kids) { try { await f.stop(); } catch (_) {} } process.exitCode = 1; });
