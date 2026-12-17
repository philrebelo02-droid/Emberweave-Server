'use strict';
// v1491 FASTER MAP LANDINGS (Phil 4 Dec 2026: "Increase the amount of players we can do if possible ... Less lag for players also").
// A city landing copied the WHOLE war watch (every player's last 20 attacks) to add one line, committed it whole and the save wrote it
// whole; the New York clock offset was worked out with Intl on every day-key. Same results, less work:
//  A. etOffsetMs (kept per UTC hour) = the v1490 function, for every 15 minutes of 2026-2027 (both changes of time), the seconds around
//     each change, and 20,000 random times 1970-2060;
//  B. the watch view (_stageKeyed) behaves like a whole JSON copy under random reads, nested edits, sets, deletes, re-adds, key lists,
//     'in' and JSON - and its commit is byte for byte the copy (key order too);
//  C. real servers, this tree and v1490 (CONTROL_1491, default ef278027b) on one seeded world with a 1,500-entry watch: 8 attack pairs x 2
//     rounds give identical replies, accounts and watch on disk; this tree copied one watch entry per landing, not the watch.
// Usage: node tests/test_war_watch_1491.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const CONTROL = process.env.CONTROL_1491 || 'ef278027b';
const SRC = fs.readFileSync(path.join(R.root, 'server.js'), 'utf8');
const OLD = execFileSync('git', ['show', CONTROL + ':server.js'], { cwd: R.root, maxBuffer: 1 << 30 }).toString('utf8');
const ok = R.ok;

// ---------------- A. the New York offset
{ const fnOf = (src, tag) => { const fmt = src.match(/const _etFmt=new Intl\.DateTimeFormat\([\s\S]*?\);/)[0], eo = src.match(/function etOffsetMs\(t\)\{[\s\S]*?\n[^\n]*\}/)[0];
    const c = { Intl, Date, Math, Map }; vm.createContext(c); vm.runInContext(fmt + '\n' + eo + '\nthis.f=etOffsetMs;', c); return c.f; };
  const mine = fnOf(SRC), old = fnOf(OLD); let n = 0, bad = 0;
  const cmp = t => { n++; if (mine(t) !== old(t)) bad++; };
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 15 * 60000) cmp(t);
  for (const ch of [Date.UTC(2026, 2, 8, 7), Date.UTC(2026, 10, 1, 6), Date.UTC(2027, 2, 14, 7), Date.UTC(2027, 10, 7, 6)]) for (let d = -7200000; d <= 7200000; d += 997) { cmp(ch + d); cmp(ch + d - 3600000 * 9); }
  for (let i = 0; i < 20000; i++) cmp(Math.floor(Math.random() * Date.UTC(2060, 0, 1)));
  for (let i = 0; i < 2000; i++) cmp(Date.now() + Math.floor(Math.random() * 3600000));   // the same hours again (answers from the table)
  ok(bad === 0 && n > 100000, 'A. etOffsetMs per UTC hour = the v1490 function at ' + n + ' times incl. every change of time (' + bad + ' different)'); }

// ---------------- B. the watch view vs a whole JSON copy
{ const a = SRC.indexOf('const _KEYED=Symbol'), b = SRC.indexOf('function worldSettlementDurable(');
  assert.ok(a > 0 && b > a, 'the watch view is in server.js');
  const c = { ATTACK_COPY_STATS: {}, JSON, Object, Reflect, Proxy, Symbol, Map, Set, Array }; vm.createContext(c); vm.runInContext(SRC.slice(a, b) + '\nthis.stage=_stageKeyed; this.K=_KEYED;', c);
  let runs = 0, bad = 0, firstBad = '';
  const rnd = n => Math.floor(Math.random() * n);
  for (let run = 0; run < 400; run++) {
    const base = {}; for (let i = 0; i < 6 + rnd(10); i++) base['p' + rnd(30)] = { id: 'p' + i, attacks: Array.from({ length: rnd(4) }, (_, j) => ({ t: j, won: !!(j & 1) })), t: i, guildId: rnd(2) ? null : 'g' + i };
    const live = JSON.parse(JSON.stringify(base)), copy = JSON.parse(JSON.stringify(base)), view = c.stage(live), seen = [[], []];
    for (let step = 0; step < 25; step++) {
      const k = 'p' + rnd(40), op = rnd(9), v = { id: k, attacks: [{ t: step, won: true }], t: step };
      for (const [o, log] of [[copy, seen[0]], [view, seen[1]]]) {
        if (op === 0) log.push(JSON.stringify(o[k]));
        else if (op === 1) { const e = o[k]; if (e && e.attacks) { e.attacks.push({ t: step }); e.t = step; } log.push(!!e); }
        else if (op === 2) o[k] = JSON.parse(JSON.stringify(v));
        else if (op === 3) delete o[k];
        else if (op === 4) log.push(Object.keys(o).join(','));
        else if (op === 5) log.push(k in o);
        else if (op === 6) log.push(JSON.stringify(o));
        else if (op === 7) log.push(Object.values(o).length + ':' + Object.entries(o).map(([x]) => x).join(','));
        else { const w = o[k] || { id: k, attacks: [] }; w.attacks = (w.attacks || []).slice(-19); w.attacks.push({ t: step }); o[k] = w; }   // the landing's own write
      }
    }
    runs++;
    const commit = view[c.K].commit(live), same = JSON.stringify(seen[0]) === JSON.stringify(seen[1]) && JSON.stringify(commit) === JSON.stringify(copy)
      && JSON.stringify(live) === JSON.stringify(base);   // the live watch is never written by the view
    if (!same) { bad++; if (!firstBad) firstBad = JSON.stringify({ base, seen, commit, copy }).slice(0, 600); }
  }
  ok(bad === 0, 'B. the watch view answers every read like a whole copy and commits the same object in the same key order (' + runs + ' random runs, ' + bad + ' different)' + (firstBad ? ' ' + firstBad : ''));
  { const live = { a: { x: 1 }, b: { x: 2 } }, view = c.stage(live); view.b.x = 3; void view.c;
    ok(JSON.stringify(view[c.K].keys()) === '["b"]' && view[c.K].commit(live).a === live.a, 'B. only the entries read or written are copied; the others in the commit are the live objects'); } }

// ---------------- C. real attacks: this tree vs v1490
const SQUADS = [['vael', 'sylthaine', 'vireo'], ['brannus', 'yenna', 'seyla'], ['kharos', 'tharl', 'orryn'], ['hobb', 'askel', 'calypsa']];
const CLOCK = /^(t|ts|at|now|iat|exp|created|lastSeen|depart|arrive|home|reachAt|readyAt|expireAt|startedAt|landedAt|resolvedAt|sentAt|serverNow|mtime|day|dayKey|skillImported|incCarry)$|At$|Ms$/;   // incCarry: Academy income carry, set to 0 only when the clock moved a millisecond between two reads (acadIncome) - a clock field
const IDS = /^(id|marchId|mid|requestId|rid|key|engine|sz|wallPct|wallFell|newLoc|wallDur|wallFellAt|wall)$/;
// v1508 (Phil 7 Dec: "Attacking player castles should be only giving resources"): a player castle win no longer pays gold, guild coins
// or hero XP, so those (and the ledger rows that record them) differ from v1490 on purpose; this test is about the war-watch copy.
const PAY = /^(gold|guildCoins|xp|txs|pvpDay|earnDay|coins|rev)$/;   // rev: the ledger saves fewer times with nothing to pay
/* v1509 War Shrine (Phil 7 Dec): Tears of Blood earned per kill are new bookkeeping the old tree never wrote - the fights still compare */
const SHRINE_KEYS = /^(tears|shrine|shrineDimmed|flame)$/;
/* v1527: v1513 Shrine Flame - a won castle attack that knocks the wall down may steal the castle's flame: the roll's seed carries the march id
   (random each run), so a reply's `flame` and the flame-stolen / flame-taken war mail came and went from run to run (13 Dec: DIFF 8, 12, 2 on
   three runs, base too by chance). The old tree has no flame; the fights, loot and injuries still compare whole. */
const FLAME_MAIL = x => !!(x && typeof x === 'object' && typeof x.kind === 'string' && /^flame-/.test(x.kind));
function unShrine(v) { if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.txs)) return v; const n = v.txs.filter(t => t && t.src === 'shrine-tears').length; if (!n) return v; return { ...v, txs: v.txs.filter(t => !(t && t.src === 'shrine-tears')), rev: typeof v.rev === 'number' ? v.rev - n : v.rev }; }
/* v1556 Achievement Journal (Phil 17 Dec): feats earned in these fights (or credited at boot for what the save already proves) are new
   bookkeeping the old tree never wrote - led.ach, its journal:<id> ledger rows and gain-log lines, the diamonds they paid and the rev bumps (rev left out of every ledger, old and new). The fights still compare. */
function unJournal(v) { if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.gainLog)) v = { ...v, gainLog: v.gainLog.filter(g => !(g && g.r === 'journal')) }; if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.txs) || !('rev' in v)) return v; const paid = Object.values((v.ach && v.ach.paid) || {}).reduce((s, p) => s + ((p && p.gems) | 0), 0); const o = { ...v, txs: v.txs.filter(t => !(t && typeof t.src === 'string' && /^journal:/.test(t.src))) }; delete o.ach; delete o.rev; if (typeof o.gems === 'number') o.gems -= paid; return o; }
function norm(v) { v = unShrine(unJournal(v)); if (Array.isArray(v)) return v.filter(x => !FLAME_MAIL(x)).map(norm); if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) { if (CLOCK.test(k) || IDS.test(k) || PAY.test(k) || SHRINE_KEYS.test(k)) continue; o[k] = norm(v[k]); } return o; }
  if (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v)) return '<id>'; return v; }
const digest = v => JSON.stringify(norm(v));
async function seedWorld() {
  const S = await R.server({ env: { DB_STORE_PIECES: '0' } });
  try {
    const B = await R.boot(S, 'ww', 16, { heroes: [].concat(...SQUADS) });
    for (let i = 0; i < 16; i++) await S.req('POST', '/api/save', { wall: SQUADS[i % 4].map(k => ({ key: k })) }, B.players[i].token, B.players[i].ip);
    await R.sleep(800); await S.kill();
    const w = WS.readWorld(S.db); w.watch = w.watch || {};
    for (let i = 0; i < 1500; i++) w.watch['fa' + String(i).padStart(14, '0')] = { id: 'fa' + i, name: 'Watcher' + i, guildId: null, t: Date.now(), defends: [], scouts: [], attacks: [{ t: Date.now() - i, target: 'T' + (i % 7), won: !!(i & 1), verified: true }] };
    w.watch[B.players[0].id] = { id: B.players[0].id, name: 'wwP0', guildId: null, t: Date.now(), defends: [], scouts: [], attacks: [{ t: 1, target: 'old', won: true, verified: true }] };   // an attacker with an entry already
    WS.writeWorld(S.db, w);
    return { db: S.db, B };
  } finally { await S.kill(); }
}
async function runOn(dir, seed) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-watch1491-')), db = path.join(temp, 'db.json');
  fs.copyFileSync(seed.db, db); fs.cpSync(seed.db + '.d', db + '.d', { recursive: true });
  const S = await R.server({ dir, temp, db, env: { DB_STORE_PIECES: '1' } });
  await S.start(seed.B.adminId);
  try {
    const A = (await S.req('POST', '/api/login', { name: 'wwAdm', pass: 'password1' })).body.token;
    const P = seed.B.players, replies = [];
    for (let round = 0; round < 2; round++) for (let i = 0; i < 8; i++) {
      const atk = P[i], def = P[8 + i], sq = SQUADS[i % 4];
      if (round === 0) { const w = await S.req('POST', '/api/world/war/declare', { defId: def.id, requestId: 'ww-war-' + i }, atk.token, atk.ip);
        assert.ok(w.body.ok, 'declare ' + JSON.stringify(w.body).slice(0, 160)); await R.sleep(Math.max(0, (w.body.readyAt || 0) - Date.now()) + 60); }
      const m = await S.req('POST', '/api/world/city/start', { defId: def.id, heroIds: sq, requestId: 'ww-march-' + round + '-' + i }, atk.token, atk.ip);
      if (!m.body.ok && /0% HP/.test(m.body.error || '')) { replies.push({ skipped: 'fallen squad' }); continue; }
      assert.ok(m.body.ok, 'march ' + JSON.stringify(m.body).slice(0, 160)); await R.sleep(Math.max(0, m.body.arriveAt - Date.now()) + 60);
      /* v1514: the castle fight's seed is tied to the march (its start request id); the old tree seeds by the attack's request id - the same id here keeps both fights equal */
      let a = null; for (let t = 0; t < 20; t++) { a = await S.req('POST', '/api/pvp/attack', { defId: def.id, marchId: m.body.marchId, requestId: 'ww-march-' + round + '-' + i }, atk.token, atk.ip); if (a.status !== 503) break; await R.sleep(200); }
      assert.ok(a.body.ok, 'attack ' + JSON.stringify(a.body).slice(0, 200)); replies.push(a.body);
    }
    const st = await R.quiet(async () => (await S.req('GET', '/api/dev/save-stats', null, A)).body) || (await S.req('GET', '/api/dev/save-stats', null, A)).body;
    await S.kill();
    const w = WS.readWorld(db), accounts = {};
    for (const p of P) { const u = w.users[p.id]; accounts[p.id] = { led: u.led, witch: u.witch, worldCityMarches: u.worldCityMarches, pvpMail: u.pvpMail, pvpDay: u.pvpDay, wall: u.wall }; }
    return { replies, accounts, watch: w.watch, copy: st.attackCopy || {} };
  } finally { await S.kill(); }
}
(async () => {
  let ctlDir = null;
  try {
    const seed = await seedWorld();
    const mine = await runOn(R.root, seed); ctlDir = R.controlTree(CONTROL);
    /* v1514 re-baseline: the approved hero power balance (22a-flat 7f8716fc2, Phil 10 Dec) gives Attack / Hybrid heroes x1.24 Attack growth per level;
       the boot heroes are levelled (heroXp 200000), so every castle fight hit harder on this tree than on v1490. The control tree (this process's
       own copy) gets the same growth in server/sim.js and the page (tests/helpers/growth-1514.js), so both servers fight with today's approved
       stats and the replies are still compared whole. */
    for (const f of ['server/sim.js', 'emberweave-heroes.html']) require('./helpers/growth-1514.js').patchFile(path.join(ctlDir, f));
    const ctl = await runOn(ctlDir, seed);
    const fought = mine.replies.filter(r => !r.skipped).length;
    ok(mine.replies.length === 16 && fought >= 8, 'C. 16 attacks ran (' + fought + ' fought, the rest a fallen squad on both trees)');
    const rd = mine.replies.map((r, i) => digest(r) === digest(ctl.replies[i]) ? null : i).filter(x => x !== null);
    if (rd.length) { const a = norm(mine.replies[rd[0]]), b = norm(ctl.replies[rd[0]]);   /* v1527: say WHAT differs (top-level keys, then a short slice of each) */
      const ks = [...new Set(Object.keys(a || {}).concat(Object.keys(b || {})))].filter(k => JSON.stringify(a && a[k]) !== JSON.stringify(b && b[k]));
      console.log('  reply ' + rd[0] + ' differs in: ' + ks.join(', ')); for (const k of ks.slice(0, 4)) console.log('    ' + k + ' this tree: ' + String(JSON.stringify(a && a[k])).slice(0, 300) + '\n    ' + k + ' v1490:     ' + String(JSON.stringify(b && b[k])).slice(0, 300)); }
    ok(rd.length === 0, 'C. every attack reply (result, loot, injuries, replay) = v1490 (' + (rd.length ? 'DIFF ' + rd.join(',') : '0 different') + ')');
    /* v1520 (march-slim): this tree keeps settled marches small (no squad snapshots, no Witches Hut copy, the holder's own fields) - the
       control's accounts get the same record shapes (server/march-slim.js), everything else is compared as before */
    { const MSL = require('../server/march-slim.js'), K = new Set([undefined, '', 'castle', 'embattack', 'siege', 'mine']);
      if (process.env.DB_MARCH_SLIM !== '0') for (const a of Object.values(ctl.accounts)) for (const L of [a && a.worldCityMarches, a && a.worldMineMarches]) if (Array.isArray(L)) for (const m of L) MSL.slimOld(m, K); }
    const ad = Object.keys(mine.accounts).filter(id => digest(mine.accounts[id]) !== digest(ctl.accounts[id]));
    const where = (x, y, p) => { if (JSON.stringify(x) === JSON.stringify(y)) return null; if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) { const r = where(x[k], y[k], p + '.' + k); if (r) return r; } } return p + ': ' + String(JSON.stringify(x)).slice(0, 160) + ' vs ' + String(JSON.stringify(y)).slice(0, 160); };
    if (ad.length) console.log('  first difference: ' + where(norm(mine.accounts[ad[0]]), norm(ctl.accounts[ad[0]]), 'account'));
    ok(ad.length === 0, 'C. every account on disk after (ledger, Witch\'s Hut, marches, war mail) = v1490 (' + ad.length + ' different)');
    ok(digest(mine.watch) === digest(ctl.watch) && Object.keys(mine.watch).join() === Object.keys(ctl.watch).join(), 'C. the war watch on disk = v1490, same entries in the same order (' + Object.keys(mine.watch).length + ' entries)');
    const p0 = seed.B.players[0].id; ok(mine.watch[p0] && mine.watch[p0].attacks.length >= 2 && mine.watch[p0].attacks[0].target === 'old', 'C. an attacker\'s existing entry kept its old line and got the new ones');
    ok(Object.keys(mine.watch).filter(k => /^fa\d{14}$/.test(k)).length === 1500, 'C. the 1,500 other entries are all still there');
    ok(mine.copy.watchEntries >= 1 && mine.copy.watchEntries <= fought, 'C. this tree copied ' + mine.copy.watchEntries + ' existing watch entr' + (mine.copy.watchEntries === 1 ? 'y' : 'ies') + ' for ' + fought + ' landings (only the attacker own entry; v1490 copied the whole ' + Math.round(JSON.stringify(ctl.watch).length / 1024) + ' KB watch each time)');
    ok(mine.copy.moves >= fought && mine.copy.shallow >= fought, 'C. march starts used the copy-on-first-touch view (' + mine.copy.moves + ') and war mail was copied as a list of the same reports (' + mine.copy.shallow + ')');
  } finally { if (ctlDir) R.removeControlTree(CONTROL); }
  console.log('\n' + R.passed() + ' checks passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
