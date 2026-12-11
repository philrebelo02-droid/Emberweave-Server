'use strict';
// v1519 THE IO WORKER HOLDS THE JOURNAL'S BYTES, NOT ~100x THEM (World Tree 24 h test on the CT 210 copy, v1516, 10 Dec 2026: the game's
// memory climbed between journal folds and its low points rose ~1 GB an hour, while the main thread's heap stayed flat). The io worker
// keeps every patch written since the last checkpoint (it folds them into the base). A patch was often a slice of a much bigger string -
// an array shift's new entries are a slice of the whole array's JSON - and V8 keeps the parent alive, so ~15 KB stayed in memory for a
// ~100 B patch. Now the patches kept are pieces of the journal line itself (server/store-journal.js appendLine).
//  (a) non-stop saves (txs arrays that shift, receipts) for many checkpoints: after each checkpoint the io worker's heap (after a
//      collection) is back to the same low - no climb - and between checkpoints it holds about the journal's bytes
//  (b) control DB_STORE_DETACH=0 (the v1516 way): the same run holds many times the journal's bytes between checkpoints
//  (c) every save reads back from disk
// Usage: node tests/test_store_memory_1519.js   (local: no server; runs its parts in child processes with --expose-gc)
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };

if (process.argv[2] === 'child') {
  const WS = require('../server/world-store.js');
  const N = 1500, SECS = +process.env.SOAK_S || 45;
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const player = i => ({ id: 'u' + i, name: 'n' + i, led: { gold: 0, rev: 0, txs: Array.from({ length: 300 }, (_, k) => ({ id: 't' + k, t: k, src: 'campaign:resolve', d: { gold: k } })) },
    heroes: Object.fromEntries(Array.from({ length: 30 }, (_, k) => ['h' + k, { lvl: k, xp: k * 100 }])) });
  (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-mem-')), file = path.join(dir, 'db.json');
    const db = { users: {}, idem: {}, meta: { v: 1 }, seeded: true };
    for (let i = 0; i < N; i++) db.users['u' + i] = player(i);
    const S = WS.create(file, { split: true, journal: true, io: 'worker', scan: true });
    await S.writeAsync(db, null); for (let i = 0; i < 100 && S.planOpen && S.planOpen(); i++) await new Promise(r => setTimeout(r, 50));
    const ids = Object.keys(db.users), heap = async () => { global.gc(); S.io().submitSync([{ j: 'gc' }], null); const h = await S.io().heap(); return h.used_heap_size / 1048576; };
    let n = 0, recs = 0, inflight = 0, lastCk = 0; const lows = [], mids = []; let midTaken = false;
    const tw = process.env.SOAK_WHOLE ? setInterval(() => { if (inflight > 2) return; inflight++; S.writeAsync(db, null).then(() => inflight--, e => { inflight--; console.error(e.message); }); }, 1000) : null;   // v1521: a timer's whole-world save every second (test 1d: City Wall grace)
    const t = setInterval(() => {
      if (inflight > 2) return;
      const list = []; for (let k = 0; k < 10; k++) { const id = ids[Math.floor(rnd() * ids.length)], u = db.users[id]; u.led.gold++; u.led.rev++;
        u.led.txs.push({ id: 'x' + (n++), t: n, src: 'campaign:resolve', d: { gold: 5 } }); if (!process.env.SOAK_GROW && u.led.txs.length > 300) u.led.txs = u.led.txs.slice(-300);
        const rk = id + ':cresolve:' + (recs++); db.idem[rk] = { t: 1, resp: { ok: true } }; S.noteReceipt(rk); list.push(id); }
      inflight++; S.writeAsync(db, list, []).then(() => inflight--, e => { inflight--; console.error(e.message); });
    }, 25);
    const end = Date.now() + SECS * 1000;
    while (Date.now() < end) {
      await new Promise(r => setTimeout(r, 200));
      const j = S.stats.io.journal || {};
      if (j.checkpoints > lastCk && !j.ckptActive) { lastCk = j.checkpoints; lows.push(+(await heap()).toFixed(1)); midTaken = false; }
      else if (!midTaken && !j.ckptActive && (j.journalBytes || 0) > (256 << 10) * 0.6) { midTaken = true; mids.push({ heap: +(await heap()).toFixed(1), journalMB: +((j.journalBytes || 0) / 1048576).toFixed(2) }); }
    }
    clearInterval(t); if (tw) clearInterval(tw); while (inflight) await new Promise(r => setTimeout(r, 50));
    S.flush(); const back = WS.readWorld(file); let same = true; for (const id of ids) if (back.users[id].led.gold !== db.users[id].led.gold || JSON.stringify(back.users[id].led.txs) !== JSON.stringify(db.users[id].led.txs)) same = false;
    S.io().close(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
    const jx = S.stats.io.journal || {}; process.stdout.write(JSON.stringify({ lows, mids, checkpoints: lastCk, same, mem: jx.mem || null, wh: S.stats.io.workerHeap || null }) + '\n'); process.exit(0);
  })().catch(e => { console.error(e); process.exit(1); });
} else {
  const run = (detach, more) => { const r = cp.spawnSync(process.execPath, ['--expose-gc', __filename, 'child'], { encoding: 'utf8', maxBuffer: 1 << 24,
    env: Object.assign({}, process.env, { DB_FSYNC: '0', DB_STORE_CKPT_BYTES: String(256 << 10), DB_STORE_SHARDS: '16', DB_STORE_DETACH: detach }, more || {}) });
    if (r.status !== 0) throw Error('child failed: ' + r.stderr.slice(-2000)); return JSON.parse(r.stdout.trim().split('\n').pop()); };
  let failed = false;
  try {
    const now = run('1'), old = run('0'), busy = run('1', { SOAK_WHOLE: '1', SOAK_GROW: '1' });
    console.log('      io worker heap after each checkpoint (MB): ' + now.lows.join(' ') + ' | between checkpoints: ' + now.mids.map(m => m.heap + ' MB at ' + m.journalMB + ' MB of journal').join(', '));
    console.log('      control DB_STORE_DETACH=0 - between checkpoints: ' + old.mids.map(m => m.heap + ' MB at ' + m.journalMB + ' MB of journal').join(', '));
    const L = now.lows.slice(1), rise = L.length ? Math.max(...L) - Math.min(...L) : Infinity;
    ok(now.checkpoints >= 6 && L.length >= 5 && rise < 8, '(a) ' + now.checkpoints + ' checkpoints under non-stop saves: the io worker heap after each is flat (' + Math.min(...L) + '-' + Math.max(...L) + ' MB, ' + rise.toFixed(1) + ' MB spread)');
    const extra = m => m.heap - Math.min(...L), W = a => a.slice(2);   // the first two windows still hold the boot full save's texts (seeded in the background)
    ok(W(now.mids).length >= 3 && W(now.mids).every(m => extra(m) < m.journalMB * 6 + 2), '(a) between checkpoints it holds about the journal\'s bytes (' + W(now.mids).map(m => '+' + extra(m).toFixed(1) + ' MB for ' + m.journalMB + ' MB').join(', ') + ')');
    const oldExtra = W(old.mids).map(m => m.heap - Math.min(...L)), nowExtra = W(now.mids).map(extra), avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    ok(oldExtra.length >= 3 && avg(oldExtra) > 3 * avg(nowExtra) + 10, '(b) control DB_STORE_DETACH=0 holds far more between checkpoints (' + avg(oldExtra).toFixed(1) + ' MB vs ' + avg(nowExtra).toFixed(1) + ' MB)');
    ok(now.same && old.same && busy.same, '(c) every save reads back from disk (all runs)');
    { const B = busy.lows.slice(1), spread = B.length ? Math.max(...B) - Math.min(...B) : Infinity, mem = busy.mem || {};   // v1521 (test 1d)
      console.log('      v1521 whole-world saves every second + growing players - io worker heap after each checkpoint (MB): ' + busy.lows.join(' ') + ' | ' + JSON.stringify(mem) + ' | ' + JSON.stringify(busy.wh));
      ok(busy.checkpoints >= 6 && B.length >= 5 && spread < 10 + (B.length ? Math.min(...B) : 0) * 0.5, '(d) v1521: ' + busy.checkpoints + ' checkpoints with a whole-world save every second and players growing: the io worker heap after each stays flat (' + Math.min(...B) + '-' + Math.max(...B) + ' MB)');
      ok(mem && typeof mem.pendMB === 'number' && typeof mem.seedTextMB === 'number' && busy.wh && typeof busy.wh.used === 'number', '(d) v1521: save-stats carries what the io worker holds (pend / seed texts / signatures) and its heap'); }
  } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  console.log('test_store_memory_1519.js: ' + pass + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
}
