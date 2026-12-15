// 22 Oct 2026 (Ember's Skyfall sweep, Phil: "Yes go"; ChatGPT's Market run-ahead pass):
//  1) Skyfall: your line showed "(N orders)" from a 5-per-member march allowance that v678's per-line kill cap replaced - it
//     counted down and went negative. It now shows the line's kills out of the cap, from the server's own kills/killsLeft.
//  2) Market: the Peace Shield showed its restock-time price and was charged the current-level price (95 shown, 98 charged).
// Usage: node test_skyfall_kills_shield_22oct.js [repo root]
const fs = require('fs'), path = require('path');
const root = process.argv[2] || path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
let fail = 0, n = 0;
const check = (ok, what) => { n++; if (!ok) { fail++; console.log('FAIL: ' + what); } };

// 1) Skyfall label: run the client's own label expression on the server's view fields, at every kill count
check(!/\('\+d\.assaultsLeft\+' orders\)/.test(html), 'the board still shows the dead "(N orders)" countdown');
// v1265 languages: the label is t('skyfall.kills',{n,m}) with the English "{n}/{m} kills" in lang/en.json - run it with that English
const EN = JSON.parse(fs.readFileSync(path.join(root, 'lang', 'en.json'), 'utf8'));
const tEn = (k, v) => { const s = EN[k]; if (s == null) throw new Error('missing English for ' + k); return s.replace(/\{(\w+)\}/g, (m, x) => v && v[x] != null ? String(v[x]) : ''); };
check(EN['skyfall.kills'] === '{n}/{m} kills', 'the English Skyfall kills label changed in lang/en.json');
const lab = (html.match(/' <span style="color:#ffd45e">\('(\+t\('skyfall\.kills',\{n:d\.kills\|0,m:\(d\.kills\|0\)\+\(d\.killsLeft\|0\)\}\)\+)'\)<\/span>'/) || [])[1];
check(!!lab, 'the board does not show kills out of the cap');
const cap = +(srv.match(/const WAR_KILL_CAP=(\d+)/) || [])[1];
check(cap === 5, 'WAR_KILL_CAP not found (want 5)');
check(/killsLeft:Math\.max\(0,WAR_KILL_CAP-\(d\.kills\|0\)\)/.test(srv) && /kills:d\.kills\|0/.test(srv), 'the server view no longer sends kills / killsLeft');
if (lab && cap) for (let k = 0; k <= cap; k++) {
  const d = { kills: k, killsLeft: Math.max(0, cap - k) };
  const shown = Function('d', 't', "return ''" + lab + "''")(d, tEn);
  if (shown !== k + '/' + cap + ' kills') { check(false, 'line with ' + k + ' kills shows "' + shown + '", want "' + k + '/' + cap + ' kills"'); break; }
}

// 2) Peace Shield: the shown price equals the server's charge at the CURRENT level, for every level 1-120.
//    v1533: the Peace Shield is a daily-shop item; its price is set by the server when the day's stock is rolled (shieldGems at the
//    player's level), the card shows the server's own slot price (it.price) and the buy charges that same stored price (shopsPrice).
//    v1533 v3/v5: the Market no longer sells a shield; the shields left (Arena / Spire coins, Shady diamonds) come from server/shop-pools.json, the
//    roll stores each slot's price, the card shows it.price and the buy charges that same stored price. Every shield line in every bracket has a price.
const POOLS = JSON.parse(fs.readFileSync(path.join(root, 'server', 'shop-pools.json'), 'utf8'));
const shieldLines = POOLS.brackets.flatMap(b => ['arena', 'spire', 'shady'].flatMap(s => (b[s] || []).filter(x => x.kind === 'shield')));
const shown = /dshopPriceIcon\(name,it\.pay\)\+(?:' '|'<span>')\+marketNumber\(it\.price\)/.test(html) && shieldLines.length > 0 && shieldLines.every(x => { const D = require(path.resolve(root, 'server', 'daily-shops.js')); return [1, 30, 120].every(L => D.amt(x.price, { L, gsa: 0, res: 0, stamMax: 59 + L, shieldGems: Math.round(70 * (1 + (L - 1) * 0.04)) }) > 0); })   /* v1533: the price may be a level spec (scaled with the shield price) */ && /price: amt\(def\.price, cx\)/.test(fs.readFileSync(path.join(root, 'server', 'daily-shops.js'), 'utf8'));
check(shown, 'the shop card does not show the server slot price for the Peace Shield');
const charge = (srv.match(/shieldGems:(Math\.round\(70\*\(1\+\(L-1\)\*0\.04\)\))/) || [])[1];
check(!!charge && /const price=shopsPrice\(me,led,name,it\), pay=it\.pay;/.test(srv), 'server daily-shop shield price formula / stored-price charge not found');
if (charge) for (let L = 1; L <= 120; L++) {
  const b = Function('L', 'return ' + charge)(L), want = Math.round(70 * (1 + (L - 1) * 0.04));
  if (b !== want) { check(false, 'level ' + L + ': server prices ' + b + ', expected ' + want); break; }
}
console.log(fail ? 'FAIL ' + fail + ' of ' + n : 'PASS ' + n + ' checks (Skyfall kills label, Peace Shield price = server charge)');
process.exit(fail ? 1 : 0);
