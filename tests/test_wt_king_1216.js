'use strict';
// v1547 THE WORLD TREE KING OR QUEEN (Phil 16 Dec 2026, "WORLD TREE KING 16DEC2026.md"): the guild that wins the World Tree event rules the
// server until the next event's winner; its leader names a King or Queen; 10 roles, 3 allies, guild titles, 120 gifts, 5 of the server rules.
//   A  pure (server/world-tree-king.js): gift counts, one gift per tier, no mythic heroes / fragments, the 18 selectable rules and the 2 left
//      out, allies capped at 3, the role and rules cooldowns, one reign per event id, the 24 h crowning, gifts expire at the reign's end
//   B  a real server.js: the winner hook makes ONE reign (a re-run after a crash changes nothing); the leader crowns, nobody else can; every
//      role's buff measured in the real path and gone after it is taken away and after the reign ends; allies capped at 3; titles from the
//      fixed list only; gifts (one per tier, never outsiders, by mail + ledger, replay-safe, expire at the end); 5 rules on and off.
// Runs on the cluster (cluster_suite --only), never on PC 1.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const K = require('../server/world-tree-king.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
let pass = 0;
const ok = (c, m, extra) => { assert.ok(c, m + (extra === undefined ? '' : ' :: ' + JSON.stringify(extra).slice(0, 600))); pass++; console.log('ok - ' + m); };
const near = (a, b, tol = 1) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;

// ---------- A: pure ----------
function pure() {
  const total = Object.values(K.GIFT_COUNTS).reduce((a, b) => a + b, 0);
  ok(total === 120 && K.GIFT_COUNTS.mythical === 5 && K.GIFT_COUNTS.legendary === 10 && K.GIFT_COUNTS.epic === 15 && K.GIFT_COUNTS.rare === 20
    && K.GIFT_COUNTS.uncommon === 30 && K.GIFT_COUNTS.common === 40, '120 gifts a reign (Phil counts): 5 mythical, 10 legendary, 15 epic, 20 rare, 30 uncommon, 40 common');
  const bad = /hero|frag|mythic|shard|summon/i;
  ok(K.GIFT_TIERS.every(t => Object.keys(K.GIFT_CONTENTS[t]).every(k => K.GIFT_FIELDS.includes(k) && !bad.test(k))), 'no gift holds a hero, a hero fragment or anything mythic (only diamonds, packs, scrolls, guild coins, teleports, shields)');
  ok(K.ROLES.length === 10 && K.ROLES.map(r => r.id).join() === 'guardian,berserker,pacifist,pathfinder,harvester,architect,scholar,smith,healer,treasurer', '10 roles');
  ok(K.RULES.length === 20 && K.SELECTABLE_RULES.length === 18 && !K.SELECTABLE_RULES.includes('rich_veins') && !K.SELECTABLE_RULES.includes('feast_days')
    && K.RULES.filter(r => !r.selectable).every(r => r.why), '20 rules proposed, 18 selectable; Rich Veins and Feast Days left out with a reason');
  ok(K.GUILD_TITLES.length === 12, '12 fixed guild titles');
  const S = 1797000000000, r = K.newReign({ eventId: 'wt-1', guildId: 'gA', leaderId: 'L', startsAt: S, endsAt: S + 14 * DAY });
  // crown
  ok(!K.crown(r, { playerId: 'Q', title: 'emperor', now: S, inWinningGuild: () => true }).ok, 'a title other than King or Queen is refused');
  ok(K.crown(r, { playerId: 'X', title: 'queen', now: S, inWinningGuild: id => id !== 'X' }).code === 'wt_not_in_guild', 'only a member of the winning guild can be crowned');
  ok(K.crown(r, { playerId: 'Q', title: 'queen', now: S, inWinningGuild: () => true }).ok && K.crown(r, { playerId: 'M', title: 'king', now: S, inWinningGuild: () => true }).code === 'wt_crown_named', 'crowned once');
  // 24 h crowning
  const r2 = K.newReign({ eventId: 'wt-2', guildId: 'gA', leaderId: 'L', startsAt: S });
  K.settle(r2, S + 23 * HOUR); ok(!r2.sovereign, 'no King before 24 h');
  K.settle(r2, S + 24 * HOUR); ok(r2.sovereign && r2.sovereign.playerId === 'L' && r2.sovereign.auto, 'nobody named in 24 h: the leader is crowned');
  // roles + cooldown + one role a player
  const el = () => true;
  ok(K.assignRole(r, { roleId: 'pathfinder', playerId: 'M', now: S, eligible: el }).ok && K.roleHolderAt(r, 'pathfinder', S + 1) === 'M', 'a role is given');
  ok(K.assignRole(r, { roleId: 'berserker', playerId: 'M', now: S, eligible: el }).code === 'wt_has_role', 'one role per player');
  ok(K.assignRole(r, { roleId: 'pathfinder', playerId: 'N', now: S + 5 * MIN, eligible: el }).code === 'wt_role_cooldown', 'a role slot cannot change again within 10 minutes');
  ok(K.assignRole(r, { roleId: 'pathfinder', playerId: null, now: S + 10 * MIN, eligible: el }).ok && K.roleHolderAt(r, 'pathfinder', S + 10 * MIN) === null
    && K.roleMsBetween(r, 'pathfinder', 'M', S, S + HOUR) === 10 * MIN, 'taken away after the cooldown: the buff time stops at that moment');
  ok(K.assignRole(r, { roleId: 'guardian', playerId: 'Y', now: S, eligible: id => id !== 'Y' }).code === 'wt_not_eligible', 'a player outside the guild and allies cannot hold a role');
  // allies
  const ex = () => true;
  for (const g of ['gB', 'gC', 'gD']) assert.ok(K.setAlly(r, { guildId: g, guildExists: ex }).ok);
  ok(K.setAlly(r, { guildId: 'gE', guildExists: ex }).code === 'wt_allies_full' && K.setAlly(r, { guildId: 'gA', guildExists: ex }).code === 'wt_bad_ally', 'allies capped at 3; the King\'s guild is never its own ally');
  ok(K.setAlly(r, { guildId: 'gE', replacesGuildId: 'gD', guildExists: ex }).ok && r.allies.join() === 'gB,gC,gE', 'an ally can be swapped for another');
  ok(K.setTitle(r, { guildId: 'gB', title: 'royal_guard' }).ok && K.setTitle(r, { guildId: 'gB', title: 'Best Guild' }).code === 'wt_bad_title'
    && K.setTitle(r, { guildId: 'gZ', title: 'royal_guard' }).code === 'wt_bad_ally', 'titles: fixed list only, own guild and allies only');
  // rules
  const five = ['open_roads', 'crown_market', 'ember_blessing', 'shelter_law', 'calm_seas'];
  ok(K.setRules(r, { ruleIds: five.slice(0, 4), now: S }).code === 'wt_bad_rules' && K.setRules(r, { ruleIds: [...five.slice(0, 4), 'rich_veins'], now: S }).code === 'wt_bad_rules', 'exactly 5 selectable rules');
  ok(K.setRules(r, { ruleIds: five, now: S }).ok && K.ruleOnAt(r, 'calm_seas', S + 1), '5 rules set');
  ok(K.setRules(r, { ruleIds: [...five.slice(0, 4), 'war_spoils'], now: S + HOUR }).code === 'wt_rules_cooldown' && K.setRules(r, { ruleIds: five, now: S + HOUR }).same, 'rules change once a day (the same set again is fine)');
  ok(K.setRules(r, { ruleIds: [...five.slice(0, 4), 'war_spoils'], now: S + DAY }).ok && !K.ruleOnAt(r, 'calm_seas', S + DAY + 1) && K.ruleOnAt(r, 'war_spoils', S + DAY + 1), 'a day later the rules change');
  // gifts
  const g1 = K.giftCheck(r, { tier: 'mythical', playerId: 'M', eligible: el });
  ok(g1.ok, 'a gift can go');
  K.giftRecord(r, { id: 'x1', tier: 'mythical', toId: 'M', now: S });
  ok(K.giftCheck(r, { tier: 'mythical', playerId: 'M', eligible: el }).code === 'wt_gift_taken' && K.giftCheck(r, { tier: 'epic', playerId: 'M', eligible: el }).ok, 'one gift of EACH tier per player');
  ok(K.giftCheck(r, { tier: 'rare', playerId: 'O', eligible: id => id !== 'O' }).code === 'wt_not_eligible', 'never to an outsider');
  // end of reign: rules + roles off, gifts expire
  K.assignRole(r, { roleId: 'smith', playerId: 'M', now: S + 2 * DAY, eligible: el });
  K.settle(r, S + 15 * DAY);
  ok(!K.activeAt(r, S + 14 * DAY) && K.rolesOfAt(r, 'M', S + 14 * DAY).length === 0 && !K.ruleOnAt(r, 'war_spoils', S + 14 * DAY), 'at the reign\'s end every role and rule stops');
  ok(r.closedAt === S + 14 * DAY && Object.values(r.gifts.remaining).every(n => n === 0) && r.gifts.expired.mythical === 4 && r.gifts.expired.common === 40, 'gifts not sent expire at the end');
  // one reign per event id; a newer reign ends the older
  let t = K.addReign(null, K.newReign({ eventId: 'e1', guildId: 'gA', startsAt: S }));
  const t2 = K.addReign(t, K.newReign({ eventId: 'e1', guildId: 'gZ', startsAt: S + 5 }));
  ok(Object.keys(t2.byId).length === 1 && t2.byId.e1.guildId === 'gA', 'the same event id twice: one reign, unchanged');
  t = K.addReign(t2, K.newReign({ eventId: 'e2', guildId: 'gB', startsAt: S + 14 * DAY }));
  ok(t.byId.e1.endedAt === S + 14 * DAY && K.reignAt(t, S + 14 * DAY + 1).id === 'e2', 'a newer reign ends the older one where it starts');
}

// ---------- B: a real server ----------
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-wt-king-1216-')), db = path.join(temp, 'world.json');
let proc = null, base = '', log = '';
const freePort = () => new Promise((res, rej) => { const s = net.createServer().on('error', rej).listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => res(n)); }); });
async function start() {
  const port = await freePort(); base = 'http://127.0.0.1:' + port;
  const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: '', DB_STORE: '', DB_FILE: db, PORT: String(port), SIM_WORKERS: '0', SERVER_SECRET: 'wt-king-1216',
    ACCOUNT_AUTHORITY: '', GITHUB_BACKUP_TOKEN: '', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', RL_MUL: '1000', WORLD_TREE_SIEGE_TICK_MS: '300',
    WT_KING_PROBE: '1', WT_KING_ROLE_COOLDOWN_MS: '1' };
  for (const k of ['WORLD_TREE_CONTROL_TEST', 'WORLD_TREE_FIRST_EVENT_AT']) delete env[k];
  proc = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env });
  log = ''; proc.stderr.on('data', d => { log = (log + d).slice(-8000); });
  for (const end = Date.now() + 60000; Date.now() < end; ) { if (proc.exitCode !== null) throw Error('server stopped: ' + log); try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await sleep(100); }
  throw Error('server did not boot: ' + log);
}
async function stop() { if (!proc) return; const c = proc; proc = null; if (c.exitCode !== null || c.signalCode !== null) return; const done = new Promise(r => c.once('exit', r)); c.kill(); await Promise.race([done, sleep(10000)]); if (c.exitCode === null && c.signalCode === null) { try { c.kill('SIGKILL'); } catch (_) {} await done; } }
async function req(url, p, b) {
  const headers = { 'x-forwarded-for': p?.ip || '10.47.0.9' }; if (p?.token) headers['x-token'] = p.token; if (b) headers['content-type'] = 'application/json';
  const r = await fetch(base + url, { method: b ? 'POST' : 'GET', headers, body: b ? JSON.stringify(b) : undefined }); let data = {}; try { data = await r.json(); } catch (_) {}
  return { status: r.status, data };
}
async function register(name, i) { const p = { name, ip: '10.47.1.' + i }; const { data } = await req('/api/register', p, { name, pass: 'localtest123' }); assert.ok(data.token, JSON.stringify(data)); return Object.assign(p, { token: data.token, id: data.profile.id }); }
let rq = 0;
const act = (p, body) => req('/api/world-tree/reign/action', p, { requestId: 'wtk-' + (++rq), ...body });
const reign = async p => (await req('/api/world-tree/reign', p)).data.worldTree;

async function server() {
  await start();
  const names = ['WkLead', 'WkQueen', 'WkMate', 'WkPal', 'WkNoble', 'WkAlly', 'WkOut', 'WkNew', 'WkDev', 'WkBase'];
  const P = {}; let i = 10;
  for (const n of names) { P[n] = await register(n, i++); await req('/api/ledger', P[n]); }
  await stop();
  const { WkLead: L, WkQueen: Q, WkMate: M, WkPal: PL, WkNoble: N, WkAlly: X, WkOut: Y, WkNew: W, WkDev: D, WkBase: B } = P;
  const world = JSON.parse(fs.readFileSync(db, 'utf8')), now = Date.now();
  const gA = 'wk-guild-crown', gB = 'wk-guild-ally', gC = 'wk-guild-c', gD = 'wk-guild-d', gE = 'wk-guild-e', gO = 'wk-guild-out';
  world.guilds = world.guilds || {};
  const guild = (id, name, tag, leader, members) => { world.guilds[id] = { id, name, tag, leader, members, level: 2, exp: 0, createdAt: now - 30 * DAY }; };
  guild(gA, 'Crown Wardens', 'CRWN', L.id, [L.id, Q.id, M.id, PL.id, N.id, B.id]);
  guild(gB, 'Ally Banner', 'ALLY', X.id, [X.id]);
  guild(gC, 'Third Host', 'THRD', null, []); guild(gD, 'Fourth Host', 'FRTH', null, []); guild(gE, 'Fifth Host', 'FFTH', null, []);
  guild(gO, 'Outer Ring', 'OUTR', Y.id, [Y.id, W.id]);
  const acad = () => ({ lv: { academy: 5, atk: 0, hp: 0, ap: 0, heal: 0, armor: 0, mr: 0, crit: 0, critres: 0 }, learn: {}, res: { iron: 1e6, crystal: 1e6, silver: 1e6, coal: 1e6 }, mineDay: null });
  for (const [p, g] of [[L, gA], [Q, gA], [M, gA], [PL, gA], [N, gA], [B, gA], [X, gB], [Y, gO], [W, gO], [D, null]]) {
    const u = world.users[p.id]; if (g) u.guildId = g; u.created = now - 40 * DAY;
    u.led.px = 5e8; u.led.gold = 1e7; u.led.gems = 100; u.led.acad = acad();
  }
  world.users[W.id].created = now - 1 * DAY;   // a 1-day-old account (Shelter Law), high level so the beginner shield is not what protects it
  world.users[D.id].role = 'admin';
  // the World Tree event that ended an hour ago (won by the Crown Wardens); the next one starts in 13 days
  const first = now - DAY - HOUR, CYC = require('../assets/ui/world-tree-cycle.js'), S = CYC.phase(first, first + HOUR).phaseStartedAt, eid = 'wt-' + S, endedAt = CYC.eventEnd(S);
  world.worldTreeCalendar = { schemaVersion: 1, firstEventAt: first };
  world.worldTreeResults = { [eid]: { version: 1, eventId: eid, startsAt: S, endsAt: endedAt, endedAt, rows: [{ guildId: gA, points: 100 }], winnerGuildId: gA,
    winner: { guildId: gA, guildName: 'Crown Wardens', points: 100, leaderId: L.id, leaderName: 'WkLead' }, serverId: null, settledAt: endedAt, hook: { status: 'pending', tries: 0 } } };
  delete world.worldTreeEvent;
  fs.writeFileSync(db, JSON.stringify(world));
  await start();

  // --- the hook makes the reign
  let wt = null; for (let k = 0; k < 40 && !wt; k++) { wt = await reign(L); if (!wt) await sleep(250); }
  ok(wt && wt.id === eid && wt.guildId === gA && wt.sovereign === null && near(wt.nameBy, endedAt + DAY, 0) && wt.endsAt > Date.now() + 12 * DAY, 'the winner hook made the reign: the Crown Wardens rule until the next event ends', wt);
  ok(wt.permissions.crown === true && wt.permissions.role === false && (await reign(N)).permissions.crown === false && wt.eligible.crown.length === 6, 'only the leader may crown; the choice is the winning guild\'s members');
  ok(Object.values(wt.giftsRemaining).reduce((a, b) => a + b, 0) === 120 && wt.giftLimits.mythical === 1 && wt.giftContents.placeholder === true, 'giftsRemaining 120, giftLimits 1 per tier, contents marked PLACEHOLDER');
  ok(wt.roles.length === 10 && wt.roles.every(r => r.buffKey && r.buffValue > 0) && wt.leftOutRules.map(r => r.id).sort().join() === 'feast_days,rich_veins', 'roles carry buffKey / buffValue; the 2 rules left out are listed');
  // --- crowning
  let r = await act(N, { action: 'crown', reignId: eid, playerId: N.id, title: 'king' });
  ok(r.status === 403 && r.data.error === 'wt_only_leader', 'a member who is not the leader cannot crown (403)', r.data);
  r = await req('/api/world-tree/reign/action', L, { action: 'crown', reignId: eid, playerId: Q.id, title: 'queen' });
  ok(r.status === 400 && !r.data.ok, 'an action without a requestId is refused');
  r = await act(L, { action: 'crown', reignId: eid, playerId: Y.id, title: 'king' });
  ok(r.status === 400 && r.data.error === 'wt_not_in_guild', 'a player outside the winning guild cannot be crowned');
  const crownBody = { requestId: 'wtk-crown', action: 'crown', reignId: eid, playerId: Q.id, title: 'queen' };
  r = await req('/api/world-tree/reign/action', L, crownBody);
  const r2 = await req('/api/world-tree/reign/action', L, crownBody);
  ok(r.data.ok && r.data.worldTree.sovereign.playerId === Q.id && r.data.worldTree.sovereign.title === 'queen' && r2.data.ok && r2.data.replay, 'the leader crowns a Queen; the same requestId answers its receipt', r2.data);
  r = await act(L, { action: 'crown', reignId: eid, playerId: M.id, title: 'king' });
  ok(r.status === 403 && r.data.error === 'wt_crown_named', 'crowned once');
  r = await act(L, { action: 'role', reignId: eid, roleId: 'guardian', playerId: M.id });
  ok(r.status === 403 && r.data.error === 'wt_only_sovereign', 'the leader cannot hand out roles once a Queen rules');
  ok((await act(Q, { action: 'crownTitle', reignId: eid, title: 'king' })).data.ok && (await act(Q, { action: 'crownTitle', reignId: eid, title: 'queen' })).data.worldTree.sovereign.title === 'queen', 'the ruler chooses King or Queen');

  // --- allies + titles
  for (const g of [gB, gC, gD]) assert.ok((await act(Q, { action: 'ally', reignId: eid, guildId: g })).data.ok);
  r = await act(Q, { action: 'ally', reignId: eid, guildId: gE });
  ok(r.status === 400 && r.data.error === 'wt_allies_full', 'up to 3 ally guilds');
  ok((await act(Q, { action: 'ally', reignId: eid, guildId: gE, replacesGuildId: gD })).data.ok && (await act(Q, { action: 'allyRemove', reignId: eid, guildId: gE })).data.worldTree.guildTitles.length === 3, 'swap and remove an ally');
  ok((await act(N, { action: 'ally', reignId: eid, guildId: gE })).status === 403, 'only the ruler sets allies');
  r = await act(Q, { action: 'title', reignId: eid, guildId: gB, title: 'The Best' });
  ok(r.status === 400 && r.data.error === 'wt_bad_title', 'no free-text titles');
  assert.ok((await act(Q, { action: 'title', reignId: eid, guildId: gA, title: 'royal_house' })).data.ok);
  r = await act(Q, { action: 'title', reignId: eid, guildId: gB, title: 'royal_guard' });
  ok(r.data.ok && r.data.worldTree.guildTitles.find(x => x.guildId === gB).title === 'Royal Guard', 'a fixed title for an ally');
  const gv = (await req('/api/guild/mine', X)).data.guild || {};
  ok(gv.guildTitle === 'Royal Guard' && gv.guildTitleId === 'royal_guard', 'the title shows with the guild (guild view)', gv.guildTitle);

  // --- roles, each measured in the real path, on and off
  const probe = async (what, id, extra) => (await req('/api/dev/wt-king-probe', D, { what, id, ...extra })).data;
  const role = async (roleId, pid) => { const x = await act(Q, { action: 'role', reignId: eid, roleId, playerId: pid }); assert.ok(x.data.ok, roleId + ' ' + JSON.stringify(x.data)); await sleep(5); return x; };
  r = await act(Q, { action: 'role', reignId: eid, roleId: 'guardian', playerId: Y.id });
  ok(r.status === 400 && r.data.error === 'wt_not_eligible', 'a role never goes outside the guild and its allies');
  const combat = async (ctx, frozen) => probe('combat', M.id, { ctx, frozen: !!frozen });
  const c0 = { attack: await combat('attack'), self: await combat('self'), reinforce: await combat('reinforce'), frozen: await combat('attack', true) };
  ok(c0.attack.ok && c0.attack.base.maxHp > 0 && c0.attack.buffed.dmg === c0.attack.base.dmg && c0.frozen.buffed.dmg === c0.frozen.base.dmg, 'no role: the fight stats are the hero\'s own', c0.attack);
  const five = (b, x, f) => near(x.maxHp, b.maxHp * f, 2) && near(x.dmg, b.dmg * f, 1) && near(x.apow, b.apow * f, 1) && near(x.armorRating, b.armorRating * f, 1) && near(x.mrRating, b.mrRating * f, 1);
  await role('guardian', M.id);
  let c = { attack: await combat('attack'), reinforce: await combat('reinforce'), self: await combat('self') };
  ok(five(c.reinforce.base, c.reinforce.buffed, 1.15) && c.attack.buffed.maxHp === c.attack.base.maxHp && c.self.buffed.maxHp === c.self.base.maxHp, 'Guardian: +15% to all five stats when reinforcing, nothing else', c.reinforce);
  await role('guardian', null);
  c = { reinforce: await combat('reinforce') }; ok(c.reinforce.buffed.maxHp === c.reinforce.base.maxHp, 'Guardian taken away: the buff is gone');
  await role('berserker', M.id);
  c = { attack: await combat('attack'), frozen: await combat('attack', true), self: await combat('self') };
  ok(near(c.attack.buffed.dmg, c.attack.base.dmg * 1.15) && near(c.attack.buffed.apow, c.attack.base.apow * 1.15) && c.attack.buffed.maxHp === c.attack.base.maxHp
    && near(c.frozen.buffed.dmg, c.frozen.base.dmg * 1.15) && c.self.buffed.dmg === c.self.base.dmg, 'Berserker: +15% AD and AP when attacking (also on a march frozen at departure), not when defending', c.frozen);
  await role('berserker', null);
  c = { frozen: await combat('attack', true) }; ok(c.frozen.buffed.dmg === c.frozen.base.dmg, 'Berserker taken away: the march fights without it');
  await role('pacifist', M.id);
  c = { self: await combat('self'), reinforce: await combat('reinforce'), attack: await combat('attack') };
  ok(near(c.self.buffed.dmg, c.self.base.dmg * 1.15) && c.self.buffed.maxHp === c.self.base.maxHp && c.reinforce.buffed.dmg === c.reinforce.base.dmg && c.attack.buffed.dmg === c.attack.base.dmg,
    'Pacifist: +15% AD and AP defending their own castle only', c.self);
  await role('pacifist', null); c = { self: await combat('self') }; ok(c.self.buffed.dmg === c.self.base.dmg, 'Pacifist taken away: gone');
  const march0 = (await probe('march', M.id, { ms: 1000000, kind: 'castle' })).ms;
  await role('pathfinder', M.id);
  const march1 = (await probe('march', M.id, { ms: 1000000, kind: 'castle' })).ms;
  ok(near(march1, Math.round(march0 / 1.15), 2), 'Pathfinder: +15% march speed (' + march0 + ' -> ' + march1 + ' ms)');
  await role('pathfinder', null); ok((await probe('march', M.id, { ms: 1000000, kind: 'castle' })).ms === march0, 'Pathfinder taken away: back to ' + march0);
  const g0 = await probe('gather', M.id, { ms: 1000000 });
  await role('harvester', M.id); const g1 = await probe('gather', M.id, { ms: 1000000 });
  ok(g0.ms === 1000000 && near(g1.ms, Math.round(1000000 / 1.15)), 'Harvester: +15% farm (mine gathering) speed');
  await role('harvester', null); ok((await probe('gather', M.id, { ms: 1000000 })).ms === 1000000, 'Harvester taken away: gone');
  await role('treasurer', M.id); ok((await probe('gather', M.id, { ms: 1 })).haulPct === 15, 'Treasurer: +15% of the mine haul');
  await role('treasurer', null); ok((await probe('gather', M.id, { ms: 1 })).haulPct === 0, 'Treasurer taken away: gone');
  await role('smith', M.id); ok((await probe('forge', M.id, { n: 100 })).cost === 90, 'Smith: Forge and Temper costs -10%');
  await role('smith', null); ok((await probe('forge', M.id, { n: 100 })).cost === 100, 'Smith taken away: gone');
  await role('healer', L.id);   // measured after a restart below: the brew counts only the time the role was held, so the role is dated back 2 h there
  const u0 = await probe('hut', PL.id, { ms: 1 });
  await role('architect', PL.id); const u1 = await probe('hut', PL.id, { ms: 1 });
  ok(Object.keys(u0.upgradeCost).length && Object.entries(u0.upgradeCost).every(([k, v]) => u1.upgradeCost[k] === Math.max(1, Math.round(v * 0.9))), 'Architect: the Witches Hut upgrade costs 10% less', [u0.upgradeCost, u1.upgradeCost]);
  // the Academy building level through the real route: gold and resources -10%
  const res0 = (await req('/api/academy/research', B, { requestId: 'wk-acad-b', track: 'academy' })).data;
  const res1 = (await req('/api/academy/research', PL, { requestId: 'wk-acad-p', track: 'academy' })).data;
  ok(res0.ok && res1.ok && (1e7 - res0.ledger.gold) === 410 && (1e7 - res1.ledger.gold) === 369, 'Architect: the Academy building upgrade costs 10% less gold in the real route (410 -> 369)', [res0.ledger, res1.ledger]);
  await role('architect', null); ok(JSON.stringify((await probe('hut', PL.id, { ms: 1 })).upgradeCost) === JSON.stringify(u0.upgradeCost), 'Architect taken away: gone');
  // Scholar: a stat research through the real route
  await role('scholar', M.id);
  let t0 = Date.now(); const sr = (await req('/api/academy/research', M, { requestId: 'wk-acad-m', track: 'atk' })).data; let t1 = Date.now();
  const want = Math.round(Math.round((120) * 1000 * (1 - 5 * 0.02)) / 1.15);   // learnDurSrv(0, Academy 5) = 108000 ms, /1.15
  ok(sr.ok && sr.completesAt - t1 <= want + 5 && sr.completesAt - t0 >= want - 5, 'Scholar: Academy research 15% faster in the real route (' + want + ' ms instead of 108000)', [sr.completesAt - t0, want]);
  await role('scholar', null);
  t0 = Date.now(); const nr = (await req('/api/academy/research', N, { requestId: 'wk-acad-n', track: 'atk' })).data; t1 = Date.now();
  ok(nr.ok && nr.completesAt - t1 <= 108005 && nr.completesAt - t0 >= 107995, 'no Scholar: the same research takes its usual 108000 ms');
  // an ally's player can hold a role
  await role('pathfinder', X.id);
  const mx0 = (await probe('march', B.id, { ms: 1000000, kind: 'castle' })).ms, mx1 = (await probe('march', X.id, { ms: 1000000, kind: 'castle' })).ms;
  ok(near(mx1, Math.round(mx0 / 1.15), 2), 'a player of an ally guild holds a role and gets its buff');
  // one role per player
  r = await act(Q, { action: 'role', reignId: eid, roleId: 'guardian', playerId: X.id });
  ok(r.status === 400 && r.data.error === 'wt_has_role', 'one role per player');
  await role('guardian', M.id);   // held over the reign's end below

  // --- gifts
  const giftBody = { requestId: 'wtk-gift-m-myth', action: 'gift', reignId: eid, tier: 'mythical', playerId: M.id };
  const ga = await req('/api/world-tree/reign/action', Q, giftBody), gb = await req('/api/world-tree/reign/action', Q, giftBody);
  ok(ga.data.ok && ga.data.gift.prize.gems === 1000 && gb.data.ok && gb.data.replay && gb.data.gift.id === ga.data.gift.id, 'a mythical gift to a guild member; the same requestId again answers its receipt', ga.data.gift);
  ok(Object.keys(ga.data.gift.prize).every(k => ['gems', 'gold', 'guildCoins', 'resEach', 'scrolls', 'teleport', 'shields'].includes(k)), 'the gift is diamonds / gold / resources / scrolls / guild coins / teleports / shields only - no hero, no fragment');
  r = await act(Q, { action: 'gift', reignId: eid, tier: 'mythical', playerId: M.id });
  ok(r.status === 400 && r.data.error === 'wt_gift_taken', 'a second gift of the same tier to the same player is refused');
  ok((await act(Q, { action: 'gift', reignId: eid, tier: 'legendary', playerId: M.id })).data.ok, 'a gift of another tier to the same player is fine');
  r = await act(Q, { action: 'gift', reignId: eid, tier: 'rare', playerId: Y.id });
  ok(r.status === 400 && r.data.error === 'wt_not_eligible', 'no gift to a player outside the guild and its allies');
  r = await act(Q, { action: 'gift', reignId: eid, tier: 'epic', playerId: X.id });
  ok(r.data.ok && r.data.worldTree.giftsRemaining.mythical === 4 && r.data.worldTree.giftsRemaining.legendary === 9 && r.data.worldTree.giftsRemaining.epic === 14, 'an ally\'s player gets a gift; giftsRemaining counts down');
  ok(r.data.worldTree.giftLog.length === 3 && r.data.worldTree.giftLog[0].toName === 'WkAlly', 'the public gift log');
  ok((await act(L, { action: 'gift', reignId: eid, tier: 'common', playerId: L.id })).status === 403, 'only the ruler sends gifts');
  const elg = (await reign(Q)).eligible.gifts.find(x => x.playerId === M.id);
  ok(elg && elg.receivedByTier.mythical === 1 && elg.receivedByTier.legendary === 1 && elg.receivedByTier.epic === 0, 'eligible.gifts[].receivedByTier');
  let mails = ((await req('/api/pvp/reports', M)).data.reports || []).filter(x => x.kind === 'wt-gift');
  ok(mails.length === 2 && mails.some(x => x.tier === 'mythical' && x.crown === 'queen' && x.from === 'WkQueen'), 'the gifts arrive by in-game mail, once each', mails);

  // --- rules
  const led0 = (await req('/api/ledger', M)).data, ws0 = (await req('/api/world/state', M)).data, sh0 = await probe('shelter', W.id), rl0 = await probe('rules', M.id);
  ok(led0.shop && led0.shop.goldCost === 20 && ws0.wildCooldownMs === 24 * HOUR && ws0.wildFreeMs === 24 * HOUR && ws0.wildScrollMs === 6 * HOUR && sh0.shieldedAt === false && sh0.defenders === 1 && rl0.xp === 1000, 'before the rules: gold 20 diamonds, free Wild Teleport every 24 h (scroll 6 h), the 1-day-old account can be attacked', [led0.shop && led0.shop.goldCost, ws0.wildCooldownMs, sh0, rl0]);
  ok((await act(N, { action: 'rules', reignId: eid, ruleIds: ['open_roads', 'crown_market', 'ember_blessing', 'shelter_law', 'calm_seas'] })).status === 403, 'only the ruler sets the rules');
  r = await act(Q, { action: 'rules', reignId: eid, ruleIds: ['open_roads', 'crown_market', 'ember_blessing', 'shelter_law', 'calm_seas'] });
  ok(r.data.ok && r.data.worldTree.activeRuleIds.length === 5 && r.data.worldTree.permissions.rules === false, '5 rules set; the next change waits a day');
  const led1 = (await req('/api/ledger', M)).data, ws1 = (await req('/api/world/state', M)).data, sh1 = await probe('shelter', W.id), rl1 = await probe('rules', M.id);
  const mb0 = (await probe('march', B.id, { ms: 1000000, kind: 'castle' })).ms;
  ok(led1.shop.goldCost === 18, 'Crown Market: gold costs 10% fewer diamonds (the price shown = the price charged: 20 -> 18)');
  ok(ws1.wildCooldownMs === 23 * HOUR && ws1.wildFreeMs === 23 * HOUR && ws1.wildScrollMs === 6 * HOUR, 'Calm Seas: the free Wild Teleport cooldown is 1 h shorter (24 h -> 23 h, v1558); the 6 h scroll cooldown is unchanged');
  ok(rl1.xp === 1100, 'Ember Blessing: +10% hero XP');
  ok(near(mb0, Math.round(1000000 / 1.1), 2), 'Open Roads: every player marches 10% faster (' + mb0 + ')');
  ok(sh1.shieldedAt === true && sh1.shieldedUntil > Date.now() + 5 * DAY && sh1.defenders === 0, 'Shelter Law: a 1-day-old account cannot be attacked - its castle reads shielded and its siege lines are never fought', sh1);
  r = await act(Q, { action: 'rules', reignId: eid, ruleIds: ['open_roads', 'crown_market', 'ember_blessing', 'shelter_law', 'war_spoils'] });
  ok(r.status === 400 && r.data.error === 'wt_rules_cooldown', 'the rules change once a day');
  await sleep(1200); await stop();

  // --- the hook again (a crash after the reign was made, before 'done'): one reign, nothing changes
  let w = JSON.parse(fs.readFileSync(db, 'utf8'));
  const heal = w.worldTreeReigns.byId[eid].roleLog.find(l => l.roleId === 'healer' && l.playerId === L.id && l.to == null);
  heal.from -= 2 * HOUR; w.worldTreeReigns.byId[eid].roles.healer.at = heal.from;   // the Healer has held the role for 2 h
  const before = JSON.stringify(w.worldTreeReigns.byId[eid]);
  ok(w.worldTreeResults[eid].hook.status === 'done' && w.worldTreeResults[eid].hook.paid === true, 'the hook ran and says done');
  ok(w.users[M.id].led.txs.filter(x => x.src === 'wt-gift:' + eid + ':mythical').length === 1 && w.users[M.id].led.gems >= 1100, 'one ledger line for the mythical gift; the diamonds landed once');
  w.worldTreeResults[eid].hook = { ...w.worldTreeResults[eid].hook, status: 'calling' };
  fs.writeFileSync(db, JSON.stringify(w));
  await start(); await sleep(1500);
  const h0 = await probe('hut', B.id, { ms: HOUR }), h1 = await probe('hut', L.id, { ms: HOUR });
  ok(h0.ok && h0.brew > 0 && h1.brew < h1.cap && h0.cap === h1.cap && near(h1.brew, h0.brew * 1.15, h0.brew * 0.01), 'Healer: the Witches Hut brew that heals wounded heroes refills 15% faster (an hour: ' + Math.round(h0.brew) + ' -> ' + Math.round(h1.brew) + ')', [h0, h1]);
  await stop();
  w = JSON.parse(fs.readFileSync(db, 'utf8'));
  ok(Object.keys(w.worldTreeReigns.byId).length === 1 && JSON.stringify(w.worldTreeReigns.byId[eid]) === before && w.worldTreeResults[eid].hook.status === 'done' && w.worldTreeResults[eid].hook.tries === 2,
    'the hook called a second time: still one reign, unchanged');

  // --- the reign ends: roles, rules and titles stop; unsent gifts expire
  const remaining = { ...w.worldTreeReigns.byId[eid].gifts.remaining };
  w.worldTreeReigns.byId[eid].endsAt = Date.now() + 4000;
  fs.writeFileSync(db, JSON.stringify(w));
  await start();
  ok((await combat('reinforce')).buffed.maxHp > (await combat('reinforce')).base.maxHp, 'just before the end the Guardian still holds');
  await sleep(4500);
  const after = { reinforce: await combat('reinforce'), mx: (await probe('march', X.id, { ms: 1000000, kind: 'castle' })).ms, sh: await probe('shelter', W.id), rl: await probe('rules', M.id),
    led: (await req('/api/ledger', M)).data, ws: (await req('/api/world/state', M)).data, gv: (await req('/api/guild/mine', X)).data.guild || {} };
  ok(after.reinforce.buffed.maxHp === after.reinforce.base.maxHp && after.mx === 1000000, 'reign over: the Guardian and Pathfinder buffs stopped (and Open Roads)');
  ok(after.sh.shieldedAt === false && after.sh.defenders === 1 && after.rl.xp === 1000 && after.led.shop.goldCost === 20 && after.ws.wildCooldownMs === 24 * HOUR, 'reign over: every rule stopped');
  ok(!after.gv.guildTitle, 'reign over: the guild title is gone');
  ok((await reign(Q)) === null, 'reign over: no reign to show');
  r = await act(Q, { action: 'gift', reignId: eid, tier: 'common', playerId: M.id });
  ok(!r.data.ok && r.data.error === 'wt_no_reign', 'reign over: no more gifts');
  await sleep(800); await stop();
  w = JSON.parse(fs.readFileSync(db, 'utf8'));
  const rg = w.worldTreeReigns.byId[eid];
  ok(rg.closedAt && Object.values(rg.gifts.remaining).every(n => n === 0) && Object.keys(remaining).every(t => rg.gifts.expired[t] === remaining[t]) && remaining.common === 40,
    'reign over: the gifts not sent expired (' + JSON.stringify(rg.gifts.expired) + ')');
  ok(w.users[M.id].pvpMail.filter(x => x.kind === 'wt-gift').length === 2, 'still 2 gift mails after the restarts');
}

(async () => {
  pure();
  await server();
  console.log('WORLD TREE KING 1216: ' + pass + ' passed, 0 failed');
})().catch(e => { console.error('FAIL', e && e.stack || e, '\n' + log.slice(-2000)); process.exitCode = 1; }).finally(async () => { await stop(); try { fs.rmSync(temp, { recursive: true, force: true }); } catch (_) {} });
