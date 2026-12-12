'use strict';
/* v1128 SAVE I/O OFF THE MAIN THREAD (S1 copy run 12 Oct 2026: player-shard saves were 40-45% of the main thread, written with
   writeFileSync / renameSync / unlinkSync; with the SSD shared by the sims container one save blocked the whole server 7.5-8.1 s
   and unlink alone was 34% of the main thread in the war).

   One dedicated worker thread owns every file operation of a world save. The main thread still decides WHAT to write (it
   stringifies the changed units - the bytes are fixed at that moment, so later changes cannot leak into a save) and hands the job
   over; the worker writes the files, writes the manifest temp file and renames it over the world file - the same temp + rename
   commit as before, in the same order, so a crash at any point still leaves the previous manifest naming only complete files.
   The reply of every action in the save is held until the worker reports the rename done.

   Jobs run strictly in the order they were submitted (one FIFO, one thread). A job that fails removes the files it created and
   POISONS every job submitted after it until the main thread has seen the failure (a later save's manifest may name a file of the
   failed one): those fail too, the store's onFailure runs once, and the next save rewrites the world in full.

   Superseded files are unlinked lazily, in batches, when the queue is idle (a crash leaves them as orphans the boot sweep removes,
   exactly as a crash between a rename and its unlinks always did).

   A synchronous save (boot, exit, timers outside a request) submits its job and waits for it with Atomics.wait - every job before
   it is on disk first, so the order of commits never changes.

   DB_STORE_IO=sync keeps every file operation on the main thread (the v1127 behaviour). */
const fs = require('fs'), path = require('path');
const wt = require('worker_threads');
const SAFE = require('./world-safety.js');   // v1183: durable saves (flushBatch / fsyncDir)
/* v1519: this thread's heap, sent with every answer (save-stats store.io.workerHeap). v1521: + afterGc = the heap right after the last
   full collection (the real low point; 'used' also counts garbage not collected yet), and its lowest / highest since boot */
const gcSeen = { last: null, min: null, max: null, n: 0, ms: 0, all: 0 };   // v1522: ms / all = time and count of every collection (any kind)
if (!wt.isMainThread) { try { const { PerformanceObserver, constants } = require('perf_hooks');
  new PerformanceObserver(list => { for (const e of list.getEntries()) { const k = e.detail ? e.detail.kind : e.kind; gcSeen.ms += e.duration || 0; gcSeen.all++; if (k !== constants.NODE_PERFORMANCE_GC_MAJOR) continue;
    const u = require('v8').getHeapStatistics().used_heap_size; gcSeen.last = u; gcSeen.n++; if (gcSeen.min === null || u < gcSeen.min) gcSeen.min = u; if (gcSeen.max === null || u > gcSeen.max) gcSeen.max = u; } }).observe({ entryTypes: ['gc'] }); } catch (e) {} }
const wheap = () => { try { const h = require('v8').getHeapStatistics(); return { used: h.used_heap_size, total: h.total_heap_size, afterGc: gcSeen.last, afterGcMin: gcSeen.min, afterGcMax: gcSeen.max, majorGcs: gcSeen.n }; } catch (e) { return null; } };

/* one job: ops run in order; on failure every file the job created is removed */
/* v1522 JOB TIMING (test 1e siege 08:02: one io job took ~7 s and every saving route waited; not a checkpoint step): each op's time by kind
   (journal op j:<kind>, or the file op w / a / r / flush / u / ...) is added up in ctx.opMs - the pump turns it into a per-job breakdown */
const opKind = op => op.j !== undefined ? 'j:' + op.j : op.w !== undefined ? 'w' : op.a !== undefined ? 'a' : op.r !== undefined ? 'r' : op.flush !== undefined ? 'flush' : op.fsyncDir !== undefined ? 'fsyncDir' : op.u !== undefined ? 'u' : op.sweep !== undefined ? 'sweep' : op.link !== undefined ? 'link' : 'mk';
function runOps(ops, ctx) {
  const created = [];
  try {
    for (const op of ops) {
      const _t = ctx && ctx.opMs ? performance.now() : 0;
      try { runOp(op, ctx, created); } finally { if (_t) { const k = opKind(op); ctx.opMs[k] = (ctx.opMs[k] || 0) + (performance.now() - _t); } }
    }
    return null;
  } catch (e) {
    for (const f of created) { try { fs.unlinkSync(f); } catch (e2) {} }
    return e;
  }
}
function runOp(op, ctx, created) {
    {
      if (op.j !== undefined) { runJournal(op, ctx); return; }   // v1128: the journal layout's engine (server/store-journal.js)
      if (op.w !== undefined) { fs.writeFileSync(op.w, op.s); created.push(op.w); }
      else if (op.a !== undefined) fs.appendFileSync(op.a, op.s);
      else if (op.r !== undefined) { if (global.__ewStoreReplaced && global.__ewStoreReplaced()) { const e = Error('world store: this io worker was replaced - not committing'); e.code = 'EREPLACED'; throw e; }
        fs.renameSync(op.r, op.to); const i = created.indexOf(op.r); if (i >= 0) created.splice(i, 1); }
      else if (op.mk !== undefined && op.link === undefined) fs.mkdirSync(op.mk, { recursive: true });
      // v1183 (world-load guard): {link, to, mk} = a hard-link copy of the new manifest in <DB_FILE>.m for `recover` (best effort);
      // {flush, files, dirs} = every new file of this save on the disk before the swap - ONE syncfs (an fsync per file where `sync -f`
      // is missing); a failed flush fails the save. {fsyncDir} = the swap itself is flushed.
      else if (op.link !== undefined) { try { fs.mkdirSync(op.mk, { recursive: true }); try { fs.unlinkSync(op.to); } catch (e) {} fs.linkSync(op.link, op.to); created.push(op.to); } catch (e) {} }
      else if (op.flush !== undefined) { const t0 = Date.now(); SAFE.flushBatch(op.files || [], op.dirs || [], op.flush); if (ctx && ctx.stats) ctx.stats.lastSyncMs = Date.now() - t0; }
      else if (op.fsyncDir !== undefined) SAFE.fsyncDir(op.fsyncDir);
      else if (op.u !== undefined) { try { fs.unlinkSync(op.u); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
      else if (op.sweep !== undefined) {   // remove every file matching rx that keep does not name (orphans after a failed save)
        const keep = new Set(op.keep), rx = new RegExp(op.rx); let files = []; try { files = fs.readdirSync(op.sweep); } catch (e) {}
        for (const f of files) if (rx.test(f) && !keep.has(f)) { try { fs.unlinkSync(path.join(op.sweep, f)); } catch (e) {} }
      }
    }
}

/* journal ops: {j:'init', m, cfg} | {j:'rec', units, pieces, core} | {j:'full', shards, pieces, core}. ctx.engine is this thread's engine. */
function runJournal(op, ctx) {
  if (op.j === 'init') { ctx.engine = require('./store-journal.js').createEngine(Object.assign({}, op.cfg, { shardOf: id => require('./store-journal.js').shardOfN(id, op.cfg.shards) })); ctx.engine.init(op.m); if (ctx.onEngine) ctx.onEngine(ctx.engine); return; }
  if (!ctx.engine) { const e = Error('world store: journal engine not started'); e.code = 'EJOURNAL'; throw e; }
  if (op.j === 'rec') ctx.engine.record(op.units, op.receipts, op.pieces, op.core, op.during ? { pre: op.pre || [] } : null);   // v1526c: during = a named save past an open scan
  else if (op.j === 'full') ctx.engine.full(op.shards, op.pieces, op.core, op.sweep);
  else if (op.j === 'spart') ctx.engine.scanPart(op.units, op.receipts);   // v1516: a whole-world scan, in parts (server/store-journal.js)
  else if (op.j === 'scommit') ctx.engine.scanCommit(op.pieces, op.core);
  else if (op.j === 'sabort') ctx.engine.scanAbort();
  else if (op.j === 'gc') { if (typeof global.gc === 'function') global.gc(); }   // v1519: tests/benches measure the io worker's heap after a collection (node --expose-gc)
  else if (op.j === 'fstart') ctx.engine.fullStart();   // v1516: a full save, in parts
  else if (op.j === 'fpart') ctx.engine.fullPart(op.users, op.recs);
  if (ctx.sync) { if (ctx.engine.due()) ctx.engine.settle(); else ctx.engine.unlinkSome(1 << 30); }   // DB_STORE_IO=sync / tools: a due checkpoint runs to its end here
}

if (!wt.isMainThread && wt.workerData && wt.workerData.__storeIo) {
  /* ---------------- the worker ---------------- */
  const { ctl: ctlBuf, port } = wt.workerData; const ctl = new Int32Array(ctlBuf);
  /* v1185: the main thread replaced this worker (no answer for 5 minutes, e.g. stuck in a flush on a hung disk) and carries on with a
     full save of its own: a world-file swap this worker had in hand must not land after it - checked right before every swap */
  global.__ewStoreReplaced = () => ctl.length > 2 && Atomics.load(ctl, 2) === 1;
  const queue = []; let lazy = [], scheduled = false, poisonedUpTo = -1; const ctx = { engine: null, sync: false, opMs: {} };
  /* v1522 JOB TIMING: per group of jobs, where its time went - ops by kind (ctx.opMs), inside a journal append the line build / append /
     fsync (engine stats.lineMs) and the save diff (diffMs), garbage collection on this thread (any kind), the time it queued here first.
     A group of 200 ms or more (or queued 200 ms or more) is kept (journal.jobSlow, the last 8), the slowest ever (journal.jobMax) and the
     longest queued (journal.jobWaitMax) - save-stats store.io.journal. */
  const jtSnap = () => { const S = ctx.engine && ctx.engine.stats; return { op: Object.assign({}, ctx.opMs), line: S && S.lineMs ? Object.assign({}, S.lineMs) : null, diff: S ? S.diffMs || 0 : 0, gc: gcSeen.ms, gcN: gcSeen.all }; };
  const r1 = x => Math.round(x * 10) / 10;
  function jtNote(t0, a, group) { const S = ctx.engine && ctx.engine.stats; if (!S || !S.jobSlow) return; const ms = Date.now() - t0;
    const wait = group[0].sentAt ? t0 - group[0].sentAt : 0;
    if (ms < 200 && wait < 200 && S.jobMax && ms <= S.jobMax.ms && S.jobWaitMax && wait <= S.jobWaitMax.wait) return;
    const b = jtSnap(), ops = {}; for (const k of Object.keys(b.op)) { const d = b.op[k] - (a.op[k] || 0); if (d >= 1) ops[k] = r1(d); }
    const e = { at: t0, ms, group: group.length, wait: group[0].sentAt ? t0 - group[0].sentAt : null, recv: group[0].recvAt && group[0].sentAt ? group[0].recvAt - group[0].sentAt : null, ops, diff: r1(b.diff - a.diff), gc: r1(b.gc - a.gc), gcs: b.gcN - a.gcN,
      units: group.reduce((n, j) => n + j.ops.reduce((m, op) => m + (op.units ? op.units.length : 0), 0), 0) };
    if (b.line && a.line) { e.build = r1(b.line.build - a.line.build); e.write = r1(b.line.write - a.line.write); e.sync = r1(b.line.sync - a.line.sync); }
    if (ms >= 200 || wait >= 200) { S.jobSlow.push(e); if (S.jobSlow.length > 8) S.jobSlow.shift(); }
    if (!S.jobMax || ms > S.jobMax.ms) S.jobMax = e;
    if (!S.jobWaitMax || wait > S.jobWaitMax.wait) S.jobWaitMax = e; }
  /* v1522: checkpoint shards / pieces run on their own thread (server/store-ckpt.js) - a save never waits behind one. DB_CKPT_OFFLOAD=0 = off
     (every step on this thread, as v1521). If that thread dies, the step in hand fails (the checkpoint is retried) and steps run here again. */
  if (process.env.DB_CKPT_OFFLOAD !== '0') ctx.onEngine = engine => {
    let helper = null, seq = 0; const waiting = new Map();
    const lost = e => { helper = null; ctx.offloaded = false; engine.setOffload(null); for (const cb of waiting.values()) { try { cb({ message: 'checkpoint thread lost: ' + (e && e.message), code: 'ECKPT' }); } catch (e2) {} } waiting.clear(); kick(); };
    const start = () => { try { const w = new wt.Worker(path.join(__dirname, 'store-ckpt.js'), { workerData: { __storeCkpt: true } });
        w.on('message', m => { const cb = waiting.get(m.id); waiting.delete(m.id); if (cb) { try { cb(m.err, m); } catch (e) { console.error('world store checkpoint: ' + e.message); } } kick(); });
        w.on('error', lost); w.on('exit', c => { if (helper === w) lost(Error('exit ' + c)); }); if (w.unref) w.unref(); return w; } catch (e) { return null; } };
    helper = start(); if (!helper) return; ctx.offloaded = true;
    engine.setOffload((job, cb) => { if (!helper) throw Error('checkpoint thread lost'); const id = ++seq; waiting.set(id, cb); helper.postMessage({ id, job }); });
  };
  let lastStepAt = 0; const CKPT_STEP_GAP_MS = Math.max(0, +process.env.DB_CKPT_STEP_GAP_MS || 100);
  /* v1522: with the checkpoint thread a step on this thread only hands a shard over (or commits), so it is not held back by the gap -
     the gap paced steps that ran here, between saves (DB_CKPT_OFFLOAD=0 = paced as before) */
  const gapOk = () => !!ctx.offloaded || Date.now() - lastStepAt >= CKPT_STEP_GAP_MS;
  const ckptStep = () => { if (ctx.engine && ctx.engine.busy) { lastStepAt = Date.now(); try { ctx.engine.step(); } catch (e) { console.error('world store checkpoint: ' + e.message); } } };
  const LAZY_BATCH = 64;
  let lastJobAt = 0, lastSeedAt = 0, seedTimer = null; const SEED_QUIET_MS = Math.max(0, +(process.env.DB_STORE_SEED_QUIET_MS || 50)), SEED_EVERY_MS = Math.max(10, +process.env.DB_STORE_SEED_EVERY_MS || 250);
  let drainHeldAt = 0; const DRAIN_HOLD_MS = 120000;
  /* v1522 (Ember's SAVE WORKER 7S, 11 Dec: io.maxMs was one pump iteration - up to 256 queued saves + their one fsync, every reply held to the
     end): a group stops taking more saves once DB_GROUP_BUDGET_MS (100 ms) of work is done; the rest stay first in the queue and go in the
     next group, so replies flow out in smaller groups (each group still makes its saves durable with one fsync before answering).
     0 = no budget (v1521). drainMs: a flush()'s unlinks. */
  const GROUP_BUDGET_MS = Math.max(0, process.env.DB_GROUP_BUDGET_MS === undefined ? 100 : +process.env.DB_GROUP_BUDGET_MS || 0), GSTATS = { cut: 0, maxCutLeft: 0, drainMs: 0, maxDrainMs: 0 };
  const kick = () => { if (!scheduled) { scheduled = true; setImmediate(pump); } };
  function pump() {
    scheduled = false; let did = false;
    /* v1522: flush() (tests, exit) answers only once a running checkpoint has committed and its superseded files are gone - a reader right
       after flush() must never meet a checkpoint swapping the shards under it (an old manifest naming a base file just removed). The
       checkpoint thread made this window wider; it was always there. Held at most DRAIN_HOLD_MS. */
    if (queue.length && queue[0].drain && ctx.engine && !ctx.sync && ctx.engine.busy) {
      if (!drainHeldAt) drainHeldAt = Date.now();
      if (Date.now() - drainHeldAt < DRAIN_HOLD_MS) { ckptStep(); Atomics.add(ctl, 1, ctx.engine.unlinkSome(32)); if (!ctx.engine.waiting) kick(); return; }
    }
    if (queue.length && queue[0].drain) { drainHeldAt = 0; if (ctx.engine && ctx.engine.unlinkSome) Atomics.add(ctl, 1, ctx.engine.unlinkSome(1 << 30)); }
    while (queue.length) { did = true;
      /* v1490 GROUP COMMIT (server/store-journal.js syncNow): the journal-only saves already waiting are appended together and made
         durable by ONE fsync before any of them is answered (each used to pay its own fsync - 2-2.5 s queues on a busy shared SSD) */
      const recOnly = j => !!(ctx.engine && ctx.engine.deferSync && !j.drain && j.ops.length && j.ops.every(op => op.j === 'rec'));
      lastJobAt = Date.now();
      const group = [queue.shift()];
      if (recOnly(group[0])) while (queue.length && group.length < 256 && recOnly(queue[0])) group.push(queue.shift());
      let multi = group.length > 1; const res = [], t0 = Date.now(), jt0 = jtSnap();
      if (multi) ctx.engine.deferSync(true);
      try {
        for (let gi = 0; gi < group.length; gi++) { const j = group[gi]; let err = null;
          if (j.epoch <= poisonedUpTo) err = { message: 'an earlier save failed', code: 'SAVE_POISONED' };
          else { const e = runOps(j.ops, ctx); if (e) { err = { message: e.message, code: e.code || 'EIO' }; poisonedUpTo = j.epoch; } }
          res.push({ j, err });
          if (GROUP_BUDGET_MS && gi < group.length - 1 && Date.now() - t0 >= GROUP_BUDGET_MS) {   // the budget is spent: the rest go next, in order
            const left = group.splice(gi + 1); queue.unshift(...left); GSTATS.cut++; if (left.length > GSTATS.maxCutLeft) GSTATS.maxCutLeft = left.length; break; } }
      } finally { if (multi) ctx.engine.deferSync(false); }
      if (multi) { try { ctx.engine.syncNow(); } catch (e) {   // not durable: every save of the group fails (the store is broken - the next save is full)
        for (const r of res) { if (!r.err) r.err = { message: e.message, code: e.code || 'EIO' }; if (r.j.epoch > poisonedUpTo) poisonedUpTo = r.j.epoch; } } }
      try { jtNote(t0, jt0, group); } catch (e) {}
      for (const { j, err } of res) {
        if (!err && j.lazy) for (const f of j.lazy) lazy.push(f);
        if (j.drain && lazy.length) { const td = Date.now(); for (const f of lazy) { try { fs.unlinkSync(f); } catch (e) {} } Atomics.add(ctl, 1, lazy.length); lazy = []; const dm = Date.now() - td; GSTATS.drainMs += dm; if (dm > GSTATS.maxDrainMs) GSTATS.maxDrainMs = dm; }   // flush(): superseded files too
        port.postMessage({ seq: j.seq, err, ms: Date.now() - t0, lazy: lazy.length, group: group.length, heap: wheap(), journal: ctx.engine ? (ctx.engine.memInfo && ctx.engine.memInfo(), Object.assign({ gen: ctx.engine.gen, groups: GSTATS, groupBudgetMs: GROUP_BUDGET_MS }, ctx.engine.stats)) : undefined });
        Atomics.store(ctl, 0, j.seq); Atomics.notify(ctl, 0);
      }
      /* v1490 SAVES FIRST (S1 copy soak 4 Dec 2026, 2,000 players, quiet disk: a step after every save halved this worker's save rate while
         a checkpoint ran - ~500 shard steps of ~20 ms - and campaign start/resolve waited 1.5-5 s every ~4 min). After saves, a step runs
         only if none ran in the last CKPT_STEP_GAP_MS (a checkpoint still ends while saves never stop); with no save waiting, it steps freely. */
      if (gapOk()) ckptStep();
    }
    if (ctx.engine && ((ctx.engine.busy && !ctx.engine.waiting) || ctx.engine.lazyCount)) { if (!did || gapOk()) ckptStep(); Atomics.add(ctl, 1, ctx.engine.unlinkSome(32)); kick(); }   // v1522: while the checkpoint thread works, its answer wakes this loop
    else if (ctx.engine && ctx.engine.seeding && !queue.length && !ctx.engine.busy) {   // v1516: signatures of the players on disk, one short slice (DB_STORE_SEED_STEP_MS) at a time:
      const now = Date.now(), wait = Math.min(SEED_QUIET_MS - (now - lastJobAt), SEED_EVERY_MS - (now - lastSeedAt));   // once no save came for SEED_QUIET_MS, or at least every SEED_EVERY_MS under a steady stream
      if (wait <= 0) { lastSeedAt = now; try { ctx.engine.seedStep(); } catch (e) {} kick(); }
      else if (!seedTimer) { seedTimer = setTimeout(() => { seedTimer = null; kick(); }, wait + 1); if (seedTimer.unref) seedTimer.unref(); } }
    if (lazy.length) {   // idle: remove superseded files a batch at a time - a new job always goes first
      const batch = lazy.splice(0, lazy.length > 16 * LAZY_BATCH ? 4 * LAZY_BATCH : LAZY_BATCH);
      for (const f of batch) { try { fs.unlinkSync(f); } catch (e) {} }
      Atomics.add(ctl, 1, batch.length);
      kick();
    }
  }
  port.on('message', m => { if (m && m.job) { m.job.recvAt = Date.now(); queue.push(m.job); kick(); } });
} else {
  module.exports = { create, runOps };
}

/* ---------------- the main-thread side ----------------
   create({mode:'worker'|'sync', onFailure}) -> { submit(ops, lazy) -> Promise, submitSync(ops, lazy) (throws), async, pending, stats }
   ops: [{w:path,s:string} | {a:path,s} | {r:tmp,to:path} | {mk:dir} | {u:path} | {sweep:dir,keep:[names],rx:'regex'}]
   lazy: paths to unlink once the job has committed, when the queue is idle */
function create(opts) {
  opts = opts || {};
  const stats = { mode: 'sync', jobs: 0, failed: 0, poisoned: 0, inFlight: 0, maxInFlight: 0, lastMs: 0, maxMs: 0, totalMs: 0, lazyQueued: 0, unlinked: 0,
    syncWaits: 0, syncWaitMs: 0, maxSyncWaitMs: 0, workerErrors: 0 };
  let worker = null, port = null, ctl = null, seq = 0, epoch = 0; const ctx = { engine: null, sync: true };
  const waiting = new Map();   // seq -> {resolve, reject, epoch, sync, err, done}
  const onFailure = opts.onFailure || (() => {}), onWorkerLost = opts.onWorkerLost || (() => {});
  const timeIt = ms => { stats.lastMs = ms; stats.totalMs += ms; if (ms > stats.maxMs) stats.maxMs = ms; };
  function syncRun(ops, lazy) {
    const t0 = Date.now(), e = runOps(ops, ctx); stats.jobs++; timeIt(Date.now() - t0); if (ctx.engine) stats.journal = ctx.engine.stats;
    if (e) { stats.failed++; throw e; }
    if (lazy) for (const f of lazy) { try { fs.unlinkSync(f); stats.unlinked++; } catch (e2) {} }
  }
  function settle(w, e) {
    if (e) { if (e.code === 'SAVE_POISONED') stats.poisoned++; else stats.failed++;
      if (w.epoch === epoch) { epoch++; try { onFailure(e); } catch (e2) { console.error('store io: failure handler: ' + e2.message); } } }   // jobs posted from now on are a new epoch
    w.done = true; w.err = e || null;
    if (w.sync) return;
    if (e) w.reject(e); else w.resolve();
  }
  function handle(m) {
    const w = waiting.get(m.seq); if (!w) return; waiting.delete(m.seq);
    stats.inFlight = waiting.size; timeIt(m.ms); stats.lazyQueued = m.lazy; stats.unlinked = Atomics.load(ctl, 1); if (m.heap) stats.workerHeap = m.heap; if (m.journal) stats.journal = m.journal;
    if (m.group > 1) { stats.grouped = (stats.grouped || 0) + 1; if (m.group > (stats.maxGroup || 0)) stats.maxGroup = m.group; }   // v1490 group commit: saves answered by a shared fsync
    let e = null; if (m.err) { e = Error('world save: ' + m.err.message); e.code = m.err.code; }
    settle(w, e);
  }
  function failAll(why) {   // the worker is gone: every waiting job failed; later saves run on this thread
    if (worker) { try { Atomics.store(ctl, 2, 1); } catch (e) {}   // v1185: a worker that is only stuck (a hung disk under a flush) must never commit later
      const w = worker; worker = null; stats.mode = 'sync'; stats.workerErrors++; try { w.terminate(); } catch (e) {} try { onWorkerLost(); } catch (e) {} }
    const e = Error('world save: the store io worker stopped (' + why + ')'); e.code = 'EIO';
    const ws = [...waiting.values()]; waiting.clear(); stats.inFlight = 0;
    for (const w of ws) settle(w, e);
  }
  if (opts.mode === 'worker') {
    try {
      const sab = new SharedArrayBuffer(12); ctl = new Int32Array(sab);   // [0] last job done, [1] files unlinked, [2] v1185: this worker was replaced
      const ch = new wt.MessageChannel(); port = ch.port1;
      worker = new wt.Worker(__filename, { workerData: { __storeIo: true, ctl: sab, port: ch.port2 }, transferList: [ch.port2] });
      worker.unref(); port.unref();
      port.on('message', handle);
      worker.on('error', e => { console.error('store io worker error: ' + (e && e.message)); failAll(e && e.message); });
      worker.on('exit', c => { if (worker) failAll('exit ' + c); });
      stats.mode = 'worker';
    } catch (e) { console.error('store io: no worker (' + e.message + ') - saves stay on the main thread'); worker = null; }
  }
  function post(ops, lazy, rec, drain) {
    const s = ++seq; rec.epoch = epoch; waiting.set(s, rec); stats.jobs++;
    stats.inFlight = waiting.size; if (waiting.size > stats.maxInFlight) stats.maxInFlight = waiting.size;
    port.postMessage({ job: { seq: s, epoch, ops, lazy: lazy || null, drain: !!drain, sentAt: Date.now() } });
    return s;
  }
  // resolves when the job's last op is done; rejects with the job's (or an earlier job's) failure
  function submit(ops, lazy) {
    if (!worker) { try { syncRun(ops, lazy); return Promise.resolve(); } catch (e) { return Promise.reject(e); } }
    let rec; const p = new Promise((resolve, reject) => { rec = { resolve, reject }; });
    post(ops, lazy, rec); return p;
  }
  // every job submitted before it, then this one, are done when it returns; throws on failure
  function submitSync(ops, lazy, drain) {
    if (!worker) return syncRun(ops, lazy);
    const t0 = Date.now(), rec = { sync: true, done: false, err: null }, s = post(ops, lazy, rec, drain);
    stats.syncWaits++;
    for (let spins = 0; ; spins++) {
      const done = Atomics.load(ctl, 0);
      if (done >= s || !worker) break;
      if (Atomics.wait(ctl, 0, done, 60000) === 'timed-out' && spins > 4) break;   // 5 minutes without an answer: the worker is stuck
    }
    let m; while (worker && (m = wt.receiveMessageOnPort(port))) handle(m.message);   // every result up to ours, in order
    if (!rec.done) failAll('no answer');
    const ms = Date.now() - t0; stats.syncWaitMs += ms; if (ms > stats.maxSyncWaitMs) stats.maxSyncWaitMs = ms;
    if (rec.err) throw rec.err;
  }
  return {
    get async() { return !!worker; }, get pending() { return waiting.size; }, stats,
    submit, submitSync,
    flush() { submitSync([], null, true); },   // wait for every job and remove every superseded file (tests, exit)
    lose(why) { failAll(why || 'stopped by hand'); },   // as if the worker had died (tests): waiting jobs fail, later ones run on this thread
    close() { if (worker) { const w = worker; worker = null; stats.mode = 'sync'; w.terminate(); } },
    heap() { return worker && typeof worker.getHeapStatistics === 'function' ? worker.getHeapStatistics() : Promise.resolve(stats.workerHeap ? { used_heap_size: stats.workerHeap.used, total_heap_size: stats.workerHeap.total } : null); },   // Node 20 (no Worker.getHeapStatistics): the heap the worker sent with its last answer   // v1519: the io worker's own heap (not in the main thread's heapUsed)
  };
}
