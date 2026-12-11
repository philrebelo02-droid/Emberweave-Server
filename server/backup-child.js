'use strict';
/* v1490 THE HOURLY BACKUP OFF THE GAME'S MAIN THREAD (S1 copy soak 4 Dec 2026, 2,000 players): backupDB() stringified the whole
   ~195 MB world on the main thread and wrote it twice with an fsync each - a multi-second stop of every request once an hour, then a
   10-20 s pile-up while the disk caught up. With the split store every acknowledged change is already on disk, so this child
   process reads the committed world from the store files (manifest + base shards + journals: server/world-store.js readWorld - it
   only reads), and writes the backup exactly as before (server/world-safety.js backupWorld: temp + fsync + rename, rotation by
   mtime, the pinned last-real-players backup). The game only spawns it and logs its one-line answer.
   A file the server removes while it reads (a checkpoint finishing) is retried with the newer manifest.
   node server/backup-child.js <DB_FILE> <keep>   ->   prints one JSON line {ok, name, real, pinned, pinWhy, pinnedReal, ms, writeMs, compressed} */
const WS = require('./world-store.js'), SAFE = require('./world-safety.js');
const [file, keepArg] = process.argv.slice(2), t0 = Date.now();
function out(o) { process.stdout.write(JSON.stringify(Object.assign({ ms: Date.now() - t0 }, o)) + '\n'); }
if (!file) { out({ ok: false, error: 'usage: node server/backup-child.js <DB_FILE> <keep>' }); process.exit(2); }
let db = null, err = null; const T = { readMs: 0, tries: 0 };   // v1522: each step's time in the answer (test 1e: backups grew 16 -> 37 s an hour)
for (let i = 0; i < 5 && !db; i++) { T.tries++; const t = Date.now(); try { db = WS.readWorld(file); } catch (e) { err = e; db = null; } T.readMs += Date.now() - t; }
try { const fs = require('fs'), path = require('path'), d = file + '.d', m = JSON.parse(fs.readFileSync(file, 'utf8')), js = new Set(Array.isArray(m && m.journals) ? m.journals : []); let jb = 0, bb = 0;
  for (const f of fs.readdirSync(d)) { const z = fs.statSync(path.join(d, f)).size; if (js.has(f)) jb += z; else bb += z; }
  T.gen = m && m.gen; T.storeMB = +(bb / 1048576).toFixed(1); T.journalMB = +(jb / 1048576).toFixed(1); T.journalFiles = js.size; } catch (e) {}
if (!db) { out({ ok: false, error: 'the world could not be read: ' + (err && err.message) }); process.exit(1); }
/* v1516 (10 Dec soak: the longest save batch, 15.5 s, ran during a backup): the file is written at BACKUP_MBPS (32 MB/s) with an
   fdatasync every BACKUP_SYNC_MB (8 MB) - a save's fsync never waits behind the whole ~195 MB; then the plain backups older than the
   newest BACKUP_PLAIN (1) are gzipped (BACKUP_GZIP=0: kept plain, as v1515). The server starts this process at nice 19 and, on
   Linux, ionice best-effort 7 (server.js backupChild). */
const MBPS = process.env.BACKUP_MBPS === undefined ? 32 : +process.env.BACKUP_MBPS, SYNC_MB = +process.env.BACKUP_SYNC_MB || 8;
const PLAIN = Math.max(1, process.env.BACKUP_PLAIN === undefined ? 1 : +process.env.BACKUP_PLAIN | 0), GZIP = process.env.BACKUP_GZIP !== '0';
(async () => {
  let r;
  const tw = Date.now();
  try { r = SAFE.backupWorld(db, file, { keep: Math.max(2, +keepArg || 48), mbps: MBPS > 0 ? MBPS : 0, syncMB: SYNC_MB }); }
  catch (e) { out({ ok: false, error: e.message }); process.exit(1); }
  T.backupMs = Date.now() - tw; db = null;   // the world goes before the gzip pass
  if (global.gc) try { global.gc(); } catch (e) {}
  const tg = Date.now();
  if (GZIP) { try { r.compressed = await SAFE.compressOldBackups(require('path').join(require('path').dirname(file), 'backups'), PLAIN, { mbps: MBPS > 0 ? MBPS : 0, timing: T }); } catch (e) { r.compressError = e.message; } }
  T.gzipMs = Date.now() - tg; T.rssMB = Math.round(process.memoryUsage().rss / 1048576);
  out(Object.assign({ ok: true, steps: T }, r));
})();
