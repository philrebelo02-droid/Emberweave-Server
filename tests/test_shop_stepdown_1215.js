// Coordinator 15 Dec (from Ember's SHOP QTY STEP DOWNS report): levelling up must never LOWER what a shop offer gives. Walks every level edge
// L -> L+1 (1..100) through server/shop-pools.json and checks that no amount steps down:
//  - the Market glyph slots (g1 / g2): a tier sold on both sides of the edge sells at least as many fragments after it; the slot's own count
//    (your top tier) never drops while the tier stays the same; L19->L20 (Blue) and L79->L80 (Gold+2) were the two step-downs
//  - the Market hero slots: the biggest fragment count on offer never drops
//  - every Arena / Spire / Shady rotating item: amount, each, qty (same XP potion tier) and glyph fragments per tier never drop
// CONTROL: a pools file with a step-down put back is caught. Asserts (non-zero exit). Pure module - never boots a server.
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'server', 'daily-shops.js'));
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok   ' + m); };
const ML = JSON.parse('[' + SRC.match(/const GLYPH_MIN_LEVEL=Object\.freeze\(\[([^\]]*)\]\)/)[1] + ']');
const SKB = JSON.parse(SRC.match(/const SKILL_UP_BASE_SRV=(\[[^\]]*\])/)[1]), SKR = +SRC.match(/SKILL_COST_R_SRV=([0-9.]+)/)[1];
const gsaOf = L => { const lv = Math.max(1, Math.min(99, L - 1)); return SKB.reduce((s, b) => s + Math.round(b * Math.pow(SKR, lv - 1)), 0); };   // = server goldShopAmount
const cxOf = L => ({ L, gsa: gsaOf(L), res: 0, stamMax: 59 + L, shieldGems: Math.round(70 * (1 + (L - 1) * 0.04)), minLevels: ML });

function stepDowns(P) {
  const bOf = L => { for (let i = P.brackets.length - 1; i >= 0; i--) if (L >= P.brackets[i].from) return P.brackets[i]; return P.brackets[0]; };
  const bad = [];
  for (let L = 1; L < 100; L++) { const a = bOf(L), b = bOf(L + 1), ca = cxOf(L), cb = cxOf(L + 1);
    // Market glyph slots, every tier sold on both sides
    for (const s of ['g1', 'g2']) { const qa = a.market[s].qtyByTier, qb = b.market[s].qtyByTier;
      for (const q of Object.keys(qa)) if (q in qb && qb[q] < qa[q]) bad.push('L' + L + '->' + (L + 1) + ' Market ' + s + ' ' + P.glyphTiers[q] + ' ' + qa[q] + ' -> ' + qb[q]); }
    const ta = D.glyphTopTier(L, ML), tb = D.glyphTopTier(L + 1, ML);
    if (ta === tb && b.market.g1.qtyByTier[tb] < a.market.g1.qtyByTier[ta]) bad.push('L' + L + '->' + (L + 1) + ' Market glyph slot (your tier) ' + a.market.g1.qtyByTier[ta] + ' -> ' + b.market.g1.qtyByTier[tb]);
    // Market hero slots: the biggest count on offer
    for (const s of ['h1', 'h3']) { const ma = Math.max(...Object.keys(a.market[s].qty).map(Number)), mb = Math.max(...Object.keys(b.market[s].qty).map(Number));
      if (mb < ma) bad.push('L' + L + '->' + (L + 1) + ' Market ' + s + ' up to ' + ma + ' -> ' + mb); }
    // rotating items, by id, where the item is on offer at both levels
    for (const shop of ['arena', 'spire', 'shady']) { const la = (a[shop] || []).filter(d => !d.minL || L >= d.minL), lb = (b[shop] || []).filter(d => !d.minL || L + 1 >= d.minL);
      for (const da of la) { const db = lb.find(x => x.id === da.id); if (!db) continue;
        for (const k of ['amount', 'each', 'qty']) { if (da[k] == null || db[k] == null) continue; if (k === 'qty' && da.tier !== db.tier) continue;   // a bigger XP potion tier may come in fewer potions
          const va = D.amt(da[k], ca), vb = D.amt(db[k], cb); if (vb < va) bad.push('L' + L + '->' + (L + 1) + ' ' + shop + ' ' + da.id + ' ' + k + ' ' + va + ' -> ' + vb); }
        if (da.qtyByTier && db.qtyByTier) for (const q of Object.keys(da.qtyByTier)) if (q in db.qtyByTier && db.qtyByTier[q] < da.qtyByTier[q]) bad.push('L' + L + '->' + (L + 1) + ' ' + shop + ' ' + da.id + ' ' + P.glyphTiers[q] + ' ' + da.qtyByTier[q] + ' -> ' + db.qtyByTier[q]); } } }
  return bad; }

const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'shop-pools.json'), 'utf8'));
const bad = stepDowns(P);
ok(bad.length === 0, 'no shop amount steps down at any level edge 1..100 (Market glyph + hero slots, every Arena / Spire / Shady item)' + (bad.length ? ' :: ' + bad.slice(0, 8).join('; ') : ''));
{ const b10 = P.brackets.find(b => b.from === 10), b20 = P.brackets.find(b => b.from === 20), b70 = P.brackets.find(b => b.from === 70), b80 = P.brackets.find(b => b.from === 80);
  ok(b10.market.g1.qtyByTier[3] === 1 && b20.market.g1.qtyByTier[3] === 1 && b70.market.g1.qtyByTier[12] === 4 && b80.market.g1.qtyByTier[12] === 4 && b10.market.g2.qtyByTier[3] === 1 && b70.market.g2.qtyByTier[12] === 4,
    'the two old step-downs are gone the strict way: Blue 1 at L10-19 and L20-29, Gold+2 4 at L70-79 and L80-89 (the Diamond Pool limit stays)'); }
{ const GEN = require(path.join(ROOT, 'tools', 'gen_shop_pools.js'));
  ok(JSON.stringify(GEN.build()) === JSON.stringify(P), 'the generator (with its no-step-down pass) makes exactly server/shop-pools.json'); }
// CONTROL: put the old Blue step-down back
{ const C = JSON.parse(JSON.stringify(P)); C.brackets.find(b => b.from === 10).market.g1.qtyByTier[3] = 2;
  const c = stepDowns(C); ok(c.length >= 1 && c.some(x => /L19->20 Market g1/.test(x)), 'CONTROL: a pools file with Blue 2 at L10-19 (the old L19->L20 step-down) is caught (' + c[0] + ')'); }
console.log('test_shop_stepdown_1215.js: ' + pass + ' checks passed');
