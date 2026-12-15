#!/usr/bin/env node
'use strict';
/* v1533 v5 (Phil 14 Dec 10:25: "I want it to scale per commander level so make random generated lists per commander level").
   Writes server/shop-pools.json: one list per commander-level bracket (1-9, 10-19, ... 90-99, 100) for every shop's random stock
   (the Market's 6 slots, the Arena / Spire rotating items, the Shady Market's rotating offers). Built from the game's own numbers:
   GLYPH_MIN_LEVEL (glyph tier by level) and the gold / resource buy curves (goldShopAmount, resShopAmount) from server.js, and the
   catalogues + agreed prices in server/daily-shops.js (Market v3, COIN_POOL, SHADY_POOL). The file is data: hand-edit any line, and
   tests/test_shop_pools_1533.js holds generator output == the checked-in file (run this again after changing the generator).
     node tools/gen_shop_pools.js          write server/shop-pools.json
     node tools/gen_shop_pools.js --check  exit 1 if the checked-in file differs from what the generator makes
   Amount / price specs: a number is that number; an object is a sum of level-curve parts at the player's own level -
     {gsa:x} x one gold buy, {res:x} x one resource buy, {L:x} x commander level, {stamMax:x} x the stamina bar; then floor / min / nice
   (nice = 1,767 -> 1,800). Weights are relative (how often); an item with no entry in a bracket cannot appear there. */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'server', 'shop-pools.json');
const D = require(path.join(ROOT, 'server', 'daily-shops.js'));
const ACAD = require(path.join(ROOT, 'server', 'academy-economy.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const grab = re => { const m = SRC.match(re); if (!m) throw new Error('server.js: ' + re + ' not found'); return m[1]; };
const GLYPH_MIN_LEVEL = JSON.parse('[' + grab(/const GLYPH_MIN_LEVEL=Object\.freeze\(\[([^\]]*)\]\)/) + ']');
const GLYPH_LADDER = JSON.parse(grab(/const GLYPH_LADDER=Object\.freeze\((\[[^\]]*\])\)/).replace(/'/g, '"'));
const SKILL_UP_BASE = JSON.parse(grab(/const SKILL_UP_BASE_SRV=(\[[^\]]*\])/)), SKILL_R = +grab(/SKILL_COST_R_SRV=([0-9.]+)/);
const SHOP_ONLY = ['grosk', 'zahri', 'meridian', 'oakmir'];   // = server SHOP_ONLY_HEROES (ARENA_ONLY_HEROES + SPIRE_SHOP_HEROES)
const MYTHIC = JSON.parse(grab(/const POOL_MYTHIC=(\[[^\]]*\])/).replace(/'/g, '"'));
// the same curves as server.js goldShopAmount / resShopAmount (only for the example line of each bracket)
function goldShopAmount(level) { const lv = Math.max(1, Math.min(99, (level | 0) - 1)); return SKILL_UP_BASE.reduce((s, b) => s + Math.round(b * Math.pow(SKILL_R, lv - 1)), 0); }
function resShopAmount(level) { return Math.max(100, Math.round(ACAD.levelCost(Math.max(1, Math.min(120, level | 0))) * 0.01) * 10); }
const topTier = L => D.glyphTopTier(L, GLYPH_MIN_LEVEL);
/* v1533 balance (Ember SHOP PITCH MATH 8c C5): the Market's glyph-fragment count = 1/8 of the MEDIAN one-slot fragment bill of the tier,
   min 2, cap 30 - the bill counted like server.js g2BuildCost (the recipe's fragments + every Sub-Glyph built inline from its fragments:
   plain 3 / Superior 4 / Rare 5 / Mythic 6, Worldfire +2), over every glyph of that tier in server/glyph-source.json */
const GLYPH_BILL = (() => { const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'glyph-source.json'), 'utf8')), by = {}, FR = /^(\d+)\s*[×x]\s*(.+?)\s+Fragments$/;
  for (const d of raw) { let n = 0; for (const part of d.recipeText.split(' + ').map(s => s.trim())) { const fm = FR.exec(part); if (fm) { n += +fm[1]; continue; }
    const sm = /^(?:(Rare|Superior|Mythic)\s+)?(.+?)\s+(\w+)\s+Sub-Glyph$/.exec(part); if (sm) n += { '': 3, Superior: 4, Rare: 5, Mythic: 6 }[sm[1] || ''] + (sm[2] === 'Worldfire' ? 2 : 0); }
    (by[d.quality] = by[d.quality] || []).push(n); }
  return GLYPH_LADDER.map(q => { const a = (by[q] || [0]).slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }); })();
const marketFragQty = qi => Math.max(2, Math.min(30, Math.round(GLYPH_BILL[qi] / 8)));
/* STRICT (coordinator 14 Dec, Phil: no purchase too cheap, the Diamond Pool stays worth using): from L20 up the Market glyph slot returns at most
   POOL_MAX_X times the Diamond Pool's glyph return per diamond - a 300-diamond wish = GEM_ODDS.glyphFull of a completed glyph; Market gold is
   valued at the War Chest rate (250 diamonds for 12.5 gold buys = 20 diamonds a gold buy). So count <= X x chance/300 x bill x slot-diamonds,
   checked at every level of the bracket where that tier is the slot's tier; min 1, never 0. Below L20 the 1/8 rule stays (a whole bill is 3-5). */
const POOL_GLYPH_CHANCE = +grab(/const GEM_ODDS=Object\.freeze\(\{[^}]*glyphFull:([0-9.]+)/), POOL_WISH = 300, POOL_MAX_X = 3, POOL_FROM_L = 20, DIA_PER_GOLD_BUY = 250 / 12.5;
function strictFragQty(qi, b, price) { let q = marketFragQty(qi);
  for (let L = Math.max(b.from, POOL_FROM_L); L <= b.to; L++) { if (topTier(L) !== qi) continue; const gsa = goldShopAmount(L), dia = D.amt(price, { L, gsa, res: 0, stamMax: 0 }) / gsa * DIA_PER_GOLD_BUY;
    q = Math.min(q, Math.max(1, Math.floor(POOL_MAX_X * POOL_GLYPH_CHANCE / POOL_WISH * GLYPH_BILL[qi] * dia))); }
  return q; }
/* v1533 balance (C8): from L80 the Market's gold slot follows a straight line from its L80 price to 16,000 at L100 (the gold-buy curve
   outruns campaign gold there; half a gold buy at L100 was 28,000) */
/* Phil 14 Dec 12:3x "we don't want these purchases to be too cheap": no Market gold slot under 0.03 days of free gold - 0.03 x the LOW end of
   Ember's free-gold model (SHOP PITCH MATH 14DEC2026 sec 1: 35k / 75k / 110k / 210k / 350k a day at L10 / 30 / 50 / 70 / 100), the same model
   tests/test_shop_value_1533.js holds every shop item to. Below L10 there is no model, so no floor. */
const GOLD_SLOT_FLOOR = [[10, 1050], [30, 2250], [50, 3300], [70, 6300], [100, 10500]];
const GOLD_FLAT_FROM = 80, GOLD_AT_100 = 16000;   // from L80: half a gold buy at 80 (12,600) on a straight line to 16,000 at 100 - no dip at 79 -> 80

const BRACKETS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(from => ({ from, to: from === 1 ? 9 : from === 100 ? 100 : from + 9 }));
const W = (...pairs) => { const o = {}; for (let i = 0; i < pairs.length; i += 2) if (pairs[i + 1] > 0) o[pairs[i]] = pairs[i + 1]; return o; };

function market(b, i) {
  const tiers = []; for (let q = topTier(b.from); q <= topTier(b.to); q++) tiers.push(q);
  const half = Object.assign(b.from >= GOLD_FLAT_FROM ? { lin: [GOLD_FLAT_FROM, D.nice(D.MARKET_GOLD_MUL * goldShopAmount(GOLD_FLAT_FROM)), 100, GOLD_AT_100] } : { gsa: D.MARKET_GOLD_MUL },
    b.to >= 10 ? { minPts: GOLD_SLOT_FLOOR } : {}, { nice: true });
  const gPrice = Object.assign({}, half, { mul: 2 }), fragQty = {}; for (const q of tiers) fragQty[q] = strictFragQty(q, b, gPrice);
  // slot 5: 1-3 fragments of a 1-2 star hero - 1-star leads early, 2-star later, 1-star drops out from 70 (it no longer matters there)
  const h1Stars = i <= 1 ? W(1, 3, 2, 1) : i <= 3 ? W(1, 1, 2, 1) : i <= 6 ? W(1, 1, 2, 3) : W(2, 1);
  // slot 6: 1-2 fragments of a 3-star hero - two fragments get likelier as the level climbs
  const h3Qty = i <= 2 ? W(1, 3, 2, 1) : i <= 5 ? W(1, 1, 2, 1) : W(1, 1, 2, 3);
  return {
    /* Ember recheck R1 (coordinator 14 Dec): the glyph-fragment slots cost 1 x the Market gold slot (2 x the base half-buy line, its L80+ shape and floor) */
    g1: { kind: 'glyph', tiers, qtyByTier: fragQty, pay: 'gold', price: gPrice },
    g2: { kind: 'glyph', tiers, qtyByTier: Object.assign({}, fragQty), pay: 'gold', price: Object.assign({}, gPrice) },
    fg: { kind: 'fullglyph', tier: 'top', tiers, pay: 'gems', price: D.MARKET_FULL_GEMS.fg },
    fn: { kind: 'fullglyph', tier: 'next', tiers, pay: 'gems', price: D.MARKET_FULL_GEMS.fn },
    h1: { kind: 'hero', stars: h1Stars, qty: W(1, 1, 2, 1, 3, 1), pay: 'gems', byStars: { 1: D.MARKET_HERO_GEMS[1], 2: D.MARKET_HERO_GEMS[2] }, each: true },   // Phil 14 Dec: diamonds by stars, flat
    h3: { kind: 'hero', stars: W(3, 1), qty: h3Qty, pay: 'gems', byStars: { 3: D.MARKET_HERO_GEMS[3] }, each: true },
  }; }

/* the amount each catalogue item pays (the agreed v2 numbers) and its weight by bracket index i */
function coinEntry(shop, def, b, i) {
  const o = { id: def.id, kind: def.kind, price: def.price, day: def.day };
  if (def.kind === 'res') o.day = 1;   // Phil 14 Dec 12:3x: one resource chest / crate a day
  const shady = shop === 'shady';
  switch (def.kind) {
    case 'gold': o.amount = { gsa: 3 }; break;
    case 'gems': o.amount = 40; break;
    case 'glyph': { o.tiers = []; for (let q = topTier(b.from); q <= topTier(b.to); q++) o.tiers.push(q);
      o.qtyByTier = {}; for (const q of o.tiers) o.qtyByTier[q] = Math.max(1, Math.round(GLYPH_BILL[q] / 8));
      /* Phil 14 Dec 12:3x: a whole glyph slot never costs under 4 days of the 1,000-a-day coin cap. A low tier's slot needs only 2-5 fragments
         (1 an offer), so there the offer costs 4,000 / the buys a slot takes (Grey 2,000 ... Purple 800); 700 from Purple +1 up */
      if (!shady) { o.priceByTier = {}; for (const q of o.tiers) o.priceByTier[q] = Math.max(def.price, Math.ceil(4000 / Math.ceil(GLYPH_BILL[q] / o.qtyByTier[q]) / 10) * 10); }
      break; }   // Phil 14 Dec 12:3x: 1/8 of a slot's bill (min 1), was 1/4
    case 'res': o.each = { haul: shady ? 1 : 0.5 }; break;   // Phil 14 Dec 13:4x: in mine hauls, each of the 4 resources - Shady chest 4 hauls in all, Arena / Spire crate 2
    case 'xp': o.tier = D.xpTier(b.from); o.qty = shady ? { L: 2, max: 60 } : { L: 0.5, floor: true, min: 1 }; break;   // Shady crate capped at 60 (v1533 balance C9)
    case 'shield': o.qty = shady ? 3 : 1;   // Phil 14 Dec 12:3x: both follow the Market's shield price (shieldGems = 70 x (1 + (L-1) x 0.04), 151 at L30)
      o.price = shady ? { shield: 2.7, nice: true } : { shield: def.price / 151, nice: true }; break;   // Shady 3 x Market x 0.9; Arena 400 at L30
    case 'tele': o.qty = 5; break;
    case 'arenacoins': case 'spirecoins': o.amount = 3000; break;
    case 'acadscrolls': o.qty = 5; break;
    case 'stamina': o.amount = { stamMax: 2 }; o.price = { stamMax: 2.8, min: def.price, nice: true }; break;   // Phil 14 Dec 12:3x: 250 at L30, rising with the bar (2.8 per point of max stamina; a HUD meal is a full bar from 50)
    default: throw new Error('unknown kind ' + def.kind); }
  const wt = {   // early: gold + XP potions; later: glyph fragments
    goldpouch: i <= 3 ? 3 : 2, diamonds: 1, glyphfrag: i <= 1 ? 1 : i <= 4 ? 2 : 3, rescrate: 2, shield: 1, xppot: i <= 2 ? 3 : i <= 5 ? 2 : 1,   /* XP potions stay to L100 now: with the Resource Crate gone the Spire needs them to fill 4 rotating slots */
    shields3: 1, teleport5: 1, arenacoins: 1, spirecoins: 1, reschest: 2, acadscrolls: i <= 5 ? 2 : 1, xpcrate: i <= 2 ? 3 : i <= 5 ? 2 : 1, feast: 2 }[def.id];
  if (!(wt > 0)) return null;
  o.weight = wt; return o; }
function rotating(shop, b, i) {
  if (b.to < D.OPEN_LEVEL[shop]) return null;   // the shop is not open anywhere in this bracket
  const src = shop === 'shady' ? D.SHADY_POOL : D.COIN_POOL.filter(d => !(d.arenaOnly && shop !== 'arena'));
  return src.filter(d => !d.minL || b.from >= d.minL).map(d => coinEntry(shop, d, b, i)).filter(Boolean); }

function build() {
  const out = {
    v: 1,
    note: 'GENERATED by tools/gen_shop_pools.js (v1533 v5, SHOP PITCH 14DEC2026.md) - one random list per commander-level bracket. ' +
      'Specs: a number is that number; {gsa:x} = x one gold buy at the player\'s level, {res:x} one resource buy, {L:x} x level, {stamMax:x} x the stamina bar; ' +
      'floor/min/nice round it. Weights are relative. Edit here or in the generator (then run it again: the test holds the two equal).',
    exclude: SHOP_ONLY.concat(MYTHIC).sort(),   // never in any random list, whatever an edit adds
    glyphTiers: GLYPH_LADDER,
    brackets: [] };
  BRACKETS.forEach((b, i) => {
    const e = { from: b.from, to: b.to,
      example: { L: b.from, goldBuy: goldShopAmount(b.from), resBuy: resShopAmount(b.from), glyphTier: GLYPH_LADDER[topTier(b.from)], topGlyphTierAtEnd: GLYPH_LADDER[topTier(b.to)], glyphSlotBill: GLYPH_BILL[topTier(b.from)] },
      market: market(b, i) };
    for (const s of ['arena', 'spire', 'shady']) { const r = rotating(s, b, i); if (r) e[s] = r; }
    out.brackets.push(e); });
  /* no step-downs (coordinator 15 Dec, option 1 - the strict Diamond Pool limit stays): a Market glyph tier never sells MORE in a bracket than in
     the next bracket that sells it, so levelling into a new bracket never lowers the amount. A backward pass lowers the earlier bracket (Blue at
     L10-19 2 -> 1, Gold+2 at L70-79 5 -> 4); it never raises anything, so every price / pool check still holds */
  const nextQty = {};
  for (let i = out.brackets.length - 1; i >= 0; i--) { const m = out.brackets[i].market;
    for (const q of m.g1.tiers) { const v = Math.min(m.g1.qtyByTier[q], nextQty[q] != null ? nextQty[q] : Infinity); m.g1.qtyByTier[q] = v; m.g2.qtyByTier[q] = v; nextQty[q] = v; } }
  return out; }

function text() { return JSON.stringify(build(), null, 1) + '\n'; }
module.exports = { build, text, OUT, GLYPH_BILL, marketFragQty, strictFragQty, POOL_MAX_X, POOL_FROM_L };
if (require.main === module) {
  const t = text();
  if (process.argv.includes('--check')) { const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (cur !== t) { console.log('server/shop-pools.json differs from tools/gen_shop_pools.js output - run: node tools/gen_shop_pools.js'); process.exit(1); }
    console.log('server/shop-pools.json = generator output'); }
  else { fs.writeFileSync(OUT, t); console.log('wrote ' + path.relative(ROOT, OUT) + ' (' + t.length + ' bytes, ' + build().brackets.length + ' brackets)'); }
}
