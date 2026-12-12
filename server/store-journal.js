'use strict';
/* v1128 PER-PLAYER SAVE JOURNAL (S1 copy run 12 Oct 2026: every action rewrote a whole shard file - the player plus ~11 others,
   ~170 KB - about 87 files a second at 2,000 players; 2048 / 8192 shards cut the bytes but every save then created hundreds of
   files and Windows stalled seconds on file creation).

   The journal layout ('journal-v1') keeps the 512 shard files as a BASE and adds an append-only journal beside them:
     <DB_FILE>                 manifest {__store:'split-v1', layout:'journal-v1', gen, count, shards:null, baseGens:[gen per shard],
                               pieces:{key:file}, core:{inline}, journals:['j-<n>.log', ...]}
     <DB_FILE>.d/<s>-<g>.json  base shard s = {users, idem} as of the last checkpoint
     <DB_FILE>.d/p-<k>-<g>.json  base shared piece k
     <DB_FILE>.d/j-<n>.log     journal: one line per save, "<md5> <json>\n", json = {"u":{id:patch|null},"i":{receipt key:receipt|null},
                               "p":{key:value|null},"c":core} - a player's receipts are entries of their own, written once when they are
                               made and null when they go (a war player's ~90 receipts are not rewritten with every action); a
                               player is a patch (server/store-diff.js: the fields / keys / array elements that changed since its
                               last write; {"w":player} the first time) - patches of a player apply in the order they were written;
                               a shared piece is a patch of {"v":value} the same way (the feedback inbox: its new entries only)
   A save appends ONE line holding exactly the players (and shared pieces) it changed - one player's ~10-15 KB for one action, no
   new file, no rename, no unlink. The line is the commit: a line whose hash does not match (a crash in the middle of the append)
   ends the journal and is cut off at the next boot; every line before it is intact.

   Checkpoints run in the store io worker, a little at a time between saves: the journal is ROTATED (a new empty journal is named in
   the manifest after the old one - one small rename), then each shard the old journal touched is rebuilt from its base file plus
   the journal's latest units and written under a new name, then one manifest rename names the new base and drops the old
   journal. A crash at any point leaves a manifest whose base + journals are complete.

   A full save (boot migration, a save that names no players, recovery after a failed save) writes a whole new base and an empty
   journal, as the pieces layout's full save did.

   Pre-v1128 code reads '__store:split-v1' with shards:null and no shardGens and refuses to start (SHARD_MISSING) - it never runs on
   a base without its journal. Rollback steps: server/world-store.js header. */
const fs = require('fs'), path = require('path'), D = require('./store-diff.js');

const J_FILE = /^j-(\d+)\.log$/;
const crypto = require('crypto');
const lineHash = json => crypto.createHash('md5').update(json).digest('hex').slice(0, 16);   // native: the JS FNV loop was 16% of the io worker
const frame = json => lineHash(json) + ' ' + json + '\n';
function shardOfN(id, n) { let h = 0x811c9dc5; const s = String(id); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h % n; }   // = world-store shardOf
const ownerOf = key => { const i = String(key).indexOf(':'); return i > 0 ? key.slice(0, i) : null; };

/* the records of one journal file, in order. Stops at the first line that is not whole (a torn last append): goodBytes = where it
   starts (the boot cuts the file there before anything is appended again). */
function parseJournal(text) {
  const recs = []; let pos = 0, goodBytes = 0, torn = false;
  while (pos < text.length) {
    const nl = text.indexOf('\n', pos);
    if (nl < 0) { torn = true; break; }
    const line = text.slice(pos, nl), sp = line.indexOf(' ');
    let rec = null;
    if (sp > 0) { const json = line.slice(sp + 1); if (lineHash(json) === line.slice(0, sp)) { try { rec = JSON.parse(json); } catch (e) { rec = null; } } }
    if (!rec || typeof rec !== 'object') { torn = true; break; }
    recs.push(rec); goodBytes += Buffer.byteLength(line, 'utf8') + 1; pos = nl + 1;
  }
  return { recs, goodBytes, torn };
}
// every journal's records folded: the latest unit per player, value per piece, and the latest inline core
function foldJournals(dir, names) {
  const units = new Map(), receipts = new Map(), pieces = new Map(); let core, lines = 0, tornAt = null;
  for (const name of names) {
    let text; try { text = fs.readFileSync(path.join(dir, name), 'utf8'); }
    catch (err) { const e = Error('world store: journal ' + name + ' unreadable (' + err.message + ')'); e.code = 'SHARD_MISSING'; throw e; }
    const { recs, goodBytes, torn } = parseJournal(text);
    if (torn) tornAt = { name, goodBytes };
    for (const r of recs) { lines++;
      if (r.u) for (const id of Object.keys(r.u)) { const v = r.u[id]; let l = units.get(id); if (!l || v === null || (v && v.w !== undefined)) units.set(id, l = []); l.push(v); }   // a player's patches, in order (a whole player or null starts over)
      if (r.i) for (const k of Object.keys(r.i)) receipts.set(k, r.i[k]);
      if (r.p) for (const k of Object.keys(r.p)) { const v = r.p[k]; let l = pieces.get(k); if (!l || v === null || (v && v.w !== undefined)) pieces.set(k, l = []); l.push(v); }
      if (r.c !== undefined) core = r.c; }
  }
  return { units, receipts, pieces, core, lines, tornAt };
}
// a player as last written with its patches applied in order (null = gone)
function applyPatches(u, list) { let x = u === undefined ? null : u; for (const p of list) x = D.apply(x, p); return x; }
// a shared piece's value with its patches (of {"v":value}) applied; undefined = the piece is gone
function applyPiece(value, list) { const o = applyPatches(value === undefined ? null : { v: value }, list); return o === null ? undefined : o.v; }
// a shard object {users, idem} with players (id -> [patch, ...]) and receipts (key -> receipt|null) applied
function applyUnits(shard, users, receipts) {
  shard.users = shard.users || {}; shard.idem = shard.idem || {};
  if (users) for (const [id, list] of users) { const u = applyPatches(shard.users[id], list); if (u === null) delete shard.users[id]; else shard.users[id] = u; }
  if (receipts) for (const [k, v] of receipts) { if (v === null || v === undefined) delete shard.idem[k]; else shard.idem[k] = v; }
  return shard;
}
const emptyPend = () => ({ u: new Map(), i: new Map(), p: new Map(), c: null });
function pendFrom(f) { const p = emptyPend();
  for (const [id, l] of f.units) p.u.set(id, l.map(v => v === null ? null : JSON.stringify(v)));
  for (const [k, v] of f.receipts) p.i.set(k, v === null ? null : JSON.stringify(v));
  for (const [k, l] of f.pieces) p.p.set(k, l.map(v => v === null ? null : JSON.stringify(v)));
  if (f.core !== undefined) p.c = JSON.stringify(f.core);
  return p; }

/* ---------------- the engine: every file operation of the journal layout (in the io worker, or on the main thread with
   DB_STORE_IO=sync). All calls are synchronous; a call that throws leaves the committed state (and the manifest) untouched. ---------------- */
const SAFE = require('./world-safety.js');   // v1183 world-load guard: durable journal lines and manifests
function createEngine(o) {
  const file = o.file, dir = o.dir, SHARDS = o.shards, shardOf = o.shardOf;
  const CKPT_BYTES = Math.max(1 << 12, o.ckptBytes || 128 << 20), CKPT_MS = Math.max(1000, o.ckptMs || 10 * 60000);   // bench 12 Oct: 2 MB/s of journal under war + chat + play - a checkpoint about once a minute rewrites the touched base shards (~1.5 MB/s); boot replays at most ~128 MB
  const st = { gen: 0, baseGens: null, pieces: {}, core: '{}', journals: [], cur: null, curBytes: 0, pend: emptyPend(),
    ckpt: null, lastCkptAt: Date.now(), ckptRetryAt: 0, lazy: [], broken: false, ready: false };
  const stats = { appends: 0, appendBytes: 0, fulls: 0, rotations: 0, checkpoints: 0, ckptShards: 0, ckptMs: 0, ckptMaxStepMs: 0, ckptAborted: 0, ckptSlow: [], journalBytes: 0, pendingUnits: 0, lazy: 0, truncated: 0,
    unitsWritten: 0, unitsSkipped: 0, sweepSkipped: 0, diffMs: 0, diffMaxMs: 0, wholeWrites: 0, fieldWrites: 0, seeded: 0, seedShards: 0, seedMs: 0, scans: 0, scanUnits: 0, scanSkippedFast: 0, emptySkipped: 0,
    lineMs: { build: 0, write: 0, sync: 0 }, jobSlow: [], jobMax: null, jobWaitMax: null,
    man: { n: 0, syncMs: 0, maxSyncMs: 0, lastKind: null, renameMs: 0, maxRenameMs: 0, heavy: 0 }, fullWrite: { n: 0, ms: 0, maxMs: 0, files: 0 },
    ckptWall: { n: 0, lastMs: 0, maxMs: 0, lastWorkMs: 0, lastJobs: 0, lastJournalMB: 0, ahead: 0 }, journalPeakBytes: 0 };   // v1524   // v1522 (Ember's SAVE WORKER 7S T4/T5): manifest flush kind + time, rename; a full save's file writes   // v1522: see store-io.js (job timing)
  /* v1516 SAVE DIFF IN THE IO WORKER (10 Dec 2026 soak, 2,000 players: preparing saves was ~31% of the main thread - each changed player was
     turned into text AND compared field by field on the main thread). The main thread now sends each changed player as ONE JSON text
     (JSON.stringify - the cheapest full snapshot there is, fixed at that moment); this engine compares it with the player as last written
     (usig: server/store-diff.js signature; uh: md5 of the last text - the same text means nothing changed, no parse, no field compare)
     and appends only the patch, exactly the patch v1490 wrote. A player with no signature yet is written whole ({"w":...}), as after a
     boot before v1516; the engine also builds the signatures of every player on disk in the background after init (seed steps, one base
     shard at a time between saves) so a whole-world scan after a restart writes only what changed. */
  const usig = new Map(), uh = new Map(), seedTexts = new Map(); let seedTodo = null, seedCur = null; const DETACH = process.env.DB_STORE_DETACH !== '0';   // v1519 (appendLine)
  const SEED_TEXT_MAX = Math.max(0, +(process.env.DB_STORE_SEED_TEXT_MB === undefined ? 64 : process.env.DB_STORE_SEED_TEXT_MB)) * 1048576;   // v1521 (full): 0 = keep every text (v1516)
  const flatten = s => { if (s.length) s.charCodeAt(s.length >> 1); return JSON.parse(JSON.stringify(s)); };   // one flat copy of the line (no cons / sliced parts kept alive) const SEED_STEP_MS = Math.max(1, +process.env.DB_STORE_SEED_STEP_MS || 8);   // seedTexts: players a full save just wrote - their signature is built from this text in the background (or when they are next written)
  const md5 = s => crypto.createHash('md5').update(s).digest('base64');
  const P = n => path.join(dir, n);
  /* v1522 CHECKPOINT OFF THE SAVE THREAD (test 1e 11 Dec 07:08: saving routes waited 15-19 s - the io worker ran checkpoint steps between
     saves, worst 6.8 s, and every save queued behind it). setOffload(fn): fn(job, done) does one checkpoint shard / shared piece on
     another thread (server/store-ckpt.js - the same applyUnits / applyPiece, the same file bytes) while this thread keeps answering saves;
     the commit (manifest) stays here. Without it (DB_CKPT_OFFLOAD=0, sync mode, tools) every step runs here as before. */
  let offload = null; const CKPT_TEST_MS = Math.max(0, +process.env.DB_CKPT_TEST_MS || 0);
  /* v1526g tests only: DB_STORE_SYNC_TEST_MS = every journal commit (its fsync) takes this long - a slow / shared disk, as the drill copies' SATA SSD (one fsync 0.9-1.6 s) */
  const SYNC_TEST_MS = Math.max(0, +process.env.DB_STORE_SYNC_TEST_MS || 0), slowDisk = () => { if (SYNC_TEST_MS) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, SYNC_TEST_MS); };
  /* v1524 (test3h-v1522, 11 Dec: the save log grew to ~527 MB and the io worker's memory with it - a checkpoint handed its ~500 shards to
     the checkpoint thread ONE at a time, and the next was handed over only when the io worker next stepped (after its save group and that
     group's fsync), so the thread sat idle between shards and a checkpoint's wall time ran far past its ~15 s of work; meanwhile the
     current journal and its pending patches kept growing): up to DB_CKPT_AHEAD (4) shards / pieces wait at the checkpoint thread, so it
     goes straight on to the next. 1 = one at a time (v1522). Memory: at most that many shards' patches copied over at once. */
  const CKPT_AHEAD = Math.max(1, Math.min(16, +process.env.DB_CKPT_AHEAD || 4));
  /* v1183 (world-load guard, kept in the journal layout): the manifest gets a hard-link copy in <DB_FILE>.m (`recover` reads it),
     every file it names that this step wrote is flushed with it - ONE syncfs, not an fsync per file - BEFORE the swap, and the swap
     itself is flushed (its directory). o.sync false = DB_FSYNC=0 (dev timing runs only). */
  function manifest(m, files, light) {   // v1490 light: every file in `files` is already on the disk (or empty) - fsync these + the manifest, no whole-filesystem flush
    const tmp = file + '.store.tmp', parent = path.dirname(file), copy = 'manifest-' + m.gen + '.json';
    const s = '{"__store":"split-v1","layout":"journal-v' + (st.v3 ? 3 : 2) + '","gen":' + m.gen + ',"count":' + SHARDS + ',"shards":null,"baseGens":' + JSON.stringify(m.baseGens) +
      ',"pieces":' + JSON.stringify(m.pieces) + ',"core":' + m.core + ',"journals":' + JSON.stringify(m.journals) + '}';
    fs.writeFileSync(tmp, s);
    let linked = false;
    if (o.mdir) { try { fs.mkdirSync(o.mdir, { recursive: true }); try { fs.unlinkSync(path.join(o.mdir, copy)); } catch (e) {} fs.linkSync(tmp, path.join(o.mdir, copy)); linked = true; } catch (e) {} }
    try {
      if (o.sync) { const t0 = Date.now(), fl = (files || []).map(P).concat([tmp]), dl = linked ? [dir, o.mdir, parent] : [dir, parent];
        if (light) { for (const f of fl) SAFE.fsyncFile(f); for (const d of dl) SAFE.fsyncDir(d); } else SAFE.flushBatch(fl, dl, dir);
        stats.lastSyncMs = Date.now() - t0; const M = stats.man; M.n++; M.syncMs += stats.lastSyncMs; if (stats.lastSyncMs > M.maxSyncMs) M.maxSyncMs = stats.lastSyncMs; M.lastKind = light ? 'light' : 'batch'; if (!light) M.heavy++; }
      if (global.__ewStoreReplaced && global.__ewStoreReplaced()) { const e = Error('world store: this io worker was replaced - not committing'); e.code = 'EREPLACED'; throw e; }   // v1185
      if (!o.sync) { stats.man.n++; stats.man.lastKind = 'off'; }
      const _tr = Date.now(); fs.renameSync(tmp, file); { const M = stats.man, ms = Date.now() - _tr; M.renameMs += ms; if (ms > M.maxRenameMs) M.maxRenameMs = ms; }
    } catch (e) { if (linked) { try { fs.unlinkSync(path.join(o.mdir, copy)); } catch (e2) {} } throw e; }
    if (o.sync) SAFE.fsyncDir(parent);
    if (st.manCopy && st.manCopy !== copy && o.mdir) st.lazy.push(path.join(o.mdir, st.manCopy));   // the previous copy, once this one committed
    st.manCopy = linked ? copy : null;
    return s.length;
  }
  function cur() { return { gen: st.gen, baseGens: st.baseGens, pieces: st.pieces, core: st.core, journals: st.journals }; }

  // the state on disk (from the main thread's load) - also cuts a torn last line off before anything is appended after it
  function init(m) {
    st.gen = m.gen; st.v3 = !!m.v3; st.manCopy = 'manifest-' + m.gen + '.json'; st.baseGens = m.baseGens.slice(); st.pieces = Object.assign({}, m.pieces); st.core = m.core; st.journals = m.journals.slice();
    st.cur = st.journals[st.journals.length - 1] || null; st.pend = emptyPend(); st.ckpt = null; st.broken = false;
    if (st.journals.length) {
      const f = foldJournals(dir, st.journals);
      if (f.tornAt) { fs.truncateSync(P(f.tornAt.name), f.tornAt.goodBytes); stats.truncated++; }
      st.pend = pendFrom(f);
      try { st.curBytes = st.cur ? fs.statSync(P(st.cur)).size : 0; } catch (e) { st.curBytes = 0; }
    }
    if (st.journals.length > 1) startCheckpoint(st.journals.slice(0, -1));   // a checkpoint a restart cut short: finish it
    st.ready = true; stats.pendingUnits = st.pend.u.size;
    usig.clear(); uh.clear(); seedTexts.clear(); st.scan = null; st.fp = null;
    seedTodo = o.seed === false ? null : Array.from({ length: SHARDS }, (_, s) => s).filter(s => st.baseGens[s] > 0); stats.seedLeft = seedTodo ? seedTodo.length : 0;   // v1516: build every player's signature in the background
  }

  /* v1516: the units of a save as journal patches. A unit is [id, payload, kind, sweep]:
       kind 'T' - payload = the player's whole JSON text: diffed here against what was last written (the patch, null = unchanged);
       kind 'F' - payload = {field: JSON text} (presence): written as {"f":{...}} without looking at the rest of the player;
       payload null - the player is gone;
       kind true / false (v1128 form) - payload is already a patch (true = a whole player). */
  function unitLines(units) {
    const out = [], t0 = Date.now();
    for (const u of units) {
      const id = u[0], s = u[1], k = u[2];
      if (s === null) { out.push([id, null, true]); usig.delete(id); uh.delete(id); seedTexts.delete(id); continue; }
      if (k === 'T') {
        const h = md5(s); let prev = usig.get(id);
        if (!prev && seedTexts.has(id)) { const t = seedTexts.get(id); seedTexts.delete(id); if (t === s) { usig.set(id, D.diff(JSON.parse(t), null).sig); uh.set(id, h); if (u[3]) stats.sweepSkipped++; else stats.unitsSkipped++; continue; }
          prev = D.diff(JSON.parse(t), null).sig; usig.set(id, prev); uh.set(id, md5(t)); }   // what the full save wrote for this player
        if (prev && uh.get(id) === h) { if (u[3]) stats.sweepSkipped++; else stats.unitsSkipped++; continue; }   // the same text as last written
        if (!prev) { usig.set(id, D.diff(JSON.parse(s), null).sig); uh.set(id, h); out.push([id, '{"w":' + s + '}', true]); stats.wholeWrites++; stats.unitsWritten++; continue; }
        const r = D.diff(JSON.parse(s), prev); usig.set(id, r.sig); uh.set(id, h);
        if (r.patch === null) { if (u[3]) stats.sweepSkipped++; else stats.unitsSkipped++; continue; }
        out.push([id, r.patch, false]); stats.unitsWritten++; continue;
      }
      if (k === 'F') {
        let prev = usig.get(id); const parts = [];
        /* v1519: a player still waiting in seedTexts (the text the last full save wrote) gets its signature from it first - the field
           write used to drop that text, so the player stayed without a signature and the next scan wrote it whole (cluster 10 Dec:
           26-239 players after 1,500 presence touches on a busy node) */
        if (!prev && seedTexts.has(id)) { prev = D.diff(JSON.parse(seedTexts.get(id)), null).sig; usig.set(id, prev); stats.seeded++; }
        for (const f of Object.keys(s)) { if (typeof s[f] !== 'string') continue; parts.push(JSON.stringify(f) + ':' + s[f]); if (prev) prev.set(f, { k: 'v', s: D.sig(s[f]) }); }
        uh.delete(id); seedTexts.delete(id); if (!parts.length) continue;   // no signature (not built yet): the next text of this player is written whole
        out.push([id, '{"f":{' + parts.join(',') + '}}', false]); stats.fieldWrites++; continue;
      }
      usig.delete(id); uh.delete(id); seedTexts.delete(id);   // a patch made elsewhere (v1128 form): the signature no longer describes what is on disk - the next text of this player is written whole
      out.push([id, s, !!k]);
    }
    const ms = Date.now() - t0; stats.diffMs += ms; if (ms > stats.diffMaxMs) stats.diffMaxMs = ms;
    return out;
  }

  /* one save: the players / receipts / pieces / core it changed. The line is built and hashed here (off the main thread). */
  function record(units, receipts, pieces, core, during) {
    if (!st.ready || st.broken || !st.cur) { const e = Error('world store: the journal is not open (a full save must come first)'); e.code = 'EJOURNAL'; throw e; }
    if (st.scan && !during) { const e = Error('world store: a scan is open - nothing may be appended before it commits'); e.code = 'EJOURNAL'; throw e; }
    /* v1526c (SAVE_NAMED_BYPASS, server/world-store.js): a save that named its players, while a scan is open. The scan's lines of the same
       players and receipts, and the scan's patches of the same pieces (during.pre, from the main thread), leave the scan and are written in
       a line just BEFORE this one: each player's / piece's patches stay in the order they were made (the scan's, then this save's - its
       signatures already include the scan's), and the scan's commit carries nothing older than this line. */
    if (st.scan && during) { const ids = new Set(units.map(u => u[0])), rks = new Set((receipts || []).map(r => r[0])), sc = st.scan;
      const preU = sc.units.filter(l => ids.has(l[0])), preR = sc.receipts.filter(r => rks.has(r[0])), preP = during.pre || [];
      if (preU.length) sc.units = sc.units.filter(l => !ids.has(l[0])); if (preR.length) sc.receipts = sc.receipts.filter(r => !rks.has(r[0]));
      stats.duringScan = (stats.duringScan | 0) + 1;
      if (preU.length || preR.length || preP.length) { stats.duringScanPre = (stats.duringScanPre | 0) + 1; appendLine(preU, preR, preP, null); } }
    units = unitLines(units);
    if (!units.length && !(receipts && receipts.length) && !(pieces && pieces.length) && (core === null || core === undefined)) { stats.emptySkipped++; return 0; }   // v1516: nothing changed - no line, no fsync
    return appendLine(units, receipts, pieces, core);
  }
  function appendLine(units, receipts, pieces, core) {
    if (!st.v2) { st.gen++; manifest(cur(), [], true); st.v2 = true; }
    /* v1525: a line with a deep piece patch ("D", server/store-diff.js DEEP PIECES) is journal-v3 - the manifest says so BEFORE that line
       (v1524 and older then refuse the world instead of skipping the patch). It stays v3. Rollback: DB_STORE_JOURNAL=0 restart (as v1490). */
    if (!st.v3 && pieces && pieces.some(p => typeof p[1] === 'string' && p[1].startsWith('{"D":'))) { st.v3 = true; st.gen++; manifest(cur(), [], true); }   // v1490: the manifest says journal-v2 BEFORE the first line that may hold a shift - older code then refuses this world instead of misreading it
    /* v1519: the pending patches (kept until the next checkpoint) are pieces OF THIS LINE's text, not the strings the patches were made
       of. Those could be slices of a much bigger text - an array shift's new entries are a slice of the whole array's JSON (V8 keeps the
       parent string alive) - so the io worker held ~100x the journal's bytes between checkpoints (10 Dec World Tree test: the game's
       memory climbed between folds). Now what is held is the line itself: exactly the journal's bytes. */
    const _tb = performance.now();   // v1522 job timing: build (the line text) / write (append) / sync (fsync), summed in stats.lineMs
    let json = '{"u":{', first = true; const at = [];
    for (const [id, s] of units) { json += (first ? '' : ',') + JSON.stringify(id) + ':'; at.push(json.length); json += (s === null ? 'null' : s); first = false; }
    const ri = []; json += '}'; if (receipts && receipts.length) { json += ',"i":{'; first = true; for (const [k, s] of receipts) { json += (first ? '' : ',') + JSON.stringify(k) + ':'; ri.push(json.length); json += (s === null ? 'null' : s); first = false; } json += '}'; }
    const pi = []; /* pieces: [key, patch|null, whole] */ if (pieces && pieces.length) { json += ',"p":{'; first = true; for (const [k, s] of pieces) { json += (first ? '' : ',') + JSON.stringify(k) + ':'; pi.push(json.length); json += (s === null ? 'null' : s); first = false; } json += '}'; }
    let ci = -1; if (core !== null && core !== undefined) { json += ',"c":'; ci = json.length; json += core; }
    json += '}';
    if (DETACH) json = flatten(json);
    const own = (s, a) => s === null || !DETACH ? s : json.slice(a, a + s.length);
    const line = frame(json), LM = stats.lineMs, _tw = performance.now(); LM.build += _tw - _tb;
    try { fs.appendFileSync(P(st.cur), line); if (SYNC_TEST_MS) { if (st.defer) st.slowPending = true; else slowDisk(); } const _ts = performance.now(); LM.write += _ts - _tw; if (o.sync) { if (st.defer) st.unsynced = true; else { SAFE.fsyncFile(P(st.cur)); LM.sync += performance.now() - _ts; } } }   // v1183: the line is the commit - on the disk before the save is answered (v1490: a group of lines - one fsync, syncNow - before any is answered)
    catch (e) { st.broken = true; throw e; }   // a torn line may be on disk: nothing is appended after it - the next save is full
    st.curBytes += line.length; stats.appends++; stats.appendBytes += line.length; stats.journalBytes = st.curBytes; if (st.curBytes > stats.journalPeakBytes) stats.journalPeakBytes = st.curBytes;
    units.forEach(([id, s0, whole], n) => { const s = own(s0, at[n]), l = st.pend.u.get(id); if (!l || s === null || whole) st.pend.u.set(id, [s]); else l.push(s); });
    if (receipts) receipts.forEach(([k, s], n) => st.pend.i.set(k, own(s, ri[n])));
    if (pieces) pieces.forEach(([k, s0, whole], n) => { const s = own(s0, pi[n]), l = st.pend.p.get(k); if (!l || s === null || whole) st.pend.p.set(k, [s]); else l.push(s); });
    if (core !== null && core !== undefined) core = own(core, ci);
    if (core !== null && core !== undefined) st.pend.c = core;
    stats.pendingUnits = st.pend.u.size + st.pend.i.size;
    return line.length;
  }

  /* v1516 WHOLE-WORLD SCAN (a save that names no players - an id-less writeDB(): the server does not know which players changed). Until
     v1516 that was a FULL save: every player and receipt turned into a new base of 512 shard files plus a whole-filesystem flush, the
     whole world stringified on the main thread in one go (8.7 s on the 10 Dec soak). Now the main thread sends the players in parts,
     a few dozen milliseconds of work at a time ({j:'spart'}); each part is diffed here at once (unchanged players cost one md5) and kept;
     {j:'scommit'} appends ONE line with every change, the pieces and the core - the scan is all or nothing like the full save was.
     While a scan is open nothing else may be appended (the server holds its saves; record() refuses) - so the line never lands after
     a newer state of the same player. {j:'sabort'} drops an open scan (its players' signatures go: their next write is whole). */
  function scanPart(units, receipts) {
    if (!st.ready || st.broken || !st.cur) { const e = Error('world store: the journal is not open (a full save must come first)'); e.code = 'EJOURNAL'; throw e; }
    if (!st.scan) { st.scan = { units: [], receipts: [], ids: [] }; stats.scans++; }
    for (const u of units) st.scan.ids.push(u[0]);
    const n0 = stats.unitsSkipped; for (const l of unitLines(units)) st.scan.units.push(l); stats.scanSkippedFast += stats.unitsSkipped - n0; stats.scanUnits += units.length;
    if (receipts) for (const r of receipts) st.scan.receipts.push(r);
  }
  function scanCommit(pieces, core) {
    const sc = st.scan || { units: [], receipts: [], ids: [] }; st.scan = null;
    if (!st.ready || st.broken || !st.cur) { for (const id of sc.ids) { usig.delete(id); uh.delete(id); } const e = Error('world store: the journal is not open (a full save must come first)'); e.code = 'EJOURNAL'; throw e; }
    if (!sc.units.length && !sc.receipts.length && !(pieces && pieces.length) && (core === null || core === undefined)) { stats.emptySkipped++; return 0; }
    try { return appendLine(sc.units, sc.receipts, pieces, core); }
    catch (e) { for (const id of sc.ids) { usig.delete(id); uh.delete(id); } throw e; }
  }
  function scanAbort() { if (!st.scan) return; for (const id of st.scan.ids) { usig.delete(id); uh.delete(id); } st.scan = null; }
  /* v1516 FULL SAVE IN PARTS (after a failed save, a lost io worker, or a layout change): the main thread sends each part of the new base
     as it stringifies it ({j:'fpart'}: [shard, player text] / [shard, receipt text]); {j:'full', shards:null} writes the base from them.
     The server holds every other save while a full save is being prepared, so the parts are one consistent world as before. */
  function fullStart() { st.fp = { u: Array.from({ length: SHARDS }, () => []), r: Array.from({ length: SHARDS }, () => []) }; }
  function fullPart(users, recs) { if (!st.fp) fullStart(); for (const [s, id, t] of users) { st.fp.u[s].push(JSON.stringify(id) + ':' + t); (st.fp.texts || (st.fp.texts = [])).push([id, t]); } if (recs) for (const [s, t] of recs) st.fp.r[s].push(t); }
  /* v1516 SIGNATURE SEEDING: after init (boot) and after a full save, one base shard per step - its players as on disk (base + the
     journal patches not folded yet) get their signature and text md5, unless a save already wrote them. Runs only between saves. */
  function seedStep() {
    if (st.scan || st.fp) return false;   // a scan / full save in parts is open: its players' signatures are ahead of the disk - wait
    if (seedTexts.size) { const t0 = Date.now(); for (const [id, t] of seedTexts) { seedTexts.delete(id); if (!usig.has(id)) { usig.set(id, D.diff(JSON.parse(t), null).sig); uh.set(id, md5(t)); stats.seeded++; } if (Date.now() - t0 >= SEED_STEP_MS) break; } stats.seedMs += Date.now() - t0; return true; }
    if (!seedTodo || !seedTodo.length || !st.ready || st.broken) { seedTodo = null; seedCur = null; return false; }
    /* v1516: one base shard is read once, then its players are seeded SEED_STEP_MS at a time (a save waits for at most one such slice).
       The patches on top of the base are taken again whenever the journal, the base or a checkpoint moved since the last slice. */
    const t0 = Date.now(), s = seedTodo[0];
    try {
      const g = st.baseGens[s];
      if (!(g > 0)) { seedTodo.shift(); seedCur = null; }
      else {
        if (!seedCur || seedCur.s !== s || seedCur.g !== g) seedCur = { s, g, users: JSON.parse(fs.readFileSync(P(s + '-' + g + '.json'), 'utf8')).users || {}, ids: null, i: 0, fp: null };
        const fp = stats.appendBytes + ':' + st.gen, ck = st.ckpt || null;
        if (seedCur.fp !== fp || seedCur.ck !== ck) {
          const lists = new Map(), add = (id, l) => { let a = lists.get(id); if (!a) lists.set(id, a = []); for (const x of l) a.push(x); };
          if (ck) { const m = ck.byShard.get(s); if (m) for (const [id, l] of m.u) add(id, l); }   // a checkpoint not committed yet: the committed base is still the old one - its frozen patches first
          for (const [id, l] of st.pend.u) if (shardOf(id) === s) { if (l.some(x => x === null || (x && x.startsWith('{"w":')))) lists.set(id, []); add(id, l); }
          seedCur.lists = lists; seedCur.fp = fp; seedCur.ck = ck;
          if (!seedCur.ids) seedCur.ids = [...new Set([...Object.keys(seedCur.users), ...lists.keys()])];
          else { const have = new Set(seedCur.ids); for (const id of lists.keys()) if (!have.has(id)) seedCur.ids.push(id); }
        }
        const { users, lists, ids } = seedCur;
        while (seedCur.i < ids.length) {
          const id = ids[seedCur.i++];
          if (usig.has(id)) continue;
          let u = Object.prototype.hasOwnProperty.call(users, id) ? users[id] : null;
          const l = lists.get(id); if (l) u = applyPatches(u, l.map(x => x === null ? null : JSON.parse(x)));
          if (u !== null && u !== undefined) { const t = JSON.stringify(u); usig.set(id, D.diff(u, null).sig); uh.set(id, md5(t)); stats.seeded++; }
          if (Date.now() - t0 >= SEED_STEP_MS) break;
        }
        if (seedCur.i >= ids.length) { seedTodo.shift(); seedCur = null; stats.seedShards++; }
      }
    } catch (e) { seedTodo.shift(); seedCur = null; }   // a base file gone under us (a checkpoint finished) - this shard's players are written whole when they first change
    stats.seedMs += Date.now() - t0;
    if (!seedTodo.length) seedTodo = null;
    stats.seedLeft = seedTodo ? seedTodo.length : 0;   // v1519: base shards still to seed (tests wait for 0 instead of a fixed sleep)
    return true;
  }

  /* a whole new base: shardStrs[s] = shard JSON for every s, pieceStrs = [[key, json]] for every piece, core = inline JSON */
  function full(shardStrs, pieceStrs, core, sweep) {   // sweep: after a failure - every store file the new manifest does not name goes
    const g = st.gen + 1, written = [];
    let texts = null;
    if (!shardStrs) { const fp = st.fp || { u: [], r: [] }; st.fp = null; texts = fp.texts || [];   // v1516: the base from the parts (fpart)
      shardStrs = Array.from({ length: SHARDS }, (_, s) => '{"users":{' + (fp.u[s] || []).join(',') + '},"idem":{' + (fp.r[s] || []).join(',') + '}}'); }
    st.scan = null; usig.clear(); uh.clear(); seedTexts.clear(); seedTodo = null; seedCur = null;   // v1516: what was written before is gone with the old base; signatures are seeded again once this commits
    try {
      fs.mkdirSync(dir, { recursive: true }); const _tf = Date.now();
      for (let s = 0; s < SHARDS; s++) { const n = s + '-' + g + '.json'; fs.writeFileSync(P(n), shardStrs[s]); written.push(n); }
      const pieces = {}; for (const [k, s] of pieceStrs) { const n = 'p-' + k + '-' + g + '.json'; fs.writeFileSync(P(n), s); written.push(n); pieces[k] = n; }
      const j = 'j-' + g + '.log'; fs.writeFileSync(P(j), ''); written.push(j);
      { const F = stats.fullWrite, ms = Date.now() - _tf; F.n++; F.ms += ms; F.files += written.length; if (ms > F.maxMs) F.maxMs = ms; }
      const m = { gen: g, baseGens: new Array(SHARDS).fill(g), pieces, core, journals: [j] };
      const bytes = manifest(m, written);
      // committed: everything the old manifest named (and a checkpoint in progress) goes
      for (let s = 0; s < SHARDS; s++) if (st.baseGens && st.baseGens[s]) st.lazy.push(P(s + '-' + st.baseGens[s] + '.json'));
      for (const f of Object.values(st.pieces)) st.lazy.push(P(f));
      for (const f of st.journals) st.lazy.push(P(f));
      if (st.ckpt) { for (const f of st.ckpt.written) st.lazy.push(P(f)); st.ckpt = null; stats.ckptActive = false; stats.ckptAborted++; }
      if (sweep) { const keep = new Set(written); let files = []; try { files = fs.readdirSync(dir); } catch (e) {}
        for (const f of files) if ((/^\d+-\d+\.json$/.test(f) || /^p-[A-Za-z0-9_$]{1,64}-\d+\.json$/.test(f) || J_FILE.test(f)) && !keep.has(f)) st.lazy.push(P(f)); }
      st.gen = g; st.baseGens = m.baseGens; st.pieces = pieces; st.core = core; st.journals = [j]; st.cur = j; st.curBytes = 0;
      st.pend = emptyPend(); st.broken = false; st.ready = true; st.lastCkptAt = Date.now(); st.v2 = true;
      if (texts && SEED_TEXT_MAX > 0) { let b = 0; for (const [, t] of texts) b += t.length; if (b > SEED_TEXT_MAX) { stats.seedTextsDropped = (stats.seedTextsDropped | 0) + 1; texts = null; } }   // v1521: past DB_STORE_SEED_TEXT_MB the texts are not kept - the players are seeded from disk instead
      if (texts) for (const [id, t] of texts) seedTexts.set(id, t);   // v1516: what this base holds - signatures built in the background (seedStep) or when the player is next written
      else { seedTodo = o.seed === false ? null : Array.from({ length: SHARDS }, (_, s2) => s2); stats.seedLeft = seedTodo ? seedTodo.length : 0; }   // a base written whole by a tool: seeded from disk in the background
      stats.fulls++; stats.journalBytes = 0; stats.pendingUnits = 0; stats.lazy = st.lazy.length;
      return bytes;
    } catch (e) { for (const n of written) { try { fs.unlinkSync(P(n)); } catch (e2) {} } throw e; }
  }

  /* ---- checkpoints ---- */
  function due() { return st.ready && !st.broken && !st.ckpt && Date.now() >= st.ckptRetryAt && st.pend.u.size + st.pend.i.size + st.pend.p.size + (st.pend.c !== null ? 1 : 0) > 0 && (st.curBytes >= CKPT_BYTES || Date.now() - st.lastCkptAt >= CKPT_MS || st.journals.length > 1); }
  /* v1521 WHAT THIS THREAD HOLDS (test 1d, 11 Dec: the io worker's heap read 1.1 GB): sizes of what it keeps between saves, for
     save-stats store.io.journal.mem (at most every 5 s): pending patches (until the next checkpoint), the checkpoint's frozen ones,
     the full save's texts still waiting to seed (seedTexts), signatures, an open scan. MB = characters / 2^20 (strings). */
  let memAt = 0;
  function memInfo(force) { const now = Date.now(); if (!force && now - memAt < 5000) return stats.mem; memAt = now;
    const len = l => { let n = 0; if (l) for (const x of l) if (typeof x === 'string') n += x.length; return n; };
    const pendOf = p => { let n = 0, c = 0; if (!p) return [0, 0]; for (const l of p.u.values()) { n += len(l); c++; } for (const l of p.p.values()) n += len(l); for (const x of p.i.values()) if (typeof x === 'string') n += x.length; if (typeof p.c === 'string') n += p.c.length; return [n, c]; };
    const [pb, pu] = pendOf(st.pend), [fb] = st.ckpt ? pendOf(st.ckpt.frozen) : [0]; let sb = 0; for (const t of seedTexts.values()) sb += t.length;
    const M = n => Math.round(n / 1048576 * 10) / 10;
    return (stats.mem = { pendMB: M(pb), pendUnits: pu, frozenMB: M(fb), seedTexts: seedTexts.size, seedTextMB: M(sb), sigs: usig.size, scanUnits: st.scan ? st.scan.units.length : 0, at: now }); }
  function rotate() {   // a new empty journal after the current one: appends go there; the old ones are folded into a new base
    const g = st.gen + 1, j = 'j-' + g + '.log';
    fs.writeFileSync(P(j), '');
    try { manifest({ gen: g, baseGens: st.baseGens, pieces: st.pieces, core: st.core, journals: st.journals.concat(j) }, [j], true); }   // v1490: one empty file - no whole-filesystem flush
    catch (e) { try { fs.unlinkSync(P(j)); } catch (e2) {} throw e; }
    const old = st.journals.slice(); st.rotBytes = st.curBytes;   // v1524: the journal this checkpoint folds (save-stats ckptWall.lastJournalMB)
    st.gen = g; st.journals = st.journals.concat(j); st.cur = j; st.curBytes = 0; stats.rotations++;
    const frozen = st.pend; st.pend = emptyPend();
    startCheckpoint(old, frozen);
  }
  function startCheckpoint(oldJournals, frozen) {
    stats.ckptActive = true;
    if (!frozen) {   // after a restart: the old journals' content was folded into pend by init - split it: what the newest journal holds stays pending
      frozen = pendFrom(foldJournals(dir, oldJournals));
      st.pend = pendFrom(foldJournals(dir, st.journals.slice(-1)));
    }
    const byShard = new Map(), slot = sh => { let m = byShard.get(sh); if (!m) byShard.set(sh, m = { u: new Map(), i: new Map() }); return m; };
    for (const [id, s] of frozen.u) slot(shardOf(id)).u.set(id, s);
    for (const [k, s] of frozen.i) { const o = ownerOf(k); if (o !== null) slot(shardOf(o)).i.set(k, s); }
    const g = ++st.gen;
    st.ckpt = { g, old: oldJournals, frozen, todo: [...byShard.keys()].sort((a, b) => a - b), byShard, written: [], baseGens: st.baseGens.slice(), t0: Date.now(), ms: 0,
      ptodo: [...frozen.p.keys()], pieces: Object.assign({}, st.pieces), pgone: [], running: 0, jobs: 0, oldBytes: st.rotBytes || 0 };
  }
  // one step of the checkpoint (one shard, or the commit); returns true while there is more to do
  function step() {
    if (!st.ckpt) { if (!due()) return false;
      try { rotate(); } catch (e) { st.ckptRetryAt = Date.now() + 30000; stats.ckptAborted++; console.error('world store: journal rotation failed (' + e.message + ') - retried in 30 s'); return false; }
      return true; }
    const c = st.ckpt, t0 = Date.now(), kind = c.todo.length ? 'shard' : 'commit';
    try {
      if (offload && (c.todo.length || c.ptodo.length || c.running)) {   // v1522: the work runs on the checkpoint thread - saves go on meanwhile
        while (c.running < CKPT_AHEAD && (c.todo.length || c.ptodo.length)) {   // v1524: up to CKPT_AHEAD in hand at the thread; each end wakes the io worker
        if (c.todo.length) { const s = c.todo.shift(), m = c.byShard.get(s), baseName = s + '-' + st.baseGens[s] + '.json', n = s + '-' + c.g + '.json';
          c.running++; c.jobs++;
          offload({ k: 'shard', base: P(baseName), out: P(n), users: [...m.u], receipts: [...m.i], fsync: !!o.sync }, (err, r) => {
            c.running--; if (st.ckpt !== c) { st.lazy.push(P(n)); return; }   // the checkpoint was dropped (a full save) while this ran
            if (err) return ckptAbort(c, err);
            c.written.push(n); c.baseGens[s] = c.g; stats.ckptShards++; ckptTime(c, 'shard', r.ms, r.at); });
          continue; }
        const k = c.ptodo.shift(), l = c.frozen.p.get(k), n = 'p-' + k + '-' + c.g + '.json';
        c.running++; c.jobs++;
        offload({ k: 'piece', base: st.pieces[k] ? P(st.pieces[k]) : null, out: P(n), list: l, fsync: !!o.sync }, (err, r) => {
          c.running--; if (st.ckpt !== c) { if (r && !r.gone) st.lazy.push(P(n)); return; }
          if (err) return ckptAbort(c, err);
          if (st.pieces[k]) c.pgone.push(st.pieces[k]);
          if (r.gone) delete c.pieces[k]; else { c.written.push(n); c.pieces[k] = n; }
          ckptTime(c, 'piece', r.ms, r.at); });
        }
        return true;
      }
      if (c.todo.length) {
        if (CKPT_TEST_MS) { const until = Date.now() + CKPT_TEST_MS; while (Date.now() < until) {} }   // tests: a slow disk, as server/store-ckpt.js
        const s = c.todo.shift(), m = c.byShard.get(s), parse = x => x === null ? null : JSON.parse(x);
        const users = new Map([...m.u].map(([id, l]) => [id, l.map(parse)])), receipts = new Map([...m.i].map(([k, x]) => [k, parse(x)]));
        const baseName = s + '-' + st.baseGens[s] + '.json';
        const shard = applyUnits(JSON.parse(fs.readFileSync(P(baseName), 'utf8')), users, receipts);
        const n = s + '-' + c.g + '.json'; fs.writeFileSync(P(n), JSON.stringify(shard)); c.written.push(n); c.baseGens[s] = c.g; stats.ckptShards++;
        if (o.sync) SAFE.fsyncFile(P(n));   // v1490: on the disk now, one shard at a time - the commit's flush no longer pushes ~190 MB at once (S1 soak: 6.4 s with every save waiting)
      } else {
        const pieces = offload ? c.pieces : Object.assign({}, st.pieces), gone = offload ? c.pgone : [];
        if (!offload) for (const [k, l] of c.frozen.p) {
          const base = st.pieces[k] ? JSON.parse(fs.readFileSync(P(st.pieces[k]), 'utf8')) : undefined, v = applyPiece(base, l.map(x => x === null ? null : JSON.parse(x)));
          if (st.pieces[k]) gone.push(st.pieces[k]); if (v === undefined) { delete pieces[k]; continue; }
          const n = 'p-' + k + '-' + c.g + '.json'; fs.writeFileSync(P(n), JSON.stringify(v)); c.written.push(n); pieces[k] = n; if (o.sync) SAFE.fsyncFile(P(n)); }
        const core = c.frozen.c !== null ? c.frozen.c : st.core, journals = st.journals.filter(j => !c.old.includes(j));
        const mg = st.gen + 1;
        manifest({ gen: mg, baseGens: c.baseGens, pieces, core, journals }, c.written, true);   // v1490: each shard was fsynced when written (S1 soak: the old whole-filesystem flush here took 6-10 s with every save waiting)
        for (let s = 0; s < SHARDS; s++) if (c.baseGens[s] !== st.baseGens[s]) st.lazy.push(P(s + '-' + st.baseGens[s] + '.json'));
        for (const f of gone) st.lazy.push(P(f)); for (const f of c.old) st.lazy.push(P(f));
        st.gen = mg; st.baseGens = c.baseGens; st.pieces = pieces; st.core = core; st.journals = journals; st.ckpt = null; st.lastCkptAt = Date.now();
        stats.checkpoints++; stats.lazy = st.lazy.length;
        { const W = stats.ckptWall, wall = Date.now() - c.t0; W.n++; W.lastMs = wall; W.lastWorkMs = Math.round(c.ms); W.lastJobs = c.jobs | 0; W.lastJournalMB = Math.round(c.oldBytes / 104857.6) / 10;
          if (wall > W.maxMs) W.maxMs = wall; W.ahead = offload ? CKPT_AHEAD : 0; }   // v1524: a checkpoint's wall time against its work (save-stats)
      }
    } catch (e) { ckptAbort(c, e); return false; }
    stats.ckptActive = !!st.ckpt;
    ckptTime(c, kind, Date.now() - t0, t0);
    return true;
  }
  function ckptTime(c, kind, ms, at) { c.ms += ms; if (ms > stats.ckptMaxStepMs) stats.ckptMaxStepMs = ms; stats.ckptMs += ms;
    if (ms >= 200) { stats.ckptSlow.push({ kind, ms, at }); if (stats.ckptSlow.length > 8) stats.ckptSlow.shift(); } }   // v1490: which steps are slow (save-stats)
  function ckptAbort(c, e) {   // the committed state is untouched; what this checkpoint wrote goes; it starts again later
    if (st.ckpt !== c) return;
    for (const n of c.written) st.lazy.push(P(n)); st.ckpt = null; stats.ckptActive = false; stats.ckptAborted++; st.lastCkptAt = Date.now(); st.ckptRetryAt = Date.now() + 30000;   // a failing disk is not retried in a loop
    for (const [id, l] of c.frozen.u) { const cur = st.pend.u.get(id); st.pend.u.set(id, cur ? l.concat(cur) : l); }   // still to fold - keep it pending, older patches first
    for (const [k, s] of c.frozen.i) if (!st.pend.i.has(k)) st.pend.i.set(k, s);
    for (const [k, l] of c.frozen.p) { const cur = st.pend.p.get(k); st.pend.p.set(k, cur ? l.concat(cur) : l); }
    if (c.frozen.c !== null && st.pend.c === null) st.pend.c = c.frozen.c;
    console.error('world store: checkpoint stopped (' + (e && e.message) + ') - the journal keeps everything; it is retried');
  }
  function unlinkSome(n) { const b = st.lazy.splice(0, n); for (const f of b) { try { fs.unlinkSync(f); } catch (e) {} } stats.lazy = st.lazy.length; return b.length; }
  // the sync path (DB_STORE_IO=sync, tools): run a due checkpoint to the end
  function settle() { let guard = 0; while (step() && guard++ < 100000) {} unlinkSome(st.lazy.length); }
  /* v1490 GROUP COMMIT (S1 copy soak 4 Dec 2026: with the SSD shared by a busy neighbour one fsync took 100-500 ms, and every queued
     save paid its own - eight saves in the queue waited eight fsyncs, 2-2.5 s). The io worker appends the lines of every save already
     waiting (defer), then ONE fsync of the journal makes them all durable, and only then are any of them answered. */
  function deferSync(on) { st.defer = !!on; }
  function syncNow() { if (st.slowPending) { st.slowPending = false; slowDisk(); } if (!st.unsynced) return; const _ts = performance.now(); try { SAFE.fsyncFile(P(st.cur)); st.unsynced = false; stats.lineMs.sync += performance.now() - _ts; } catch (e) { st.broken = true; st.unsynced = false; throw e; } }
  return { memInfo, init, record, full, step, due, unlinkSome, settle, stats, deferSync, syncNow, scanPart, scanCommit, scanAbort, fullStart, fullPart, seedStep, get seeding() { return !!((seedTodo && seedTodo.length) || seedTexts.size) && !st.scan && !st.fp; }, get scanOpen() { return !!st.scan; },
    get gen() { return st.gen; }, get busy() { return !!st.ckpt || due(); }, get waiting() { const c = st.ckpt; return !!(c && c.running && (c.running >= CKPT_AHEAD || !(c.todo.length || c.ptodo.length))); }, setOffload(fn) { offload = typeof fn === 'function' ? fn : null; }, get lazyCount() { return st.lazy.length; }, state: () => cur() };
}

module.exports = { createEngine, shardOfN, parseJournal, foldJournals, applyUnits, applyPatches, applyPiece, lineHash, frame, J_FILE };
