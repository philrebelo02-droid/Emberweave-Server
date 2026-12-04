'use strict';
// v1490 HOURLY BACKUP OFF THE MAIN THREAD (S1 copy soak 4 Dec 2026: the in-process backup of a ~195 MB world stopped every request).
//  (a) server/backup-child.js reads the committed split-store world (base + journal) and writes a backup equal to it
//  (b) the pinned last-real-players backup is a hard link to that backup (no second 195 MB write); its meta names it
//  (c) a world with fewer than half the pinned real players is backed up but NOT pinned (the v1183 rule is unchanged)
//  (d) server.js: backupDB() hands a split-store backup to the child (BACKUP_IN_PROCESS=1 keeps the old way); the off-site push
//      reads the newest backup file and skips a world over GitHub's 100 MB API limit instead of stringifying it on the main thread
//  (e) the journal engine's checkpoint fsyncs each shard as it writes it and commits with no whole-filesystem flush
const assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
process.env.DB_FSYNC = process.env.DB_FSYNC || '1';
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const WS = require('../server/world-store.js'), SAFE = require('../server/world-safety.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-bk-')), file = path.join(tmp, 'emberweave-db.json'), bdir = path.join(tmp, 'backups');
const db = { users: {}, idem: {}, chat: [], meta: { v: 1 } };
for (let i = 0; i < 60; i++) db.users['u' + i] = { id: 'u' + i, name: 'Real' + i, email: 'r' + i + '@x.test', led: { rev: 1, txs: [{ id: 't' + i, d: { gold: i } }] } };
const S = WS.create(file, { split: true, pieces: true, journal: true, io: 'sync' });
S.write(db, null); db.users.u3.led.rev = 2; db.users.u3.led.txs.push({ id: 'late', d: { gold: 9 } }); S.write(db, ['u3']);   // the last change is in the journal only
const run = () => { const r = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'server', 'backup-child.js'), file, '48'], { encoding: 'utf8' }); return JSON.parse(r.stdout.trim().split('\n').pop()); };
const r1 = run();
const real = SAFE.realPlayerCount(db);
ok(r1.ok && r1.name && fs.existsSync(path.join(bdir, r1.name)), '(a) the backup process wrote ' + r1.name + ' in ' + r1.ms + ' ms (' + r1.real + ' real players; the world has ' + real + ')');
const back = JSON.parse(fs.readFileSync(path.join(bdir, r1.name), 'utf8'));
assert.deepStrictEqual(back, JSON.parse(JSON.stringify(WS.readWorld(file))));
ok(back.users.u3.led.txs.length === 2, '(a) the backup equals the committed world, the journal-only change included');
const a = fs.statSync(path.join(bdir, r1.name)), p = fs.statSync(path.join(bdir, SAFE.PIN));
ok(r1.pinned && a.ino === p.ino && a.ino !== 0 && fs.readFileSync(path.join(bdir, SAFE.PIN), 'utf8') === fs.readFileSync(path.join(bdir, r1.name), 'utf8'), '(b) the pinned backup is a hard link to it (same file, written once)');
ok(JSON.parse(fs.readFileSync(path.join(bdir, SAFE.PIN_META), 'utf8')).from === r1.name, '(b) the pin meta names the backup');
for (let i = 0; i < 50; i++) delete db.users['u' + i]; S.write(db, Array.from({ length: 50 }, (_, i) => 'u' + i));
const r2 = run();
ok(r2.ok && !r2.pinned && fs.statSync(path.join(bdir, SAFE.PIN)).ino === a.ino, '(c) a world that lost most of its real players is backed up (' + r2.name + ') but the pinned backup stays (' + r2.pinWhy + ')');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/if\(_store\.split&&process\.env\.BACKUP_IN_PROCESS!=='1'&&!PG_BOOT_PENDING\) return backupChild\(\);/.test(src) && /backup-child\.js/.test(src), '(d) backupDB hands a split-store backup to the backup process');
const push = src.slice(src.indexOf('async function pushBackupToGitHub'), src.indexOf('// --- email:'));
ok(/fsp\.readFile\(/.test(push) && /95\*1048576/.test(push) && push.indexOf('body=JSON.stringify(DB)') > push.indexOf('fsp.readFile('), '(d) the off-site push sends the newest backup file and skips a world over 100 MB');
const jsrc = fs.readFileSync(path.join(__dirname, '..', 'server', 'store-journal.js'), 'utf8');
ok(/stats\.ckptShards\+\+;\s*\n\s*if \(o\.sync\) SAFE\.fsyncFile\(P\(n\)\);/.test(jsrc) && /manifest\(\{ gen: mg, baseGens: c\.baseGens, pieces, core, journals \}, c\.written, true\)/.test(jsrc), '(e) a checkpoint fsyncs each shard as written and commits without a whole-filesystem flush');
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
console.log('test_backup_child_1490.js: ' + pass + ' checks passed, 0 failed');
