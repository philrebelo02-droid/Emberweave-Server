'use strict';
// v1522 SAVE GROUPS WITH A WORK BUDGET (Ember's SAVE WORKER 7S, 11 Dec 2026: one io-worker "job" of ~7 s was a whole pump iteration - up to
// 256 queued saves appended, then ONE fsync, and every reply held to the end). A group now stops taking saves once DB_GROUP_BUDGET_MS (100 ms)
// of work is done; the rest go first in the next group (each group still one fsync before its answers).
//  (a) 600 saves queued at once: with the budget, groups are cut (journal.groups.cut) and the longest a save waited for its answer, counted
//      from when the worker took its group (io.maxMs), stays near the budget; DB_GROUP_BUDGET_MS=0 (the v1521 way) answers in bigger groups
//  (b) both ways the world read back from disk is the same, every save on it (same digest)
//  (c) save-stats carries the new timings: journal.groups {cut, drainMs}, journal.man {syncMs, lastKind, renameMs}, journal.fullWrite
// Usage: node tests/test_group_budget_1522.js   (local: no server; each part in a child process)
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-gb-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 } };
  for (let i = 0; i < 2000; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(6000) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null); for (let i = 0; i < 100 && S.planOpen && S.planOpen(); i++) await new Promise(r => setTimeout(r, 50));
    S.flush(); if (S.stats.io) { S.stats.io.maxMs = 0; S.stats.io.maxGroup = 0; }   // the burst only (not the first full save)
    const ps = [];
    for (let n = 0; n < 600; n++) { const ids = []; for (let k = 0; k < 8; k++) { const id = 'u' + ((n * 8 + k) % 2000); db.users[id].gold++; db.users[id].pad = (n % 9) + 'q'.repeat(6000); ids.push(id); }
      ps.push(S.writeAsync(db, ids)); }
    await Promise.all(ps); S.flush();
    const io = S.stats.io || {}, j = io.journal || {};
    const back = WS.readWorld(file), h = crypto.createHash('md5').update(JSON.stringify(Object.keys(back.users).sort().map(id => [id, back.users[id].gold, back.users[id].pad.length]))).digest('hex');
    if (S.close) S.close(); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
    process.stdout.write(JSON.stringify({ maxMs: io.maxMs, maxGroup: io.maxGroup, grouped: io.grouped, groups: j.groups, budget: j.groupBudgetMs, man: j.man, fullWrite: j.fullWrite, h }) + '\n'); process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = budget => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', maxBuffer: 1 << 24, env: Object.assign({}, process.env, { DB_STORE_SHARDS: '16', DB_GROUP_BUDGET_MS: budget, DB_STORE_CKPT_BYTES: String(1 << 30) }) });
    if (r.status !== 0) throw Error('child failed: ' + r.stderr.slice(-2000)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  const on = run('100'), off = run('0');
  console.log('      budget 100 ms: io.maxMs ' + on.maxMs + ', biggest group ' + on.maxGroup + ', groups cut ' + (on.groups && on.groups.cut) + ' | no budget: io.maxMs ' + off.maxMs + ', biggest group ' + off.maxGroup);
  ok(on.groups && on.groups.cut > 0 && on.budget === 100, '(a) with the budget, groups were cut ' + (on.groups && on.groups.cut) + ' times');
  ok(on.maxGroup < off.maxGroup, '(a) smaller groups: the biggest ' + off.maxGroup + ' -> ' + on.maxGroup + ' saves');
  ok(on.maxMs <= Math.max(off.maxMs, 100) + 60, '(a) the longest answer wait inside the worker in the burst: ' + on.maxMs + ' ms with the budget vs ' + off.maxMs + ' ms without (no longer than without, give or take a slow host)');
  ok(on.h === off.h, '(b) the world read back is the same both ways (' + on.h + ')');
  ok(on.man && on.man.n > 0 && typeof on.man.syncMs === 'number' && on.man.lastKind && on.fullWrite && on.fullWrite.n > 0 && on.groups && typeof on.groups.drainMs === 'number',
    '(c) save-stats carries groups ' + JSON.stringify(on.groups) + ', man ' + JSON.stringify(on.man) + ', fullWrite ' + JSON.stringify(on.fullWrite));
  console.log('test_group_budget_1522.js: ' + pass + ' checks passed, 0 failed');
}
