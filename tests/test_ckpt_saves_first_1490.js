'use strict';
// v1490 SAVES FIRST WHILE A CHECKPOINT RUNS (server/store-io.js pump; S1 copy soak 4 Dec 2026, 2,000 players, quiet disk: the io worker
// ran one checkpoint step (one of 512 base shards) after every save, so while a checkpoint ran (~10 s every ~4 min) it saved at about half
// its rate and campaign start/resolve waited 1.5-5 s). Now, while saves keep coming, a step runs at most every DB_CKPT_STEP_GAP_MS
// (100 ms); with no save waiting it steps freely.
//  (a) under a steady stream of saves the checkpoints still finish (several of them), and every save reads back from disk
//  (b) the save waits during checkpoints: the new pacing against the old one (DB_CKPT_STEP_GAP_MS=0 = a step after every save),
//      same world, same stream, run in child processes - the new one is not slower (p99 and max printed)
//  (c) slow checkpoint steps are reported in save-stats (journal.ckptSlow, kind + ms)
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  // one run: 3,000 players of ~6 KB in 16 shards (~1.1 MB a shard: a step costs about what one of the S1 copy's 512 shards does),
  // checkpoints every ~1 MB of journal, 3 saves every ~5 ms for 6 s
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-ck-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 } };
  for (let i = 0; i < 3000; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(6000) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null);
    const waits = [], ps = []; let n = 0; const end = Date.now() + 6000;
    await new Promise(res => { const t = setInterval(() => {
      if (Date.now() > end) { clearInterval(t); return res(); }
      for (let k = 0; k < 3; k++) { const id = 'u' + (n++ % 3000); db.users[id].gold++; db.users[id].pad = (n % 7) + 'q'.repeat(6000);
        const t0 = Date.now(); ps.push(S.writeAsync(db, [id]).then(() => waits.push(Date.now() - t0))); }
    }, 5); });
    await Promise.all(ps);
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }   // a checkpoint may still be removing old files (as server/backup-child.js retries)
    let same = true; for (const id in db.users) if (back.users[id].gold !== db.users[id].gold) same = false;
    const j = S.stats.io.journal || {}; waits.sort((a, b) => a - b); const q = p => waits[Math.floor(p * (waits.length - 1))];
    if (S.close) S.close();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    process.stdout.write(JSON.stringify({ saves: waits.length, same, checkpoints: j.checkpoints, shards: j.ckptShards, slow: Array.isArray(j.ckptSlow), p50: q(.5), p99: q(.99), max: waits[waits.length - 1] }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = gap => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', env: Object.assign({}, process.env, { DB_STORE_CKPT_BYTES: String(1 << 20), DB_STORE_SHARDS: '16', DB_CKPT_STEP_GAP_MS: gap }) });
    if (r.status !== 0) throw Error('child failed: ' + r.stderr); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  const now = run('100'), old = run('0');
  ok(now.checkpoints >= 2 && now.same && now.saves > 1000, '(a) ' + now.saves + ' saves in 6 s: ' + now.checkpoints + ' checkpoints finished (' + now.shards + ' shard steps) and every save read back');
  console.log('      save wait, steps paced (100 ms): p50 ' + now.p50 + ' / p99 ' + now.p99 + ' / max ' + now.max + ' ms; a step after every save (old): p50 ' + old.p50 + ' / p99 ' + old.p99 + ' / max ' + old.max + ' ms (' + old.checkpoints + ' checkpoints)');
  ok(now.p99 <= old.p99 * 1.25 + 25, '(b) saves are not slower while checkpoints run: p99 ' + now.p99 + ' ms vs ' + old.p99 + ' ms with a step after every save');
  ok(now.slow, '(c) save-stats carries the slow checkpoint steps (journal.ckptSlow)');
  console.log('test_ckpt_saves_first_1490.js: ' + pass + ' checks passed, 0 failed');
}
