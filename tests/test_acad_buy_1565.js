// v1565 (Phil 17 Dec 2026 ~16:5x ET: "i just bought resources in academy just now it's WAYYY too much" / "You are pretty much donating
// people stuff" / "It should be based on commander level not academy level"). One Buy Resources purchase (Academy / top bar,
// /api/shop/buy what:'res') pays acadBuyAmount(commander level) = ACAD_BUY_SHARE (1%) of ACADEMY_ECON.levelCost(commander level) of each
// resource, rounded to 10, minimum 10 - 8 buys a day = 8% of that level's Academy upgrade (was resShopAmount = 10% a buy).
// resShopAmount itself must NOT change: Skyfall season rewards still read it (mine hauls are Phil's own table in server/mine-haul.js since 17 Dec).
// The page never computes the amount: it shows the server quote's `each`, and the buy route rejects a quote whose `each` differs.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
const ACAD = require('../server/academy-economy.js');
let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (x === undefined ? '' : ' ' + JSON.stringify(x))); } };
const fn = name => { const m = SRC.match(new RegExp('\\nfunction ' + name + '\\(level\\)\\{[^\\n]+\\}')); return m ? m[0].trim() : null; };

console.log('== 1. the buy amount (commander level) ==');
const share = SRC.match(/\nconst ACAD_BUY_SHARE=([0-9.]+);/);
ok(share && +share[1] === 0.01, 'ACAD_BUY_SHARE is one constant, 1%', share && share[1]);
const ctx = vm.createContext({ ACADEMY_ECON: ACAD });
vm.runInContext('const ACAD_BUY_SHARE=' + (share ? share[1] : 'NaN') + ';' + fn('acadBuyAmount') + ';' + fn('resShopAmount') + ';this.acadBuyAmount=acadBuyAmount;this.resShopAmount=resShopAmount;', ctx);
const buy = ctx.acadBuyAmount, old = ctx.resShopAmount;
for (const [L, want] of [[5, 10], [50, 200], [100, 3820]]) ok(buy(L) === want, 'commander level ' + L + ': ' + want + ' of each resource a buy', buy(L));
ok([1, 2, 3, 4].every(L => buy(L) === 10), 'minimum 10 of each (commander levels 1-4)');
ok(Array.from({ length: 120 }, (_, i) => i + 1).every(L => buy(L) % 10 === 0 && buy(L) === Math.max(10, Math.round(ACAD.levelCost(L) * 0.01 / 10) * 10)), 'every commander level 1-120: 1% of levelCost, rounded to 10, min 10');
ok(Array.from({ length: 119 }, (_, i) => i + 1).every(L => buy(L + 1) >= buy(L)), 'the amount never goes down as the commander level rises');
ok([30, 50, 70, 90].every(L => Math.abs(8 * buy(L) / ACAD.levelCost(L) - 0.08) < 0.005), '8 buys a day = about 8% of that level\'s Academy upgrade (L30-90; low levels drift from the round-to-10)');
console.log('     commander level -> each resource per buy (old -> new): ' + [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(L => L + ':' + old(L) + '->' + buy(L)).join('  '));

console.log('== 2. the quote reads the COMMANDER level, the route pays the quote ==');
ok(/cost:eligible\?SHOP_RES_COSTS\[used\]:null,each:acadBuyAmount\(ledPlayerLevel\(led\)\)\};/.test(SRC), 'resShopQuote pays acadBuyAmount(ledPlayerLevel(led))');
ok(/\nfunction ledPlayerLevel\(led\)\{ return d_levelForXP\(led\.px\|\|0, D_TROOP_CUM\); \}/.test(SRC), 'ledPlayerLevel is the commander level (player XP), not the Academy building level');
const route = SRC.slice(SRC.indexOf("      if(what==='res'){"), SRC.indexOf("      if(what==='res'){") + 1400);
ok(/shown\.each!==q\.each/.test(route) && /A\.res\[k\]=\(Number\(A\.res\[k\]\)\|\|0\)\+q\.each; got\[k\]=q\.each;/.test(route), 'the buy route pays q.each and refuses a shown quote with another each');
ok(!/resShopAmount|acadBuyAmount|levelCost/.test(route), 'the route has no second copy of the amount');

console.log('== 3. client = server ==');
const cli = HTML.slice(HTML.indexOf('let resShopOrder=null;'), HTML.indexOf('async function buyResources(){'));
ok(/each=retry\?\.quote\.each\?\?q\.each;/.test(cli) && /t\('shop\.resource_each',\{n:fmt\(each\)\}\)/.test(cli), 'the Buy Resources panel shows the server quote\'s each');
ok(/quote:\{day:q\.day,used:q\.used,cost:q\.cost,each:q\.each\}/.test(HTML), 'the buy sends back the shown each (server checks it)');
ok(!/acadBuyAmount|resShopAmount|ACAD_BUY_SHARE/.test(HTML), 'the page has no copy of the buy formula to drift');

console.log('== 4. what must not change ==');
ok(fn('resShopAmount') === 'function resShopAmount(level){ return Math.max(100,Math.round(ACADEMY_ECON.levelCost(Math.max(1,Math.min(120,level|0)))*.01)*10); }', 'resShopAmount is byte-for-byte v1553');
ok([[10, 150], [50, 1990], [100, 38200]].every(([L, v]) => old(L) === v), 'resShopAmount values unchanged (L10 150, L50 1,990, L100 38,200)');
ok(/const resEach=resShopAmount\(lv\)\*spec\.resources;/.test(SRC), 'Skyfall season rewards still pay resShopAmount x spec.resources');
const M = require('../server/mine-haul.js');
ok(Array.isArray(M.HAUL) && JSON.stringify(M.HAUL) === JSON.stringify([600, 960, 1540, 2460, 3930, 6290, 10070, 15120, 22180, 29860]) && !/require\([^)]*academy-economy/.test(fs.readFileSync(path.join(__dirname, '..', 'server', 'mine-haul.js'), 'utf8')), 'mine hauls are the Phil 17 Dec table (server/mine-haul.js; not the Academy buy) - this buy change does not move them', M.HAUL);
ok(/res:resShopAmount\(L\)/.test(SRC), 'daily-shop curves (shopsCtx.res) still read resShopAmount');
ok((SRC.match(/acadBuyAmount\(/g) || []).length === 2, 'acadBuyAmount is used only by the resource buy quote (definition + one call)');

console.log('== CONTROL ==');
ok(buy(100) !== old(100) && old(100) / buy(100) === 10, 'CONTROL: the old amount at L100 (38,200) is caught as 10x the new one');
const badCtx = vm.createContext({ ACADEMY_ECON: ACAD }); vm.runInContext('const ACAD_BUY_SHARE=0.025;' + fn('acadBuyAmount') + ';this.f=acadBuyAmount;', badCtx);
ok(badCtx.f(50) !== 200, 'CONTROL: a 2.5% share would fail the L50 check', badCtx.f(50));

console.log('test_acad_buy_1565.js: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
