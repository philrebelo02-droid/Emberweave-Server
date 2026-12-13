'use strict';
// v1526i RECEIPT_SLICE (S2 drill 12 Dec 2026: a 995 ms main-thread stop ~29.7 min after S2 opened, when its first campaign receipts reached
// their 30 min keep). receiptPrune's drops were already capped (2,000 a call, every 5 s); its seed was not: the first prune after boot and
// the hourly safety net walked and sorted EVERY receipt in one turn. Now the seed sorts 8,000 a call into ordered segments and a call stops
// after 8,000 queue entries, stale ones included. The real receipt code from server.js runs here alone (vm), ON and RECEIPT_SLICE=0.
//  1. 80,000 receipts expire at once (72,000 fights past 30 min, 8,000 others past 1 h; 2,000 players) next to 20,000 young fights, at boot
//     (no queue yet) and again when the hourly safety net falls due: ON, no prune call holds the thread 50 ms; every expired receipt goes,
//     the young ones stay, every owner is marked for saving, ON and OFF leave the same receipts.
//  2. 60,000 stale queue entries (receipts already gone) at the front: ON a call stops after its step cap.
//  CONTROL: RECEIPT_SLICE=0 (v1490) - its seed call walks and sorts the whole table (its longest call is longer than ON's).
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), { performance } = require('node:perf_hooks');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL ' + m); } };
const LIMIT = 50, MIN = 60000;
/* v1527 (13 Dec): the 50 ms bar is for a game server's CPU. A slow suite host (node3: ON boot 54.7-56.8 ms / hourly 75-130 ms, its own
   unsliced control 300-450 ms; quiet hosts ON 17-42 ms vs control 75-170 ms) failed on speed alone, with the same receipt code as the live
   build. The control (RECEIPT_SLICE=0, the same 100,000 receipts on the same host, same run) is the host's yardstick: a call passes under
   50 ms OR under FRAC of the control's longest call. Sliced calls measured 0.13-0.36 of it on every host; an unsliced seed is ~1.0 of it
   (and 1,462 ms on the S2 drill), so a lost slice still fails - checked below against the control's own numbers. */
const FRAC = 0.5;

function load(slice) {
  const a = src.indexOf('const RECEIPT_KEEP_MS='), b = src.indexOf('function _receiptOwner', a);
  const touched = new Set();
  const ctx = vm.createContext({ DB: { idem: {} }, Date, Set, String, Math, Object, Array, _touchOwner: k => touched.add(String(k).split(':')[0]), process: { env: { RECEIPT_SLICE: slice ? '' : '0' } } });
  vm.runInContext(src.slice(a, src.indexOf(';', a) + 1) + '\n' + src.slice(src.indexOf('/* v1490 RECEIPTS EXPIRE', a), b), ctx);
  return { ctx, touched };
}
function fill(ctx, now) {
  const I = ctx.DB.idem;
  for (let i = 0; i < 72000; i++) I['p' + (i % 2000) + ':cresolve:a' + i] = { t: now - 31 * MIN - (i % 1000) };   // fights just past their 30 min
  for (let i = 0; i < 8000; i++) I['p' + (i % 2000) + ':buy:b' + i] = { t: now - 61 * MIN - (i % 1000) };       // 1 h receipts just past it
  for (let i = 0; i < 20000; i++) I['q' + (i % 2000) + ':cresolve:c' + i] = { t: now - 2 * MIN };                // young fights: stay
}
function drain(ctx, now) {   // a prune every 5 s (idem() / durableCommit call it far more often; it runs at most every 5 s)
  let max = 0, total = 0, calls = 0, maxAt = -1;
  for (let c = 0; c < 400; c++) {
    const t0 = performance.now(), n = ctx.receiptPrune(now + c * 5000), ms = performance.now() - t0;
    calls++; total += n; if (ms > max) { max = ms; maxAt = c; }
    if (total >= 80000 && n === 0 && c > 30) break;
  }
  return { max: Math.round(max * 10) / 10, maxAt, total, calls };
}
function run(slice) {
  const now = 50 * 3600000, L = load(slice), { ctx } = L;
  fill(ctx, now);
  const boot = drain(ctx, now);
  const leftBoot = Object.keys(ctx.DB.idem);
  // the hourly safety net falls due just as another 80,000 expire: receipts written through the queue (_rqPush, as _rkn does)
  const t1 = now + 3 * 3600000, I = ctx.DB.idem;
  for (const k of leftBoot) delete I[k];
  for (let i = 0; i < 80000; i++) { const k = 'r' + (i % 2000) + ':cresolve:d' + i, t = t1 - 31 * MIN - (i % 1000); I[k] = { t }; ctx._rqPush(k, t); }
  for (let i = 0; i < 20000; i++) { const k = 's' + (i % 2000) + ':cresolve:e' + i, t = t1 - 2 * MIN; I[k] = { t }; ctx._rqPush(k, t); }
  ctx.receiptPrune.fullAt = t1 - 3600000; ctx.receiptPrune.at = 0;
  const hourly = drain(ctx, t1);
  const leftHourly = Object.keys(ctx.DB.idem);
  return { boot, hourly, leftBoot, leftHourly, touched: L.touched, stats: vm.runInContext('typeof RECEIPT_SLICE_STATS==="undefined"?null:RECEIPT_SLICE_STATS', ctx) };
}
function stale() {   // 60,000 queued receipts already gone (deleted elsewhere), then 2,000 expired ones behind them
  const now = 80 * 3600000, { ctx } = load(true), I = ctx.DB.idem;
  for (let i = 0; i < 3000; i++) I['k' + i + ':buy:x' + i] = { t: now - 10 * MIN };   // a table big enough that the queue is not re-seeded
  ctx.receiptPrune(now - 3000 * 5000);   // seed it
  for (let c = 1; c < 5; c++) ctx.receiptPrune(now - 3000 * 5000 + c * 5000);
  for (let i = 0; i < 60000; i++) ctx._rqPush('g' + i + ':cresolve:g' + i, now - 40 * MIN);   // queued, never in the table
  for (let i = 0; i < 2000; i++) { const k = 'h' + i + ':cresolve:h' + i; I[k] = { t: now - 39 * MIN }; ctx._rqPush(k, now - 39 * MIN); }
  ctx.receiptPrune.fullAt = now; let max = 0, dropped = 0, calls = 0;
  for (let c = 0; c < 40 && dropped < 2000; c++) { const t0 = performance.now(); dropped += ctx.receiptPrune(now + c * 5000); max = Math.max(max, performance.now() - t0); calls++; }
  return { max: Math.round(max * 10) / 10, dropped, calls, capped: vm.runInContext('RECEIPT_SLICE_STATS.stepCapped', ctx) };
}

const on = run(true), off = run(false), st = stale();
const offMax = Math.max(off.boot.max, off.hourly.max), barMs = Math.max(LIMIT, Math.round(FRAC * offMax * 10) / 10);
const under = ms => ms < LIMIT || ms < FRAC * offMax;
console.log('HOST YARDSTICK: the longest unsliced control call here ' + offMax + ' ms -> a call passes under ' + barMs + ' ms (50 ms or ' + FRAC + ' x the control)');
console.log('MEASURED ON:  ' + JSON.stringify({ boot: on.boot, hourly: on.hourly, stats: on.stats }));
console.log('MEASURED OFF: ' + JSON.stringify({ boot: off.boot, hourly: off.hourly }));
console.log('MEASURED stale: ' + JSON.stringify(st));
ok(under(on.boot.max) && under(on.hourly.max), 'ON: 80,000 receipts expiring at once - no prune call holds the thread ' + barMs + ' ms (boot seed: longest ' + on.boot.max + ' ms over ' + on.boot.calls + ' calls; hourly safety net: ' + on.hourly.max + ' ms)');
ok(on.boot.total === 80000 && on.hourly.total === 80000, 'ON: every expired receipt went (' + on.boot.total + ' at boot, ' + on.hourly.total + ' at the hourly pass)');
ok(on.leftBoot.length === 20000 && on.leftBoot.every(k => k[0] === 'q') && on.leftHourly.length === 20000 && on.leftHourly.every(k => k[0] === 's'), 'ON: the 20,000 young fights stay both times');
ok(on.touched.size === 4000, 'ON: each owner of a dropped receipt is marked for saving (' + on.touched.size + ' players)');
ok(JSON.stringify(on.leftBoot.slice().sort()) === JSON.stringify(off.leftBoot.slice().sort()) && JSON.stringify(on.leftHourly.slice().sort()) === JSON.stringify(off.leftHourly.slice().sort()) && off.boot.total === 80000 && off.hourly.total === 80000, 'ON and RECEIPT_SLICE=0 leave exactly the same receipts');
ok(on.stats && on.stats.seeds >= 2 && on.stats.seedCalls >= 2 * Math.ceil(100000 / 8000), 'ON: the seeds ran a slice a call (' + JSON.stringify(on.stats) + ')');
ok(under(st.max) && st.capped > 0 && st.dropped === 2000, 'ON: 60,000 stale queue entries in front - a call stops at its step cap (' + st.capped + ' capped calls, longest ' + st.max + ' ms), the 2,000 expired behind them still go in ' + st.calls + ' calls');
ok(Math.max(off.boot.max, off.hourly.max) > Math.max(on.boot.max, on.hourly.max), 'CONTROL RECEIPT_SLICE=0 (v1490): its seed walks and sorts all 100,000 receipts in one call - longest ' + Math.max(off.boot.max, off.hourly.max) + ' ms (ON ' + Math.max(on.boot.max, on.hourly.max) + ' ms)');
ok((offMax < LIMIT || !under(offMax)) && !under(1462), 'the bar still catches an unsliced seed: its control ' + offMax + ' ms and the S2 drill 1,462 ms both fail it');
console.log('test_receipt_slice_1526: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
