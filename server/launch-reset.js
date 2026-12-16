'use strict';
/* v1490 LAUNCH RESET (Phil, 4 Dec 2026: "First when the server opens all accounts that isnt a dev gets wiped to zero egp and level 1,
   complete progress reset").

   Run on purpose, once per server, with that server's game service STOPPED:
       node server.js --launch-reset                     dry run: prints what would change, writes nothing
       node server.js --launch-reset --apply --server N  backs the world up, resets, saves, exits (N must be this server's SERVER_ID)
   tools/cluster/launch_reset.sh <N> does the stop / dry run / typed confirmation / apply / start on one server. Never called by a
   deploy or at boot.

   What it does to the world:
   - DEV accounts (isDev: role admin, or ADMIN_IDS) are kept exactly as they are.
   - Every other player (test accounts and guests included) goes back to a brand-new account: the record keeps only who they are and
     how they sign in (KEEP below: id, name, login, password hash, game-wide link, email, Google / Facebook, ban, deletion request,
     when made, last seen) and gets a new player's fields: level 1 starter ledger (a new account's 1,000 gold and 300 diamonds, 0 EGP, starter heroes, no
     stages), no gear / glyphs / talents / dust / mail / quests / guild / world-map holdings, the default team, a new Arena rank
     after the bots. Their sessions are signed out (they sign in again with the same name and password).
   - LT- load-test accounts are removed.
   - The 5,000 Arena ladder bots are made again as on a new server (ranks 1..5000, new Arena teams; a rank a dev holds is skipped).
     They have no castle on the world map.
   - v1508 (Phil 7 Dec: "All bot castles should be removed when launch day comes. Server will start fresh"): the world map's
     computer-made castles are switched off for good (DB.worldBotsOff) - from launch the map holds only real players' castles.
   - Game-wide progress starts over: guilds without a dev are removed (a guild with a dev keeps only its devs), wars, tournaments,
     World Tree scores / finals / guilds, Skyfall season, rallies, sieges, mine stock, the Arena top cache, the Vault progress of every
     non-dev, team mail-to-all, and every compensation ends now (so nobody claims an old one again).
   - Left as they are: chat, feedback, reports, the admin log, settings (World Tree control / calendar), receipts, device and network
     sign-up counters, hero-usage statistics, the open-server mark.
   plan() only reads; apply() changes DB in place. Both take the server's own helpers (h) so a reset player is made by the same code
   as a new player (resetProgressOf = the starter ledger of a new account). */

const KEEP = ['id', 'name', 'login', 'hash', 'salt', 'iters', 'gid', 's1Tag', 'passSeenAt', 'email', 'google', 'googleOnly', 'facebook',
  'facebookOnly', 'guest', 'linkedTo', 'role', 'roleS1', 'testerS1', 'testAcct', 'created', 'lastSeen', 'bannedUntil', 'ban', 'banReason',
  'delReq', 'mustReset', 'emailSends', 'passAt', 'banLog', 'launchWelcome'];   // v1544: the launch welcome gift is paid once per account, ever
const WIPE_SHARED = ['wars', 'tournaments', 'worldTreeScore', 'worldTreeFinals', 'worldTreeGuilds', 'worldTreeEvent', 'worldTreeResults', 'worldTreeReigns', 'skyfallSeason', 'worldRallies',   // v1546: + the live World Tree event and its results
  'worldSieges', 'mineStock', 'arenaTop', 'mailAll',
  'warTimeOffset'];   // v1507: the dev-only Skyfall war clock shift (debug-warp) never survives launch day
const isLT = u => /^LT-/i.test(String((u && u.name) || ''));

function plan(DB, h) {
  const out = { devs: [], testers: [], reset: [], loadTest: [], bots: 0, guests: 0, guildsKept: [], guildsRemoved: 0, shared: [] };
  for (const u of Object.values(DB.users || {})) {
    if (!u) continue;
    if (u.isNpc) { out.bots++; continue; }
    const row = { id: u.id, name: String(u.name || ''), login: h.usernameOf(u) };
    if (h.isDev(u)) { out.devs.push(row); continue; }
    if (isLT(u)) { out.loadTest.push(row); continue; }
    if (h.testerTagged(u)) out.testers.push(row);
    if (u.guest) out.guests++;
    out.reset.push(row);
  }
  const devIds = new Set(out.devs.map(r => r.id));
  for (const g of Object.values(DB.guilds || {})) { if (!g) continue;
    const devs = (g.members || []).filter(id => devIds.has(id));
    if (devs.length) out.guildsKept.push({ id: g.id, name: String(g.name || ''), devs: devs.length, others: (g.members || []).length - devs.length });
    else out.guildsRemoved++; }
  out.shared = WIPE_SHARED.filter(k => DB[k] !== undefined && DB[k] !== null);
  return out;
}

function summary(p, serverId) {
  const L = [];
  L.push('LAUNCH RESET - Server ' + (serverId || '?'));
  L.push('  accounts reset to a new player: ' + p.reset.length + ' (of them ' + p.testers.length + ' test accounts, ' + p.guests + ' guests)');
  L.push('  dev accounts kept as they are: ' + p.devs.length + (p.devs.length ? ' - ' + p.devs.map(d => d.name + (d.login && d.login !== d.name ? ' (' + d.login + ')' : '')).join(', ') : ''));
  L.push('  load-test (LT-) accounts removed: ' + p.loadTest.length);
  L.push('  Arena ladder bots made again: ' + p.bots + ' -> ' + 5000);
  L.push('  world map bot castles: switched off (only real players castles from now on)');
  L.push('  guilds removed: ' + p.guildsRemoved + ', kept for their devs: ' + p.guildsKept.length + (p.guildsKept.length ? ' (' + p.guildsKept.map(g => g.name + ': ' + g.devs + ' dev, ' + g.others + ' others leave').join('; ') + ')' : ''));
  L.push('  game-wide progress started over: ' + (p.shared.length ? p.shared.join(', ') : '(none present)') + ', Vault progress, compensations');
  if (p.testers.length) L.push('  test accounts (reset now; removed later when PREBETA is switched off): ' + p.testers.map(t => t.name).join(', '));
  return L.join('\n');
}

/* a reset player: who they are + how they sign in, then a new account's fields (the same as /api/register's new player) */
function resetPlayer(u, h, rank) {
  const keep = {}; for (const k of KEEP) if (u[k] !== undefined) keep[k] = u[k];
  for (const k of Object.keys(u)) delete u[k];
  Object.assign(u, keep, { rank, coins: 0, team: h.defaultTeam(), wall: h.defaultTeam(), roster: {}, lastDaily: 0,
    cityX: Math.round(Math.random() * 1000), cityY: Math.round(Math.random() * 1000) });
  h.resetProgressOf(u);   // the starter ledger (level 1, 0 gold / diamonds / EGP, starter heroes), no gear / glyphs / dust, no Vault run
  u.led.gold = h.STARTER_GOLD; u.led.gems = h.STARTER_GEMS;   // a brand-new account opens with the starter gold / diamonds
  delete u.dust; delete u.econ;   // a new account has neither field until it plays
}

function apply(DB, h, p) {
  const devIds = new Set(p.devs.map(r => r.id)), now = h.now ? h.now() : Date.now();
  // 1. load-test accounts leave (the server's own account delete)
  for (const r of p.loadTest) { const u = DB.users[r.id]; if (u) h.deleteAccountData(u); }
  // 2. the bots, as on a new server - every rank a dev holds is skipped
  const devRanks = new Set(p.devs.map(r => (DB.users[r.id] || {}).rank).filter(n => n > 0));
  for (const id of Object.keys(DB.users)) if (DB.users[id] && DB.users[id].isNpc) delete DB.users[id];
  let r = 1;
  for (let i = 0; i < h.BOT_COUNT; i++) { while (devRanks.has(r)) r++;
    const power = Math.max(1, Math.round(20 - (Math.min(r, h.BOT_COUNT) / h.BOT_COUNT) * 18));
    DB.users['bot_' + i] = { id: 'bot_' + i, name: h.botName(i), isNpc: true, rank: r, coins: 0, team: h.randTeam(power),
      cityX: Math.round(Math.random() * 1000), cityY: Math.round(Math.random() * 1000), created: 0 }; r++; }
  // 3. every non-dev player: a new account, ranked after the bots in the order they joined (devs keep their rank)
  const rows = p.reset.map(x => DB.users[x.id]).filter(Boolean).sort((a, b) => (a.created || 0) - (b.created || 0) || (a.rank || 0) - (b.rank || 0));
  for (const u of rows) { while (devRanks.has(r)) r++; h.dropTokens(u.id); resetPlayer(u, h, r++); }
  // 4. guilds: only devs stay
  for (const g of Object.values(DB.guilds || {})) { if (!g) continue;
    const devs = (g.members || []).filter(id => devIds.has(id));
    if (!devs.length) { delete DB.guilds[g.id]; continue; }
    g.members = devs; g.reqs = []; if (!devIds.has(g.leader)) g.leader = devs[0]; }
  // 5. game-wide progress
  for (const k of WIPE_SHARED) if (DB[k] !== undefined) { if (Array.isArray(DB[k])) DB[k] = []; else if (DB[k] && typeof DB[k] === 'object') DB[k] = {}; else delete DB[k]; }
  if (DB.dungeonProgress) for (const id of Object.keys(DB.dungeonProgress)) if (!devIds.has(id)) delete DB.dungeonProgress[id];
  for (const c of (Array.isArray(DB.comps) ? DB.comps : [])) if (c && (!c.until || c.until > now)) c.until = now;
  DB.worldBotsOff = true;   // v1508: no computer-made castles on the world map after the launch reset (server.js worldBotRoster)
  DB.launchReset = { at: now, reset: rows.length, devs: p.devs.length, removed: p.loadTest.length, by: 'launch reset (v1490)' };
  return { reset: rows.length, devs: p.devs.length, removed: p.loadTest.length, bots: h.BOT_COUNT };
}

module.exports = { plan, apply, summary, resetPlayer, KEEP, WIPE_SHARED };
