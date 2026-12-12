'use strict';
// v1526b SCAN ENDS IN STEPS. A save that names no players is a whole-world scan in steps - but its first step walked every request receipt
// of the world and its last step compared every shared piece, each in ONE step whatever the budget. Now both go a budget at a time
// (DB_STORE_SPLIT_ENDS=0 = v1526: one step each). The store in worker mode (no server), 3,000 players with 300,000 receipts, 40 shared
// pieces of ~150 KB each, all changed - child processes:
//  (a) the longest step of the scan is short (v1526: the walk step and the pieces step were long)
//  (b) the scan is still the same number of saves: one scan line on disk, the world read back = the world in memory, same md5 either way
//  (c) changes made BETWEEN the scan's steps (a new receipt noted, a shared receipt, a receipt pruned, a piece changed, a new piece) are on
//      disk after the next named save - nothing the walk's key list missed is lost
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-sce-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 } }, P = 3000, R = 100, NP = 40;
  for (let i = 0; i < P; i++) { db.users['u' + i] = { id: 'u' + i, gold: 0, list: Array.from({ length: 10 }, (_, k) => ({ k, v: i * k })) };
    for (let r = 0; r < R; r++) db.idem['u' + i + ':req' + r] = { t: r, resp: { ok: true, n: r } }; }
  for (let r = 0; r < 2000; r++) db.idem['sys' + r + ':x'] = { t: r };
  for (let p = 0; p < NP; p++) db['piece' + p] = Array.from({ length: 3000 }, (_, k) => ({ k, v: 'v' + k, n: p }));
  const S = WS.create(file, { split: true, pieces: true, journal: true, scan: true, io: 'worker' });
  const md5 = o => crypto.createHash('md5').update(JSON.stringify(o)).digest('hex');
  const canon = w => { const o = {}; for (const k of Object.keys(w).sort()) { if (k === 'users' || k === 'idem') { const m = {}; for (const id of Object.keys(w[k]).sort()) m[id] = w[k][id]; o[k] = m; } else o[k] = w[k]; } return o; };
  (async () => {
    await S.writeAsync(db, null);   // the first save: the journal layout
    for (let i = 0; i < P; i += 3) db.users['u' + i].gold++;
    for (let p = 0; p < NP; p++) for (let k = 0; k < 3000; k += 7) db['piece' + p][k].v += 'c';   // every piece changed
    for (let i = 0; i < P; i += 5) { const k = 'u' + i + ':new'; db.idem[k] = { t: 9 }; }   // receipts nobody noted (the walk finds them)
    await new Promise(r => setTimeout(r, 50));
    let turns = 0, between = false; const scan = S.writeAsync(db, null);
    let open = true; scan.then(() => { open = false; });
    const meddle = () => { if (!open) return; turns++;
      if (turns === 1) { db.idem['u7:late'] = { t: 1 }; S.noteReceipt && S.noteReceipt('u7:late'); db.idem['shared9:late'] = { t: 2 }; S.noteReceipt && S.noteReceipt('shared9:late'); between = S.planKind === 'scan'; }
      if (turns === 2) { delete db.idem['u5:req3']; S.touchReceipts && S.touchReceipts('u5'); db.piece3[0].v = 'changed-between'; S.markPiece && S.markPiece('piece3'); db.pieceNew = { born: 'between' }; S.markPiece && S.markPiece('pieceNew'); }
      setImmediate(meddle); };
    setImmediate(meddle);
    await scan;
    const steps = (S.stats.planSteps || {}).scan || null, split = S.stats.scanSplit || null;
    db.users.u7.gold += 5; await S.writeAsync(db, ['u7', 'u5'], ['piece3', 'pieceNew', 'idem']);   // the next named save (a noted shared receipt: the server declares 'idem', as a durable commit does)
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }
    const a = canon(db), b = canon(back), diff = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).concat(Object.keys(b).filter(k => !(k in a)));
    if (S.close) S.close();
    try { fs.renameSync(tmp, tmp + '-done'); } catch (e) {}
    process.stdout.write(JSON.stringify({ steps, split, turns, between, diff, h: md5(a), hb: md5(b),
      late: !!(back.idem && back.idem['u7:late'] && back.idem['shared9:late']), pruned: !(back.idem && back.idem['u5:req3']), nobody: !!(back.idem && back.idem['u0:new'] && back.idem['u2995:new']) }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = split => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 400000,
    env: Object.assign({}, process.env, { DB_STORE_SPLIT_ENDS: split ? '1' : '0', DB_STORE_PLAN_TARGET_MS: '3000', DB_STORE_STEP_CAP_MS: '0' }) });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const off = run(false), on = run(true);
    console.log('  DB_STORE_SPLIT_ENDS=0 (v1526): ' + JSON.stringify(off));
    console.log('  on (v1526b):                  ' + JSON.stringify(on));
    ok(off.steps && on.steps && off.steps.maxStepMs >= 60, '(setup) v1526 had a long step: ' + (off.steps && off.steps.maxStepMs) + ' ms');
    ok(on.steps.maxStepMs <= 150 + 60 && on.steps.maxStepMs < off.steps.maxStepMs && on.split.walkMaxMs <= 60 && on.split.pieceMaxMs <= 60, '(a) the longest step is ' + on.steps.maxStepMs + ' ms (v1526: ' + off.steps.maxStepMs + ' ms); walk ' + on.split.walkSteps + ' step(s) longest ' + on.split.walkMaxMs + ' ms, pieces ' + on.split.pieceSteps + ' step(s) longest ' + on.split.pieceMaxMs + ' ms');
    ok(on.split.walkSteps >= 2 && on.split.pieceSteps >= 2, '(a) the walk and the pieces each took more than one step (' + on.split.walkSteps + ' / ' + on.split.pieceSteps + ')');
    ok(off.diff.length === 0 && on.diff.length === 0 && off.h === on.h && on.h === on.hb, '(b) the world read back = the world in memory, the same either way (md5 ' + on.h.slice(0, 8) + '; differing parts off ' + JSON.stringify(off.diff) + ' on ' + JSON.stringify(on.diff) + ')');
    ok(on.between && on.turns >= 2 && on.late && on.pruned && on.nobody, '(c) changes made between the scan\'s steps (' + on.turns + ' turns) are on disk: noted receipts ' + on.late + ', pruned receipt gone ' + on.pruned + ', receipts nobody noted ' + on.nobody);
    console.log('test_store_scan_ends_1526.js: ' + pass + ' checks passed');
  } catch (e) { console.error('FAIL ' + (e && e.message)); process.exit(1); }
}
