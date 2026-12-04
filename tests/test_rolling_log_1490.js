'use strict';
// v1490 ROLLING LOGS IN THE SAVE JOURNAL (server/store-diff.js shiftOf; S1 copy soak 4 Dec 2026: led.txs + led.battleReceipts were
// 87% of every journal line - 62 KB a line, the 128 MB journal full every 60 s, a checkpoint of ~500 shards + a 6 s flush each time).
//  (a) a capped log (push + slice(-300), concat + slice(-40)) is written as a drop-front + append patch ("q"), a few hundred bytes,
//      and 3,000 random edits of the ledger - logs pushed / trimmed / edited in the middle / replaced / emptied, duplicate entries,
//      commas, quotes, brackets and escapes inside entries - applied in order give back the player exactly (JSON-equal)
//  (b) an edit in the middle of a log, or anything that is not a proven drop-front + append, is written whole (never a wrong shift)
//  (c) the journal layout: a v1 world loads; the first line written after a boot is preceded by a journal-v2 manifest; v1490 reads
//      both; f0fb8b6fb (v1489) refuses a v2 world (writes nothing) instead of skipping the shift
//  (d) a real split-store world: 200 players x 30 actions each, reloaded from base + journal - equal; journal bytes per action small
//  CONTROL: an apply that ignores "q" (what v1489 would do) is caught by (a).
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
process.env.DB_FSYNC = '0'; process.env.DB_STORE_CKPT_BYTES = '300000';   // content, not disk timing; small checkpoints so the shift is folded into base shards too
const D = require('../server/store-diff.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
let seed = 4122026; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length)];
const weird = ['a,b', '"q"', '],[', '{"x":1}', '\\', '\\"', 'é', ',', ']', '[', 'null'];
const tx = i => ({ id: 'tx' + i, t: 1796400000000 + i, src: pick(['campaign:resolve', 'arena', 'shop', weird[i % weird.length]]), d: { gold: i % 97, note: rnd() < 0.2 ? pick(weird) : undefined, xp: { a: i % 5 } } });

// (a) + CONTROL
function run(apply, steps) {
  const u = { id: 'p1', name: 'P', led: { rev: 1, hero: { a: 'x'.repeat(1500) }, txs: [], battleReceipts: [], gold: 0 }, list: [] };
  let sig = null, disk = null, n = 0, qBytes = 0, qCount = 0, wholeTx = 0;
  for (let i = 0; i < steps; i++) {
    const L = u.led, r = rnd();
    if (r < 0.45) { L.txs.push(tx(n++)); if (L.txs.length > 300) L.txs = L.txs.slice(-300); }
    else if (r < 0.55) { const k = 1 + Math.floor(rnd() * 5); for (let j = 0; j < k; j++) L.txs.push(tx(n++)); if (L.txs.length > 300) L.txs = L.txs.slice(-300); }
    else if (r < 0.68) { L.battleReceipts = L.battleReceipts.concat([{ t: i, seed: Math.floor(rnd() * 1e9), verify: pick(['pending', 'ok']), stage: pick(weird) + i }]).slice(-40); }
    else if (r < 0.72 && L.txs.length) { L.txs[Math.floor(rnd() * L.txs.length)].d.gold = -1 - i; }                  // an edit in the middle
    else if (r < 0.74 && L.txs.length) { const e = L.txs[L.txs.length - 1]; L.txs.push(JSON.parse(JSON.stringify(e))); } // a duplicate of the last entry
    else if (r < 0.76) { L.txs.splice(0, Math.floor(rnd() * 10)); }                                                    // dropped only
    else if (r < 0.77) { L.txs = []; }
    else if (r < 0.78 && L.battleReceipts.length) { L.battleReceipts.pop(); }                                           // dropped at the END
    else if (r < 0.79) { L.txs.unshift(tx(n++)); }                                                                     // added at the front
    else if (r < 0.80) { L.txs = L.txs.slice().reverse(); }
    else if (r < 0.9) { L.gold = i; } else { u.list.push(i); }
    const d = D.diff(u, sig);
    if (d.patch !== null) { const p = JSON.parse(d.patch); if (p.o && p.o.led && p.o.led.q) { qCount++; qBytes += d.patch.length; } if (p.o && p.o.led && p.o.led.s && p.o.led.s.txs) wholeTx++; disk = apply(disk, p); }
    sig = d.sig;
    assert.deepStrictEqual(JSON.parse(JSON.stringify(disk)), JSON.parse(JSON.stringify(u)), 'step ' + i + ': the patches give back the player');
  }
  return { qCount, qBytes, wholeTx };
}
const r = run(D.apply, 3000);
ok(r.qCount > 1000, '(a) 3,000 random ledger edits applied in order give back the player; ' + r.qCount + ' log writes went as a shift (avg ' + Math.round(r.qBytes / r.qCount) + ' B a patch), ' + r.wholeTx + ' whole');
seed = 4122026; let caught = null;
try { run((u, p) => { if (p && p.o) for (const k of Object.keys(p.o)) delete p.o[k].q; return D.apply(u, p); }, 3000); } catch (e) { caught = e.message.split(String.fromCharCode(10))[0].slice(0, 70); }
ok(caught, 'CONTROL: an apply that ignores the shift (v1489) is caught (' + caught + ')');

// (a) sizes on a full capped log: one push at the cap
{ const u = { led: { rev: 1, hero: { a: 'x'.repeat(1500) }, txs: [], battleReceipts: [] } }; for (let i = 0; i < 300; i++) u.led.txs.push(tx(i));
  for (let i = 0; i < 40; i++) u.led.battleReceipts.push({ t: i, seed: i * 7, verify: 'ok', stage: 'c-' + i });
  const s0 = D.diff(u, null); u.led.txs = u.led.txs.concat([tx(300)]).slice(-300); u.led.battleReceipts = u.led.battleReceipts.concat([{ t: 40, seed: 1, verify: 'pending', stage: 'c-40' }]).slice(-40);
  const s1 = D.diff(u, s0.sig), whole = JSON.stringify(u.led.txs).length + JSON.stringify(u.led.battleReceipts).length;
  ok(s1.patch.length < 600 && /"q":\{"txs":\{"d":1,"t":\[/.test(s1.patch), '(a) one fight at the cap: ' + s1.patch.length + ' B patch (the two logs whole: ' + whole + ' B)'); }

// (b) a middle edit is never a shift
{ const u = { led: { txs: [] } }; for (let i = 0; i < 300; i++) u.led.txs.push(tx(i)); const s0 = D.diff(u, null);
  u.led.txs[150].d.gold = 12345; u.led.txs = u.led.txs.concat([tx(300)]).slice(-300); const p = JSON.parse(D.diff(u, s0.sig).patch);
  ok(!p.o.led.q && p.o.led.s.txs, '(b) a log edited in the middle (and pushed) is written whole, not shifted'); }
{ const t = { h: '[1,2', l: '3', n: 7 }; ok(D.shiftOf('[2,3,4]', t, '#' + 'wrong') === null, '(b) a shift whose rebuilt old text does not hash to the old signature is refused'); }

// (e) memory: the signature keeps a COPY of each log's head - a slice would keep the whole ~33 KB log text alive per player
{ require('v8').setFlagsFromString('--expose-gc'); const gc = require('vm').runInNewContext('gc'); const sigs = []; gc(); const h0 = process.memoryUsage().heapUsed;
  for (let p = 0; p < 1000; p++) { const u = { led: { rev: 1, txs: [], battleReceipts: [] } }; for (let i = 0; i < 300; i++) u.led.txs.push({ id: 't' + i + '_' + p, t: 1796400000000 + i, src: 'campaign:resolve', d: { gold: i } });
    for (let i = 0; i < 40; i++) u.led.battleReceipts.push({ t: i, seed: i * p, verify: 'ok' }); sigs.push(D.diff(u, null).sig); }
  gc(); const per = Math.round((process.memoryUsage().heapUsed - h0) / sigs.length); global.__keep = sigs;
  ok(per < 8000, '(e) a player signature with two capped logs keeps ' + per + ' B in memory (the log text is ~' + JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ id: 't' + i + '_1', t: 1796400000000 + i, src: 'campaign:resolve', d: { gold: i } }))).length + ' B)'); }

// (c) + (d) a real split store
const WS = require('../server/world-store.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-roll-')), file = path.join(tmp, 'w.json');
function world(nPlayers) { const users = {}; for (let p = 0; p < nPlayers; p++) { const id = 'u' + p; users[id] = { id, name: 'N' + p, led: { rev: 1, hero: { h: 'y'.repeat(800) }, txs: [], battleReceipts: [] } };
  for (let i = 0; i < 300; i++) users[id].led.txs.push(tx(i)); } return { users, idem: {}, chat: [], meta: { v: 1 } }; }
(function () {
  const db = world(200), S = WS.create(file, { split: true, pieces: true, journal: true, io: 'sync' });
  S.write(db, null);   // a full save: base + empty journal
  const m0 = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(m0.layout === 'journal-v2', '(c) a full save writes a journal-v2 manifest');
  // turn it into a v1 world on disk (what v1489 left): the layout word only
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"layout":"journal-v2"', '"layout":"journal-v1"'));
  const S2 = WS.create(file, { split: true, pieces: true, journal: true, io: 'sync' }), db2 = S2.load();
  ok(Object.keys(db2.users).length === 200 && WS.layoutOf(file) === 'journal', '(c) a journal-v1 world (v1489) loads');
  const before = S2.stats.bytes.journal;
  let actions = 0;
  for (let round = 0; round < 30; round++) for (let p = 0; p < 200; p++) { const u = db2.users['u' + p];
    u.led.txs = u.led.txs.concat([tx(1000 + round)]).slice(-300); u.led.battleReceipts = u.led.battleReceipts.concat([{ t: round, seed: p, verify: 'ok', stage: weird[round % weird.length] }]).slice(-40); u.led.rev++;
    S2.write(db2, ['u' + p]); actions++; }
  const m1 = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(m1.layout === 'journal-v2', '(c) the first line after loading a v1 world is preceded by a journal-v2 manifest');
  const jb = S2.stats.bytes.journal - before, ck = (S2.stats.io && S2.stats.io.journal && S2.stats.io.journal.checkpoints) || 0;
  ok(jb / actions < 1500, '(d) ' + actions + ' actions on capped logs: ' + Math.round(jb / actions) + ' B of journal an action (the two logs whole: ' + (JSON.stringify(db2.users.u0.led.txs).length + JSON.stringify(db2.users.u0.led.battleReceipts).length) + ' B); ' + ck + ' checkpoints folded the shifts into base shards');
  const back = WS.create(file, { split: true, pieces: true, journal: true, io: 'sync' }).load();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(back.users)), JSON.parse(JSON.stringify(db2.users)));
  ok(true, '(d) the world reloaded from base + journal equals the world in memory (200 players, 6,000 shifted writes)');
  // v1489 refuses a v2 world: its world-store from git (skipped when git / the commit is not here)
  let old = null; try { old = cp.execFileSync('git', ['show', 'f0fb8b6fb:server/world-store.js'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) {}
  if (old) {
    const od = path.join(tmp, 'old', 'server'); fs.mkdirSync(od, { recursive: true });
    for (const f of ['world-store.js', 'store-io.js', 'store-journal.js', 'store-diff.js', 'world-safety.js']) fs.writeFileSync(path.join(od, f), cp.execFileSync('git', ['show', 'f0fb8b6fb:server/' + f], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }));
    const OW = require(path.join(od, 'world-store.js')), mtime = fs.statSync(file).mtimeMs; let err = null;
    try { OW.create(file, { split: true, pieces: true, journal: true, io: 'sync' }).load(); } catch (e) { err = e; }
    ok(err && err.code === 'SHARD_MISSING' && fs.statSync(file).mtimeMs === mtime, '(c) f0fb8b6fb (v1489) refuses a journal-v2 world and writes nothing (' + (err && err.message) + ')');
    cp.execFileSync(process.execPath, [path.join(__dirname, '..', 'server', 'world-store.js'), 'downgrade', file], { stdio: 'ignore' });
    const od2 = OW.create(file, { split: true, pieces: true, journal: true, io: 'sync' }).load();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(od2.users)), JSON.parse(JSON.stringify(db2.users)));
    ok(true, '(c) the rollback step (world-store.js downgrade) gives a world v1489 loads, equal');
  } else console.log('  skip (c) v1489 refusal: git / f0fb8b6fb not available');
})();
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log('test_rolling_log_1490.js: ' + pass + ' checks passed, 0 failed');
