'use strict';
// v1521 TIMERS SAVE LIKE REQUESTS (test 1d, 11 Dec 2026 03:05 ET: the City Wall grace timer called durableCommit outside a request and
// each call saved the WHOLE world synchronously - 10.7 s of every 60 s on the game thread, plus 5.7 s waiting on the io worker).
// A real server (journal store + io worker) with players whose City Wall grace has run out (planted, as after an offline attack):
//  (a) the grace timer settles every one of them (castle moved, wall rebuilt, the war-mail line) through the group save - save-stats
//      outsideSaves.wallgrace counts batched saves and NO whole-world save; fewer whole-world scans than the control
//  (b) the result is on disk after a hard kill (SIGKILL) - a batched timer save is as durable as a request's
//  (c) control DB_TIMER_BATCH=0: the same settlement, each by a whole-world save (outsideSaves.wallgrace counts whole saves)
// Starts servers: run on the cluster (cluster_suite --only). Asserts, exits non-zero.
const assert = require('node:assert/strict');
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const ok = R.ok;
const N = 6;

async function run(tag, env) {
  env = Object.assign({ DB_STORE_SWEEP_MS: '600000' }, env);
  const S = await R.server({ env });
  try {
    const B = await R.boot(S, tag, N);
    await S.kill();
    const w = WS.readWorld(S.db), now = Date.now(), before = {};
    for (const p of B.players) { const u = w.users[p.id]; before[p.id] = JSON.stringify(u.worldLocation);
      u.wallGraceUntil = now - 1000; u.wallGraceAttacker = 'Raider ' + tag; u.wallDur = { pct: 0, t: now - 3600000 }; u.lastSeen = now - 7200000; }
    WS.writeWorld(S.db, w);
    await S.start(B.adminId, env);
    const st0 = (await B.stat());
    let st = st0, done = false;
    for (let i = 0; i < 40 && !done; i++) { await R.sleep(500); st = await B.stat(); const ws = (st.outsideSaves || {}).wallgrace; done = !!ws && ws[0] + ws[1] >= N; }
    await R.sleep(800);   // the group save after the last settle
    st = await B.stat();
    await S.kill('SIGKILL');
    const back = WS.readWorld(S.db), settled = B.players.filter(p => { const u = back.users[p.id];
      return u && !u.wallGraceUntil && u.wallDur && u.wallDur.pct === 100 && JSON.stringify(u.worldLocation) !== before[p.id] && (u.pvpMail || []).some(m => m.kind === 'wall-grace-relocated' && m.from === 'Raider ' + tag); }).length;
    return { st, settled, ws: (st.outsideSaves || {}).wallgrace || [0, 0], scans: st.store && st0.store ? (st.store.scans | 0) - (st0.store.scans | 0) : null };
  } finally { await S.kill(); }
}

(async () => {
  let failed = false;
  try {
    console.log('== v1521 (timer saves join the group save)');
    const on = await run('tb', {});
    ok(on.ws[0] >= N && on.ws[1] === 0, '(a) the City Wall grace timer settled ' + N + ' castles through the group save: outsideSaves.wallgrace = [batched ' + on.ws[0] + ', whole ' + on.ws[1] + ']');
    ok(on.settled === N, '(b) after a hard kill all ' + N + ' are on disk: castle moved, wall rebuilt, the war-mail line (' + on.settled + ')');
    console.log('== DB_TIMER_BATCH=0 (control: the v1520 whole-world save)');
    const off = await run('tw', { DB_TIMER_BATCH: '0' });
    ok(on.st.timerBatch === true && off.st.timerBatch === false && on.scans < off.scans, '(a) whole-world scans while they settled: ' + on.scans + ' (batched) vs ' + off.scans + ' (control)');
    ok(off.ws[1] >= N && off.ws[0] === 0 && off.settled === N, '(c) control: the same ' + N + ' settled, each by a whole-world save: outsideSaves.wallgrace = [batched ' + off.ws[0] + ', whole ' + off.ws[1] + ']; ' + off.scans + ' scans');
  } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  console.log('test_timer_saves_1521.js: ' + R.passed() + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
