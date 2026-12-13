'use strict';
/* v1127 CHECK BACKLOG OUTSIDE THE PLAYER SHARDS (S1 copy run 11 Oct 2026: a fight waiting for its check kept its recording - frozen
   snapshots + the input log, ~3.6 KB - on the player's receipt, up to 40 per player; the world grew from 51 MB to 156 MB in one run
   and every save of that player rewrote them).

   The recordings waiting for a check live in an append-only file beside the world: <DB_FILE>.checks/backlog.jsonl.
     {"a":key,"p":payload}   a check is waiting (written - synchronously - BEFORE the resolve's save, so an acknowledged fight always
                             has its recording on disk; a crash between the two leaves an orphan the boot scan drops)
     {"d":key}               its check is done (accepted or flagged - a flagged fight's recording moves onto its receipt)
   The file is compacted (rewritten with only the waiting entries, temp + rename) when done lines outnumber waiting ones. A torn last
   line (a crash mid-append) is ignored. The world saves never carry these recordings. */
const fs = require('fs'), path = require('path');

function create(dbFile, opts) {
  opts = opts || {};
  const dir = dbFile + '.checks', file = path.join(dir, 'backlog.jsonl');
  const live = new Map(); let lines = 0;
  const stats = { waiting: 0, added: 0, done: 0, compactions: 0, bytes: 0, tornLines: 0, sliced: 0, slices: 0, maxSliceMs: 0, lastCompactMs: 0, lastCompactWaiting: 0, compactErrors: 0 };
  /* v1526j BACKLOG_COMPACT_SLICED (drill v1526i: S1/S2's ~1 s stops were compact() - the whole 100-155 MB file (45k-68k waiting
     recordings) built as ONE string on the main thread, 525 ms + 202 ms GC, then copied to the io worker). Now the new file is written in
     slices: the waiting entries are snapshotted, each slice stringifies entries for at most sliceMs (8 ms) or 1 MB and appends them to
     the temp file (on the io queue, waiting for each write - backpressure), the next slice runs on a later turn; lines appended while it
     runs are kept and written after the snapshot, then temp -> file. Replaying the new file gives the same waiting set; with no appends
     meanwhile the file is byte for byte the old compaction's. A crash or failed write mid-way leaves the old file whole (temp unused).
     BACKLOG_COMPACT_SLICED=0 = v1127 (one string). */
  const SLICED = opts.sliced !== undefined ? !!opts.sliced : process.env.BACKLOG_COMPACT_SLICED !== '0', SLICE_MS = opts.sliceMs || 8, SLICE_BYTES = opts.sliceBytes || (1 << 20);
  let cur = null;   // the running sliced compaction: { during: [lines appended since it began], p }
  try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
  try {
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) { if (!l) continue; let o; try { o = JSON.parse(l); } catch (e) { stats.tornLines++; continue; }
      lines++; if (o && typeof o.a === 'string') live.set(o.a, o.p); else if (o && typeof o.d === 'string') live.delete(o.d); }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  stats.waiting = live.size;
  /* v1128: with opts.io (the world store's io queue) the appends and the compaction are jobs on the store io worker - FIFO with the
     world saves, so an 'a' line is on disk before the save that acknowledges its fight (a failed append fails that save too) */
  const io = opts.io && opts.io.async ? opts.io : null;
  const ioErr = e => console.error('check backlog: ' + e.message);
  function append(o) { const s = JSON.stringify(o) + '\n'; if (cur) cur.during.push(s); if (io) io.submit([{ a: file, s }]).catch(ioErr); else fs.appendFileSync(file, s); lines++; stats.bytes += s.length; }
  function compactSliced() {
    if (cur) return cur.p;
    const tmp = file + '.tmp', t0 = Date.now(), snap = Array.from(live);
    const me = cur = { during: [], p: null }; stats.sliced++;
    const write = op => io ? io.submit([op]) : (op.w !== undefined ? fs.writeFileSync(op.w, op.s) : fs.appendFileSync(op.a, op.s));
    const turn = () => new Promise(r => setImmediate(r));
    me.p = (async () => {
      let i = 0, first = true, bytes = 0;
      try {
        do {
          const ts = Date.now(); let s = '';
          while (i < snap.length) { const [a, p] = snap[i++]; s += JSON.stringify({ a, p }) + '\n'; if (s.length >= SLICE_BYTES || Date.now() - ts >= SLICE_MS) break; }
          const ms = Date.now() - ts; stats.slices++; if (ms > stats.maxSliceMs) stats.maxSliceMs = ms;
          await write(first ? { w: tmp, s } : { a: tmp, s }); first = false; bytes += s.length;
          if (i < snap.length) await turn();
        } while (i < snap.length);
        const tail = me.during.join('');   // taken in the same turn as the rename is queued: every later append goes to the new file
        if (io) await io.submit([{ a: tmp, s: tail }, { r: tmp, to: file }]); else { fs.appendFileSync(tmp, tail); fs.renameSync(tmp, file); }
        lines = snap.length + me.during.length;   // the tail + any line appended after it (queued behind the rename: in the new file)
        stats.compactions++; stats.bytes += bytes + tail.length; stats.lastCompactMs = Date.now() - t0; stats.lastCompactWaiting = snap.length;
      } catch (e) { stats.compactErrors++; ioErr(e); }   // the old file is still whole (every line was appended to it too)
      finally { if (cur === me) cur = null; }
    })();
    return me.p;
  }
  function compact() {
    if (SLICED) return compactSliced();
    const tmp = file + '.tmp'; let s = ''; for (const [a, p] of live) s += JSON.stringify({ a, p }) + '\n';
    if (io) io.submit([{ w: tmp, s }, { r: tmp, to: file }]).catch(ioErr); else { fs.writeFileSync(tmp, s); fs.renameSync(tmp, file); }
    lines = live.size; stats.compactions++; stats.bytes += s.length;
  }
  return {
    file, stats,
    add(key, payload) { append({ a: key, p: payload }); live.set(key, payload); stats.added++; stats.waiting = live.size; },
    get(key) { return live.get(key); },
    has(key) { return live.has(key); },
    keys() { return [...live.keys()]; },
    done(key) { if (!live.has(key)) return; live.delete(key); stats.done++; stats.waiting = live.size;
      try { append({ d: key }); if (!cur && lines > 2 * live.size + (opts.compactSlack || 1000)) compact(); } catch (e) { console.error('check backlog: ' + e.message); } },
    compact,
  };
}
module.exports = { create };
