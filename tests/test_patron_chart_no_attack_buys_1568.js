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
   v1570 (Phil 15 + 18 Dec: "The egp and edp is meant to have a limit to using cards per day" / "USING" / "Not buying"): the chart gains the attack-card USE
   lines at the old levels (EGP 0 "cannot use attack cards", EGP 3 "Unlocks attack cards: 1 card a day (+10 attacks each)", EGP 5/9/13/15 and EDP 3/6/9/12/15
   "N attack cards a day"); BUY wording stays banned, every other line + translation is unchanged against live v1568 (cdf1e21f8).
   v1574 (Phil 18 Dec): Skyfall lines join the chart (EGP 0/5/11, EDP 1/8) and two lines for things that do not exist leave it ("Unlocks Arena instant
   reset", "5 heroes on a guild war line" + their content templates): the comparisons below leave those out, and check them.
   Run: node tests/test_patron_chart_no_attack_buys_1568.js */
const fs = require('fs'), path = require('path'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const LIVE = 'e4bd53c569ac20c71ef18130637a54792c04c686';   // live v1567 (had the attack-buy lines)
const LIVE68 = 'cdf1e21f8be95971dee9512e188310404ecc04a3';   // live v1568 (buy lines gone, no card lines yet)
let P = 0, F = 0;
const ok = (c, m, d) => { if (c) { P++; console.log('  PASS  ' + m); } else { F++; console.log('  FAIL  ' + m + (d !== undefined ? ' ' + JSON.stringify(d).slice(0, 600) : '')); } };
const gitShow = (f, rev) => cp.execFileSync('git', ['show', (rev || LIVE) + ':' + f], { cwd: ROOT, maxBuffer: 1 << 27 }).toString('utf8');
const loadChart = src => { const m = { exports: {} }; new Function('module', 'window', 'globalThis', src)(m, undefined, {}); return m.exports; };

const ATTACK_BUY = /attack buys?\b|buying attacks|\bbuy attacks\b|buy attack cards|buying attack cards|attacks? for \d+ diamonds|\{\d\} attacks for \{\d\} diamonds/i;
const TEMPLATE = 'Unlocks buying attacks: {0} buy a day ({1} attacks for {2} diamonds)';
const CARD_LINES = { egp: { 0: ['cannot use attack cards'], 3: ['Unlocks attack cards: 1 card a day (+10 attacks each)'], 5: ['2 attack cards a day'], 9: ['3 attack cards a day'], 13: ['4 attack cards a day'], 15: ['5 attack cards a day'] },
  edp: { 3: ['6 attack cards a day'], 6: ['7 attack cards a day'], 9: ['8 attack cards a day'], 12: ['9 attack cards a day'], 15: ['10 attack cards a day'] } };   // v1570
const CARD_TPL = ['cannot use attack cards', 'Unlocks attack cards: {0} card a day (+{1} attacks each)'], OLD_EGP0 = 'cannot buy attacks';
const GONE = ['Unlocks Arena instant reset', '5 heroes on a guild war line'], GONE_TPL = ['Unlocks Arena instant reset', '{0} heroes on a guild war line'];   // v1574
const isSky = s => /^\d+ Skyfall lines$/.test(s);   // v1574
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

// 2. v1570: the attack-card USE lines sit at Phil's levels; every other line unchanged against live v1568
{ const L8 = loadChart(gitShow('server/patron-benefits.js', LIVE68)); const isCard = s => /attack cards?\b/i.test(s);
  const want8 = { egp: L8.egp.map((l, i) => l.filter(s => s !== OLD_EGP0 && !GONE.includes(s))), edp: L8.edp.map(l => l == null ? null : l.filter(s => !GONE.includes(s))) };
  const got = { egp: B.egp.map(l => l.filter(s => !isCard(s) && !isSky(s))), edp: B.edp.map(l => l == null ? null : l.filter(s => !isCard(s) && !isSky(s))) };
  ok(JSON.stringify(want8) === JSON.stringify(got), 'v1570: every non-card chart line is the same as live v1568, in the same order (EGP 0 "cannot buy attacks" replaced)');
  const cards = { egp: {}, edp: {} }; B.egp.forEach((l, i) => { const c = l.filter(isCard); if (c.length) cards.egp[i] = c; }); B.edp.forEach((l, i) => { const c = (l || []).filter(isCard); if (c.length) cards.edp[i] = c; });
  ok(JSON.stringify(cards) === JSON.stringify(CARD_LINES), 'v1570: the attack-card USE lines are exactly at EGP 0/3/5/9/13/15 and EDP 3/6/9/12/15', cards);
  ok(lines.filter(([, s]) => /attack card/i.test(s)).every(([, s]) => !/\bbuy|buying|diamonds/i.test(s)), 'v1570: no attack-card line talks about buying or diamonds'); }
// 2b. (v1568) the attack-buy lines are gone compared with live v1567
const L = loadChart(gitShow('server/patron-benefits.js'));
const keep = l => (l || []).filter(s => !ATTACK_BUY.test(s) && s !== OLD_EGP0 && !GONE.includes(s));
const noCard = l => (l || []).filter(s => !/attack cards?\b/i.test(s) && !isSky(s));
const want = { egp: L.egp.map(keep), edp: L.edp.slice(0, 16).map((l, i) => i === 0 ? null : keep(l)) };
ok(JSON.stringify(want) === JSON.stringify({ egp: B.egp.map(noCard), edp: B.edp.map((l, i) => i === 0 ? null : noCard(l)) }), 'every other chart line is the same as live v1567, in the same order');
const removed = lines.length === 0 ? -1 : [].concat(...L.egp, ...L.edp.slice(1, 16)).length - lines.filter(([, s]) => !/attack cards?\b/i.test(s) && !isSky(s)).length - 1 - GONE.length;   // - 1: EGP 0 "cannot buy attacks" became a card line (v1570); - 2: the v1574 lines
{ const sky = lines.filter(([, s]) => isSky(s)).map(([l, s]) => l + ': ' + s);
  ok(JSON.stringify(sky) === JSON.stringify(['EGP 0: 3 Skyfall lines', 'EGP 5: 4 Skyfall lines', 'EGP 11: 5 Skyfall lines', 'EDP 1: 6 Skyfall lines', 'EDP 8: 7 Skyfall lines']) && !lines.some(([, s]) => GONE.includes(s)),
    'v1574: the Skyfall lines sit at EGP 0/5/11 and EDP 1/8; "Unlocks Arena instant reset" and "5 heroes on a guild war line" are gone', sky); }
ok(removed === 10 && L.edp.length === 17, 'exactly the 10 attack-buy lines are gone (live had them + the stray 17th EDP entry)', { removed, liveEdp: L.edp.length });

// 3. every language: the attack-buy template is gone, every other translation unchanged
const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
const CV = JSON.parse(html.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
const h8 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
const NOTE_TPL = t => { let n = 0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g, m => ('{<&'.includes(m[0]) ? m : '{' + (n++) + '}')); };   // test_patchnotes_translated's rule
/* v1577: three older Spire patch-note lines named the boss "Brukk Blackkiln"; they now carry the live name. Only these three may change, and only so. */
const BOSS = 'Brukk, Master of the Black Kiln', BOSS_LINES = [
  ['Bosses have a health bar at the top of the screen, and a striped charge bar under it fills while Brukk Blackkiln winds up his bolts.', 'Bosses have a health bar at the top of the screen, and a striped charge bar under it fills while ' + BOSS + ', winds up his bolts.'],
  ['Brukk Blackkiln now makes one fire sound at the moment he lets his bolts go.', BOSS + ', now makes one fire sound at the moment he lets his bolts go.'],
  ["On a phone held sideways, the boss health and charge bars now sit at the bottom of the screen, so Brukk Blackkiln's wind-up stays in view.", 'On a phone held sideways, the boss health and charge bars now sit at the bottom of the screen, so the wind-up of ' + BOSS + ', stays in view.']];
const BOSS_OLD = BOSS_LINES.map(x => x[0]), BOSS_NEW = BOSS_LINES.map(x => x[1]);
/* every note from this fix's own (1.9.117) to the newest; it was the newest 10, which dropped this fix's note after 10 more releases */
const NOTE_LINES = new Set([].concat(...(JSON.parse(fs.readFileSync(path.join(ROOT, 'patchnotes.json'), 'utf8')).patches || []).filter((n, i, all) => i <= all.findIndex(x => x.ver === '1.9.117')).map(n => [n.title, ...(n.items || [])])).filter(Boolean).map(NOTE_TPL));
const enC = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'lang', 'content', 'en.json'), 'utf8'));
ok(GONE_TPL.every(k => !(k in enC)), 'v1574: the content source list no longer has the two removed chart lines');
ok(!(TEMPLATE in enC) && !Object.keys(enC).some(k => ATTACK_BUY.test(k)) && !(OLD_EGP0 in enC) && CARD_TPL.every(k => enC[k] === 'patron_benefit'), 'the content source list (tools/lang/content/en.json) has no attack-buy template and has the two attack-card templates (v1570)');
for (const c of CODES) {
  const raw = fs.readFileSync(path.join(ROOT, 'lang', c + '.content.json'), 'utf8'), d = JSON.parse(raw), live = JSON.parse(gitShow('lang/' + c + '.content.json')), live8 = JSON.parse(gitShow('lang/' + c + '.content.json', LIVE68));
  const hits = Object.keys(d).filter(k => ATTACK_BUY.test(k) && !NOTE_LINES.has(k));   // the v1568 patch note itself says the buys are gone
  const liveRest = Object.assign({}, live); delete liveRest[TEMPLATE]; delete liveRest[OLD_EGP0]; for (const k of GONE_TPL.concat(BOSS_OLD)) delete liveRest[k];
  const changed = Object.keys(liveRest).filter(k => d[k] !== liveRest[k]), extra = Object.keys(d).filter(k => !(k in live) && !NOTE_LINES.has(k) && !CARD_TPL.includes(k) && !BOSS_NEW.includes(k));
  const r8 = Object.assign({}, live8); delete r8[OLD_EGP0]; for (const k of GONE_TPL.concat(BOSS_OLD)) delete r8[k]; const changed8 = Object.keys(r8).filter(k => d[k] !== r8[k]);
  ok(CARD_TPL.every(k => typeof d[k] === 'string' && d[k].trim() && (c === 'en-XA' ? d[k] === k : d[k] !== k)) && !(OLD_EGP0 in d) && changed8.length === 0, c + ': v1570 - the two attack-card lines are translated, "cannot buy attacks" is gone, every other v1568 translation unchanged', { changed8: changed8.slice(0, 3), card: CARD_TPL.map(k => d[k]) });
  ok(BOSS_OLD.every(k => !(k in d)) && BOSS_NEW.every(k => typeof d[k] === 'string' && d[k].includes(d[BOSS]) && !d[k].includes('Blackkiln')) && d[BOSS] === live8[BOSS], c + ': v1577 - the three Spire lines name the boss as this language already writes it', BOSS_NEW.map(k => d[k]));
  ok(hits.length === 0 && (TEMPLATE in live) && !(TEMPLATE in d) && changed.length === 0 && extra.length === 0, c + ': the attack-buy line is gone, every other translation unchanged (only new patch-note lines added)', { hits, changed: changed.slice(0, 3), extra: extra.slice(0, 3) });
  ok(GONE_TPL.every(k => (k in live8) && !(k in d)), c + ': v1574 - "Unlocks Arena instant reset" and "{0} heroes on a guild war line" are out of the pack');
  ok(CV[c === 'en-XA' ? 'qps' : c] === h8(raw), c + ': the page names this pack\'s new hash (EW_LANG_CV), so browsers fetch the new pack', { page: CV[c === 'en-XA' ? 'qps' : c], file: h8(raw) });
  const tf = path.join(ROOT, 'tools', 'lang', 'content', c, 'V1417_patron_benefits_f.json');
  if (fs.existsSync(tf)) { const T = JSON.parse(fs.readFileSync(tf, 'utf8')); ok(!(TEMPLATE in T) && !(OLD_EGP0 in T) && CARD_TPL.every(k => T[k] === d[k]), c + ': the translator file has no attack-buy line either, and has the two attack-card lines (v1570)'); }
}

// 4. server behaviour unchanged: the diamond attack buy still refuses
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/if\(p==='\/api\/patron\/buy-attacks'\)\{[^\n]*\n\s*return send\(res,400,\{ok:false,error:'Attacks cannot be bought with diamonds\. Use an attack card\.',code:'no_diamond_attacks'\}\); \}/.test(srv),
  '/api/patron/buy-attacks still refuses (no diamonds taken, no attacks added)');
ok(!/10 attacks cost 400 diamonds/.test(srv), 'the stale "10 attacks cost 400 diamonds" comment is gone');

console.log('test_patron_chart_no_attack_buys_1568.js: ' + P + ' passed, ' + F + ' failed');
process.exit(F ? 1 : 0);
