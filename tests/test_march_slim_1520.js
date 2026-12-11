'use strict';
// v1520 SLIM SETTLED MARCHES (World Tree 24 h test on CT 210, 10 Dec 2026: settled marches averaged 11.8 KB and every save of a player
// rewrote them all - a siege receipt held the LIVE site record (its whole garrison, ~56 KB) plus a Witches Hut copy (~7 KB); a castle
// march kept its squad snapshots after the fight). server.js "v1520 SLIM SETTLED MARCHES" + server/march-slim.js.
//  1. the record shapes (server/march-slim.js): a fat holder keeps only its own fields, the Witches Hut copy goes (witchLive), snaps go
//  2. a real server (one-file world) with OLD FAT records planted in a player (a siege, a castle attack, 101 uncollected castle reports):
//     - the march list (/api/world/marches) is exactly what it was for the fat records
//     - the siege report read late (/api/world/siege/resolve) and the castle report (/api/pvp/attack) are the same report as the
//       stored fat one (every report field; holder type / id / name; the replay that opens the fight), before and after the slim,
//       with the CURRENT Witches Hut view
//     - after a save the records on disk are slim; the War tab still holds 100 uncollected reports (the 101st rolled the oldest)
//     - save-stats marches: settled count + bytes
//  3. DB_MARCH_SLIM=0: the same replies, the records stay fat (the v1518 shapes)
//  4. World Tree calendar: a configured anchor that differs from the saved one warns ONCE per pair per process
// Starts servers: run on the cluster (cluster_suite --only). Asserts, exits non-zero.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const MS = require('../server/march-slim.js'), MST = require('../server/world-march-state.js'), CAL = require('../server/world-tree-calendar.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const clone = o => JSON.parse(JSON.stringify(o));

async function server(slim) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mslim-1520-')), db = path.join(temp, 'db.json'), port = await freePort(), base = 'http://127.0.0.1:' + port;
  let child = null, log = '';
  const req = async (method, route, data, token, ip) => { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}), ...(ip === false ? {} : { 'x-forwarded-for': ip || '10.72.0.1' }) }, body: data ? JSON.stringify(data) : undefined });
    const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch (_) {} return { status: r.status, body: b }; };
  const start = async admin => { child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(port), DB_FILE: db, ADMIN_IDS: admin || '', DB_STORE: '',
      NODE_ENV: 'test', SIM_WORKERS: '0', DATABASE_URL: '', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'v1520-test', DB_MARCH_SLIM: slim ? '1' : '0' } });
    const c = child; c.stderr.on('data', d => { log = (log + d).slice(-4000); });
    for (const t0 = Date.now(); Date.now() - t0 < 60000; ) { if (c.exitCode !== null) throw Error('server exited: ' + log); try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await sleep(100); } throw Error('server not ready: ' + log); };
  const stop = async () => { if (!child) return; const c = child; child = null; const gone = () => c.exitCode !== null || c.signalCode !== null; const ex = new Promise(r => { if (gone()) r(); else c.once('exit', r); });
    c.kill('SIGTERM'); await Promise.race([ex, sleep(15000)]); if (!gone()) { c.kill('SIGKILL'); await ex; } };
  return { base, db, temp, req, start, stop, log: () => log };
}
async function player(S, A, name, ip) {
  const r = await S.req('POST', '/api/register', { name, pass: 'password1' }, null, ip); assert.ok(r.body.token, JSON.stringify(r.body).slice(0, 160));
  const keys = ['vael', 'sylthaine', 'vireo', 'brannus', 'mirelle'];
  const g = await S.req('POST', '/api/admin/led-grant', { userId: r.body.profile.id, unlock: keys, heroKeys: keys, px: 900000, heroXp: 900000, gems: 5000 }, A); assert.equal(g.body.ok, true, JSON.stringify(g.body).slice(0, 160));
  const w = await S.req('GET', '/api/world/state', null, r.body.token, ip); assert.ok(w.body && w.body.locked === false, 'castle placed: ' + JSON.stringify(w.body).slice(0, 160));
  return { id: r.body.profile.id, token: r.body.token, name, ip, keys };
}
// ---- old fat records (the v1518 shapes, sizes as measured on CT 210) ----
const snap = (k, i) => ({ key: k, level: 40 + i, hp: 9000, maxHp: 10000, atk: 512, ap: 300, armor: 120, mr: 90, skills: [k + ':q', k + ':w', k + ':e', k + ':r'], talents: Array.from({ length: 24 }, (_, j) => k + '-t' + j), gear: Array.from({ length: 6 }, (_, j) => ({ slot: j, id: 'g' + j + k, lvl: 30, stats: { atk: 10 + j, hp: 50 * j } })) });
const squad = keys => keys.map(snap);
const witchCopy = () => ({ ok: true, locked: false, level: 12, playerLevel: 40, brew: 900, capacity: 1000, refillMs: 3600000, fullInMs: 0, heroes: [], offer: null, shopUses: 0, surgeUntil: 0,
  ledger: { gold: 123, gems: 5, txs: Array.from({ length: 40 }, (_, i) => ({ id: 'old' + i, t: i, src: 'campaign:resolve', d: { gold: i } })) }, upgrade: null, res: { wood: 1, stone: 2 } });
function fatSiege(now, keys, gid) {
  return { id: 'sgfat1', kind: 'siege', siteId: 'city-durrakh', siteName: 'Durrakh', heroIds: keys, depart: now - 3600000, arriveAt: now - 1800000, homeAt: now + 3600000, resolved: true, resolvedAt: now - 1800000,
    target: { x: 10, y: 10 }, receipt: { ok: true, won: true, seized: true, garrisoned: false, sentHome: 0, note: 'Held.', noteReasons: ['held'], siteId: 'city-durrakh', siteName: 'Durrakh',
      holder: { type: 'guild', id: gid, name: 'Ember Hold', since: now - 1800000, protectedUntil: now + 9000000, garrison: Array.from({ length: 8 }, (_, i) => ({ marchId: 'gl' + i, uid: 'u' + i, name: 'P' + i, heroIds: keys, snaps: squad(keys), academy: { wall: 3, lv: Array.from({ length: 30 }, (_, j) => j) }, power: 1000 + i })) },
      lines: 1, cap: 8, homeAt: now + 3600000, defenders: 'npc', injuries: { attacker: [], defender: [] }, fights: 1, defeated: 0, serverFought: true,
      replay: { seed: 77, snaps: squad(keys), foe: squad(keys), won: true, engine: 'b1' }, witch: witchCopy() } };
}
function fatCastle(now, keys, defId, id, resolvedAt, homeAt) {
  return { id, defId, heroIds: keys, depart: resolvedAt - 600000, arriveAt: resolvedAt, homeAt: homeAt || resolvedAt + 600000, resolved: true, resolvedAt, rid: 'r' + id, target: { x: 3, y: 4 }, snaps: squad(keys),
    receipt: { ok: true, won: true, rounds: 0, loot: { gold: 17 }, log: ['hit', 'hit', 'win'], injuries: { attacker: [], defender: [] }, replay: { seed: 5, snaps: squad(keys), foe: squad(keys), engine: 'b1', durationSec: 30 }, attacksLeft: 3, allyDefenders: 0, wallPct: 0, wallFell: false } };
}
const sameReport = (got, fat) => { const bad = []; for (const k of Object.keys(fat)) { if (k === 'witch' || k === 'holder') continue; if (JSON.stringify(got[k]) !== JSON.stringify(fat[k])) bad.push(k); }
  if (fat.holder) for (const k of ['type', 'id', 'name']) if (!got.holder || got.holder[k] !== fat.holder[k]) bad.push('holder.' + k);
  return bad; };

// ---------- 1. the record shapes ----------
function shapes() {
  const now = Date.now(), keys = ['vael', 'sylthaine', 'vireo', 'brannus', 'mirelle'];
  const s = fatSiege(now, keys, 'g1'), c = fatCastle(now, keys, 'u2', 'c1', now - 60000), before = JSON.stringify(s).length + JSON.stringify(c).length;
  const s0 = clone(s), c0 = clone(c);
  ok(MS.slimOld(s, new Set([undefined, 'siege'])) && MS.slimOld(c, new Set([undefined, 'siege'])) && !MS.slimOld(s, null) && !MS.slimOld(c, null), 'shapes: a fat siege and a fat castle march are slimmed once (a second pass changes nothing)');
  ok(!s.receipt.witch && s.receipt.witchLive === true && JSON.stringify(s.receipt.holder) === JSON.stringify({ type: 'guild', id: 'g1', name: 'Ember Hold', since: s0.receipt.holder.since, protectedUntil: s0.receipt.holder.protectedUntil }) && c.snaps === undefined,
    'shapes: the holder keeps its own fields (no garrison), the Witches Hut copy goes, the castle squad snapshots go');
  ok(sameReport(s.receipt, s0.receipt).length === 0 && sameReport(c.receipt, c0.receipt).length === 0, 'shapes: every report field is unchanged (won / loot / log / replay / lines / cap / note / holder type-id-name)');
  const after = JSON.stringify(s).length + JSON.stringify(c).length; ok(after * 3 < before, 'shapes: ' + before + ' -> ' + after + ' bytes');
  const t = { ok: true, won: true, holder: s0.receipt.holder, witch: witchCopy() }, st = MS.storeReceipt(t);
  ok(st.witchLive && !st.witch && !st.holder.garrison && t.witch && t.holder.garrison, 'shapes: storeReceipt copies (the fresh reply keeps its own view)');
}
// ---------- 4. World Tree warning once per pair ----------
function treeWarn() {
  const T = Date.UTC(2026, 11, 1), N = Date.UTC(2026, 11, 10), DB = { worldTreeCalendar: { schemaVersion: 1, firstEventAt: T } }; let n = 0, text = ''; const w = console.warn; console.warn = m => { n++; text = String(m); };
  try { CAL.snapshot(DB, { now: N, firstEventAt: T + 3600000 }); CAL.snapshot(DB, { now: N + 1, firstEventAt: T + 3600000 }); } finally { console.warn = w; }
  ok(n === 1 && text.includes(String(T + 3600000)) && text.includes(String(T)), 'World Tree: two reads with a differing anchor warn once, with both values (' + n + ')');
}
// ---------- 2 / 3. a real server ----------
async function run(slim) {
  const tag = slim ? 'slim' : 'DB_MARCH_SLIM=0', S = await server(slim), out = {};
  try {
    await S.start(''); const adm = await S.req('POST', '/api/register', { name: 'msAdm', pass: 'password1' }); await S.stop(); await S.start(adm.body.profile.id);
    const A = (await S.req('POST', '/api/login', { name: 'msAdm', pass: 'password1' })).body.token;
    const p1 = await player(S, A, 'msOne', '10.72.1.1'), p2 = await player(S, A, 'msTwo', '10.72.1.2');
    await S.stop();
    // plant the old fat records
    const db = JSON.parse(fs.readFileSync(S.db, 'utf8')), now = Date.now(), u = db.users[p1.id];
    db.reportsEpoch1515 = now - 7 * 86400000;
    const reps = Array.from({ length: 101 }, (_, i) => fatCastle(now, p1.keys, p2.id, 'rep' + i, now - 3600000 - i * 60000, now - 1800000 - i * 60000));
    u.worldCityMarches = [fatSiege(now, p1.keys, 'gX'), fatCastle(now, p1.keys, p2.id, 'cfat1', now - 600000, now + 3600000), ...reps];
    const fat = clone(u), fatBytes = JSON.stringify(u.worldCityMarches).length;
    fs.writeFileSync(S.db, JSON.stringify(db));
    await S.start(adm.body.profile.id);
    // the march list
    const l1 = await S.req('GET', '/api/world/marches', null, p1.token, p1.ip);
    ok(l1.body.marches && JSON.stringify(l1.body.marches) === JSON.stringify(MST.summarize(fat, l1.body.serverNow).marches) && l1.body.marches.length >= 2, tag + ': the march list is exactly the fat records\' list (' + (l1.body.marches || []).length + ' marches)');
    // the reports, read before the slim
    const r1 = await S.req('POST', '/api/world/siege/resolve', { marchId: 'sgfat1', requestId: 'x1' }, p1.token, p1.ip);
    const c1 = await S.req('POST', '/api/pvp/attack', { defId: p2.id, marchId: 'cfat1', requestId: 'pa1' }, p1.token, p1.ip);   // a staged world read: the list is used (slimmed) and saved
    const r2 = await S.req('POST', '/api/world/siege/resolve', { marchId: 'sgfat1', requestId: 'x2' }, p1.token, p1.ip);
    const c2 = await S.req('POST', '/api/pvp/attack', { defId: p2.id, marchId: 'cfat1', requestId: 'pa2' }, p1.token, p1.ip);
    const fs0 = fat.worldCityMarches[0].receipt, fc0 = fat.worldCityMarches[1].receipt;
    ok(r1.body.ok && r2.body.ok && sameReport(r1.body, fs0).length === 0 && sameReport(r2.body, fs0).length === 0, tag + ': the siege report read late is the same report, before and after the slim (' + JSON.stringify([sameReport(r1.body, fs0), sameReport(r2.body, fs0)]) + ')');
    ok(c1.body.ok && c2.body.ok && sameReport(c1.body, fc0).length === 0 && sameReport(c2.body, fc0).length === 0, tag + ': the castle report is the same report (' + JSON.stringify([sameReport(c1.body, fc0), sameReport(c2.body, fc0)]) + ')');
    ok(r2.body.replay && r2.body.replay.seed === 77 && r2.body.replay.snaps.length === 5 && c2.body.replay && c2.body.replay.seed === 5 && c2.body.replay.foe.length === 5, tag + ': the fight still opens from the report (replay seed / squads)');
    ok(r2.body.witch && r2.body.witch.ok === true && r2.body.witch.ledger && !r2.body.witchLive && (slim ? !(r2.body.witch.ledger.txs || []).some(t => /^old/.test(t.id)) : true), tag + ': the reply carries a Witches Hut view' + (slim ? ' - the current one, not the stored copy' : ' (the stored copy)'));
    const l2 = await S.req('GET', '/api/world/marches', null, p1.token, p1.ip);
    ok(JSON.stringify(l2.body.marches) === JSON.stringify(MST.summarize(fat, l2.body.serverNow).marches), tag + ': after the slim the march list is still exactly the same');
    const ss = await S.req('GET', '/internal/save-stats', null, null, false);
    ok(ss.body.marches && ss.body.marches.settled >= 103 && ss.body.marches.bytes > 0 && ss.body.marches.slim === slim, tag + ': save-stats marches ' + JSON.stringify(ss.body.marches));
    out.stats = ss.body.marches;
    await S.stop();
    // on disk
    const back = JSON.parse(fs.readFileSync(S.db, 'utf8')).users[p1.id].worldCityMarches, sg = back.find(m => m.id === 'sgfat1'), cf = back.find(m => m.id === 'cfat1');
    const pend = back.filter(m => !m.reportAckAt && m.receipt && !m.receipt.slim).length, rolled = back.filter(m => m.reportRolled), bytes = JSON.stringify(back).length;   // 103 uncollected War reports planted (the siege, the castle, 101 more)
    ok(pend === 100 && rolled.length === 3 && rolled.every(m => ['rep98', 'rep99', 'rep100'].includes(m.id)), tag + ': the War tab still holds 100 uncollected reports; the 3 oldest rolled out (' + pend + ' + ' + rolled.map(m => m.id).join(' ') + ')');
    if (slim) ok(sg && !sg.receipt.witch && sg.receipt.witchLive && !sg.receipt.holder.garrison && sg.receipt.holder.name === 'Ember Hold' && cf && cf.snaps === undefined && back.every(m => m.snaps === undefined) && JSON.stringify(sg).length * 4 < JSON.stringify(fat.worldCityMarches[0]).length && bytes < fatBytes,
      tag + ': on disk the records are slim (siege ' + JSON.stringify(fat.worldCityMarches[0]).length + ' -> ' + JSON.stringify(sg).length + ' bytes; all ' + back.length + ' marches ' + fatBytes + ' -> ' + bytes + ' - the uncollected reports keep their replays)');
    else ok(sg && sg.receipt.witch && !sg.receipt.witchLive && sg.receipt.holder.garrison && cf && cf.snaps, tag + ': the records stay fat (the v1518 shapes: ' + bytes + ' bytes)');
    return out;
  } catch (e) { console.error('server log: ' + S.log()); throw e; } finally { await S.stop(); try { fs.rmSync(S.temp, { recursive: true, force: true }); } catch (e) {} }
}

(async () => {
  let failed = false;
  try { shapes(); treeWarn(); const a = await run(true), b = await run(false);
    ok(a.stats.maxB * 3 < b.stats.maxB && a.stats.bytes < b.stats.bytes, 'save-stats marches: biggest settled march ' + b.stats.maxB + ' B (off) -> ' + a.stats.maxB + ' B (slim); all ' + b.stats.bytes + ' -> ' + a.stats.bytes + ' B (the 101 uncollected castle reports keep their replays)'); }
  catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  console.log('test_march_slim_1520.js: ' + pass + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
