// v1525 (Phil 11 Dec 2026: "Remove the diamonds add its percentage to hero fragments" / "Make sure to fix any references to diamonds in
// gold wish in game"): the Gold Pool pays no diamonds; their 4.8% joins the hero fragments (15% -> 19.8%), every other number unchanged:
// full hero 5%, hero fragments 19.8%, glyph fragments of the tier below 36.8%, of the highest tier 20.8%, gold 17.6%.
// 1. the server: 20,000 Gold wishes (poolRollGold, in-process, temp DB) -> 0 diamonds, each result type within tolerance of its odds;
//    /api/pool/state publishes the whole table (sums to 1, no diamonds key)
// 2. the page: its own copy of the odds = the server's, its offline Gold roll has no diamond result, the inline English pack and the
//    pack hashes are current
// 3. the words: no Gold Pool text in any of the 16 language packs mentions diamonds (wish.gold_* / wish.info_gold / wish2.gold_*, and any
//    text that names the Gold Pool or Gold Wish together with that language's word for diamonds); the odds lines say 19.8%
// CONTROL: GW_SERVER=<the v1524 server.js> GW_SOFT=1 lists the checks the old server fails; section 3 has a built-in control (the v1524
// English line is caught).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), Module = require('module'), EE = require('events');
const root = path.join(__dirname, '..');
const SOFT = !!process.env.GW_SOFT; let pass = 0, fail = 0;
const ok = (c, m) => { if (!c && SOFT) { fail++; console.log('  FAIL ' + m); return; } if (!c) { console.log('  FAIL ' + m); console.log('test_gold_wish_no_diamonds_1525.js: FAILED after ' + pass + ' passed'); process.exit(1); } pass++; console.log('  ok   ' + m); };
const CODES = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'];
const TABLE = { goldHero: 0.05, goldFrag: 0.198, goldGlyphPrev: 0.368, goldGlyphTop: 0.208, goldGold: 0.176 };

// ---- 3 first (no server): the words ----
console.log('== 3. no Gold Pool text in any language mentions diamonds ==');
const packs = {}; for (const c of CODES) packs[c] = JSON.parse(fs.readFileSync(path.join(root, 'lang', c + '.json'), 'utf8'));
const lc = s => String(s || '').toLowerCase();
function diamondWord(p) { return lc(String(p['wish.plus_diamonds'] || '').replace(/\{n\}|\+/g, '').trim()); }
function goldTextProblems(c, p) {
  const out = [], dw = diamondWord(p), names = [p['wish.gold_pool'], p['wish.gold_wish']].map(lc).filter(Boolean);
  if (!dw) out.push(c + ': no word for diamonds (wish.plus_diamonds)');
  for (const [k, v] of Object.entries(p)) { if (typeof v !== 'string') continue; const s = lc(v);
    const goldKey = /^(wish\.gold_|wish\.info_gold$|wish2\.gold_)/.test(k);
    const namesGold = names.some(n => s.includes(n));
    if ((goldKey || namesGold) && dw && s.includes(dw)) out.push(c + ' ' + k + ': ' + v.slice(0, 90));
    if (goldKey && /4[.,]8/.test(v)) out.push(c + ' ' + k + ' still shows the old 4.8%: ' + v.slice(0, 90)); }
  return out; }
const probs = []; for (const c of CODES) probs.push(...goldTextProblems(c, packs[c]));
ok(probs.length === 0, 'no Gold Pool line in 16 languages names diamonds or 4.8% (' + (probs.slice(0, 6).join(' | ') || 'none') + ')');
// CONTROL: the v1524 English lines are caught
const ctl = goldTextProblems('en', Object.assign({}, packs.en, { 'wish.gold_odds': 'Hero 5% · Hero fragments 15% · Glyph fragments 57.6% · Gold 17.6% · Diamonds 4.8%' }));
ok(ctl.length >= 1, 'CONTROL: the v1524 Gold card line (Diamonds 4.8%) is caught (' + ctl.length + ')');
ok(CODES.every(c => /19[.,]8/.test(packs[c]['wish.gold_odds'] || '') && !/(^|[^\d.,])15(?![\d.,])/.test(packs[c]['wish.gold_odds'] || '')), 'every language\'s Gold card shows hero fragments 19.8% (no 15% left)');
ok(CODES.every(c => /\{frag\}/.test(packs[c]['wish.info_gold'] || '') && /\{hero\}/.test(packs[c]['wish.info_gold'] || '')), 'the "?" panel takes the hero and fragment odds from the server table ({hero} {frag}) in every language');

// ---- 2. the page ----
console.log('== 2. the page ==');
const html = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
const cst = (n) => { const m = html.match(new RegExp('\\b' + n + '=([0-9.]+)')); return m ? +m[1] : NaN; };
ok(cst('WISH_GOLD_HERO_CHANCE') === TABLE.goldHero && cst('WISH_GOLD_FRAG_CHANCE') === TABLE.goldFrag && cst('WISH_GOLD_GLYPH_PREV') === TABLE.goldGlyphPrev && cst('WISH_GOLD_GLYPH_TOP') === TABLE.goldGlyphTop,
  'the page\'s Gold odds = the server table (hero ' + cst('WISH_GOLD_HERO_CHANCE') + ', fragments ' + cst('WISH_GOLD_FRAG_CHANCE') + ', glyphs ' + cst('WISH_GOLD_GLYPH_PREV') + ' + ' + cst('WISH_GOLD_GLYPH_TOP') + ')');
const gr = html.slice(html.indexOf('function doGoldRoll('), html.indexOf('function doGemRoll('));
ok(gr.length > 50 && !/wishGems\(/.test(gr), 'the page\'s offline Gold roll has no diamond result');
const enText = fs.readFileSync(path.join(root, 'lang', 'en.json'), 'utf8'), inl = html.match(/\nconst EW_LANG_EN=(\{.*?\});\r?\n/);
ok(inl && inl[1] === enText, 'the inline English pack = lang/en.json');
const V = JSON.parse((html.match(/\nconst EW_LANG_V=(\{.*?\});/) || [])[1] || '{}'), h8 = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
ok(CODES.every(c => V[c] === h8(fs.readFileSync(path.join(root, 'lang', c + '.json'), 'utf8'))), 'EW_LANG_V matches every language pack (players fetch the new words)');

// ---- 1. the server, in-process ----
console.log('== 1. 20,000 Gold wishes on the server ==');
process.env.ALLOW_NEW_GUESTS = '1'; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-gw1525-'));
process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = ''; delete process.env.GITHUB_BACKUP_TOKEN; delete process.env.GITHUB_BACKUP_REPO;
let src = fs.readFileSync(process.env.GW_SERVER || path.join(root, 'server.js'), 'utf8');
assert(src.includes('server.listen(PORT,'), 'server.listen not found'); src = src.replace('server.listen(PORT,', '(function(){})(PORT,') + '\nmodule.exports.__get=function(n){ return eval(n); };';
const file = path.join(root, 'server.js'); const mod = new Module(file, module); mod.filename = file; mod.paths = Module._nodeModulePaths(root); mod._compile(src, file);
const S = new Proxy({}, { get: (t, k) => mod.exports.__get(k) }); const server = S.server; let ipn = 0;
const call = (route, data, token) => new Promise(resolve => { const req = new EE(); req.method = data ? 'POST' : 'GET'; req.url = route; req.headers = { 'content-type': 'application/json' }; if (token) req.headers['x-token'] = token;
  req.socket = { remoteAddress: '10.9.1.' + ((ipn++ % 250) + 1) }; req.pause = () => {}; req.destroy = () => {};
  const res = { statusCode: 200, headersSent: false, _h: {}, setHeader(k, v) { this._h[k] = v; }, getHeader(k) { return this._h[k]; }, writeHead(c) { this.statusCode = c; this.headersSent = true; },
    end(b) { let j = null; try { j = JSON.parse(String(b || '')); } catch (e) { j = String(b || ''); } resolve({ status: this.statusCode, data: j }); }, write() {}, on() {} };
  server.emit('request', req, res); setImmediate(() => { if (data) req.emit('data', Buffer.from(JSON.stringify(data))); req.emit('end'); }); });
(async () => { try {
  const g = await call('/api/guest', { deviceId: 'gw1525-' + Date.now() }); const T = g.data.token, id = g.data.profile.id; await call('/api/ledger', null, T);
  const u = S.DB.users[id]; const led = u.led;
  // the player's highest glyph tier is Blue (index 3): the tier below is Green +1, so the two glyph results can be told apart
  const gl = S.ensureGlyphs(u); const hk = Object.keys(led.unlocked || {}).find(k => led.unlocked[k]) || 'vael';
  gl.boards = gl.boards || {}; gl.boards[hk] = Object.assign({ slots: [null, null, null, null, null, null] }, gl.boards[hk] || {}, { ascensionIndex: 3 });
  const top = S.GLYPH_LADDER[S.poolTopGlyphTier(u)], prev = S.GLYPH_LADDER[Math.max(0, S.poolTopGlyphTier(u) - 1)];
  ok(top !== prev, 'fixture: highest glyph tier ' + top + ', the tier below ' + prev);
  const gems0 = led.gems, N = 20000, cnt = { hero: 0, frags: 0, prev: 0, top: 0, gold: 0, gems: 0, other: 0 };
  for (let i = 0; i < N; i++) { const r = S.poolRollGold(u) || {};
    if (r.type === 'hero' || r.type === 'dupe') cnt.hero++; else if (r.type === 'frags') cnt.frags++;
    else if (r.type === 'glyphFrag' && r.q === prev) cnt.prev++; else if (r.type === 'glyphFrag' && r.q === top) cnt.top++;
    else if (r.type === 'gold') cnt.gold++; else if (r.type === 'gems') cnt.gems++; else cnt.other++;
    if (i % 2000 === 0) for (const k of Object.keys(led.frags || {})) led.frags[k] = 0; }   // never near the 9,999 fragment cap
  ok(cnt.gems === 0 && u.led.gems === gems0, N + ' Gold wishes: 0 diamond results, the diamond balance never moved (' + gems0 + ' -> ' + u.led.gems + ')');
  ok(cnt.other === 0, 'every result is a hero, hero fragments, glyph fragments or gold (other: ' + cnt.other + ')');
  const near = (n, p) => Math.abs(n / N - p) <= 4 * Math.sqrt(p * (1 - p) / N) + 0.002;   // 4 sigma
  ok(near(cnt.hero, 0.05), 'full hero ' + (cnt.hero / N * 100).toFixed(2) + '% (5%)');
  ok(near(cnt.frags, 0.198), 'hero fragments ' + (cnt.frags / N * 100).toFixed(2) + '% (19.8%, was 15%)');
  ok(near(cnt.prev, 0.368), 'glyph fragments of the tier below ' + (cnt.prev / N * 100).toFixed(2) + '% (36.8%)');
  ok(near(cnt.top, 0.208), 'glyph fragments of the highest tier ' + (cnt.top / N * 100).toFixed(2) + '% (20.8%)');
  ok(near(cnt.gold, 0.176), 'gold ' + (cnt.gold / N * 100).toFixed(2) + '% (17.6%)');
  const st = await call('/api/pool/state', null, T), o = (st.data && st.data.odds) || {};
  ok(Object.keys(TABLE).every(k => o[k] === TABLE[k]), '/api/pool/state publishes the Gold table ' + JSON.stringify(Object.fromEntries(Object.keys(TABLE).map(k => [k, o[k]]))));
  ok(Math.abs(Object.keys(TABLE).reduce((a, k) => a + (+o[k] || 0), 0) - 1) < 1e-9, 'the Gold table sums to 100%');
  ok(!Object.keys(o).some(k => /^gold/i.test(k) && /gem|diam/i.test(k)), 'no Gold diamond odds are published');
} catch (e) { console.log('  FAIL ' + (e && e.stack || e)); fail++; }
  console.log('test_gold_wish_no_diamonds_1525.js: ' + pass + ' checks passed' + (fail ? ', ' + fail + ' FAILED' : ''));
  process.exit(fail ? 1 : 0); })();
