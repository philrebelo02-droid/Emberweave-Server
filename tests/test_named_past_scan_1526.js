'use strict';
// v1526c NAMED SAVES PASS AN OPEN SCAN (SAVE_NAMED_BYPASS). Load copy 12 Dec: at the QF and SF opens replies were held ~15 s with the game
// thread idle - every save that named its players waited while a whole-world scan was open. The store in worker mode (no server), a scan
// held open 20 s (DB_STORE_SCAN_HOLD_MS) after its players and its first shared piece are cut - then, during the hold, a player the scan
// already cut, a new receipt of theirs and a shared piece the scan already cut are changed and saved BY NAME (twice):
//  (a) ON: the named save is on disk in under 1 s (OFF / v1526b: it waits for the scan, ~20 s)
//  (b) ON: a crash right then keeps it - the world read from disk before the scan commits has the named player and piece as saved
//  (c) both: after the scan commits, the world read back from disk is the world in memory, field for field - the scan's commit wrote
//      nothing older over the named saves (the scan's own patches of that player / piece were moved in front of them)
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const HOLD = 20000;

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-nps-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 } }, P = 400, NP = 5;
  for (let i = 0; i < P; i++) { db.users['u' + i] = { id: 'u' + i, gold: 0, list: Array.from({ length: 10 }, (_, k) => ({ k, v: i * k })) };
    for (let r = 0; r < 3; r++) db.idem['u' + i + ':req' + r] = { t: r, resp: { ok: true, n: r } }; }
  for (let p = 0; p < NP; p++) db['piece' + p] = Array.from({ length: 500 }, (_, k) => ({ k, v: 'v' + k, n: p }));
  const S = WS.create(file, { split: true, pieces: true, journal: true, scan: true, io: 'worker' });
  const canon = w => { const o = {}; for (const k of Object.keys(w).sort()) { if (k === 'users' || k === 'idem') { const m = {}; for (const id of Object.keys(w[k]).sort()) m[id] = w[k][id]; o[k] = m; } else o[k] = w[k]; } return o; };
  const read = () => { for (let i = 0; ; i++) { try { return WS.readWorld(file); } catch (e) { if (i >= 30) throw e; } } };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  (async () => {
    await S.writeAsync(db, null);   // the first save: the journal layout
    db.meta.v++; for (let i = 0; i < P; i++) db.users['u' + i].gold++;
    for (let p = 0; p < NP; p++) for (let k = 0; k < 500; k += 5) db['piece' + p][k].v += 'c';   // every piece changed: the scan has a patch for each
    const tScan = Date.now(); let scanDone = false; const scan = S.writeAsync(db, null).then(() => { scanDone = true; });
    for (const t0 = Date.now(); !(S.stats.scanHeld && S.planKind === 'scan'); ) { if (Date.now() - t0 > 30000) throw Error('the scan never reached its hold'); await sleep(20); }
    const captured = S.stats.scanHeld.pieces, k = captured[0];
    if (!k) throw Error('the scan cut no piece before its hold: ' + JSON.stringify(S.stats.scanHeld));
    db.users.u1.gold = 777; db.users.u1.list[0].v = 'named'; db.idem['u1:named'] = { t: 5 }; if (S.noteReceipt) S.noteReceipt('u1:named');
    if (Array.isArray(db[k])) db[k][0].v = 'named-piece'; else db[k] = Object.assign({}, db[k], { namedTouch: 1 });
    const t0 = Date.now(); await S.writeAsync(db, ['u1'], [k]); const namedMs = Date.now() - t0;
    const open = !scanDone && S.planKind === 'scan';
    let mid = null; if (open) { const w = read(); mid = { gold: w.users.u1.gold, list0: w.users.u1.list[0].v, receipt: !!(w.idem && w.idem['u1:named']), piece: JSON.stringify(w[k]) === JSON.stringify(db[k]), u2gold: w.users.u2.gold }; }
    db.users.u1.gold = 778; if (Array.isArray(db[k])) db[k][1].v = 'named-piece-2';   // a second named save while the scan is still open
    const t1 = Date.now(); await S.writeAsync(db, ['u1'], [k]); const named2Ms = Date.now() - t1;
    await scan; const scanMs = Date.now() - tScan;
    if (S.flush) S.flush();
    const back = read(), a = canon(db), b = canon(back);
    const diff = Object.keys(a).filter(x => JSON.stringify(a[x]) !== JSON.stringify(b[x])).concat(Object.keys(b).filter(x => !(x in a)));
    const nds = S.stats.namedDuringScan || null;
    if (S.close) S.close();
    try { fs.renameSync(tmp, tmp + '-done'); } catch (e) {}
    process.stdout.write(JSON.stringify({ k, captured, namedMs, named2Ms, open, mid, scanMs, diff, nds, u1: back.users.u1.gold }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e && e.stack || e); process.exit(1); });
} else {
  const run = on => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 300000,
    env: Object.assign({}, process.env, { SAVE_NAMED_BYPASS: on ? '1' : '0', DB_STORE_SCAN_HOLD_MS: String(HOLD) }) });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-1500)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const on = run(true), off = run(false);
    console.log('  SAVE_NAMED_BYPASS on:  ' + JSON.stringify(on));
    console.log('  SAVE_NAMED_BYPASS=0:   ' + JSON.stringify(off));
    ok(on.open && on.scanMs >= HOLD - 1000, '(setup) the scan was held open ' + on.scanMs + ' ms, the named saves came while it was open (piece ' + on.k + ' already cut by it)');
    ok(on.namedMs < 1000 && on.named2Ms < 1000, '(a) ON: the named saves landed in ' + on.namedMs + ' / ' + on.named2Ms + ' ms during a ' + Math.round(on.scanMs / 1000) + ' s scan');
    ok(off.namedMs >= 5000, '(a) SAVE_NAMED_BYPASS=0: the named save waited for the scan, ' + off.namedMs + ' ms (as v1526b)');
    ok(on.mid && on.mid.gold === 777 && on.mid.list0 === 'named' && on.mid.receipt && on.mid.piece && on.mid.u2gold === 0, '(b) ON: read from disk before the scan commits, the named player, its new receipt and the named piece are there (the scan\'s other players are not yet: u2 gold ' + (on.mid && on.mid.u2gold) + ')');
    ok(on.nds && on.nds.n >= 2 && on.nds.piecesMoved >= 1, '(c) ON: the scan\'s patch of the named piece was moved in front of the named save (' + JSON.stringify(on.nds) + ')');
    ok(on.diff.length === 0 && on.u1 === 778, '(c) ON: after the scan commits the world on disk is the world in memory (differences: ' + JSON.stringify(on.diff) + '; u1 gold ' + on.u1 + ')');
    ok(off.diff.length === 0 && off.u1 === 778, '(c) SAVE_NAMED_BYPASS=0: the same (differences: ' + JSON.stringify(off.diff) + ')');
    console.log('PASS test_named_past_scan_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
}
