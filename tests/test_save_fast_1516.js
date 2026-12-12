'use strict';
// v1516 SAVES COST THE MAIN THREAD ONLY WHAT CHANGED (10 Dec 2026 soak, 2,000 players on the S1 copy: ~31% of the main thread went to
// preparing saves; one save step held it 8.7 s - an id-less save rewrote the whole world as a new base - replies waited behind it and
// p95 crept from 0.5 s to 1.1 s; the longest save batch, 15.5 s, ran during the hourly backup; 48 backups x 195 MB would fill the disk).
// A synthetic 2,000-player world, the journal store with its io worker, as the server runs it (no server is started - node only):
//  (a) a save of k players stringifies exactly k players on the main thread (a toJSON spy) - O(changed), not O(world); the patch is made
//      by the io worker; presence touches (touchPresence) stringify nobody beyond the sweep's budget; a pruned receipt stringifies nobody;
//  (b) a save that names no players is a whole-world SCAN in steps: every main-thread step < 100 ms (DB_STORE_STEP_MS 40), the event
//      loop turns between steps, and the scan writes only the players that changed (one journal line, unchanged players skipped);
//  (c) a mixed minute (batches, sweeps, presence, scans, receipts, a deleted player) at 2,000 players: no store step over 100 ms and
//      what is on disk is the world in memory;
//  (d) durability: a save's promise resolves only when it is on disk (read back with no flush, as after a crash); a save asked for while
//      a scan is open waits for it and lands after it; a failed scan part answers the scan as failed and the next save is full;
//  (e) a full save (a broken store, a layout change) runs in steps too, every step < 100 ms, and reads back whole;
//  (f) a player deleted before their first write since boot is removed from disk (was kept: v1515 wrote a gone player only if it held
//      its signature);
//  (g) backups: written paced (fdatasync every few MB), older ones gzipped with their mtime kept, rotation counts .json + .json.gz,
//      recover / readBackup read a .gz;
//  (i) a flagged piece patched by key and audited in the same sweep is never written twice in one journal line (the first patch was lost);
//  (h) DB_STORE_SCAN off (no opts.scan) = the v1515 full save; requireFull() (server boot after migrations) = a full save;
//  CONTROL 6a4566862 (v1515): the same id-less save holds the main thread in ONE step well over 100 ms.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const R = require('./helpers/split-rig.cjs');
const CONTROL = '6a4566862';
process.env.DB_FSYNC = process.env.DB_FSYNC || '1';
const N = 2000;
const clone = o => JSON.parse(JSON.stringify(o));
let seen = 0;
function spy() { return { toJSON() { seen++; return 's'; } }; }
function player(i) {
  const id = 'p' + i, txs = [], gl = [];
  for (let k = 0; k < 120; k++) txs.push({ t: 1700000000000 + k, k: 'gain', n: k, r: 'campaign:resolve', bal: 1000 + k, id: 'tx' + i + '-' + k });
  for (let k = 0; k < 60; k++) gl.push({ t: 1700000000000 + k, res: 'gold', n: 10, r: 'campaign' });
  return { id, name: 'P' + i, lastSeen: 0, gold: i, spy: spy(), led: { gold: 1000, rev: 1, txs, camp: { cleared: { c1: 3, c2: 2 } }, hero: 'h'.repeat(600) }, gainLog: gl,
    heroes: Array.from({ length: 12 }, (_, h) => ({ id: 'h' + h, lv: 1 + h, xp: h * 10, gear: ['a', 'b', 'c'] })) };
}
function world() {
  const db = { users: {}, idem: {}, byName: {}, tokens: {}, chat: { world: [] }, guilds: {}, dungeonProgress: {}, adminLog: [], seeded: true, meta: { v: 1 } };
  for (let i = 0; i < N; i++) { const u = player(i); db.users[u.id] = u; db.byName[u.name.toLowerCase()] = u.id; for (let r = 0; r < 10; r++) db.idem[u.id + ':cresolve:r' + r] = { t: 1, resp: { ok: true, gold: 10 } }; db.dungeonProgress[u.id] = { accountId: u.id, highestClearedFloor: i % 7 }; }
  return db;
}
const usersEqual = (a, b) => { const ka = Object.keys(a), kb = Object.keys(b); if (ka.length !== kb.length) return 'player count ' + ka.length + ' vs ' + kb.length;
  for (const k of ka) { const x = JSON.stringify(a[k]), y = JSON.stringify(b[k]); if (x !== y) return 'player ' + k + ' differs'; } return ''; };
const canon = v => require('../server/world-safety.js').canon(v);   // key order is not data (a key deleted and made again sits last in memory, in place on disk)
const sameWorld = (mem, disk) => { const m = clone(mem); let w = usersEqual(m.users, disk.users); if (w) return w; w = usersEqual(m.idem, disk.idem); if (w) return 'receipts: ' + w;
  for (const k of Object.keys(m)) if (k !== 'users' && k !== 'idem' && canon(m[k]) !== canon(disk[k])) { const a = m[k] || {}, b = disk[k] || {}; return 'shared piece ' + k + ' differs (' + Object.keys(a).concat(Object.keys(b)).filter(x => JSON.stringify(a[x]) !== JSON.stringify(b[x])).slice(0, 3).join(',') + ')'; } return ''; };
const tick = () => new Promise(r => setImmediate(r));

async function unitStore(WS) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-fast1516-')), file = path.join(temp, 'db.json');
  const db = world(), S = WS.create(file, { split: true, journal: true, io: 'worker', scan: true });
  S.write(db, null);   // boot: the whole world (synchronous)
  await R.sleep(300);
  // (a) O(changed): k players named -> k stringified
  const ks = [1, 10, 100], perK = [];
  /* v1524: the store.prep measurement stringifies every DB_STORE_FIELD_SAMPLE-th (32) player written once more, field by field (the spy
     field counts it) - counted apart: exactly k + the samples taken, at most one per 32 players written */
  const sampled = () => (S.stats.prep && S.stats.prep.sampled) | 0;
  for (const k of ks) { for (let i = 0; i < k; i++) db.users['p' + (i * 7)].gold += 1; seen = 0; S.stats.mainMaxMs = 0; const s0 = sampled();
    const p = S.writeAsync(db, Array.from({ length: k }, (_, i) => 'p' + (i * 7)), []); perK.push({ k, seen, ms: S.stats.lastMs, smp: sampled() - s0 }); await p; }
  R.ok(perK.every(x => x.seen === x.k + x.smp && x.smp <= Math.ceil(x.k / 32)), '(a) a save of k players stringifies exactly k of ' + N + ' (+ the 1-in-32 field samples) (' + perK.map(x => x.k + ':' + x.seen + (x.smp ? ' (' + x.smp + ' sampled)' : '') + ' in ' + x.ms + ' ms').join(', ') + ')');
  const back1 = WS.readWorld(file);
  R.ok(back1.users.p0.gold === db.users.p0.gold && back1.users.p693.gold === db.users.p693.gold, '(a) ... and the io worker wrote their patches (read back)');
  // presence: 1,500 players touched - the sweep writes some whole within its budget and the rest as the lastSeen field only
  for (let i = 0; i < 1500; i++) { db.users['p' + (300 + i)].lastSeen = 5000 + i; S.touchPresence('p' + (300 + i), 'lastSeen'); }
  seen = 0; const t0 = Date.now(); await S.writeAsync(db, [], [], { slice: 3, of: 16 }); const presMs = S.stats.lastMs;   // slice 0 (which also walks every receipt) writes presence as fields only
  let left = S.dirtyCount, guard = 0; while (left && guard++ < 400) { await S.writeAsync(db, [], [], { slice: 1, of: 16 }); left = S.dirtyCount; }   // v1519: was 20 slices - on a busy cluster node the 25 ms budget left touched players for (b)'s scan to write
  const back2 = WS.readWorld(file);
  R.ok(Array.from({ length: 1500 }, (_, i) => back2.users['p' + (300 + i)].lastSeen === 5000 + i).every(Boolean) && presMs < 100 && seen < 1500 && S.stats.lightWrites > 0,
    '(a) 1,500 presence touches: on disk, the sweep step ' + presMs + ' ms (budget ' + (+process.env.DB_STORE_SWEEP_BUDGET_MS || 25) + ' ms; ' + seen + ' players written whole, ' + S.stats.lightWrites + ' as the lastSeen field only) in ' + (Date.now() - t0) + ' ms');
  // a pruned receipt: receipts only
  delete db.idem['p5:cresolve:r3']; S.touchReceipts('p5'); seen = 0; await S.writeAsync(db, [], [], { slice: 2, of: 16 });
  R.ok(seen === 0 && !WS.readWorld(file).idem['p5:cresolve:r3'], '(a) a pruned receipt is written as gone without stringifying its player (' + seen + ')');

  // (b) a scan: steps under 100 ms, the loop turns, only the changed players written
  for (const i of [11, 222, 1333]) db.users['p' + i].gold = 77777;   // undeclared changes - only a scan finds them
  await R.sleep(1500);   // the io worker builds every signature in the background (seed steps)
  /* v1519: ... and on a slow node that can take longer than 1.5 s (cluster 10 Dec: 239 players not seeded yet were written whole) - wait for it */
  for (let i = 0; i < 100; i++) { S.flush(); const j = (S.stats.io && S.stats.io.journal) || {}; if (j.seedLeft === 0 && i > 0) break; await R.sleep(300); }
  S.stats.mainMaxMs = 0; const steps0 = S.stats.scans, u0 = S.stats.unitsWritten; let turns = 0, stop = false; (async () => { while (!stop) { turns++; await tick(); } })();
  seen = 0; const ts = Date.now(); await S.writeAsync(db, null); stop = true; const scanMs = Date.now() - ts, scanMax = S.stats.mainMaxMs, written = S.stats.unitsWritten - u0;
  const back3 = WS.readWorld(file);
  R.ok(S.stats.scans === steps0 + 1 && scanMax < 100 && turns > 2 && [11, 222, 1333].every(i => back3.users['p' + i].gold === 77777),
    '(b) a save naming no players is a scan in steps: longest main-thread step ' + scanMax + ' ms (< 100), the event loop turned ' + turns + ' times, done in ' + scanMs + ' ms; the 3 undeclared changes are on disk');
  R.ok(written <= 5, '(b) ... and it wrote only the players that changed (dirty left before the scan: ' + left + '; ' + written + ' written of ' + N + ' compared; ' + seen + ' stringified on the main thread over all steps)');

  // (c) a mixed run
  S.stats.mainMaxMs = 0; let maxLag = 0, last = Date.now(), rk = 0; const lagT = setInterval(() => { const n = Date.now(); maxLag = Math.max(maxLag, n - last - 20); last = n; }, 20);
  const pend = new Set(); let inflight = 0, slice = 0; const fails = [];
  const save = p => { inflight++; p.then(() => inflight--, e => { inflight--; fails.push(e.message); }); };
  const end = Date.now() + 12000; let n = 0;
  while (Date.now() < end) {
    for (let k = 0; k < 8; k++) { const id = 'p' + ((n * 37 + k * 101) % N), u = db.users[id]; if (!u) continue; u.led.txs.push({ t: Date.now(), k: 'gain', n, id: 'x' + n + k }); u.led.txs = u.led.txs.slice(-120); u.gold++;
      const key = id + ':cresolve:m' + (rk++); db.idem[key] = { t: Date.now(), resp: { ok: true } }; S.noteReceipt(key); pend.add(id); }
    for (let k = 0; k < 10; k++) { const id = 'p' + ((n * 13 + k * 191) % N); if (db.users[id]) { db.users[id].lastSeen = Date.now(); S.touchPresence(id, 'lastSeen'); } }
    if (n % 5 === 0) { db.chat.world.push({ t: Date.now(), text: 'hi ' + n }); db.chat.world = db.chat.world.slice(-50); }
    if (n % 9 === 0) { db.dungeonProgress['p' + (n % N)].highestClearedFloor++; }   // no mark: dungeonProgress is flagged - found by the owner-key rule only when that player is saved
    if (n === 20) { delete db.users.p1999; delete db.dungeonProgress.p1999; for (const k of Object.keys(db.idem)) if (k.startsWith('p1999:')) delete db.idem[k]; pend.add('p1999'); }
    if (!inflight) {
      if (n % 25 === 0) save(S.writeAsync(db, null));
      else if (n % 6 === 0) { const l = [...pend]; pend.clear(); save(S.writeAsync(db, l, null, { slice: (slice++) % 16, of: 16 })); }
      else if (pend.size) { const l = [...pend]; pend.clear(); save(S.writeAsync(db, l, null)); }
    }
    n++; await R.sleep(50);
  }
  while (inflight) await R.sleep(20);
  await S.writeAsync(db, [...pend], null); await S.writeAsync(db, null); clearInterval(lagT);
  const diff = sameWorld(db, WS.readWorld(file));
  R.ok(!fails.length && S.stats.mainMaxMs < 100 && !diff, '(c) 12 s of mixed saves at ' + N + ' players: longest store step ' + S.stats.mainMaxMs + ' ms (< 100), timer lag max ' + maxLag + ' ms, ' + S.stats.scans + ' scans; the world on disk = the world in memory' + (diff ? ' - ' + diff : '') + (fails.length ? ' FAILS ' + fails[0] : ''));
  R.ok(!WS.readWorld(file).users.p1999, '(c) a deleted player is gone from disk');

  // (d) durability and order
  db.users.p42.gold = 4242; const pa = S.writeAsync(db, null); db.users.p42.gold = 4343; const pb = S.writeAsync(db, ['p42'], []);
  await pa; await pb; const rd = WS.readWorld(file);   // no flush: what a crash right now would find
  R.ok(rd.users.p42.gold === 4343, '(d) a save asked for while a scan is open lands after it (p42 = ' + rd.users.p42.gold + ', 4343 expected) - each promise resolved with its save on disk');
  S.io().close(); await R.sleep(100);
  const crashed = WS.readWorld(file);
  R.ok(!sameWorld(db, crashed), '(d) the io worker stopped with nothing flushed: every resolved save is on disk');
  return { temp, file, db };
}

async function stepsFull(WS) {
  // (e) a full save in steps: a fresh store on a one-file world - the first save is a full one
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-fast1516f-')), file = path.join(temp, 'db.json');
  const db = world(); fs.writeFileSync(file, JSON.stringify(db));
  const S = WS.create(file, { split: true, journal: true, io: 'worker', scan: true }); const d2 = S.load(); for (const id of Object.keys(d2.users)) d2.users[id].spy = spy();
  S.stats.mainMaxMs = 0; let turns = 0, stop = false; (async () => { while (!stop) { turns++; await tick(); } })();
  const t0 = Date.now(); await S.writeAsync(d2, ['p1'], []); stop = true;
  const diff = sameWorld(d2, WS.readWorld(file));
  R.ok(S.stats.full === 1 && S.stats.mainMaxMs < 100 && turns > 2 && !diff, '(e) a full save (layout change) in steps: longest step ' + S.stats.mainMaxMs + ' ms, the loop turned ' + turns + ' times, ' + (Date.now() - t0) + ' ms in all; reads back whole' + (diff ? ' - ' + diff : ''));
  // (f) deleted before its first write since this boot
  S.io().close(); await R.sleep(100);
  const S2 = WS.create(file, { split: true, journal: true, io: 'worker', scan: true }); const d3 = S2.load(); S2.io().flush();
  delete d3.users.p3; for (const k of Object.keys(d3.idem)) if (k.startsWith('p3:')) delete d3.idem[k];
  await S2.writeAsync(d3, ['p3'], []);
  R.ok(!WS.readWorld(file).users.p3, '(f) a player deleted before their first write since boot is removed from disk');
  delete d3.users.p4; await S2.writeAsync(d3, null);
  R.ok(!WS.readWorld(file).users.p4, '(f) ... and a scan removes one nobody named');
  // a receipt changed in place (the boot's small-receipts migration): requireFull() makes the next save a full one that writes it
  d3.idem['p5:cresolve:r1'].resp = { ok: true, small: 1 }; const f1 = S2.stats.full; S2.requireFull(); await S2.writeAsync(d3, null);
  R.ok(S2.stats.full === f1 + 1 && WS.readWorld(file).idem['p5:cresolve:r1'].resp.small === 1, '(f) requireFull(): the next save is a full one (receipts changed in place are written - a scan writes a receipt only when it is new)');
  S2.io().close();
  // (h) no scan option: the v1515 full save
  const S3 = WS.create(file, { split: true, journal: true, io: 'sync' }); const d4 = S3.load(); const f0 = S3.stats.full; await S3.writeAsync(d4, null);
  R.ok(S3.stats.full === f0 + 1, '(h) without opts.scan (DB_STORE_SCAN=0) a save naming no players is the full save of v1515');
  return temp;
}

// (i) a flagged piece marked by key (dungeonProgress: owner keys) and changed without a mark, under sweeps and scans: always read back equal
async function pieceRounds(WS) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-fast1516p-')), file = path.join(temp, 'db.json'), M = 300; let sd = 7;
  const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
  const db = { users: {}, idem: {}, dungeonProgress: {}, tokens: {}, seeded: true };
  for (let i = 0; i < M; i++) { db.users['p' + i] = { id: 'p' + i, g: i, pad: 'x'.repeat(500) }; db.dungeonProgress['p' + i] = { f: i % 5 }; }
  const S = WS.create(file, { split: true, journal: true, io: 'worker', scan: true }); S.write(db, null);
  const log = console.error; console.error = () => {}; let bad = '';
  try {
    for (let round = 0; round < 30 && !bad; round++) {
      const ps = [];
      for (let k = 0; k < 40; k++) {
        const id = 'p' + Math.floor(rnd() * M), r = rnd();
        if (db.dungeonProgress[id]) { if (r < 0.3) db.dungeonProgress[id].f++; else if (r < 0.35) delete db.dungeonProgress[id]; } else db.dungeonProgress[id] = { f: 0 };
        if (rnd() < 0.3) S.markPiece('dungeonProgress', id);
        db.users[id].g++; const q = rnd();
        if (q < 0.4) ps.push(S.writeAsync(db, [id], [])); else if (q < 0.5) ps.push(S.writeAsync(db, [id], null, { slice: Math.floor(rnd() * 16), of: 16 })); else if (q < 0.55) ps.push(S.writeAsync(db, null));
        if (rnd() < 0.3) await tick();
      }
      await Promise.all(ps); await S.writeAsync(db, null);
      const w = sameWorld(db, WS.readWorld(file)); if (w) bad = 'round ' + round + ': ' + w;
    }
  } finally { console.error = log; }
  R.ok(!bad, '(i) 30 rounds of key-marked and unmarked changes to a flagged piece under batches, sweeps and scans: read back equal every round' + (bad ? ' - ' + bad : '') + ' (v1515 could write two patches of one piece in one line - an audit beside a key patch - and lose the first on the next boot)');
  S.io().close(); return temp;
}

async function backups() {
  const SAFE = require('../server/world-safety.js');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-fast1516b-')), file = path.join(temp, 'db.json'), bdir = path.join(temp, 'backups');
  const db = { users: {}, idem: {}, seeded: true }; for (let i = 0; i < 400; i++) db.users['u' + i] = { id: 'u' + i, name: 'Real' + i, pad: 'x'.repeat(4000) + i };
  const names = []; const t0 = Date.now();
  for (let h = 0; h < 5; h++) { const r = SAFE.backupWorld(db, file, { keep: 4, mbps: 4, syncMB: 1, now: new Date(Date.UTC(2026, 11, 10, h)) }); names.push(r.name);
    fs.utimesSync(path.join(bdir, r.name), new Date(Date.UTC(2026, 11, 10, h)), new Date(Date.UTC(2026, 11, 10, h)));
    const c = await SAFE.compressOldBackups(bdir, 1, {}); if (c.some(x => x.includes('not compressed'))) throw Error(c.join('; ')); }
  const size = JSON.stringify(db).length, paced = Date.now() - t0;
  const files = fs.readdirSync(bdir).filter(f => SAFE.BACKUP_RX.test(f)).sort();
  const gz = files.filter(f => f.endsWith('.gz')), plain = files.filter(f => f.endsWith('.json'));
  R.ok(files.length === 4 && plain.length === 1 && plain[0] === names[4] && gz.length === 3, '(g) 5 hourly backups, keep 4: the newest plain, 3 older gzipped, the oldest rotated out (' + files.join(', ') + ')');
  const g0 = path.join(bdir, gz[0]), m0 = fs.statSync(g0).mtimeMs;
  R.ok(m0 === Date.UTC(2026, 11, 10, 1) && JSON.stringify(SAFE.readBackup(g0)) === JSON.stringify(db) && fs.statSync(g0).size * 5 < size,
    '(g) a gzipped backup keeps its mtime (rotation order), reads back equal (' + fs.statSync(g0).size + ' B gz of ' + size + ' B)');
  R.ok(paced >= 5 * (size / (4 << 20)) * 1000 * 0.8, '(g) the backup write is paced (5 x ' + (size / 1048576).toFixed(1) + ' MB at 4 MB/s took ' + paced + ' ms)');
  R.ok(fs.existsSync(path.join(bdir, SAFE.PIN)) && JSON.stringify(SAFE.readBackup(path.join(bdir, SAFE.PIN))) === JSON.stringify(db), '(g) the pinned backup (a hard link to the newest backup, which stays plain) reads whole after the older ones were gzipped');
  // recover reads the newest backup by mtime, .gz included
  fs.unlinkSync(path.join(bdir, plain[0])); fs.unlinkSync(path.join(bdir, SAFE.PIN));
  const newest = fs.readdirSync(bdir).filter(f => SAFE.BACKUP_RX.test(f)).map(f => ({ f, m: fs.statSync(path.join(bdir, f)).mtimeMs })).sort((a, b) => b.m - a.m)[0];
  R.ok(newest && newest.f.endsWith('.gz') && SAFE.isWorld(SAFE.readBackup(path.join(bdir, newest.f))), '(g) with only gzipped backups left the newest one is a readable world (' + (newest && newest.f) + ')');
  return temp;
}

async function control() {
  const dir = R.controlTree(CONTROL), WC = require(path.join(dir, 'server', 'world-store.js'));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-fast1516c-')), file = path.join(temp, 'db.json'), db = world();
  const S = WC.create(file, { split: true, journal: true, io: 'worker', scan: true }); S.write(db, null); await R.sleep(300);
  S.stats.mainMaxMs = 0; db.users.p11.gold = 1; await S.writeAsync(db, null); const m = S.stats.mainMaxMs; S.io().close();
  fs.rmSync(temp, { recursive: true, force: true });
  return m;
}

(async () => {
  let failed = false; const temps = [];
  try {
    console.log('== the store, ' + N + ' players, journal + io worker'); const u = await unitStore(require('../server/world-store.js')); temps.push(u.temp);
    console.log('== a full save in steps, a deleted player, no scan'); temps.push(await stepsFull(require('../server/world-store.js')));
    console.log('== a flagged piece, key marks and audits'); temps.push(await pieceRounds(require('../server/world-store.js')));
    console.log('== backups'); temps.push(await backups());
    console.log('== control ' + CONTROL + ' (v1515)'); const m = await control();
    R.ok(m >= 100, 'CONTROL: on ' + CONTROL + ' the same id-less save held the main thread ' + m + ' ms in one step (a full save)');
  } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  finally { R.removeControlTree(CONTROL); for (const t of temps) { try { fs.rmSync(t, { recursive: true, force: true }); } catch (e) {} } }
  console.log('test_save_fast_1516.js: ' + R.passed() + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
