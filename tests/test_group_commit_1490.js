'use strict';
// v1490 GROUP COMMIT (server/store-io.js pump + server/store-journal.js deferSync/syncNow; S1 copy soak 4 Dec 2026: with a busy
// neighbour on the SSD one fsync took 100-500 ms and every queued save paid its own - 2-2.5 s waits).
//  (a) engine: lines appended while deferred are made durable by ONE fsync of the journal (syncNow), not one each
//  (b) engine: a failed group fsync throws and marks the store broken (the next save is a full one) - nothing is answered as saved
//  (c) worker: 60 saves submitted at once are answered after shared fsyncs (save-stats io.grouped > 0) and the world reads back equal
//  (d) worker, sync saves in between (submitSync / flush) still wait for every earlier save
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const SAFE = require('../server/world-safety.js'), J = require('../server/store-journal.js'), WS = require('../server/world-store.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-gc-'));
// (a) + (b): the engine on this thread, fsyncs counted
{ const file = path.join(tmp, 'e.json'), dir = file + '.d'; fs.mkdirSync(dir, { recursive: true });
  const E = J.createEngine({ file, dir, mdir: file + '.m', sync: true, shards: 4, shardOf: id => J.shardOfN(id, 4) });
  E.full(['{"users":{},"idem":{}}', '{"users":{},"idem":{}}', '{"users":{},"idem":{}}', '{"users":{},"idem":{}}'], [], '{}');
  const real = SAFE.fsyncFile; let n = 0, fail = false; SAFE.fsyncFile = p => { if (/j-\d+\.log$/.test(p)) { n++; if (fail) { const e = Error('EIO test'); e.code = 'EIO'; throw e; } } return real(p); };
  try {
    E.record([['u1', '{"w":{"id":"u1"}}', true]], [], [], null); E.record([['u1', '{"f":{"a":1}}', false]], [], [], null);
    ok(n >= 2, '(a) without a group every line is fsynced on its own (' + n + ' fsyncs for 2 lines)');
    n = 0; E.deferSync(true); for (let i = 0; i < 10; i++) E.record([['u' + i, '{"w":{"id":"u' + i + '","g":' + i + '}}', true]], [], [], null); E.deferSync(false);
    const before = n; E.syncNow();
    ok(before === 0 && n === 1, '(a) 10 lines of a group: no fsync while appending, ONE fsync at syncNow (' + before + ' then ' + n + ')');
    E.syncNow(); ok(n === 1, '(a) syncNow with nothing new does not fsync again');
    fail = true; E.deferSync(true); E.record([['u1', '{"f":{"b":2}}', false]], [], [], null); E.deferSync(false); let threw = null;
    try { E.syncNow(); } catch (e) { threw = e.code; }
    let after = null; try { E.record([['u1', '{"f":{"c":3}}', false]], [], [], null); } catch (e) { after = e.code; }
    ok(threw === 'EIO' && after === 'EJOURNAL', '(b) a failed group fsync throws (' + threw + ') and the journal takes no more lines until a full save (' + after + ')');
  } finally { SAFE.fsyncFile = real; }
}
// (c) + (d): the real io worker
(async () => {
  const file = path.join(tmp, 'w.json'), db = { users: {}, idem: {}, meta: { v: 1 } };
  for (let i = 0; i < 300; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(500) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'worker' });
  await S.writeAsync(db, null);
  const ps = []; for (let i = 0; i < 60; i++) { db.users['u' + i].gold = i + 1; ps.push(S.writeAsync(db, ['u' + i])); }
  db.users.u299.gold = 299; S.write(db, ['u299']);   // a synchronous save behind them: waits for all of them
  await Promise.all(ps);
  const io = S.stats.io;
  ok((io.grouped || 0) > 0 && io.maxGroup > 1, '(c) 60 saves at once: ' + io.grouped + ' answered from shared fsyncs (largest group ' + io.maxGroup + ')');
  const back = WS.readWorld(file); let same = true; for (let i = 0; i < 60; i++) if (back.users['u' + i].gold !== i + 1) same = false;
  ok(same && back.users.u299.gold === 299, '(c)(d) every grouped save and the synchronous save after them read back from disk');
  S.flush && S.flush(); if (S.close) S.close();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
  console.log('test_group_commit_1490.js: ' + pass + ' checks passed, 0 failed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
