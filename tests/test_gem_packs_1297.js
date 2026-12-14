// v1297 (Phil 6 Nov: "$5 should be 600, $10 should be 1250, $20 should be 2600, $50 should be 6600, $100 ... 13400 diamonds" /
// "always 4.99 9.99 19.99 49.99 99.99"). The server (what a purchase pays) and the shop page (what it shows) agree on every pack.
// v1533: the Diamond shop reads the amounts from the server's offer list (LED.st.shop.packs = SHOP_OFFERS), so the check now RUNS the
// client's GEM_OFFERS against the server's SHOP_OFFERS: every pack's shown number, description and reward = what the server credits,
// both with the server's list and with the fallback used before the first ledger.
// Control: SRV=<v1296 server.js> HTML=<v1532 html> must FAIL.
const fs = require('fs'), path = require('path'), vm = require('vm'), R = path.join(__dirname, '..');
const srv = fs.readFileSync(process.env.SRV || path.join(R, 'server.js'), 'utf8');
const html = fs.readFileSync(process.env.HTML || path.join(R, 'emberweave-heroes.html'), 'utf8');
const want = [['d500', '$4.99', 4.99, 600, '600'], ['d1200', '$9.99', 9.99, 1250, '1,250'], ['d2800', '$19.99', 19.99, 2600, '2,600'], ['d6000', '$49.99', 49.99, 6600, '6,600'], ['d12500', '$99.99', 99.99, 13400, '13,400']];
let bad = 0, pass = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (c) pass++; else bad++; };
// the server's list, evaluated (not pattern-matched)
let SHOP_OFFERS = [], packs = {};
try {
  const s0 = srv.indexOf('const SHOP_OFFERS=['), s1 = srv.indexOf('];', s0) + 2;
  SHOP_OFFERS = vm.runInNewContext(srv.slice(s0, s1).replace('const SHOP_OFFERS=', '(') .replace(/\];$/, '])'));
  for (const o of SHOP_OFFERS) if (!o.real) packs[o.id] = o.amount | 0;
} catch (e) { ok(false, 'server SHOP_OFFERS evaluates (' + e.message + ')'); }
for (const [id, price, usd, amt] of want) { const o = SHOP_OFFERS.find(x => x.id === id) || {};
  ok(o.price === price && o.usd === usd && o.amount === amt, id + ': the server sells ' + price + ' for ' + amt + ' diamonds'); }
ok(/packs:shopPackAmounts\(\)/.test(srv), 'the ledger\'s shop block sends the pack amounts (packs:shopPackAmounts())');
// the client's list, evaluated with a stub t() that prints its params
let GEM = null;
function clientOffers(shop) {
  const s0 = html.indexOf('const GEM_PACK_FALLBACK='), g0 = html.indexOf('const GEM_OFFERS=['), g1 = html.indexOf('];', g0) + 2;
  if (s0 < 0 || g0 < 0) return null;
  const ctx = { shopSrv: () => shop, hudIcon: () => '<gem>', langDesc: s => s, t: (k, p) => k + JSON.stringify(p || {}) };
  vm.createContext(ctx); vm.runInContext(html.slice(s0, g0) + html.slice(g0, g1) + ';globalThis.GEM_OFFERS=GEM_OFFERS;', ctx);
  return ctx.GEM_OFFERS; }
for (const [label, shop] of [['the server list', { packs }], ['before the first ledger (fallback)', null]]) {
  try { GEM = clientOffers(shop); } catch (e) { GEM = null; console.log('  (client eval: ' + e.message + ')'); }
  ok(Array.isArray(GEM), 'client GEM_OFFERS evaluates (' + label + ')'); if (!GEM) continue;
  for (const o of SHOP_OFFERS) { if (o.real) continue; const c = GEM.find(x => x.id === o.id);
    if (!c) { ok(false, o.id + ': in the Diamond shop'); continue; }
    const shown = (o.amount | 0).toLocaleString('en-US'), r = c.reward || {};
    if (o.kind === 'gems') ok(c.price === o.price && r.amount === o.amount && c.name.includes('"n":"' + shown + '"') && c.detail.includes('"n":"' + shown + '"'),
      o.id + ' (' + label + '): shows ' + shown + ' diamonds, reward ' + r.amount + ' = server credit ' + o.amount);
    else ok(c.price === o.price && r.amount === o.amount && r.days === o.days && c.desc.includes('"n":' + o.amount + ',') && c.detail.includes('"total":"' + (o.amount * o.days).toLocaleString('en-US') + '"'),
      o.id + ' (' + label + '): ' + o.amount + ' a day for ' + o.days + ' days (total ' + (o.amount * o.days) + ') = server plan'); } }
{ const other = Object.assign({}, packs, { d1200: 1300 }); const g = clientOffers({ packs: other }); const c = g && g.find(x => x.id === 'd1200');
  ok(!!c && c.reward.amount === 1300 && c.name.includes('"n":"' + (1300).toLocaleString('en-US') + '"'), 'a server change of a pack amount reaches the shop screen with no client edit'); }
if (process.env.SRV || process.env.HTML) { console.log('CONTROL: ' + bad + ' failed as expected'); process.exit(bad ? 0 : 1); }
if (bad) { console.log('test_gem_packs_1297.js: ' + bad + ' FAILED'); process.exit(1); }
console.log('test_gem_packs_1297.js: ' + pass + ' checks passed');
