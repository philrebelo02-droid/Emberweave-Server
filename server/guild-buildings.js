'use strict';
/* v1510 Guild buildings on the World Map (Phil 7 Dec 2026):
   "The embassy is a physical structure people will build" / "Embassy plus 5 smaller ones. The small ones cannot surpass the embassy level" /
   "Embassy cannot surpass guild level" / guild area "16 squares out, +2 per Embassy level" (a diamond: tips N/S/E/W joined diagonally) /
   "All of these ... are placed on the map by an officer" / "Embassy shouldn't open until guild is level 4. And the embassy starts level 1" /
   the Embassy takes ONE square and builds upwards (10 looks; capped at the guild level).
   Pure rules only: server.js owns the guild, the permission check and the World Map blocking. Squares are realm grid cells. */
const LOC = require('./world-location.js');
const GEO = LOC.GEO;

const OPEN_GUILD_LEVEL = 4;
const AREA_BASE = 16, AREA_PER_LEVEL = 2, MAX_LEVEL = 10;
const KINDS = Object.freeze({
  embassy:    { name: 'Embassy',          art: 'embassy' },
  technology: { name: 'Technology', art: 'guild-technology' },
  bloodbanner:{ name: 'Bloodbanner', art: 'bloodbanner-hall' },
  infirmary:  { name: 'Infirmary',  art: 'guild-infirmary' },
  quarry:     { name: 'Quarry',     art: 'guild-quarry' },
  storehouse: { name: 'Storehouse', art: 'guild-storehouse' },
});
const SMALL = Object.freeze(Object.keys(KINDS).filter(k => k !== 'embassy'));

function radius(level) { return AREA_BASE + AREA_PER_LEVEL * (Math.max(1, Math.min(MAX_LEVEL, level | 0)) - 1); }
function cellOf(x, y) { return { cx: GEO.anchorX(x), cy: GEO.anchorY(y) }; }
function dist(a, b) { const p = cellOf(a.x, a.y), q = cellOf(b.x, b.y); return Math.abs(p.cx - q.cx) + Math.abs(p.cy - q.cy); }
function inArea(emb, x, y) { return !!emb && dist(emb, { x, y }) <= radius(emb.level); }
function norm(g) { if (!g.buildings || typeof g.buildings !== 'object') g.buildings = {}; for (const k of Object.keys(g.buildings)) if (!KINDS[k]) delete g.buildings[k]; return g.buildings; }
/* Phil 8 Dec 13:40: "the embassy seems large so instead go ahead and make it take up 3x3 space" -> the Embassy holds the 3x3 squares
   around its centre square; the small buildings hold one square. */
/* Phil 8 Dec 15:10 (bigger squares, 600 grid): "If you make it like this we can make the embassy 1 x 1 tile with the bases in the tile"
   -> every guild building holds one square again. */
function cellsOf(kind, x, y) { return LOC.footprint(x, y); }
function keysAt(kind, x, y) { return cellsOf(kind, x, y).map(c => c[0] + ',' + c[1]); }
function keysOf(b, kind) { return keysAt(kind, b.x, b.y); }
function open(kind, x, y) { return cellsOf(kind, x, y).every(([cx, cy]) => LOC.REALM.isOpen(cx, cy) && !LOC.coreCell(cx, cy)); }

/* Can guild `g` (level gLevel) put `kind` at (x, y)? blocked = taken cell keys (castles, mines, other buildings); others = the
   other guilds' Embassies. Returns null when allowed, else a short reason code. */
function whyNot(g, gLevel, kind, x, y, blocked, others) {
  if (!KINDS[kind]) return 'kind';
  if ((gLevel | 0) < OPEN_GUILD_LEVEL) return 'guild-level';
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100 || !open(kind, x, y)) return 'square';
  const b = norm(g), own = b[kind];
  { const mineNow = new Set(own ? keysOf(own, kind) : []);   // moving: the building's own squares do not block it
    if (keysAt(kind, x, y).some(k => blocked && blocked.has(k) && !mineNow.has(k))) return 'taken'; }
  if (kind === 'embassy') {
    const lv = own ? own.level : 1;
    for (const e of others || []) if (dist(e, { x, y }) <= radius(e.level) + radius(lv)) return 'overlap';
    for (const k of SMALL) if (b[k] && !inArea({ x, y, level: lv }, b[k].x, b[k].y)) return 'strands';
    return null;
  }
  if (!b.embassy) return 'embassy-first';
  if (!inArea(b.embassy, x, y)) return 'outside';
  return null;
}
function place(g, kind, x, y, by, now) {
  const b = norm(g), s = LOC.snap(x, y), cur = b[kind];
  b[kind] = Object.assign({}, cur || {}, { x: s.x, y: s.y, level: cur ? cur.level : 1, by, at: now });   // moving keeps build points, upgrade time
  return b[kind];
}
/* cell keys every guild building holds (so castles, teleports and other buildings keep off them) */
function blockedKeys(guilds) {
  const out = new Set();
  for (const g of Object.values(guilds || {})) if (g && g.buildings) for (const [kind, b] of Object.entries(g.buildings)) if (b && KINDS[kind]) for (const k of keysOf(b, kind)) out.add(k);
  return out;
}
/* what the World Map draws: every placed building with its guild, and each Embassy's area */
function mapView(guilds) {
  const out = [];
  for (const g of Object.values(guilds || {})) {
    if (!g || !g.buildings) continue;
    for (const [kind, b] of Object.entries(g.buildings)) if (b && KINDS[kind])
      out.push({ gid: g.id, guild: g.name, kind, x: b.x, y: b.y, level: b.level | 0 || 1, art: KINDS[kind].art, r: kind === 'embassy' ? radius(b.level) : 0 });
  }
  return out;
}
/* Quarry (Phil 8 Dec 2026): "increase guild members mining speed per upgrade, starting with 4% at level 1 and 4% more per upgrade" /
   "it has an open mines that open up special mines specific to guilds. When mines it gives all 4 materials in abundance" /
   "This is pressable every 24 hours minus 1 hour per level of the quarry".
   Claude's calls (told to Phil): the speed counts at mines inside the guild sanctuary (Phil 7 Dec: guild buffs only work inside it);
   Phil 12:20: "every level ... So the first level spawns 10 mines over the time of 2 hours. So like 3 or 4 at first, then the other 6 trickle
   in. Every level spawns 2 more mines" -> 10 mines at Quarry Lv1, +2 a level; 4 open at once (a third, rounded up), the rest trickle in evenly
   over 2 hours. Claude's calls: the mines stand inside the sanctuary, level 3 + Quarry level (max 10), open 8 hours from the press or until
   emptied; a guild mine holds 3 hauls like a field mine and every haul pays all four materials. */
const QUARRY_SPEED_PCT = 4, OPEN_MINES_BASE_H = 24, GUILD_MINE_MS = 8 * 3600000, GUILD_MINE_HAULS = 3, TRICKLE_MS = 2 * 3600000;
function guildMineCount(level) { return 10 + 2 * (Math.max(1, level | 0) - 1); }
function firstWave(n) { return Math.ceil(n / 3); }
const MINE_RES = ['iron', 'crystal', 'silver', 'coal'];
function quarryLevel(g) { const b = g && g.buildings; if (!b || !b.quarry || !b.embassy) return 0;
  return Math.max(1, Math.min(b.embassy.level | 0 || 1, b.quarry.level | 0 || 1)); }
/* % off the gather time for a member of g mining at (x, y) */
function quarrySpeedPct(g, x, y) { const lv = quarryLevel(g); return lv && inArea(g.buildings.embassy, x, y) ? QUARRY_SPEED_PCT * lv : 0; }
function openMinesCooldownMs(level) { return Math.max(1, OPEN_MINES_BASE_H - (level | 0)) * 3600000; }
function guildMineLevel(level) { return Math.min(10, 3 + (level | 0)); }
function openMinesReadyAt(g) { const lv = quarryLevel(g), at = g && g.quarryOpenedAt; return lv && at ? at + openMinesCooldownMs(lv) : 0; }
/* the guild's open guild mines (empty ones left out unless all=true) */
function guildMines(g, now, all) { const m = g && g.guildMines; if (!m || !(now < m.until) || !Array.isArray(m.nodes)) return [];
  return m.nodes.filter(n => all || (!(n.openAt > now) && ((m.used && m.used[n.id]) | 0) < n.total)); }
function guildMineLeft(g, node, now) { const m = g && g.guildMines; if (!m || !(now < m.until) || node.openAt > now) return 0; return Math.max(0, node.total - ((m.used && m.used[node.id]) | 0)); }
function guildMineById(guilds, id, now) { const p = /^gm_(.+)_[0-9a-z]+_\d+$/.exec(String(id || '')); if (!p) return null;
  const g = guilds && guilds[p[1]]; if (!g) return null; return guildMines(g, now, true).find(n => n.id === id) || null; }
/* press Open Mines: returns {ok, nodes} or {code}. blocked = taken cell keys; haulBase(level) = a field mine's haul; rnd() in [0,1) */
function openMines(g, blocked, now, haulBase, rnd) {
  const lv = quarryLevel(g); if (!lv) return { code: 'no-quarry' }; const want = guildMineCount(lv), first = firstWave(want);
  const ready = openMinesReadyAt(g); if (ready && now < ready) return { code: 'cooldown', readyAt: ready };
  const emb = g.buildings.embassy, c = cellOf(emb.x, emb.y), r = radius(emb.level), level = guildMineLevel(lv);
  const spots = []; for (let dy = -r + 2; dy <= r - 1; dy++) for (let dx = -r + 2; dx <= r - 1; dx++) if (Math.abs(dx) + Math.abs(dy) <= r - 2 && Math.abs(dx) + Math.abs(dy) >= 3) spots.push([c.cx + dx, c.cy + dy]);
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const taken = new Set(blocked || []), nodes = [];
  for (const [gx, gy] of spots) { if (nodes.length >= want) break;
    const cells = GEO.mineCellsAt(gx, gy), keys = cells.map(q => q[0] + ',' + q[1]);
    if (!cells.every(([cx, cy]) => LOC.REALM.isOpen(cx, cy) && !LOC.coreCell(cx, cy)) || keys.some(k => taken.has(k))) continue;
    for (const [cx, cy] of cells) for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) taken.add((cx + ox) + ',' + (cy + oy));   // a free square between two guild mines
    nodes.push({ id: 'gm_' + g.id + '_' + now.toString(36) + '_' + nodes.length, res: 'all', guild: g.id, level, gx, gy, x: GEO.mineX(gx), y: GEO.mineY(gy),
      total: haulBase(level) * GUILD_MINE_HAULS, until: now + GUILD_MINE_MS,
      openAt: nodes.length < first ? now : now + Math.round(TRICKLE_MS * (nodes.length - first + 1) / (want - first)) }); }
  if (!nodes.length) return { code: 'no-room' };
  g.guildMines = { at: now, until: now + GUILD_MINE_MS, nodes, used: {} }; g.quarryOpenedAt = now;
  return { ok: true, nodes };
}
/* Phil 8 Dec 12:25: "These mines give diplomatic credentials, they are required for upgrading the embassy, along with guild points".
   Claude's call: a won haul at a guild mine adds credentials = the mine's level to the guild's pool. */
function credentialsFor(mineLevel) { return Math.max(1, Math.min(10, mineLevel | 0)); }
/* Embassy upgrades (Phil 8 Dec): "Upgrading to level 10 embassy should take almost 2 years so do the math" / "I want basically level 8 embassy
   to take a year, level 10 should be about 2 years" / "Sorry no guild points for embassy. Only credentials and build points" /
   "The total power of the lines garrisoning brings the embassy build points up" / "there should be a cooldown after an upgrade ...
   The cooldown shouldn't be the reason that holds you back though. The credentials and points should be".
   Claude's math (told to Phil): step days 14/21/30/45/65/85/105 (Lv8 at 365 days) then 160/175 (Lv10 at 700 days).
   Build points: every garrisoned line adds its power / 1000 build points an hour. Cost = a full-ish Embassy garrison (75% of the
   8 + 1-a-level slots) at a growing average line power over the step: 100k at Lv1, 115k, 130k, 150k, 175k, 200k, 230k, 265k, 300k at Lv9
   (Phil 8 Dec: "Right now soul eater is like 200k power or more" - a top line today; the average guild line grows over the 2 years).
   Credentials: the guild mines a day at that Quarry level x 3 hauls x the mine's level x 80% worked, over the step.
   Wait after an upgrade = 40% of the step (never the thing that holds a guild back). */
const BUILD_PER_POWER_HOUR = 1 / 1000;
const EMBASSY_UP = Object.freeze({ //  to level: [build points, credentials, wait days after the last upgrade]
  2: [200000, 1400, 6], 3: [390000, 3300, 8], 4: [700000, 6900, 12], 5: [1340000, 14500, 18], 6: [2460000, 28300, 26],
  7: [3980000, 49000, 34], 8: [6090000, 78200, 42], 9: [11450000, 138200, 64], 10: [15120000, 174700, 70] });
function embassyUpgrade(g, gLevel, now) {   // what the next Embassy level costs and whether it can be bought now
  const e = g && g.buildings && g.buildings.embassy; if (!e) return { code: 'no-embassy' };
  const to = (e.level | 0 || 1) + 1, row = EMBASSY_UP[to]; if (!row) return { code: 'max', level: e.level };
  const readyAt = (+e.upAt || 0) + row[2] * 864e5, need = { build: row[0], credentials: row[1], to, readyAt, waitDays: row[2] };
  if (to > (gLevel | 0)) return { ...need, code: 'guild-level' };
  if (now < readyAt) return { ...need, code: 'wait' };
  if ((e.build | 0) < row[0]) return { ...need, code: 'build' };
  if ((g.credentials | 0) < row[1]) return { ...need, code: 'credentials' };
  return { ...need, ok: true };
}
/* EMBASSY GARRISON + BUILD POINTS (Phil 8 Dec 2026): "Garrison the level 1 embassy. It can hold 8 at level 1, and 1 more per level" /
   "The total power of the lines garrisoning brings the embassy build points up" -> every line guarding the Embassy adds
   floor(power / 1000) build points an hour from the moment it arrives. Counted lazily from timestamps (no timer per line):
   accrue(g, now) settles every line up to now. A line = { marchId, uid, name, heroIds, power, arriveAt, lastAt }. */
const GARRISON_BASE = 8;
function garrisonCap(level) { return GARRISON_BASE + (Math.max(1, Math.min(MAX_LEVEL, level | 0 || 1)) - 1); }
function garrison(g) { if (!Array.isArray(g.embassyGarrison)) g.embassyGarrison = []; return g.embassyGarrison; }
function lineRate(line) { return Math.floor((+line.power || 0) * BUILD_PER_POWER_HOUR); }
function accrue(g, now) {
  const e = g && g.buildings && g.buildings.embassy; if (!e) return 0;
  let add = +e.buildFrac || 0;
  for (const l of garrison(g)) { const from = Math.max(+l.arriveAt || 0, +l.lastAt || 0);
    if (now > from) { add += lineRate(l) * (now - from) / 3600000; l.lastAt = now; } }
  const whole = Math.floor(add + 1e-9); e.build = (e.build | 0) + whole; e.buildFrac = Math.max(0, add - whole); return whole;
}
function buildRate(g, now) { let r = 0; for (const l of garrison(g)) if (now >= (+l.arriveAt || 0)) r += lineRate(l); return r; }
/* what the Guild Hall Embassy tab shows (Phil 8 Dec: "fix ingame embassy tab to show everything we put in") */
function embassyView(g, gLevel, now, meId) {
  const b = norm(g), e = b.embassy;
  const kinds = Object.keys(KINDS).map(k => { const x = b[k]; return { kind: k, name: KINDS[k].name, art: KINDS[k].art, placed: !!x,
    level: x ? (x.level | 0 || 1) : 0, x: x ? x.x : null, y: x ? x.y : null }; });
  const out = { buildings: kinds, credentials: g.credentials | 0, openLevel: OPEN_GUILD_LEVEL };
  if (!e) return out;
  const lv = e.level | 0 || 1, lines = garrison(g);
  out.embassy = { level: lv, maxLevel: Math.min(MAX_LEVEL, gLevel | 0), radius: radius(lv), nextRadius: lv < MAX_LEVEL ? radius(lv + 1) : 0,
    build: e.build | 0, ratePerHour: buildRate(g, now), cap: garrisonCap(lv), used: lines.length,
    lines: lines.map(l => ({ marchId: l.marchId, name: l.name, power: l.power | 0, perHour: lineRate(l), arrived: now >= (+l.arriveAt || 0), arriveAt: +l.arriveAt || 0, mine: l.uid === meId })),
    upgrade: embassyUpgrade(g, gLevel, now) };
  return out;
}
function guildMineKeys(guilds, now) { const out = new Set();
  for (const g of Object.values(guilds || {})) for (const n of guildMines(g, now, true)) for (const k of GEO.mineCellsAt(n.gx, n.gy)) out.add(k[0] + ',' + k[1]);
  return out; }
module.exports = { GARRISON_BASE, garrisonCap, garrison, lineRate, accrue, buildRate, embassyView, cellsOf, keysAt, BUILD_PER_POWER_HOUR, EMBASSY_UP, embassyUpgrade, credentialsFor, guildMineCount, firstWave, TRICKLE_MS, OPEN_GUILD_LEVEL, QUARRY_SPEED_PCT, GUILD_MINE_MS, GUILD_MINE_HAULS, MINE_RES, quarryLevel, quarrySpeedPct, openMinesCooldownMs, guildMineLevel, openMinesReadyAt, guildMines, guildMineLeft, guildMineById, openMines, guildMineKeys, AREA_BASE, AREA_PER_LEVEL, MAX_LEVEL, KINDS, SMALL, radius, dist, inArea, norm, whyNot, place, blockedKeys, mapView, cellOf };
