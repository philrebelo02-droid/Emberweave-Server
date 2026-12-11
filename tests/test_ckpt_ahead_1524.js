'use strict';
// v1524 CHECKPOINT WORK HANDED OVER AHEAD (test3h-v1522, 11 Dec: the save log grew to ~527 MB and the io worker's memory with it). A
// checkpoint handed its shards to the checkpoint thread one at a time, the next only when the io worker next stepped - after its save group
// and that group's fsync - so the thread sat idle between shards and a checkpoint took far longer than its work while the journal grew.
// Now up to DB_CKPT_AHEAD (4) wait at the thread. The store in worker mode (no server), 4,000 players in 512 shards, checkpoints every
// ~2 MB of journal, each checkpoint job held DB_CKPT_TEST_MS = 5 ms, the same steady stream of saves (with fsync) - child processes:
//  (a) ahead 4: a checkpoint's wall time stays near its work (save-stats journal.ckptWall), more checkpoints finish under the same stream,
//      and the journal's peak stays lower than with ahead 1 (v1522)
//  (b) saves still never wait for a checkpoint job: max save wait well under the whole checkpoint
//  (c) the same world either way: both runs read back from disk equal the world in memory, and equal each other
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-cka-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 }, feedback: [] }, P = 4000;
  for (let i = 0; i < P; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(3000) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null);
    const waits = [], ps = []; let n = 0; const N = +process.env.CKA_N || 20000, walls = [];
    let lastN = 0;
    await new Promise(res => { const t = setInterval(() => {
      if (n >= N) { clearInterval(t); return res(); }
      for (let k = 0; k < 4; k++) { const id = 'u' + ((n++ * 7919) % P); db.users[id].gold++; db.users[id].pad = (n % 7) + 'q'.repeat(3000);
        if (n % 100 === 0) db.feedback.push({ n, t: 'piece change ' + n });
        const t0 = Date.now(); ps.push(S.writeAsync(db, [id], n % 100 === 0 ? new Set(['feedback']) : new Set()).then(() => waits.push(Date.now() - t0))); }
      const j = S.stats.io.journal; if (j && j.ckptWall && j.ckptWall.n > lastN) { lastN = j.ckptWall.n; walls.push({ wall: j.ckptWall.lastMs, work: j.ckptWall.lastWorkMs, jobs: j.ckptWall.lastJobs }); }
    }, 4); });
    await Promise.all(ps);
    const j = S.stats.io.journal || {}, during = { checkpoints: j.checkpoints, peakMB: Math.round((j.journalPeakBytes || 0) / 104857.6) / 10, wall: j.ckptWall };
    let jj = j; for (let i = 0; i < 300 && jj.ckptActive; i++) { await new Promise(r => setTimeout(r, 100)); await S.writeAsync(db, ['u0']); jj = S.stats.io.journal || {}; }
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }
    const ids = Object.keys(db.users).sort(), same = Object.keys(back.users).length === ids.length && ids.every(id => JSON.stringify(back.users[id]) === JSON.stringify(db.users[id])) && JSON.stringify(back.feedback) === JSON.stringify(db.feedback);
    const h = crypto.createHash('md5').update(JSON.stringify([ids.map(id => back.users[id]), back.feedback])).digest('hex');
    waits.sort((a, b) => a - b); const q = p => waits[Math.floor(p * (waits.length - 1))];
    if (S.close) S.close();
    try { fs.renameSync(tmp, tmp + '-done'); } catch (e) {}
    process.stdout.write(JSON.stringify({ n, same, h, during, walls, p50: q(.5), p99: q(.99), max: waits[waits.length - 1] }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = ahead => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 400000,
    env: Object.assign({}, process.env, { DB_STORE_CKPT_BYTES: String(2 << 20), DB_STORE_SHARDS: '512', DB_CKPT_TEST_MS: '5', DB_CKPT_AHEAD: String(ahead) }) });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const on = run(4), off = run(1);
    const ratio = x => { const w = x.walls.filter(v => v.jobs > 50); return w.length ? Math.round(w.reduce((s, v) => s + v.wall / Math.max(1, v.work), 0) / w.length * 100) / 100 : null; };
    console.log('  ahead 4: ' + JSON.stringify({ during: on.during, ratio: ratio(on), p50: on.p50, p99: on.p99, max: on.max }));
    console.log('  ahead 1: ' + JSON.stringify({ during: off.during, ratio: ratio(off), p50: off.p50, p99: off.p99, max: off.max }));
    ok(on.during.checkpoints >= 2 && on.during.wall && on.during.wall.n >= 2, '(a) ahead 4: ' + on.during.checkpoints + ' checkpoints finished under the stream (ahead 1: ' + off.during.checkpoints + ')');
    ok(ratio(on) !== null && ratio(off) !== null && ratio(on) < ratio(off), '(a) a checkpoint\'s wall time / its work: ahead 4 ' + ratio(on) + 'x, ahead 1 ' + ratio(off) + 'x');
    ok(on.during.checkpoints >= off.during.checkpoints && on.during.peakMB <= off.during.peakMB, '(a) journal peak ' + on.during.peakMB + ' MB (ahead 1: ' + off.during.peakMB + ' MB)');
    ok(on.max < 1500, '(b) saves never wait out the checkpoint: p50 ' + on.p50 + ' / p99 ' + on.p99 + ' / max ' + on.max + ' ms (ahead 1: max ' + off.max + ')');
    ok(on.same && off.same && on.n === off.n && on.h === off.h, '(c) both worlds on disk = the world in memory (' + on.n + ' changes), and equal each other (md5 ' + on.h.slice(0, 8) + ')');
    console.log('test_ckpt_ahead_1524.js: ' + pass + ' checks passed');
  } catch (e) { console.error('FAIL ' + (e && e.message)); process.exit(1); }
}
