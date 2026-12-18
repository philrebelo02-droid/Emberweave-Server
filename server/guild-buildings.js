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
function mapView(guilds, now) {
  const out = [];
  for (const g of Object.values(guilds || {})) {
    if (!g || !g.buildings) continue;
    for (const [kind, b] of Object.entries(g.buildings)) if (b && KINDS[kind])
      out.push({ gid: g.id, guild: g.name, kind, x: b.x, y: b.y, level: b.level | 0 || 1, art: KINDS[kind].art, r: kind === 'embassy' ? radius(b.level) : 0,
        ...(kind === 'embassy' ? { build: b.build | 0, bar: embassyBar(b.level), red: redNow(g, now || Date.now()), guards: garrison(g).length, cap: garrisonCap(b.level) } : {}) });   /* v1513: the map card's bar (red = damage) */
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
  /* Phil 8 Dec: 'The quarry mines randomly appear anywhere in the guild sanctuary area' / 'mines always sit on the intersection of tiles' / 'Check how the other mines work':
     like a field mine (world-mines.js), ANY tile corner whose 4 tiles lie inside the guild area can hold one - no edge margin, no ring kept clear round the Embassy */
  const inside = (cx, cy) => Math.abs(cx - c.cx) + Math.abs(cy - c.cy) <= r;
  const spots = []; for (let dy = -r; dy <= r + 1; dy++) for (let dx = -r; dx <= r + 1; dx++) { const gx = c.cx + dx, gy = c.cy + dy; if (GEO.mineCellsAt(gx, gy).every(([cx, cy]) => inside(cx, cy))) spots.push([gx, gy]); }
  for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
  const taken = new Set(blocked || []), nodes = [];
  for (const [gx, gy] of spots) { if (nodes.length >= want) break;
    const cells = GEO.mineCellsAt(gx, gy), keys = cells.map(q => q[0] + ',' + q[1]);
    if (!cells.every(([cx, cy]) => LOC.REALM.isOpen(cx, cy) && !LOC.coreCell(cx, cy)) || keys.some(k => taken.has(k))) continue;
    for (const k of keys) taken.add(k);   // like field mines: two mines never share a tile, no gap kept between them
    nodes.push({ id: 'gm_' + g.id + '_' + now.toString(36) + '_' + nodes.length, res: 'all', guild: g.id, level, gx, gy, cred: rnd() < CRED_CHANCE,   /* Phil 8 Dec: 'a 33% chance when they spawn' */ x: GEO.mineX(gx), y: GEO.mineY(gy),
      total: haulBase(level) * GUILD_MINE_HAULS, until: now + GUILD_MINE_MS,
      openAt: nodes.length < first ? now : now + Math.round(TRICKLE_MS * (nodes.length - first + 1) / (want - first)) }); }
  if (!nodes.length) return { code: 'no-room' };
  g.guildMines = { at: now, until: now + GUILD_MINE_MS, nodes, used: {} }; g.quarryOpenedAt = now;
  return { ok: true, nodes };
}
/* Phil 8 Dec 12:25: "These mines give diplomatic credentials, they are required for upgrading the embassy, along with guild points".
   Claude's call: a won haul at a guild mine adds credentials = the mine's level to the guild's pool. */
const CRED_CHANCE = 1 / 3;   /* Phil 8 Dec 2026: 'The mines won't always have a credential. It will be a 33% chance when they spawn' */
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
  /* Phil 8 Dec: only 1 guild mine in 3 carries credentials now, so every credential cost is a third of the old table (Lv8 ~1 year, Lv10 ~2 years kept) */
  /* Phil 9 Dec 'Reduce it by 30%': credentials x0.7 (rounded) */
  2: [200000, 350, 6], 3: [390000, 800, 8], 4: [700000, 1600, 12], 5: [1340000, 3400, 18], 6: [2460000, 6600, 26],
  7: [3980000, 11400, 34], 8: [6090000, 18300, 42], 9: [11450000, 32300, 64], 10: [15120000, 40700, 70] });
function embassyUpgrade(g, gLevel, now) {   // what the next Embassy level costs and whether it can be bought now
  const e = g && g.buildings && g.buildings.embassy; if (!e) return { code: 'no-embassy' };
  const to = (e.level | 0 || 1) + 1, row = EMBASSY_UP[to]; if (!row) return { code: 'max', level: e.level };
  const readyAt = (+e.upAt || 0) + row[2] * 864e5, need = { build: row[0], credentials: row[1], to, readyAt, waitDays: row[2] };
  if (to > (gLevel | 0)) return { ...need, code: 'guild-level' };
  if ((+e.red || 0) > 0) return { ...need, code: 'damaged', red: Math.ceil(+e.red) };   /* v1513: red damage is repaired before the next level */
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
function lineRate(line) { return Math.floor((+line.power || 0) * BUILD_PER_POWER_HOUR * (1 + Math.max(0, +line.boost || 0) / 100)); }   /* v1510: + the sender's War Shrine Garrison Hall */
function accrue(g, now) {
  const e = g && g.buildings && g.buildings.embassy; if (!e) return 0;
  let add = +e.buildFrac || 0;
  for (const l of garrison(g)) { const from = Math.max(+l.arriveAt || 0, +l.lastAt || 0);
    if (now > from) { add += lineRate(l) * (now - from) / 3600000; l.lastAt = now; } }
  let pts = (add - (+e.buildFrac || 0)) * (1 + researchPct(g, 'technology', 'guard') / 100);   /* v1510 Technology: Guard Building +4 % a level */
  creditBuildPoints(g, pts, now);   /* v1513 (Phil 9 Dec): 1 guild point per 100 build points PRODUCED - repair build points pay too (Claude's call: guards still build, the bar just mends first) */
  /* v1513 (Phil 9 Dec): "Red health on the building bar is built back 3x as fast as normal buildings" - guard points repair red first, 3 red a point */
  const red = +e.red || 0; if (red > 0 && pts > 0) { const rep = Math.min(red, pts * RED_REPAIR_MUL); pts -= rep / RED_REPAIR_MUL; e.red = red - rep > 1e-6 ? red - rep : 0; }
  add = (+e.buildFrac || 0) + pts;
  const whole = Math.floor(add + 1e-9); e.build = (e.build | 0) + whole; e.buildFrac = Math.max(0, add - whole); return whole;
}
/* v1513 EMBASSY ATTACKS (Phil 9 Dec 11:0x): "The embassies can be attacked, when they are attacked if they penetrate they take 1 credential per attack,
   also they do temporary damage equal to 10% of the troops hp that landed. The temporary damage is displayed as red. Red health on the building bar is
   built back 3x as fast as normal buildings. You recover the embassy by buildings it". Phil 11:2x: "The attackers guild gets the credentials added.
   Yes it can drop it a level, lowering the size of the embass".
   red = floor(10 % of the HP the attacker's surviving heroes still have); it sits on the Embassy bar (the next level's build points) as damage.
   Red past the bar drops the Embassy a level (never below 1) and the rest carries into the lower level's bar; at level 1 red stops at the bar.
   Build points already earned are kept; the lost level comes back by a normal upgrade. While any red is left the Embassy cannot upgrade. */
const ATTACK_CREDENTIALS = 1, RED_HP_PCT = 10, RED_REPAIR_MUL = 3;
function embassyBar(level) { const L = Math.max(1, Math.min(MAX_LEVEL, level | 0 || 1)); return EMBASSY_UP[Math.min(MAX_LEVEL, L + 1)][0]; }
function redFor(landedHp) { return Math.max(0, Math.floor((+landedHp || 0) * RED_HP_PCT / 100)); }
/* def = the defending guild, atk = the attacker's guild (or null). Settles build points first. Returns what the hit did. */
function embassyHit(def, atk, landedHp, now) {
  const e = def && def.buildings && def.buildings.embassy; if (!e) return null;
  accrue(def, now);
  const dmg = redFor(landedHp), from = e.level | 0 || 1; let r = (+e.red || 0) + dmg;
  while (r > embassyBar(e.level) && (e.level | 0 || 1) > 1) { r -= embassyBar(e.level); e.level = (e.level | 0 || 1) - 1; }
  r = Math.min(r, embassyBar(e.level)); e.red = r; if (e.level !== from) e.lostAt = now;
  const taken = Math.min(ATTACK_CREDENTIALS, Math.max(0, def.credentials | 0));
  def.credentials = Math.max(0, (def.credentials | 0) - taken); if (atk && atk !== def) atk.credentials = (atk.credentials | 0) + taken;
  return { red: dmg, redTotal: Math.ceil(r), bar: embassyBar(e.level), taken, levelFrom: from, level: e.level | 0 || 1, lost: from - (e.level | 0 || 1) };
}
/* red left at `now` without changing anything (the World Map reads this; the bar settles for real on the next guild read) */
function redNow(g, now) { const e = g && g.buildings && g.buildings.embassy; if (!e || !(+e.red > 0)) return 0;
  let pts = 0; for (const l of garrison(g)) { const from = Math.max(+l.arriveAt || 0, +l.lastAt || 0); if (now > from) pts += lineRate(l) * (now - from) / 3600000; }
  pts *= 1 + researchPct(g, 'technology', 'guard') / 100; return Math.max(0, Math.ceil(+e.red - pts * RED_REPAIR_MUL - 1e-6)); }
function buildRate(g, now) { let r = 0; for (const l of garrison(g)) if (now >= (+l.arriveAt || 0)) r += lineRate(l); return Math.floor(r * (1 + researchPct(g, 'technology', 'guard') / 100)); }
/* v1510 SMALL BUILDINGS level up like the Embassy (Claude for Phil, 8 Dec 22:00 "war shrin and embassy system needs to be implemented and working"):
   members send guard teams to a small building (always 8 teams, any level - Phil 9 Dec); team power earns THAT building build points (same
   power/1000 an hour); a level needs half the Embassy's build points for the same level and nothing else - no Diplomatic Credentials,
   no wait, no officer (Phil 9 Dec, v1510 final): it levels itself up the moment the points are in (smallAutoLevel), and never passes the
   Embassy's level. The Infirmary takes only teams whose heroes are all at full health (Phil 8 Dec:
   "Infirmary can only be built by full health troops"). Lines live in g.bldGarrison[kind] (the Embassy keeps g.embassyGarrison). */
const SMALL_GARRISON_BASE = 8;   /* Phil 9 Dec 2026: 'Small buildings can hold 8 people always no matter what level' */
function garrisonCapOf(kind, level) { const L = Math.max(1, Math.min(MAX_LEVEL, level | 0 || 1)); return kind === 'embassy' ? GARRISON_BASE + L - 1 : SMALL_GARRISON_BASE; }
function garrisonOf(g, kind) { if (!kind || kind === 'embassy') return garrison(g);
  if (!g.bldGarrison || typeof g.bldGarrison !== 'object' || Array.isArray(g.bldGarrison)) g.bldGarrison = {};
  for (const k of Object.keys(g.bldGarrison)) if (!KINDS[k] || k === 'embassy') delete g.bldGarrison[k];
  if (!Array.isArray(g.bldGarrison[kind])) g.bldGarrison[kind] = []; return g.bldGarrison[kind]; }
function setGarrisonOf(g, kind, list) { if (!kind || kind === 'embassy') g.embassyGarrison = list; else { garrisonOf(g, kind); g.bldGarrison[kind] = list; } }
function allLines(g) { const out = []; for (const k of Object.keys(KINDS)) for (const l of garrisonOf(g, k)) out.push({ kind: k, line: l }); return out; }
function accrueKind(g, kind, now) {
  if (kind === 'embassy') return accrue(g, now);
  const b = g && g.buildings && g.buildings[kind]; if (!b) return 0;
  let add = +b.buildFrac || 0;
  for (const l of garrisonOf(g, kind)) { const from = Math.max(+l.arriveAt || 0, +l.lastAt || 0);
    if (now > from) { add += lineRate(l) * (now - from) / 3600000; l.lastAt = now; } }
  const whole = Math.floor(add + 1e-9); b.build = (b.build | 0) + whole; b.buildFrac = Math.max(0, add - whole); creditBuildPoints(g, whole, now);   /* v1513: + guild points */
  smallAutoLevel(g, kind, now); return whole;
}
/* Phil 9 Dec 2026: 'They also don't require an officer upgrading them. Once they hit 100% build they level up' - a small building levels itself up the moment
   its build points reach the next level's cost (half the Embassy's), never past the Embassy's level; while it waits on the Embassy it holds at 100%. */
function smallAutoLevel(g, kind, now) { const b = g && g.buildings && g.buildings[kind], e = g && g.buildings && g.buildings.embassy; if (!b || !e || kind === 'embassy' || !KINDS[kind]) return 0; let n = 0;
  for (;;) { const to = (b.level | 0 || 1) + 1, row = EMBASSY_UP[to]; if (!row) break; const need = Math.round(row[0] / 2);
    if (to > (e.level | 0 || 1)) { if ((b.build | 0) > need) { b.build = need; b.buildFrac = 0; } break; }
    if ((b.build | 0) < need) break;
    b.build = (b.build | 0) - need; b.level = to; b.upAt = now; n++;
    g.log = Array.isArray(g.log) ? g.log : []; g.log.push({ sys: 1, tx: 'The ' + KINDS[kind].name + ' reached level ' + to + '.', t: now }); if (g.log.length > 100) g.log = g.log.slice(-100); }
  return n; }
function accrueAll(g, now) { let n = 0; for (const k of Object.keys(KINDS)) n += accrueKind(g, k, now); return n; }
function buildRateOf(g, kind, now) { if (kind === 'embassy') return buildRate(g, now); let r = 0; for (const l of garrisonOf(g, kind)) if (now >= (+l.arriveAt || 0)) r += lineRate(l); return r; }
function upgradeFor(g, gLevel, kind, now) {
  if (kind === 'embassy') return embassyUpgrade(g, gLevel, now);
  if (!KINDS[kind]) return { code: 'kind' };
  const b = g && g.buildings && g.buildings[kind], e = g && g.buildings && g.buildings.embassy;
  if (!e) return { code: 'no-embassy' }; if (!b) return { code: 'no-building' };
  const to = (b.level | 0 || 1) + 1, row = EMBASSY_UP[to]; if (!row) return { code: 'max', level: b.level };
  const readyAt = (+b.upAt || 0) + row[2] * 864e5, need = { build: Math.round(row[0] / 2), credentials: 0, to, readyAt: 0, waitDays: 0, auto: true };   /* Phil 9 Dec: 'Small buildings dont take credentials' / 'They only require building points' */
  if (to > (e.level | 0 || 1)) return { ...need, code: 'embassy-level' };
  if ((b.build | 0) < need.build) return { ...need, code: 'build' };
  return { ...need, ok: true };
}
/* INFIRMARY: a member's hurt heroes heal 2 % + 1 % a level of their max HP an hour while the member's castle is inside the guild area.
   STOREHOUSE: 3 % a level of each mineral (1.5 % a level of Tears of Blood) can't be plundered from a member whose castle is inside the guild area. */
const INFIRMARY_BASE_PCT = 2, INFIRMARY_PER_LEVEL_PCT = 1, STOREHOUSE_PER_LEVEL_PCT = 3, STOREHOUSE_TEARS_PER_LEVEL_PCT = 1.5;   /* Phil 8 Dec 23:20: 'Make the resources warehouse 3% protection per level' */
function smallLevel(g, kind) { const b = g && g.buildings; return b && b[kind] && b.embassy ? Math.max(1, b[kind].level | 0 || 1) : 0; }
function infirmaryPctPerHour(level) { return level > 0 ? INFIRMARY_BASE_PCT + INFIRMARY_PER_LEVEL_PCT * level : 0; }
function infirmaryPct(g, x, y) { const lv = smallLevel(g, 'infirmary'); return lv && inArea(g.buildings.embassy, x, y) ? infirmaryPctPerHour(lv) : 0; }
function storehousePct(g, x, y, tears) { const lv = smallLevel(g, 'storehouse'); return lv && inArea(g.buildings.embassy, x, y) ? (tears ? STOREHOUSE_TEARS_PER_LEVEL_PCT : STOREHOUSE_PER_LEVEL_PCT) * lv : 0; }   /* Phil 8 Dec 23:30: Tears 1.5 % a level */
/* what the Guild Hall Embassy tab shows (Phil 8 Dec: "fix ingame embassy tab to show everything we put in") */
function embassyView(g, gLevel, now, meId) {
  const b = norm(g), e = b.embassy;
  const kinds = Object.keys(KINDS).map(k => { const x = b[k]; const row = { kind: k, name: KINDS[k].name, art: KINDS[k].art, placed: !!x,
    level: x ? (x.level | 0 || 1) : 0, x: x ? x.x : null, y: x ? x.y : null };
    if (x && e && k !== 'embassy') { const lv = row.level, ls = garrisonOf(g, k);   /* v1510: each small building's guards, build points and upgrade */
      Object.assign(row, { build: x.build | 0, ratePerHour: buildRateOf(g, k, now), cap: garrisonCapOf(k, lv), used: ls.length,
        lines: ls.map(l => ({ marchId: l.marchId, name: l.name, power: l.power | 0, perHour: lineRate(l), arrived: now >= (+l.arriveAt || 0), arriveAt: +l.arriveAt || 0, mine: l.uid === meId })),
        upgrade: upgradeFor(g, gLevel, k, now),
        effect: k === 'infirmary' ? { pctPerHour: infirmaryPctPerHour(lv), next: lv < MAX_LEVEL ? infirmaryPctPerHour(lv + 1) : 0 }
          : k === 'storehouse' ? { safePct: STOREHOUSE_PER_LEVEL_PCT * lv, next: lv < MAX_LEVEL ? STOREHOUSE_PER_LEVEL_PCT * (lv + 1) : 0, tearsPct: STOREHOUSE_TEARS_PER_LEVEL_PCT * lv, tearsNext: lv < MAX_LEVEL ? STOREHOUSE_TEARS_PER_LEVEL_PCT * (lv + 1) : 0 }
          : k === 'quarry' ? { speedPct: QUARRY_SPEED_PCT * lv, next: lv < MAX_LEVEL ? QUARRY_SPEED_PCT * (lv + 1) : 0 } : null }); }
    return row; });
  const out = { buildings: kinds, credentials: g.credentials | 0, openLevel: OPEN_GUILD_LEVEL };
  if (!e) return out;
  const lv = e.level | 0 || 1, lines = garrison(g);
  out.embassy = { level: lv, maxLevel: Math.min(MAX_LEVEL, gLevel | 0), radius: radius(lv), nextRadius: lv < MAX_LEVEL ? radius(lv + 1) : 0,
    build: e.build | 0, ratePerHour: buildRate(g, now), cap: garrisonCap(lv), used: lines.length,
    red: Math.ceil(+e.red || 0), bar: embassyBar(lv), redRepairPerHour: buildRate(g, now) * RED_REPAIR_MUL,   /* v1513 red damage */
    lines: lines.map(l => ({ marchId: l.marchId, name: l.name, power: l.power | 0, perHour: lineRate(l), arrived: now >= (+l.arriveAt || 0), arriveAt: +l.arriveAt || 0, mine: l.uid === meId })),
    upgrade: embassyUpgrade(g, gLevel, now) };
  return out;
}
/* v1513 GUILD POINTS (Phil 9 Dec 2026): "reduce the amount of points required to upgrade the guild. By about 30% the thing that should hold a
   guild back is time not points. The upgrades for tech and banner hall should be achievable. But if they want to do all 3 simultaneously they
   need to be constantly contributing. Add contribution points for building also. Let's say 1 points per 100 building points" /
   "All buildings being built applies to this rule" / "After 10, points continue" / "The next building max should be double of what it took to reach 10".
   One pool (g.exp, shown as guild points). A level costs 700 x level (was 1000 x level) and is taken automatically once the level's wait is over;
   everything above it stays in the pool for Technology / Bloodbanner research. At guild level 10 points keep coming in up to a max of
   the cost of the most expensive next research level (never below 2 x the level 9 -> 10 cost = 12,600); a full pool takes nothing more until research
   spends some (points already above the max are kept).
   Every guild building's build points (Embassy + the 5 small ones, first build and every level) pay the guild 1 guild point per 100. */
const GUILD_MAX_LEVEL = 10, GUILD_LEVEL_COST_PER = 700, BUILD_POINTS_PER_GUILD_POINT = 100;
const GUILD_LV_WAIT_MS = Object.freeze({ 8: 120 * 864e5, 9: 180 * 864e5 });   /* v1508 Phil 7 Dec: 4 months before 9, 6 months before 10 (unchanged) */
function guildLevelCost(level) { return GUILD_LEVEL_COST_PER * Math.max(1, level | 0); }
const GUILD_POINTS_MAX = 2 * guildLevelCost(GUILD_MAX_LEVEL - 1);   // the floor of the level-10 max (12,600)
/* v1513 (Phil 9 Dec 12:2x; coordinator 9 Dec fix): the level-10 max = the cost of the MOST expensive next level among the guild's
   Technology and Bloodbanner lines it can still start (so the max never blocks any research) - never below 12,600; nothing left to research -> 12,600.
   A line that is running counts from the level after the running one. Takes the guild (a bare level number gives the 12,600 floor). */
function guildNextResearchCost(g) { if (!g || typeof g !== 'object') return 0; let best = 0;
  for (const kind of Object.keys(RESEARCH)) { const cap = researchCap(g, kind); if (!cap) continue;
    const r = (g.research && g.research[kind]) || {}, lv = (r.lv && typeof r.lv === 'object') ? r.lv : {}, run = r.run && RESEARCH[kind][r.run.line] ? r.run : null;
    for (const id of Object.keys(RESEARCH[kind])) { const to = Math.max((lv[id] | 0), run && run.line === id ? (run.to | 0) : 0) + 1;
      if (to <= cap) { const c = researchCost(to); if (c > best) best = c; } } }   /* v1513 (coordinator 9 Dec): the MOST expensive next level the guild can start - the max never blocks any research */
  return best; }
function guildPointsMax(gOrLevel) { const g = gOrLevel && typeof gOrLevel === 'object' ? gOrLevel : null, level = g ? (g.level | 0) : (gOrLevel | 0);
  if (level < GUILD_MAX_LEVEL) return 0;   // 0 = no max (the bar is the next level's cost)
  return Math.max(GUILD_POINTS_MAX, guildNextResearchCost(g)); }
function guildLvReady(g, now) { const w = GUILD_LV_WAIT_MS[g.level || 1]; if (!w) return true; now = now || Date.now(); if (!(+g.levelAt > 0)) g.levelAt = now; return now - g.levelAt >= w; }
function guildLvReadyAt(g) { const w = GUILD_LV_WAIT_MS[g.level || 1]; return (w && +g.levelAt > 0) ? g.levelAt + w : null; }
/* take every level the pool pays for and the waits allow; returns the levels gained */
function guildLevelUp(g, now) { now = now || Date.now(); let n = 0;
  while ((g.level || 1) < GUILD_MAX_LEVEL && (+g.exp || 0) >= guildLevelCost(g.level || 1) && guildLvReady(g, now)) {
    g.exp = (+g.exp || 0) - guildLevelCost(g.level || 1); g.level = (g.level || 1) + 1; g.levelAt = now; n++;
    g.log = Array.isArray(g.log) ? g.log : []; g.log.push({ sys: 1, tx: 'The guild reached Level ' + g.level + '!', t: now }); if (g.log.length > 100) g.log = g.log.slice(-100); }
  return n; }
/* add guild points (contribution, raid kill, building); returns the points actually added (a full level-10 pool takes none) */
function addGuildPoints(g, pts, now) { if (!g) return 0; pts = Math.max(0, Math.floor(+pts || 0)); g.level = Math.max(1, g.level | 0 || 1);
  const max = guildPointsMax(g), have = +g.exp || 0;
  const add = max ? Math.max(0, Math.min(pts, max - have)) : pts;
  g.exp = have + add; if (add) guildLevelUp(g, now);
  return add; }
/* build points earned on any guild building -> guild points, 1 per 100 (the remainder carries) */
function creditBuildPoints(g, build, now) { if (!g || !(build > 0)) return 0;
  const tot = (+g.buildPtsFrac || 0) + build, pts = Math.floor(tot / BUILD_POINTS_PER_GUILD_POINT);
  g.buildPtsFrac = Math.round((tot - pts * BUILD_POINTS_PER_GUILD_POINT) * 1e6) / 1e6;   /* v1513: the Embassy credits fractional produced points (repair included) */
  return pts ? addGuildPoints(g, pts, now) : 0; }

/* GUILD RESEARCH (Phil 8 Dec 2026, "Yes that's good"): the Technology building researches 5 guild-wide lines, the Bloodbanner ("that's the
   war one") 5 fight stats. Each line's top level = that building's level. Leader/officers start ONE research at a time per building,
   paid with guild points (the guild's exp pool, the same one the guild levels with): 5000 x L^2 for level L, 8 h x L. Every member can
   Help once a day (24 h) per building: 1 hour off the running research. Finishing is lazy: settle() on read applies a level once its time is up. */
const RESEARCH = Object.freeze({
  technology: Object.freeze({ academy: { name: 'Academy Speed', pct: 2 }, tears: { name: "Tears of Blood", pct: 3 }, march: { name: 'March Speed', pct: 2 },
    guard: { name: 'Guard Building', pct: 4 }, minerals: { name: 'Mineral Plunder', pct: 3 } }),
  bloodbanner: Object.freeze({ atk: { name: 'Attack Damage', pct: 1.5 }, ap: { name: 'Ability Power', pct: 1.5 }, hp: { name: 'Health', pct: 1.5 },
    armor: { name: 'Armor', pct: 1.5 }, mr: { name: 'Magic Resistance', pct: 1.5 } }),
});
const RESEARCH_HELP_MS = 3600000, RESEARCH_HELP_EVERY_MS = 864e5;   // RESEARCH_HELP_EVERY_MS = the LONGEST help cooldown (level 1); stale entries are pruned with it
/* v1569 (Phil 18 Dec 2026 07:3x: research Help "should reset 24 hours after the person clicks help so everyone has their own cd"; 07:4x: "The help
   cooldown goes down 1 hour per level the building gains"): each player's own cooldown on a building = (25 - building level) h - 24 h at level 1,
   15 h at level 10. The level is the helped building's level AT THE CLICK; it is saved with the click (g.researchHelpCd[kind][uid], ms), so a
   building that levels up during a cooldown shortens the NEXT cooldown, not the running one. A click saved before v1569 has no entry = 24 h. */
function researchHelpCdMs(level) { return (25 - Math.max(1, Math.min(MAX_LEVEL, level | 0 || 1))) * 3600000; }
function researchHelpReadyAt(g, kind, uid) { const last = +(g && g.researchHelp && g.researchHelp[kind] && g.researchHelp[kind][uid]) || 0; if (!last) return 0;
  const cd = +(g.researchHelpCd && g.researchHelpCd[kind] && g.researchHelpCd[kind][uid]) || RESEARCH_HELP_EVERY_MS; return last + cd; }
function researchCost(level) { const L = Math.max(1, level | 0); return 5000 * L * L; }
function researchMs(level) { return Math.max(1, level | 0) * 8 * 3600000; }
function researchOf(g, kind) { if (!g.research || typeof g.research !== 'object') g.research = {};
  const r = g.research[kind] && typeof g.research[kind] === 'object' ? g.research[kind] : (g.research[kind] = {});
  if (!r.lv || typeof r.lv !== 'object') r.lv = {}; if (!r.help || typeof r.help !== 'object') r.help = {}; return r; }
function researchCap(g, kind) { const b = g && g.buildings && g.buildings[kind]; return b ? Math.max(1, Math.min(MAX_LEVEL, b.level | 0 || 1)) : 0; }
function researchSettle(g, now) {   // -> [{kind, line, level}] finished since the last read
  const done = []; if (!g || !g.research) return done;
  for (const kind of Object.keys(RESEARCH)) { const r = g.research[kind]; if (!r || !r.run) continue;
    if (!RESEARCH[kind][r.run.line]) { r.run = null; continue; }
    if (now >= (+r.run.endsAt || 0)) { const line = r.run.line; r.lv[line] = (r.lv[line] | 0) + 1; r.run = null; done.push({ kind, line, level: r.lv[line] }); } }
  return done;
}
function researchLevel(g, kind, line) { const r = g && g.research && g.research[kind]; return r && r.lv ? (r.lv[line] | 0) : 0; }
function researchPct(g, kind, line) { const def = RESEARCH[kind] && RESEARCH[kind][line]; return def ? researchLevel(g, kind, line) * def.pct : 0; }
function researchStart(g, kind, line, now) {
  if (!RESEARCH[kind]) return { code: 'kind' }; if (!RESEARCH[kind][line]) return { code: 'line' };
  const cap = researchCap(g, kind); if (!cap) return { code: 'no-building' };
  researchSettle(g, now); const r = researchOf(g, kind);
  if (r.run) return { code: 'busy', line: r.run.line, endsAt: r.run.endsAt };
  const to = (r.lv[line] | 0) + 1; if (to > cap) return { code: 'max', cap };
  const cost = researchCost(to), ms = researchMs(to);
  if ((+g.exp || 0) < cost) return { code: 'points', cost, have: +g.exp || 0 };
  g.exp = (+g.exp || 0) - cost; r.run = { line, to, startAt: now, endsAt: now + ms }; r.help = {};
  return { ok: true, line, to, cost, endsAt: r.run.endsAt };
}
function researchHelp(g, kind, uid, now) {
  if (!RESEARCH[kind]) return { code: 'kind' }; researchSettle(g, now); const r = researchOf(g, kind);
  if (!r.run) return { code: 'none' };
  const readyAt = researchHelpReadyAt(g, kind, uid);
  if (readyAt && now < readyAt) return { code: 'helped', readyAt };
  if (!g.researchHelp || typeof g.researchHelp !== 'object') g.researchHelp = {};
  if (!g.researchHelp[kind] || typeof g.researchHelp[kind] !== 'object') g.researchHelp[kind] = {};
  if (!g.researchHelpCd || typeof g.researchHelpCd !== 'object') g.researchHelpCd = {};
  if (!g.researchHelpCd[kind] || typeof g.researchHelpCd[kind] !== 'object') g.researchHelpCd[kind] = {};
  for (const [id, t] of Object.entries(g.researchHelp[kind])) if (now - (+t || 0) >= RESEARCH_HELP_EVERY_MS) { delete g.researchHelp[kind][id]; delete g.researchHelpCd[kind][id]; }
  for (const id of Object.keys(g.researchHelpCd[kind])) if (!(id in g.researchHelp[kind])) delete g.researchHelpCd[kind][id];
  g.researchHelp[kind][uid] = now; g.researchHelpCd[kind][uid] = researchHelpCdMs(researchCap(g, kind)); r.run.endsAt = Math.max(now, (+r.run.endsAt || now) - RESEARCH_HELP_MS);
  const finished = researchSettle(g, now);
  return { ok: true, endsAt: r.run ? r.run.endsAt : now, finished };
}
function researchView(g, kind, uid, now) {
  const cap = researchCap(g, kind), r = (g.research && g.research[kind]) || { lv: {} }, helpReadyAt = researchHelpReadyAt(g, kind, uid);
  return { kind, cap, placed: !!cap, points: Math.floor(+g.exp || 0), pointsMax: guildPointsMax(g),   /* v1513: 0 = no max below guild level 10; at 10 = the most expensive next research level's cost, min 12,600 */
    run: r.run ? { line: r.run.line, to: r.run.to, endsAt: +r.run.endsAt || 0, startAt: +r.run.startAt || 0 } : null,
    helpedToday: helpReadyAt > 0 && now < helpReadyAt, helpReadyAt, helpHours: RESEARCH_HELP_MS / 3600000, helpCdHours: cap ? researchHelpCdMs(cap) / 3600000 : 24,   /* v1569: helpedToday = on cooldown (name kept for older pages) */
    lines: Object.entries(RESEARCH[kind]).map(([id, d]) => { const lv = (r.lv && r.lv[id]) | 0;
      return { id, name: d.name, pctPer: d.pct, level: lv, pct: +(lv * d.pct).toFixed(2), next: lv < cap ? { level: lv + 1, cost: researchCost(lv + 1), hours: researchMs(lv + 1) / 3600000 } : null }; }) };
}
function guildMineKeys(guilds, now) { const out = new Set();
  for (const g of Object.values(guilds || {})) for (const n of guildMines(g, now, true)) for (const k of GEO.mineCellsAt(n.gx, n.gy)) out.add(k[0] + ',' + k[1]);
  return out; }
module.exports = { guildNextResearchCost, GUILD_MAX_LEVEL, GUILD_LEVEL_COST_PER, BUILD_POINTS_PER_GUILD_POINT, GUILD_LV_WAIT_MS, GUILD_POINTS_MAX, guildLevelCost, guildPointsMax, guildLvReady, guildLvReadyAt, guildLevelUp, addGuildPoints, creditBuildPoints, ATTACK_CREDENTIALS, RED_HP_PCT, RED_REPAIR_MUL, embassyBar, redFor, embassyHit, redNow, CRED_CHANCE, smallAutoLevel, SMALL_GARRISON_BASE, garrisonCapOf, garrisonOf, setGarrisonOf, allLines, accrueKind, accrueAll, buildRateOf, upgradeFor, INFIRMARY_BASE_PCT, INFIRMARY_PER_LEVEL_PCT, STOREHOUSE_PER_LEVEL_PCT, STOREHOUSE_TEARS_PER_LEVEL_PCT, smallLevel, infirmaryPctPerHour, infirmaryPct, storehousePct, RESEARCH, RESEARCH_HELP_MS, RESEARCH_HELP_EVERY_MS, researchHelpCdMs, researchHelpReadyAt, researchCost, researchMs, researchCap, researchSettle, researchLevel, researchPct, researchStart, researchHelp, researchView, GARRISON_BASE, garrisonCap, garrison, lineRate, accrue, buildRate, embassyView, cellsOf, keysAt, BUILD_PER_POWER_HOUR, EMBASSY_UP, embassyUpgrade, credentialsFor, guildMineCount, firstWave, TRICKLE_MS, OPEN_GUILD_LEVEL, QUARRY_SPEED_PCT, GUILD_MINE_MS, GUILD_MINE_HAULS, MINE_RES, quarryLevel, quarrySpeedPct, openMinesCooldownMs, guildMineLevel, openMinesReadyAt, guildMines, guildMineLeft, guildMineById, openMines, guildMineKeys, AREA_BASE, AREA_PER_LEVEL, MAX_LEVEL, KINDS, SMALL, radius, dist, inArea, norm, whyNot, place, blockedKeys, mapView, cellOf };
