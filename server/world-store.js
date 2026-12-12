'use strict';
/* v1037 PER-PLAYER STORAGE (Phil 5 Oct 2026: "do the real fix"). The war load test showed every server topping out on saving the
   WHOLE world once per batch of actions (25-38 MB copies: stringify + write of everything for a change to two players).

   Split store (DB_STORE=split): the world file becomes a small MANIFEST - the shared world (everything but players and receipts),
   plus the name of each of 512 player shard files in <DB_FILE>.d/. A shard holds its players and their request receipts (a
   receipt "<userId>:..." lives with that user). A save writes ONLY the shards it was told changed, each to a NEW file name, then
   swaps the manifest with one atomic rename. A crash at any point leaves the previous manifest, which names only complete files:
   a save is all or nothing, exactly as the one-file save was. Superseded shard files are removed after the swap.

   Without DB_STORE=split the server reads and writes the one-file world exactly as before. Either mode reads either format, so
   switching back is one restart (the next save writes the other format).

   v1127 SHARED-WORLD PIECES (Server 1 load test 11 Oct 2026: every save, partial ones too, rewrote the whole ~1 MB shared world in
   the manifest). In the pieces layout each top-level system of the shared world (chat, guilds, tokens, reports, feedback, wars,
   watch, dungeonProgress, tournaments, the shared receipts 'idem', ...) is its own file p-<key>-<gen>.json in <DB_FILE>.d/, and
   the manifest only names files. A save writes a piece only when it changed:
     - a save that declares its pieces (write(db, ids, pieces)) looks at those pieces only - a chat line writes the chat piece,
       a war march no piece at all;
     - a save that declares nothing (and every full save) compares every piece with what was last written and writes the ones
       that differ - the stringify stays, the disk write of unchanged systems goes.
   New piece files take the new gen and the manifest swap commits them with the shards: still all or nothing.

   Layouts and rollback:
     - pieces layout (default with DB_STORE=split): {__store:'split-v1', layout:'pieces-v1', shards:null, shardGens, pieces}
       (shardGens[s] = the gen of shard s's file <s>-<gen>.json - a number per shard keeps the manifest small).
       `shards` is null ON PURPOSE: code from before v1127 (59eaefba and older) reads '__store:split-v1', finds no shard names and
       refuses to start (SHARD_MISSING) instead of running a world without its players.
     - split-v1 layout (DB_STORE_PIECES=0, or `node server/world-store.js downgrade <DB_FILE>`): the v1037 manifest, shared world
       inline. Older code reads it.
   Any layout loads; the first save writes the configured one (the server forces a full save at boot when they differ).

   ROLLBACK to code from before v1127 (e.g. 59eaefba), as the v1037 split did it - the world must be split-v1 first:
     1. add DB_STORE_PIECES=0 to /etc/emberweave.env and restart once on THIS code: its boot save writes split-v1
        (check: `node server/world-store.js layout <DB_FILE>` prints split-v1);
        or, with the game stopped: `node server/world-store.js downgrade <DB_FILE>`;
     2. only then deploy the old code. Started on a pieces world, old code exits at once with "shard 0 is not in the manifest" and
        writes nothing - restore step 1 and start again. Backups (one plain JSON file) are unaffected by the layout.

   v1128 JOURNAL LAYOUT (S1 copy run 12 Oct 2026: a save rewrote whole 512-shard files, ~170 KB for one action, ~87 files a second
   at 2,000 players; 2048 / 8192 shards cut the bytes but stalled Windows seconds on file creation). With DB_STORE=split the server
   now writes {layout:'journal-v1', shards:null, baseGens, pieces, core, journals}: the 512 shard files are a BASE and every save
   APPENDS one line to <DB_FILE>.d/j-<n>.log with only what changed - each changed player as a patch (server/store-diff.js: changed
   fields, keys of big objects, elements of big arrays), each new receipt once, each changed shared piece as a patch. A war
   declaration on a 3,000-player world: 0.8 KB, no file created (v1127: one 33 KB shard file). The io worker folds the journal into
   the base in the background (server/store-journal.js: rotate, rebuild the touched shards, one manifest rename) once it holds
   DB_STORE_CKPT_BYTES (128 MB) or is DB_STORE_CKPT_MS (10 min) old. A torn last line (a crash mid-append) is cut off at boot.
   `shards:null` and no shardGens: c9f40cd8 and older refuse a journal world (SHARD_MISSING) instead of reading a stale base.

   ROLLBACK from v1128 (journal) to c9f40cd8 (v1127, pieces):
     1. add DB_STORE_JOURNAL=0 to /etc/emberweave.env and restart once on v1128: its boot save writes the pieces layout and drops the
        journals (check: `node server/world-store.js layout <DB_FILE>` prints pieces);
        or, with the game stopped: `node server/world-store.js downgrade <DB_FILE>` (split-v1 - c9f40cd8 and older read it);
     2. only then deploy c9f40cd8. Started on a journal world it exits at once with "shard 0 is not in the manifest" and writes
        nothing - do step 1 and start again.
   ROLLBACK from v1490 (journal-v2: lines may hold the rolling-log shift "q", server/store-diff.js) to v1489 or older: v1489 refuses a
   journal-v2 world ("shard 0 is not in the manifest", writes nothing). Do step 1 above on v1490 (DB_STORE_JOURNAL=0 restart, or
   `node server/world-store.js downgrade <DB_FILE>` with the game stopped), then deploy the older code; its first save writes journal-v1.
   To 59eaefba or older: DB_STORE_PIECES=0 (split-v1; the journal is off with it), as above. DB_STORE_IO=sync puts every file
   operation back on the main thread (server/store-io.js). */
const fs = require('fs'), path = require('path');
/* 512 (v1037): a war batch touching ~40 players rewrites ~8% of the world, not a third. v1127: DB_STORE_SHARDS changes it at a
   restart (a manifest from another count loads whole and the next save re-shards it). Measured 12 Oct on the 8500-player bench
   world under a war + chat mix: 2048 wrote 12 MB/s instead of 22 MB/s but each batch touched ~4x the files and the longest stall
   grew from 0.75 s to 2.5 s (Windows file creation) - 512 stays the default; try 2048 on Linux. */
const SHARDS = Math.max(16, Math.min(16384, +process.env.DB_STORE_SHARDS || 512)), FORMAT = 'split-v1', LAYOUT = 'pieces-v1';
const PIECE_KEY = /^[A-Za-z0-9_$]{1,64}$/, PIECE_FILE = /^p-([A-Za-z0-9_$]{1,64})-(\d+)\.json$/;
const STORE_FILE_RX = '^(\\d+-\\d+|p-[A-Za-z0-9_$]{1,64}-\\d+)\\.json$';   // v1128: every shard and piece file name (the sweep after a failed save)
const SAFE = require('./world-safety.js');   // v1183 world-load guard: durable writes, the .m manifest copies, recover
const STORE_IO = require('./store-io.js'), J = require('./store-journal.js'), DIFF = require('./store-diff.js'), crypto = require('crypto');
const JLAYOUT = 'journal-v2', JLAYOUTS = new Set(['journal-v1', 'journal-v2', 'journal-v3']);   // v1525: journal-v3 = lines may hold a deep piece patch "D" (server/store-diff.js DEEP PIECES) - v1524 and older refuse it   // v1128: base shards + an append-only per-player journal (server/store-journal.js). v1490: written as journal-v2 (lines may hold the rolling-log shift "q", server/store-diff.js); v1 is still read
/* v1134 PIECE DIRTY FLAGS (S1 copy run 12 Oct 2026 on 6bfeb24d: almost every save named no pieces, so prepareJournal stringified all
   ~20 shared pieces - ~3 MB: tokens 0.87, feedback 0.85, watch 0.72 MB, ipAccounts, byName, reports - only to find 19.8 of 20
   unchanged: 30-58 ms a save, a third of the main thread). The big pieces below are FLAGGED: a save looks at a flagged piece only
   when a route declared it (writeDB(ids, ['tokens'])) or the server marked it dirty (store.markPiece(k), server.js _dp() at every
   place that changes it). A save that names no pieces still compares the small unflagged ones (chat, guilds, wars, tournaments,
   dungeonProgress, meta, idem, ... - a few KB) and every piece it has not written yet. Safety net: every sweep slice (~1.9 s)
   compares ONE flagged piece in turn (all of them within ~15 s); a difference nobody marked is written there and counted
   (save-stats store.pieceMissed / pieceMissedNames) - a missing _dp() costs at most ~15 s of that piece, never the data.
   DB_STORE_PIECE_COMPARE=1 (server.js) = no flagged pieces: every save compares every piece again, as 6bfeb24d. */
const FLAGGED_PIECES = ['tokens', 'feedback', 'reports', 'watch', 'byName', 'ipAccounts', 'devices', 'guestByDevice', 'adminLog', 'dungeonProgress'];   // v1516: + adminLog (server.js adminLog() marks it), dungeonProgress (per player: a save of player X looks at key X - markOwned)

function shardOf(id) {   // FNV-1a over the id - stable across restarts and Node versions
  let h = 0x811c9dc5; const s = String(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % SHARDS;
}
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h + ':' + s.length; }   // v1127: has a sweep shard changed since it was written
// the shard file names a manifest commits: split-v1 names them, the pieces layout keeps one gen number per shard
function shardNamesOf(raw) { if (!raw) return null; if (Array.isArray(raw.shardGens)) { const o = {}; raw.shardGens.forEach((g, s) => { if (g > 0) o[s] = s + '-' + g + '.json'; }); return o; } return raw.shardFiles || raw.shards || null; }
function ownerOf(key) { const i = String(key).indexOf(':'); return i > 0 ? key.slice(0, i) : null; }

function create(file, opts) {
  opts = opts || {};
  const dir = opts.dir || file + '.d', mdir = file + '.m';   // v1183: .m holds a hard link to each committed manifest (recover reads it); opts.dir: recover loads a .m copy against the live .d
  const sync = opts.fsync !== false && process.env.DB_FSYNC !== '0';   // v1183: durable saves - DB_FSYNC=0 only for dev timing runs
  const st = { split: !!opts.split, verify: !!opts.verify, pieces: opts.pieces !== false, gen: 0, names: null, last: null,
    pnames: null, plast: new Map(), pflag: new Set(), layout: null, shash: new Map(), broken: false,
    usig: new Map(), psig: new Map(), rk: new Map(), vhash: null, dirty: new Set(), jcore: null, jstate: null, jinitSent: false, jfiles: null,
    manCopy: null, known: new Set(), light: new Map(), rdirty: new Set(), plan: null, waiting: [], scanNext: null,   // v1516 (see prepareJournal / plans)
    stats: { lastSyncMs: 0, durable: sync, full: 0, partial: 0, shardsWritten: 0, lastMs: 0, lastShards: 0, lastFullAt: 0, undeclared: 0, undeclaredIds: [],
      piecesWritten: 0, piecesSkipped: 0, slices: 0, sweepSkipped: 0, lastPieces: [], bytes: { shards: 0, pieces: 0, manifest: 0 }, undeclaredPieces: 0, undeclaredPieceNames: [], mainMs: 0, mainMaxMs: 0, io: null, unitsWritten: 0, unitsSkipped: 0, receiptsWritten: 0, sweepLooked: 0, dirtyNow: 0 } };
  /* v1516: the patches are made by the journal engine (io worker) now - what it wrote / skipped and the journal bytes are its counts */
  { const own0 = { unitsWritten: 0, unitsSkipped: 0, sweepSkipped: 0 }, jn = () => (st.stats.io && st.stats.io.journal) || null;
    for (const k of Object.keys(own0)) Object.defineProperty(st.stats, k, { enumerable: true, get() { const j = jn(); return own0[k] + ((j && j[k]) | 0); }, set(v) { const j = jn(); own0[k] = v - ((j && j[k]) | 0); } });
    Object.defineProperty(st.stats.bytes, 'journal', { enumerable: true, get() { const j = jn(); return (j && j.appendBytes) | 0; }, set() {} }); }
  Object.assign(st.stats, { sweepDeferred: 0, lightWrites: 0, scans: 0, scanPlayers: 0, stepsOver100: 0, unitsSent: 0, textBytes: 0 });
  Object.assign(st.stats, { piecesLooked: 0, pieceBytesLooked: 0, pieceAudits: 0, pieceMissed: 0, pieceMissedNames: [], piecesMarked: 0 });   // v1134
  const FLAGGED = new Set(Array.isArray(opts.flagged) ? opts.flagged : FLAGGED_PIECES);
  /* v1525 DEEP PIECES (server/store-diff.js): opts.deep = {pieceKey: {rec: [[path...]], stamp(pathArr, node), frozen: [key]}} - journal
     layout only; such a piece is compared node by node and a save writes only what changed (a "D" patch). An audit walk (no shortcuts)
     runs in every scan and on sweep slice 0. save-stats store.deep: walks, nodes walked / skipped, bytes written, audit misses. */
  const DEEP = new Map(); for (const [k, sp] of Object.entries(opts.deep || {})) if (PIECE_KEY.test(k) && sp && Array.isArray(sp.rec)) DEEP.set(k, Object.assign({}, sp, { frozen: new Set(sp.frozen || []), frozenKids: new Set(sp.frozenKids || []) }));
  const deepOf = k => (opts.journal === true && st.split && st.pieces) ? DEEP.get(k) : undefined;
  const pieceSigText = (k, val) => { const sp = deepOf(k); if (sp) { const r = DIFF.deepSeed(val, sp); return { sig: r.sig, text: r.text }; } const text = JSON.stringify(val); return { sig: DIFF.diff({ v: val }, null).sig, text }; };
  st.pdirty = new Set(); st.psub = new Map(); let auditNext = 0;
  /* v1134 RECEIPT INDEX (S1 copy run 14 Oct 2026: with the piece compare gone, receiptsOf - every save walking EVERY request receipt
     of the world (~100k after two minutes at 2,500 players, an hour of them on a real server) to find the few of the saved players -
     was 14% of the main thread). The server notes each receipt it writes (noteReceipt, server.js _rkn); a save then looks only at
     the receipts it wrote before for its players plus the ones noted since. The whole table is still walked when the receipt table
     object was replaced, after a load / full save, and on sweep slice 0 (every ~30 s) - that walk also picks up a receipt nobody noted. */
  st.rnew = new Map(); st.rcore = new Set(); st.idemRef = null; st.rscan = true;   // v1134: flagged pieces marked dirty (whole / by key) since they were last looked at; the next one the sweep audits
  /* v1134: the pieces a partial save looks at. declared (a Set) = the pieces the save named; null = not known. `written` = the pieces
     with a last-written copy. A piece never written is always looked at; a flagged one only when declared or marked. Returns the
     pieces to compare whole, and (subs, journal only) the object pieces marked by key: only those keys are looked at. */
  function lookAt(keys, declared, written, bySub) {
    const out = new Set(), subs = new Map();
    for (const k of keys) {
      if (!written(k) || st.pdirty.has(k)) out.add(k);
      else if (declared ? declared.has(k) : !FLAGGED.has(k)) out.add(k);
      else if (st.psub.has(k)) { if (bySub) subs.set(k, st.psub.get(k)); else out.add(k); }
    }
    for (const k of out) { st.pdirty.delete(k); st.psub.delete(k); }
    for (const k of subs.keys()) st.psub.delete(k);
    return { out, subs };
  }
  // v1134: on a sweep slice, the next flagged piece (round robin) that this save does not already look at
  function auditKey(keys, looked, written) {
    const list = [...FLAGGED].filter(k => keys.has(k) && !looked.has(k) && written(k)); if (!list.length) return null;
    return list[(auditNext++) % list.length];
  }
  function noteMissed(k) { const S = st.stats; S.pieceMissed++; S.pieceMissedNames = S.pieceMissedNames.concat([k]).slice(-20);
    console.error('world store: shared piece ' + k + ' changed with no save naming it and no _dp() mark - written by the sweep audit'); }
  /* v1134: the journal patch of an object piece for the keys marked (store-diff 'o' patch of {"v":value}); null = none changed;
     false = not possible here (no key signature yet, not a plain object, or marked whole meanwhile) - the caller compares it whole.
     The piece's signature moves forward key by key; its last-written text becomes unknown (null) - an audit then diffs instead. */
  function subPatch(k, val, keys) {
    if (deepOf(k)) return false;   // v1525: a deep piece is compared node by node (pieceLines) - never a key patch
    const ps = st.psig.get(k), e = ps && ps.get('v');
    if (!e || e.k !== 'o' || !DIFF.plain(val) || keys.has(null)) return false;
    const sets = [], dels = [];
    for (const sk of keys) {
      const s = Object.prototype.hasOwnProperty.call(val, sk) ? DIFF.J(val[sk]) : undefined;
      if (s === undefined) { if (e.m.has(sk)) { dels.push(sk); e.m.delete(sk); } continue; }
      const g = DIFF.sig(s); if (e.m.get(sk) !== g) { sets.push(JSON.stringify(sk) + ':' + s); e.m.set(sk, g); if (e.r) e.r.delete(sk); }   // v1490: no shift proof for a key written here
    }
    if (!sets.length && !dels.length) return null;
    return '{"o":{"v":{"s":{' + sets.join(',') + '}' + (dels.length ? ',"x":' + JSON.stringify(dels) : '') + '}}}';
  }
  const JOURNAL = st.split && st.pieces && opts.journal === true;
  /* v1516 knobs: opts.scan (the server: DB_STORE_SCAN=0 = off) - a save that names no players is a whole-world scan in steps, not a
     full save; DB_STORE_STEP_MS - the main-thread budget of one step of a scan / full save; DB_STORE_SWEEP_BUDGET_MS - of the
     dirty players one sweep slice writes (the rest wait for the next slice); DB_STORE_SEED=0 - no background signatures after boot. */
  const FIELD_SAMPLE = Math.max(0, process.env.DB_STORE_FIELD_SAMPLE === undefined ? 32 : +process.env.DB_STORE_FIELD_SAMPLE || 0);   // v1524 (fieldSample)
  const PLAN_TARGET_MS = Math.max(0, +(process.env.DB_STORE_PLAN_TARGET_MS == null ? 3000 : process.env.DB_STORE_PLAN_TARGET_MS) || 0), STEP_MAX_MS = Math.max(5, +process.env.DB_STORE_STEP_MAX_MS || 150);   // v1526 (see the plan tick)
  /* v1526f STEP CAP (launch drill run C, S1 CPU profile 14:29-14:31: the scan's steps ran 40-57 ms each and back to back - 36% of the game
     thread, every reply waiting behind a step). Every step of a scan / full save in steps is cut at DB_STORE_STEP_CAP_MS (25 ms; checked
     after each player, so one player over at most) whatever the plan tick asks for; the event loop answers between steps (setImmediate).
     A scan takes more turns; a save naming its players passes it (v1526c). DB_STORE_STEP_CAP_MS=0 = v1526e (40-150 ms steps). */
  const STEP_CAP_MS = process.env.DB_STORE_STEP_CAP_MS === '0' ? 0 : Math.max(2, +process.env.DB_STORE_STEP_CAP_MS || 25);
  /* v1526c NAMED SAVES PASS AN OPEN SCAN (load copy 12 Dec, QF and SF opens: replies held ~15 s with the game thread idle - every save that
     named its players waited in st.waiting while a whole-world scan was open, and the server cut no new batch while the scan was in flight).
     A save that names its players (no sweep slice) now goes to the io worker at once, once the scan's receipt walk is done (a named save
     during the walk would walk the receipts again). The scan's commit must not land an older state over it: the io worker moves the scan's
     lines of the same players and receipts into a line written just BEFORE the named one, and this thread moves the scan's patches of the
     pieces the named save also writes there too - every patch still applies on top of the one before it, in journal order. A full save in
     steps (after a failure / a layout change) still holds every save. SAVE_NAMED_BYPASS=0 = held as v1526b. save-stats store.namedDuringScan. */
  const NAMED_BYPASS = process.env.SAVE_NAMED_BYPASS !== '0';
  /* tests only: DB_STORE_SCAN_HOLD_MS keeps a scan open that long after its players (and its first shared piece) are cut - a slow scan */
  const SCAN_HOLD_MS = Math.max(0, +process.env.DB_STORE_SCAN_HOLD_MS || 0);
  const SPLIT_ENDS = process.env.DB_STORE_SPLIT_ENDS !== '0';   // v1526b: a scan's receipt walk and its shared pieces in turn-sized steps too (see scanStep)
  const SCAN = opts.scan === true, STEP_MS = Math.max(5, +process.env.DB_STORE_STEP_MS || 40), SWEEP_BUDGET_MS = Math.max(5, +process.env.DB_STORE_SWEEP_BUDGET_MS || 25), SEED = process.env.DB_STORE_SEED !== '0';   // v1128: the journal layout (the server turns it on; DB_STORE_JOURNAL=0 = the v1127 pieces layout)
  const configured = () => JOURNAL ? 'journal' : (st.pieces ? 'pieces' : 'split-v1');
  /* v1128: opts.io = 'worker' (the file work of every save on the store io worker thread) or 'sync' (default: on this thread) */
  let _io = null;
  const io = () => { if (!_io) { _io = STORE_IO.create({ mode: opts.io === 'worker' ? 'worker' : 'sync', onFailure: e => { st.broken = true; if (opts.onFailure) opts.onFailure(e); },
    onWorkerLost: () => { st.broken = true; st.jinitSent = false;   // file names restart well past any gen the lost worker used (it may still be finishing an unlink)
      const g = Math.max(st.jstate ? st.jstate.gen | 0 : 0, (_io && _io.stats.journal && _io.stats.journal.gen) | 0, st.gen | 0) + 1000;
      st.jstate = { gen: g, baseGens: [], pieces: {}, core: '{}', journals: [] }; } }); st.stats.io = _io.stats; } return _io; };   // the worker died: saves go on on this thread - the journal engine starts here with a full save
  const idShard = new Map();
  const sh = id => { let s = idShard.get(id); if (s === undefined) { s = shardOf(id); if (idShard.size > 500000) idShard.clear(); idShard.set(id, s); } return s; };

  // the content of every shard in `want` (a Set of shard numbers, or null = all) plus the shared world
  function split(db, want) {
    const parts = new Map(), users = db.users || {}, idem = db.idem || {}, coreIdem = {};
    const part = s => { let p = parts.get(s); if (!p) { p = { users: {}, idem: {} }; parts.set(s, p); } return p; };
    if (!want) for (let s = 0; s < SHARDS; s++) part(s);
    for (const id of Object.keys(users)) { const s = sh(id); if (!want || want.has(s)) part(s).users[id] = users[id]; }
    for (const k of Object.keys(idem)) {
      const o = ownerOf(k);
      if (o !== null && Object.prototype.hasOwnProperty.call(users, o)) { const s = sh(o); if (!want || want.has(s)) part(s).idem[k] = idem[k]; }
      else coreIdem[k] = idem[k];
    }
    const core = {}; for (const k of Object.keys(db)) if (k !== 'users' && k !== 'idem') core[k] = db[k];
    core.idem = coreIdem;
    return { parts, core };
  }

  function readText(name, what) {
    try { return fs.readFileSync(path.join(dir, name), 'utf8'); }
    catch (err) { const e = Error('world store: ' + what + ' file ' + name + ' unreadable (' + err.message + ')'); e.code = 'SHARD_MISSING'; throw e; }
  }

  function load() {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    st.pnames = null; st.plast = new Map(); st.pflag = new Set(); st.shash = new Map(); st.pdirty.clear(); st.psub.clear();
    if (!raw || raw.__store !== FORMAT) { st.names = null; st.layout = 'file'; st.jstate = null; st.jinitSent = false; return raw; }   // the one-file world: the next split save writes every shard
    const jl = JLAYOUTS.has(raw.layout), pieced = raw.layout === LAYOUT || jl;
    const shardNames = jl ? (Array.isArray(raw.baseGens) ? Object.fromEntries(raw.baseGens.map((g, s) => [s, g > 0 ? s + '-' + g + '.json' : null]).filter(x => x[1])) : null) : shardNamesOf(raw);
    const db = Object.assign({}, raw.core || {});
    if (pieced) {
      st.pnames = new Map();
      for (const [k, name] of Object.entries(raw.pieces || {})) {
        if (!PIECE_KEY.test(k)) continue;
        let p; const text = readText(name, 'piece');
        try { p = JSON.parse(text); } catch (err) { const e = Error('world store: piece file ' + name + ' unreadable (' + err.message + ')'); e.code = 'SHARD_MISSING'; throw e; }
        db[k] = p; st.pnames.set(k, name); st.plast.set(k, text);
      }
    }
    const idem = Object.assign({}, db.idem || {}); db.users = {};
    const count = raw.count || 128;   // a manifest written with another shard count loads whole; the next save re-shards it
    for (let s = 0; s < count; s++) {
      const name = shardNames && shardNames[s];
      if (!name) { const e = Error('world store: shard ' + s + ' is not in the manifest'); e.code = 'SHARD_MISSING'; throw e; }
      let p; try { const text = readText(name, 'shard'); p = JSON.parse(text); st.shash.set(s, fnv(text)); }
      catch (err) { if (err.code === 'SHARD_MISSING') throw err; const e = Error('world store: shard file ' + name + ' unreadable (' + err.message + ')'); e.code = 'SHARD_MISSING'; throw e; }
      Object.assign(db.users, p.users || {}); Object.assign(idem, p.idem || {});
    }
    db.idem = idem; st.gen = raw.gen | 0; st.manCopy = 'manifest-' + st.gen + '.json'; st.names = count === SHARDS ? Object.assign({}, shardNames) : null;
    st.layout = jl ? 'journal' : pieced ? 'pieces' : 'split-v1';
    if (jl) {   // v1128: the journals after the base, in order - the latest unit of each player, value of each piece, inline core
      const f = J.foldJournals(dir, raw.journals || []);
      for (const [id, list] of f.units) { const u = J.applyPatches(db.users[id], list); if (u === null) delete db.users[id]; else db.users[id] = u; }
      for (const [k, v] of f.receipts) { if (v === null) delete db.idem[k]; else db.idem[k] = v; }
      for (const [k, list] of f.pieces) {
        if (k === 'idem') { const core = {}; for (const x of Object.keys(db.idem)) { const o = ownerOf(x); if (!(o !== null && Object.prototype.hasOwnProperty.call(db.users, o))) { core[x] = db.idem[x]; delete db.idem[x]; } }
          const v = J.applyPiece(core, list); if (v) Object.assign(db.idem, v); continue; }
        const v = J.applyPiece(db[k], list); if (v === undefined) delete db[k]; else db[k] = v; }
      if (f.core !== undefined) { for (const k of Object.keys(db)) if (k !== 'users' && k !== 'idem' && !PIECE_KEY.test(k)) delete db[k]; Object.assign(db, f.core); }
      st.jfiles = (raw.journals || []).slice(); st.stats.journalLines = f.lines; st.stats.journalTorn = f.tornAt ? 1 : 0;
    }
    st.jstate = { gen: raw.gen | 0, baseGens: count === SHARDS && shardNames ? Array.from({ length: SHARDS }, (_, s) => shardNames[s] ? +String(shardNames[s]).split('-')[1].split('.')[0] : 0) : [],
      pieces: pieced ? Object.assign({}, raw.pieces || {}) : {}, core: JSON.stringify(raw.core || {}), journals: jl ? (raw.journals || []).slice() : [], v3: raw.layout === 'journal-v3' };
    st.jinitSent = false;
    if (JOURNAL && jl && st.names) seedUnits(db, st.verify);
    if (!st.names) { st.pnames = null; st.plast = new Map(); }   // re-sharded on the next save: every piece is written too
    st.stats.lastFullAt = Date.now();   // what is on disk is the whole world: the sweep clock starts here
    return db;
  }

  // a server boot in split mode: shard and piece files no manifest names are leftovers of a save that never committed
  function sweepOrphans() {
    if (!st.names) return 0; const keep = new Set([...Object.values(st.names), ...(st.pnames ? st.pnames.values() : []), ...(st.jfiles || [])]); let n = 0;
    let files = []; try { files = fs.readdirSync(dir); } catch (e) { return 0; }
    for (const f of files) if ((/^\d+-\d+\.json$/.test(f) || PIECE_FILE.test(f) || J.J_FILE.test(f)) && !keep.has(f)) { try { fs.unlinkSync(path.join(dir, f)); n++; } catch (e) {} }
    try { for (const f of fs.readdirSync(mdir)) if (/^manifest-\d+\.json$/.test(f) && f !== st.manCopy) { try { fs.unlinkSync(path.join(mdir, f)); } catch (e) {} } } catch (e) {}   // v1183: copies of saves that never committed
    return n;
  }

  /* userIds: null = save everything; else the players whose data (or receipts) changed. dirtyPieces: null/undefined = the shared
     systems that changed are not known (every piece is compared with what was last written); a Set/array of keys = only these can
     have changed.
     v1128: prepare() runs on the main thread - it decides what changed, stringifies it and moves the store's own record (gen, file
     names, hashes) forward at once, so the next save builds on this one even before it is on disk; the file work is one job for the
     store io (server/store-io.js): written by the io worker for writeAsync(), waited for by write(). A job that fails marks the
     store broken: the next save writes every shard and piece under new names and sweeps whatever its manifest does not name. */
  function prepare(db, userIds, dirtyPieces, slice) {   // v1127: slice {slice, of} = a sweep slice - every shard s with s % of === slice too
    if (JOURNAL) return prepareJournal(db, userIds, dirtyPieces, slice);
    const t0 = Date.now(), S = st.stats, broken = st.broken;
    const full = !userIds || !st.names || broken || st.layout === 'journal';   // v1128: leaving the journal layout rewrites every shard
    let want = null, sweepOnly = null;
    if (!full) { want = new Set(); for (const id of userIds) want.add(sh(id));
      if (slice && slice.of > 0) { sweepOnly = new Set(); S.slices++;   // v1128: only the shards of players marked dirty - a clean shard is never stringified
        for (const id of st.dirty) { const s = sh(id); if (!want.has(s)) { want.add(s); sweepOnly.add(s); } } S.sweepLooked += sweepOnly.size; } }
    const { parts, core } = split(db, want);
    if (!full && slice && slice.of > 0) st.dirty.clear(); else if (!full) for (const id of userIds) st.dirty.delete(id); else st.dirty.clear();   // what this save looks at is on its way to disk
    S.dirtyNow = st.dirty.size;
    const gen = ++st.gen, names = Object.assign({}, broken ? {} : (st.names || {})), ops = [{ mk: dir }], strs = st.verify ? new Map() : null, newHash = new Map();
    let pnext = null, pstr = null, inline = core, considered = null;
    if (st.pieces) {
      inline = {}; pnext = new Map(broken ? [] : (st.pnames || [])); pstr = new Map();
      const keys = new Set(); for (const k of Object.keys(core)) { if (core[k] === undefined) continue; if (PIECE_KEY.test(k)) keys.add(k); else inline[k] = core[k]; }
      for (const k of [...pnext.keys()]) if (!keys.has(k)) pnext.delete(k);   // a system that left the world: its file goes
      const declared = dirtyPieces ? new Set(dirtyPieces) : null;
      const written = k => !!(st.pnames && st.pnames.has(k) && st.plast.has(k));
      if (full || !st.pnames) { considered = keys; st.pdirty.clear(); st.psub.clear(); }
      else considered = lookAt(keys, declared, written, false).out;   // v1134: flagged pieces only when named or marked (a piece file is written whole)
      const audit = (!full && st.pnames && slice && slice.of > 0) ? auditKey(keys, considered, written) : null;
      for (const k of considered) {
        const s = JSON.stringify(core[k]); S.piecesLooked++; S.pieceBytesLooked += s ? s.length : 0;
        if (!broken && st.pnames && st.pnames.has(k) && st.plast.get(k) === s) { S.piecesSkipped++; continue; }
        pstr.set(k, s);
      }
      if (audit) { const s = JSON.stringify(core[audit]); S.pieceAudits++; S.pieceBytesLooked += s ? s.length : 0;
        if (st.plast.get(audit) !== s) { noteMissed(audit); pstr.set(audit, s); considered.add(audit); } }
    }
    let shardBytes = 0, pieceBytes = 0;
    for (const [s, p] of parts) {
      const str = JSON.stringify(p), hsh = fnv(str);
      if (sweepOnly && sweepOnly.has(s) && st.names && st.names[s] && st.shash.get(s) === hsh) { S.sweepSkipped++; continue; }   // v1127: a sweep shard that did not change keeps its file
      const name = s + '-' + gen + '.json';
      ops.push({ w: path.join(dir, name), s: str }); names[s] = name; shardBytes += str.length; newHash.set(s, hsh);
      if (strs) strs.set(s, str);
    }
    if (pstr) for (const [k, s] of pstr) { const name = 'p-' + k + '-' + gen + '.json'; ops.push({ w: path.join(dir, name), s }); pnext.set(k, name); pieceBytes += s.length; }
    const tmp = file + '.store.tmp';
    const man = st.pieces ? JSON.stringify({ __store: FORMAT, layout: LAYOUT, gen, count: SHARDS, shards: null, shardGens: Array.from({ length: SHARDS }, (_, s) => +String(names[s]).split('-')[1].split('.')[0]), pieces: Object.fromEntries(pnext), core: inline })
      : JSON.stringify({ __store: FORMAT, gen, count: SHARDS, shards: names, core });
    // v1183: a second name for this manifest in .m (hard link, no extra bytes) for `recover`; every new file and the manifest are
    // flushed to the disk (ONE syncfs, not an fsync per file) BEFORE the swap, and the swap itself is flushed (its directory)
    const manCopy = 'manifest-' + gen + '.json', written = ops.filter(o => o.w).map(o => o.w).concat([tmp]);
    ops.push({ w: tmp, s: man }, { link: tmp, to: path.join(mdir, manCopy), mk: mdir });
    if (sync) ops.push({ flush: dir, files: written, dirs: [dir, mdir, path.dirname(file)] });
    ops.push({ r: tmp, to: file });
    if (sync) ops.push({ fsyncDir: path.dirname(file) });
    // what this save supersedes is removed once it has committed (lazily, by the io worker); after a failure, a sweep instead
    const lazy = [];
    if (broken) ops.push({ sweep: dir, keep: [...Object.values(names), ...(pnext ? pnext.values() : [])], rx: STORE_FILE_RX });
    else {
      const old = st.names || {};
      if (st.jfiles) { for (const f of st.jfiles) lazy.push(path.join(dir, f)); st.jfiles = null; }   // v1128: back from the journal layout - its journals go
      for (const s of Object.keys(names)) if (old[s] && old[s] !== names[s]) lazy.push(path.join(dir, old[s]));
      if (st.manCopy && st.manCopy !== manCopy) lazy.push(path.join(mdir, st.manCopy));   // v1183: the previous save's manifest copy
      if (st.pnames) for (const [k, f] of st.pnames) if (!pnext || pnext.get(k) !== f) lazy.push(path.join(dir, f));   // superseded or removed pieces (all of them when going back to split-v1)
    }
    // the store's record moves forward now: the next save builds on this one
    st.broken = false; st.manCopy = manCopy;
    st.names = names; for (const [s, h] of newHash) st.shash.set(s, h); S.lastShards = newHash.size;
    if (st.pieces) { st.pnames = pnext; for (const [k, s] of pstr) { st.plast.set(k, s); st.pflag.delete(k); } for (const k of [...st.plast.keys()]) if (!pnext.has(k)) st.plast.delete(k); st.layout = 'pieces'; }
    else { st.pnames = null; st.plast = new Map(); st.layout = 'split-v1'; }
    const ms = Date.now() - t0;
    if (full) { S.full++; S.lastFullAt = Date.now(); } else S.partial++;
    S.shardsWritten += newHash.size; S.lastMs = ms; S.mainMs += ms; if (ms > S.mainMaxMs) S.mainMaxMs = ms;
    S.piecesWritten += pstr ? pstr.size : 0; S.lastPieces = pstr ? [...pstr.keys()] : ['(inline)'];
    S.bytes.shards += shardBytes; S.bytes.pieces += pieceBytes; S.bytes.manifest += man.length;
    if (strs) verifyAfter(db, strs, full);
    if (st.verify && st.pieces && considered && !full) verifyPieces(core, considered);
    return { ops, lazy };
  }
  /* ---------------- v1128 journal layout (server/store-journal.js): a save appends what changed ----------------
     The main thread stringifies each changed player and each NEW receipt (a receipt is written once, when it is made, and as null
     when it goes); the engine (io worker) appends them as one journal line and folds the journal into the 512 base shards in the
     background. st.usig = each player's diff signature as last written (server/store-diff.js) - a save writes only the fields / keys
     / array elements that changed; st.rk = the receipt keys written for each player. */
  const md5 = s => crypto.createHash('md5').update(s).digest('base64');
  // receipt keys grouped by owner for the players in `want` (null = every player); the rest are the shared receipts ('idem' piece)
  function receiptsOf(db, want) {
    const users = db.users || {}, idem = db.idem || {}, by = new Map(), coreIdem = {};
    for (const k of Object.keys(idem)) {
      const o = ownerOf(k);
      if (o !== null && Object.prototype.hasOwnProperty.call(users, o)) { if (!want || want.has(o)) { const a = by.get(o); if (a) a.push(k); else by.set(o, [k]); } }
      else coreIdem[k] = idem[k];
    }
    return { by, coreIdem };
  }
  /* v1526b: the receipt walk a scan did in steps (scanStep), checked against the world as it is now: a receipt gone since is dropped,
     an owner that left (or joined) moves its receipts to (or from) the shared ones, values are read now */
  function walkResult(db, W) {
    const users = db.users || {}, idem = db.idem || {}, by = new Map(), coreIdem = {};
    for (const [o, ks] of W.by) { const live = ks.filter(k => own(idem, k)); if (!live.length) continue; if (own(users, o)) by.set(o, live); else for (const k of live) coreIdem[k] = idem[k]; }
    for (const k of Object.keys(W.core)) { if (!own(idem, k)) continue; const o = ownerOf(k); if (o !== null && own(users, o)) { const a = by.get(o); if (a) a.push(k); else by.set(o, [k]); } else coreIdem[k] = idem[k]; }
    return { by, coreIdem };
  }
  // v1134: the receipts of the players in `cand` without walking the whole table (see RECEIPT INDEX); null = walk it (receiptsOf)
  function receiptsIndexed(db, cand, slice) {
    const users = db.users || {}, idem = db.idem || {}, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    if (st.rscan || db.idem !== st.idemRef || (slice && slice.of > 0 && slice.slice === 0)) {
      const W = st.rwalk; st.rwalk = null;
      const all = (W && W.done && W.idem === db.idem) ? walkResult(db, W) : receiptsOf(db, null), noted = W ? st.rnew : null, rc0 = W ? st.rcore : null, by = new Map();
      st.rcore = new Set(Object.keys(all.coreIdem)); st.idemRef = db.idem; st.rscan = !!(W && W.overflow); st.rnew = new Map();
      if (rc0) for (const k of rc0) if (own(idem, k) && !st.rcore.has(k)) { const o = ownerOf(k); if (o === null || !own(users, o)) { st.rcore.add(k); all.coreIdem[k] = idem[k]; } }   // v1526b: shared receipts noted while the walk was in steps
      for (const [o, ks] of all.by) { if (cand.has(o)) { by.set(o, ks); continue; } const had = st.rk.get(o), nw = ks.filter(k => !(had && had.has(k)));   // a receipt nobody noted waits for its player's next save
        if (nw.length) st.rnew.set(o, new Set(nw)); }
      if (noted) for (const [o, set] of noted) {   // v1526b: receipts noted while the walk was in steps (made after its key list was taken)
        if (cand.has(o) && own(users, o)) { const ks = by.get(o) || []; for (const k of set) if (own(idem, k) && !ks.includes(k)) ks.push(k); if (ks.length) by.set(o, ks); continue; }
        let s = st.rnew.get(o); if (!s) st.rnew.set(o, s = new Set()); for (const k of set) s.add(k); }
      const r = { by, coreIdem: all.coreIdem };
      st.stats.receiptScans = (st.stats.receiptScans | 0) + 1; return r; }
    for (const [o, set] of st.rnew) if (!own(users, o)) { for (const k of set) st.rcore.add(k); st.rnew.delete(o); }   // an owner that is no player: a shared receipt
    const by = new Map(), coreIdem = {};
    for (const id of cand) { if (!own(users, id)) continue; const had = st.rk.get(id), nw = st.rnew.get(id), ks = [];
      if (had) for (const k of had) if (own(idem, k)) ks.push(k);
      if (nw) { for (const k of nw) if (own(idem, k) && !(had && had.has(k))) ks.push(k); st.rnew.delete(id); }
      if (ks.length) by.set(id, ks); }
    for (const k of st.rcore) { if (!own(idem, k)) { st.rcore.delete(k); continue; } const o = ownerOf(k); if (o !== null && own(users, o)) continue; coreIdem[k] = idem[k]; }
    return { by, coreIdem };
  }
  const vclean = u => JSON.stringify(u, (k, v) => k === 'lastSeen' ? undefined : v);   // DB_STORE_VERIFY: presence is not saved per request
  // the shared world: piece values (PIECE_KEY) and the inline rest, as the pieces layout splits it
  function coreParts(db, coreIdem) {
    const keys = new Set(), inline = {};
    for (const k of Object.keys(db)) { if (k === 'users' || db[k] === undefined) continue; const v = k === 'idem' ? coreIdem : db[k]; if (PIECE_KEY.test(k)) keys.add(k); else inline[k] = v; }
    if (!keys.has('idem')) keys.add('idem');
    return { keys, inline, val: k => k === 'idem' ? coreIdem : db[k] };
  }
  function jcfg() { return { file, dir, mdir, sync, shards: SHARDS, ckptBytes: +process.env.DB_STORE_CKPT_BYTES || 0, ckptMs: +process.env.DB_STORE_CKPT_MS || 0, seed: SEED }; }
  function jinitOp() { if (st.jinitSent) return null; st.jinitSent = true;
    const m = st.jstate || { gen: st.gen | 0, baseGens: [], pieces: {}, core: '{}', journals: [] };
    return { j: 'init', m, cfg: jcfg() }; }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const stepTime = (ms) => { const S = st.stats; S.lastMs = ms; S.mainMs += ms; if (ms > S.mainMaxMs) S.mainMaxMs = ms; if (ms > 100) S.stepsOver100 = (S.stepsOver100 | 0) + 1; };
  /* v1516: one player for a journal save - its whole JSON text (the io worker diffs it, server/store-journal.js), or null when it is
     gone and was on disk. `covered` = every player this save wrote whole or as gone. */
  function unitOf(users, id, sweep, units, covered) {
    covered.add(id);
    if (!own(users, id)) { if (st.known.has(id)) { units.push([id, null]); st.known.delete(id); if (st.vhash) st.vhash.delete(id); } return 0; }
    const t = JSON.stringify(users[id]); units.push([id, t, 'T', sweep]); st.known.add(id); st.light.delete(id);
    if (FIELD_SAMPLE && (st.fieldN = (st.fieldN | 0) + 1) % FIELD_SAMPLE === 0) fieldSample(users[id], t.length);
    if (st.vhash) st.vhash.set(id, md5(vclean(users[id])));
    return t.length;
  }
  /* v1524 MEASUREMENT (save prep on the game thread - test3h siege profile: unitOf 12.9 %, pieceLines 3.1 %): every DB_STORE_FIELD_SAMPLE-th
     player written (32; 0 = off) adds the size of each of its top-level fields (and of led's fields) to save-stats store.prep.fields - which
     parts of a player each save re-serializes. Costs one more stringify of the sampled player only. */
  function fieldSample(u, total) { const P = st.stats.prep || (st.stats.prep = {}), F = P.fields || (P.fields = {}); P.sampled = (P.sampled | 0) + 1; P.sampledBytes = (P.sampledBytes || 0) + total;
    const add = (k, v) => { let n = 0; try { const j = JSON.stringify(v); n = j === undefined ? 0 : j.length; } catch (e) {} if (n >= 64) F[k] = (F[k] || 0) + n; };
    for (const k of Object.keys(u)) { if (k === 'led' && u.led && typeof u.led === 'object') { for (const k2 of Object.keys(u.led)) add('led.' + k2, u.led[k2]); } else add(k, u[k]); }
    const keys = Object.keys(F); if (keys.length > 80) { keys.sort((a, b) => F[a] - F[b]); for (const k of keys.slice(0, keys.length - 60)) delete F[k]; } }
  // the receipt lines of the players in rcand (new receipts once, gone ones as null) - v1128 rules, v1134 index
  function receiptLines(db, rcand, slice) {
    const users = db.users || {}, idem = db.idem || {}, out = [];
    const { by, coreIdem } = receiptsIndexed(db, rcand, slice);
    for (const id of rcand) {
      const had = st.rk.get(id);
      if (!own(users, id)) { if (had) { for (const k of had) out.push([k, null]); st.rk.delete(id); } continue; }
      const keys = by.get(id) || [], now = new Set(keys);
      for (const k of keys) if (!had || !had.has(k)) out.push([k, JSON.stringify(idem[k])]);
      if (had) for (const k of had) if (!now.has(k)) out.push([k, null]);
      if (keys.length) st.rk.set(id, now); else st.rk.delete(id);
    }
    return { receipts: out, coreIdem };
  }
  /* v1516 OWNED PIECE KEYS: DB.dungeonProgress[id] is player id's Vault climb. It is a flagged piece now (its ~0.3 KB per player was
     stringified whole - ~0.6 MB at 2,000 players - by every save that named no pieces); a save that writes a player also looks at that
     player's key (a per-key patch). Any other change is still caught by the sweep audit and counted (pieceMissed). */
  function markOwned(db, ids) {
    if (!FLAGGED.has('dungeonProgress') || !db.dungeonProgress || typeof db.dungeonProgress !== 'object') return;
    let m = st.psub.get('dungeonProgress'); if (!m) { m = new Set(); st.psub.set('dungeonProgress', m); }
    for (const id of ids) { if (m.size >= 4096) { st.pdirty.add('dungeonProgress'); return; } m.add(id); }
  }
  /* the shared pieces of a partial save (v1127 / v1134 rules - unchanged in v1516); all = every piece compared (scans) */
  function pieceLines(db, coreIdem, dirtyPieces, slice, all, part) {   // v1526b part = { keys, last }: a scan's pieces in steps - only these keys; the gone pieces and the core on the last part
    const S = st.stats, cp = coreParts(db, coreIdem), pieces = [], declaredP = dirtyPieces ? new Set(dirtyPieces) : null;
    const written = k => st.plast.has(k);
    let considered;
    if (all && part) { considered = new Set(); for (const k of part.keys) if (cp.keys.has(k)) { considered.add(k); st.pdirty.delete(k); st.psub.delete(k); }
      if (part.last) { for (const k of [...st.pdirty]) if (!cp.keys.has(k)) st.pdirty.delete(k); for (const k of [...st.psub.keys()]) if (!cp.keys.has(k)) st.psub.delete(k); } }
    else if (all) { considered = new Set(cp.keys); st.pdirty.clear(); st.psub.clear(); }
    else {
      const look = lookAt(cp.keys, declaredP, written, true); considered = look.out;
      for (const [k, keys] of look.subs) {   // v1134: an object piece marked by key: a patch of those keys only (tokens on a sign-in, watch on an attack)
        const r = subPatch(k, cp.val(k), keys); if (r === false) { considered.add(k); continue; }
        S.piecesLooked++; if (r === null) { S.piecesSkipped++; continue; }
        st.plast.set(k, null); st.pflag.delete(k); pieces.push([k, r, false]); }
      /* v1516 fix: never audit a piece this save already patches by key. The audit then wrote a SECOND patch of the same piece into the
         same journal line - {"p":{"k":<key patch>,"k":<audit patch>}} - and JSON keeps only the last: the key patch was lost on the next
         boot (until a checkpoint folded it). v1134 code had it too; flagging dungeonProgress made it frequent. */
      const looked = new Set(considered); for (const k of look.subs.keys()) looked.add(k);
      const audit = (slice && slice.of > 0) ? auditKey(cp.keys, looked, written) : null;
      if (audit) { const v = JSON.stringify(cp.val(audit)); S.pieceAudits++; S.pieceBytesLooked += v.length; const was = st.plast.get(audit);
        if (was !== v) { if (was === null && DIFF.diff({ v: cp.val(audit) }, st.psig.get(audit)).patch === null) st.plast.set(audit, v);   // after key patches: unchanged
          else { noteMissed(audit); considered.add(audit); } } }
    }
    for (const k of considered) { const sp = deepOf(k);
      if (sp) { const val = cp.val(k), prev = st.psig.get(k), DS = S.deep || (S.deep = { saves: 0, audits: 0, walked: 0, skipped: 0, frozenHits: 0, missed: 0, bytes: 0, maxBytes: 0, whole: 0, ms: 0, maxMs: 0 }), t0 = Date.now(); S.piecesLooked++;
        /* audit 1 (every scan, sweep slice 0): stamps not trusted; every 8th also re-reads the line snapshots (audit 2) - re-reading all of
           them is most of the piece, too much for one step of every scan */
        const audit = (all || (slice && slice.of > 0 && slice.slice === 0)) ? ((((S.deep && S.deep.audits) | 0) % 8 === 0) ? 2 : 1) : 0;
        const src = all ? 'scan' : (slice && slice.of > 0) ? 'sweep' : declaredP ? 'named' : 'unnamed'; DS.by = DS.by || {}; DS.by[src] = (DS.by[src] | 0) + 1;   // v1525b: which saves walk it
        if (prev && prev.deep) { const r = DIFF.deepDiff(val, prev, sp, { audit }); DS.saves++; if (audit) DS.audits++;
          DS.walked += r.stats.walked; DS.skipped += r.stats.skipped; DS.frozenHits += r.stats.frozenHits;
          if (r.stats.missed) { DS.missed += r.stats.missed; noteMissed(k + ' (deep: ' + r.stats.missed + ' change(s) inside a node the stamp skipped)'); }
          st.plast.set(k, null); st.pflag.delete(k);
          if (r.patch !== null) { pieces.push([k, r.patch, false]); DS.bytes += r.patch.length; if (r.patch.length > DS.maxBytes) DS.maxBytes = r.patch.length; DS.last = r.patch.length; } else { S.piecesSkipped++; DS.last = 0; } }
        else { const w = pieceSigText(k, val); st.psig.set(k, w.sig); st.plast.set(k, null); st.pflag.delete(k); const patch = '{"w":{"v":' + w.text + '}}'; pieces.push([k, patch, !prev]); DS.whole++; DS.bytes += patch.length; DS.last = patch.length; }
        const ms = Date.now() - t0; DS.ms += ms; if (ms > DS.maxMs) DS.maxMs = ms; continue; }
      const v = JSON.stringify(cp.val(k)); S.piecesLooked++; S.pieceBytesLooked += v === undefined ? 0 : v.length;
      if (v !== undefined && v.length >= 4096) { const P = S.prep || (S.prep = {}), K = P.pieceKeys || (P.pieceKeys = {}); if (K[k] || Object.keys(K).length < 40) { const r = K[k] || (K[k] = [0, 0, 0]); r[0]++; r[1] += v.length; if (st.plast.get(k) === v) r[2]++; } }   // v1524 measurement: [looked, bytes, unchanged]
      if (st.plast.get(k) === v) { S.piecesSkipped++; continue; }   // v1525 fix: this skip had slid into the comment above (3954d40ff) - every unchanged piece was diffed again
      const prev = st.psig.get(k), r = DIFF.diff({ v: cp.val(k) }, prev);
      st.plast.set(k, v); st.psig.set(k, r.sig); st.pflag.delete(k); if (r.patch === null) continue;
      pieces.push([k, r.patch, !prev]); }
    if (part && !part.last) return { pieces, core: null, cp, considered };
    for (const k of [...st.plast.keys()]) if (!cp.keys.has(k)) { pieces.push([k, null, true]); st.plast.delete(k); st.psig.delete(k); }
    const coreStr = JSON.stringify(cp.inline), core = coreStr !== st.jcore ? coreStr : null; if (core !== null) st.jcore = coreStr;
    return { pieces, core, cp, considered };
  }
  function prepareJournal(db, userIds, dirtyPieces, slice) {
    const broken = st.broken, full = !userIds || st.layout !== 'journal' || broken || st.forceFull;
    if (full) { const plan = newFull(db), ops = []; while (!plan.done) for (const op of fullStep(db, plan, 0)) ops.push(op); return { ops, lazy: null }; }   // a synchronous full save: all its parts in one job
    const t0 = Date.now(), S = st.stats;
    const ops = !st.jinitSent ? [{ mk: dir }] : [], init = jinitOp(); if (init) ops.push(init);
    const users = db.users || {};
    /* v1516: the players this save looks at - the declared ones, and on a sweep the players marked dirty (a change no save declared) oldest
       first while the sweep's main-thread budget lasts (DB_STORE_SWEEP_BUDGET_MS); the rest stay marked for the next sweep. Each one is
       ONE JSON.stringify here; what changed is worked out by the io worker. Presence (touchPresence) is written as its own field. */
    const declared = new Set(); for (const id of userIds) if (typeof id === 'string' && id) declared.add(id);
    const units = [], covered = new Set(); let bytes = 0;
    for (const id of declared) { st.dirty.delete(id); bytes += unitOf(users, id, false, units, covered); }
    const tU = Date.now(), declaredBytes = bytes;   // v1524 measurement (store.prep)
    const tb = t0;   // the sweep budget counts from the start of this save (its named players too): dirty players, then presence
    if (slice && slice.of > 0) { S.slices++;
      for (const id of st.dirty) { if (Date.now() - tb >= SWEEP_BUDGET_MS) { S.sweepDeferred++; break; } st.dirty.delete(id); if (covered.has(id)) continue; bytes += unitOf(users, id, true, units, covered); S.sweepLooked++; } }
    const lightIds = [];
    if (slice && slice.of > 0) {
      for (const [id, fl] of st.light) {   // v1516 PRESENCE (sweep slices only, as v1128): the player whole while the sweep budget lasts (a change no save named is
        st.light.delete(id); if (covered.has(id) || !own(users, id)) continue;   // still caught for active players), else only the touched fields - the player is not stringified
        if (!st.known.has(id) || (slice.slice !== 0 && Date.now() - tb < SWEEP_BUDGET_MS)) {   // slice 0 also walks every receipt: presence as fields only there
          bytes += unitOf(users, id, true, units, covered); S.sweepLooked++; continue; }   // never on disk: a field patch would make a stub - whole
        const f = {}; for (const k of fl) { const v = JSON.stringify(users[id][k]); if (v !== undefined) f[k] = v; }
        units.push([id, f, 'F']); lightIds.push(id); S.lightWrites = (S.lightWrites | 0) + 1; } }
    S.dirtyNow = st.dirty.size;
    const rcand = new Set(covered); for (const id of st.rdirty) rcand.add(id); st.rdirty.clear();
    const { receipts, coreIdem } = receiptLines(db, rcand, slice);
    markOwned(db, covered); markOwned(db, lightIds);
    const tP = Date.now(), lb0 = S.pieceBytesLooked;
    const pl = pieceLines(db, coreIdem, dirtyPieces, slice, false);
    { const P = S.prep || (S.prep = {}), tE = Date.now(); P.saves = (P.saves | 0) + 1; P.declaredMs = (P.declaredMs || 0) + (tU - t0); P.sweepMs = (P.sweepMs || 0) + (tP - tU);   // v1524 measurement: where each save's prep goes
      P.pieceMs = (P.pieceMs || 0) + (tE - tP); P.declaredPlayers = (P.declaredPlayers | 0) + declared.size; P.declaredBytes = (P.declaredBytes || 0) + declaredBytes;
      P.pieceBytes = (P.pieceBytes || 0) + (S.pieceBytesLooked - lb0); P.undeclaredPieces = (P.undeclaredPieces | 0) + (dirtyPieces ? 0 : 1);
      const ms = tE - t0; if (ms > (P.maxMs | 0)) { P.maxMs = ms; P.maxAt = { players: declared.size, bytes, declaredMs: tU - t0, pieceMs: tE - tP, pieces: pl.considered ? pl.considered.size : 0 }; } }
    if (units.length || receipts.length || pl.pieces.length || pl.core !== null) ops.push({ j: 'rec', units, receipts, pieces: pl.pieces, core: pl.core });
    S.partial++; S.lastShards = 0; S.receiptsWritten += receipts.length; S.piecesWritten += pl.pieces.length; S.lastPieces = pl.pieces.map(p => p[0]); S.unitsSent = (S.unitsSent | 0) + units.length; S.textBytes = (S.textBytes | 0) + bytes;
    if (st.verify) verifyUnits(db, covered, pl.cp, pl.considered);
    stepTime(Date.now() - t0);
    return { ops, lazy: null };
  }

  /* ---------------- v1516 plans: a save done in steps (a whole-world scan, a full save) ----------------
     A plan's steps run on the main thread a budget at a time (DB_STORE_STEP_MS, 40 ms) with the event loop free in between; each step's
     work goes to the io worker at once. While a plan is open the server holds every other save (it counts as the save in flight), and
     any save that still comes (a synchronous one: an exit, a tool) first finishes the plan here (drainPlan) - nothing can land between a
     plan's parts. */
  function newScan(db) {
    const users = db.users || {}, ids = Object.keys(users); for (const id of st.known) if (!own(users, id)) ids.push(id);   // the players gone since they were written
    st.rscan = true;   // the first step walks every receipt once (a receipt nobody noted is found too)
    return { kind: 'scan', ids, pos: 0, done: false, first: true, db };
  }
  function scanStep(db, plan, budget) {
    const t0 = Date.now(), S = st.stats, users = db.users || {}, ops = [];
    let early = null;
    const over = () => budget && Date.now() - t0 >= budget, SS = S.scanSplit || (S.scanSplit = { walkSteps: 0, pieceSteps: 0, walkMaxMs: 0, pieceMaxMs: 0 });
    if (plan.first) { if (!st.jinitSent) ops.push({ mk: dir }); const init = jinitOp(); if (init) ops.push(init); S.scans = (S.scans | 0) + 1;
      const pre = new Set(st.rdirty); st.rdirty.clear(); plan.first = false;
      if (!SPLIT_ENDS) early = receiptLines(db, pre, null).receipts;   // the whole receipt walk first (st.rscan): later steps take each player's receipts from the index
      else { plan.pre = pre; st.rnew = new Map(); st.rwalk = plan.walk = { keys: Object.keys(db.idem || {}), i: 0, by: new Map(), core: Object.create(null), idem: db.idem, done: false, overflow: false }; } }
    /* v1526b SCAN ENDS IN STEPS (DB_STORE_SPLIT_ENDS=0 = off, v1526): the receipt walk (every request receipt of the world) and the
       last step (every shared piece + the tournaments, then the core) were one step each whatever the budget. The walk now goes a
       budget of receipt keys at a time (its key list taken at the scan's start; receipts noted after it are kept, see receiptsIndexed),
       then the players, then the pieces a budget at a time (each piece's line cut when its turn comes; the gone pieces and the core with
       the last). Every part still goes in the one scan line (scommit): nothing of it is on disk before the whole scan is. */
    if (plan.walk && !plan.walk.done) { const W = plan.walk, idem = db.idem || {}, tw = Date.now();
      if (W.idem !== db.idem) { W.keys = Object.keys(idem); W.i = 0; W.by = new Map(); W.core = Object.create(null); W.idem = db.idem; }   // the table was replaced: walk the new one
      while (W.i < W.keys.length) { const k = W.keys[W.i++]; if (!own(idem, k)) continue; const o = ownerOf(k);
        if (o !== null && own(users, o)) { const a = W.by.get(o); if (a) a.push(k); else W.by.set(o, [k]); } else W.core[k] = 1;
        if ((W.i & 255) === 0 && over()) break; }
      SS.walkSteps++; const wm = Date.now() - tw; if (wm > SS.walkMaxMs) SS.walkMaxMs = wm;
      if (W.i < W.keys.length) { stepTime(Date.now() - t0); return ops; }
      W.done = true; if (st.rwalk !== W) st.rscan = true;   // something else walked meanwhile: walk again (receiptsOf)
      early = receiptLines(db, plan.pre, null).receipts; plan.pre = null;
      if (over()) { if (early.length) ops.push({ j: 'spart', units: [], receipts: early }); S.receiptsWritten += early.length; stepTime(Date.now() - t0); return ops; } }
    const units = [], covered = new Set(); let n = 0;
    while (plan.pos < plan.ids.length) { const id = plan.ids[plan.pos++]; st.dirty.delete(id); unitOf(users, id, false, units, covered); n++; if (budget && Date.now() - t0 >= budget) break; }
    const { receipts, coreIdem } = receiptLines(db, covered, null); if (early) for (const r of early) receipts.push(r);
    S.scanPlayers = (S.scanPlayers | 0) + n;
    if (units.length || receipts.length) ops.push({ j: 'spart', units, receipts });
    if (plan.pos >= plan.ids.length && !SPLIT_ENDS) {   // the last step: every shared piece and the core, then the one line
      for (const [id] of st.light) if (!own(users, id) || covered.has(id)) st.light.delete(id);
      const pl = pieceLines(db, coreIdem, null, null, true);
      ops.push({ j: 'scommit', pieces: pl.pieces, core: pl.core }); plan.done = true;
      S.dirtyNow = st.dirty.size; S.piecesWritten += pl.pieces.length; S.lastPieces = pl.pieces.map(p => p[0]);
    }
    else if (plan.pos >= plan.ids.length && (!n || !over())) {   // v1526b: the pieces, a budget at a time (a step that cut players goes on only if it has time left)
      const P = plan.pk || (plan.pk = { list: [...coreParts(db, coreIdem).keys], i: 0, pieces: [] }), tp = Date.now();
      while (P.i < P.list.length) { if (SCAN_HOLD_MS && (P.pieces.length || P.i >= P.list.length - 1) && Date.now() - plan.t0 < SCAN_HOLD_MS) { plan.held = true; S.scanHeld = { n: S.scans | 0, pieces: P.pieces.map(p => p[0]), players: plan.ids.length }; break; } if (plan.held) { plan.held = false; S.scanHeld = null; }
        const k = P.list[P.i++]; const pl = pieceLines(db, coreIdem, null, null, true, { keys: [k], last: false }); for (const x of pl.pieces) P.pieces.push(x); if (over()) break; }
      if (P.i >= P.list.length) {
        for (const [id] of st.light) if (!own(users, id)) st.light.delete(id);
        const seen = new Set(P.list), rest = [...coreParts(db, coreIdem).keys].filter(k => !seen.has(k));   // pieces that came since the list was taken
        const pl = pieceLines(db, coreIdem, null, null, true, { keys: rest, last: true }); for (const x of pl.pieces) P.pieces.push(x);
        ops.push({ j: 'scommit', pieces: P.pieces, core: pl.core }); plan.done = true;
        S.dirtyNow = st.dirty.size; S.piecesWritten += P.pieces.length; S.lastPieces = P.pieces.map(p => p[0]); }
      SS.pieceSteps++; const pm = Date.now() - tp; if (pm > SS.pieceMaxMs) SS.pieceMaxMs = pm;
    }
    S.receiptsWritten += receipts.length;
    stepTime(Date.now() - t0);
    return ops;
  }
  function newFull(db) {
    const users = db.users || {}, { by } = receiptsOf(db, null);
    st.forceFull = false; st.dirty.clear(); st.light.clear(); st.rdirty.clear(); st.known = new Set(); st.rk = new Map(); if (st.verify) st.vhash = new Map();
    return { kind: 'full', ids: Object.keys(users), pos: 0, by, done: false, first: true, broken: st.broken, bytes: 0, db };
  }
  function fullStep(db, plan, budget) {
    const t0 = Date.now(), S = st.stats, users = db.users || {}, idem = db.idem || {}, ops = [];
    if (plan.first) { ops.push({ mk: dir }); const init = jinitOp(); if (init) ops.push(init); ops.push({ j: 'fstart' }); plan.first = false; }
    const uparts = [], rparts = [];
    while (plan.pos < plan.ids.length) {
      const id = plan.ids[plan.pos++]; if (!own(users, id)) continue;
      const t = JSON.stringify(users[id]), s = sh(id); uparts.push([s, id, t]); st.known.add(id); plan.bytes += t.length;
      if (st.vhash) st.vhash.set(id, md5(vclean(users[id])));
      const keys = (plan.by.get(id) || []).filter(k => own(idem, k));
      for (const k of keys) { const v = JSON.stringify(idem[k]); rparts.push([s, JSON.stringify(k) + ':' + v]); plan.bytes += v.length; }
      if (keys.length) st.rk.set(id, new Set(keys));
      if (budget && Date.now() - t0 >= budget) break;
    }
    if (uparts.length || rparts.length) ops.push({ j: 'fpart', users: uparts, recs: rparts });
    if (plan.pos >= plan.ids.length) {   // the last step: the shared world, then the new base
      const coreIdem = {}; for (const k of Object.keys(idem)) { const o = ownerOf(k); if (!(o !== null && own(users, o) && st.known.has(o))) coreIdem[k] = idem[k]; }   // a receipt of no player written here is a shared one
      const cp = coreParts(db, coreIdem), pieces = [];
      st.plast = new Map(); st.psig = new Map();
      for (const k of cp.keys) { const w = pieceSigText(k, cp.val(k)), v = w.text; pieces.push([k, v]); st.plast.set(k, deepOf(k) ? null : v); st.psig.set(k, w.sig); plan.bytes += v.length; }   // v1525: a deep piece's signature node by node (one walk, the same text)
      const core = JSON.stringify(cp.inline); st.jcore = core;
      ops.push({ j: 'full', shards: null, pieces, core, sweep: plan.broken });   // after a failure (or a lost io worker) the files no manifest names go too
      st.layout = 'journal'; st.broken = false; st.pdirty.clear(); st.psub.clear(); S.dirtyNow = st.dirty.size; S.full++; S.lastFullAt = Date.now(); S.shardsWritten += SHARDS; S.bytes.shards += plan.bytes; S.lastShards = SHARDS; S.lastPieces = pieces.map(p => p[0]);
      st.jfiles = null; st.rscan = true; st.rnew = new Map();   // receipts made while the parts were cut are found by the next save's walk
      plan.done = true;
    }
    stepTime(Date.now() - t0);
    return ops;
  }
  /* run a plan in steps; resolves when every part is on disk (the scan's line / the new base committed) */
  function runPlan(plan) {
    let resolve, reject; const p = new Promise((a, b) => { resolve = a; reject = b; }), jobs = [];
    const after = () => { runWaiting(); const nx = st.scanNext; if (nx) { st.scanNext = null; setImmediate(() => writeAsync(plan.db, null).then(nx.resolve, nx.reject)); } };   // the saves that waited, then one more scan for every scan asked for meanwhile
    plan.finish = () => { if (st.plan === plan) st.plan = null; Promise.all(jobs).then(() => resolve(), reject); after(); };
    plan.fail = e => { if (st.plan === plan) st.plan = null; plan.done = true; try { if (plan.kind === 'scan') io().submit([{ j: 'sabort' }], null).catch(() => {}); } catch (e2) {} Promise.all(jobs).catch(() => {}); reject(e); after(); };
    plan.step = budget => {
      if (plan.done) return;
      if (plan.kind === 'scan' && st.broken) { plan.fail(Object.assign(Error('world store: an earlier save failed - the scan stops (a full save follows)'), { code: 'SAVE_POISONED' })); return; }
      let ops; try { ops = plan.kind === 'scan' ? scanStep(plan.db, plan, budget) : fullStep(plan.db, plan, budget); } catch (e) { st.broken = true; plan.fail(e); return; }
      if (ops.length) { const jp = io().submit(ops, null).catch(e => { st.broken = true; throw e; }); jp.catch(() => {}); jobs.push(jp); }   // handled at the plan's end
      if (plan.done) plan.finish();
    };
    st.plan = plan; plan.t0 = Date.now();   // v1524: how long each kind of plan holds the saves behind it (save-stats plans)
    { const fin = plan.finish; plan.finish = () => { const P = st.stats.plans || (st.stats.plans = {}), r = P[plan.kind] || (P[plan.kind] = { n: 0, lastMs: 0, maxMs: 0, ms: 0, players: 0 }), ms = Date.now() - plan.t0;
        r.n++; r.lastMs = ms; r.ms += ms; if (ms > r.maxMs) r.maxMs = ms; r.players = plan.ids ? plan.ids.length : 0; fin(); }; }
    /* v1526 PLAN STEPS SIZED TO THE TURN (2,000-player run on 3dfd68837: replies waited 36-38 s while the game thread answered /health in
       under 1 ms - every save waits behind an open scan, and each 40 ms step of the scan waited a whole ~0.6 s turn of the event loop).
       Each step measures the wait since the last one and grows so the rest of the players are done within DB_STORE_PLAN_TARGET_MS
       (3 s) of the start: step >= work left x wait / (time left - work left), between DB_STORE_STEP_MS and DB_STORE_STEP_MAX_MS (150 ms).
       A quiet server has no wait: 40 ms steps, as before. DB_STORE_PLAN_TARGET_MS=0 = v1525 (fixed steps). save-stats store.planSteps. */
    let lastEnd = 0, waitAvg = 0, work = 0, steps = 0, maxStep = 0;
    const budget = (t0) => {
      if (!PLAN_TARGET_MS || !steps || !plan.ids || !plan.pos) return STEP_MS;
      const left = Math.max(0, plan.ids.length - plan.pos) * (work / plan.pos), timeLeft = PLAN_TARGET_MS - (t0 - plan.t0);
      const want = timeLeft > left ? left * waitAvg / (timeLeft - left) : STEP_MAX_MS;
      return Math.max(STEP_MS, Math.min(STEP_MAX_MS, Math.ceil(want))); };
    const tick = () => { if (st.plan !== plan || plan.done) return; const t0 = Date.now();
      if (lastEnd) { const w = t0 - lastEnd; waitAvg = waitAvg ? waitAvg * 0.5 + w * 0.5 : w; }
      plan.step(STEP_CAP_MS ? Math.min(STEP_CAP_MS, budget(t0)) : budget(t0)); const ms = Date.now() - t0; work += ms; steps++; if (ms > maxStep) maxStep = ms; lastEnd = Date.now();
      if (plan.done) { const PS = st.stats.planSteps || (st.stats.planSteps = {}); PS[plan.kind] = { steps, workMs: work, wallMs: Date.now() - plan.t0, maxStepMs: maxStep, waitAvgMs: Math.round(waitAvg), players: plan.ids ? plan.ids.length : 0 }; }
      else if (plan.held) setTimeout(tick, 20); else setImmediate(tick); };
    tick();
    return p;
  }
  function drainPlan() { const plan = st.plan; if (!plan) return; while (!plan.done) plan.step(0); }   // finish it here, now (a synchronous save came)
  /* v1516: a save that names no players. Journal layout + scan on (the server; DB_STORE_SCAN=0 = off): a scan in steps. A scan asked for
     while one runs is done after it (one more scan covers every request that came meanwhile). */
  function scanAsync(db) {
    if (st.plan && st.plan.kind === 'scan') { if (!st.scanNext) { let a, b; const pr = new Promise((x, y) => { a = x; b = y; }); st.scanNext = { promise: pr, resolve: a, reject: b }; } return st.scanNext.promise; }
    drainPlan();
    return runPlan(newScan(db));
  }
  const scannable = () => SCAN && JOURNAL && st.layout === 'journal' && !st.broken && !st.forceFull;
  /* DB_STORE_VERIFY=1 (journal): after a partial save, every player it did not look at is compared with what was last written for it
     (presence ignored) - a difference is a change no save declared; and every piece it did not look at. Counted, never fatal. */
  function verifyUnits(db, looked, cp, considered) {
    const users = db.users || {}, bad = [];
    for (const id of Object.keys(users)) { if (looked.has(id) || !st.vhash.has(id)) continue;
      const h = md5(vclean(users[id])); if (h !== st.vhash.get(id)) { bad.push(id); st.vhash.set(id, h); } }
    if (bad.length) { st.stats.undeclared += bad.length; st.stats.undeclaredIds = st.stats.undeclaredIds.concat(bad).slice(-20);
      console.error('world store verify: ' + bad.length + ' player(s) changed outside their save: ' + bad.slice(0, 5).join(', ')); }
    const badP = [];
    for (const k of cp.keys) { if (considered.has(k) || st.pflag.has(k) || !st.plast.has(k) || deepOf(k)) continue; const was = st.plast.get(k);
      const changed = was === null ? DIFF.diff({ v: cp.val(k) }, st.psig.get(k)).patch !== null : JSON.stringify(cp.val(k)) !== was;   // v1134: after key patches the signature is the record
      if (changed) { badP.push(k); st.pflag.add(k); } }
    if (badP.length) { st.stats.undeclaredPieces += badP.length; st.stats.undeclaredPieceNames = st.stats.undeclaredPieceNames.concat(badP).slice(-20);
      console.error('world store verify: shared piece(s) changed outside their save: ' + badP.join(', ')); }
  }
  /* what is on disk right after a load: the receipt keys of each player, the pieces and the inline core. v1128 dirty tracking: no
     player signature is built at boot (2.7 s on 8,500 players) - a player's first write after a boot is the whole player - except
     for DB_STORE_VERIFY, which compares every player. */
  function seedUnits(db, players) { st.rscan = true; st.rnew = new Map();
    const users = db.users || {}, { by, coreIdem } = receiptsOf(db, null); st.rk = new Map(); st.dirty = new Set(); st.light = new Map(); st.rdirty = new Set(); st.known = new Set(); if (st.verify) st.vhash = new Map();
    for (const id of Object.keys(users)) { st.known.add(id); if (st.vhash) st.vhash.set(id, md5(vclean(users[id]))); const k = by.get(id); if (k) st.rk.set(id, new Set(k)); }   // v1516: the player signatures live in the journal engine (seeded there in the background)
    const cp = coreParts(db, coreIdem); st.jcore = JSON.stringify(cp.inline);
    st.plast = new Map(); st.psig = new Map(); for (const k of cp.keys) { const w = pieceSigText(k, cp.val(k)); st.plast.set(k, deepOf(k) ? null : w.text); st.psig.set(k, w.sig); }
  }

  // a save that is on disk when it returns (throws if it did not commit)
  function write(db, userIds, dirtyPieces, slice) {
    if (JOURNAL) { drainPlan();   // v1516: a save in steps still open is finished first - its parts go before this save
      if (!userIds && scannable()) { const plan = newScan(db), ops = []; while (!plan.done) for (const op of scanStep(db, plan, 0)) ops.push(op);   // v1516: an id-less save: the whole-world scan, at once
        try { io().submitSync(ops, null); } catch (e) { st.broken = true; throw e; } runWaiting(); return; } }
    const j = prepare(db, userIds, dirtyPieces, slice);
    try { io().submitSync(j.ops, j.lazy); } catch (e) { st.broken = true; throw e; }
    if (JOURNAL) runWaiting();
  }
  /* v1516: saves asked for while a plan (a scan / a full save in steps) is open wait here and are prepared, in order, the moment its
     last part is with the io worker - they see the world as it is then (newer, never older), and their promise is their own commit */
  function namedCanPass() { return !namedWhy(); }
  function namedWhy() { const pl = st.plan; return !NAMED_BYPASS ? 'off' : !pl ? 'noPlan' : pl.kind !== 'scan' ? 'kind:' + pl.kind : pl.first ? 'first' : st.rwalk ? 'walk' : st.rscan ? 'rscan'
      : st.layout !== 'journal' ? 'layout:' + st.layout : st.broken ? 'broken' : st.forceFull ? 'forceFull' : ''; }   // '' = a named save may pass (save-stats namedHeld)
  function namedDuringScan(db, userIds, dirtyPieces) {
    const plan = st.plan, t0 = Date.now(); let j; try { j = prepareJournal(db, userIds, dirtyPieces, null); } catch (e) { return Promise.reject(e); }
    const N = st.stats.namedDuringScan || (st.stats.namedDuringScan = { n: 0, piecesMoved: 0, maxMs: 0 }); N.n++;
    const P = plan.pk;
    for (const op of j.ops) { if (op.j !== 'rec') continue; op.during = true; op.pre = [];
      if (P && P.pieces.length && op.pieces && op.pieces.length) { const ks = new Set(op.pieces.map(p => p[0])), keep = [];
        for (const x of P.pieces) (ks.has(x[0]) ? op.pre : keep).push(x); P.pieces = keep; N.piecesMoved += op.pre.length; } }
    const ms = Date.now() - t0; if (ms > N.maxMs) N.maxMs = ms;
    return io().submit(j.ops, j.lazy).catch(e => { st.broken = true; throw e; });
  }
  function runWaiting() { if (st.plan) return; const w = st.waiting; st.waiting = []; for (const f of w) f(); }
  /* v1128: a save whose files the io worker writes - resolves once its manifest is renamed into place, rejects if it did not commit
     (and every save submitted after it before the failure was seen fails too). With DB_STORE_IO=sync it is the synchronous save. */
  function writeAsync(db, userIds, dirtyPieces, slice) {
    if (JOURNAL) {
      if (st.plan && userIds && typeof userIds === 'object' && !(slice && slice.of > 0) && namedCanPass()) return namedDuringScan(db, userIds, dirtyPieces);
      if (st.plan) { const w0 = Date.now(), PW = st.stats.planWaits || (st.stats.planWaits = { n: 0, ms: 0, maxMs: 0 }); PW.n++;   // v1524: saves held while a scan / full save in steps is open (save-stats)
        return new Promise((res, rej) => st.waiting.push(() => { const w = Date.now() - w0; PW.ms += w; if (w > PW.maxMs) PW.maxMs = w; writeAsync(db, userIds, dirtyPieces, slice).then(res, rej); })); }
      if (!userIds && scannable()) return scanAsync(db);   // v1516: a save that names no players: a scan in steps (not a full save)
      if (!userIds || st.layout !== 'journal' || st.broken || st.forceFull) return runPlan(newFull(db));   // v1516: a full save in steps
    }
    let j; try { j = prepare(db, userIds, dirtyPieces, slice); } catch (e) { return Promise.reject(e); }
    return io().submit(j.ops, j.lazy).catch(e => { st.broken = true; throw e; });
  }

  /* DB_STORE_VERIFY=1: after a partial save, every shard it did NOT write is compared with what was last written for it. A
     difference is a change made outside the players the action declared - it would wait for the next full save. Logged and
     counted (save-stats), never fatal. Presence (lastSeen) is deliberately not saved per request and is ignored. */
  function verifyAfter(db, strs, full) {
    if (!st.last) st.last = new Map();
    if (!full) {
      const { parts } = split(db, null), bad = [];
      for (const [s, p] of parts) {
        if (strs.has(s) || !st.last.has(s)) continue;
        const now = JSON.stringify(p, (k, v) => k === 'lastSeen' ? undefined : v);
        if (now !== st.last.get(s).clean) {
          const was = JSON.parse(st.last.get(s).raw);
          for (const id of new Set([...Object.keys(p.users), ...Object.keys(was.users || {})]))
            if (JSON.stringify(p.users[id] || null, (k, v) => k === 'lastSeen' ? undefined : v) !== JSON.stringify((was.users || {})[id] || null, (k, v) => k === 'lastSeen' ? undefined : v)) bad.push(id);
          st.last.set(s, { raw: JSON.stringify(p), clean: now });
        }
      }
      if (bad.length) { st.stats.undeclared += bad.length; st.stats.undeclaredIds = st.stats.undeclaredIds.concat(bad).slice(-20);
        console.error('world store verify: ' + bad.length + ' player(s) changed outside their save: ' + bad.slice(0, 5).join(', ')); }
    }
    for (const [s, str] of strs) st.last.set(s, { raw: str, clean: JSON.stringify(JSON.parse(str), (k, v) => k === 'lastSeen' ? undefined : v) });
  }
  /* v1127, DB_STORE_VERIFY=1: after a save that declared its pieces, every piece it did not look at is compared with what was last
     written. A difference is a shared system changed by a route that did not name it: it waits for the next save that compares
     everything (any undeclared save, the sweep). Counted once per piece until it is written (save-stats undeclaredPieces). */
  function verifyPieces(core, considered) {
    const bad = [];
    for (const k of Object.keys(core)) {
      if (considered.has(k) || core[k] === undefined || !PIECE_KEY.test(k) || st.pflag.has(k) || !st.plast.has(k)) continue;
      if (JSON.stringify(core[k]) !== st.plast.get(k)) { bad.push(k); st.pflag.add(k); }
    }
    if (bad.length) { st.stats.undeclaredPieces += bad.length; st.stats.undeclaredPieceNames = st.stats.undeclaredPieceNames.concat(bad).slice(-20);
      console.error('world store verify: shared piece(s) changed outside their save: ' + bad.join(', ')); }
  }

  return { get split() { return st.split; }, get layout() { return st.layout; }, get pieces() { return st.split && st.pieces; },
    get layoutMismatch() { return st.split && st.layout !== null && st.layout !== configured(); }, get journal() { return JOURNAL; },
    touch(id) { if (st.split && typeof id === 'string' && id) st.dirty.add(id); },
    /* v1516 PRESENCE: a change of these fields only (lastSeen on every signed-in request). The next sweep slice writes the player whole
       while its budget lasts, else just these fields - the player is not stringified for them. Not the journal: a touch. */
    touchPresence(id, ...fields) { if (!(st.split && typeof id === 'string' && id)) return; if (!JOURNAL) { st.dirty.add(id); return; }
      let f = st.light.get(id); if (!f) st.light.set(id, f = new Set()); for (const k of fields) if (typeof k === 'string' && k) f.add(k); },
    // v1516: a receipt of this player was pruned - the next save writes its receipts (not the player). Not the journal: a touch.
    touchReceipts(id) { if (!(st.split && typeof id === 'string' && id)) return; if (JOURNAL) st.rdirty.add(id); else st.dirty.add(id); },
    get planOpen() { return !!st.plan; },
    get namedCanPass() { return namedCanPass(); }, get namedWhy() { return namedWhy(); },   // v1526c: a save naming its players would go to the io worker now, past the open scan
    /* v1516: the next save is a FULL save (a new base), whatever it names. A scan writes a request receipt once, when it is new (as every
       partial save does) - a change made INSIDE existing receipts (the boot's small-receipts migration) or a world replaced wholesale
       (a restore) needs the full save: server.js calls this at boot when the boot changed the world (_bootDirty). */
    requireFull() { if (st.split) st.forceFull = true; },
    markPiece(k, sub) { if (!(st.split && st.pieces && typeof k === 'string' && k)) return; st.stats.piecesMarked++;   // v1134: a shared piece changed - the next save looks at it
      if (sub === undefined) { st.pdirty.add(k); return; }   // the whole piece; with `sub` only that key of an object piece (journal: a patch of the marked keys)
      let m = st.psub.get(k); if (!m) { m = new Set(); st.psub.set(k, m); } if (m.size < 4096) m.add(typeof sub === 'string' ? sub : null); else st.pdirty.add(k); },
    get flagged() { return [...FLAGGED]; },
    noteReceipt(k) { if (!st.split || typeof k !== 'string' || !k) return; const o = ownerOf(k);   // v1134: a request receipt was written (RECEIPT INDEX)
      if (o === null) { st.rcore.add(k); return; } let s = st.rnew.get(o); if (!s) { s = new Set(); st.rnew.set(o, s); } if (s.size < 10000) s.add(k); else { st.rscan = true; if (st.rwalk) st.rwalk.overflow = true; } },   // v1128: a change no save declared (presence, a pruned receipt) - the next sweep writes it
    get dirtyCount() { return st.dirty.size + st.light.size + st.rdirty.size; },
    get planKind() { return st.plan ? st.plan.kind : null; },   // v1524
    get broken() { return st.broken; }, get ioAsync() { return io().async; }, get ioPending() { return io().pending; },
    stats: st.stats, load, write, writeAsync, flush: () => io().flush(), io, sweepOrphans, shardOf, ownerOf, dir };
}

/* Tools outside the server (setpass, restores): readWorld/writeWorld take any layout. writeWorld keeps the file's layout.
   Stop the game first - it keeps the world in memory and writes it back. */
function readWorld(file) { return create(file).load(); }
function layoutOf(file) { try { const r = JSON.parse(fs.readFileSync(file, 'utf8')); return r && r.__store === FORMAT ? (JLAYOUTS.has(r.layout) ? 'journal' : r.layout === LAYOUT ? 'pieces' : 'split-v1') : 'file'; } catch (e) { return 'file'; } }
function writeWorld(file, db) {
  const lay = layoutOf(file);
  if (lay === 'file') { SAFE.writeAtomic(file, JSON.stringify(db), '.tool.tmp'); return; }   // v1183: fsync + rename + fsync dir
  const s = create(file, { split: true, pieces: lay !== 'split-v1', journal: lay === 'journal' }); s.load(); s.write(db, null);
}

// v1128: every file under <DB_FILE>.d the manifest names (base / shard files, pieces, journals) - tools and tests
function namedFiles(file) { const r = JSON.parse(fs.readFileSync(file, 'utf8')); if (!r || r.__store !== FORMAT) return new Set();
  const shards = JLAYOUTS.has(r.layout) ? (r.baseGens || []).map((g, s) => g > 0 ? s + '-' + g + '.json' : null).filter(Boolean) : Object.values(shardNamesOf(r) || {});
  return new Set([...shards, ...Object.values(r.pieces || {}), ...(r.journals || [])]); }
module.exports = { create, readWorld, writeWorld, layoutOf, namedFiles, shardOf, ownerOf, shardNamesOf, SHARDS, FORMAT, LAYOUT, JLAYOUT, JLAYOUTS, FLAGGED_PIECES };

// CLI (stop the game first):
//   node server/world-store.js export <DB_FILE> <out.json>   - the whole world as one plain JSON file (any layout)
//   node server/world-store.js import <DB_FILE> <in.json>    - v1490: put a whole-world JSON (an export / a launch-reset backup) back as the world
//   node server/world-store.js downgrade <DB_FILE>           - rewrite a pieces-layout world as split-v1 (code before v1127 reads it)
//   node server/world-store.js layout <DB_FILE>              - print the layout: file | split-v1 | pieces | journal
//   node server/world-store.js recover <DB_FILE> [--write] [--core <backup.json>]   - v1183: rebuild a damaged/missing manifest from
//        <DB_FILE>.m (exact, any layout) or, split-v1 only, from the shard files + the newest backup. DRY RUN without --write.
if (require.main === module) {
  const args = process.argv.slice(2), [cmd, a, b] = args;
  if (cmd === 'export' && a && b) { fs.writeFileSync(b, JSON.stringify(readWorld(a))); console.log('exported ' + a + ' -> ' + b); }
  else if (cmd === 'import' && a && b) { const db = JSON.parse(fs.readFileSync(b, 'utf8')); if (!SAFE.isWorld(db)) { console.error(b + ' is not a whole world - nothing done'); process.exit(2); }
    writeWorld(a, db); console.log('imported ' + b + ' -> ' + a + ' (' + layoutOf(a) + ', ' + Object.keys(db.users || {}).length + ' players)'); }
  else if (cmd === 'downgrade' && a) { const was = layoutOf(a); if (was === 'file') { console.log(a + ' is a one-file world - nothing to do'); }
    else { const s = create(a, { split: true, pieces: false, journal: false }); const db = s.load(); s.write(db, null); console.log('downgraded ' + a + ' (' + was + ' -> ' + layoutOf(a) + ', ' + Object.keys(db.users || {}).length + ' players)'); } }
  else if (cmd === 'layout' && a) console.log(layoutOf(a));
  else if (cmd === 'recover' && a) {   // v1183 (any layout since v1185): rebuild a damaged / missing manifest - see server/world-safety.js recover()
    const ci = args.indexOf('--core'), r = SAFE.recover(a, { write: args.includes('--write'), core: ci > 0 ? args[ci + 1] : null });
    console.log(JSON.stringify(r, null, 2));
    if (r.error) { console.error('recover: ' + r.error); process.exitCode = 2; }
    else if (!r.wrote) console.log('recover: DRY RUN - nothing written. Add --write (game stopped) to write this manifest.');
    else if (!r.verified) { console.error('recover: the written world did not read back the same'); process.exitCode = 3; }
    else console.log('recover: manifest written and verified (' + r.players + ' players, ' + r.realPlayers + ' real).');
  }
  else { console.log('usage: node server/world-store.js export <DB_FILE> <out.json> | downgrade <DB_FILE> | layout <DB_FILE> | recover <DB_FILE> [--write] [--core <backup.json>]'); process.exitCode = 1; }
}
