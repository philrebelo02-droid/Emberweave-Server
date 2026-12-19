'use strict';
/* v1535 MINE RATE (Phil 14 Dec 2026): ONLY (1) the resources a mine trip gives scale with the MINE's level, so mining is not pointless next
   to the top-bar resource buy, and (2) a RECOMMENDED team power per mine (Phil 15 Dec: "None of it should be level locked. It should all be
   power locked. You dont need the power to do it, that's the recommended power. If you are less than 5% [power] than it, it should be pretty
   hard to take the mine. 5% more should be easier to take."). Nothing else changes.
   1. the mine-level table (1-10): haul + power floor, server = client, rising; a mine holds 3 hauls of the new size
   2. mines vs buy, commander levels 10 / 20 / ... / 100 and every level 1-100, printed for information (v1565 Phil 17 Dec: the hauls are
      his own table, levels 2-10 cut - no longer sized to a day of top-bar buys). CONTROL: the v1533 haul is a small fraction of the buy day.
   3. what must not change: the top-bar buy (amount, prices, buys a day), city garrison pay, the shop Resource Crate / Chest (their
      shop-pools.json entries are the a7b917097 ones; the shop haul is byte-for-byte v1533), and no shop reads server/mine-haul.js
      (v1536: the daily shops are back on top of the v1535 mines)
   4. recommended power, no lock: the march route has no hero-level lock and no power gate, it freezes the talent-less squad power; the
      resolve rolls winChance on it (server-seeded) and re-fights with weaker / stronger guardians until the watchable fight agrees; the send
      panel never disables Send for power or level and shows power / recommended + Very hard / Hard / Even / Easier / Easy (16 language files)
   5. the win-rate curve: measured over many server-style seeds at -10 / -5 / 0 / +5 / +10 % of the recommended power, every mine level
   6. the watchable fight agrees with the roll: the real battle engine (server/sim-host.js, the page's own fight code), squads from weak to
      far above the usual guardians, mines 1 / 4 / 7 / 10, both roll results; and the full resolve (roll + fight) measured at the five points */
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
ok(JSON.stringify(M.HAUL) === JSON.stringify([600, 960, 1540, 2460, 3930, 6290, 10070, 15120, 22180, 29860]), 'v1565 Phil 17 Dec (levels 2-10 cut): haul 600 / 960 / 1,540 / 2,460 / 3,930 / 6,290 / 10,070 / 15,120 / 22,180 / 29,860 (levels 1-7 = 600 x 1.6 a level; per-second proof: test_mine_haul_total_1565)', M.HAUL);
ok(M.HAUL[0] === 600 && M.HAUL.every((h, i) => h >= oldHaul(i + 1)), 'level 1 unchanged (600); every level still pays more than the v1533 haul');
ok(JSON.stringify(M.POWER) === JSON.stringify([7500, 15000, 25000, 36500, 50500, 70000, 90000, 130000, 177500, 216500]), 'recommended power (15 Dec, 90% of the average gate power where the band opens: L1 / L11 / ... / L91): 7,500 / 15,000 / 25,000 / 36,500 / 50,500 / 70,000 / 90,000 / 130,000 / 177,500 / 216,500');
console.log('   mine | haul v1533 -> v1535 | stock (3 hauls) | recommended power (v1399 floor)');
for (let m = 1; m <= 10; m++) console.log('   ' + String(m).padStart(4) + ' | ' + fmt(oldHaul(m)).padStart(6) + ' -> ' + fmt(M.haul(m)).padStart(8) + ' | ' + fmt(3 * M.haul(m)).padStart(9) + ' | ' + fmt(M.recPower(m)).padStart(7) + ' (' + fmt(300 * Math.pow(1.75, m - 1) * 1.4276 * 1.096) + ')');

console.log('== 2. mines vs buy: one active mining day vs the full day of top-bar buys ==');
console.log('   L    | mine | mining day (8 trips) | buy day (8 x 4 res) | ratio | v1533 ratio');
for (const L of [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]) console.log('   ' + String(L).padStart(4) + ' | ' + String(M.fitMine(L)).padStart(4) + ' | ' + fmt(mineDay(L)).padStart(20) + ' | ' + fmt(buyDay(L)).padStart(19) + ' | ' + (mineDay(L) / buyDay(L)).toFixed(2) + '  | ' + (mineDay(L, oldHaul) / buyDay(L)).toFixed(2));
console.log('   (v1565 Phil 17 Dec: the hauls are his table, no longer sized to the buy day - the ratios above are for information)');
let lo = 9, hi = 0, loAt = 0, hiAt = 0; for (let L = 1; L <= 100; L++) { const r = mineDay(L) / buyDay(L); if (r < lo) { lo = r; loAt = L; } if (r > hi) { hi = r; hiAt = L; } }
console.log('   mining day / buy day over commander levels 1-100: lowest ' + lo.toFixed(2) + 'x at L' + loAt + ', highest ' + hi.toFixed(2) + 'x at L' + hiAt);
ok(M.fitMine(10) === 1 && M.fitMine(11) === 2 && M.fitMine(70) === 7 && M.fitMine(71) === 8 && M.fitMine(100) === 10, 'the fitting mine is ceil(L/10)');
ok([10, 20, 40, 70, 100].every(L => mineDay(L, oldHaul) / buyDay(L) < 0.2), 'CONTROL: the v1533 haul is under 0.2x the buy day at L10/20/40/70/100 (mining was pointless)');

console.log('== 3. what must not change ==');
ok(/\nfunction resShopAmount\(level\)\{ return Math\.max\(100,Math\.round\(ACADEMY_ECON\.levelCost\(Math\.max\(1,Math\.min\(120,level\|0\)\)\)\*\.01\)\*10\); \}/.test(SRC), 'top-bar buy amount: resShopAmount is v1533 (10 packs = one Academy level)');
ok(/\nconst SHOP_RES_COSTS=\[20,20,30,30,50,50,100,100\];/.test(SRC) && /resBuys: {5}\[4,4,5,5,6,6,7,7,8,8,8,8,8,8,8,8\],/.test(SRC), 'top-bar buy prices and buys a day (4-8 by Patron level) are v1533');
ok(/return \{day:sh\.day,used,max,eligible,cost:eligible\?SHOP_RES_COSTS\[used\]:null,each:acadBuyAmount\(ledPlayerLevel\(led\)\)\};/.test(SRC), 'v1565 (Phil 17 Dec): the top-bar quote pays acadBuyAmount (1% of levelCost); the hauls above still read the unchanged resShopAmount');
const h = f => crypto.createHash('sha1').update(rd(f).replace(/\r\n/g, '\n')).digest('hex').slice(0, 12);
ok(h('server/world-city-pay.js') === '1fc515051663', 'city garrison pay (server/world-city-pay.js) is byte-for-byte v1533', h('server/world-city-pay.js'));
{ /* the Resource Crate / Chest entries (every shop-pools.json item with a haul) are the a7b917097 ones - deals (7833cc65f) and the step-down fix
     (f86b12275) changed only teleport prices and glyph amounts */
  const hauls = []; (function walk(o, p) { if (Array.isArray(o)) o.forEach((x, i) => walk(x, p + '/' + i)); else if (o && typeof o === 'object') { if ('haul' in o) hauls.push(p + '=' + JSON.stringify(o)); else for (const k of Object.keys(o)) walk(o[k], p + '/' + k); } })(JSON.parse(rd('server/shop-pools.json')), '');
  const fp = crypto.createHash('sha1').update(hauls.join('\n')).digest('hex').slice(0, 12);
  ok(hauls.length === 25 && fp === '35c12cb66ea0', 'the shop Resource Crate / Chest entries (server/shop-pools.json) are the a7b917097 ones', [hauls.length, fp]); }
ok(Array.from({ length: 100 }, (_, i) => i + 1).every(L => D.mineHaul(L) === oldHaul(Math.ceil(L / 10))), 'the shop crates still read the v1533 haul (daily-shops mineHaul), not the new mine trip haul');
{ /* no shop reads the new mine haul table: only server.js loads server/mine-haul.js */
  const users = []; (function walk(d) { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); } else if (/\.c?js$/.test(e.name) && p !== 'server/mine-haul.js' && /require\([^)]*mine-haul/.test(rd(p))) users.push(p); } })('server');
  ok(!users.length && (SRC.match(/require\('\.\/server\/mine-haul\.js'\)/g) || []).length === 1 && !/require\([^)]*mine-haul/.test(rd('server/daily-shops.js')), 'no shop reads the mine haul: only server.js loads server/mine-haul.js (server/daily-shops.js keeps its own v1533 haul)', users); }

console.log('== 4. recommended power, no lock ==');
ok(/const MINE_HAUL=require\('\.\/server\/mine-haul\.js'\)/.test(SRC), 'server.js loads server/mine-haul.js');
ok(/function mineHaulBase\(level\)\{ return MINE_HAUL\.haul\(level\); \}/.test(SRC) && /\nconst MINE_HAULS=3;/.test(SRC) && (/function mineLeft\(node,epoch\)\{[^\n]*mineHaulBase\(node\.level\)\*MINE_HAULS/.test(SRC) || (/function mineTotal\(node\)\{ return mineHaulBase\(node\.level\)\*MINE_HAULS; \}/.test(SRC) && /function mineLeft\(node,epoch,now=Date\.now\(\)\)\{[^\n]*mineTotal\(node\)/.test(SRC)))   /* v1541: the hut's per-second mineLeft reads mineTotal */, 'a trip pays the table and a mine holds 3 hauls of it');
ok(/granted=(?:partial\?Math\.floor\(take\*minerMul\):)?\(take>=mineHaulBase\(mineLv\)\)\?Math\.round\(mineHaulBase\(mineLv\)\*minerMul\)/.test(SRC), 'a won full haul = mineHaulBase x the guild / city / shrine multiplier (what the client shows)');
const startSrc = SRC.slice(SRC.indexOf("if(p==='/api/world/mine/start'){"), SRC.indexOf("const host=simHost();", SRC.indexOf("if(p==='/api/world/mine/start'){")));
ok(startSrc.length > 500 && !/needLevel|needPower|card power\.|ledHeroLevel/.test(startSrc) && !/const needLevel=\[/.test(SRC), 'the march route asks no hero level and no power (mine and Guild Quarry marches share it)');
ok(/const power=mineSquadPower\(me,ids\);/.test(startSrc) && /resolved:false,power,recPower,/.test(SRC) && /arriveAt:march\.arriveAt,homeAt:march\.homeAt,travel,gather(?::gatherHere,gatherFull,haul,take)?,power,recPower\}/.test(SRC), 'the route freezes the talent-less squad power and the recommended power on the march (and replies with both)');
ok(/function mineSquadPower\(u,ids\)\{ return ids\.reduce\(\(sum,k\)=>sum\+heroGatePower\(u,k\),0\); \}/.test(SRC), 'squad power = the talent-less card (heroGatePower) - the number the page shows in the send panel');
ok(/const MINE_ODDS_ON=!\(process\.env\.NODE_ENV==='test'&&process\.env\.WORLD_MINE_ODDS!=='roll'\);/.test(SRC) && /power=\(\+march\.power>0\)\?\+march\.power:mineSquadPower\(u,march\.heroIds\|\|\[\]\)/.test(SRC) && /won:MINE_HAUL\.rollWon\(power,lv,srvSeed\('world-mine-odds',u\.id,march\.id\)\)/.test(SRC), 'the resolve rolls winChance on the frozen power, seeded from the server secret (off only for NODE_ENV=test fixtures)');
ok(/const odds=mineOdds\(march,me\);\r?\n\s*if\(odds&&battle\.won!==odds\.won\)\{ for\(const st of MINE_HAUL\.guardSteps\(odds\.won\)\)\{\r?\n\s*const g2=baseGarrison\.map\(g=>MINE_HAUL\.guardAt\(g,st\)\)/.test(SRC) && /garrison=g2; battle=b2; if\(b2\.won===odds\.won\) break; \} \}/.test(SRC) && /replay:\{seed,snaps:fightSnaps,foe:garrison,/.test(SRC), 'a fight that disagrees with the roll is fought again with weaker / stronger guardians; the receipt replays the fight that agreed');
const LANGS = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'];
const NEWK = { 'mine.rec_power': ['{p}'], 'mine.send_up_rec': ['{res}', '{p}'], 'mine.odds_very_hard': [], 'mine.odds_hard': [], 'mine.odds_even': [], 'mine.odds_easier': [], 'mine.odds_easy': [] };
const EN = JSON.parse(rd('lang/en.json'));
const missing = []; for (const c of LANGS) { const d = JSON.parse(rd('lang/' + c + '.json')); for (const [k, vars] of Object.entries(NEWK)) { const v = d[k]; if (!(typeof v === 'string' && v && vars.every(x => v.includes(x)) && (c === 'en' || v !== EN[k]))) missing.push(c + ' ' + k); } }
ok(!missing.length && /"mine\.rec_power":"Recommended power \{p\}"/.test(HTML) && /"mine\.odds_even":"Even"/.test(HTML), 'the 7 new lines (Recommended power, the send line, 5 hints) are in all 16 language files (translated) and the page', missing);
const V = JSON.parse((HTML.match(/\nconst EW_LANG_V=(\{.*?\});\r?\n/) || [0, '{}'])[1]);
ok(LANGS.every(c => crypto.createHash('sha1').update(rd('lang/' + c + '.json')).digest('hex').slice(0, 8) === V[c]), 'EW_LANG_V matches every language file');
const CV = JSON.parse((HTML.match(/\nconst EW_LANG_CV=(\{.*?\});/) || [0, '{}'])[1]);
ok(LANGS.slice(1).concat(['en-XA']).every(c => crypto.createHash('sha1').update(rd('lang/' + c + '.content.json')).digest('hex').slice(0, 8) === CV[c === 'en-XA' ? 'qps' : c]), 'EW_LANG_CV matches every content pack (the patch note lines)');
const popup = HTML.slice(HTML.indexOf('function openMineInfo('), HTML.indexOf('async function worldHeroHp('));
ok(/ewT\('mine\.rec_power',/.test(popup) && !/mine\.needs|mineReqLevel/.test(popup), 'the mine card says "Recommended power X" (no hero level)');
{ /* the client hint = the server hint */
  const hintSrc = (HTML.match(/function mineOddsHint\(pow,level\)\{[^\n]+/) || [''])[0], tbl = (HTML.match(/const MINE_POWER_TABLE=[^\n]+/) || [''])[0] + '\n' + (HTML.match(/function mineReqPower\(level\)\{[^\n]+/) || [''])[0];
  const cx = vm.createContext({}); vm.runInContext(tbl + '\n' + hintSrc, cx); let same = true;
  for (let lv = 1; lv <= 10; lv++) for (let r = 0.5; r <= 1.5; r += 0.0025) { const p = Math.round(M.recPower(lv) * r); if (cx.mineOddsHint(p, lv) !== M.hint(p, lv)) same = false; }
  ok(same && M.hint(M.recPower(4) * 0.9, 4) === 'very_hard' && M.hint(M.recPower(4) * 0.95, 4) === 'hard' && M.hint(M.recPower(4), 4) === 'even' && M.hint(M.recPower(4) * 1.05, 4) === 'easier' && M.hint(M.recPower(4) * 1.1, 4) === 'easy', 'the page hint = server/mine-haul.js hint at every mine level (-10% Very hard, -5% Hard, even Even, +5% Easier, +10% Easy)'); }
{ /* the send panel: never disabled for power or level, it sends at any power and names the odds */
  const start = HTML.indexOf('function rsPickerWire('), end = HTML.indexOf('// send a squad to mine:', start);
  const tables = (HTML.match(/const MINE_POWER_TABLE=[^\n]+/) || [''])[0] + '\n' + (HTML.match(/function mineReqPower\(level\)\{[^\n]+/) || [''])[0] + '\n' + (HTML.match(/function mineOddsHint\(pow,level\)\{[^\n]+/) || [''])[0] + '\n' + (HTML.match(/function mineOddsText\(h\)\{[^\n]+/) || [''])[0];
  const keys = ['a', 'b', 'c', 'd', 'e'], sends = []; let ov = null, POW = 0;
  const mk = () => ({ style: {}, isConnected: true, b: {}, innerHTML: '', remove() { this.isConnected = false; }, querySelector(k) { return this.b[k] || (this.b[k] = {}); }, querySelectorAll() { return []; } });
  const ctx = vm.createContext({ document: { createElement: mk, body: { appendChild: x => { ov = x; } } }, G: { team: keys, unlocked: Object.fromEntries(keys.map(k => [k, true])) }, HERO_KEYS: keys,
    mineReqLevel: () => 99, committedHeroes: () => new Set(), marchGatePower: () => POW, heroLevel: () => 1, myHeroPower: () => 1, worldHeroHp: () => new Promise(() => {}),
    uiIcon: () => '', statusIcon: () => '', ewT: (k, o) => k + JSON.stringify(o || {}), escapeHTML: s => s, mineLabel: m => m.id, mnResColor: () => '', resIconHtml: () => '', mineYieldShown: () => 1, mnResName: () => '', pickerHpLine: () => '',
    rsPickerHTML: () => '', rsPickerWire: () => {}, wallAutoPick: f => keys.filter(f).slice(0, 5),   /* the wall pre-pick (no wall set = the team) */ startMine: (m, s) => sends.push(m.id) });
  vm.runInContext(tables + '\n' + HTML.slice(start, end), ctx);
  let good = true; const seen = [];
  for (const lv of [1, 4, 8, 10]) for (const [r, want] of [[0.01, 'very_hard'], [0.95, 'hard'], [1, 'even'], [1.05, 'easier'], [1.5, 'easy']]) {
    POW = Math.round(M.recPower(lv) * r); const id = lv + ':' + r; ctx.openMineSelect({ id, level: lv }); const h = ov.innerHTML; ov.b['#mcGo'].onclick();
    const fine = !/id="mcGo"[^>]*disabled/.test(h) && sends.includes(id) && h.includes('data-hint="' + want + '"') && h.includes('mine.odds_' + want + '{}') && h.includes(M.recPower(lv).toLocaleString()) && h.includes(POW.toLocaleString()) && !/mine\.need_power|mine\.need_lv/.test(h) && h.includes('mine.send_up_rec');
    if (!fine) { good = false; console.log('   mine ' + lv + ' at ' + r + ': ' + h.slice(0, 400)); } else seen.push(want); }
  ok(good && new Set(seen).size === 5, 'the send panel (mines 1 / 4 / 8 / 10, heroes far under the old level lock): Send always works; it shows squad power / recommended and Very hard / Hard / Even / Easier / Easy'); }

console.log('== 5. the win-rate curve (server roll, many seeds) ==');
{ const secret = crypto.randomBytes(32), seed = (...p) => crypto.createHmac('sha256', secret).update(['world-mine-odds', ...p].join('|')).digest().readUInt32BE(0) >>> 0;   // = server.js srvSeed
  const N = 20000, PTS = [-0.10, -0.05, 0, 0.05, 0.10], rate = {};
  console.log('   mine | ' + PTS.map(d => ((d > 0 ? '+' : '') + Math.round(d * 100) + '%').padStart(6)).join(' | ') + '   (won trips of ' + N + ')');
  for (let lv = 1; lv <= 10; lv++) { const row = PTS.map(d => { const p = Math.round(M.recPower(lv) * (1 + d)); let w = 0; for (let i = 0; i < N; i++) if (M.rollWon(p, lv, seed('u' + lv, 'march' + d + ':' + i))) w++; return w / N; });
    rate[lv] = row; console.log('   ' + String(lv).padStart(4) + ' | ' + row.map(x => (x * 100).toFixed(1).padStart(5) + '%').join(' | ')); }
  const all = Object.values(rate), band = (i, lo, hi) => all.every(r => r[i] >= lo && r[i] <= hi);
  ok(band(0, 0.03, 0.10), '-10%: very likely to lose (3-10% won)');
  ok(band(1, 0.16, 0.27), '-5%: pretty hard (16-27% won)');
  ok(band(2, 0.47, 0.53), 'at the recommended power: about a coin flip (47-53%)');
  ok(band(3, 0.73, 0.84), '+5%: easier (73-84% won)');
  ok(band(4, 0.89, 0.96), '+10%: near-certain (89-96% won)');
  ok(all.every(r => r.every((x, i) => i === 0 || x > r[i - 1])), 'more power always wins more often');
  ok(M.winChance(M.recPower(10) * 1.3, 10) > 0.998 && M.winChance(M.recPower(10) * 0.7, 10) < 0.0002 && M.winChance(0, 3) === 0, 'far above: a sure win (+30% > 99.8%); far below: a sure loss (-30% < 0.02%); no squad: 0'); }

console.log('== 6. the watchable fight agrees with the roll (the real battle engine) ==');
{ const SH = require('../server/sim-host.js'), SIM = require('../server/sim.js'), host = SH.load(path.join(ROOT, 'emberweave-heroes.html'));
  const keys = Object.keys(SIM.HERO_BASE).slice(0, 5), base = host.snapSquad(keys);
  const scaled = f => base.map(s => { const o = JSON.parse(JSON.stringify(s)); for (const k of ['maxHp', 'hp', 'worldEntryHpCap']) if (typeof o[k] === 'number') o[k] *= f; for (const k of ['dmg', 'apow']) if (typeof o[k] === 'number') o[k] *= f; return o; });
  /* = server.js /api/world/mine/resolve: the usual guardians first, then guardSteps until the fight ends the way the roll said */
  const resolve = (snaps, node, want, seed) => { const g0 = host.mineGarrison(node); let garrison = g0, b = host.auto(snaps, garrison, seed), fights = 1;
    if (b.won !== want) for (const st of M.guardSteps(want)) { const g2 = g0.map(g => M.guardAt(g, st)); b = host.auto(JSON.parse(JSON.stringify(snaps)), g2, seed); garrison = g2; fights++; if (b.won === want) break; }
    return { won: b.won, fights, garrison }; };
  let agree = 0, total = 0, maxF = 0, replayOk = true, levelOk = true; const misses = [], shown = {};
  for (const f of [0.5, 1, 4, 16, 40]) for (const lv of [1, 4, 7, 10]) for (const want of [true, false]) {
    const node = { id: 'mn1_' + lv, level: lv }, seed = 1000 + lv * 7 + (want ? 1 : 0), sq = scaled(f), r = resolve(sq, node, want, seed); total++; maxF = Math.max(maxF, r.fights);
    const g0 = host.mineGarrison(node); shown[lv] = Math.max(shown[lv] || 0, ...r.garrison.map(g => g.level)); if (r.garrison.some((g, i) => g.level !== g0[i].level || g.key !== g0[i].key)) levelOk = false;
    if (r.won === want) agree++; else misses.push('x' + f + ' mine ' + lv + ' ' + (want ? 'win' : 'loss'));
    if (host.auto(JSON.parse(JSON.stringify(sq)), r.garrison, seed).won !== r.won) replayOk = false; }
  ok(agree === total, 'every roll gets a fight that ends its way (' + agree + '/' + total + ', at most ' + maxF + ' fights; squads x0.5 to x40 of a level-1 line, mines 1 / 4 / 7 / 10)', misses);
  ok(levelOk, 'a rewatched mine fight always shows the usual guardians of the mine at their usual level (highest shown: ' + Object.entries(shown).map(([l, v]) => 'mine ' + l + ' L' + v).join(', ') + ')');
  ok(replayOk, 'the receipt fight replays to the same result (same squad, guardians and seed)');
  /* the measured curve: a strong squad (x16, far above the usual guardians) at mine 10, many marches, the full resolve at the five points */
  const sq = scaled(16), node = { id: 'mn1_10', level: 10 }, rec = M.recPower(10), secret = crypto.randomBytes(32), K = 60, out = [];
  for (const d of [-0.10, -0.05, 0, 0.05, 0.10]) { const p = Math.round(rec * (1 + d)); let w = 0;
    for (let i = 0; i < K; i++) { const u = crypto.createHmac('sha256', secret).update('world-mine-odds|u|m' + d + ':' + i).digest().readUInt32BE(0) >>> 0; if (resolve(sq, node, M.rollWon(p, 10, u), 5000 + i).won) w++; }
    out.push(w / K); }
  console.log('   full resolve (roll + watchable fight), ' + K + ' marches each: ' + ['-10%', '-5%', '0%', '+5%', '+10%'].map((l, n) => l + ' ' + (out[n] * 100).toFixed(0) + '%').join(' | '));
  ok(out[0] < 0.2 && out[1] < 0.42 && out[2] > 0.3 && out[2] < 0.7 && out[3] > 0.6 && out[4] > 0.8 && out[0] <= out[2] && out[2] <= out[4], 'the fights the players watch follow the curve (' + out.map(x => (x * 100).toFixed(0) + '%').join(' / ') + ')'); }

console.log('test_mines_rate_1535.js: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
