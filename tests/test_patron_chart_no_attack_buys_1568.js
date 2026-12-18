'use strict';
/* v1568 (Phil 14 Dec 2026: "Attacks are not buyable with diamonds" / "only attack cards refresh"; v1558 made /api/patron/buy-attacks refuse).
   The Patron benefit chart (server/patron-benefits.js = window.PATRON_BENEFITS) still advertised attack buys after v1558:
   "Unlocks buying attacks: 1 buy a day (10 attacks for 400 diamonds)" (EGP 3) and "N attack buys a day" (EGP 5/9/13/15, EDP 3/6/9/12/15),
   plus a stray string after EDP 15 made PATRON_BENEFITS.edp 17 long. Checks:
   - no chart line advertises buying attacks or the 400-diamond attack pack, in English or in any language's content pack;
   - PATRON_BENEFITS.egp = 16 levels (EGP 0-15), .edp = 16 (null + EDP 1-15), every level a non-empty list of strings;
   - every other chart line is unchanged against live v1567 (e4bd53c56), and every other content-pack translation is unchanged;
   - the page's content-pack hashes (EW_LANG_CV) match the packs it ships, so no browser keeps the old pack;
   - the server still refuses diamond attack buys (behaviour unchanged).
   Run: node tests/test_patron_chart_no_attack_buys_1568.js */
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const LIVE = 'e4bd53c569ac20c71ef18130637a54792c04c686';   // live v1567
let P = 0, F = 0;
const ok = (c, m, d) => { if (c) { P++; console.log('  PASS  ' + m); } else { F++; console.log('  FAIL  ' + m + (d !== undefined ? ' ' + JSON.stringify(d).slice(0, 600) : '')); } };
const gitShow = f => cp.execFileSync('git', ['show', LIVE + ':' + f], { cwd: ROOT, maxBuffer: 1 << 27 }).toString('utf8');
const loadChart = src => { const m = { exports: {} }; new Function('module', 'window', 'globalThis', src)(m, undefined, {}); return m.exports; };

const ATTACK_BUY = /attack buys?\b|buying attacks|buy attacks a day|attacks? for \d+ diamonds|\{\d\} attacks for \{\d\} diamonds/i;
const TEMPLATE = 'Unlocks buying attacks: {0} buy a day ({1} attacks for {2} diamonds)';
const CODES = ['es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi', 'en-XA'];

// 1. the chart itself
const B = loadChart(fs.readFileSync(path.join(ROOT, 'server', 'patron-benefits.js'), 'utf8'));
const lines = [].concat(...B.egp.map((l, i) => (l || []).map(s => ['EGP ' + i, s])), ...B.edp.map((l, i) => (Array.isArray(l) ? l : l == null ? [] : [l]).map(s => ['EDP ' + i, s])));
const bad = lines.filter(([, s]) => ATTACK_BUY.test(s) || /400 diamonds/.test(s) && /attack/i.test(s));
ok(bad.length === 0, 'no chart line advertises buying attacks or the 400-diamond attack pack', bad);
ok(B.egp.length === 16, 'PATRON_BENEFITS.egp has 16 levels (EGP 0-15)', B.egp.length);
ok(B.edp.length === 16 && B.edp[0] === null, 'PATRON_BENEFITS.edp has 16 entries (null + EDP 1-15; the stray string after EDP 15 is gone)', B.edp.length);
ok(B.egp.every(l => Array.isArray(l) && l.length > 0 && l.every(s => typeof s === 'string' && s.trim())) &&
   B.edp.slice(1).every(l => Array.isArray(l) && l.length > 0 && l.every(s => typeof s === 'string' && s.trim())), 'every level is a non-empty list of text lines (no level left empty)');
ok(B.edp[15].includes('+50% more wall damage on every city attack hit') && B.edp[15].filter(s => /wall damage/.test(s)).length === 1, 'EDP 15 keeps its one "+50% more wall damage" line');

// 2. every other line unchanged against live
const L = loadChart(gitShow('server/patron-benefits.js'));
const keep = l => (l || []).filter(s => !ATTACK_BUY.test(s));
const want = { egp: L.egp.map(keep), edp: L.edp.slice(0, 16).map((l, i) => i === 0 ? null : keep(l)) };
ok(JSON.stringify(want) === JSON.stringify({ egp: B.egp, edp: B.edp }), 'every other chart line is the same as live v1567, in the same order');
const removed = lines.length === 0 ? -1 : [].concat(...L.egp, ...L.edp.slice(1, 16)).length - lines.length;
ok(removed === 10 && L.edp.length === 17, 'exactly the 10 attack-buy lines are gone (live had them + the stray 17th EDP entry)', { removed, liveEdp: L.edp.length });

// 3. every language: the attack-buy template is gone, every other translation unchanged
const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
const CV = JSON.parse(html.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
const h8 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const NOTE_TPL = t => { let n = 0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g, m => ('{<&'.includes(m[0]) ? m : '{' + (n++) + '}')); };   // test_patchnotes_translated's rule
const NOTE_LINES = new Set([].concat(...(JSON.parse(fs.readFileSync(path.join(ROOT, 'patchnotes.json'), 'utf8')).patches || []).slice(0, 10).map(n => [n.title, ...(n.items || [])])).filter(Boolean).map(NOTE_TPL));
const enC = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'lang', 'content', 'en.json'), 'utf8'));
ok(!(TEMPLATE in enC) && !Object.keys(enC).some(k => ATTACK_BUY.test(k)), 'the content source list (tools/lang/content/en.json) has no attack-buy template');
for (const c of CODES) {
  const raw = fs.readFileSync(path.join(ROOT, 'lang', c + '.content.json'), 'utf8'), d = JSON.parse(raw), live = JSON.parse(gitShow('lang/' + c + '.content.json'));
  const hits = Object.keys(d).filter(k => ATTACK_BUY.test(k) && !NOTE_LINES.has(k));   // the v1568 patch note itself says the buys are gone
  const liveRest = Object.assign({}, live); delete liveRest[TEMPLATE];
  const changed = Object.keys(liveRest).filter(k => d[k] !== liveRest[k]), extra = Object.keys(d).filter(k => !(k in live) && !NOTE_LINES.has(k));
  ok(hits.length === 0 && (TEMPLATE in live) && !(TEMPLATE in d) && changed.length === 0 && extra.length === 0, c + ': the attack-buy line is gone, every other translation unchanged (only new patch-note lines added)', { hits, changed: changed.slice(0, 3), extra: extra.slice(0, 3) });
  ok(CV[c === 'en-XA' ? 'qps' : c] === h8(raw), c + ': the page names this pack\'s new hash (EW_LANG_CV), so browsers fetch the new pack', { page: CV[c === 'en-XA' ? 'qps' : c], file: h8(raw) });
  const tf = path.join(ROOT, 'tools', 'lang', 'content', c, 'V1417_patron_benefits_f.json');
  if (fs.existsSync(tf)) ok(!(TEMPLATE in JSON.parse(fs.readFileSync(tf, 'utf8'))), c + ': the translator file has no attack-buy line either');
}

// 4. server behaviour unchanged: the diamond attack buy still refuses
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/if\(p==='\/api\/patron\/buy-attacks'\)\{[^\n]*\n\s*return send\(res,400,\{ok:false,error:'Attacks cannot be bought with diamonds\. Use an attack card\.',code:'no_diamond_attacks'\}\); \}/.test(srv),
  '/api/patron/buy-attacks still refuses (no diamonds taken, no attacks added)');
ok(!/10 attacks cost 400 diamonds/.test(srv), 'the stale "10 attacks cost 400 diamonds" comment is gone');

console.log('test_patron_chart_no_attack_buys_1568.js: ' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
