'use strict';
// v1515 (Phil 10 Dec 2026: "The only issues for holding should be arena top picks and skyfall reports. The rest shouldn't last more
// than an hour before its left in the players reports" / "Battle reports should be primarily client host after hour" / Skyfall:
// "fully watchable reports until basically 4 hours after the last fight finished"; results recorded forever).
//   A) server rules with a controlled clock (the REPORTS block of server.js in a sandbox):
//      served + acked; still there at 59 min, gone at 61 min; an un-acked report (offline defender) stays; the season notice goes
//      at the ack as before; a settled march keeps its small receipt (no fight) once collected + an hour old; Skyfall fights stay
//      until 4 h after the TOURNAMENT's last fight (earlier rounds watchable while it runs; 3 h 59 kept, 4 h 01 gone) with results, rewards and tournaments.history unchanged;
//      Arena top picks and defence records untouched; Watch Tower entries over an hour go; the gain log keeps 200.
//   B) the device (the page's own mail + report-store code in a sandbox, a small IndexedDB stand-in): each report tab keeps 100 rolling; the
//      store merges and dedupes; the cloud save no longer carries the report tabs once the store holds them; the ack goes out only
//      after the store has written; a device without IndexedDB keeps the old way.
//   C) a real server (cluster only): a city attack's reports served, acked, kept, swept after an hour; the defender who never
//      collected keeps theirs; a retried attack after the sweep pays nothing twice; Arena defence records + Skyfall history untouched.
// Usage: node tests/test_reports_client_1515.js            (A + B + C)
//        REPORTS_1515_NO_SERVER=1 node tests/...           (A + B only)
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net'), vm = require('node:vm');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const MIN = 60000, HOUR = 3600000;
const clone = v => JSON.parse(JSON.stringify(v));

/* ---------------- A) server rules ---------------- */
function partA() {
  console.log('A) server rules (sandbox clock)');
  const src = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const a = src.indexOf('/* ==== v1515 REPORTS LIVE ON THE DEVICE (begin)'), b = src.indexOf('/* ==== v1515 REPORTS LIVE ON THE DEVICE (end) ==== */');
  assert.ok(a > 0 && b > a, 'REPORTS block found');
  let writes = [], warClock = 0;
  const ctx = { DB: { users: {} }, console, process: { env: {} }, Math, Object, Array, Set, String, JSON, Number,
    _worldSettlementPlanning: null, PG_BOOT_PENDING: false, warNow: () => warClock,
    writeDB: (ids, pieces) => writes.push({ ids: ids && ids.slice(), pieces: pieces && pieces.slice() }), _dp() {}, _dpk() {},
    MARCH_KEEP_MS: 2 * 86400000, uid: () => 'x' + (++uidN) };
  let uidN = 0;
  const keep = +(/const PVP_MAIL_KEEP=(\d+);/.exec(src) || [])[1], tabKeep = +(/const MAIL_TAB_KEEP=(\d+);/.exec(src) || [])[1];
  ok(keep === 100 && tabKeep === 100, 'Phil 10 Dec: every report tab holds 100 on the server (war mail ' + keep + ', march reports ' + tabKeep + ')');
  ctx.PVP_MAIL_KEEP = keep; ctx.MAIL_TAB_KEEP = tabKeep;
  const pick = name => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && !--d) return src.slice(i, k + 1); } };
  vm.createContext(ctx); vm.runInContext(src.slice(a, b) + String.fromCharCode(10) + pick('rallyMail'), ctx);
  ok((src.match(/pvpMail\.push\(/g) || []).length === (src.match(/if\([a-z]+\.pvpMail\.length>PVP_MAIL_KEEP\) *[a-z]+\.pvpMail=[a-z]+\.pvpMail\.slice\(-PVP_MAIL_KEEP\)/g) || []).length,
    'every war-mail writer adds one report and trims to the keep (one in, one out)');
  { const names = {}; for (const m of src.matchAll(/^function ([A-Za-z0-9_$]+)\(/gm)) names[m[1]] = (names[m[1]] || 0) + 1;
    const dup = Object.keys(names).filter(k => names[k] > 1 && k !== 'findOpenSession');   // findOpenSession: two copies since before v1515
    ok(dup.length === 0, 'no server function is declared twice (a second receiptSlim once replaced the request-receipt shrinker and broke every retry): ' + dup.join(','));
    ok(/function receiptMake\(key,t,resp\)\{ const slim=receiptSlim\(key,resp\);/.test(src) && /function receiptSlim\(key,resp\)/.test(src), 'the request-receipt shrinker is the original receiptSlim(key,resp)'); }
  ok(/const RESOURCE_LOG_KEEP = 200;/.test(src), 'resource gain log keeps 200 (was 2000)');
  ok(/const GEM_LOG_KEEP = 400;/.test(src), 'gem log unchanged (400)');
  ok(/RESOURCE_LOG_KEEP/.test(src) && /u\.gainLog\.length>RESOURCE_LOG_KEEP/.test(src), 'the gain log is trimmed to its keep');
  { // Coordinator 10 Dec: the 200 cut must never weaken the 60 s spike check - 300 small gains in one minute are all counted
    const gs = src.indexOf('const SPIKE_GEMS ='), ge = src.indexOf("/* A player's diamond history", gs);
    let clock = 1_800_000_000_000; class TD extends Date { static now() { return clock; } }
    const sDB = { reports: [], feedback: [] }; let cid = 0;
    const sctx = vm.createContext({ DB: sDB, worldPlanningDB: () => sDB, Date: TD, process: { env: {} }, console: { log() {} }, uid: () => 'c' + (++cid), writeDB() {}, SAVE_ROUTES_NAMED: true, nyDayKey: t => new Date(t || clock).toISOString().slice(0, 10) });
    vm.runInContext(src.slice(gs, ge), sctx);
    const su = { id: 'spk', name: 'Spk', led: { gold: 0 } };
    for (let i = 0; i < 300; i++) { sctx.resourceGain(su, 'gold', 20000, 'quest'); clock += 150; }   // 6,000,000 gold in 45 s; the window is 5,000,000
    const spike = sDB.feedback.filter(f => f.kind === 'cheat' && f.resource === 'gold' && f.scope === 'window');
    ok(spike.length === 1 && spike[0].amount > 5000000, '300 small gold gains in 45 s still raise the 60 s spike case (the 200-entry log keeps the whole window): ' + (spike[0] && spike[0].amount));
    ok(su.gainLog.length === 300, 'every gain inside the 60 s window stays in the log (' + su.gainLog.length + ')');
    clock += 61000; sctx.resourceGain(su, 'gold', 1, 'quest');
    ok(su.gainLog.length === 200, 'once the window has passed the log is back to 200 (' + su.gainLog.length + ')');
    const su2 = { id: 'spk2', name: 'Spk2', led: { gold: 0 } }; sDB.feedback = [];
    for (let i = 0; i < 300; i++) { sctx.resourceGain(su2, 'gold', 16000, 'quest'); clock += 150; }   // 4,800,000: under the window
    ok(!sDB.feedback.some(f => f.resource === 'gold' && f.scope === 'window'), 'no case below the window limit (no false alarm from the longer log)'); }
  const T = 1_800_000_000_000;
  const mkUser = () => ({ id: 'u1', name: 'Defender', pvpMail: [], worldCityMarches: [], worldMineMarches: [],
    arenaDefenses: [{ id: 'ad1', t: T - 30 * 86400000, battle: { seed: 1, mineSnap: [{ key: 'vael' }], foe: [{ key: 'iver' }] } }] });
  const u = mkUser(); ctx.DB.users.u1 = u;
  u.pvpMail.push({ id: 'r1', from: 'Raider', won: true, t: T, marchId: 'mA', battle: { seed: 7, mineSnap: [1], foe: [2] } });
  u.pvpMail.push({ id: 'r2', kind: 'skyfall-season', t: T, place: 'champion' });
  u.pvpMail.push({ id: 'r3', from: 'Other', won: false, t: T, battle: { seed: 8, mineSnap: [1], foe: [2] } });   // never collected
  u.worldCityMarches.push({ id: 'mA', resolved: true, resolvedAt: T, homeAt: T + 5 * MIN,
    receipt: { ok: true, won: true, rounds: 3, loot: { gold: 0, plunder: { iron: 5 } }, log: ['x'], replay: { seed: 7, snaps: [1], foe: [2] }, wallPct: 92 } });
  u.worldMineMarches.push({ id: 'mM', resolved: true, resolvedAt: T, receipt: { ok: true, won: true, granted: 40, garrison: [{ key: 'm' }], replay: { seed: 9 } } });
  u.worldMineMarches.push({ id: 'mN', resolved: true, resolvedAt: T, receipt: { ok: true, won: false, granted: 0, garrison: [{ key: 'm' }], replay: { seed: 10 } } });   // never collected
  const n = ctx.reportsAck(u, ['r1', 'r2'], ['mM'], T + MIN);
  ok(n >= 3, 'the ack names the war mail and the settled mine march');
  ok(u.pvpMail.some(r => r.id === 'r1' && r.ackAt === T + MIN), 'a collected report is stamped, not deleted at the ack');
  ok(!u.pvpMail.some(r => r.id === 'r2'), 'the Skyfall season notice still goes at the ack (unchanged)');
  ok(u.worldCityMarches[0].reportAckAt === T + MIN, 'acking an attack report marks its settled march collected too');
  ctx.reportsSweepUser(u, T + 59 * MIN);
  ok(u.pvpMail.some(r => r.id === 'r1' && r.battle), 'at 59 min the collected report is still on the server with its fight');
  ok(u.worldCityMarches[0].receipt.replay && u.worldMineMarches[0].receipt.replay, 'at 59 min the settled receipts still carry the fight');
  ctx.reportsSweepUser(u, T + 61 * MIN);
  ok(!u.pvpMail.some(r => r.id === 'r1'), 'at 61 min the collected report is gone from the server');
  ok(u.pvpMail.some(r => r.id === 'r3' && r.battle), 'an un-collected report (offline defender) stays');
  const rc = u.worldCityMarches[0].receipt;
  ok(u.worldCityMarches[0].resolved && rc.slim && !rc.replay && !rc.log && rc.won === true && rc.rounds === 3 && rc.loot.plunder.iron === 5 && rc.wallPct === 92,
    'the settled march stays (late-retry guard) with its small result only - no replay, no log');
  ok(u.worldMineMarches[0].receipt.slim && !u.worldMineMarches[0].receipt.garrison && u.worldMineMarches[0].receipt.granted === 40, 'a collected mine receipt keeps the haul, not the guards or the fight');
  ok(!u.worldMineMarches[1].receipt.slim && u.worldMineMarches[1].receipt.replay, 'an un-collected mine receipt keeps its fight');
  ctx.reportsSweepUser(u, T + 3 * HOUR);
  ok(u.pvpMail.some(r => r.id === 'r3'), 'the offline defender\'s report is still there 3 h later');
  ctx.reportsAck(u, ['r3'], [], T + 3 * HOUR + MIN);
  ok(!u.pvpMail.some(r => r.id === 'r3'), 'once fetched and acked, a report already over an hour old goes at once');
  ok(JSON.stringify(u.arenaDefenses) === JSON.stringify(mkUser().arenaDefenses), 'Arena defence records untouched');

  // Offline 3 days (Phil 10 Dec 15:2x): 130 attacks while away -> the newest 100, the oldest 30 rolled off one by one; nothing else drops them
  { const off = { id: 'off', pvpMail: [], worldCityMarches: [], worldMineMarches: [] }; let oneByOne = true;
    for (let i = 1; i <= 130; i++) { ctx.rallyMail(off, { from: 'R' + i, won: true, t: T + i * 33 * MIN, battle: { seed: i } });
      if (i > 100 && !(off.pvpMail.length === 100 && off.pvpMail[0].from === 'R' + (i - 99) && off.pvpMail[99].from === 'R' + i)) oneByOne = false; }
    ok(oneByOne && off.pvpMail.length === 100 && off.pvpMail[0].from === 'R31', 'War (server): offline 3 days, 130 attacks -> the newest 100 kept, the oldest 30 rolled off one by one');
    for (const h of [1, 5, 48, 72, 96]) ctx.reportsSweepUser(off, T + 130 * 33 * MIN + h * HOUR);
    ok(off.pvpMail.length === 100 && off.pvpMail.every(r => r.battle), 'the sweep never drops an uncollected report, even days later');
    const ids = off.pvpMail.map(r => r.id); const now = T + 130 * 33 * MIN + 96 * HOUR;
    ctx.reportsAck(off, ids, [], now); ok(off.pvpMail.length === 0, 'collected 4 days later (all over an hour old): the server copies go');
    // the World Map tabs: settled marches whose report was never collected
    ctx.DB.reportsEpoch1515 = T;
    for (const [list, mine, kind] of [['worldMineMarches', true, undefined], ['worldCityMarches', false, 'siege']]) {
      const pl = { id: 'pl', [list]: [] }; let one = true;
      for (let i = 1; i <= 130; i++) { pl[list].push({ id: 'k' + i, kind, resolved: true, resolvedAt: T + i * 33 * MIN, receipt: { ok: true, won: true, granted: 5, replay: { seed: i } } });
        pl[list] = ctx.marchListTrim(pl[list], T + i * 33 * MIN, mine);
        if (i > 100 && pl[list].filter(m => m.receipt.replay).length !== 100) one = false;
        { const r = pl[list].find(m => m.id === 'k' + (i - 100)); if (i > 100 && r && r.receipt.replay) one = false; } }
      const tab = mine ? 'Mines' : 'War (sieges)';
      ok(one && pl[list].filter(m => m.receipt.replay)[0].id === 'k31', tab + ' (server): 130 uncollected reports over 3 days -> the newest 100, the oldest 30 rolled off one by one');
      const later = ctx.marchListTrim(pl[list], T + 130 * 33 * MIN + 3 * 86400000, mine);
      ok(later.filter(m => m.receipt.replay).length === 100, tab + ': the 2-day settled-march cut never drops an uncollected report (3 days later: 100 still there)');
      ok(!later.some(m => m.id === 'k1'), tab + ': a rolled-off report old march goes at the 2-day cut as before');
      for (const m of later) m.reportAckAt = T + 130 * 33 * MIN + 3 * 86400000;
      const after = ctx.marchListTrim(later, T + 130 * 33 * MIN + 3 * 86400000 + MIN, mine);
      ok(after.length === 0, tab + ': once collected, marches past the 2 days go as before');
    }
    const legacy = [{ id: 'old', resolved: true, resolvedAt: T - 3 * 86400000, receipt: { ok: true, replay: { seed: 1 } } }];
    ok(ctx.marchListTrim(legacy, T + HOUR, true).length === 0, 'a march settled before v1515 (delivered the old way) keeps the old 2-day rule');
    const fresh = [{ id: 'f', resolved: true, resolvedAt: T + HOUR, receipt: { ok: true, won: false, replay: { seed: 1 } } }];
    ok(ctx.marchListTrim(fresh, T + HOUR + MIN, true).length === 1, 'a fresh settled march stays (late-retry guard)');
    ok(!ctx.marchReportPending({ kind: 'defend', resolved: true, resolvedAt: T + HOUR, receipt: { ok: true } }, false), 'defend / garrison / rally lines are not tab reports');
    delete ctx.DB.reportsEpoch1515; }

  // Skyfall
  const fight = (k, t) => ({ n: k, t, ag: 'gA', am: 'p1', al: 0, dm: 'p2', dl: 0, lane: 0, seed: 100 + k, won: true, ah: [{ hp: 10 }], dh: [{ hp: 0 }] });
  const L = T + 2 * HOUR;
  const tour = { schedule: [{ resultsUntil: T + 30 * HOUR }, { resultsUntil: T + 60 * HOUR }], matches: {
    m0: { id: 'm0', roundIndex: 0, state: 'finished', winnerGuildId: 'gA', sides: { gA: { citadels: [] }, gB: { citadels: [] } }, eventLog: [{ e: 'ASSAULT', won: true }], fights: [fight(1, T + HOUR), fight(2, T + 90 * MIN)], fightN: 2, lastFightAt: T + 90 * MIN },
    m1: { id: 'm1', roundIndex: 0, state: 'finished', winnerGuildId: 'gC', sides: {}, eventLog: [], fights: [fight(1, L)], fightN: 1, lastFightAt: L },
    m2: { id: 'm2', roundIndex: 1, state: 'live', fights: [fight(1, T)], fightN: 1, lastFightAt: T } } };
  const history = { '2026-W49': { weekKey: '2026-W49', championGuildId: 'gA', rounds: [{ name: 'Final', matches: [{ winnerGuildId: 'gA', towers: 3 }] }] } };
  ctx.DB.tournaments = { current: tour, history: clone(history) };
  ctx.DB.arenaTop = [{ id: 'top1', t: T - 90 * 86400000, votes: { x: 1 }, battle: { seed: 5 } }];
  const arenaTopBefore = clone(ctx.DB.arenaTop);
  const results = () => JSON.stringify(Object.values(tour.matches).map(m => [m.id, m.state, m.winnerGuildId, m.sides, m.eventLog, m.fightN]));
  const resBefore = results();
  // the tournament is still running (round 1 live): earlier rounds stay watchable however long ago they were fought
  warClock = L + 10 * HOUR; ctx.reportsSweepAll(T + 3 * HOUR);
  ok(tour.matches.m0.fights && tour.matches.m1.fights && tour.matches.m2.fights, 'Skyfall: while the tournament runs, round 1 fights stay watchable 10 h after that round ended');
  // the final ends: the whole tournament's clock starts at its last fight
  const LAST = L + 11 * HOUR;
  tour.matches.m2.fights.push(fight(2, LAST)); tour.matches.m2.fightN = 2; tour.matches.m2.lastFightAt = LAST;
  tour.matches.m2.state = 'finished'; tour.matches.m2.winnerGuildId = 'gA'; tour.state = 'finished'; tour.championGuildId = 'gA';
  const resFinal = results();
  warClock = LAST + 3 * HOUR + 59 * MIN; ctx.reportsSweepAll(T + 3 * HOUR);
  ok(tour.matches.m0.fights && tour.matches.m1.fights && tour.matches.m2.fights, 'Skyfall: 3 h 59 min after the last fight of the tournament every fight of every round is still watchable');
  warClock = LAST + 4 * HOUR + MIN; writes = []; ctx.reportsSweepAll(T + 3 * HOUR);
  ok(!tour.matches.m0.fights && !tour.matches.m1.fights && !tour.matches.m2.fights && tour.matches.m0.fightsExpiredAt, 'Skyfall: 4 h 01 min after the last fight of the tournament the replays are gone (every round)');
  ok(results() === resFinal && resFinal.indexOf('"m0","finished","gA"') > 0 && resBefore.indexOf('"m1","finished","gC"') > 0, 'Skyfall results untouched: state, winner, sides, event log (summary counts), fight count');
  ok(tour.state === 'finished' && tour.championGuildId === 'gA', 'Skyfall: the champion stays');
  ok(JSON.stringify(ctx.DB.tournaments.history) === JSON.stringify(history), 'tournaments.history unchanged after the cleanup');
  ok(JSON.stringify(ctx.DB.arenaTop) === JSON.stringify(arenaTopBefore), 'Arena top picks untouched by the sweep');
  ok(writes.some(w => w.pieces && w.pieces.includes('tournaments')), 'the Skyfall cleanup is saved');
  // every match finished but the tournament itself not finished (no champion yet): everything stays
  const t2 = { state: 'bracket', matches: { a: { roundIndex: 0, state: 'finished', fights: [fight(1, T)], lastFightAt: T } } };
  ctx.warPruneFights(t2, null, T + 30 * HOUR);
  ok(t2.matches.a.fights, 'Skyfall: nothing goes before the tournament itself is finished');
  // Watch Tower
  ctx.DB.watch = { u1: { id: 'u1', t: T + 3 * HOUR - 61 * MIN, attacks: [] }, u2: { id: 'u2', t: T + 3 * HOUR - 5 * MIN, attacks: [] } };
  ctx.reportsSweepAll(T + 3 * HOUR);
  ok(!ctx.DB.watch.u1 && ctx.DB.watch.u2, 'Watch Tower: an entry over an hour old goes, a fresh one stays');
}

/* ---------------- B) the device ---------------- */
function fakeIDB() {
  const stores = {}; const log = [];
  return { log, stores, open(name) {
    const req = {}; setTimeout(() => {
      const db = { objectStoreNames: [], createObjectStore() {}, close() {},
        transaction(s, mode) { const tx = {}; const key = name + '/' + s; stores[key] = stores[key] || new Map();
          tx.objectStore = () => ({ get(k) { const r = { result: clone(stores[key].get(k) || null) }; setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return r; },
            put(v, k) { stores[key].set(k, clone(v)); log.push('put ' + k); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return {}; } });
          return tx; } };
      req.result = db; req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess();
    }, 0); return req; } };
}
async function partB() {
  console.log('B) the device');
  const html = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
  const s1 = html.indexOf('const MAIL_CAP='), s2 = html.indexOf('function mailUnread(');
  assert.ok(s1 > 0 && s2 > s1, 'mail code found');
  const idb = fakeIDB(), apiLog = [];
  const c = { G: { mail: { inbox: [], war: [], mines: [], scouts: [] }, gold: 5 }, Date, setTimeout, clearTimeout, Promise, JSON, Set, Object, String, Array,
    indexedDB: idb, ACC: { id: 'acct1', token: 'tok' }, updateMailBadges() {}, saveGLocalOnly() {}, console,
    api: (route, method, body) => { apiLog.push([route, body, idb.log.length]); return Promise.resolve({ ok: true }); } };
  c.ensureMail = () => c.G.mail;
  vm.createContext(c);
  vm.runInContext(html.slice(s1, s2).replace('const MAIL_CAP', 'var MAIL_CAP'), c);
  const flush = () => new Promise(r => setTimeout(r, 30));
  // Phil 10 Dec 15:2x: each tab holds 100, the 101st arrival rolls out only that tab's single oldest
  for (const tab of ['war', 'mines', 'scouts']) {
    let rolled = true;
    for (let i = 1; i <= 130; i++) { c.addMail(tab, { subj: tab + ' ' + i, marchId: tab + i, t: 1000 + i });
      const L = c.G.mail[tab]; if (i > 100 && !(L.length === 100 && L[0].subj === tab + ' ' + i && L[99].subj === tab + ' ' + (i - 99))) rolled = false; }
    ok(rolled && c.G.mail[tab].length === 100 && c.G.mail[tab][99].subj === tab + ' 31', 'device ' + tab + ': 130 reports -> the newest 100, the oldest 30 rolled off one by one');
  }
  c.addMail('inbox', { subj: 'x' }); for (let i = 0; i < 45; i++) c.addMail('inbox', { subj: 'n' + i });
  ok(c.G.mail.inbox.length === 40, 'the Inbox (not a report tab) keeps 40');
  c.G.mail.war = []; c.G.mail.mines = []; c.G.mail.scouts = []; for (let i = 1; i <= 100; i++) c.addMail('war', { subj: 'report ' + i, marchId: 'm' + i, t: 1000 + i });
  // the account's stored reports (another session's) merge in, once each, newest 100
  idb.stores['ew_reports/acct'] = new Map([['r:acct1', { v: 1, war: [{ id: 'S1', subj: 'stored', t: 5000 }, clone(c.G.mail.war[0])], mines: [{ subj: 'mine', t: 10 }], scouts: [] }]]);
  ok(c.gSaveJSON().includes('report 100'), 'before the store is read the save still carries the tabs (nothing can be lost)');
  await c.rptSync(); await flush();
  ok(c.rptUsable(), 'the store is read and merged');
  ok(c.G.mail.war.length === 100 && c.G.mail.war[0].id === 'S1' && c.G.mail.war.filter(m => m.subj === 'report 100').length === 1, 'merged newest first, each report once, still 100');
  ok(c.G.mail.mines.length === 1, 'the Mines tab comes back from the store');
  const saved = JSON.parse(c.gSaveJSON());
  ok(saved.mail.war.length === 0 && saved.mail.mines.length === 0 && saved.gold === 5 && c.G.mail.war.length === 100, 'the save (local + cloud) no longer carries the report tabs; the game still shows them');
  ok(idb.stores['ew_reports/acct'].get('r:acct1').war.length === 100, 'the device store holds the merged 100');
  // the ack goes out only after the store has written
  idb.log.length = 0; apiLog.length = 0;
  c.addMail('war', { id: 'NEW', subj: 'new raid', t: 9999 });
  await c.rptCollected(['NEW'], ['march9']); await flush();
  const ack = apiLog.find(x => x[0] === '/api/pvp/reports-ack');
  ok(ack && ack[2] >= 1 && JSON.stringify(ack[1]) === JSON.stringify({ ids: ['NEW'], marchIds: ['march9'] }), 'the ack is sent after the report is in the store (war mail + march)');
  ok(idb.stores['ew_reports/acct'].get('r:acct1').war[0].id === 'NEW', 'the new report is in the device store');
  // a whole new save object (cloud adoption) is merged again before anything is written
  c.G = { mail: { inbox: [], war: [], mines: [], scouts: [] } };
  ok(!c.rptUsable(), 'a replaced save is not written over the store');
  await c.rptSync(); await flush();
  ok(c.G.mail.war.length === 100 && c.G.mail.war[0].id === 'NEW', 'after cloud adoption the tabs come back from the device');
  // Skyfall fights kept on the device, newest 100
  for (let i = 1; i <= 105; i++) c.rptSkyFightPut('match1', i, { fight: { n: i, seed: i }, won: true });
  ok(Object.keys(c.RPT.sky.fights).length === 100 && c.rptSkyFightGet('match1', 105) && c.rptSkyFightGet('match1', 7) && !c.rptSkyFightGet('match1', 1), 'watched Skyfall fights: 100 kept on the device');
  c.rptSkyLogPut('match1', [{ n: 1 }, { n: 2 }]);
  ok(c.rptSkyLogGet('match1').length === 2, 'the Skyfall march list is kept on the device for when the server lets it go');
  // no IndexedDB: the old way
  const d = { G: { mail: { inbox: [], war: [{ subj: 'x' }], mines: [], scouts: [] } }, Date, setTimeout, Promise, JSON, Set, Object, String, Array, ACC: { id: 'a2' }, console };
  d.ensureMail = () => d.G.mail; vm.createContext(d);
  vm.runInContext(html.slice(s1, s2).replace('const MAIL_CAP', 'var MAIL_CAP'), d);
  ok(!d.rptUsable() && JSON.parse(d.gSaveJSON()).mail.war.length === 1, 'a device without IndexedDB keeps the reports in its save (old way)');
  // pollPvpReports acks through the device store when it is there
  const pp = html.slice(html.indexOf('function pollPvpReports(){'), html.indexOf('const STATION_HOME='));
  ok(/rptUsable\(\)\)\{ rptCollected\(ids,\[\]\); return; \}/.test(pp), 'the war-mail poll acks through the device store');
}

/* ---------------- C) a real server ---------------- */
async function partC() {
  console.log('C) a real server');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-reports-1515-')), dbFile = path.join(tmp, 'db.json');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const base = 'http://127.0.0.1:' + port; let child = null, log = '';
  const start = async () => {
    child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env,
      ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', DB_STORE: '', PORT: String(port), DB_FILE: dbFile, NODE_ENV: 'test', SIM_WORKERS: '0', REPORT_SWEEP_MS: '5000',
      WORLD_WAR_TEST_MS: '100', WORLD_CITY_TEST_MS: '350', SERVER_SECRET: 'test-reports-1515', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000' } });
    child.stderr.on('data', d => { log = (log + d).slice(-3000); });
    for (const t = Date.now(); Date.now() - t < 60000 && child.exitCode === null;) { try { if ((await fetch(base + '/health')).ok) return; } catch (e) {} await sleep(75); }
    throw Error('server readiness: ' + log);
  };
  const stop = async () => { if (!child) return; if (child.exitCode === null && child.signalCode === null) { const done = new Promise(r => child.once('exit', r)); child.kill(); await done; } child = null; };
  const req = async (route, who, payload) => { const r = await fetch(base + route, { method: payload ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-token': who?.token || '' }, body: payload ? JSON.stringify(payload) : undefined }); return r.json(); };
  const disk = () => JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const edit = async fn => { await sleep(400); await stop(); const db = disk(); fn(db); fs.writeFileSync(dbFile, JSON.stringify(db)); await start(); };
  const waitUntil = async t => { if (t > Date.now()) await sleep(t - Date.now() + 80); };
  const keys = ['vael', 'sylthaine', 'vireo', 'brannus'];
  try {
    await start();
    const people = [];
    for (const name of ['RptAtk', 'RptDef']) { const r = await req('/api/register', null, { name, pass: 'Fixture123' }); assert.ok(r.token, JSON.stringify(r));
      const who = { id: r.profile.id, token: r.token }; await req('/api/ledger', who); people.push(who); }
    const [a, b] = people;
    const history = { '2026-W40': { weekKey: '2026-W40', championGuildId: 'gX', champion: { guildId: 'gX', name: 'Old Champs' }, rounds: [] } };
    const arenaDef = [{ id: 'ad-old', t: Date.now() - 40 * 86400000, won: false, battle: { seed: 3, mineSnap: [{ key: 'vael' }], foe: [{ key: 'iver' }] } }];
    await edit(db => { for (const u of [db.users[a.id], db.users[b.id]]) {
      u.created = Date.now() - 864000000; u.beginnerBroken = true; u.led.px = 9000000; u.led.gold = 9000; u.led.gems = 800; u.wallDur = { pct: 100, t: Date.now() + 3600000 };
      u.led.acad = { lv: { academy: 0 }, res: u.id === b.id ? { iron: 200000, crystal: 150000, silver: 2, coal: 250 } : { iron: 0, crystal: 0, silver: 0, coal: 0 }, learn: {}, incAt: Date.now() };
      for (const key of keys) { u.led.unlocked[key] = true; u.led.hero[key] = { xp: u.id === a.id ? 9000000 : 1, stars: u.id === a.id ? 5 : 1, pips: 0, ref: 0 }; }
      u.team = keys.map(key => ({ key })); u.wall = [{ key: 'vael' }]; }
      db.users[b.id].arenaDefenses = clone(arenaDef);
      db.tournaments = Object.assign({}, db.tournaments || {}, { history: clone(history) }); });
    for (const u of people) await req('/api/world/state', u);
    const war = await req('/api/world/war/declare', a, { defId: b.id, requestId: 'rpt-war' }); assert.ok(war.ok, JSON.stringify(war)); await waitUntil(war.readyAt);
    const m = await req('/api/world/city/start', a, { defId: b.id, heroIds: keys, requestId: 'rpt-march' }); assert.ok(m.ok, JSON.stringify(m)); await waitUntil(m.arriveAt);
    const p = await req('/api/pvp/attack', a, { defId: b.id, marchId: m.marchId, requestId: 'rpt-hit' });
    ok(p.ok && p.replay, 'the attack is fought: ' + JSON.stringify(p).slice(0, 120));
    const mine = (await req('/api/pvp/reports', a)).reports.find(r => r.marchId === m.marchId);
    const theirs = (await req('/api/pvp/reports', b)).reports.find(r => r.marchId === m.marchId);
    ok(mine && mine.battle && theirs && theirs.battle, 'both reports are served with the fight');
    { // SIZE: a synthetic war player built from THIS real fight (one 5 v 5 replay), before v1515 and after
      const B = s => Buffer.byteLength(JSON.stringify(s));
      const warMail = { from: 'X', subj: 'Victory vs RptDefender', body: 'Your army broke through. 92% wall left.', t: Date.now(), read: true, marchId: 'm', pvpText: { kind: 'attack-report', to: 'RptDefender', won: true }, battle: mine.battle };
      const scoutMail = { from: 'X', subj: 'Scout report', body: 'Five defenders, 120k power.', t: Date.now(), read: true, scoutText: { name: 'RptDefender', power: 120000, team: keys.map(k => ({ key: k, level: 60, stars: 5, hp: 100 })) } };
      const full = B(p), slim = B(Object.fromEntries(Object.entries(p).filter(([k]) => !['replay', 'log', 'battle'].includes(k))));
      const tabs = 100 * B(warMail) + 100 * B(warMail) + 100 * B(scoutMail);   // War 100, Mines 100 (each with its fight), Scouts 100
      const marches = 40 + 48;   // 2 days held: 20 castle attacks a day + a mine trip an hour
      const before = 50 * B(warMail) + 40 * B(warMail) + 40 * B(scoutMail) + marches * full;   // v1514: tabs in the cloud save (50/40/40) + full receipts
      const after = 3 * B(mine) + (marches - 2) * slim + 2 * full;   // v1515: <= 1 h of collected war mail + small receipts
      const offline = 100 * B(mine) + 100 * full;   // v1515: an offline player with full War (100 uncollected war mails) + Mines (100 uncollected mine receipts); Scouts: nothing on the server
      console.log(`  SIZE one fight: war mail ${B(warMail)} B, report ${B(mine)} B, settled receipt ${full} B -> small receipt ${slim} B, scout mail ${B(scoutMail)} B`);
      console.log(`  SIZE device store, war-heavy player, 100 per tab x 3 tabs: ${(tabs / 1024).toFixed(1)} KB`);
      console.log(`  SIZE server, active war player: ${(before / 1024).toFixed(1)} KB before (tabs in the cloud save + full receipts); ${(after / 1024).toFixed(1)} KB after (-${(100 * (before - after) / before).toFixed(0)}%)`);
      console.log(`  SIZE server, offline player with full tabs (War 100 + Mines 100 uncollected): ${(offline / 1024).toFixed(1)} KB (it goes an hour after the device collects them)`);
    }
    const ack = await req('/api/pvp/reports-ack', a, { ids: [mine.id] });
    ok(ack.ok && ack.remaining === 0, 'the attacker\'s device acks its report');
    ok(!(await req('/api/pvp/reports', a)).reports.some(r => r.id === mine.id), 'a collected report is not served again');
    await sleep(400); let db = disk();
    ok(db.users[a.id].pvpMail.some(r => r.id === mine.id && r.ackAt && r.battle), 'the server keeps the collected report (inside its hour)');
    const ledBefore = JSON.stringify([db.users[a.id].led.acad.res, db.users[b.id].led.acad.res, db.users[a.id].led.gold, db.users[a.id].pvpDay]);
    // an hour and a minute later (every clock of the attack moved back 61 min)
    await edit(db => { const back = 61 * MIN;
      for (const id of [a.id, b.id]) { const u = db.users[id];
        for (const r of u.pvpMail || []) { if (r.t) r.t -= back; if (r.ackAt) r.ackAt -= back; }
        for (const mm of u.worldCityMarches || []) for (const k of ['resolvedAt', 'reportAckAt', 'depart', 'arriveAt']) if (mm[k]) mm[k] -= back; }
      for (const k of Object.keys(db.idem || {})) if (db.idem[k] && db.idem[k].t) db.idem[k].t -= back; });
    await sleep(6500);   // REPORT_SWEEP_MS=5000
    await req('/api/pvp/reports', a); await sleep(500); db = disk();
    ok(!db.users[a.id].pvpMail.some(r => r.id === mine.id), 'at 61 min the collected report is gone from the server');
    ok(db.users[b.id].pvpMail.some(r => r.id === theirs.id && r.battle), 'the defender never collected theirs: it stays until fetched');
    const sm = db.users[a.id].worldCityMarches.find(x => x.id === m.marchId);
    ok(sm && sm.resolved && sm.receipt.slim && !sm.receipt.replay && sm.receipt.won === p.won, 'the settled march stays with a small receipt (no fight)');
    const again = await req('/api/pvp/attack', a, { defId: b.id, marchId: m.marchId, requestId: 'rpt-hit' });
    const late = await req('/api/pvp/attack', a, { defId: b.id, marchId: m.marchId, requestId: 'rpt-hit-late' });
    ok(again.ok && again.won === p.won && late.won === p.won && JSON.stringify(again.loot) === JSON.stringify(p.loot), 'a retried attack gets the same result');
    await sleep(400); db = disk();
    ok(JSON.stringify([db.users[a.id].led.acad.res, db.users[b.id].led.acad.res, db.users[a.id].led.gold, db.users[a.id].pvpDay]) === ledBefore, 'the retry paid nothing twice (resources, gold, attack count unchanged)');
    ok(JSON.stringify(db.users[b.id].arenaDefenses) === JSON.stringify(arenaDef), 'Arena defence records untouched');
    ok(db.tournaments && JSON.stringify(db.tournaments.history['2026-W40']) === JSON.stringify(history['2026-W40']), 'Skyfall history untouched');
    const fetched = (await req('/api/pvp/reports', b)).reports.find(r => r.id === theirs.id);
    ok(fetched && fetched.battle, 'the offline defender fetches their report later, fight included');
  } finally { await stop(); }
}

(async () => {
  partA();
  await partB();
  if (process.env.REPORTS_1515_NO_SERVER !== '1') await partC();
  console.log('PASS ' + pass + ' checks (v1515 reports live on the device; server keeps them an hour after collection; Skyfall 4 h; Arena untouched)');
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
