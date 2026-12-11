'use strict';
/* v1522 THE CHECKPOINT THREAD (server/store-journal.js setOffload). Started by the store io worker; does one piece of checkpoint work at a
   time and answers {id, err, ms, at, gone}:
     {k:'shard', base, out, users:[[id, [patch text|null, ...]]], receipts:[[key, text|null]], fsync}  - base shard + its frozen patches
     {k:'piece', base|null, out, list:[patch text|null, ...], fsync}                                    - a shared piece + its patches
   The same functions and the same JSON.stringify as the step the io worker ran before (applyUnits / applyPiece), so the new base files
   are byte for byte what they were; only the thread differs. DB_CKPT_TEST_MS (tests only) holds each job that long - a slow disk. */
const wt = require('worker_threads'), fs = require('fs');
const J = require('./store-journal.js'), SAFE = require('./world-safety.js');
const HOLD = Math.max(0, +process.env.DB_CKPT_TEST_MS || 0);
const parse = x => x === null ? null : JSON.parse(x);
function run(job) {
  if (HOLD) { const until = Date.now() + HOLD; while (Date.now() < until) {} }
  if (job.k === 'shard') {
    const users = new Map(job.users.map(([id, l]) => [id, l.map(parse)])), receipts = new Map(job.receipts.map(([k, x]) => [k, parse(x)]));
    const shard = J.applyUnits(JSON.parse(fs.readFileSync(job.base, 'utf8')), users, receipts);
    fs.writeFileSync(job.out, JSON.stringify(shard)); if (job.fsync) SAFE.fsyncFile(job.out);
    return { gone: false }; }
  if (job.k === 'piece') {
    const base = job.base ? JSON.parse(fs.readFileSync(job.base, 'utf8')) : undefined, v = J.applyPiece(base, job.list.map(parse));
    if (v === undefined) return { gone: true };
    fs.writeFileSync(job.out, JSON.stringify(v)); if (job.fsync) SAFE.fsyncFile(job.out);
    return { gone: false }; }
  throw Error('unknown checkpoint job ' + job.k);
}
if (!wt.isMainThread && wt.workerData && wt.workerData.__storeCkpt) {
  wt.parentPort.on('message', m => { const at = Date.now(); let r = null, err = null;
    try { r = run(m.job); } catch (e) { err = { message: e.message, code: e.code || 'EIO' }; }
    wt.parentPort.postMessage(Object.assign({ id: m.id, err, ms: Date.now() - at, at }, r || {})); });
}
module.exports = { run };
