'use strict';
// EVENT REWARDS 16 Dec 2026 (Phil 16 Dec: "All reward pay outs for events should be switched on"; ~13:00: "Good, remove the guild exp and
// arena coins"). Every event payout that was off or half-built, switched on server-side, once per player / guild per event instance:
//   A  pure: the World Tree on the live sieges (server/world-tree-siege.js) - points table, tie-break, Tree buff, line stay, one result
//      per event; the Skyfall season table (no guild experience column); the flags default ON in server.js
//   B  a real server.js with NO reward env flags set (the default a new server boots with):
//      - Skyfall season places pay by mail at the table amounts, once; a restart pays nothing twice; no guild points
//      - the weekly Skyfall arena coins: a finished bracket escrows nothing new; coins already escrowed pay once (same requestId = receipt)
//      - the World Tree event that ended is settled once: most points wins, the winner guild + leader are stored, onWorldTreeWinner ran once
//      - city garrison pay is on
// Runs on the cluster (cluster_suite --only), never on PC 1.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const WT = require('../server/world-tree-siege.js'), R = require('../server/skyfall-season-rewards.js'), SG = require('../assets/ui/world-siege.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
let pass = 0;
const ok = (c, m) => { assert.ok(c, m); pass++; console.log('ok - ' + m); };

// ---------- A: pure ----------
function pure() {
  const S = 1797000000000, st = WT.begin({ startsAt: S, endsAt: S + DAY });
  const sieges = { sites: {} };
  sieges.sites['oasis-nw'] = { type: 'guild', id: 'gA', since: S + 10 * MIN }; WT.observe(st, sieges, S + 11 * MIN);
  sieges.sites.tree = { type: 'guild', id: 'gB', since: S + 20 * MIN }; WT.observe(st, sieges, S + 21 * MIN);
  ok(!WT.observe(st, sieges, S + 22 * MIN) && st.changes.length === 2, 'World Tree: a holder is recorded once (an unchanged look adds nothing)');
  const sc = WT.score(st, S + 80 * MIN).scores;
  ok(sc.find(x => x.guildId === 'gA').points === 14 && sc.find(x => x.guildId === 'gB').points === 6, 'World Tree points: an oasis 1 per 5 min (70 min = 14), the Tree 1 per 10 min (60 min = 6)');
  const f1 = WT.finish(st, S + 120 * MIN, {}), f2 = WT.finish(st, S + 120 * MIN, {});
  ok(JSON.stringify(f1) === JSON.stringify(f2) && f1.winnerGuildId === 'gA' && f1.rows[0].points === 22 && f1.rows[1].points === 10, 'World Tree final: the same event settles to the same result (gA 22 > gB 10), most points wins');
  ok(f1.endedAt === S + 120 * MIN && f1.eventId === 'wt-' + S, 'the event ends where it was settled and keeps its own id');
  const t2 = WT.begin({ startsAt: S, endsAt: S + DAY });
  WT.observe(t2, { sites: { 'oasis-nw': { type: 'guild', id: 'X', since: S }, 'oasis-ne': { type: 'guild', id: 'Y', since: S + MIN } } }, S + MIN);
  const tie = WT.finish(t2, S + 11 * MIN, {}).rows;
  ok(tie[0].guildId === 'X' && tie[0].points === tie[1].points, 'a tie goes to the guild that reached the score first (X before Y, ' + tie[0].points + ' each)');
  const buff = { sites: { tree: { type: 'guild', id: 'G' }, 'oasis-nw': { type: 'guild', id: 'G' }, 'oasis-ne': { type: 'guild', id: 'H' } } };
  ok(WT.buffed(buff, 'oasis-nw', true) && !WT.buffed(buff, 'oasis-ne', true) && !WT.buffed(buff, 'tree', true) && !WT.buffed(buff, 'oasis-nw', false),
    'Tree buff: only the oases held by the guild that holds the Tree, only during the event');
  ok(WT.damageSnaps([{ key: 'a', dmgBonusMul2: 1.2 }])[0].dmgBonusMul2 === 1.2 * 1.1, 'Tree buff: +10% damage on the defending line');
  const l = { arriveAt: S, snaps: [{ key: 'a', hp: 500, maxHp: 1000 }, { key: 'b', hp: 0, maxHp: 1000 }] };
  WT.regenLine(l, true, S + MIN); WT.regenLine(l, true, S + MIN + 95000);
  ok(l.snaps[0].hp === 530 && l.snaps[1].hp === 0, 'Tree buff: 1% max health every 30 s (3 ticks = +30), a fallen hero stays down');
  WT.regenLine(l, false, S + 5 * MIN); WT.regenLine(l, true, S + 5 * MIN + 1000);
  ok(l.snaps[0].hp === 530, 'Tree buff: off the moment the Tree is lost - the lost time heals nothing');
  ok(WT.stayMs(SG.byId('tree')) === 12 * HOUR && WT.stayMs(SG.byId('oasis-nw')) === 8 * HOUR && WT.stayMs(SG.byId('city-durrakh')) === null, 'lines go home: Tree 12 h, oasis 8 h (cities unchanged)');
  ok(SG.garrisonCap(SG.byId('oasis-nw')) === 10 && SG.garrisonCap(SG.byId('tree')) === 15, 'an oasis holds 10 lines, the Tree 15');
  // Skyfall season table (blueprint 06, v1488/v1489) with the guild experience column removed (Phil 16 Dec)
  ok(Object.values(R.PLACES).every(p => !Object.hasOwn(p, 'guildExp')), 'Skyfall season places pay no guild experience');
  ok(JSON.stringify(R.reward('champion', 100)) === JSON.stringify({ diamonds: 1050, resources: 7, gold: 7, scrolls: 34, guildCoins: 3500, teleport: 1, shields: 2, academy: 20, title: true })
    && R.reward('finalist', 50).diamonds === 350 && R.reward('round16', 100).diamonds === 140, 'Skyfall season amounts unchanged (champion 1050 diamonds ... round of 16 140; shares 100/90/75/50)');
  const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  ok(/const SKYFALL_SEASON_REWARDS_ENABLED=process\.env\.SKYFALL_SEASON_REWARDS_ENABLED!=='0';/.test(srv) && /const WORLD_CITY_PAY_ENABLED=process\.env\.WORLD_CITY_PAY_ENABLED!=='0';/.test(srv),
    'server.js: Skyfall season prizes and city garrison pay are ON unless a server sets them to 0');
  ok(/function onWorldTreeWinner\(serverId,eventId,winnerGuildId,record\)/.test(srv), 'server.js: the World Tree winner hook onWorldTreeWinner(serverId, eventId, winnerGuildId, record) exists');
}

// ---------- B: a real server, no reward flags in its environment ----------
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-event-rewards-1216-')), db = path.join(temp, 'world.json');
let proc = null, base = '', log = '';
const freePort = () => new Promise((res, rej) => { const s = net.createServer().on('error', rej).listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => res(n)); }); });
async function start() {
  const port = await freePort(); base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: '', DB_STORE: '', DB_FILE: db, PORT: String(port), SIM_WORKERS: '0', SERVER_SECRET: 'event-rewards-1216',
    ACCOUNT_AUTHORITY: '', GITHUB_BACKUP_TOKEN: '', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', WORLD_TREE_SIEGE_TICK_MS: '300' };
  for (const k of ['SKYFALL_SEASON_REWARDS_ENABLED', 'WORLD_CITY_PAY_ENABLED', 'WORLD_RALLY_ENABLED', 'SKYFALL_WEEKLY_COINS', 'WORLD_TREE_CONTROL_TEST', 'WORLD_TREE_FIRST_EVENT_AT']) delete env[k];
  proc = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env });
  log = ''; proc.stderr.on('data', d => { log = (log + d).slice(-8000); });
  for (const end = Date.now() + 60000; Date.now() < end; ) { if (proc.exitCode !== null) throw Error('server stopped: ' + log); try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await sleep(100); }
  throw Error('server did not boot: ' + log);
}
async function stop() { if (!proc) return; const c = proc; proc = null; if (c.exitCode !== null || c.signalCode !== null) return; const done = new Promise(r => c.once('exit', r)); c.kill(); await Promise.race([done, sleep(10000)]); if (c.exitCode === null && c.signalCode === null) { try { c.kill('SIGKILL'); } catch (_) {} await sleep(500); } }
async function req(url, p, b) {
  const headers = { 'x-forwarded-for': p?.ip || '10.46.0.9' }; if (p?.token) headers['x-token'] = p.token; if (b) headers['content-type'] = 'application/json';
  const r = await fetch(base + url, { method: b ? 'POST' : 'GET', headers, body: b ? JSON.stringify(b) : undefined }); let data = {}; try { data = await r.json(); } catch (_) {}
  return { status: r.status, data };
}
async function register(name, i) { const p = { name, ip: '10.46.1.' + i }; const { data } = await req('/api/register', p, { name, pass: 'localtest123' }); assert.ok(data.token, JSON.stringify(data)); return Object.assign(p, { token: data.token, id: data.profile.id }); }
async function seasonMail(p) { for (let i = 0; i < 60; i++) { const r = ((await req('/api/pvp/reports', p)).data.reports || []).filter(x => x.kind === 'skyfall-season'); if (r.length) return r; await sleep(250); } throw Error('no Skyfall season mail: ' + log); }

async function server() {
  await start();
  const a = await register('ErLead', 11), b = await register('ErMate', 12), c = await register('ErRival', 13), d = await register('ErLoner', 14);
  for (const p of [a, b, c, d]) await req('/api/ledger', p);
  await stop();
  const world = JSON.parse(fs.readFileSync(db, 'utf8')), now = Date.now();
  const [g1, g2] = ['er-guild-dawn', 'er-guild-dusk'];
  world.guilds = world.guilds || {};
  world.guilds[g1] = { id: g1, name: 'Dawn Wardens', tag: 'DAWN', leader: a.id, members: [a.id, b.id], level: 2, exp: 900, createdAt: now - 9 * DAY };
  world.guilds[g2] = { id: g2, name: 'Dusk Crows', tag: 'DUSK', leader: c.id, members: [c.id], level: 1, exp: 0, createdAt: now - 8 * DAY };
  for (const [p, g] of [[a, g1], [b, g1], [c, g2]]) { const u = world.users[p.id]; u.guildId = g; u.coins = 200; u.led.gems = 100; }
  world.users[b.id].pendingWarRewards = [{ tid: 'old-week', weekKey: 'old', gid: g1, tier: 'champion', amt: 2000 }];   // escrowed before v1546
  // a finished Skyfall bracket (season prizes on; NOT yet escrowed - the weekly coins must not be escrowed now)
  const ended = now - 500, tid = 'gw_event_rewards_1216';
  world.tournaments = { current: { id: tid, weekKey: 'fixture-1216', state: 'finished', seasonRewardEligible: true, championGuildId: g1,
    entrants: [{ guildId: g1, name: 'Dawn Wardens', lines: [{ memberId: a.id }, { memberId: b.id }] }, { guildId: g2, name: 'Dusk Crows', lines: [{ memberId: c.id }] }],
    rounds: [{ name: 'F', matchIds: ['f'] }], matches: { f: { state: 'finished', aGuildId: g1, bGuildId: g2, winnerGuildId: g1, seasonEndedAt: ended,
      seasonSent: { [g1]: [{ uid: a.id, line: 0, power: 100, sent: 1 }, { uid: b.id, line: 0, power: 50, sent: 1 }], [g2]: [{ uid: c.id, line: 0, power: 80, sent: 1 }] } } } } };
  // a World Tree event that ended a day ago, with its holder history (Dusk held an oasis all day, Dawn the Tree from the 60th minute)
  const first = now - 2 * DAY, CYC = require('../assets/ui/world-tree-cycle.js'), ph = CYC.phase(first, first + HOUR), S = ph.phaseStartedAt;
  world.worldTreeCalendar = { schemaVersion: 1, firstEventAt: first };
  world.worldTreeEvent = { version: 1, eventId: 'wt-' + S, startsAt: S, endsAt: ph.phaseEndsAt, holders: { tree: g1, 'oasis-nw': g2, 'oasis-ne': null, 'oasis-sw': null, 'oasis-se': null },
    changes: [{ sequence: 1, siteId: 'oasis-nw', at: S, fromGuildId: null, toGuildId: g2 }, { sequence: 2, siteId: 'tree', at: S + HOUR, fromGuildId: null, toGuildId: g1 }] };
  const evLen = ph.phaseEndsAt - S, duskPts = Math.floor(evLen / (5 * MIN)), dawnPts = Math.floor((evLen - HOUR) / (10 * MIN));
  fs.writeFileSync(db, JSON.stringify(world));
  await start();
  // Skyfall season prizes, no env flag
  const ma = await seasonMail(a), mb = await seasonMail(b), mc = await seasonMail(c);
  const pa = R.reward('champion', 100), pb = R.reward('champion', 50), pc = R.reward('finalist', 100);
  ok(ma.length === 1 && ma[0].place === 'champion' && ma[0].share === 100 && ma[0].prize.gems === pa.diamonds && ma[0].prize.guildCoins === pa.guildCoins && ma[0].prize.scrolls === pa.scrolls,
    'Skyfall season (no env flag): the top sender of the champions gets 100% of the champion prize by mail (' + pa.diamonds + ' diamonds)');
  ok(mb.length === 1 && mb[0].share === 50 && mb[0].prize.gems === pb.diamonds && mc.length === 1 && mc[0].place === 'finalist' && mc[0].prize.gems === pc.diamonds,
    'Skyfall season: the second sender gets 50% (' + pb.diamonds + '), the finalist 100% of the finalist prize (' + pc.diamonds + ')');
  // weekly arena coins: nothing new; the old escrow pays once
  const coinsA0 = (await req('/api/ledger', a)).data.arenaCoins;
  let r = await req('/api/guild-war/claim-reward', a, { requestId: 'er-a-1' });
  ok(r.status === 400 && !r.data.ok, 'weekly Skyfall coins: a bracket that ends now escrows nothing (the champion leader has nothing to claim: ' + r.data.error + ')');
  ok(r.data.error === 'Nothing to claim.', 'v1558: the champion who fought and has nothing to claim is told "Nothing to claim.", not "You did not take part" (' + r.data.error + ')');
  { const rd = await req('/api/guild-war/claim-reward', d, { requestId: 'er-d-1' });
    ok(rd.status === 400 && rd.data.error === 'Nothing to claim.', 'v1558: with the weekly coins off, a player with no line in the bracket is told "Nothing to claim." too (' + rd.data.error + ')'); }
  r = await req('/api/guild-war/claim-reward', b, { requestId: 'er-b-1' });
  ok(r.data.ok === true && r.data.amount === 2000 && r.data.coins === 2200, 'weekly Skyfall coins escrowed before the change still pay once (+2000 -> 2200)');
  const again = await req('/api/guild-war/claim-reward', b, { requestId: 'er-b-1' }), fresh = await req('/api/guild-war/claim-reward', b, { requestId: 'er-b-2' });
  ok(again.data.ok === true && again.data.coins === 2200 && !fresh.data.ok && (await req('/api/ledger', b)).data.arenaCoins === 2200, 'the same requestId answers its receipt; a new claim pays nothing more (2200)');
  ok((await req('/api/ledger', a)).data.arenaCoins === coinsA0, 'no arena coins for the new bracket');
  // World Tree: settled once
  r = await req('/api/world-tree/final', a);
  const fin = r.data.final || {};
  ok(fin.winnerGuildId === g2 && fin.winner && fin.winner.leaderId === c.id && fin.winner.leaderName === 'ErRival' && fin.winner.guildName === 'Dusk Crows',
    'World Tree: the guild with the most points won and its leader is stored (' + JSON.stringify(fin.winner) + ')');
  ok(fin.rows && fin.rows[0].points === duskPts && fin.rows[1].points === dawnPts, 'World Tree points: Dusk ' + duskPts + ' (an oasis all event, 1 per 5 min), Dawn ' + dawnPts + ' (the Tree after the first hour, 1 per 10 min)');
  ok(fin.hook && fin.hook.status === 'done' && fin.hook.calls === 1, 'World Tree: onWorldTreeWinner ran once for the event');
  // city garrison pay on without a flag
  r = await req('/api/world/sieges', a);
  const pay = r.data.cityPay || {}, tiers = Object.values(pay).map(x => x.each);
  ok(r.status === 200 && tiers.length > 0 && tiers.every(n => [20, 50, 80].includes(n)) && tiers.includes(20) && tiers.includes(80), 'city garrison pay is on without a flag: every city pays its hourly rate (' + [...new Set(tiers)].sort((x, y) => x - y).join(' / ') + ' by city size and capitals)');
  await sleep(1500); await stop();
  // replay: a restart pays nothing twice
  let w2 = JSON.parse(fs.readFileSync(db, 'utf8'));
  ok(w2.guilds[g1].exp === 900 && w2.guilds[g1].level === 2 && w2.guilds[g2].exp === 0, 'no guild points from the season places (Dawn 900 at level 2, Dusk 0)');
  ok(!(w2.users[a.id].pendingWarRewards || []).length && !(w2.users[c.id].pendingWarRewards || []).length, 'nothing was escrowed on the players');
  await start(); await sleep(2500);
  for (const p of [a, b, c]) ok(((await req('/api/pvp/reports', p)).data.reports || []).filter(x => x.kind === 'skyfall-season').length === 1, p.name + ': still one season mail after a restart');
  r = await req('/api/world-tree/final', a);
  ok(r.data.final && r.data.final.hook.calls === 1, 'World Tree: the restart did not call the winner hook again');
  await stop();
  w2 = JSON.parse(fs.readFileSync(db, 'utf8'));
  ok(Object.keys(w2.worldTreeResults || {}).length === 1 && !w2.worldTreeEvent, 'World Tree: one result for the event, the open-event record closed');
  for (const p of [a, b, c]) ok(w2.users[p.id].led.txs.filter(x => x.src === 'skyfall:season:' + tid).length === 1, p.name + ': one Skyfall season ledger line');
  ok(w2.users[b.id].led.txs.filter(x => String(x.src).startsWith('skyfall:reward:')).length === 1, 'one weekly-coin ledger line (the old escrow)');
}

(async () => {
  pure();
  await server();
  console.log('EVENT REWARDS 1216: ' + pass + ' passed, 0 failed');
})().catch(e => { console.error('FAIL', e && e.stack || e, '\n' + log.slice(-2000)); process.exitCode = 1; }).finally(async () => { await stop(); try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {} });
