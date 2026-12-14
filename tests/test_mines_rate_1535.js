'use strict';
/* v1535 MINE RATE (Phil 14 Dec 2026): ONLY (1) the resources a mine trip gives scale with the MINE's level, so mining is not pointless next
   to the top-bar resource buy, and (2) a minimum team power to take higher mines. Nothing else changes.
   1. the mine-level table (1-10): haul + power floor, server = client, rising; a mine holds 3 hauls of the new size
   2. mines vs buy, commander levels 10 / 20 / ... / 100 and every level 1-100: one active mining day (8 won trips at the fitting mine
      ceil(L/10)) = the full day of top-bar buys (8 buys x 4 resources x the UNCHANGED resShopAmount) at L10..L100 (1x, not more there),
      and never below it inside a band. CONTROL: the v1533 haul is a small fraction of the buy day.
   3. what must not change: the top-bar buy (amount, prices, buys a day), city garrison pay, the shop Resource Crate / Chest (shop-pools.json
      and the shop haul are byte-for-byte v1533)
   4. the power floor: the server's existing march gate reads the table and refuses under it; the send panel disables Send 1 power under the
      floor with the translated "Needs X power" line, and sends at the floor (mines 4 / 8 / 10); the line is in all 16 language files */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const M = require('../server/mine-haul.js'), ACAD = require('../server/academy-economy.js'), D = require('../server/daily-shops.js');
const rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SRC = rd('server.js'), HTML = rd('emberweave-heroes.html');
let pass = 0, fail = 0; const ok = (c, n, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const fmt = n => Math.round(n).toLocaleString('en-US');

/* the UNCHANGED top-bar buy, lifted from server.js (check 3 pins its exact source) */
const resShopAmount = Function('ACADEMY_ECON', (SRC.match(/function resShopAmount\(level\)\{[^\n]+\}/) || ['function resShopAmount(){ return NaN; }'])[0] + '; return resShopAmount;')(ACAD);
const BUYS_MAX = 8;   // PATRON_ROWS.resBuys tops out at 8 a day (check 3)
const buyDay = L => BUYS_MAX * resShopAmount(L) * ACAD.RESOURCES.length;
const mineDay = (L, haul = M.haul) => M.ACTIVE_DAY_TRIPS * haul(M.fitMine(L));
const oldHaul = m => { const L = Math.max(1, Math.min(10, m | 0)); return Math.round((40 + L * 55) * (1 + (L - 1) * 0.18)); };   // v1533 mineHaulBase

console.log('== 1. the mine-level table ==');
const cHaul = JSON.parse((HTML.match(/const MINE_HAUL_TABLE=(\[[^\]]+\]);/) || [0, 'null'])[1]), cPow = JSON.parse((HTML.match(/const MINE_POWER_TABLE=(\[[^\]]+\]);/) || [0, 'null'])[1]);
ok(JSON.stringify(cHaul) === JSON.stringify(M.HAUL) && JSON.stringify(cPow) === JSON.stringify(M.POWER), 'client MINE_HAUL_TABLE / MINE_POWER_TABLE = server/mine-haul.js HAUL / POWER');
ok(M.HAUL.length === 10 && M.HAUL.every((h, i) => i === 0 || h > M.HAUL[i - 1]) && M.POWER.every((p, i) => i === 0 || p > M.POWER[i - 1]), 'haul and power floor rise with every mine level');
ok(M.HAUL.every((h, i) => h === 4 * resShopAmount(10 * (i + 1))), 'haul at mine m = 4 x the top-bar buy amount at commander level 10m (8 trips = 8 buys x 4 resources)', M.HAUL);
ok(M.HAUL[9] / M.HAUL[5] > 10, 'the curve is steep: a level-10 mine pays ' + (M.HAUL[9] / M.HAUL[5]).toFixed(1) + 'x a level-6 mine');
ok(JSON.stringify(M.POWER.slice(0, 3)) === JSON.stringify([469, 821, 1438]), 'mines 1-3 keep their v1399 floors (469 / 821 / 1,438)');
console.log('   mine | haul v1533 -> v1535 | stock (3 hauls) | power floor (was)');
for (let m = 1; m <= 10; m++) console.log('   ' + String(m).padStart(4) + ' | ' + fmt(oldHaul(m)).padStart(6) + ' -> ' + fmt(M.haul(m)).padStart(8) + ' | ' + fmt(3 * M.haul(m)).padStart(9) + ' | ' + fmt(M.needPower(m)).padStart(7) + ' (' + fmt(300 * Math.pow(1.75, m - 1) * 1.4276 * 1.096) + ')');

console.log('== 2. mines vs buy: one active mining day vs the full day of top-bar buys ==');
console.log('   L    | mine | mining day (8 trips) | buy day (8 x 4 res) | ratio | v1533 ratio');
for (const L of [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) console.log('   ' + String(L).padStart(4) + ' | ' + String(M.fitMine(L)).padStart(4) + ' | ' + fmt(mineDay(L)).padStart(20) + ' | ' + fmt(buyDay(L)).padStart(19) + ' | ' + (mineDay(L) / buyDay(L)).toFixed(2) + '  | ' + (mineDay(L, oldHaul) / buyDay(L)).toFixed(2));
ok([10, 20, 30, 40, 50, 60, 70, 80, 90, 100].every(L => mineDay(L) === buyDay(L)), 'L10 / L20 / ... / L100: a mining day = the full buy day (1x, not more)');
let lo = 9, hi = 0, loAt = 0, hiAt = 0; for (let L = 1; L <= 100; L++) { const r = mineDay(L) / buyDay(L); if (r < lo) { lo = r; loAt = L; } if (r > hi) { hi = r; hiAt = L; } }
ok(lo >= 1, 'every commander level 1-100: a mining day is never below the buy day (lowest ' + lo.toFixed(2) + 'x at L' + loAt + ', highest ' + hi.toFixed(2) + 'x at L' + hiAt + ' at the start of a band)');
ok(M.fitMine(10) === 1 && M.fitMine(11) === 2 && M.fitMine(70) === 7 && M.fitMine(71) === 8 && M.fitMine(100) === 10, 'the fitting mine is ceil(L/10)');
ok([10, 20, 40, 70, 100].every(L => mineDay(L, oldHaul) / buyDay(L) < 0.2), 'CONTROL: the v1533 haul is under 0.2x the buy day at L10/20/40/70/100 (mining was pointless)');

console.log('== 3. what must not change ==');
ok(/\nfunction resShopAmount\(level\)\{ return Math\.max\(100,Math\.round\(ACADEMY_ECON\.levelCost\(Math\.max\(1,Math\.min\(120,level\|0\)\)\)\*\.01\)\*10\); \}/.test(SRC), 'top-bar buy amount: resShopAmount is v1533 (10 packs = one Academy level)');
ok(/\nconst SHOP_RES_COSTS=\[20,20,30,30,50,50,100,100\];/.test(SRC) && /resBuys: {5}\[4,4,5,5,6,6,7,7,8,8,8,8,8,8,8,8\],/.test(SRC), 'top-bar buy prices and buys a day (4-8 by Patron level) are v1533');
ok(/return \{day:sh\.day,used,max,eligible,cost:eligible\?SHOP_RES_COSTS\[used\]:null,each:resShopAmount\(ledPlayerLevel\(led\)\)\};/.test(SRC), 'the top-bar quote still pays resShopAmount of each resource');
const h = f => crypto.createHash('sha1').update(rd(f).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
ok(h('server/world-city-pay.js') === '1fc515051663', 'city garrison pay (server/world-city-pay.js) is byte-for-byte v1533', h('server/world-city-pay.js'));
ok(h('server/shop-pools.json') === 'b75a8e26288a', 'the shop lists (server/shop-pools.json, Resource Crate / Chest sizes) are byte-for-byte a7b917097', h('server/shop-pools.json'));
ok(Array.from({ length: 100 }, (_, i) => i + 1).every(L => D.mineHaul(L) === oldHaul(Math.ceil(L / 10))), 'the shop crates still read the v1533 haul (daily-shops mineHaul), not the new mine trip haul');

console.log('== 4. the power floor ==');
ok(/const MINE_HAUL=require\('\.\/server\/mine-haul\.js'\)/.test(SRC), 'server.js loads server/mine-haul.js');
ok(/function mineHaulBase\(level\)\{ return MINE_HAUL\.haul\(level\); \}/.test(SRC) && /\nconst MINE_HAULS=3;/.test(SRC) && /function mineLeft\(node,epoch\)\{[^\n]*mineHaulBase\(node\.level\)\*MINE_HAULS/.test(SRC), 'a trip pays the table and a mine holds 3 hauls of it');
ok(/granted=\(take>=mineHaulBase\(mineLv\)\)\?Math\.round\(mineHaulBase\(mineLv\)\*minerMul\)/.test(SRC), 'a won full haul = mineHaulBase x the guild / city / shrine multiplier (what the client shows)');
ok(/function mineNeedPower\(level\)\{ return MINE_HAUL\.needPower\(level\); \}/.test(SRC) && /const needPower=mineNeedPower\(node\.level\);\s*\r?\n\s*if\(power<needPower\) return \{ok:false,error:'The squad needs '\+needPower\+' card power\.'\}/.test(SRC), 'the existing march route refuses a squad under the floor (mine and Guild Quarry marches share it)');
const LANGS = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'];
const missing = LANGS.filter(c => { const d = JSON.parse(rd('lang/' + c + '.json')); return !(typeof d['mine.need_power'] === 'string' && d['mine.need_power'].includes('{n}')); });
ok(!missing.length && /"mine\.need_power":"Needs \{n\} power"/.test(HTML), '"Needs {n} power" is in all 16 language files and the page', missing);
const V = JSON.parse((HTML.match(/\nconst EW_LANG_V=(\{.*?\});\r?\n/) || [0, '{}'])[1]);
ok(LANGS.every(c => crypto.createHash('sha1').update(rd('lang/' + c + '.json')).digest('hex').slice(0, 8) === V[c]), 'EW_LANG_V matches every language file');
{ /* the send panel: Send disabled 1 power under the floor with the "Needs X power" line, enabled and sent at it */
  const start = HTML.indexOf('function rsPickerWire('), end = HTML.indexOf('// send a squad to mine:', start);
  const tables = (HTML.match(/const MINE_POWER_TABLE=[^\n]+/) || [''])[0] + '\n' + (HTML.match(/function mineReqPower\(level\)\{[^\n]+/) || [''])[0];
  const keys = ['a', 'b', 'c', 'd', 'e'], sends = []; let ov = null, POW = 0;
  const mk = () => ({ style: {}, isConnected: true, b: {}, innerHTML: '', remove() { this.isConnected = false; }, querySelector(k) { return this.b[k] || (this.b[k] = {}); }, querySelectorAll() { return []; } });
  const ctx = vm.createContext({ document: { createElement: mk, body: { appendChild: x => { ov = x; } } }, G: { team: keys, unlocked: Object.fromEntries(keys.map(k => [k, true])) }, HERO_KEYS: keys,
    mineReqLevel: () => 1, committedHeroes: () => new Set(), marchGatePower: () => POW, heroLevel: () => 99, myHeroPower: () => 1, worldHeroHp: () => new Promise(() => {}),
    uiIcon: () => '', statusIcon: () => '', ewT: (k, o) => k + JSON.stringify(o || {}), escapeHTML: s => s, mineLabel: m => m.id, mnResColor: () => '', resIconHtml: () => '', mineYieldShown: () => 1, mnResName: () => '', pickerHpLine: () => '',
    rsPickerHTML: () => '', rsPickerWire: () => {}, startMine: (m, s) => sends.push(m.id) });
  vm.runInContext(tables + '\n' + HTML.slice(start, end), ctx);
  let good = true;
  for (const lv of [4, 8, 10]) { const need = M.needPower(lv);
    POW = need - 1; ctx.openMineSelect({ id: 'u' + lv, level: lv }); const under = ov.innerHTML; ov.b['#mcGo'].onclick();
    POW = need; ctx.openMineSelect({ id: 'a' + lv, level: lv }); const atF = ov.innerHTML; ov.b['#mcGo'].onclick();
    const says = under.includes('mine.need_power{"n":"' + need.toLocaleString() + '"}') && !atF.includes('mine.need_power');
    const dis = /id="mcGo"[^>]*disabled/.test(under) && !/id="mcGo"[^>]*disabled/.test(atF);
    if (!(says && dis && sends.includes('a' + lv) && !sends.includes('u' + lv))) { good = false; console.log('   mine ' + lv + ': says ' + says + ', disabled under / enabled at ' + dis + ', sends ' + sends.join(',')); } }
  ok(good, 'the send panel: 1 power under the floor Send is disabled and says "Needs X power"; at the floor it sends (mines 4 / 8 / 10)'); }

console.log('test_mines_rate_1535.js: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
