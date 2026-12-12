'use strict';
// v1526f STEP CAP (DB_STORE_STEP_CAP_MS, server/world-store.js). Launch drill run C, S1 CPU profile 14:29-14:31: the save scan's steps ran
// 40-57 ms each, back to back, 36% of the game thread; every reply waited behind a step. Every step of a scan / full save in steps is now
// cut at 25 ms (checked after each player) whatever the plan tick asks for.
// The store in worker mode (no server), 30,000 players, the event loop kept busy 100 ms a turn, DB_STORE_PLAN_TARGET_MS 1500 (so v1526e
// grows its steps) - child processes:
//  (a) ON: the longest step is at most the cap + one player's margin; a save naming its player during the scan lands in under 1 s
//  (b) CONTROL DB_STORE_STEP_CAP_MS=0 (v1526e): steps grow past the 45 ms bound (40-150 ms steps)
//  (c) the same world on disk either way, equal to the world in memory
// No server: runs anywhere. Asserts, exits non-zero.
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-ssc-')), file = path.join(tmp, 'w.json');
  const db = { users: {}, idem: {}, meta: { v: 1 }, feedback: [] }, P = 30000, BUSY = +process.env.SSC_BUSY || 0;
  for (let i = 0; i < P; i++) db.users['u' + i] = { id: 'u' + i, gold: 0, pad: 'p'.repeat(1500), list: Array.from({ length: 20 }, (_, k) => ({ k, v: i * k })) };
  const S = WS.create(file, { split: true, pieces: true, journal: true, scan: true, io: 'worker' });
  (async () => {
    await S.writeAsync(db, null);   // the first save: the journal layout
    for (let i = 0; i < P; i += 3) db.users['u' + i].gold++;
    let spinOn = BUSY > 0; const spin = () => { if (!spinOn) return; const e = Date.now() + BUSY; while (Date.now() < e) {} setTimeout(spin, 0); }; if (spinOn) setTimeout(spin, 0);
    await new Promise(r => setTimeout(r, 50));
    const t0 = Date.now(); const scan = S.writeAsync(db, null);
    await new Promise(r => setTimeout(r, 300)); db.users.u1.gold += 100; const t1 = Date.now(); const named = S.writeAsync(db, ['u1']).then(() => Date.now() - t1);   // a save naming its player, mid-scan
    await scan; const scanMs = Date.now() - t0, heldMs = await named; spinOn = false;
    const steps = (S.stats.planSteps || {}).scan || null;
    S.flush && S.flush();
    let back = null; for (let i = 0; i < 20 && !back; i++) { try { back = WS.readWorld(file); } catch (e) { if (i === 19) throw e; } }
    const ids = Object.keys(db.users).sort(), same = ids.every(id => JSON.stringify(back.users[id]) === JSON.stringify(db.users[id]));
    const h = crypto.createHash('md5').update(JSON.stringify(ids.map(id => back.users[id]))).digest('hex');
    if (S.close) S.close();
    process.stdout.write(JSON.stringify({ scanMs, heldMs, steps, same, h }) + '\n');
    process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = cap => { const env = Object.assign({}, process.env, { SSC_BUSY: '100', DB_STORE_PLAN_TARGET_MS: '1500' }); delete env.DB_STORE_STEP_CAP_MS; if (cap !== null) env.DB_STORE_STEP_CAP_MS = cap;
    const r = cp.spawnSync(process.execPath, [__filename, 'child'], { encoding: 'utf8', timeout: 400000, env });
    if (r.status !== 0) throw Error('child failed: ' + (r.stderr || '').slice(-800)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  try {
    const on = run(null), off = run('0');
    console.log('MEASURED ON (cap 25 ms): ' + JSON.stringify(on));
    console.log('MEASURED OFF (v1526e):   ' + JSON.stringify(off));
    ok(on.steps && on.steps.steps >= 4, '(setup) the scan took ' + (on.steps && on.steps.steps) + ' steps of ' + (on.steps && on.steps.workMs) + ' ms work');
    ok(on.steps.maxStepMs <= 25 + 20, '(a) ON: the longest step is ' + on.steps.maxStepMs + ' ms (cap 25 ms + one player)');
    ok(on.heldMs < 1000, '(a) ON: a save naming its player during the scan landed in ' + on.heldMs + ' ms (scan on disk after ' + on.scanMs + ' ms)');
    ok(off.steps && off.steps.maxStepMs > 45 && off.steps.maxStepMs > on.steps.maxStepMs, '(b) CONTROL DB_STORE_STEP_CAP_MS=0: steps grew to ' + (off.steps && off.steps.maxStepMs) + ' ms');
    ok(on.same && off.same && on.h === off.h, '(c) the world on disk = the world in memory, the same either way (md5 ' + on.h.slice(0, 8) + ')');
    console.log('PASS test_scan_step_cap_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); }
}
