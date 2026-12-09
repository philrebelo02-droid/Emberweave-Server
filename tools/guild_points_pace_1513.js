'use strict';
/* v1513 GUILD POINTS PACE MODEL (Phil 9 Dec 2026: guild level costs -30 %, time is the brake; Technology + Bloodbanner research must be
   achievable; all three at once needs constant contributing; 1 guild point per 100 build points; level 10 keeps earning up to 2 x the 9->10 cost).
   Uses the REAL rules from server/guild-buildings.js (guildLevelCost, waits, addGuildPoints with the level-10 max, research cost/time, creditBuildPoints).
   Level-10 max (coordinator 9 Dec): the cost of the MOST expensive next research level the guild can start, never below 12,600 (GB.guildPointsMax(g)).
   Typical active guild (Ember's GUILD EXP PACE 09DEC2026 report): 20 members, 10 of them contribute 10 times a day (offers: gold/minerals/diamonds
   at guild Lv1-3, then minerals/diamonds half and half, x Envoy's Favor 1 + 0.05 x level), the raid boss dies once a day (+250), the same 10 help
   each running research once a day (1 h each). Build points: 2 guard lines per active member (20 lines), average line power 100k at the start
   growing to 300k at day 700 (the Embassy table's own assumption), power/1000 build points an hour per line.
   Buildings: the Embassy follows its designed pace (Lv2 day 14 ... Lv8 day 365, Lv10 day 700, never above the guild level); the Technology and
   Bloodbanner keep up with it (they need half the Embassy's build points).
   Usage: node tools/guild_points_pace_1513.js            (prints the tables)  |  require(...).simulate({...}) from tests. */
const path = require('path');
const GB = require(path.join(__dirname, '..', 'server', 'guild-buildings.js'));
const H = 3600000, D = 864e5;
const EMB_STEP_DAYS = [14, 21, 30, 45, 65, 85, 105, 160, 175];   // to Lv2..Lv10 (EMBASSY_UP comment: Lv8 at 365 days, Lv10 at 700)
const OFFER = { gold: 100, res: 150, gems: 250 };

function expPerContribution(L) { const kinds = L <= 3 ? ['gold', 'res', 'gems'] : ['res', 'gems'];
  return kinds.reduce((a, k) => a + Math.round(OFFER[k] * (1 + L * 0.05)), 0) / kinds.length; }

/* opts: { days, research: ['technology','bloodbanner'] (which buildings research), contributors, contribPerDay, helpers, raid, lines, build (true/false),
          noMax (true = model without the level-10 max) } */
function simulate(opts = {}) {
  const o = Object.assign({ days: 1100, research: ['technology', 'bloodbanner'], contributors: 10, contribPerDay: 10, helpers: 10, raid: true, lines: 20, build: true, noMax: false }, opts);
  const t0 = Date.UTC(2027, 0, 1);
  const g = { id: 'pace', level: 1, exp: 0, buildings: {}, log: [] };
  const lvDay = { 1: 0 }, tier = {}, blocked = {}, spent = {}, earned = { contrib: 0, raid: 0, build: 0, lost: 0 };
  for (const k of o.research) { tier[k] = {}; spent[k] = 0; }
  let embLv = 0, embNext = 0, buildCarry = 0;
  const add = (pts, now, src) => { const before = g.exp; let got;
    if (o.noMax) { g.exp += pts; GB.guildLevelUp(g, now); got = pts; } else got = GB.addGuildPoints(g, pts, now);
    earned[src] += got; earned.lost += pts - got; return before; };
  for (let h = 0; h < o.days * 24; h++) {
    const now = t0 + h * H, day = h / 24;
    // buildings: the Embassy opens at guild Lv4, then levels on its designed pace, never above the guild level
    if (!embLv && g.level >= GB.OPEN_GUILD_LEVEL) { embLv = 1; embNext = day + EMB_STEP_DAYS[0]; }
    if (embLv && embLv < 10 && day >= embNext && embLv + 1 <= g.level) { embLv++; embNext = day + (EMB_STEP_DAYS[embLv - 1] || 1e9); }
    if (embLv) for (const k of ['embassy', 'technology', 'bloodbanner']) g.buildings[k] = Object.assign(g.buildings[k] || { x: 50, y: 50 }, { level: embLv });
    // income: contributions spread over the day, raid kill at the day's first hour, build points every hour
    add(o.contributors * o.contribPerDay * expPerContribution(g.level) / 24, now, 'contrib');
    if (o.raid && h % 24 === 0) add(250, now, 'raid');
    if (o.build && embLv) { const power = 100000 + 200000 * Math.min(1, day / 700), bp = o.lines * power / 1000;
      buildCarry += bp; const pts = Math.floor(buildCarry / GB.BUILD_POINTS_PER_GUILD_POINT); buildCarry -= pts * GB.BUILD_POINTS_PER_GUILD_POINT;
      if (pts) add(pts, now, 'build'); }
    for (let L = 2; L <= 10; L++) if (lvDay[L] == null && g.level >= L) lvDay[L] = day;
    // research: settle, help once a day per helper (10 h/day off), then start the cheapest line the building allows
    GB.researchSettle(g, now);
    for (const k of o.research) {
      const r = g.research && g.research[k];
      if (r && r.run && h % 24 === 12) r.run.endsAt = Math.max(now, r.run.endsAt - o.helpers * GB.RESEARCH_HELP_MS);
      GB.researchSettle(g, now);
      if (r && r.run) continue;
      const cap = GB.researchCap(g, k); if (!cap) continue;
      const lv = (r && r.lv) || {}, lines = Object.keys(GB.RESEARCH[k]).map(id => ({ id, to: (lv[id] | 0) + 1 })).filter(x => x.to <= cap).sort((a, b) => a.to - b.to);
      if (!lines.length) continue;
      const pick = lines[0], cost = GB.researchCost(pick.to);
      if (!o.noMax && GB.guildPointsMax(g) && cost > GB.guildPointsMax(g) && g.exp < cost) blocked[k] = blocked[k] || { tier: pick.to, day: Math.floor(day), cost };
      const out = GB.researchStart(g, k, pick.id, now); if (out.ok) spent[k] += out.cost;
    }
    // a tier is done when all 5 lines reached it
    for (const k of o.research) { const lv = (g.research && g.research[k] && g.research[k].lv) || {};
      const min = Math.min(...Object.keys(GB.RESEARCH[k]).map(id => lv[id] | 0));
      for (let L = 1; L <= min; L++) if (tier[k][L] == null) tier[k][L] = Math.ceil(day); }
  }
  return { opts: o, levelDay: Object.fromEntries(Object.entries(lvDay).map(([k, v]) => [k, Math.ceil(v)])), tier, blocked, spent, earned, endPool: Math.floor(g.exp), endLevel: g.level };
}

function table() {
  const rows = [];
  const runs = { techAlone: simulate({ research: ['technology'] }), bannerAlone: simulate({ research: ['bloodbanner'] }), both: simulate({}),
    bothNoBuild: simulate({ build: false }), bothNoMax: simulate({ noMax: true }),
    halfAloneNoMax: simulate({ noMax: true, research: ['technology'], contribPerDay: 5 }), halfBothNoMax: simulate({ noMax: true, contribPerDay: 5 }) };
  const L = runs.both.levelDay;
  rows.push('Guild level reached (day):  ' + Object.entries(L).map(([k, v]) => 'L' + k + ' d' + v).join('  '));
  rows.push('Embassy / research tiers open: L2 d' + (L[4] + 14) + ' ... L8 ~d365, L10 ~d700 (designed Embassy pace)');
  rows.push('');
  rows.push('All 5 lines at research level N (day)  | Tech alone | Banner alone | All three: Tech | All three: Banner | All three, no Lv10 max: Tech / Banner | Half effort (5/day), no max: Tech alone | Half effort, all three: Tech / Banner');
  for (let n = 1; n <= 10; n++) {
    const c = (r, k) => r.tier[k] && r.tier[k][n] != null ? 'd' + r.tier[k][n] : (r.blocked[k] && n >= r.blocked[k].tier ? 'BLOCKED' : '-');
    rows.push('  level ' + String(n).padEnd(3) + ' | ' + [c(runs.techAlone, 'technology'), c(runs.bannerAlone, 'bloodbanner'), c(runs.both, 'technology'), c(runs.both, 'bloodbanner'),
      c(runs.bothNoMax, 'technology') + ' / ' + c(runs.bothNoMax, 'bloodbanner'), c(runs.halfAloneNoMax, 'technology'), c(runs.halfBothNoMax, 'technology') + ' / ' + c(runs.halfBothNoMax, 'bloodbanner')].join(' | '));
  }
  const e = runs.both.earned, eNo = runs.bothNoMax.earned;
  rows.push('');
  rows.push('Income over ' + runs.both.opts.days + ' days (all three): contributions ' + Math.round(e.contrib) + ', raid ' + e.raid + ', build points ' + e.build + ', turned away by the Lv10 max ' + Math.round(e.lost));
  rows.push('Without the Lv10 max: contributions ' + Math.round(eNo.contrib) + ', build ' + eNo.build + '. Build-point share ' + (100 * eNo.build / (eNo.contrib + eNo.raid + eNo.build)).toFixed(1) + '%');
  rows.push('"Alone" = the other building stands but is never researched: the max follows the most expensive next level, so its cheap lines never hold research back.');
  for (const [k, b] of Object.entries(runs.both.blocked)) rows.push('BLOCKED ' + k + ': research level ' + b.tier + ' costs ' + b.cost + ' > the level-10 max (most expensive next research cost, min ' + GB.GUILD_POINTS_MAX + ')' + ' (first hit day ' + b.day + ')');
  return { rows, runs };
}

if (require.main === module) console.log(table().rows.join('\n'));
module.exports = { simulate, table, expPerContribution, EMB_STEP_DAYS };
