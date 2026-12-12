'use strict';
// v1526 PLAN STEPS SIZED TO THE TURN (2,000-player run on 3dfd68837: replies waited 36-38 s while the game thread answered /health in under
// 1 ms). A save that names no players is a whole-world scan in steps, and every save asked for meanwhile waits until the scan is done. Each
// 40 ms step waited a whole turn of a crowded event loop. Now each step grows to finish the scan within DB_STORE_PLAN_TARGET_MS (3 s).
// The store in worker mode (no server), 30,000 players, the event loop kept busy 600 ms a turn (the live run's turn), the target 1.5 s here - child processes:
//  (a) the scan is done much sooner than with fixed 40 ms steps (DB_STORE_PLAN_TARGET_MS=0 = v1525)
//  (b) a save asked for during the scan waits that much less (SAVE_NAMED_BYPASS=0 here: this measures the scan's steps, not the v1526c
//      bypass - test_named_past_scan_1526 covers that)
//  (c) no step is long (at most DB_STORE_STEP_MAX_MS + one player)
//  (d) a quiet loop keeps 40 ms steps
//  (e) the same world on disk either way
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-pls-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 }, feedback: [] }, P = 30000, BUSY = +process.env.PLS_BUSY || 0;
  for (let i = 0; i < P; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(1500), list: Array.from({ length: 20 }, (_, k) => ({ k, v: i * k })) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, scan: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null);   // the first save: the journal layout
    for (let i = 0; i < P; i += 3) db.users['u' + i].gold++;   // the scan has something to write
    let spinOn = BUSY > 0; const spin = () => { if (!spinOn) return; const e = Date.now() + BUSY; while (Date.now() < e) {} setTimeout(spin, 0); }; if (spinOn) setTimeout(spin, 0);
    await new Promise(r => setTimeout(r, 50));
    const t0 = Date.now(); const scan = S.writeAsync(db, null);   // a save that names no players: the scan in steps
    await new Promise(r => setImmediate(r)); db.users.u1.gold += 100; const t1 = Date.now(); const named = S.writeAsync(db, ['u1']).then(() => Date.now() - t1);   // a save asked for during the scan
    await scan; const scanMs = Date.now() - t0, heldMs = await named; spinOn = false;
    const steps = (S.stats.planSteps || {}).scan || null;
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }
    const ids = Object.keys(db.users).sort(), same = ids.every(id => JSON.stringify(back.users[id]) === JSON.stringify(db.users[id]));
    const h = crypto.createHash('md5').update(JSON.stringify(ids.map(id => back.users[id]))).digest('hex');
    if (S.close) S.close();
    try { fs.renameSync(tmp, tmp + '-done'); } catch (e) {}
    process.stdout.write(JSON.stringify({ scanMs, heldMs, steps, same, h }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = (busy, target) => { const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 400000,
    env: Object.assign({}, process.env, { PLS_BUSY: String(busy), DB_STORE_PLAN_TARGET_MS: String(target), SAVE_NAMED_BYPASS: '0', DB_STORE_STEP_CAP_MS: '0' }) });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const old = run(600, 0), now = run(600, 1500), quiet = run(0, 1500);
    console.log('  busy 600 ms, v1525 steps: ' + JSON.stringify(old));
    console.log('  busy 600 ms, v1526 steps: ' + JSON.stringify(now));
    console.log('  quiet,        v1526 steps: ' + JSON.stringify(quiet));
    ok(old.steps && now.steps && old.steps.steps >= 4, '(setup) the v1525 scan took ' + (old.steps && old.steps.steps) + ' steps of ' + (old.steps && old.steps.workMs) + ' ms work under a 600 ms turn');
    ok(now.steps.wallMs * 2 < old.steps.wallMs, '(a) the steps of the scan are done in ' + now.steps.wallMs + ' ms (' + now.steps.steps + ' steps; on disk after ' + now.scanMs + ' ms) - v1525 steps took ' + old.steps.wallMs + ' ms (' + old.steps.steps + ' steps; ' + old.scanMs + ' ms)');
    ok(now.heldMs * 2 < old.heldMs, '(b) a save asked for during the scan waits ' + now.heldMs + ' ms (v1525: ' + old.heldMs + ' ms)');
    ok(now.steps.maxStepMs <= 150 + 60, '(c) the longest step is ' + now.steps.maxStepMs + ' ms (cap 150)');
    ok(quiet.steps && quiet.steps.maxStepMs <= 40 + 60 && quiet.steps.steps >= 2, '(d) a quiet loop keeps small steps (' + quiet.steps.steps + ' steps, longest ' + quiet.steps.maxStepMs + ' ms)');
    ok(old.same && now.same && quiet.same && old.h === now.h && now.h === quiet.h, '(e) the world on disk = the world in memory, the same either way (md5 ' + now.h.slice(0, 8) + ')');
    console.log('test_store_plan_steps_1526.js: ' + pass + ' checks passed');
  } catch (e) { console.error('FAIL ' + (e && e.message)); process.exit(1); }
}
