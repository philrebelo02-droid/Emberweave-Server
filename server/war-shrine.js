'use strict';
/* War Shrine (v1509, Phil 7 Dec 2026): a personal World Map talent tree bought with Enemies' Tears.
   Phil: "I need you to have a farming, war, and 1 more section for the war shrine. It's like the talent tree but its world map
   specifically" / "It does stats for specific classes you choose" / "Let's go, farming, offense utility. So the war path is
   strengthening stats like flat AP and ad for classes, and the utility works on march speed, damage to enemy castles, and such" /
   "You get the tears when you kill enemy heroes" / "The stronger the enemy is in comparison to you the more tears you get".
   Pure data + rules here; server.js owns storage (u.shrine, led.tears) and wires the effects. Every number is a v1 proposal. */

const CLASSES = Object.freeze(['Tank', 'Bruiser', 'Assassin', 'Mage', 'Marksman', 'Support']);
/* Phil 7 Dec 20:50: "Enemies tears should be 5% of all the heroes defeated hp added up" - a mid-game hero has ~3-6k HP, so a 5-kill
   fight pays ~1,000+ Tears; costs are sized for that (the whole Shrine is ~137k Tears). */
const TIER_COST = Object.freeze({ 1: 500, 2: 1250, 3: 2500 });
const CAP_COST = 15000, REPICK_COST = 1000;
const TIER_GATE = Object.freeze({ 1: 0, 2: 10, 3: 20 });   // ranks spent in the same path before a tier opens

/* per: value per rank. cls: the player picks a hero class on rank 1. cap: a 1-rank capstone (every other rank in its path first). */
const NODES = Object.freeze([
  { id: 'o_might1', path: 'offense', tier: 1, ranks: 5, cls: true, stat: 'atk', per: 6 },
  { id: 'o_arc1',   path: 'offense', tier: 1, ranks: 5, cls: true, stat: 'ap',  per: 6 },
  { id: 'o_might2', path: 'offense', tier: 2, ranks: 5, cls: true, stat: 'atk', per: 8 },
  { id: 'o_arc2',   path: 'offense', tier: 2, ranks: 5, cls: true, stat: 'ap',  per: 8 },
  { id: 'o_might3', path: 'offense', tier: 3, ranks: 5, cls: true, stat: 'atk', per: 10 },
  { id: 'o_arc3',   path: 'offense', tier: 3, ranks: 5, cls: true, stat: 'ap',  per: 10 },
  { id: 'o_cry',    path: 'offense', cap: true, ranks: 1, stat: 'pvpFlat', per: 25 },       // +25 AD and AP for EVERY class in player fights
  { id: 'f_veins',  path: 'farming', tier: 1, ranks: 5, stat: 'haulPct', per: 3 },
  { id: 'f_hands',  path: 'farming', tier: 1, ranks: 5, stat: 'gatherPct', per: 3 },
  { id: 'f_break',  path: 'farming', tier: 2, ranks: 5, cls: true, stat: 'mineAtkAp', per: 8 },
  { id: 'f_hardy',  path: 'farming', tier: 2, ranks: 5, cls: true, stat: 'mineHpPct', per: 4 },
  { id: 'f_gold',   path: 'farming', cap: true, ranks: 1, stat: 'doubleHaulPct', per: 10 },
  { id: 'u_march',  path: 'utility', tier: 1, ranks: 5, stat: 'marchPct', per: 2 },
  { id: 'u_siege',  path: 'utility', tier: 1, ranks: 5, stat: 'wallPct', per: 1 },
  { id: 'u_regen',  path: 'utility', tier: 2, ranks: 5, stat: 'regenPct', per: 5 },         // your wall repairs itself faster
  { id: 'u_plunder',path: 'utility', tier: 2, ranks: 5, stat: 'plunderPct', per: 4 },
  { id: 'u_gates',  path: 'utility', tier: 3, ranks: 3, stat: 'wallTakenPct', per: 3 },     // your wall loses less per enemy hit
  { id: 'u_attacks',path: 'utility', tier: 3, ranks: 3, stat: 'attacks', per: 1 },          // +1 castle attack a day
  { id: 'u_breach', path: 'utility', cap: true, ranks: 1, stat: 'breach', per: 1 }        // first castle hit each game day: double wall damage
]);
const BY_ID = Object.freeze(Object.fromEntries(NODES.map(n => [n.id, n])));
const PATHS = Object.freeze(['farming', 'offense', 'utility']);
const PATH_NONCAP = Object.freeze(Object.fromEntries(PATHS.map(p => [p, NODES.filter(n => n.path === p && !n.cap).reduce((a, n) => a + n.ranks, 0)])));

/* Shrine Flame (the risk): a lost castle defence that ends with the wall under 70 % dims the flame for 24 h - every Shrine bonus at
   half; the attacker gets +50 % Tears from that fight; winning any World Map player fight relights it. */
const DIM_WALL_PCT = 70, DIM_MS = 24 * 3600 * 1000, DIM_ATTACKER_BONUS = 0.5;
/* Daily trickle from the Shrine itself: 250 a game day + 50 per 10 ranks bought, banked up to 7 missed days. */
const TRICKLE_BASE = 250, TRICKLE_PER_RANKS = 10, TRICKLE_PER_STEP = 50, TRICKLE_MAX_DAYS = 7;
const TEARS_HP_PCT = 5;

function fresh() { return { r: {}, cls: {}, dimUntil: 0, day: '' }; }
function norm(s) {
  const o = (s && typeof s === 'object') ? s : fresh();
  if (!o.r || typeof o.r !== 'object') o.r = {};
  if (!o.cls || typeof o.cls !== 'object') o.cls = {};
  for (const k of Object.keys(o.r)) { const n = BY_ID[k]; if (!n) { delete o.r[k]; continue; } o.r[k] = Math.max(0, Math.min(n.ranks, o.r[k] | 0)); if (!o.r[k]) delete o.r[k]; }
  for (const k of Object.keys(o.cls)) if (!BY_ID[k] || !BY_ID[k].cls || !CLASSES.includes(o.cls[k])) delete o.cls[k];
  o.dimUntil = +o.dimUntil || 0; o.day = typeof o.day === 'string' ? o.day : '';
  return o;
}
const rank = (s, id) => (s && s.r && s.r[id]) | 0;
function pathSpent(s, path, exceptCap) { let t = 0; for (const n of NODES) if (n.path === path && !(exceptCap && n.cap)) t += rank(s, n.id); return t; }
function totalRanks(s) { let t = 0; for (const n of NODES) t += rank(s, n.id); return t; }
function nextCost(n) { return n.cap ? CAP_COST : TIER_COST[n.tier]; }

/* '' = can buy one more rank. */
function whyNot(s, id, cls, tears) {
  const n = BY_ID[id]; if (!n) return 'No such Shrine upgrade.';
  if (rank(s, id) >= n.ranks) return 'Already at max rank.';
  if (n.cap) { if (pathSpent(s, n.path, true) < PATH_NONCAP[n.path]) return 'Max every other upgrade in this path first.'; }
  else if (pathSpent(s, n.path, true) < TIER_GATE[n.tier]) return 'Spend ' + (TIER_GATE[n.tier] - pathSpent(s, n.path, true)) + ' more rank(s) in this path to open this tier.';
  if (n.cls && !rank(s, id) && !CLASSES.includes(cls)) return 'Pick a hero class.';
  if ((tears | 0) < nextCost(n)) return 'Not enough Enemies\' Tears.';
  return '';
}
function learn(s, id, cls) { const n = BY_ID[id]; if (n.cls && !rank(s, id)) s.cls[id] = cls; s.r[id] = rank(s, id) + 1; return nextCost(n); }

const dimmed = (s, now) => !!(s && s.dimUntil > (now || Date.now()));
const mul = (s, now) => dimmed(s, now) ? 0.5 : 1;

/* Flat fight additions for one hero of class `role`. kind: 'pvp' (any World Map player fight, attack or defence or siege) or 'mine'. */
function fightAdd(s, role, kind, now) {
  const out = { atk: 0, ap: 0, hpPct: 0 }; if (!s) return out;
  const m = mul(s, now);
  for (const n of NODES) {
    const r = rank(s, n.id); if (!r) continue;
    if (n.cls && s.cls[n.id] !== role) continue;
    if (n.stat === 'atk') out.atk += r * n.per;
    else if (n.stat === 'ap') out.ap += r * n.per;
    else if (n.stat === 'pvpFlat' && kind === 'pvp') { out.atk += r * n.per; out.ap += r * n.per; }
    else if (n.stat === 'mineAtkAp' && kind === 'mine') { out.atk += r * n.per; out.ap += r * n.per; }
    else if (n.stat === 'mineHpPct' && kind === 'mine') out.hpPct += r * n.per;
  }
  out.atk = Math.round(out.atk * m); out.ap = Math.round(out.ap * m); out.hpPct *= m;
  return out;
}
/* A total for a non-fight effect: haulPct, gatherPct, marchPct, wallPct (wall points), regenPct, plunderPct, wallTakenPct, attacks, doubleHaulPct. */
function pct(s, stat, now) { if (!s) return 0; let t = 0; for (const n of NODES) if (n.stat === stat) t += rank(s, n.id) * n.per; return t * mul(s, now); }
const hasBreach = s => rank(s, 'u_breach') > 0;

/* Phil: "5% of all the heroes defeated hp added up" - the full (max) HP of every enemy hero you defeated. */
function tearsForHp(sumMaxHp) { return Math.max(0, Math.round((+sumMaxHp || 0) * TEARS_HP_PCT / 100)); }
/* Days of trickle owed since s.day (YYYY-MM-DD game days), banked up to TRICKLE_MAX_DAYS. Returns tears and moves s.day. */
function trickle(s, today) {
  if (!s.day) { s.day = today; return 0; }
  if (s.day >= today) return 0;
  const days = Math.min(TRICKLE_MAX_DAYS, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(s.day + 'T00:00:00Z')) / 864e5));
  s.day = today;
  return Math.max(0, days) * (TRICKLE_BASE + TRICKLE_PER_STEP * Math.floor(totalRanks(s) / TRICKLE_PER_RANKS));
}
function view(s, now) {
  return { r: { ...s.r }, cls: { ...s.cls }, dimUntil: s.dimUntil > (now || Date.now()) ? s.dimUntil : 0, total: totalRanks(s) };
}
const TREE = Object.freeze({ classes: CLASSES, paths: PATHS, nodes: NODES, tierCost: TIER_COST, tierGate: TIER_GATE, capCost: CAP_COST, repickCost: REPICK_COST,
  pathNoncap: PATH_NONCAP, dimWallPct: DIM_WALL_PCT, dimHours: DIM_MS / 3600000, trickleBase: TRICKLE_BASE, tricklePerRanks: TRICKLE_PER_RANKS,
  tricklePerStep: TRICKLE_PER_STEP, tearsHpPct: TEARS_HP_PCT });

module.exports = { CLASSES, NODES, BY_ID, PATHS, TREE, TIER_COST, CAP_COST, REPICK_COST, TIER_GATE, PATH_NONCAP,
  DIM_WALL_PCT, DIM_MS, DIM_ATTACKER_BONUS, fresh, norm, rank, pathSpent, totalRanks, nextCost, whyNot, learn, dimmed, fightAdd, pct,
  hasBreach, tearsForHp, TEARS_HP_PCT, trickle, view };
