'use strict';
// v1526j BACKLOG_COMPACT_SLICED (drill v1526i: every unexplained ~1 s stop on S1/S2 was server/check-backlog.js compact() - the whole
// 100-155 MB backlog (45k-68k waiting recordings) built as one string on the main thread, 525 ms + 202 ms GC, at the same second as the
// backlog file's rename). The real module runs here with an io worker like the world store's (FIFO jobs in a worker thread):
//  1. 70,000 waiting recordings (~2.2 KB each, the drill's size) + 40,000 done ones in the file; one more done starts the compaction while
//     sign-ins keep adding and finishing checks every 20 ms: ON no main-thread stop reaches 50 ms (each slice at most ~20 ms); after a
//     restart the file gives exactly the waiting set the server had in memory, including what changed during the compaction.
//  2. a quiet compaction writes the same bytes ON as BACKLOG_COMPACT_SLICED=0.
//  CONTROL: BACKLOG_COMPACT_SLICED=0 (v1127) - one string, one long stop.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { Worker } = require('node:worker_threads');
const BL = require('../server/check-backlog.js');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL ' + m); } };
const WAITING = 70000, DONE = 40000, LIMIT = 50;   // 70k + 2 x 40k lines > 2 x 70k + 1,000: the next done compacts
const sleep = ms => new Promise(r => setTimeout(r, ms));
require('node:v8').setFlagsFromString('--expose-gc'); const gc = require('node:vm').runInNewContext('gc');   // a full GC before each measured part: the 70k loaded recordings' garbage is not what is measured

function ioWorker() {   // the world store's io contract: submit(ops) -> a promise, jobs run in order on another thread
  const w = new Worker(`const { parentPort } = require('worker_threads'), fs = require('fs');
    parentPort.on('message', ({ id, ops }) => { let err = null;
      try { for (const op of ops) { if (op.w !== undefined) fs.writeFileSync(op.w, op.s); else if (op.a !== undefined) fs.appendFileSync(op.a, op.s); else if (op.r !== undefined) fs.renameSync(op.r, op.to); } } catch (e) { err = e.message; }
      parentPort.postMessage({ id, err }); });`, { eval: true });
  let n = 0; const pend = new Map();
  w.on('message', ({ id, err }) => { const p = pend.get(id); pend.delete(id); if (err) p.rej(Error(err)); else p.res(); });
  return { async: true, submit: ops => new Promise((res, rej) => { const id = ++n; pend.set(id, { res, rej }); w.postMessage({ id, ops }); }), close: () => w.terminate() };
}
const pad = 'x'.repeat(1900);
const payload = i => ({ uid: 'u' + (i % 4000), t: 1797000000000 + i, seed: i * 7919 >>> 0, snaps: [{ k: 'vael', hp: 500 + (i % 300) }, { k: 'vireo', hp: 400 }], log: [[1, 'auto', -1, 1]], pad });
function seedFile(dir) {   // the backlog as the drill left it: 40,000 fights added and checked, 70,000 waiting
  const dbFile = path.join(dir, 'db.json'), cdir = dbFile + '.checks'; fs.mkdirSync(cdir, { recursive: true });
  const fd = fs.openSync(path.join(cdir, 'backlog.jsonl'), 'w'); let buf = '';
  const put = s => { buf += s; if (buf.length > (4 << 20)) { fs.writeSync(fd, buf); buf = ''; } };
  for (let i = 0; i < DONE; i++) put(JSON.stringify({ a: 'old' + i, p: payload(i) }) + '\n');
  for (let i = 0; i < WAITING; i++) put(JSON.stringify({ a: 'w' + i, p: payload(DONE + i) }) + '\n');
  for (let i = 0; i < DONE; i++) put(JSON.stringify({ d: 'old' + i }) + '\n');
  fs.writeSync(fd, buf); fs.closeSync(fd);
  return dbFile;
}
function lagMonitor() {   // the longest gap between 5 ms ticks = the longest main-thread stop
  let last = Date.now(), max = 0; const t = setInterval(() => { const now = Date.now(), g = now - last - 5; if (g > max) max = g; last = now; }, 5);
  return () => { clearInterval(t); return max; };
}
const snapshot = B => { const m = new Map(); for (const k of B.keys()) m.set(k, JSON.stringify(B.get(k))); return m; };
const sameMap = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

async function busy(sliced) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-blc-')), dbFile = seedFile(dir), io = ioWorker();
  const B = BL.create(dbFile, { io, sliced });
  gc(); gc(); await sleep(200);
  const stop = lagMonitor(); let n = 0, live = true;
  const traffic = (async () => { while (live) { for (let j = 0; j < 20; j++) { B.add('new' + n, payload(500000 + n)); if (n % 2) B.done('w' + n); n++; } await sleep(20); } })();
  const t0 = Date.now(); B.done('w0');   // past 2 x waiting + 1,000 lines: the compaction starts here
  await B.compact();   // ON: the running one; OFF: already done (the call starts a second, quiet one - harmless)
  const wall = Date.now() - t0; await sleep(100); live = false; await traffic; await sleep(100);
  const maxLag = stop();
  for (let j = 0; j < 5; j++) { B.add('after' + j, payload(900000 + j)); B.done('w' + (60000 + j)); }   // lines after it, in the new file
  await io.submit([]); const mem = snapshot(B), stats = Object.assign({}, B.stats);
  await io.close();
  const R = BL.create(dbFile, {}); const disk = snapshot(R);
  fs.rmSync(dir, { recursive: true, force: true });
  return { maxLag, wall, changed: n, waiting: mem.size, same: sameMap(mem, disk), stats };
}
async function quiet(sliced) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-blq-')), dbFile = seedFile(dir), io = ioWorker();
  const B = BL.create(dbFile, { io, sliced });
  await B.compact(); await io.submit([]); await io.close();   // OFF queues its write without waiting: an empty job behind it = on disk
  const buf = fs.readFileSync(path.join(dbFile + '.checks', 'backlog.jsonl')); fs.rmSync(dir, { recursive: true, force: true });
  return buf;
}

(async () => {
  const on = await busy(true), off = await busy(false);
  console.log('MEASURED ON:  ' + JSON.stringify(on));
  console.log('MEASURED OFF: ' + JSON.stringify(off));
  ok(on.maxLag < LIMIT && on.stats.maxSliceMs <= 20, 'ON: compacting ' + WAITING + ' waiting recordings (~' + Math.round(WAITING * 2.2 / 1024) + ' MB) while checks keep arriving and finishing - longest main-thread stop ' + on.maxLag + ' ms, longest slice ' + on.stats.maxSliceMs + ' ms (' + on.stats.slices + ' slices, ' + on.wall + ' ms in all)');
  ok(on.stats.sliced >= 1 && on.stats.compactions >= 1 && on.stats.compactErrors === 0, 'ON: the sliced compaction finished (' + on.stats.compactions + ' done, 0 errors)');
  ok(on.same && on.changed > 0, 'ON: after a restart the file gives exactly the waiting set the server held (' + on.waiting + ' waiting, ' + on.changed + ' added during the compaction, half of them finished)');
  ok(off.same, 'CONTROL BACKLOG_COMPACT_SLICED=0 gives the same waiting set after a restart (' + off.waiting + ')');
  const qa = await quiet(true), qb = await quiet(false);
  ok(qa.length > 0 && qa.equals(qb), 'a quiet compaction writes the same bytes ON and OFF (' + qa.length + ' bytes)');
  ok(off.maxLag > on.maxLag && off.maxLag >= LIMIT, 'CONTROL BACKLOG_COMPACT_SLICED=0 (v1127): the whole file as one string stops the main thread ' + off.maxLag + ' ms (ON ' + on.maxLag + ' ms)');
  console.log('test_backlog_compact_1526: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
