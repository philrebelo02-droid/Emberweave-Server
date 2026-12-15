// v1533 v5 (Phil 14 Dec 10:25: "I want it to scale per commander level so make random generated lists per commander level").
// server/shop-pools.json holds one random list per commander-level bracket for every shop's random stock. Asserts (non-zero exit):
//  1. the checked-in file == tools/gen_shop_pools.js output (nobody edits one and forgets the other)
//  2. brackets 1-9, 10-19, ... 90-99, 100 cover every level once
//  3. every bracket is valid: no mythical / shop-only hero can come from any list (no hero named in a random list; the exclude guard lists
//     all of them), every price and amount > 0 at both ends of the bracket, every glyph tier is one that bracket's levels allow, the Arena
//     list only from 10, the Spire list only from 40 and never diamonds, the Market = the 6 v3 slots at the agreed prices
//  4. a level 5 and a level 75 player get different kinds of lists (tiers, hero stars, items), and the roll follows them
'use strict';
const assert = require('assert'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const GEN = require(path.join(ROOT, 'tools', 'gen_shop_pools.js'));
const D = require(path.join(ROOT, 'server', 'daily-shops.js'));
const P = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'shop-pools.json'), 'utf8'));
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok   ' + m); };
const ML = JSON.parse('[' + SRC.match(/const GLYPH_MIN_LEVEL=Object\.freeze\(\[([^\]]*)\]\)/)[1] + ']');
const MYTH = JSON.parse(SRC.match(/const POOL_MYTHIC=(\[[^\]]*\])/)[1].replace(/'/g, '"'));
const SHOP4 = ['grosk', 'zahri', 'meridian', 'oakmir'];
const top = L => D.glyphTopTier(L, ML);

console.log('== 1. generator output == checked-in file ==');
ok(fs.readFileSync(GEN.OUT, 'utf8').replace(/\r\n/g, '\n') === GEN.text(), 'server/shop-pools.json is exactly what tools/gen_shop_pools.js makes');

console.log('== 2. brackets ==');
ok(P.brackets.map(b => b.from + '-' + b.to).join() === '1-9,10-19,20-29,30-39,40-49,50-59,60-69,70-79,80-89,90-99,100-100', '11 brackets: 1-9, 10-19 ... 90-99, 100');
for (let L = 1; L <= 100; L++) assert(D.bracketOf(L).from <= L && D.bracketOf(L).to >= L, 'level ' + L + ' has its bracket'); pass++;
console.log('  ok   every level 1-100 maps to the bracket that holds it');

console.log('== 3. every bracket valid ==');
ok(SHOP4.concat(MYTH).every(k => P.exclude.includes(k)), 'the exclude guard lists the 4 shop heroes and every mythical (' + P.exclude.join(',') + ')');
ok(!/"hero"\s*:/.test(JSON.stringify(P)) && !SHOP4.concat(MYTH).some(k => JSON.stringify(P.brackets).includes('"' + k + '"')), 'no random list names a hero (heroes are drawn by star at roll time, the excluded ones never)');
const gsa = L => { const b = P.brackets.find(x => x.from <= L && x.to >= L); return b.example.L === L ? b.example.goldBuy : 1000 * L; };
for (const b of P.brackets) {
  const lv = [b.from, b.to], allowed = q => ML[q] <= b.to && q >= top(b.from), cx = L => ({ L, gsa: gsa(L), res: b.example.resBuy, stamMax: 59 + L, minLevels: ML });
  /* the strict Diamond Pool count, lowered where a later bracket sells that tier for less (coordinator 15 Dec: no step-down at a bracket edge) */
  const noStepQty = (q, i) => { let v = GEN.strictFragQty(q, P.brackets[i], P.brackets[i].market.g1.price);
    for (let j = i + 1; j < P.brackets.length; j++) if (P.brackets[j].market.g1.tiers.includes(q)) { v = Math.min(v, noStepQty(q, j)); break; } return v; };
  const m = b.market; ok(Object.keys(m).join() === 'g1,g2,fg,fn,h1,h3', b.from + '-' + b.to + ': the Market = the 6 v3 slots');
  ok(['g1', 'g2', 'fg', 'fn'].every(s => m[s].tiers.length && m[s].tiers.every(allowed)) && m.g1.tiers.includes(top(b.from)) && m.g1.tiers.includes(top(b.to)),
    b.from + '-' + b.to + ': glyph tiers ' + m.g1.tiers.map(q => P.glyphTiers[q]).join(' / ') + ' - all allowed at this bracket');
  ok(m.fg.price === 500 && m.fn.price === 900 && m.fg.pay === 'gems' && JSON.stringify(m.h3.byStars) === '{"3":50}' && m.h3.pay === 'gems' && Object.keys(m.h3.stars).join() === '3' && (b.from < 80 ? m.g1.price.gsa === 0.5 : JSON.stringify(m.g1.price.lin) === '[80,12600,100,16000]') && m.h1.pay === 'gems' && JSON.stringify(m.h1.byStars) === '{"1":20,"2":30}' && m.h1.price === undefined && m.h1.each && m.h3.each,
    b.from + '-' + b.to + ': Market prices = v3 + Phil 14 Dec (half a gold buy glyph fragments - a line to 16,000 at L100 from 80 -, 500 / 900 diamonds glyphs, hero fragments 20 / 30 / 50 diamonds each by stars)');
  ok(Object.keys(m.h1.stars).every(s => s === '1' || s === '2') && Object.keys(m.h1.qty).join() === '1,2,3' && Object.keys(m.h3.qty).join() === '1,2' && Object.keys(m.g1.qtyByTier).every(q => m.g1.qtyByTier[q] === noStepQty(+q, P.brackets.indexOf(b)) && m.g2.qtyByTier[q] === m.g1.qtyByTier[q] && m.g1.qtyByTier[q] >= 1 && m.g1.qtyByTier[q] <= 30),
    b.from + '-' + b.to + ': slot 5 = 1-3 fragments of a 1-2 star hero ' + JSON.stringify(m.h1.stars) + ', slot 6 = 1-2 of a 3-star ' + JSON.stringify(m.h3.qty) + ', glyph fragments (1/8 of the tier bill, cut to 3x the Diamond Pool from L20) ' + JSON.stringify(m.g1.qtyByTier));
  for (const shop of ['arena', 'spire', 'shady']) {
    const list = b[shop];
    if (b.to < D.OPEN_LEVEL[shop]) { ok(!list, b.from + '-' + b.to + ': no ' + shop + ' list (it opens at ' + D.OPEN_LEVEL[shop] + ')'); continue; }
    ok(Array.isArray(list) && list.length >= (shop === 'shady' ? 2 : D.rotatingCount(b.to)), b.from + '-' + b.to + ' ' + shop + ': ' + list.map(x => x.id + '/' + x.weight).join(' '));
    for (const it of list) for (const L of lv) { const c = cx(L);
      assert(it.weight > 0 && it.day > 0 && D.amt(it.price, c) > 0, shop + ' ' + it.id + ' weight/day/price');
      for (const k of ['amount', 'each', 'qty']) if (it[k] != null) assert(D.amt(it[k], c) > 0, shop + ' ' + it.id + ' ' + k + ' > 0 at L' + L);
      if (it.kind === 'glyph') assert(it.tiers.every(allowed) && it.tiers.every(q => it.qtyByTier[q] > 0), shop + ' glyph tiers allowed');
      if (it.minL) assert(b.from >= it.minL, it.id + ' only from ' + it.minL); }
    pass++; console.log('  ok   ' + b.from + '-' + b.to + ' ' + shop + ': every item has a weight, a day cap, a price and amounts > 0 at L' + b.from + ' and L' + b.to);
    if (shop === 'spire') ok(!list.some(x => x.kind === 'gems'), b.from + '-' + b.to + ': the Spire list never sells diamonds');
  }
}

console.log('== 4. a level 5 and a level 75 player get different lists ==');
const b5 = D.bracketOf(5), b75 = D.bracketOf(75);
ok(Math.max(...b5.market.g1.tiers) < Math.min(...b75.market.g1.tiers), 'glyph tiers: L5 ' + b5.market.g1.tiers.map(q => P.glyphTiers[q]) + ' vs L75 ' + b75.market.g1.tiers.map(q => P.glyphTiers[q]));
ok(b5.market.h1.stars['1'] > b5.market.h1.stars['2'] && !b75.market.h1.stars['1'], '1-star fragments lead at L5 ' + JSON.stringify(b5.market.h1.stars) + ', gone at L75 ' + JSON.stringify(b75.market.h1.stars));
ok(b5.market.h3.qty['1'] > b5.market.h3.qty['2'] && b75.market.h3.qty['2'] > b75.market.h3.qty['1'], 'two 3-star fragments likelier at L75 ' + JSON.stringify(b75.market.h3.qty) + ' than L5 ' + JSON.stringify(b5.market.h3.qty));
ok(!b5.arena && b75.arena && !b5.shady.some(x => x.id === 'shields3') && b75.shady.some(x => x.id === 'shields3'), 'L5 has no Arena list and no World Map items; L75 has both');
{ const heroes = [{ k: 'a1', stars: 1, owned: true }, { k: 'a2', stars: 1, owned: true }, { k: 'b1', stars: 2, owned: true }, { k: 'b2', stars: 2, owned: true }, { k: 'c1', stars: 3, owned: true }, { k: 'c2', stars: 3, owned: true }, { k: 'grosk', stars: 3, owned: true }, { k: 'hollow', stars: 3, owned: true }];
  const cx = L => ({ L, gsa: 1000 * L, res: 100 * L, stamMax: 59 + L, shieldGems: 70, minLevels: ML, tierName: q => P.glyphTiers[q], heroes,
    glyphPairs: () => [{ fam: 'Ember', slot: 'vitality' }, { fam: 'Frost', slot: 'spirit' }], fullGlyph: () => ({ hero: 'a1', slot: 0, name: 'T', fam: 'Ember', art: 'vitality', list: [{ key: 'k', quantity: 4 }] }) });
  const seed = s => id => { let h = 2166136261; for (const ch of s + id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
  const star = { 5: {}, 75: {} }, q = { 5: new Set(), 75: new Set() }, bad = [];
  for (const L of [5, 75]) for (let i = 0; i < 300; i++) { const m = D.rollSlots('market', cx(L), D.slotIds('market', L), [], seed('p' + i));
    const h1 = m.find(x => x.s === 'h1'); star[L][h1.stars] = (star[L][h1.stars] | 0) + 1; q[L].add(m.find(x => x.s === 'g1').qi);
    for (const x of m) if (x.k === 'hero' && (SHOP4.includes(x.hero) || MYTH.includes(x.hero))) bad.push(x.hero); }
  ok((star[5][1] | 0) > (star[5][2] | 0) && !star[75][1], '300 rolls: slot 5 stars at L5 ' + JSON.stringify(star[5]) + ', at L75 ' + JSON.stringify(star[75]));
  ok([...q[5]].join() === String(top(5)) && [...q[75]].join() === String(top(75)), 'the glyph slots roll your own tier: L5 ' + P.glyphTiers[top(5)] + ', L75 ' + P.glyphTiers[top(75)]);
  ok(!bad.length, '600 Markets with Grosk and a mythical owned: neither ever rolls (' + bad.join(',') + ')'); }

console.log('== 5. Phil 14 Dec 12:3x: resources and glyph fragments are not too generous ==');
{ /* Phil 14 Dec 13:4x ("make it less valuable"): shop resources are sized in MINE hauls so mining and cities stay the main source -
     no single item gives more than 4 hauls in total (all 4 resources), and no shop's resource items give more than 6 hauls a day */
  const srvHaul = level => { const L = Math.max(1, Math.min(10, level | 0)); return Math.round((40 + L * 55) * (1 + (L - 1) * 0.18)); };   // v1535: the shop crates stay on the v1533 haul (a mine TRIP pays server/mine-haul.js now; coordinator 14 Dec: crates unchanged)
  ok(!!srvHaul && [1, 9, 10, 20, 35, 70, 99, 100].every(L => D.mineHaul(L) === srvHaul(Math.min(10, Math.max(1, Math.ceil(L / 10))))), 'a shop haul = the v1533 mine haul at mine level ceil(L/10), pinned (L70: ' + D.mineHaul(70) + ')');
  let most = 0, mostAt = '', perDay = 0, dayAt = '';
  for (const b of P.brackets) for (const L of [b.from, b.to]) { const day = {};
    for (const shop of ['arena', 'spire', 'shady']) for (const it of (b[shop] || [])) { if (it.kind !== 'res' || (it.minL && L < it.minL)) continue;
      const tot = 4 * D.amt(it.each, { L, gsa: 0, res: 0, stamMax: 0 }), hauls = tot / D.mineHaul(L);
      if (hauls > most) { most = hauls; mostAt = shop + ' ' + it.id + ' L' + L + ': ' + tot + ' in all'; }
      assert(hauls <= 4 + 1e-9, shop + ' ' + it.id + ' L' + L + ' gives ' + hauls.toFixed(2) + ' mine hauls'); day[shop] = (day[shop] || 0) + hauls * it.day; }
    for (const shop in day) { if (day[shop] > perDay) { perDay = day[shop]; dayAt = shop + ' L' + L; } assert(day[shop] <= 6 + 1e-9, shop + ' L' + L + ': ' + day[shop] + ' hauls of resources a day'); } }
  ok(most > 0 && most <= 4, 'no shop item gives more than 4 mine hauls of resources in one buy (most ' + most.toFixed(2) + ': ' + mostAt + ')');
  ok(perDay <= 6, 'no shop gives more than 6 mine hauls of resources a day (most ' + perDay.toFixed(2) + ', ' + dayAt + ')');
  let cheap = Infinity, where = '';
  for (const b of P.brackets) for (const shop of ['arena', 'spire']) { const g = (b[shop] || []).find(x => x.id === 'glyphfrag'); if (!g) continue;
    for (const q of g.tiers) { const buys = Math.ceil(GEN.GLYPH_BILL[q] / g.qtyByTier[q]), price = (g.priceByTier && g.priceByTier[q]) || g.price, cost = buys * price;
      if (cost < cheap) { cheap = cost; where = shop + ' ' + b.from + '-' + b.to + ' ' + P.glyphTiers[q] + ': ' + buys + ' x ' + price; }
      assert(cost >= 4000 && g.qtyByTier[q] === Math.max(1, Math.round(GEN.GLYPH_BILL[q] / 8)) && price >= 700, shop + ' ' + b.from + ' ' + P.glyphTiers[q] + ' slot = ' + cost + ' coins'); } }
  ok(cheap >= 4000, 'one full glyph slot in Arena / Spire coins costs at least 4 days of the 1,000 cap (cheapest ' + cheap + ': ' + where + '); offers are 1/8 of a slot, 700+ coins'); }

console.log('test_shop_pools_1533.js: ' + pass + ' checks passed');
