'use strict';
/* v1490 THE HOURLY BACKUP OFF THE GAME'S MAIN THREAD (S1 copy soak 4 Dec 2026, 2,000 players): backupDB() stringified the whole
   ~195 MB world on the main thread and wrote it twice with an fsync each - a multi-second stop of every request once an hour, then a
   10-20 s pile-up while the disk caught up. With the split store every acknowledged change is already on disk, so this child
   process reads the committed world from the store files (manifest + base shards + journals: server/world-store.js readWorld - it
   only reads), and writes the backup exactly as before (server/world-safety.js backupWorld: temp + fsync + rename, rotation by
   mtime, the pinned last-real-players backup). The game only spawns it and logs its one-line answer.
   A file the server removes while it reads (a checkpoint finishing) is retried with the newer manifest.
   node server/backup-child.js <DB_FILE> <keep>   ->   prints one JSON line {ok, name, real, pinned, pinWhy, pinnedReal, ms} */
const WS = require('./world-store.js'), SAFE = require('./world-safety.js');
const [file, keepArg] = process.argv.slice(2), t0 = Date.now();
function out(o) { process.stdout.write(JSON.stringify(Object.assign({ ms: Date.now() - t0 }, o)) + '\n'); }
if (!file) { out({ ok: false, error: 'usage: node server/backup-child.js <DB_FILE> <keep>' }); process.exit(2); }
let db = null, err = null;
for (let i = 0; i < 5 && !db; i++) { try { db = WS.readWorld(file); } catch (e) { err = e; db = null; } }
if (!db) { out({ ok: false, error: 'the world could not be read: ' + (err && err.message) }); process.exit(1); }
try {
  const r = SAFE.backupWorld(db, file, { keep: Math.max(2, +keepArg || 48) });
  out(Object.assign({ ok: true }, r));
} catch (e) { out({ ok: false, error: e.message }); process.exit(1); }
