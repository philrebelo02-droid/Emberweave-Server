'use strict';
/* v1533 (Phil 14 Dec 12:3x "we don't want these purchases to be too cheap"): walks every item of the Market, the Shady Market, the Arena
   Shop and the Spire Shop (both tabs) at commander levels 10 / 30 / 50 / 70 / 100 and fails if one buy costs under 0.03 days of free play.
   Pure data test: server/shop-pools.json + server/daily-shops.js, no server. Re-rolls are walked too. */
const assert = require('assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'server', 'daily-shops.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok   ' + m); };

/* ---- THE EARN MODEL (the one place): what a FREE player earns a day, from Ember's SHOP PITCH MATH 14DEC2026 section 1 (base earn table).
   The LOW end of each range is used - a buy has to be worth 0.03 days even for the slower free player:
     free gold      35k / 75k / 110k / 210k / 350k a day at L10 / 30 / 50 / 70 / 100 (Ember's ~35-47k / 75-100k / 110-134k / 210-300k / 350-387k)
     free diamonds  60 a day (60-200, level independent)
     arena coins    760 a day (760 at rank ~1,000 - 1,090 at rank ~100)
     spire coins    1,000 a day (the daily cap) */
const EARN = { gold: { 10: 35000, 30: 75000, 50: 110000, 70: 210000, 100: 350000 }, gems: 60, arena: 760, spire: 1000 };
const MIN_DAYS = 0.03;

const ML = JSON.parse('[' + SRC.match(/const GLYPH_MIN_LEVEL=Object\.freeze\(\[([^\]]*)\]\)/)[1] + ']');
const SKB = JSON.parse(SRC.match(/const SKILL_UP_BASE_SRV=(\[[^\]]*\])/)[1]), SKR = +SRC.match(/SKILL_COST_R_SRV=([0-9.]+)/)[1];
const gsaOf = L => { const lv = Math.max(1, Math.min(99, L - 1)); return SKB.reduce((s, b) => s + Math.round(b * Math.pow(SKR, lv - 1)), 0); };   // = server goldShopAmount
const cxOf = L => ({ L, gsa: gsaOf(L), res: 0, stamMax: 59 + L, shieldGems: Math.round(70 * (1 + (L - 1) * 0.04)), minLevels: ML });   // = server shopsCtx
const earn = (cur, L) => cur === 'gold' ? EARN.gold[L] : cur === 'gems' ? EARN.gems : cur === 'spire' ? EARN.spire : EARN.arena;

let walked = 0, low = { d: Infinity };
const check = (L, shop, what, cur, price) => { walked++; const d = price / earn(cur, L);
  if (d < low.d) low = { d, at: 'L' + L + ' ' + shop + ' ' + what + ' ' + price + ' ' + cur };
  assert(price > 0 && d >= MIN_DAYS, 'L' + L + ' ' + shop + ' ' + what + ': ' + price + ' ' + cur + ' = ' + d.toFixed(3) + ' days of free play (< ' + MIN_DAYS + ')'); };
for (const L of [10, 30, 50, 70, 100]) {
  const cx = cxOf(L), b = D.bracketOf(L);
  for (const [id, def] of Object.entries(b.market)) {
    if (def.kind === 'hero') for (const s of Object.keys(def.stars)) for (const q of Object.keys(def.qty)) check(L, 'market', id + ' ' + q + 'x ' + s + '-star', def.pay, +q * def.byStars[s]);
    else check(L, 'market', id, def.pay, D.amt(def.price, cx)); }
  for (const shop of ['arena', 'spire', 'shady']) { if (L < D.OPEN_LEVEL[shop]) continue; const cur = shop === 'shady' ? 'gems' : shop;
    for (const it of (b[shop] || [])) { if (it.minL && L < it.minL) continue;
      if (it.priceByTier) for (const q of Object.keys(it.priceByTier)) check(L, shop, it.id + ' tier ' + q, cur, it.priceByTier[q]);
      else check(L, shop, it.id, cur, D.amt(it.price, cx)); }
    if (shop !== 'shady') check(L, shop, 'fixed hero ' + D.FIXED_QTY + ' fragments', cur, D.FIXED_PRICE); }
  for (let n = 0; n < D.REROLL_MAX; n++) { check(L, 'market', 're-roll ' + (n + 1), 'gold', D.rerollCost('market', n, cx.gsa, L));
    for (const shop of ['arena', 'spire']) if (L >= D.OPEN_LEVEL[shop]) check(L, shop, 're-roll ' + (n + 1), shop, D.rerollCost(shop, n, 0, L)); }
  if (L >= D.OPEN_LEVEL.spire) for (const u of D.SPIRE_UPS) u.cost.forEach((c, i) => check(L, 'spire', 'upgrade ' + u.id + ' ' + (i + 1), 'spire', c)); }
ok(walked > 150, 'walked ' + walked + ' shop buys at L10 / 30 / 50 / 70 / 100: none under ' + MIN_DAYS + ' days of free play (cheapest ' + low.d.toFixed(3) + ' days: ' + low.at + ')');
/* ---- THE DIAMOND POOL ANCHOR (Ember SHOP MATH RECHECK 14DEC2026 R1): a 300-diamond wish gives a completed glyph of your tier 20% of the time
   (server GEM_ODDS.glyphFull), so it returns 0.2 glyph per 300 diamonds; Market gold is valued at 20 diamonds per gold buy (the War Chest: 250
   diamonds for 12.5 gold buys). The Market's gold glyph slot (count / the tier's one-slot bill, a share of a glyph) must not beat that by more
   than POOL_MAX_X from L50 up; below L50 a tier's whole bill is 3-5 fragments, so even the minimum 2 is most of a glyph (exempt, Ember R1). */
{ const GEN = require(path.join(ROOT, 'tools', 'gen_shop_pools.js'));
  const POOL = { price: 300, chance: +(SRC.match(/const GEM_ODDS=Object\.freeze\(\{[^}]*glyphFull:([0-9.]+)/) || [])[1] }, DIA_PER_GOLD_BUY = 250 / 12.5, POOL_MAX_X = 3, POOL_FROM_L = 20;   // STRICT (coordinator 14 Dec)
  assert(POOL.chance > 0, 'GEM_ODDS.glyphFull not found in server.js');
  const rows = [];
  let worst = 0, worstAt = 0;
  for (let L = 1; L <= 100; L++) { const cx = cxOf(L), b = D.bracketOf(L), q = D.glyphTopTier(L, ML), qty = b.market.g1.qtyByTier[q],
      dia = D.amt(b.market.g1.price, cx) / cx.gsa * DIA_PER_GOLD_BUY, x = (qty / GEN.GLYPH_BILL[q] / dia) / (POOL.chance / POOL.price);
    if (L % 10 === 0) rows.push('L' + L + ' ' + qty + ' @ ' + D.amt(b.market.g1.price, cx) + ' = ' + x.toFixed(2) + 'x'); if (L >= POOL_FROM_L && x > worst) { worst = x; worstAt = L; } if (L >= POOL_FROM_L) assert(qty >= 1 && (x <= POOL_MAX_X || (qty === 1 && x <= 15)), 'L' + L + ': the Market glyph slot returns ' + x.toFixed(1) + 'x the Diamond Pool (> ' + POOL_MAX_X + 'x)'); }
  ok(true, 'the Market gold glyph slot vs the Diamond Pool, return per diamond: ' + rows.join(', ') + ' (L' + POOL_FROM_L + '+ at most ' + POOL_MAX_X + 'x; worst ' + worst.toFixed(2) + 'x at L' + worstAt + '; where even 1 fragment is over 3x the count is the floor of 1, at most 15x)'); }
console.log('test_shop_value_1533.js: ' + pass + ' checks passed');
