'use strict';
// WORLD TREE CHECK 16 Dec 2026 (Phil 16 Dec 09:1x: "I need a legitimate check or whether world tree event actually works the way I intended").
// Read-only check of the LIVE code (30b5ff949, v1540): no game code changed. A real server.js on a temp world, driven only through its
// public routes, plus the shared modules. Each line prints PASS or FAIL with the intent item id (I1..) from
//   Open Projects/WORLD TREE CHECK 16DEC2026/00 - REPORT.md
// FAIL here means "the game does not do what Phil said" - not a crash. Exit 1 if any FAIL (the report counts them), 2 on a rig error.
//   Phase A  event OFF (calendar in its 13-day decay): status, Tree/oasis attack refused, the scoring routes switched off
//   Phase B  event ON (calendar moved on disk so now is inside the 24 h): guild-only, take the Tree and an oasis, caps, hold timers,
//            what an enemy sees, owner-only Return, guildmate Defense
//   Phase C  event ON, an enemy attacks the held Tree: the fight order through two garrison lines (newest first), the winner stays
//   Phase D  a siege that lands after the event ended; the event end releases the sites; points / winner / rewards after the end
// v1546 (claude/event-rewards-1216, Phil 16 Dec: "All reward pay outs for events should be switched on"): this is the ACCEPTANCE test of the
// World Tree joined onto the live sieges (server/world-tree-siege.js). Rig changes only: the World Tree tick runs every 300 ms on this test
// server (WORLD_TREE_SIEGE_TICK_MS), and Phase D moves the recorded holder history 40 min back on disk (like Phase C sets HP on disk), so
// the holds are long enough to score points. I19 now checks the winner record + the winner hook (Phil 16 Dec 12:3x: the World Tree prize is
// his King / Queen design, built by its own branch on onWorldTreeWinner) instead of a paid reward table.
// Runs on the cluster (cluster_suite --only), never on PC 1.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const RLM = require('../world-realm.js'), SG = require('../assets/ui/world-siege.js'), LOC = require('../server/world-location.js'), MINES = require('../server/world-mines.js');
const CYCLE = require('../assets/ui/world-tree-cycle.js'), CAL = require('../server/world-tree-calendar.js'), SITES = require('../server/world-tree-sites.js');
const HOUR = 3600000, DAY = 86400000, FAR = 1e12;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0;
const check = (c, id, m) => { if (c) { passes++; console.log('PASS [' + id + '] ' + m); } else { fails++; console.log('FAIL [' + id + '] ' + m); } return !!c; };
const info = (id, m) => console.log('INFO [' + id + '] ' + m);
const must = (c, m) => { if (!c) throw Error('RIG: ' + m); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const ny = t => new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

async function server(anchorIso) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-check-1216-')), db = path.join(temp, 'db.json'), port = await freePort(), base = 'http://127.0.0.1:' + port;
  let child = null, log = '';
  const req = async (method, route, data, token, ip) => { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}), 'x-forwarded-for': ip || '10.73.0.1' }, body: data ? JSON.stringify(data) : undefined });
    const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch (_) {} return { status: r.status, body: b }; };
  const start = async admin => { child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(port), DB_FILE: db, ADMIN_IDS: admin || '', DB_STORE: '',
      NODE_ENV: 'test', SIM_WORKERS: '0', DATABASE_URL: '', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', SERVER_SECRET: 'wt-check-1216', WORLD_CITY_TEST_MS: '1500', WORLD_TREE_FIRST_EVENT_AT: anchorIso, WORLD_TREE_SIEGE_TICK_MS: '300' } });
    const c = child; c.stderr.on('data', d => { log = (log + d).slice(-4000); });
    for (const t0 = Date.now(); Date.now() - t0 < 60000; ) { if (c.exitCode !== null) throw Error('server exited: ' + log); try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await sleep(100); } throw Error('server not ready: ' + log); };
  const stop = async () => { if (!child) return; const c = child; child = null; c.kill('SIGTERM'); const gone = () => c.exitCode !== null || c.signalCode !== null;
    await Promise.race([new Promise(r => { if (gone()) r(); else c.once('exit', r); }), sleep(8000)]); if (!gone()) { try { c.kill('SIGKILL'); } catch (_) {} await sleep(500); } };
  const edit = fn => { const disk = JSON.parse(fs.readFileSync(db, 'utf8')); fn(disk); fs.writeFileSync(db, JSON.stringify(disk)); };
  return { base, db, req, start, stop, edit, log: () => log };
}
let ipN = 1;
async function player(S, A, name) {
  const ip = '10.73.1.' + (ipN++);
  const r = await S.req('POST', '/api/register', { name, pass: 'password1' }, null, ip); must(r.body.token, JSON.stringify(r.body).slice(0, 160));
  const keys = ['vael', 'sylthaine', 'vireo', 'brannus', 'mirelle'];
  const g = await S.req('POST', '/api/admin/led-grant', { userId: r.body.profile.id, unlock: keys, heroKeys: keys, px: 900000, heroXp: 900000, gems: 20000 }, A); must(g.body.ok, JSON.stringify(g.body).slice(0, 160));
  const w = await S.req('GET', '/api/world/state', null, r.body.token, ip); must(w.body && w.body.locked === false, 'castle placed: ' + JSON.stringify(w.body).slice(0, 160));
  return { id: r.body.profile.id, token: r.body.token, name, ip, loc: { x: w.body.x, y: w.body.y, region: w.body.region }, keys };
}
const mineCells = (() => { const s = new Set(); const ep = MINES.epochAt(Date.now()); for (let e = ep; e <= ep + 2; e++) for (const n of MINES.field(e)) for (const k of LOC.GEO.mineKeys(n.x, n.y)) s.add(k); return s; })();
const taken = new Set();
// an open square this player may teleport to, within 19 squares of the site (the attack range is 20)
function cellNear(site, region) {
  const [sx, sy] = [Math.round(site.cx), Math.round(site.cy)];
  for (let r = 3; r <= 40; r++) for (let a = 0; a < 360; a += 4) {
    const x = Math.round(sx + Math.cos(a * Math.PI / 180) * r), y = Math.round(sy + Math.sin(a * Math.PI / 180) * r), k = x + ',' + y;
    if (taken.has(k) || mineCells.has(k) || !RLM.isOpen(x, y)) continue;
    const pos = { x: LOC.cornerX(x), y: LOC.cornerY(y) }; if (!LOC.targetAllowed(region, pos.x, pos.y)) continue;
    const d = SG.distance(pos, site); if (d < 2 || d > 19) continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) taken.add((x + i) + ',' + (y + j));
    return pos;
  }
  return null;
}
async function relocate(S, p, site, tag) {
  const pos = cellNear(site, p.loc.region); must(pos, 'a square near ' + site.id + ' for ' + p.name);
  let r = await S.req('POST', '/api/world/relocate', { kind: 'targeted', x: pos.x, y: pos.y, requestId: 'mv-' + tag }, p.token, p.ip);
  if (!r.body.ok && /scroll/i.test(r.body.error || '')) { await S.req('POST', '/api/world/buy-scrolls', { offer: 'targeted1', requestId: 'buy-' + tag }, p.token, p.ip);
    r = await S.req('POST', '/api/world/relocate', { kind: 'targeted', x: pos.x, y: pos.y, requestId: 'mv2-' + tag }, p.token, p.ip); }
  must(r.body.ok, 'relocate ' + tag + ': ' + JSON.stringify(r.body).slice(0, 200)); p.loc = { x: r.body.x, y: r.body.y, region: p.loc.region };
}

// ---------- module-level: the calendar Phil set (6 Oct: "world tree is Saturday 0800- sunday 0800. The servers will be on seperate weekends.") ----------
function calendarChecks() {
  const ODD = Date.parse('2026-10-03T12:00:00Z'), EVEN = Date.parse('2026-10-10T12:00:00Z'), now = Date.parse('2026-12-16T15:00:00Z');
  const next = first => { const p = CYCLE.phase(first, now); const s = p.phase === 'event' ? p.phaseStartedAt : p.nextEventAt; const p2 = CYCLE.phase(first, s); return { start: s, end: p2.phaseEndsAt }; };
  const o = next(ODD), e = next(EVEN);
  check(ny(o.start) === 'Sat 08:00' && ny(o.end) === 'Sun 08:00' && ny(e.start) === 'Sat 08:00' && ny(e.end) === 'Sun 08:00', 'I4',
    'every event runs Saturday 08:00 -> Sunday 08:00 New York (odd servers next ' + new Date(o.start).toISOString() + ', even next ' + new Date(e.start).toISOString() + ')');
  check(Math.abs(o.start - e.start) === 7 * DAY, 'I5', 'odd (1,3,5) and even (2,4) servers are on separate weekends, one week apart');
  const o2 = CYCLE.phase(ODD, o.end + 1).nextEventAt;
  check(o2 - o.start >= 14 * DAY - HOUR && o2 - o.start <= 14 * DAY + HOUR, 'I3', 'the event repeats every 14 days (13 days of decay + the 24 h event)');
  // the tree picture: one step per New York day while it withers, one per hour during the event (Phil 30 Oct)
  const inEv = CYCLE.phase(ODD, o.start + 90 * 60000), inEv2 = CYCLE.phase(ODD, o.start + 150 * 60000), dec = CYCLE.phase(ODD, o.end + 2 * HOUR);
  check(inEv.phase === 'event' && inEv2.frame > inEv.frame && dec.phase === 'decay' && dec.nextStepAt - (o.end) <= DAY + HOUR, 'I20',
    'the tree art steps each hour in the event (frame ' + inEv.frame + ' -> ' + inEv2.frame + ') and each day after it');
  // the battle helpers' major-war mode (Phil 6 Oct: "if there is major war going on, like world tree day, my computer gives a little more")
  const evCal = { configured: true, serverNow: o.start + HOUR, ...CYCLE.phase(ODD, o.start + HOUR) };
  const sites = SITES.snapshot(evCal);
  check(sites.enabled === true, 'I18', 'during the event the sites read enabled (server.js simWarLevel asks the helpers for major-war mode only then) - observed enabled=' + sites.enabled + ' with the event active=' + (sites.eventWindow && sites.eventWindow.active));
}

// ---------- static: the live siege path (the event that actually runs) vs the switched-off control module ----------
function staticChecks() {
  const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const flag = /const WORLD_TREE_CONTROL_ENABLED=process\.env\.NODE_ENV==='test'&&process\.env\.WORLD_TREE_CONTROL_TEST==='1';/.test(srv);
  info('I0', 'the scoring/benefit/winner event ("World Tree control") is ' + (flag ? 'switched OFF on every real server (on only when NODE_ENV=test and WORLD_TREE_CONTROL_TEST=1)' : 'gated differently - read server.js'));
  const chain = srv.slice(srv.indexOf('function siegeLineChain('), srv.indexOf('function siegeLineChain(') + 4000);
  check(/worldTreeBenefit|dmgBonusMul2/.test(chain), 'I10', 'the live Tree/oasis fight gives the Tree-holding guild\'s oasis lines +10% damage (Tree buff) - looked for it in siegeLineChain');
  const settle = srv.slice(srv.indexOf('function siegeSettleGuilds('), srv.indexOf('function siegeLinePower('));
  check(/regen|1%|\.01/.test(settle) || /worldTreeBenefit/.test(srv.slice(srv.indexOf('function siegeArrivalPlan('), srv.indexOf('function siegeFightEntry('))), 'I10b',
    'the live event heals the Tree-holding guild\'s oasis heroes 1% every 30 s - looked for it in the live siege code');
}

async function run() {
  const S = await server(new Date(Date.now() - 2 * DAY).toISOString());   // phase A: the last event ended a day ago
  try {
    await S.start(''); const adm = await S.req('POST', '/api/register', { name: 'wtAdm', pass: 'password1' }); await S.stop(); await S.start(adm.body.profile.id);
    const A = (await S.req('POST', '/api/login', { name: 'wtAdm', pass: 'password1' })).body.token;
    const tree = SG.byId('tree'), oNW = SG.byId('oasis-nw'), oNE = SG.byId('oasis-ne');
    must(tree && oNW && oNE, 'the Tree and the oases are siege sites');
    const a1 = await player(S, A, 'wtLead'), a2 = await player(S, A, 'wtMate2'), a3 = await player(S, A, 'wtMate3'), a4 = await player(S, A, 'wtMate4');
    const b1 = await player(S, A, 'wtFoe'), n0 = await player(S, A, 'wtLone');
    await relocate(S, a1, tree, 'a1'); await relocate(S, b1, tree, 'b1'); await relocate(S, n0, tree, 'n0'); await relocate(S, a3, oNW, 'a3'); await relocate(S, a4, oNE, 'a4');
    const gA = await S.req('POST', '/api/guild/create', { name: 'Root Wardens' }, a1.token, a1.ip), gB = await S.req('POST', '/api/guild/create', { name: 'Ash Crows' }, b1.token, b1.ip);
    must(gA.body.guild && gB.body.guild, JSON.stringify([gA.body, gB.body]).slice(0, 200));
    for (const m of [a2, a3, a4]) { const q = await S.req('POST', '/api/guild/request', { guildId: gA.body.guild.id }, m.token, m.ip); must(q.body.ok, JSON.stringify(q.body));
      const ap = await S.req('POST', '/api/guild/approve', { id: m.id }, a1.token, a1.ip); must(ap.body.guild, JSON.stringify(ap.body).slice(0, 200)); }
    const sieges = async p => (await S.req('GET', '/api/world/sieges', null, p.token, p.ip)).body;
    const marches = async p => (await S.req('GET', '/api/world/marches', null, p.token, p.ip)).body.marches || [];
    const start = (p, site, keys, rid) => S.req('POST', '/api/world/siege/start', { siteId: site.id, heroIds: keys, requestId: rid }, p.token, p.ip);
    const resolve = (p, marchId, rid) => S.req('POST', '/api/world/siege/resolve', { marchId, requestId: rid, won: true, digest: '{}' }, p.token, p.ip);

    // ---------- Phase A: event OFF ----------
    let st = (await S.req('GET', '/api/world-tree/status')).body;
    check(st.configured === true && st.phase === 'decay' && st.nextEventAt > Date.now(), 'I4', 'between events the server timer counts down to the next event (' + st.phase + ', ' + ((st.nextEventAt - Date.now()) / DAY).toFixed(1) + ' days left; this test world\'s anchor is not a Saturday - the real anchors are checked above)');
    let r = await start(a1, tree, a1.keys.slice(0, 3), 'offT');
    check(r.status === 400 && /only be taken during the World Tree event/.test(r.body.error || ''), 'I6', 'outside the event the Tree cannot be attacked (' + r.body.error + ')');
    r = await start(a3, oNW, a3.keys.slice(0, 3), 'offO');
    check(r.status === 400 && /only be taken during the World Tree event/.test(r.body.error || ''), 'I6', 'outside the event an oasis cannot be attacked (' + r.body.error + ')');

    // ---------- Phase B: event ON (calendar moved on disk: the event started an hour ago) ----------
    await S.stop(); S.edit(d => { d.worldTreeCalendar = { schemaVersion: 1, firstEventAt: Date.now() - HOUR }; }); await S.start(adm.body.profile.id);
    st = (await S.req('GET', '/api/world-tree/status')).body;
    must(st.phase === 'event', 'event phase after the calendar edit: ' + JSON.stringify(st).slice(0, 200));
    check(st.phaseEndsAt - st.phaseStartedAt === DAY, 'I3', 'the event lasts 24 h (' + ((st.phaseEndsAt - st.phaseStartedAt) / HOUR) + ' h)');
    r = await start(n0, tree, n0.keys.slice(0, 3), 'n0T');
    check(r.status === 400 && /^Join a guild/.test(r.body.error || ''), 'I2', 'a player with no guild cannot attack the Tree (' + r.body.error + ')');
    const tA = await start(a1, tree, ['vael', 'sylthaine', 'vireo'], 'a1T'); must(tA.body.ok, 'a1 Tree siege: ' + JSON.stringify(tA.body).slice(0, 200));
    info('I7', 'an unheld Tree is defended by NPC guards (defenders=' + tA.body.defenders + ', guard level ' + tA.body.guardLevel + ')');
    const oA = await start(a3, oNW, a3.keys.slice(0, 3), 'a3O'); must(oA.body.ok, 'a3 oasis siege: ' + JSON.stringify(oA.body).slice(0, 200));
    await sleep(1800);
    const tR = await resolve(a1, tA.body.marchId, 'a1Tr'), oR = await resolve(a3, oA.body.marchId, 'a3Or');
    must(tR.body.ok && tR.body.won && tR.body.seized, 'a1 takes the Tree: ' + JSON.stringify(tR.body).slice(0, 300));
    must(oR.body.ok && oR.body.won && oR.body.seized, 'a3 takes the oasis: ' + JSON.stringify(oR.body).slice(0, 300));
    check(tR.body.holder && tR.body.holder.type === 'guild' && tR.body.holder.name === 'Root Wardens' && tR.body.garrisoned === true, 'I2', 'a win takes the Tree for the GUILD and the army stays in it (holder ' + (tR.body.holder && tR.body.holder.name) + ')');
    check(tR.body.cap === 15, 'I8', 'the Tree holds 15 lines (cap ' + tR.body.cap + ')');
    check(oR.body.cap === 10, 'I8', 'an oasis holds 10 lines (Phil 1 Oct: "Oases can hold 10 defending lines") - observed cap ' + oR.body.cap);
    const mA1 = (await marches(a1)).find(m => m.id === tA.body.marchId), mA3 = (await marches(a3)).find(m => m.id === oA.body.marchId);
    must(mA1 && mA3, 'stationed marches listed');
    const hT = (mA1.homeAt - mA1.arriveAt) / HOUR, hO = (mA3.homeAt - mA3.arriveAt) / HOUR;
    check(Math.abs(hT - 12) < 0.1 || (mA1.homeAt - Date.now()) < 13 * HOUR, 'I9', 'a Tree line goes home by itself after 12 h (Phil: "World tree is 12 hours") - observed it stays ' + (mA1.homeAt > Date.now() + FAR ? '~100 years (until recalled or the event ends)' : hT.toFixed(1) + ' h'));
    check(Math.abs(hO - 8) < 0.1 || (mA3.homeAt - Date.now()) < 9 * HOUR, 'I9', 'an oasis line goes home by itself after 8 h (Phil: "oases is 8 hours duration") - observed it stays ' + (mA3.homeAt > Date.now() + FAR ? '~100 years (until recalled or the event ends)' : hO.toFixed(1) + ' h'));
    // guildmate Defense on the Tree (a2, from anywhere)
    const gD = await S.req('POST', '/api/world/siege/garrison', { siteId: 'tree', heroIds: ['brannus', 'mirelle'], requestId: 'a2G' }, a2.token, a2.ip);
    check(gD.body.ok && gD.body.lines === 2 && gD.body.cap === 15, 'I11', 'a guildmate adds his own line to the guild\'s Tree (' + (gD.body.lines) + '/' + gD.body.cap + ')');
    r = await S.req('POST', '/api/world/siege/garrison', { siteId: 'tree', heroIds: ['brannus'], requestId: 'b1G' }, b1.token, b1.ip);
    check(r.status === 400 && /Only the guild holding/.test(r.body.error || ''), 'I11', 'another guild cannot put a line in (' + r.body.error + ')');
    await sleep(1800);
    const sv = await sieges(a1), se = await sieges(b1);
    check(sv.sites.tree && Array.isArray(sv.sites.tree.garrison) && sv.sites.tree.garrison.length === 2, 'I12', 'the holding guild sees its lines in the Tree (' + (sv.sites.tree && sv.sites.tree.garrison && sv.sites.tree.garrison.length) + ' lines, owner + heroes)');
    check(se.sites.tree && !se.sites.tree.garrison, 'I12', 'an enemy guild cannot see whose heroes are in the Tree (it sees only the count "' + (se.sites.tree && se.sites.tree.lines) + '/' + (se.sites.tree && se.sites.tree.cap) + '")');
    r = await S.req('POST', '/api/world/city/recall', { marchId: gD.body.marchId, requestId: 'a1steal' }, a1.token, a1.ip);
    check(r.status === 400 && !r.body.ok, 'I13', 'only the owner can send his line home (the guild leader trying a2\'s line: ' + r.body.error + ')');
    r = await start(b1, tree, b1.keys, 'b1Tprot');
    info('I21', 'an enemy attack right after the capture: ' + (r.body.ok ? 'allowed' : r.body.error) + ' (crew default: 1 h protection after any Tree/oasis capture)');
    r = await S.req('GET', '/api/world-tree/score', null, a1.token, a1.ip);
    check(r.body.enabled === true && Array.isArray(r.body.scores), 'I14', 'points are counted during the event (oasis 1 per 5 min, Tree 1 per 10 min) - /api/world-tree/score enabled=' + r.body.enabled + ', scores=' + JSON.stringify(r.body.scores));
    r = await S.req('GET', '/api/world-tree/control', null, a1.token, a1.ip);
    info('I14', 'the scoring event view /api/world-tree/control: enabled=' + r.body.enabled + ', sites=' + JSON.stringify((r.body.sites || []).map(s => s.id + ':' + (s.holderGuildName || '-'))));
    r = await S.req('POST', '/api/world-tree/march/start', { siteId: 'tree', heroIds: ['vael'], requestId: 'ctl1' }, a4.token, a4.ip);
    info('I14', 'the scoring event\'s own march route answers ' + r.status + ' ' + JSON.stringify(r.body));

    // ---------- Phase C: an enemy attacks the held Tree (protection lifted and the lines left at 1 HP on disk, so the order shows) ----------
    await S.stop();
    S.edit(d => { const rec = d.worldSieges.sites.tree; rec.protectedUntil = 0; for (const l of rec.garrison) for (const s of l.snaps || []) { s.hp = 1; s.worldEntryHpCap = 1; } });
    await S.start(adm.body.profile.id);
    const eT = await start(b1, tree, b1.keys, 'b1T'); must(eT.body.ok, 'b1 Tree siege: ' + JSON.stringify(eT.body).slice(0, 200));
    await sleep(1800);
    const eR = await resolve(b1, eT.body.marchId, 'b1Tr'); must(eR.body.ok, 'b1 resolve: ' + JSON.stringify(eR.body).slice(0, 300));
    const lastFoe = (eR.body.replay && eR.body.replay.foe || []).map(f => f.key).sort();
    check(eR.body.fights === 2 && eR.body.won && JSON.stringify(lastFoe) === JSON.stringify(['sylthaine', 'vael', 'vireo']), 'I15',
      'the attacker fights the LAST line that arrived first, then the next (2 fights; the last fight was the first line\'s ' + lastFoe.join(',') + ')');
    check(eR.body.seized && eR.body.holder && eR.body.holder.name === 'Ash Crows' && eR.body.garrisoned === true && eR.body.lines === 1, 'I16', 'the attacker who clears every line stays in the Tree (holder ' + (eR.body.holder && eR.body.holder.name) + ', ' + eR.body.lines + '/' + eR.body.cap + ')');
    const homeA = [...await marches(a1), ...await marches(a2)].filter(m => m.id === tA.body.marchId || m.id === gD.body.marchId);
    info('I15', 'the beaten lines: ' + homeA.map(m => m.phase + (m.homeAt <= Date.now() ? ' (home)' : '')).join(', '));

    // ---------- Phase D: a siege that lands after the end; the end releases the sites; points / winner / rewards ----------
    const late = await start(a4, oNE, a4.keys.slice(0, 3), 'a4Late'); must(late.body.ok, 'a4 late siege: ' + JSON.stringify(late.body).slice(0, 200));
    await S.stop(); let shifted = 0; S.edit(d => { d.worldTreeCalendar = { schemaVersion: 1, firstEventAt: Date.now() - 2 * DAY };
      for (const c of (d.worldTreeEvent && d.worldTreeEvent.changes) || []) { c.at -= 40 * 60000; shifted++; } });   // the holds become ~40 min long
    must(shifted >= 3, 'the live event recorded the Tree and oasis captures (' + shifted + ' holder changes)');
    await sleep(1600); await S.start(adm.body.profile.id);
    st = (await S.req('GET', '/api/world-tree/status')).body; must(st.phase === 'decay', 'event over: ' + st.phase);
    const lR = await resolve(a4, late.body.marchId, 'a4LateR');
    const held = (await sieges(a4)).sites['oasis-ne'];
    check(!(lR.body.seized) , 'I6', 'a siege that lands after the event ended does not take the oasis (seized=' + lR.body.seized + ', holder now ' + (held ? held.name : 'none') + ')');
    await S.req('GET', '/api/world/state', null, a1.token, a1.ip);   // the once-a-minute settle on the World Map read
    const after = await sieges(a1), mB1 = (await marches(b1)).find(m => m.id === eT.body.marchId), mA3b = (await marches(a3)).find(m => m.id === oA.body.marchId);
    check(!after.sites.tree && !after.sites['oasis-nw'] && !after.sites['oasis-ne'], 'I6', 'when the event ends nobody holds the Tree or an oasis (Phil 1 Nov: "Event is over i shouldnt own it") - held after: ' + JSON.stringify(Object.keys(after.sites).filter(k => k === 'tree' || k.startsWith('oasis'))));
    check(mB1 && mB1.phase === 'returning' && mA3b && mA3b.phase === 'returning', 'I6', 'the lines in the Tree and the oasis march home at the end (' + (mB1 && mB1.phase) + ', ' + (mA3b && mA3b.phase) + ')');
    r = await S.req('GET', '/api/world-tree/final', null, a1.token, a1.ip);
    check(r.body.final && r.body.final.winnerGuildId, 'I17', 'after the event there is a final ranking with one winning guild (most points) - /api/world-tree/final enabled=' + r.body.enabled + ', final=' + JSON.stringify(r.body.final));
    const fin = r.body.final || {}, w = fin.winner || {};
    check(fin.winnerGuildId === gA.body.guild.id && w.guildName === 'Root Wardens' && w.leaderId === a1.id && w.leaderName === 'wtLead', 'I17', 'the winner is the guild with the most points (Root Wardens: the oasis ~40 min = 8 points beats the Tree hold of Ash Crows, ~40 min = 4) and its leader is stored - ' + JSON.stringify(fin.rows && fin.rows.map(x => [x.guildName, x.points])));
    check(fin.hook && fin.hook.status === 'done' && fin.hook.calls === 1, 'I19', 'the winner hook onWorldTreeWinner ran once for this event (the King / Queen prize builds on it) - observed ' + JSON.stringify(fin.hook));
  } catch (e) { console.error(S.log().slice(-1500)); throw e; }
  finally { await S.stop(); }
}

(async () => {
  calendarChecks(); staticChecks(); await run();
  console.log('WORLD TREE CHECK: ' + passes + ' PASS, ' + fails + ' FAIL');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('RIG ERROR', e && e.stack || e); process.exit(2); });
