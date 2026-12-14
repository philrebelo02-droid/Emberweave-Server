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

const BRACKETS = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(from => ({ from, to: from === 1 ? 9 : from === 100 ? 100 : from + 9 }));
const W = (...pairs) => { const o = {}; for (let i = 0; i < pairs.length; i += 2) if (pairs[i + 1] > 0) o[pairs[i]] = pairs[i + 1]; return o; };

function market(b, i) {
  const tiers = []; for (let q = topTier(b.from); q <= topTier(b.to); q++) tiers.push(q);
  const half = { gsa: D.MARKET_GOLD_MUL, nice: true };
  // slot 5: 1-3 fragments of a 1-2 star hero - 1-star leads early, 2-star later, 1-star drops out from 70 (it no longer matters there)
  const h1Stars = i <= 1 ? W(1, 3, 2, 1) : i <= 3 ? W(1, 1, 2, 1) : i <= 6 ? W(1, 1, 2, 3) : W(2, 1);
  // slot 6: 1-2 fragments of a 3-star hero - two fragments get likelier as the level climbs
  const h3Qty = i <= 2 ? W(1, 3, 2, 1) : i <= 5 ? W(1, 1, 2, 1) : W(1, 1, 2, 3);
  return {
    g1: { kind: 'glyph', tiers, qty: W(2, 1, 3, 1), pay: 'gold', price: half },
    g2: { kind: 'glyph', tiers, qty: W(2, 1, 3, 1), pay: 'gold', price: half },
    fg: { kind: 'fullglyph', tier: 'top', tiers, pay: 'gems', price: D.MARKET_FULL_GEMS.fg },
    fn: { kind: 'fullglyph', tier: 'next', tiers, pay: 'gems', price: D.MARKET_FULL_GEMS.fn },
    h1: { kind: 'hero', stars: h1Stars, qty: W(1, 1, 2, 1, 3, 1), pay: 'gems', byStars: { 1: D.MARKET_HERO_GEMS[1], 2: D.MARKET_HERO_GEMS[2] }, each: true },   // Phil 14 Dec: diamonds by stars, flat
    h3: { kind: 'hero', stars: W(3, 1), qty: h3Qty, pay: 'gems', byStars: { 3: D.MARKET_HERO_GEMS[3] }, each: true },
  }; }

/* the amount each catalogue item pays (the agreed v2 numbers) and its weight by bracket index i */
function coinEntry(shop, def, b, i) {
  const o = { id: def.id, kind: def.kind, price: def.price, day: def.day };
  const shady = shop === 'shady';
  switch (def.kind) {
    case 'gold': o.amount = { gsa: 3 }; break;
    case 'gems': o.amount = 40; break;
    case 'glyph': { o.tiers = []; for (let q = topTier(b.from); q <= topTier(b.to); q++) o.tiers.push(q);
      o.qtyByTier = {}; for (const q of o.tiers) o.qtyByTier[q] = D.GLYPH_FRAG_QTY[q] | 0 || 1; break; }
    case 'res': o.each = { res: shady ? 12 : 3 }; break;
    case 'xp': o.tier = D.xpTier(b.from); o.qty = shady ? { L: 2 } : { L: 0.5, floor: true, min: 1 }; break;
    case 'shield': o.qty = shady ? 3 : 1; break;
    case 'tele': o.qty = 5; break;
    case 'arenacoins': case 'spirecoins': o.amount = 3000; break;
    case 'acadscrolls': o.qty = 5; break;
    case 'stamina': o.amount = { stamMax: 2 }; break;
    default: throw new Error('unknown kind ' + def.kind); }
  const wt = {   // early: gold + XP potions; later: glyph fragments; XP potions leave the Arena / Spire lists from 90
    goldpouch: i <= 3 ? 3 : 2, diamonds: 1, glyphfrag: i <= 1 ? 1 : i <= 4 ? 2 : 3, rescrate: 2, shield: 1, xppot: i <= 2 ? 3 : i <= 5 ? 2 : i <= 8 ? 1 : 0,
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
      example: { L: b.from, goldBuy: goldShopAmount(b.from), resBuy: resShopAmount(b.from), glyphTier: GLYPH_LADDER[topTier(b.from)], topGlyphTierAtEnd: GLYPH_LADDER[topTier(b.to)] },
      market: market(b, i) };
    for (const s of ['arena', 'spire', 'shady']) { const r = rotating(s, b, i); if (r) e[s] = r; }
    out.brackets.push(e); });
  return out; }

function text() { return JSON.stringify(build(), null, 1) + '\n'; }
module.exports = { build, text, OUT };
if (require.main === module) {
  const t = text();
  if (process.argv.includes('--check')) { const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (cur !== t) { console.log('server/shop-pools.json differs from tools/gen_shop_pools.js output - run: node tools/gen_shop_pools.js'); process.exit(1); }
    console.log('server/shop-pools.json = generator output'); }
  else { fs.writeFileSync(OUT, t); console.log('wrote ' + path.relative(ROOT, OUT) + ' (' + t.length + ' bytes, ' + build().brackets.length + ' brackets)'); }
}
