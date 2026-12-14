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

const SHOPS = Object.freeze(['market', 'arena', 'spire', 'shady']);
const OPEN_LEVEL = Object.freeze({ market: 1, arena: 10, spire: 40, shady: 1 });   // Arena building 10, Swarm Spire card 40 (= client)
const WORLD_LEVEL = 20, ACADEMY_LEVEL = 20;   // shields / teleports need the World Map, resources and scrolls the Academy (both 20)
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
   fg:     1 completed glyph of your tier (one empty slot's whole fragment bill)          200 diamonds
   fn:     1 completed glyph of your next tier (Orange stays Orange)                       350 diamonds
   h1:     1-3 fragments of a 1-2 star hero                                                0.5 x one gold buy per fragment
   h3:     1-2 fragments of a 3 star hero (never mythical, never the 4 shop heroes)        30 diamonds per fragment */
const MARKET_IDS = Object.freeze(['g1', 'g2', 'fg', 'fn', 'h1', 'h3']);
const MARKET_GOLD_MUL = 0.5, MARKET_FULL_GEMS = Object.freeze({ fg: 200, fn: 350 }), MARKET_HERO3_GEMS = 30;
/* rotating items of the Arena and Spire shops (v2 #3: one price list - both coins earn about the same a day). L-scaled amounts:
   goldShopAmount (gsa) and resShopAmount (res). day = buys a day of that item. */
const COIN_POOL = Object.freeze([
  Object.freeze({ id: 'goldpouch', price: 150, day: 2, kind: 'gold' }),               // 3 x gsa: 10,600 / 51,000 at L30 / L70
  Object.freeze({ id: 'diamonds', price: 300, day: 1, kind: 'gems', arenaOnly: true }),  // 40 diamonds, Arena only (was 20 a day)
  Object.freeze({ id: 'glyphfrag', price: 250, day: 1, kind: 'glyph' }),              // a quarter slot at your top tier
  Object.freeze({ id: 'rescrate', price: 150, day: 1, kind: 'res', minL: ACADEMY_LEVEL }),   // 3 x res each: 2,200 / 16,300
  Object.freeze({ id: 'xppot', price: 150, day: 1, kind: 'xp' }),                     // L / 2 potions
  Object.freeze({ id: 'shield', price: 400, day: 1, kind: 'shield', minL: WORLD_LEVEL }),
]);
/* the Shady Market's rotating offers (diamonds). The War Chest stays fixed beside them (/api/shop/buy warchest, unchanged). */
const SHADY_POOL = Object.freeze([
  Object.freeze({ id: 'shields3', price: 550, day: 1, kind: 'shield', minL: WORLD_LEVEL }),
  Object.freeze({ id: 'teleport5', price: 500, day: 1, kind: 'tele', minL: WORLD_LEVEL }),
  Object.freeze({ id: 'arenacoins', price: 600, day: 1, kind: 'arenacoins', minL: OPEN_LEVEL.arena }),
  Object.freeze({ id: 'spirecoins', price: 600, day: 1, kind: 'spirecoins', minL: OPEN_LEVEL.spire }),
  Object.freeze({ id: 'reschest', price: 250, day: 3, kind: 'res', minL: ACADEMY_LEVEL }),   // 12 x res each = a War Chest's value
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
function spireStagePay(stage) { return 20 + 5 * (stage | 0); }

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
function rerollCost(shop, used, gsa) {
  if (shop === 'market') return (used + 1) * gsa;          // 1x .. 5x one gold buy
  if (shop === 'arena' || shop === 'spire') return 50 * (used + 1);   // 50 .. 250 coins
  return null; }                                            // the Shady Market has no re-roll
function payOf(shop) { return shop === 'market' ? null : shop === 'shady' ? 'gems' : 'coins'; }

/* ---- the roll ---- */
function rng(seed) { let x = (seed >>> 0) || 0x9e3779b9; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
function pickOne(r, a) { return a.length ? a[Math.floor(r() * a.length) % a.length] : null; }
/* cx (built by server.js for one player): { L, gsa, res, stamMax, shieldGems, minLevels, tierName(qi),
     heroes: [{k, stars, owned, frags, cost}] - every hero the Market may sell (never mythical, never the 4 shop heroes),
     glyphPairs(qi) -> [{fam, slot}] - the glyph families the player's own heroes use at that tier (slot = the board slot, for the art),
     fullGlyph(qi, r) -> {hero, slot, name, fam, list:[{key, quantity}]} | null } */
function usefulHeroes(cx) {   // v2 #5: heroes you own, or are a third of the way to summoning
  return cx.heroes.filter(h => h.owned || (h.frags | 0) * 3 >= Math.max(1, h.cost | 0)); }
function heroPick(cx, r, taken, stars) {
  const ok = h => !taken.has(h.k) && (!stars || (Array.isArray(stars) ? stars.includes(h.stars) : h.stars === stars));
  let pool = usefulHeroes(cx).filter(ok);
  if (pool.length < 2) pool = cx.heroes.filter(ok);   // a new account: any hero it can summon
  return pickOne(r, pool); }
function glyphItem(cx, r, qi, takenKeys) {
  let pairs = cx.glyphPairs(qi) || []; const fresh = pairs.filter(p => !takenKeys.has(cx.tierName(qi) + ' ' + p.fam)); if (fresh.length) pairs = fresh;
  const p = pickOne(r, pairs); if (!p) return null; const q = cx.tierName(qi);
  return { k: 'glyph', key: q + ' ' + p.fam, q, qi, fam: p.fam, art: p.slot, qty: GLYPH_FRAG_QTY[qi] | 0 || 1 }; }
function marketItem(id, cx, r, kept) {
  const top = glyphTopTier(cx.L, cx.minLevels), maxQ = cx.minLevels.length - 1, half = nice(MARKET_GOLD_MUL * cx.gsa);
  if (id === 'g1' || id === 'g2') { const g = glyphItem(cx, r, top, kept.keys); if (!g) return null;
    return Object.assign({ s: id, pay: 'gold', price: half }, g, { qty: 2 + (r() < 0.5 ? 1 : 0) }); }
  if (id === 'fg' || id === 'fn') { const qi = id === 'fg' ? top : Math.min(maxQ, top + 1), fg = cx.fullGlyph(qi, r);
    if (!fg) return null;   // no hero of yours has an empty slot at that tier today - the slot stays empty (st.x)
    return { s: id, k: 'fullglyph', hero: fg.hero, slot: fg.slot, name: fg.name, fam: fg.fam, art: fg.art, q: cx.tierName(qi), qi, list: fg.list,
      qty: fg.list.reduce((a, x) => a + (x.quantity | 0), 0), pay: 'gems', price: MARKET_FULL_GEMS[id] }; }
  if (id === 'h1') { const h = heroPick(cx, r, kept.heroes, [1, 2]); if (!h) return null; const qty = 1 + Math.floor(r() * 3) % 3;
    return { s: id, k: 'hero', hero: h.k, stars: h.stars, qty, pay: 'gold', price: qty * half }; }
  if (id === 'h3') { const h = heroPick(cx, r, kept.heroes, 3); if (!h) return null; const qty = 1 + (r() < 0.5 ? 1 : 0);
    return { s: id, k: 'hero', hero: h.k, stars: 3, qty, pay: 'gems', price: qty * MARKET_HERO3_GEMS }; }
  return null; }
function coinItem(shop, def, cx, r, keptKeys) {
  const o = { id: def.id, k: def.kind, pay: shop === 'shady' ? 'gems' : 'coins', price: def.price, day: def.day };
  if (def.kind === 'gold') o.amount = 3 * cx.gsa;
  else if (def.kind === 'gems') o.amount = 40;
  else if (def.kind === 'glyph') { const g = glyphItem(cx, r, glyphTopTier(cx.L, cx.minLevels), keptKeys); if (!g) return null; Object.assign(o, g); }
  else if (def.kind === 'res') o.each = (shop === 'shady' ? 12 : 3) * cx.res;
  else if (def.kind === 'xp') { o.tier = xpTier(cx.L); o.qty = shop === 'shady' ? cx.L * 2 : Math.max(1, Math.floor(cx.L / 2)); }
  else if (def.kind === 'shield') o.qty = shop === 'shady' ? 3 : 1;
  else if (def.kind === 'tele') o.qty = 5;
  else if (def.kind === 'arenacoins' || def.kind === 'spirecoins') o.amount = 3000;
  else if (def.kind === 'acadscrolls') o.qty = 5;
  else if (def.kind === 'stamina') o.amount = 2 * cx.stamMax;
  return o; }
function poolFor(shop, cx) { const L = cx.L;
  const src = shop === 'shady' ? SHADY_POOL : COIN_POOL.filter(d => !(d.arenaOnly && shop !== 'arena'));
  return src.filter(d => !d.minL || L >= d.minL); }
function rotatingItem(shop, id, cx, r, keptIds, keptKeys) {
  const pool = poolFor(shop, cx).filter(d => !keptIds.has(d.id)); if (!pool.length) return null;
  const def = pickOne(r, pool), it = coinItem(shop, def, cx, r, keptKeys); return it ? Object.assign({ s: id }, it) : null; }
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
    const kept = keptOf(out), r = rng(seedOf(id));
    let it = null;
    if (shop === 'market') it = marketItem(id, cx, r, kept);
    else if (id[0] === 'f') it = fixedItem(shop, id);
    else it = rotatingItem(shop, id, cx, r, kept.ids, kept.keys);
    if (it) out.push(it); }
  const order = slotIds(shop, 100).concat(['r4']);
  return out.sort((a, b) => order.indexOf(a.s) - order.indexOf(b.s)); }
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
function sig(it) { return [it.s, it.k, it.id || '', it.hero || '', it.key || '', it.qty | 0, it.amount | 0, it.each | 0, it.pay, it.price | 0].join(':'); }

module.exports = {
  SHOPS, OPEN_LEVEL, WORLD_LEVEL, ACADEMY_LEVEL, REROLL_MAX, FIXED_HEROES, FIXED_QTY, FIXED_PRICE, FIXED_DAY, HERO_QTY, HERO_GSA, GLYPH_GSA,
  GLYPH_FRAG_QTY, FULL_GLYPH_GEMS, WILD_FRAG3, MARKET_IDS, MARKET_GOLD_MUL, MARKET_FULL_GEMS, MARKET_HERO3_GEMS, nice, COIN_POOL, SHADY_POOL, SHADY_ROTATING,
  SPIRE_DAY_CAP, SPIRE_FIRST_MUL, SPIRE_STAGES, SPIRE_STORY_MIN_MS, SPIRE_SURVIVE_PER_MIN, spireStagePay,
  marketSlotIds, rotatingCount, slotIds, lockedSlots, glyphTopTier, xpTier, rerollCost, payOf, rng, usefulHeroes, rollSlots, isRotating, slotLeft, slotLimit, sig,
};
