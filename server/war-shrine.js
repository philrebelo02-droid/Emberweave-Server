'use strict';
/* War Shrine (v1509, Phil 7 Dec 2026): a personal World Map talent tree bought with Enemies' Tears.
   Phil: "I need you to have a farming, war, and 1 more section for the war shrine. It's like the talent tree but its world map
   specifically" / "It does stats for specific classes you choose" / "Let's go, farming, offense utility. So the war path is
   strengthening stats like flat AP and ad for classes, and the utility works on march speed, damage to enemy castles, and such" /
   "It should be like talents but 3 columns and the rows need to go really far like reaching the bottom should be a year out thing.
   Reaching multiple bottoms is multiple years".
   Three trees (Farming, Offense, Utility), each 3 columns x 24 rows, built like hero talents: a row opens every 5 ranks spent in
   that tree, arrows (a node needs the one above it at max rank), pick-one forks, and a 1-rank signature at the very bottom.
   Rows repeat in 8 bands of 3 rows; every band is stronger and dearer than the one above.
   Pure data + rules here; server.js owns storage (led.shrine, led.tears) and wires the effects. Every number is a v1 proposal. */

const CLASSES = Object.freeze(['Tank', 'Bruiser', 'Assassin', 'Mage', 'Marksman', 'Support']);
const PATHS = Object.freeze(['farming', 'war', 'utility']);   // Phil 7 Dec 22:00: "Farming, War, Utility are 3 different ones"
const ROWS = 24, COLS = 3, BANDS = 8, ROW_GATE = 5;
const UNLOCK_LEVEL = 65;   // Phil 7 Dec 22:35: "this war sanctuary doesn't open until commander 65"
/* Cost of one rank on row r: RANK_BASE x RANK_GROWTH^(r-1), rounded to a tidy number. Forks cost FORK_MUL ranks of their row,
   the signature SIG_MUL. Sized so the cheapest way to the bottom of ONE tree is ~3M Tears = about a year for an active player
   (~8k Tears a day from fights + the Shrine's own trickle), and all three bottoms take about three years. */
const RANK_BASE = 2400, RANK_GROWTH = 1.15, FORK_MUL = 3, KEY_MUL = 6, SIG_MUL = 10, REPICK_COST = 1000;
function tidy(x) { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 1)); return Math.round(x / p) * p; }
const ROW_COST = Object.freeze(Array.from({ length: ROWS + 1 }, (_, r) => r ? tidy(RANK_BASE * Math.pow(RANK_GROWTH, r - 1)) : 0));

/* One band = 3 rows. row A: three nodes, row B: three nodes (the middle one is the arrow source), row C: a pick-one fork (left OR
   right; both need the band's row-B middle node at max). Phil 7 Dec 22:00: "at the middle and the very end of every tree there is
   one really big upgrade that makes it worth aiming" - band 4's row C (row 12) is a big keystone, band 8's row C (row 24) the
   signature. Farming = farming; War = power (AD, AP, armor, MR, HP, crit); Utility = march speed, castle damage and the like. */
const up = (b, lo, hi) => b <= 4 ? lo : hi;
const KEY_BAND = 4;
/* Phil 7 Dec 22:35: "this war sanctuary doesn't open until commander 65 so I need you to actually give stats that would make a
   difference" - a level-65 hero has ~150-350 AD / AP, 5-11k HP, 350-950 Armor (heroCombatStats, before gear). Rank 1 of a damage node
   is +10 AD and +10 AP (~4 %), growing +4 a band; HP +100 a rank growing +40 a band. A pair that fills the tree: +576 AD and AP,
   +5,760 HP, +576 Armor (or MR), Assassins / Marksmen +13 % crit (264 rating); forks and the row-12 / row-24 big upgrades on top. */
const S = b => 10 + 4 * (b - 1), H = b => 100 + 40 * (b - 1);
const TB = ['Tank', 'Bruiser'], MS = ['Mage', 'Support'], AM = ['Assassin', 'Marksman'];
const BAND = {
  farming: b => [
    [{ k: 'veins', c: 0, ranks: 3, fx: [['haulPct', up(b, 1, 2)]] }, { k: 'hands', c: 1, ranks: 3, fx: [['gatherPct', 1]] },
     { k: 'guard', c: 2, ranks: 3, fx: [['vaultPct', 1]] }],
    [{ k: 'breaker', c: 0, ranks: 3, cls: true, fx: [['mineAtkAp', S(b)]] }, { k: 'well', c: 1, ranks: 3, fx: [['trickleAdd', 25]] },
     { k: 'hardy', c: 2, ranks: 3, cls: true, fx: [['mineHpPct', up(b, 2, 3)]] }],
    b === KEY_BAND ? [{ k: 'goldvein', c: 1, key: true, fx: [['doubleHaulPct', 10], ['haulPct', 10]] }]
    : b === BANDS ? [{ k: 'motherlode', c: 1, sig: true, fx: [['haulPct', 40], ['gatherPct', 15], ['vaultPct', 15]] }]
    : [{ k: 'golden', c: 0, fork: true, fx: [['doubleHaulPct', 2]] }, { k: 'harvest', c: 2, fork: true, fx: [['tearsPct', 3]] }]
  ],
  /* Phil 7 Dec 22:15: "For the war tab, pair up tanks and bruisers, mages and support, assasins and marksman for stat upgrades" -
     Phil 22:25: "They should give attack damage+ ability power" - each pair's damage upgrade gives AD and AP.
   the three columns ARE the three pairs (no class pick in War): left Tank + Bruiser, middle Mage + Support, right Assassin + Marksman. */
  war: b => [
    [{ k: 'might', c: 0, ranks: 3, for: TB, fx: [['atk', S(b)], ['ap', S(b)]] }, { k: 'arcana', c: 1, ranks: 3, for: MS, fx: [['atk', S(b)], ['ap', S(b)]] },
     { k: 'fang', c: 2, ranks: 3, for: AM, fx: [['atk', S(b)], ['ap', S(b)]] }],
    [{ k: 'bulwark', c: 0, ranks: 3, for: TB, fx: [['hp', H(b)], ['armor', S(b)]] },
     { k: 'ward', c: 1, ranks: 3, for: MS, fx: [['hp', H(b)], ['mr', S(b)]] },
     { k: 'precision', c: 2, ranks: 3, for: AM, fx: [['hp', H(b)], ['crit', 2 + 2 * b]] }],
    b === KEY_BAND ? [{ k: 'warlord', c: 1, key: true, fx: [['pvpAtkPct', 10], ['pvpHpPct', 10]] }]
    : b === BANDS ? [{ k: 'conqueror', c: 1, sig: true, fx: [['pvpAtkPct', 20], ['pvpHpPct', 20], ['pvpArmorMr', 100]] }]
    : [{ k: 'fury', c: 0, fork: true, fx: [['pvpAtkAp', 15 + 5 * b]] }, { k: 'oak', c: 2, fork: true, fx: [['pvpHp', 150 + 50 * b]] }]
  ],
  utility: b => [
    [{ k: 'march', c: 0, ranks: 3, fx: [['marchPct', 1]] }, { k: 'plunder', c: 1, ranks: 3, fx: [['plunderPct', 1]] },
     { k: 'siege', c: 2, ranks: 3, fx: [['wallDmgPct', 2]] }],
    [{ k: 'mason', c: 0, ranks: 3, fx: [['regenPct', 3]] }, { k: 'gates', c: 1, ranks: 3, fx: [['wallTakenPct', 1]] },
     { k: 'wallbreaker', c: 2, ranks: 3, fx: [['wallPct', 0.15]] }],
    b === KEY_BAND ? [{ k: 'drums', c: 1, key: true, fx: [['marchPct', 10]] }]
    : b === BANDS ? [{ k: 'breach', c: 1, sig: true, fx: [['breach', 1], ['wallDmgPct', 20]] }]
    : b % 2 === 0 ? [{ k: 'assault', c: 0, fork: true, fx: [['attacks', 1]] }, { k: 'ram', c: 2, fork: true, fx: [['wallDmgPct', 4]] }]
    : [{ k: 'loot', c: 0, fork: true, fx: [['plunderPct', 4]] }, { k: 'ram', c: 2, fork: true, fx: [['wallDmgPct', 4]] }]
  ]
};
const MID = { war: 'ward', farming: 'well', utility: 'gates' };

const NODES = Object.freeze((() => {
  const out = [];
  for (const path of PATHS) for (let b = 1; b <= BANDS; b++) BAND[path](b).forEach((row, i) => {
    const r = (b - 1) * 3 + i + 1;
    for (const n of row) out.push(Object.freeze({
      id: path[0] + '_' + n.k + '_' + b, path, k: n.k, band: b, row: r, col: n.c,
      ranks: n.fork || n.key || n.sig ? 1 : n.ranks, cls: !!n.cls, for: n.for ? Object.freeze(n.for.slice()) : null, fork: !!n.fork, key: !!n.key, sig: !!n.sig,
      req: n.fork || n.key || n.sig ? path[0] + '_' + MID[path] + '_' + b : '',
      fx: Object.freeze(n.fx.map(e => Object.freeze(e.slice())))
    }));
  });
  return out;
})());
const BY_ID = Object.freeze(Object.fromEntries(NODES.map(n => [n.id, n])));
const forkMate = n => n.fork ? NODES.find(m => m.fork && m.path === n.path && m.row === n.row && m.id !== n.id) : null;

/* Shrine Flame (the risk): a lost castle defence that ends with the wall under 70 % dims the flame for 24 h - every Shrine bonus at
   half; the attacker gets +50 % Tears from that fight; winning any World Map player fight relights it. */
const DIM_WALL_PCT = 70, DIM_MS = 24 * 3600 * 1000, DIM_ATTACKER_BONUS = 0.5;
/* Daily trickle from the Shrine itself: 250 a game day (+ Tear Well), banked up to 7 missed days. */
const TRICKLE_BASE = 250, TRICKLE_MAX_DAYS = 7;
const TEARS_HP_PCT = 5;

function fresh() { return { r: {}, cls: {}, dimUntil: 0, day: '' }; }
function norm(s) {
  const o = (s && typeof s === 'object') ? s : fresh();
  if (!o.r || typeof o.r !== 'object') o.r = {};
  if (!o.cls || typeof o.cls !== 'object') o.cls = {};
  for (const k of Object.keys(o.r)) { const n = BY_ID[k]; if (!n) { delete o.r[k]; continue; } o.r[k] = Math.max(0, Math.min(n.ranks, o.r[k] | 0)); if (!o.r[k]) delete o.r[k]; }
  for (const k of Object.keys(o.cls)) if (!BY_ID[k] || !BY_ID[k].cls || !CLASSES.includes(o.cls[k]) || !o.r[k]) delete o.cls[k];
  o.dimUntil = +o.dimUntil || 0; o.day = typeof o.day === 'string' ? o.day : '';
  return o;
}
const rank = (s, id) => (s && s.r && s.r[id]) | 0;
function pathSpent(s, path) { let t = 0; for (const n of NODES) if (n.path === path) t += rank(s, n.id); return t; }
function totalRanks(s) { let t = 0; for (const n of NODES) t += rank(s, n.id); return t; }
function nextCost(n) { return ROW_COST[n.row] * (n.sig ? SIG_MUL : n.key ? KEY_MUL : n.fork ? FORK_MUL : 1); }
const rowGate = row => ROW_GATE * (row - 1);

/* '' = can buy one more rank. */
function whyNot(s, id, cls, tears) {
  const n = BY_ID[id]; if (!n) return 'No such Shrine upgrade.';
  if (rank(s, id) >= n.ranks) return 'Already at max rank.';
  const need = rowGate(n.row) - pathSpent(s, n.path);
  if (need > 0) return 'Spend ' + need + ' more rank(s) in this tree to open this row.';
  if (n.req && rank(s, n.req) < BY_ID[n.req].ranks) return 'Max the upgrade above it first.';
  const mate = forkMate(n); if (mate && rank(s, mate.id)) return 'You already chose the other side of this fork.';
  if (n.cls && !rank(s, id) && !CLASSES.includes(cls)) return 'Pick a hero class.';
  if ((tears | 0) < nextCost(n)) return 'Not enough Enemies\' Tears.';
  return '';
}
function learn(s, id, cls) { const n = BY_ID[id]; if (n.cls && !rank(s, id)) s.cls[id] = cls; s.r[id] = rank(s, id) + 1; return nextCost(n); }

const dimmed = (s, now) => !!(s && s.dimUntil > (now || Date.now()));
const mul = (s, now) => dimmed(s, now) ? 0.5 : 1;

/* crit is a crit RATING (= Academy crit rating; 20 rating = 1 % crit). atkPct raises AD and AP, hpPct HP, after the flats.
   Flat fight additions for one hero of class `role`. kind: 'pvp' (any World Map player fight: attack, defence, siege) or 'mine'.
   Class nodes (atk / ap / armor / mr / hp) count in every World Map fight; pvp* only against players; mine* only at mines. */
function fightAdd(s, role, kind, now) {
  const out = { atk: 0, ap: 0, armor: 0, mr: 0, hp: 0, crit: 0, hpPct: 0, atkPct: 0 }; if (!s) return out;
  for (const n of NODES) {
    const r = rank(s, n.id); if (!r) continue;
    if (n.cls && s.cls[n.id] !== role) continue;
    if (n.for && !n.for.includes(role)) continue;
    for (const [stat, per] of n.fx) {
      const v = r * per;
      if (stat === 'atk' || stat === 'ap' || stat === 'armor' || stat === 'mr' || stat === 'hp' || stat === 'crit') out[stat] += v;
      else if (kind === 'pvp' && stat === 'pvpAtkAp') { out.atk += v; out.ap += v; }
      else if (kind === 'pvp' && stat === 'pvpArmorMr') { out.armor += v; out.mr += v; }
      else if (kind === 'pvp' && stat === 'pvpHp') out.hp += v;
      else if (kind === 'pvp' && stat === 'pvpAtkPct') out.atkPct += v;
      else if (kind === 'pvp' && stat === 'pvpHpPct') out.hpPct += v;
      else if (kind === 'mine' && stat === 'mineAtkAp') { out.atk += v; out.ap += v; }
      else if (kind === 'mine' && stat === 'mineHpPct') out.hpPct += v;
    }
  }
  const m = mul(s, now);
  for (const k of ['atk', 'ap', 'armor', 'mr', 'hp', 'crit']) out[k] = Math.round(out[k] * m);
  out.hpPct *= m; out.atkPct *= m;
  return out;
}
/* A total for a non-fight effect: haulPct, gatherPct, doubleHaulPct, vaultPct (minerals + Tears kept safe from plunder), tearsPct, trickleAdd, marchPct, wallPct (wall points), wallDmgPct,
   regenPct, wallTakenPct, plunderPct, attacks. */
function pct(s, stat, now) {
  if (!s) return 0; let t = 0;
  for (const n of NODES) { const r = rank(s, n.id); if (r) for (const [st, per] of n.fx) if (st === stat) t += r * per; }
  return Math.round(t * mul(s, now) * 100) / 100;
}
const hasBreach = s => rank(s, 'u_breach_' + BANDS) > 0;

/* Phil: "5% of all the heroes defeated hp added up" - the full (max) HP of every enemy hero you defeated. */
/* Phil 7 Dec 22:35: "a player the same level of you gives 100% of the amount. For every level below you lose 5% of the rewards,
   but every level above you gain 10% more" - commander levels; 20+ levels below pays nothing. */
const LEVEL_BELOW_PCT = 5, LEVEL_ABOVE_PCT = 10;
function levelMul(myLv, foeLv) {
  if (!Number.isFinite(+myLv) || !Number.isFinite(+foeLv)) return 1;
  const d = Math.round(+foeLv) - Math.round(+myLv);
  return Math.max(0, 1 + (d > 0 ? d * LEVEL_ABOVE_PCT : d * LEVEL_BELOW_PCT) / 100);
}
function tearsForHp(sumMaxHp, myLv, foeLv) { return Math.max(0, Math.round((+sumMaxHp || 0) * TEARS_HP_PCT / 100 * levelMul(myLv, foeLv))); }
/* Days of trickle owed since s.day (YYYY-MM-DD game days), banked up to TRICKLE_MAX_DAYS. Returns tears and moves s.day. */
function trickle(s, today) {
  if (!s.day) { s.day = today; return 0; }
  if (s.day >= today) return 0;
  const days = Math.min(TRICKLE_MAX_DAYS, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(s.day + 'T00:00:00Z')) / 864e5));
  s.day = today;
  return Math.max(0, days) * Math.round(TRICKLE_BASE + pct(s, 'trickleAdd'));
}
function view(s, now) {
  return { r: { ...s.r }, cls: { ...s.cls }, dimUntil: s.dimUntil > (now || Date.now()) ? s.dimUntil : 0, total: totalRanks(s),
    spent: Object.fromEntries(PATHS.map(p => [p, pathSpent(s, p)])) };
}
const TREE = Object.freeze({ unlockLevel: UNLOCK_LEVEL, classes: CLASSES, paths: PATHS, rows: ROWS, cols: COLS, rowGate: ROW_GATE, rowCost: ROW_COST,
  forkMul: FORK_MUL, keyMul: KEY_MUL, sigMul: SIG_MUL, repickCost: REPICK_COST, nodes: NODES, dimWallPct: DIM_WALL_PCT, dimHours: DIM_MS / 3600000,
  trickleBase: TRICKLE_BASE, tearsHpPct: TEARS_HP_PCT, levelBelowPct: LEVEL_BELOW_PCT, levelAbovePct: LEVEL_ABOVE_PCT });

module.exports = { UNLOCK_LEVEL, CLASSES, NODES, BY_ID, PATHS, TREE, ROWS, COLS, BANDS, ROW_GATE, ROW_COST, FORK_MUL, KEY_MUL, SIG_MUL, REPICK_COST,
  DIM_WALL_PCT, DIM_MS, DIM_ATTACKER_BONUS, fresh, norm, rank, pathSpent, totalRanks, nextCost, rowGate, whyNot, learn, dimmed,
  fightAdd, pct, hasBreach, tearsForHp, levelMul, LEVEL_BELOW_PCT, LEVEL_ABOVE_PCT, TEARS_HP_PCT, trickle, view };
