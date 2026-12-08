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
  technology: { name: 'Guild Technology', art: 'guild-technology' },
  bloodbanner:{ name: 'Bloodbanner Hall', art: 'bloodbanner-hall' },
  infirmary:  { name: 'Guild Infirmary',  art: 'guild-infirmary' },
  quarry:     { name: 'Guild Quarry',     art: 'guild-quarry' },
  storehouse: { name: 'Guild Storehouse', art: 'guild-storehouse' },
});
const SMALL = Object.freeze(Object.keys(KINDS).filter(k => k !== 'embassy'));

function radius(level) { return AREA_BASE + AREA_PER_LEVEL * (Math.max(1, Math.min(MAX_LEVEL, level | 0)) - 1); }
function cellOf(x, y) { return { cx: GEO.anchorX(x), cy: GEO.anchorY(y) }; }
function dist(a, b) { const p = cellOf(a.x, a.y), q = cellOf(b.x, b.y); return Math.abs(p.cx - q.cx) + Math.abs(p.cy - q.cy); }
function inArea(emb, x, y) { return !!emb && dist(emb, { x, y }) <= radius(emb.level); }
function norm(g) { if (!g.buildings || typeof g.buildings !== 'object') g.buildings = {}; for (const k of Object.keys(g.buildings)) if (!KINDS[k]) delete g.buildings[k]; return g.buildings; }
function keysOf(b) { return LOC.footKeys(b.x, b.y); }
function open(x, y) { return LOC.footprint(x, y).every(([cx, cy]) => LOC.REALM.isOpen(cx, cy) && !LOC.coreCell(cx, cy)); }

/* Can guild `g` (level gLevel) put `kind` at (x, y)? blocked = taken cell keys (castles, mines, other buildings); others = the
   other guilds' Embassies. Returns null when allowed, else a short reason code. */
function whyNot(g, gLevel, kind, x, y, blocked, others) {
  if (!KINDS[kind]) return 'kind';
  if ((gLevel | 0) < OPEN_GUILD_LEVEL) return 'guild-level';
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100 || !open(x, y)) return 'square';
  const b = norm(g), own = b[kind];
  if (LOC.footBlocked(blocked, x, y) && !(own && keysOf(own).every(k => LOC.footKeys(x, y).includes(k)))) return 'taken';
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
  b[kind] = { x: s.x, y: s.y, level: cur ? cur.level : 1, by, at: now };
  return b[kind];
}
/* cell keys every guild building holds (so castles, teleports and other buildings keep off them) */
function blockedKeys(guilds) {
  const out = new Set();
  for (const g of Object.values(guilds || {})) if (g && g.buildings) for (const b of Object.values(g.buildings)) if (b) for (const k of keysOf(b)) out.add(k);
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
module.exports = { OPEN_GUILD_LEVEL, AREA_BASE, AREA_PER_LEVEL, MAX_LEVEL, KINDS, SMALL, radius, dist, inArea, norm, whyNot, place, blockedKeys, mapView, cellOf };
