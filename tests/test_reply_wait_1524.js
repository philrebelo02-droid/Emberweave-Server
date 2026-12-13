'use strict';
// v1524 REPLY-WAIT PROFILE + CHECKPOINT AT A GLANCE (test3h-v1522 hour 11: campaign start / result waited up to 9.2 / 9.4 s; the save log
// grew to ~527 MB). save-stats speed.replyWait splits every reply that waited for its save (over REPLY_WAIT_MIN_MS - 1 s; 0 here) into the
// route's own work, the wait for its batch to be cut and the batch's trip to disk, and names the largest part; speed.ckpt shows the last
// checkpoint's wall time against its work and the save log's size / peak; store.plans / planWaits time the scans that hold saves.
// A real server (split store, journal, checkpoints every ~256 KB so they run here), 4 players doing campaign start + resolve.
// Starts a server: run on the cluster (cluster_suite --only reply_wait_1524).
const R = require('./helpers/split-rig.cjs'), fs = require('fs'), path = require('path');
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'emberweave-heroes.html'), 'utf8')) || [])[1];
(async () => {
  const S = await R.server({ env: { REPLY_WAIT_MIN_MS: '0', DB_STORE_CKPT_BYTES: String(256 << 10), CAMP_START_EARLY: '0' } });   // v1526g: a start no longer waits for its save (CAMP_START_EARLY) - this test profiles the waits, so starts wait here as before
  try {
    const B = await R.boot(S, 'rw' + Date.now().toString(36).slice(-4), 4);
    const squad = ['vael', 'sylthaine', 'vireo'];
    let starts = 0, resolves = 0;
    for (let round = 0; round < 6; round++) await Promise.all(B.players.map(async (p, i) => {
      const st = await S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1 + round, heroIds: squad, requestId: 'rw-s-' + round + '-' + i }, p.token, p.ip);
      if (st.status !== 200) return; starts++;
      const digest = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: squad.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
      const r = await S.req('POST', '/api/campaign/resolve', { attemptId: st.body.attemptId, requestId: 'rw-r-' + round + '-' + i, inputLog: [[1, 'auto', -1, 1]], digest, won: true, stars: 3, build: BUILD }, p.token, p.ip);
      if (r.status === 200) resolves++; }));
    R.ok(starts >= 20 && resolves >= 20, 'campaign start / resolve answered: ' + starts + ' / ' + resolves);
    await R.sleep(1500);
    const st = await B.stat(), rw = st.speed && st.speed.replyWait, ck = st.speed && st.speed.ckpt;
    R.ok(rw && rw.over1s > 0 && rw.byRoute['/api/campaign/start'] > 0 && rw.byRoute['/api/campaign/resolve'] > 0, '(a) speed.replyWait counts the routes that waited for a save: ' + JSON.stringify(rw && rw.byRoute) + ', by cause ' + JSON.stringify(rw && rw.byCause));
    const e = rw.slow[rw.slow.length - 1];
    R.ok(e && e.batch && typeof e.handler === 'number' && typeof e.queued === 'number' && typeof e.trip === 'number' && e.handler + e.queued + e.trip <= e.total + 5 && /^(handler|queued|trip:)/.test(e.cause),
      '(a) a slow entry splits the wait (handler + queued + trip <= total): ' + JSON.stringify(e));
    R.ok(ck && ck.wall && ck.wall.n >= 1 && ck.wall.lastMs >= 0 && ck.wall.lastJobs >= 1 && typeof ck.peakMB === 'number' && ck.wall.ahead === 4,
      '(b) speed.ckpt: ' + JSON.stringify(ck));
    R.ok(st.store && st.store.io && st.store.io.journal && st.store.io.journal.ckptWall && typeof st.store.io.journal.journalPeakBytes === 'number', '(b) store.io.journal.ckptWall + journalPeakBytes present');
    console.log('test_reply_wait_1524.js: ' + R.passed() + ' checks passed');
  } catch (e) { console.error('FAIL ' + (e && e.stack || e) + '\n' + S.log().slice(-1500)); process.exitCode = 1; }
  finally { await S.kill(); }
})();
