'use strict';
/* v1533 THE DAILY SHOPS (Phil 14 Dec 2026, Open Projects/SHOP PITCH 14DEC2026.md + its v2 additions).
   Phil: "The shop needs to randomly refresh every 24 hours. It's different for every player" / "These rewards need to adapt to commander
   levels" / "Spire and arena keep the same heroes per day though" / "For market its one time buys. Once you buy the item its gone" /
   "Spire and arena its 10x 5 fragments per days allowed per hero" / "market ... should randomly sell glyphs, glyph fragments, and some hero
   fragments" / "They need to be fair, create incentive, but not imbalanced".
   Pure rules here: catalogues, prices, slot counts, the per-slot roll, re-roll costs and the Swarm Spire coin pay. server.js owns the
   ledger (led.shops, led.spire, led.spireCoins), the seed (srvSeed 'shop:<name>' = HMAC, per player, per game day, per slot), the
   purchase routes and the grants. Every amount is fixed when the day's stock is rolled, so what the screen shows is what the buy pays.
   The Guild Shop is not here - it stays exactly as it is (Phil). Nothing here ever lists a mythical hero or a mythical fragment. */
const SURV = require('./survivors-core.js');
const fs = require('fs'), path = require('path');
/* v5 (Phil 14 Dec 10:25: "make random generated lists per commander level"): every random stock is drawn from the list for the player's
   level bracket in server/shop-pools.json (made by tools/gen_shop_pools.js from the constants below + the server's level curves). Read once,
   lazily, so the generator can load this file before the JSON exists. */
let POOLS = null;
function pools() { if (!POOLS) POOLS = JSON.parse(fs.readFileSync(path.join(__dirname, 'shop-pools.json'), 'utf8')); return POOLS; }
function bracketOf(L) { const b = pools().brackets; for (let i = b.length - 1; i >= 0; i--) if ((L | 0) >= b[i].from) return b[i]; return b[0]; }

const SHOPS = Object.freeze(['market', 'arena', 'spire', 'shady']);
const OPEN_LEVEL = Object.freeze({ market: 1, arena: 10, spire: 40, shady: 1 });   // Arena building 10, Swarm Spire card 40 (= client)
const WORLD_LEVEL = 20, ACADEMY_LEVEL = 20;   // shields / teleports need the World Map, resources and scrolls the Academy (both 20)
const MARKET_REROLL_MUL = Object.freeze([0.5, 1, 1.5, 2, 2.5]);   // Phil 14 Dec 12:3x (was 1-5 gold buys)
const REROLL_MAX = 5;                         // v2 #1: max 5 paid re-rolls a shop a day, in the shop's own currency, never diamonds
const FIXED_HEROES = Object.freeze({ arena: Object.freeze(['grosk', 'zahri']), spire: Object.freeze(['meridian', 'oakmir']) });
const FIXED_QTY = 5, FIXED_PRICE = 500, FIXED_DAY = 10;   // Phil: "10x 5 fragments per days allowed per hero" (Arena was 12)
/* Market hero fragment bundles: 1-star x10, 2-star x8, 3-star x5 for 1x / 1.5x / 2x one Market gold buy (goldShopAmount(L)).
   The pitch's L30 / L70 prices (3,500 / 17,000 · 5,300 / 25,500 · 7,000 / 34,000) are these multipliers. */
const HERO_QTY = Object.freeze({ 1: 10, 2: 8, 3: 5 }), HERO_GSA = Object.freeze({ 1: 1, 2: 1.5, 3: 2 });
const GLYPH_GSA = 1.5;                        // glyph fragments 5,300 / 25,500 at L30 / L70 = 1.5x
/* about a quarter of one glyph slot's fragment bill, by tier (GLYPH_LADDER order). The pitch fixed Blue +2 = 2, Purple +2 = 12, Gold = 22,
   Orange = 65; the tiers between follow the same quarter-of-a-slot line (catalogue medians, SHOP INVENTORY part F). */
const GLYPH_FRAG_QTY = Object.freeze([1, 1, 1, 1, 1, 2, 4, 7, 12, 17, 22, 26, 33, 43, 55, 65]);
const FULL_GLYPH_GEMS = 250;                  // one empty slot's whole fragment bill, one tier below your top
const WILD_FRAG3 = Object.freeze({ qty: 10, gems: 150 });   // (v2 wildcard - the v3 Market has none; kept for the record)
/* v3 MARKET (Phil 14 Dec 09:50 + 10:00, SHOP PITCH v3): exactly 6 one-time slots -
   g1, g2: 2-3 glyph fragments of your tier (different families, for heroes you own)      0.5 x one Market gold buy (1,800 / 8,500 at L30 / L70)
   fg:     1 completed glyph of your tier (one empty slot's whole fragment bill)          500 diamonds (was 200)
   fn:     1 completed glyph of your next tier (Orange stays Orange)                       900 diamonds (was 350)
   h1:     1-3 fragments of a 1-2 star hero                                                20 / 30 diamonds per fragment by the hero's stars
   h3:     1-2 fragments of a 3 star hero (never mythical, never the 4 shop heroes)        50 diamonds per fragment
   v1533 (Phil 14 Dec 12:0x): every Market hero fragment is diamonds, per fragment by the hero's stars - 1-star 20, 2-star 30, 3-star 50 -
   the same at every level (flat). The re-roll stays gold. */
const MARKET_IDS = Object.freeze(['g1', 'g2', 'fg', 'fn', 'h1', 'h3']);
const MARKET_GOLD_MUL = 0.5, MARKET_FULL_GEMS = Object.freeze({ fg: 500, fn: 900 })   /* v1533 balance (Ember SHOP PITCH MATH 8c C6/C7): 200 / 350 undercut the Diamond Pool's 20%-for-300 wish ~7.5x */, MARKET_HERO_GEMS = Object.freeze({ 1: 20, 2: 30, 3: 50 }), MARKET_HERO3_GEMS = MARKET_HERO_GEMS[3];
/* rotating items of the Arena and Spire shops (v2 #3: one price list - both coins earn about the same a day). L-scaled amounts:
   goldShopAmount (gsa) and resShopAmount (res). day = buys a day of that item. */
const COIN_POOL = Object.freeze([
  Object.freeze({ id: 'goldpouch', price: 250, day: 2, kind: 'gold' }),               // 3 x gsa: 10,600 / 51,000 at L30 / L70 (Phil 14 Dec 12:3x: 150 -> 250 coins)
  Object.freeze({ id: 'diamonds', price: 300, day: 1, kind: 'gems', arenaOnly: true }),  // 40 diamonds, Arena only (was 20 a day)
  Object.freeze({ id: 'glyphfrag', price: 700, day: 1, kind: 'glyph' }),              // 1/8 of a slot's bill at your top tier, 700 coins (v1533 balance C4 + Phil 14 Dec 12:3x; was a quarter slot for 250)
  Object.freeze({ id: 'rescrate', price: 150, day: 1, kind: 'res', minL: ACADEMY_LEVEL }),   // 2 mine hauls in total, split over the 4 resources (Phil 14 Dec 13:4x)
  Object.freeze({ id: 'xppot', price: 150, day: 1, kind: 'xp' }),                     // L / 2 potions
  Object.freeze({ id: 'shield', price: 400, day: 1, kind: 'shield', minL: WORLD_LEVEL }),
]);
/* the Shady Market's rotating offers (diamonds). The War Chest stays fixed beside them (/api/shop/buy warchest, unchanged). */
const SHADY_POOL = Object.freeze([
  Object.freeze({ id: 'shields3', price: 550, day: 1, kind: 'shield', minL: WORLD_LEVEL }),
  Object.freeze({ id: 'teleport5', price: 1500, day: 1, kind: 'tele', minL: WORLD_LEVEL }),   // 5 scrolls, 300 diamonds each (Phil 15 Dec: was 500 for 5)
  Object.freeze({ id: 'arenacoins', price: 600, day: 1, kind: 'arenacoins', minL: OPEN_LEVEL.arena }),
  Object.freeze({ id: 'spirecoins', price: 600, day: 1, kind: 'spirecoins', minL: OPEN_LEVEL.spire }),
  Object.freeze({ id: 'reschest', price: 120, day: 1, kind: 'res', minL: ACADEMY_LEVEL }),   // 4 mine hauls in total, split over the 4 resources (Phil 14 Dec 13:4x)
  Object.freeze({ id: 'acadscrolls', price: 120, day: 1, kind: 'acadscrolls', minL: ACADEMY_LEVEL }),
  Object.freeze({ id: 'xpcrate', price: 200, day: 1, kind: 'xp' }),                   // L x 2 potions
  Object.freeze({ id: 'feast', price: 250, day: 1, kind: 'stamina' }),                // 2 full stamina bars
]);
const SHADY_ROTATING = 3;
/* ---- the Swarm Spire's Spire Coins ---- */
const SPIRE_DAY_CAP = 1000;                   // about an Arena day, so both coins buy about the same
const SPIRE_FIRST_MUL = 5;
const SPIRE_STAGES = SURV.STAGES;
/* a Story stage is cleared by killing the stage boss, who only comes at STORY_SECONDS (30:00) of run time; run time never runs ahead of the
   clock (the frame steps at most 0.25 s a frame and holds while paused), so no clear can come sooner than 30:00 after the run's token. 5 s of
   slack covers the token reply arriving after the run began. */
const SPIRE_STORY_MIN_MS = SURV.STORY_SECONDS * 1000 - 5000;
const SPIRE_SURVIVE_PER_MIN = 10;
/* v1576 (Phil 18 Dec: "cap Spire at 3 attempts per day ... save and quit and coming back ... that's still 1 attempt"): a NEW run (POST
   /api/spire/run/start, Story or Survive) uses one attempt of the game day (09:00 ET reset, nyDayKey); Continue of a saved run uses none. */
const SPIRE_DAY_RUNS = 3;
function spireStagePay(stage) { return 20 + 5 * (stage | 0); }
/* v4 (Phil 14 Dec 10:15: "buy items from it with spire points or to buy upgrades for future spire runs"): the Spire Shop's second tab,
   RUN UPGRADES - permanent, bought one level at a time with Spire Coins, kept on the account, and they work only inside Swarm Spire runs
   (survivors-core.js reads them from the run token: SurvivorsCore.applyUps). per = the effect of one level. Everything = 23,100 coins. */
const SPIRE_UPS = Object.freeze([
  Object.freeze({ id: 'vitality',   per: 0.05, cost: Object.freeze([200, 400, 700, 1100, 1600]) }),   // +5% max health
  Object.freeze({ id: 'might',      per: 0.04, cost: Object.freeze([200, 400, 700, 1100, 1600]) }),   // +4% damage
  Object.freeze({ id: 'insight',    per: 0.05, cost: Object.freeze([200, 400, 700, 1100, 1600]) }),   // +5% XP from gems
  Object.freeze({ id: 'swiftness',  per: 0.03, cost: Object.freeze([300, 600, 1000]) }),              // +3% move speed
  Object.freeze({ id: 'magnet',     per: 0.15, cost: Object.freeze([200, 400, 700]) }),               // +15% pickup range
  Object.freeze({ id: 'reroll',     per: 1,    cost: Object.freeze([500, 1000, 1500]) }),             // +1 re-roll of the level-up choices a run
  Object.freeze({ id: 'headstart',  per: 1,    cost: Object.freeze([800, 1600]) }),                   // start the run 1 level higher
  Object.freeze({ id: 'secondwind', per: 0.5,  cost: Object.freeze([2500]) }),                        // come back once a run at 50% health
]);
/* the levels kept on the ledger (led.spireUps), cleaned: every known upgrade 0..its top, nothing else (an old ledger has none = all 0) */
function spireUpsNorm(o) { const out = {}; o = (o && typeof o === 'object') ? o : {};
  for (const u of SPIRE_UPS) out[u.id] = Math.max(0, Math.min(u.cost.length, Math.floor(+o[u.id] || 0))); return out; }
/* the tab's view: each upgrade's level, top, the next level's cost (null at MAX) */
function spireUpsView(o) { const lv = spireUpsNorm(o);
  return SPIRE_UPS.map(u => ({ id: u.id, lv: lv[u.id], max: u.cost.length, per: u.per, next: lv[u.id] < u.cost.length ? u.cost[lv[u.id]] : null })); }

/* ---- level rules ---- */
function marketSlotIds(L) { return MARKET_IDS.slice(); }   // v3: always the same 6 (the v2 growth to 7 / 8 and the wildcard are gone)
function rotatingCount(L) { return L >= 70 ? 4 : L >= 40 ? 3 : L >= 10 ? 2 : 0; }   // v2 #2: Arena/Spire 2 at L10, 3 at L40, 4 at L70
function slotIds(shop, L) {
  if (shop === 'market') return marketSlotIds(L);
  if (shop === 'shady') return ['r1', 'r2', 'r3'];
  const o = ['f1', 'f2']; for (let i = 1; i <= Math.max(2, rotatingCount(L)); i++) o.push('r' + i); return o; }
/* the slots this level does not hold yet, each with the level that opens it (shown as locked cards: SHOP-SLOT-NOTES level lock) */
function lockedSlots(shop, L) { const have = slotIds(shop, L), out = [];
  for (const id of slotIds(shop, 100)) if (!have.includes(id)) { let at = L + 1; while (at < 100 && !slotIds(shop, at).includes(id)) at++; out.push({ s: id, L: at }); }
  return out; }
function glyphTopTier(L, minLevels) { let q = 0; for (let i = 0; i < minLevels.length; i++) if ((minLevels[i] | 0) <= L) q = i; return q; }
function xpTier(L) { return L >= 60 ? 'major' : L >= 30 ? 'greater' : 'minor'; }
function round10(x) { return Math.max(10, Math.round(x / 10) * 10); }
function nice(x) { return x >= 1000 ? Math.round(x / 100) * 100 : round10(x); }   // 1,767 -> 1,800; 8,500 -> 8,500; 640 -> 640
/* the Market's gold slot price at a level (the bracket's spec: half a gold buy, flattened from L80, floored) and that floor alone */
function marketSlotGold(L, gsa) { const p = Object.assign({}, bracketOf(L).market.g1.price); delete p.mul; return amt(p, { L, gsa, res: 0, stamMax: 0 }); }   // the base slot (without the glyph slots' mul)
function marketGoldFloor(L) { const p = bracketOf(L).market.g1.price; return p && p.minPts ? amt({ minPts: p.minPts, nice: true }, { L, gsa: 0, res: 0, stamMax: 0 }) : 0; }
function rerollCost(shop, used, gsa, L) {
  if (shop === 'market') { if (L == null) return nice(MARKET_REROLL_MUL[Math.min(used, MARKET_REROLL_MUL.length - 1)] * gsa);   // (no level: the old gold-buy base)
    return nice(Math.max(MARKET_REROLL_MUL[Math.min(used, MARKET_REROLL_MUL.length - 1)] * marketSlotGold(L, gsa), marketGoldFloor(L))); }   // 0.5x .. 2.5x the Market's gold SLOT, never under the 0.03-day floor (coordinator 14 Dec)
  if (shop === 'arena' || shop === 'spire') return 50 * (used + 1);   // 50 .. 250 coins
  return null; }                                            // the Shady Market has no re-roll
function payOf(shop) { return shop === 'market' ? null : shop === 'shady' ? 'gems' : 'coins'; }

/* ---- the roll ---- */
function rng(seed) { let x = (seed >>> 0) || 0x9e3779b9; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
function pickOne(r, a) { return a.length ? a[Math.floor(r() * a.length) % a.length] : null; }
/* a weighted pick: from a {key: weight} map (returns the key) or an array of {weight} entries (returns the entry) */
function pickW(r, w) {
  const ents = Array.isArray(w) ? w.map(x => [x, +x.weight || 0]) : Object.keys(w).map(k => [k, +w[k] || 0]);
  const tot = ents.reduce((a, e) => a + Math.max(0, e[1]), 0); if (!(tot > 0)) return null;
  let x = r() * tot; for (const [v, wt] of ents) { if (wt <= 0) continue; if (x < wt) return v; x -= wt; }
  return ents.filter(e => e[1] > 0).pop()[0]; }
/* a pool amount / price spec at the player's level: a number, or {gsa, res, L, stamMax} parts summed, then floor / min / nice */
/* one v1533 mine haul at a level: the v1533 mineHaulBase formula at the mine level a player of that level reaches (L / 10, 1..10) - Phil 14 Dec 13:4x
   sizes the shop resource items in hauls. v1535 raised what a mine TRIP pays (server/mine-haul.js) but the shop crates stay exactly as v1533
   (coordinator 14 Dec), so this keeps the old formula on purpose (tests/test_shop_pools_1533.js holds it) */
function mineHaul(L) { const m = Math.max(1, Math.min(10, Math.ceil((L | 0) / 10))); return Math.round((40 + m * 55) * (1 + (m - 1) * 0.18)); }
function amt(spec, cx) { if (typeof spec === 'number') return spec; if (!spec || typeof spec !== 'object') return 0;
  let v = (+spec.gsa || 0) * cx.gsa + (+spec.res || 0) * cx.res + (+spec.L || 0) * cx.L + (+spec.stamMax || 0) * cx.stamMax + (+spec.shield || 0) * (cx.shieldGems || 0) + (+spec.haul || 0) * mineHaul(cx.L);
  if (Array.isArray(spec.lin)) { const [L0, v0, L1, v1] = spec.lin; v += v0 + (Math.max(L0, Math.min(L1, cx.L)) - L0) * (v1 - v0) / (L1 - L0); }   // a straight line from (L0, v0) to (L1, v1)
  if (spec.floor) v = Math.floor(v); if (spec.min != null) v = Math.max(+spec.min, v); if (spec.max != null) v = Math.min(+spec.max, v);
  if (Array.isArray(spec.minPts) && spec.minPts.length) { const p = spec.minPts, L = cx.L; let m = p[0][1];   // a level floor: straight lines between [L, min] points
    for (let i = 0; i < p.length; i++) { if (L >= p[i][0]) m = p[i][1]; if (i + 1 < p.length && L >= p[i][0] && L < p[i + 1][0]) { m = p[i][1] + (L - p[i][0]) * (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]); break; } }
    if (L >= p[0][0]) v = Math.max(v, m); }
  if (spec.nice) v = nice(v);
  if (spec.mul != null) v *= +spec.mul;   // mul: a multiple of the finished base price (the Market glyph slots = 1 x the gold slot)
  return Math.round(v); }
/* your glyph tier, from the bracket's list: the highest listed tier your level allows */
function tierIn(tiers, cx) { let q = tiers[0] | 0; for (const t of tiers) if ((cx.minLevels[t] | 0) <= cx.L && t > q) q = t; return q; }
/* cx (built by server.js for one player): { L, gsa, res, stamMax, shieldGems, minLevels, tierName(qi),
     heroes: [{k, stars, owned, frags, cost}] - every hero the Market may sell (never mythical, never the 4 shop heroes),
     glyphPairs(qi) -> [{fam, slot}] - the glyph families the player's own heroes use at that tier (slot = the board slot, for the art),
     fullGlyph(qi, r) -> {hero, slot, name, fam, list:[{key, quantity}]} | null } */
function usefulHeroes(cx) {   // v2 #5: heroes you own, or are a third of the way to summoning
  return cx.heroes.filter(h => h.owned || (h.frags | 0) * 3 >= Math.max(1, h.cost | 0)); }
function heroPick(cx, r, taken, stars) {
  const ex = pools().exclude || [];
  const ok = h => !taken.has(h.k) && !ex.includes(h.k) && (!stars || (Array.isArray(stars) ? stars.includes(h.stars) : h.stars === stars));
  let pool = usefulHeroes(cx).filter(ok);
  if (pool.length < 2) pool = cx.heroes.filter(ok);   // a new account: any hero it can summon
  return pickOne(r, pool); }
function glyphItem(cx, r, qi, takenKeys) {
  let pairs = cx.glyphPairs(qi) || []; const fresh = pairs.filter(p => !takenKeys.has(cx.tierName(qi) + ' ' + p.fam)); if (fresh.length) pairs = fresh;
  const p = pickOne(r, pairs); if (!p) return null; const q = cx.tierName(qi);
  return { k: 'glyph', key: q + ' ' + p.fam, q, qi, fam: p.fam, art: p.slot, qty: GLYPH_FRAG_QTY[qi] | 0 || 1 }; }
function marketItem(id, cx, r, kept) {
  const def = bracketOf(cx.L).market[id]; if (!def) return null;
  const maxQ = cx.minLevels.length - 1, top = tierIn(def.tiers || [glyphTopTier(cx.L, cx.minLevels)], cx);
  if (def.kind === 'glyph') { const g = glyphItem(cx, r, top, kept.keys); if (!g) return null;
    return Object.assign({ s: id, pay: def.pay, price: amt(def.price, cx) }, g, { qty: def.qtyByTier ? (def.qtyByTier[top] | 0) || 2 : +pickW(r, def.qty) || 1 }); }   // qtyByTier: 1/8 of the tier's one-slot bill (v1533 balance C5)
  if (def.kind === 'fullglyph') { const qi = def.tier === 'next' ? Math.min(maxQ, top + 1) : top, fg = cx.fullGlyph(qi, r);
    if (!fg) return null;   // no hero of yours has an empty slot at that tier today - the slot stays empty (st.x)
    return { s: id, k: 'fullglyph', hero: fg.hero, slot: fg.slot, name: fg.name, fam: fg.fam, art: fg.art, q: cx.tierName(qi), qi, list: fg.list,
      qty: fg.list.reduce((a, x) => a + (x.quantity | 0), 0), pay: def.pay, price: amt(def.price, cx) }; }
  if (def.kind === 'hero') {
    const first = +pickW(r, def.stars), order = [first].concat(Object.keys(def.stars).map(Number).filter(s => s !== first && def.stars[s] > 0));
    let h = null; for (const st of order) { h = heroPick(cx, r, kept.heroes, st); if (h) break; }   // no hero of that star left: the bracket's other stars
    if (!h) return null; const qty = +pickW(r, def.qty) || 1;
    return { s: id, k: 'hero', hero: h.k, stars: h.stars, qty, pay: def.pay, price: def.byStars ? qty * (def.byStars[h.stars] | 0) : def.each ? qty * amt(def.price, cx) : amt(def.price, cx) }; }   // byStars: diamonds per fragment by the hero's stars (v1533)
  return null; }
function coinItem(shop, def, cx, r, keptKeys) {
  const o = { id: def.id, k: def.kind, pay: shop === 'shady' ? 'gems' : 'coins', price: amt(def.price, cx), day: def.day };
  if (def.kind === 'glyph') { const qi = tierIn(def.tiers, cx), g = glyphItem(cx, r, qi, keptKeys); if (!g) return null;
    Object.assign(o, g); o.qty = (def.qtyByTier && def.qtyByTier[qi]) | 0 || 1; if (def.priceByTier && def.priceByTier[qi] > 0) o.price = def.priceByTier[qi] | 0; return o; }
  if (def.amount != null) o.amount = amt(def.amount, cx);
  if (def.each != null) o.each = amt(def.each, cx);
  if (def.qty != null) o.qty = amt(def.qty, cx);
  if (def.tier) o.tier = def.tier;
  return o; }
function poolFor(shop, cx) { return (bracketOf(cx.L)[shop] || []).filter(d => !d.minL || cx.L >= d.minL); }
function rotatingItem(shop, id, cx, r, keptIds, keptKeys) {
  const pool = poolFor(shop, cx).filter(d => !keptIds.has(d.id)); if (!pool.length) return null;
  const def = pickW(r, pool), it = def && coinItem(shop, def, cx, r, keptKeys); return it ? Object.assign({ s: id }, it) : null; }
function fixedItem(shop, id) { const hero = FIXED_HEROES[shop][id === 'f1' ? 0 : 1];
  return { s: id, k: 'hero', hero, stars: 3, qty: FIXED_QTY, pay: 'coins', price: FIXED_PRICE, day: FIXED_DAY, fixed: true }; }
function keptOf(slots) { const heroes = new Set(), keys = new Set(), ids = new Set();
  for (const it of slots) { if (!it) continue; if (it.k === 'hero' && !it.fixed) heroes.add(it.hero); if (it.key) keys.add(it.key); if (it.id) ids.add(it.id); }
  return { heroes, keys, ids }; }
/* roll the slots `ids` of one shop into `slots` (kept ones stay). seedOf(slotId) -> uint32. Deterministic: the same seeds, level and
   holdings give the same stock. */
function rollSlots(shop, cx, ids, slots, seedOf) {
  const out = slots.slice();
  for (const id of ids) {
    const at = out.findIndex(x => x && x.s === id); if (at >= 0) out.splice(at, 1);
    const kept = keptOf(out), seed = seedOf(id), r = rng(seed);
    let it = null;
    if (shop === 'market') it = marketItem(id, cx, r, kept);
    else if (id[0] === 'f') it = fixedItem(shop, id);
    else it = rotatingItem(shop, id, cx, r, kept.ids, kept.keys);
    if (it) out.push(applyDeal(shop, it, seed)); }
  const order = slotIds(shop, 100).concat(['r4']);
  return out.sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s)); }
/* DEALS (Phil 15 Dec): every time a Market or Shady Market item is rolled (the 09:00 ET restock and each paid Market re-roll) it has a
   10 % chance to be a deal; a deal then rolls a 6-sided die: 1 = 10 % off ... 6 = 60 % off. Never the Arena or Spire shops (Phil 15 Dec).
   Its own stream: the deal seed is a mix of the slot's seed, so the item choice itself is exactly what it was without deals. A deal slot
   keeps full (the old price) and off (10-60); price is the deal price, so the buy charges it like any slot. Old ledgers: no off = no deal. */
const DEAL_SHOPS = Object.freeze(['market', 'shady']);
const DEAL_CHANCE = 0.1, DEAL_STEP = 10;
function dealSeed(seed) { let h = ((seed >>> 0) ^ 0x6d2b79f5) >>> 0;   // murmur3 fmix32 of the slot seed, salted - a separate stream
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return (h ^ (h >>> 16)) >>> 0; }
function dealRoll(seed) { const r = rng(dealSeed(seed)); if (r() >= DEAL_CHANCE) return 0; return (1 + Math.floor(r() * 6) % 6) * DEAL_STEP; }   // 0 = no deal, else 10..60
/* the deal price: rounded like the shop rounds (nice) from 100 up, to the unit below; always at least 1 and always under the full price */
function dealPrice(full, off) { full = full | 0; off = off | 0; if (!(off > 0) || full <= 1) return full;
  const raw = full * (100 - off) / 100; let p = full >= 100 ? nice(raw) : Math.round(raw);
  if (p >= full) p = Math.round(raw); if (p >= full) p = full - 1; return Math.max(1, p); }
/* set a slot's price from its full price, keeping its deal (used by the roll and by an in-place re-price of today's stock) */
function priceWithDeal(it, full) { if (it.off > 0) { it.full = full; it.price = dealPrice(full, it.off); } else { delete it.full; delete it.off; it.price = full; } return it; }
function applyDeal(shop, it, seed) { if (!it || !DEAL_SHOPS.includes(shop) || !(it.price > 1)) return it; const off = dealRoll(seed);
  if (off > 0) { it.off = off; priceWithDeal(it, it.price | 0); } return it; }
function isRotating(shop, it) { return !it.fixed; }
/* how many more of a slot can be bought today: Market one-time; fixed heroes 10 a day; a rotating item its own day cap, counted by item id
   (so a re-roll can never reset an item's daily cap) */
function slotLeft(shop, st, it) {
  const n = (st.n && st.n[it.s]) | 0;
  if (shop === 'market') return Math.max(0, 1 - n);
  if (it.fixed) return Math.max(0, (it.day | 0) - n);
  return Math.max(0, (it.day | 0) - ((st.ic && st.ic[it.id]) | 0)); }
function slotLimit(shop, it) { return shop === 'market' ? 1 : (it.day | 0); }
/* a stable signature of what a slot sells: the client sends it with a buy, so a buy can never land on a different item (after a re-roll
   or a new day) than the one the player tapped */
function sig(it) { return [it.s, it.k, it.id || '', it.hero || '', it.key || '', it.qty | 0, it.amount | 0, it.each | 0, it.pay, it.price | 0].join(':') + (it.off > 0 ? ':-' + (it.off | 0) : ''); }

module.exports = {
  SHOPS, OPEN_LEVEL, WORLD_LEVEL, ACADEMY_LEVEL, REROLL_MAX, MARKET_REROLL_MUL, FIXED_HEROES, FIXED_QTY, FIXED_PRICE, FIXED_DAY, HERO_QTY, HERO_GSA, GLYPH_GSA,
  GLYPH_FRAG_QTY, FULL_GLYPH_GEMS, WILD_FRAG3, MARKET_IDS, MARKET_GOLD_MUL, MARKET_FULL_GEMS, MARKET_HERO_GEMS, MARKET_HERO3_GEMS, nice, COIN_POOL, SHADY_POOL, SHADY_ROTATING,
  SPIRE_UPS, spireUpsNorm, spireUpsView, SPIRE_DAY_CAP, SPIRE_FIRST_MUL, SPIRE_STAGES, SPIRE_STORY_MIN_MS, SPIRE_SURVIVE_PER_MIN, SPIRE_DAY_RUNS, spireStagePay,
  pools, bracketOf, pickW, amt, marketSlotIds, rotatingCount, slotIds, lockedSlots, glyphTopTier, xpTier, rerollCost, mineHaul, marketSlotGold, marketGoldFloor, payOf, rng, usefulHeroes, rollSlots, DEAL_SHOPS, DEAL_CHANCE, dealSeed, dealRoll, dealPrice, priceWithDeal, applyDeal, isRotating, slotLeft, slotLimit, sig,
};
