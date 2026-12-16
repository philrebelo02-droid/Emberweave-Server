'use strict';
// v1513 GUILD POINTS (Phil 9 Dec 2026): "reduce the amount of points required to upgrade the guild. By about 30% the thing that should hold a
// guild back is time not points. The upgrades for tech and banner hall should be achievable. But if they want to do all 3 simultaneously they need
// to be constantly contributing. Add contribution points for building also. Let's say 1 points per 100 building points" / "All buildings being
// built applies to this rule" / "After 10, points continue" / "The next building max should be double of what it took to reach 10".
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const GB = require(path.join(root, 'server/guild-buildings.js'));
const PACE = require(path.join(root, 'tools/guild_points_pace_1513.js'));
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8'), html = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
let P = 0; const ok = (c, n, x) => { assert.ok(c, n + (x !== undefined ? ' ' + JSON.stringify(x).slice(0, 300) : '')); P++; console.log('  ok   ' + n); };
const H1 = 3600000, D = 864e5;

// 1. level costs -30 %, waits kept
ok([1, 2, 5, 7, 8, 9].every(L => GB.guildLevelCost(L) === 700 * L), 'a guild level costs 700 x level (was 1000 x level: -30 %)');
ok(GB.GUILD_LV_WAIT_MS[8] === 120 * D && GB.GUILD_LV_WAIT_MS[9] === 180 * D, 'the waits stay: 120 days at 8, 180 days at 9');
ok(/const gExpNeed = lvl => GUILD_BLD\.guildLevelCost\(lvl\);/.test(srv) && /const GUILD_LV_WAIT_MS=GUILD_BLD\.GUILD_LV_WAIT_MS;/.test(srv), 'server.js uses the one copy of the level rules');
ok(/function guildExpNeeded\(lvl\)\{ lvl=lvl\|\|guildLevel\(\); return 700\*lvl; \}/.test(html), 'the page shows the same 700 x level');
{ const g = { level: 1, exp: 0 }, t = Date.UTC(2027, 0, 1);
  GB.addGuildPoints(g, 700 * (1 + 2 + 3 + 4 + 5 + 6 + 7), t); ok(g.level === 8 && g.exp === 0, 'levels 1 -> 8 cost 19,600 points in all', g);
  GB.addGuildPoints(g, 999999, t + D); ok(g.level === 8 && g.exp === 999999, 'during the 120-day wait the guild stays at 8 and every point stays in the pool (for research)');
  GB.addGuildPoints(g, 1, t + 121 * D); ok(g.level === 9 && g.exp === 1000000 - 5600, 'after the wait the level takes only its 5,600 points; the rest stays');
  GB.addGuildPoints(g, 1, t + 302 * D); ok(g.level === 10 && g.exp === 1000001 - 5600 - 6300, 'level 10 after 180 more days (6,300 points); points above the max are kept, never reset to 0', g.exp); }

// 2. level 10 keeps earning, up to 2 x the 9 -> 10 cost
ok(GB.GUILD_POINTS_MAX === 2 * 6300 && GB.guildPointsMax(10) === 12600 && GB.guildPointsMax(9) === 0, 'level-10 guild points max = 2 x the level 9 -> 10 cost = 12,600 (no max below 10)');
// v1513 (coordinator 9 Dec): the level-10 max = the cost of the MOST expensive next research level the guild can start (Technology + Bloodbanner), never below 12,600 - it never blocks research
{ const lvAll = n => Object.fromEntries(Object.keys(GB.RESEARCH.technology).map(id => [id, n])), lvAllB = n => Object.fromEntries(Object.keys(GB.RESEARCH.bloodbanner).map(id => [id, n]));
  const g = { level: 10, exp: 0, buildings: { technology: { level: 10, x: 1, y: 1 }, bloodbanner: { level: 10, x: 2, y: 2 } }, research: { technology: { lv: lvAll(7) }, bloodbanner: { lv: lvAllB(7) } } };
  ok(GB.guildNextResearchCost(g) === 320000 && GB.guildPointsMax(g) === 320000, 'level 10, all lines at 7: the max = the next research level (8) = 320,000', GB.guildPointsMax(g));
  g.research.technology.lv = lvAll(9); ok(GB.guildPointsMax(g) === 500000, 'Technology at 9, Bloodbanner at 7: the max = the most expensive next level (Tech 10 = 500,000)', GB.guildPointsMax(g));
  g.research.technology.lv.academy = 0; ok(GB.guildPointsMax(g) === 500000, 'a cheap line (academy at 0) does not pull the max down - research 10 stays reachable', GB.guildPointsMax(g));
  g.research.technology = { lv: lvAll(0) }; g.research.bloodbanner = { lv: lvAllB(0) }; ok(GB.guildPointsMax(g) === 12600, 'everything at 0 (next = 5,000): the max never drops below 12,600', GB.guildPointsMax(g));
  g.research.technology = { lv: lvAll(1), run: { line: 'academy', to: 2, endsAt: 9e15 } }; g.research.bloodbanner = { lv: lvAllB(1) }; ok(GB.guildPointsMax(g) === 45000, 'a running line counts from the level after it (academy 2 running -> 3 = 45,000)', GB.guildPointsMax(g));
  g.research.technology = { lv: lvAll(10) }; g.research.bloodbanner = { lv: lvAllB(10) }; ok(GB.guildNextResearchCost(g) === 0 && GB.guildPointsMax(g) === 12600, 'nothing left to research: the max stays 12,600');
  const g2 = { level: 10, exp: 0, buildings: { technology: { level: 8, x: 1, y: 1 } }, research: { technology: { lv: lvAll(8) } } };
  ok(GB.guildPointsMax(g2) === 12600, 'lines at the top level of the building cannot start: they do not count (Tech Lv8, all at 8 -> 12,600)');
  g2.buildings.technology.level = 9; ok(GB.guildPointsMax(g2) === 405000, 'the building levels up: research 9 opens, the max = 405,000');
  const g3 = { level: 10, exp: 404900, buildings: g2.buildings, research: g2.research }; ok(GB.addGuildPoints(g3, 250, 1) === 100 && g3.exp === 405000, 'the pool fills up to exactly the next research cost');
  ok(GB.researchStart(g3, 'technology', 'academy', 1).ok && g3.exp === 0, 'so that research can always be paid at level 10');
  ok(GB.guildPointsMax(9) === 0 && GB.guildPointsMax({ level: 9, buildings: g2.buildings, research: g2.research }) === 0, 'below level 10 there is still no max'); }
{ const g = { level: 10, exp: 0 }, t = 1;
  ok(GB.addGuildPoints(g, 250, t) === 250 && g.exp === 250 && g.level === 10, 'level 10: a raid kill / contribution still adds guild points');
  g.exp = 12500; ok(GB.addGuildPoints(g, 250, t) === 100 && g.exp === 12600, 'the pool fills to 12,600 and the rest is turned away');
  ok(GB.addGuildPoints(g, 250, t) === 0 && g.exp === 12600, 'a full pool takes nothing more');
  g.buildings = { technology: { level: 2, x: 50, y: 50 }, embassy: { level: 2, x: 50, y: 50 } };
  const r = GB.researchStart(g, 'technology', 'academy', t); ok(r.ok && g.exp === 7600, 'research spends from it at level 10', r);
  ok(GB.addGuildPoints(g, 250, t) === 250 && g.exp === 7850, 'then points come in again');
  ok(GB.researchView(g, 'technology', 'x', t).pointsMax === 20000, 'the research view carries the max (academy 1 running -> level 2 = 20,000, the most expensive next level)', GB.researchView(g, 'technology', 'x', t).pointsMax); }
ok(!/if\(\(gg\.level\|\|1\)>=GMAXLVL\) gg\.exp=0;/.test(srv) && !/Your guild is at max level\./.test(srv.slice(srv.indexOf("p==='/api/guild/contribute'"), srv.indexOf("p==='/api/guild/raid/assault'"))),
  'server: no reset to 0 at level 10 and no "max level" refusal on contribute');
ok(/GUILD_BLD\.addGuildPoints\(gg,o\.exp,Date\.now\(\)\)/.test(srv) && /GUILD_BLD\.addGuildPoints\(gg,250,Date\.now\(\)\)/.test(srv) && !/addGuildPoints\(next,base\.guildExp/.test(srv),
  'contributions and the raid kill add through addGuildPoints; a Skyfall season place adds none (v1546, Phil 16 Dec: "remove the guild exp")');
ok(/Your guild points are full\. Spend some on research first\./.test(srv) && /\["guild_points_full","Your guild points are full\. Spend some on research first\."\]/.test(fs.readFileSync(path.join(root, 'server/error-codes.js'), 'utf8')),
  'a full level-10 pool refuses the contribution with a translatable text (err.guild_points_full)');
ok(/expMax:GUILD_BLD\.guildPointsMax\(g\)/.test(srv) && /GUILD_BLD\.guildPointsMax\(gg\) && \(\+gg\.exp\|\|0\)>=GUILD_BLD\.guildPointsMax\(gg\)/.test(srv) && /function guildPtsMax\(\)/.test(html) && /guildPtsTxt\(\)/.test(html.slice(html.indexOf('function renderGuildContribute'))), 'the guild screen shows level 10 as N / the max (next research cost, min 12,600); contribute checks the same max');
ok(!/function doContributeOffer\(slot\)\{ const o=\(GS\.contrib\|\|\[\]\)\[slot\]; if\(!o\|\|guildMaxed\(\)/.test(html), 'the page lets a level-10 guild contribute');

// 3. build points on EVERY guild building pay 1 guild point per 100
ok(GB.BUILD_POINTS_PER_GUILD_POINT === 100, '1 guild point per 100 build points');
for (const kind of Object.keys(GB.KINDS)) {
  const g = { level: 8, exp: 0, buildings: { embassy: { level: 3, x: 50, y: 50 } } }; g.buildings[kind] = Object.assign(g.buildings[kind] || {}, { level: 1, x: 50, y: 50, build: 0 });
  if (kind === 'embassy') g.embassyGarrison = [{ power: 250000, arriveAt: 0 }]; else g.bldGarrison = { [kind]: [{ power: 250000, arriveAt: 0 }] };
  const earned = GB.accrueKind(g, kind, 4 * H1);   // 250 build points an hour x 4 h = 1,000 build points -> 10 guild points
  ok(earned === 1000 && g.exp === 10, kind + ': 1,000 build points earned -> +10 guild points', { earned, exp: g.exp });
}
{ const g = { level: 8, exp: 0, buildings: { embassy: { level: 2, x: 50, y: 50 }, quarry: { level: 1, x: 50, y: 50, build: 0 } }, bldGarrison: { quarry: [{ power: 1000000, arriveAt: 0 }] } };
  GB.accrueKind(g, 'quarry', 100 * H1); ok(g.buildings.quarry.level === 2 && g.exp === 1000, 'build points that level a small building up by themselves still pay (100,000 -> 1,000 points; Quarry Lv2)', { lv: g.buildings.quarry.level, exp: g.exp }); }
{ const g = { level: 8, exp: 0, buildings: { embassy: { level: 1, x: 50, y: 50 } }, embassyGarrison: [{ power: 1000, arriveAt: 0 }] };   // 1 build point an hour
  for (let h = 1; h <= 99; h++) GB.accrueKind(g, 'embassy', h * H1); ok(g.exp === 0 && g.buildPtsFrac === 99, 'the remainder carries: 99 build points -> 0 yet');
  GB.accrueKind(g, 'embassy', 100 * H1); ok(g.exp === 1 && g.buildPtsFrac === 0, 'the 100th build point pays 1 guild point'); }
{ const g = { level: 10, exp: 12600, buildings: { embassy: { level: 1, x: 50, y: 50 } }, embassyGarrison: [{ power: 100000, arriveAt: 0 }] };
  GB.accrueKind(g, 'embassy', 10 * H1); ok(g.buildings.embassy.build === 1000 && g.exp === 12600, 'a full level-10 pool: the building still gets its build points, the guild takes no more points'); }
{ const g = { level: 7, exp: 4899, buildings: { embassy: { level: 1, x: 50, y: 50 } }, embassyGarrison: [{ power: 100000, arriveAt: 0 }] };
  GB.accrueKind(g, 'embassy', H1); ok(g.level === 8, 'build-point guild points level the guild too'); }

// 4. the pace model: research achievable; all three at once needs constant contributing
const T = PACE.table(), R = T.runs;
console.log(T.rows.map(r => '      ' + r).join('\n'));
const lv = R.both.levelDay; ok(lv[8] <= 2 && lv[9] === 121 && lv[10] === 301, 'typical active guild: Lv8 day 1, Lv9 day 121, Lv10 day 301 - the waits are the brake, not points', lv);
for (const k of ['technology', 'bloodbanner']) { const run = k === 'technology' ? R.techAlone : R.bannerAlone;
  for (let n = 1; n <= 7; n++) ok(run.tier[k][n] != null && run.tier[k][n] <= [0, 4, 17, 40, 71, 118, 184, 270][n] + 3, k + ' alone: all 5 lines at level ' + n + ' within days of the building allowing it (day ' + run.tier[k][n] + ')'); }
for (const k of ['technology', 'bloodbanner']) for (let n = 1; n <= 10; n++) ok(R.bothNoMax.tier[k][n] != null && R.bothNoMax.tier[k][n] <= R.techAlone.tier.technology[Math.min(n, 9)] + (n === 10 ? 200 : 15),
  'all three at full effort (10 x 10 a day) keeps pace (no level-10 max): ' + k + ' level ' + n + ' day ' + R.bothNoMax.tier[k][n]);
ok(R.halfAloneNoMax.tier.technology[10] <= R.bothNoMax.tier.technology[10] + 5, 'half effort is still enough for one building alone (Tech level 10 day ' + R.halfAloneNoMax.tier.technology[10] + ')');
ok(R.halfBothNoMax.tier.technology[8] - R.bothNoMax.tier.technology[8] > 100 && R.halfBothNoMax.tier.bloodbanner[8] - R.bothNoMax.tier.bloodbanner[8] > 100,
  'all three at half effort falls months behind: constant contributing is needed for all three');
{ const e = R.bothNoMax.earned, share = e.build / (e.contrib + e.raid + e.build); ok(share > 0.02 && share < 0.1, 'build points are a real but small share of the income at 1:100 (' + (100 * share).toFixed(1) + ' %) - contributing stays the main source'); }
ok(Object.keys(R.both.blocked).length === 0, 'with the next-research max, nothing is BLOCKED when all three are worked', R.both.blocked);
for (const [run, k] of [[R.techAlone, 'technology'], [R.bannerAlone, 'bloodbanner']]) ok(Object.keys(run.blocked).length === 0 && run.tier[k][10] != null, 'a guild that researches only ' + k + ' reaches research level 10 (day ' + run.tier[k][10] + ') - the max never blocks it', run.blocked);
for (const k of ['technology', 'bloodbanner']) for (let n = 8; n <= 10; n++) ok(R.both.tier[k][n] != null && R.both.tier[k][n] <= 900, 'all three at full effort: ' + k + ' research level ' + n + ' reachable after guild level 10 (day ' + R.both.tier[k][n] + ')', R.both.tier[k]);

console.log('\ntest_guild_points_1513: ' + P + ' passed, 0 failed');
