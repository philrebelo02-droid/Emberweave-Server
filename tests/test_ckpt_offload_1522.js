'use strict';
// v1522 CHECKPOINT OFF THE SAVE THREAD (test 1e, 11 Dec 07:08: every saving route waited 15-19 s - the io worker ran journal checkpoint steps
// between saves, worst step 6.8 s, and each save queued behind the step in hand). The checkpoint's shard / shared-piece work now runs on its
// own thread (server/store-ckpt.js); the io worker keeps appending and answering saves and only commits the manifest.
// The store in worker mode (no server), 3,000 players in 16 shards, checkpoints every ~1 MB of journal, every checkpoint job held
// DB_CKPT_TEST_MS = 400 ms (a slow, shared disk), the same 2,400 changes (3 saves every 5 ms) - run in child processes:
//  (a) offload on: checkpoints finish under the stream, and no save waits a held job out: max wait well under 400 ms
//  (b) control DB_CKPT_OFFLOAD=0 (v1521: every step on the io worker): saves wait the held steps out (max >= 400 ms)
//  (c) the same world either way: both runs read back from disk equal the world in memory (same seeded stream), and equal each other
//  (e) save-stats journal.jobMax / jobSlow: per group of io jobs - ops by kind, line build / append / fsync, diff, gc, queue wait
//  (d) a shard and a piece built by the checkpoint thread's code = the bytes the io worker's own step writes (applyUnits / applyPiece)
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-cko-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 }, feedback: [] };
  for (let i = 0; i < 3000; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(6000) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null);
    const waits = [], ps = []; let n = 0; const N = 2400;   // the same 2,400 changes in both runs (~4 s at full pace)
    await new Promise(res => { const t = setInterval(() => {
      if (n >= N) { clearInterval(t); return res(); }
      for (let k = 0; k < 3; k++) { const id = 'u' + (n++ % 3000); db.users[id].gold++; db.users[id].pad = (n % 7) + 'q'.repeat(6000);
        if (n % 50 === 0) db.feedback.push({ n, t: 'piece change ' + n });
        const t0 = Date.now(); ps.push(S.writeAsync(db, [id], n % 50 === 0 ? new Set(['feedback']) : new Set()).then(() => waits.push(Date.now() - t0))); }
    }, 5); });
    await Promise.all(ps);
    let j = S.stats.io.journal || {};
    for (let i = 0; i < 100 && (j.ckptActive || !j.checkpoints); i++) { await new Promise(r => setTimeout(r, 200)); await S.writeAsync(db, ['u0']); j = S.stats.io.journal || {}; }   // let a checkpoint in hand finish
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }
    const ids = Object.keys(db.users).sort(), sameU = Object.keys(back.users).length === ids.length && ids.every(id => JSON.stringify(back.users[id]) === JSON.stringify(db.users[id]));   // shards hold players in their own order
    const sameF = JSON.stringify(back.feedback) === JSON.stringify(db.feedback), same = sameU && sameF;
    const h = crypto.createHash('md5').update(JSON.stringify([ids.map(id => back.users[id]), back.feedback])).digest('hex');
    waits.sort((a, b) => a - b); const q = p => waits[Math.floor(p * (waits.length - 1))];
    if (S.close) S.close();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    process.stdout.write(JSON.stringify({ saves: waits.length, n, same, h, checkpoints: j.checkpoints, shards: j.ckptShards, aborted: j.ckptAborted, jobMax: j.jobMax, jobWaitMax: j.jobWaitMax, jobSlow: (j.jobSlow || []).length, p50: q(.5), p99: q(.99), max: waits[waits.length - 1] }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = off => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 300000,
    env: Object.assign({}, process.env, { DB_STORE_CKPT_BYTES: String(1 << 20), DB_STORE_SHARDS: '16', DB_CKPT_TEST_MS: '400', DB_CKPT_OFFLOAD: off ? '0' : '1' }) });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const on = run(false), off = run(true);
    console.log('  on : ' + JSON.stringify(on)); console.log('  off: ' + JSON.stringify(off));
    ok(on.checkpoints >= 2 && on.shards > 0 && on.max < 400, '(a) offload: ' + on.checkpoints + ' checkpoints (' + on.shards + ' shards, each held 400 ms) under ' + on.saves + ' saves; save wait p50 ' + on.p50 + ' / p99 ' + on.p99 + ' / max ' + on.max + ' ms (< 400)');
    ok(off.max >= 400, '(b) control DB_CKPT_OFFLOAD=0: saves wait the held steps out - p50 ' + off.p50 + ' / p99 ' + off.p99 + ' / max ' + off.max + ' ms');
    ok(on.jobMax && typeof on.jobMax.ms === 'number' && on.jobMax.ops && off.jobWaitMax && off.jobWaitMax.wait >= 300, '(e) job timing in save-stats (journal.jobMax / jobSlow): slowest group on ' + JSON.stringify(on.jobMax) + '; off: a save queued ' + off.jobWaitMax.wait + ' ms behind the held steps');
    ok(on.same && off.same && on.n === off.n && on.h === off.h, '(c) both worlds on disk = the world in memory (' + on.n + ' changes incl. feedback piece patches), and equal each other (md5 ' + on.h.slice(0, 8) + ')');
    // (d) the checkpoint thread's code against the inline step's code, on the same inputs
    const J = require('../server/store-journal.js'), CK = require('../server/store-ckpt.js'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-ckd-'));
    const base = { users: { a: { id: 'a', x: 1, l: [1, 2] }, b: { id: 'b', y: 'z' } }, idem: { 'a:r1': { t: 1 } } }, bf = path.join(tmp, 'b.json'); fs.writeFileSync(bf, JSON.stringify(base));
    const users = [['a', [JSON.stringify({ w: { id: 'a', x: 2, l: [1, 2, 3] } })]], ['c', [JSON.stringify({ w: { id: 'c' } })]], ['b', [null]]], receipts = [['a:r1', null], ['c:r2', JSON.stringify({ t: 2 })]];
    CK.run({ k: 'shard', base: bf, out: path.join(tmp, 'o.json'), users, receipts, fsync: false });
    const inline = JSON.stringify(J.applyUnits(JSON.parse(fs.readFileSync(bf, 'utf8')), new Map(users.map(([id, l]) => [id, l.map(x => x === null ? null : JSON.parse(x))])), new Map(receipts.map(([k, x]) => [k, x === null ? null : JSON.parse(x)]))));
    const pf = path.join(tmp, 'p.json'); fs.writeFileSync(pf, JSON.stringify([1, 2])); const list = [JSON.stringify({ w: { v: [1, 2, 3] } })];
    const pr = CK.run({ k: 'piece', base: pf, out: path.join(tmp, 'po.json'), list, fsync: false }), pin = JSON.stringify(J.applyPiece(JSON.parse(fs.readFileSync(pf, 'utf8')), list.map(x => JSON.parse(x))));
    const gone = CK.run({ k: 'piece', base: pf, out: path.join(tmp, 'pg.json'), list: [null], fsync: false });
    ok(fs.readFileSync(path.join(tmp, 'o.json'), 'utf8') === inline && !pr.gone && fs.readFileSync(path.join(tmp, 'po.json'), 'utf8') === pin && gone.gone === (J.applyPiece([1, 2], [null]) === undefined),
      '(d) the checkpoint thread writes the same shard and piece bytes as the io worker step (' + inline.length + ' + ' + pin.length + ' B; a removed piece is removed)');
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  } catch (e) { console.error('FAIL ' + (e && e.stack || e)); console.log('test_ckpt_offload_1522.js: ' + pass + ' checks passed, 1 failed'); process.exit(1); }
  console.log('test_ckpt_offload_1522.js: ' + pass + ' checks passed, 0 failed');
}
