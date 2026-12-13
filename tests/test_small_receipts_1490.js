'use strict';
// v1490 SMALL RECEIPTS (S1 copy load test 4 Dec 2026: request receipts kept the whole ~6.7 KB answer for 1 h - 701 MB of an 816 MB world
// after 31 min of 2,000-2,500 players, memory full after ~100k fights an hour, 1-10 s freezes).
//  (a) the keep: a campaign-resolve receipt lasts at least the client's own retry window, read from emberweave-heroes.html (7 sends of
//      one requestId, the write timeout, the 1.5 s x n waits, the 15 min server-down wait); every other receipt keeps its 1 h;
//  (b) idem() in isolation: the receipt is small (no ledger, the reward kept, an outcome hash), a resend inside the window replays it with
//      the CURRENT ledger and never runs the action again; past the keep it is pruned; receipts with no player owner are kept whole;
//  (c) a real server (DB_STORE=split, the live layout): campaign fights resent with the SAME requestId pay once - gold, xp and stars do not
//      move on the resend, the resend's answer has the same reward and a ledger; the saved receipt per fight is small (bytes on disk) and
//      the in-memory receipt table grows by a bounded amount per fight;
//  (d) an old world (receipts saved whole, the f0fb8b6fb format) loads: the boot drops receipts past their keep, makes the rest small on
//      disk, keeps shared receipts as they were, and a resend of a migrated receipt still answers its reward without paying again;
//  (e) control: the same fights on f0fb8b6fb (v1489, live) save whole ~6 KB receipts - the size check in (c) fails there.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const root = path.join(__dirname, '..');
const CONTROL = 'f0fb8b6fb';
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
const SQUAD = ['vael', 'sylthaine', 'vireo'];
const WON = JSON.stringify({ t: 60, won: true, stars: 3, wave: 2, u: SQUAD.map(k => [k, 'ally', 1, 500, 0, 100, 100]) });
const page = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
const src = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const BUILD = (/const\s+BUILD_ID\s*=\s*'(\d+)'/.exec(page) || [])[1];
const MAX_RECEIPT_BYTES = 1500;   // a small campaign receipt is ~0.6-1 KB on disk (the whole answer was ~6-7 KB)

function partA() {
  console.log('(a) receipt keep vs the client retry window');
  const m = (re, what) => { const x = re.exec(page); assert.ok(x, 'client: ' + what + ' found'); return x; };
  const writeMs = +m(/EW_REQ_TIMEOUT=\{read:(\d+),write:(\d+)/, 'request timeouts')[2];
  const loop = m(/for\(let _try=0;_try<(\d+);_try\+\+\)\{[^\n]*\n\s*r=await api\('\/api\/campaign\/resolve'/, 'campaign resolve retry loop');
  const tries = +loop[1];
  const gap = +m(/_try===6\) break;\s*\n\s*await new Promise\(z=>setTimeout\(z,(\d+)\*\(_try\+1\)\)\)/, 'campaign retry gap')[1];
  const wait = m(/async function resultWaitServer\(send,last\)\{ const until=Date\.now\(\)\+(\d+)\*60000/, 'server-down wait');
  const waitMin = +wait[1];
  const body = page.slice(wait.index, page.indexOf('return r; }', wait.index));
  const sleepMs = +(/setTimeout\(z,(\d+)\)/.exec(body) || [])[1];
  const healthMs = +(/AbortSignal\.timeout\((\d+)\)/.exec(page.slice(page.indexOf('async function _resultHealthUp'), page.indexOf('async function _resultHealthUp') + 400)) || [])[1];
  ok(writeMs > 0 && tries > 0 && gap > 0 && waitMin > 0 && sleepMs > 0 && healthMs > 0, 'client numbers read: write timeout ' + writeMs + ' ms, ' + tries + ' sends ' + gap + ' ms x n apart, server-down wait ' + waitMin + ' min (+' + sleepMs + ' ms, health ' + healthMs + ' ms)');
  let quick = tries * writeMs; for (let t = 1; t < tries; t++) quick += gap * t;
  const window = quick + waitMin * 60000 + sleepMs + healthMs + writeMs;
  const keep = vm.runInNewContext(/RECEIPT_FIGHT_KEEP_MS=([^,;]+)/.exec(src)[1]), longKeep = vm.runInNewContext(/const RECEIPT_KEEP_MS=([^,;]+)/.exec(src)[1]);
  ok(keep >= window, 'campaign receipt keep ' + (keep / 60000) + ' min >= the client retry window ' + (window / 60000).toFixed(1) + ' min (quick sends ' + (quick / 1000).toFixed(1) + ' s + one server-down wait)');
  ok(keep <= longKeep && longKeep === 3600000, 'every other receipt keeps 1 h (Phil 6 Oct); the fight receipt is not kept longer than that');
  ok(/RECEIPT_FIGHT_KINDS=new Set\(\['cresolve'\]\)/.test(src), 'only campaign resolve receipts get the shorter keep (their attempt closes, so a later resend cannot pay)');
}

function partB() {
  console.log('(b) idem() in isolation');
  const start = src.indexOf('function idem(key, fn, opts)'), end = src.indexOf('/* Monster roster mirror', start);
  let writes = 0, ledgerReads = 0;
  const ctx = vm.createContext({ DURABLE_IDEM_KINDS: new Set(), DB: { users: { u1: { id: 'u1', gold: 100 } } }, writeDBNow: () => { writes++; }, Date, JSON, Object, Number, Set, String, Array,
    sha256hex: s => require('crypto').createHash('sha256').update(String(s)).digest('hex').slice(0, 32),
    ledgerView: u => { ledgerReads++; return { rev: 1, hero: {}, gold: u.gold, big: 'x'.repeat(5000) }; } });
  vm.runInContext(src.slice(start, end), ctx);
  let runs = 0;
  const action = () => { runs++; ctx.DB.users.u1.gold += 50; return { ok: true, won: true, reward: { gold: 50 }, ledger: ctx.ledgerView(ctx.DB.users.u1) }; };
  const first = ctx.idem('u1:cresolve:r1', action);
  const rec = ctx.DB.idem['u1:cresolve:r1'];
  ok(first.ledger && first.ledger.gold === 150 && runs === 1, 'the first answer is whole (ledger included)');
  ok(rec.rv === 1 && !('ledger' in rec.resp) && rec.resp.reward.gold === 50 && /^[0-9a-f]{32}$/.test(rec.h), 'the stored receipt is small: no ledger, the reward kept, an outcome hash');
  ok(JSON.stringify(rec).length < 300 && JSON.stringify(first).length > 5000, 'stored ' + JSON.stringify(rec).length + ' B for a ' + JSON.stringify(first).length + ' B answer');
  ctx.DB.users.u1.gold += 7;   // something else after the fight
  const again = ctx.idem('u1:cresolve:r1', () => { throw Error('paid twice'); });
  ok(runs === 1 && ctx.DB.users.u1.gold === 157 && again.reward.gold === 50 && again.ledger.gold === 157, 'a resend inside the window replays the receipt with the current ledger and never pays again');
  rec.t = Date.now() - 29 * 60000; ctx.receiptPrune.at = 0;
  ok(ctx.idem('u1:cresolve:r1', () => { throw Error('paid twice'); }).reward.gold === 50, 'still answered from the receipt at 29 min');
  ctx.DB.idem['u1:skillup:s1'] = { t: Date.now() - 50 * 60000, resp: { ok: true, level: 3 } };
  ctx.DB.idem['acctdel:z'] = { t: Date.now() - 50 * 60000, resp: { ok: true, ledger: { keep: 1 } } };
  rec.t = Date.now() - 31 * 60000; ctx.receiptPrune.at = 0;
  let late = 0; ctx.idem('u1:other:x', () => { late++; return { ok: true }; });
  ok(!ctx.DB.idem['u1:cresolve:r1'], 'a campaign receipt is pruned after its 30 min keep');
  ok(ctx.DB.idem['u1:skillup:s1'] && ctx.DB.idem['acctdel:z'] && ctx.DB.idem['acctdel:z'].resp.ledger.keep === 1, 'other receipts keep their hour; a receipt with no player owner is kept whole');
  ctx.DB.idem['u1:skillup:s1'].t = Date.now() - 61 * 60000; ctx.receiptPrune.at = 0; ctx.idem('u1:other:y', () => ({ ok: true }));
  ok(!ctx.DB.idem['u1:skillup:s1'], 'and are pruned after 1 h as before');
  // the old-world migration in isolation
  ctx.DB.idem = { 'u1:cresolve:old': { t: Date.now() - 40 * 60000, resp: { ok: true, ledger: { rev: 1, hero: {}, a: 1 } } }, 'u1:cresolve:new': { t: Date.now() - 60000, resp: { ok: true, reward: { gold: 9 }, ledger: { rev: 1, hero: {}, a: 1 } } },
    'u1:wish:w': { t: Date.now() - 50 * 60000, resp: { ok: true, results: [1], ledger: { rev: 1, hero: {}, a: 1 } }, status: 200 }, 'gone:wish:w': { t: Date.now(), resp: { ok: true, ledger: { rev: 1, hero: {}, a: 1 } } } };
  const n = ctx.migrateSmallReceipts(Date.now());
  const I = ctx.DB.idem;
  ok(n === 3 && !I['u1:cresolve:old'] && I['u1:cresolve:new'].rv === 1 && !I['u1:cresolve:new'].resp.ledger && I['u1:cresolve:new'].resp.reward.gold === 9
    && I['u1:wish:w'].rv === 1 && I['u1:wish:w'].status === 200 && I['gone:wish:w'].resp.ledger, 'migration: expired dropped, kept ones made small (extra fields kept), a non-player receipt left whole');
  ok(ctx.migrateSmallReceipts(Date.now()) === 0, 'migration is idempotent');
  ctx.idem('u1:acad:a1', () => ({ ok: true, track: 't', ledger: { gold: 5 } }));
  ok(!ctx.DB.idem['u1:acad:a1'].rv && ctx.DB.idem['u1:acad:a1'].resp.ledger.gold === 5, 'a part ledger ({gold}, the Academy) is kept as answered - only a whole ledger view is dropped');
  ok(writes >= 1 && ledgerReads >= 1, 'writes and ledger reads happened through the stubs');
}

function partMem() {
  console.log('(b2) memory per fight: 4,000 campaign answers of the real size through idem()');
  require('node:v8').setFlagsFromString('--expose-gc'); const gc = vm.runInNewContext('gc');
  const start = src.indexOf('function idem(key, fn, opts)'), end = src.indexOf('/* Monster roster mirror', start);
  const heroes = {}; for (let i = 0; i < 40; i++) heroes['hero' + i] = { xp: 123456 + i, stars: 4, pips: 2, lvl: 60, skills: [5, 4, 3, 2], gear: 'g' + i };
  const view = () => ({ gold: 123456, gems: 789, px: 999999, stam: { v: 80, max: 120 }, hero: JSON.parse(JSON.stringify(heroes)), frags: { a: 1, b: 2 }, rev: 77 });
  const measure = slim => {
    const ctx = vm.createContext({ DURABLE_IDEM_KINDS: new Set(), DB: { users: { u1: { id: 'u1' } } }, writeDBNow: () => {}, Date, JSON, Object, Number, Set, String, Array, ledgerView: view,
      sha256hex: x => require('crypto').createHash('sha256').update(String(x)).digest('hex').slice(0, 32) });
    vm.runInContext(src.slice(start, end), ctx);
    if (!slim) vm.runInContext('receiptMake=function(k,t,resp){ return {t,resp}; }', ctx);   // the v1489 receipt: the whole answer
    const answer = i => ({ ok: true, mode: 'normal', won: true, stars: 3, reward: { gold: 120, playerXp: 30, heroXp: 40, first: false, dailyCapped: false, runCounted: false, xpPotions: {}, glyphFragments: [{ key: 'Grey Stoneheart', qty: 1 }] },
      verified: true, playerTruth: true, engine: 'e1489', serverDigest: 'd'.repeat(32), digestMatch: true, replayIncident: false, otherBuild: false, verify: 'done', transcript: 'streamed-receipts', actions: 3, chain: null, replaySeed: i, ledger: view() });
    gc(); gc(); const h0 = process.memoryUsage().heapUsed;
    for (let i = 0; i < 4000; i++) ctx.idem('u1:cresolve:r' + i, () => answer(i));
    gc(); gc(); const h1 = process.memoryUsage().heapUsed;
    const bytes = JSON.stringify(ctx.DB.idem).length / 4000;
    return { heap: (h1 - h0) / 4000, bytes, keep: ctx };
  };
  const small = measure(true), whole = measure(false);
  ok(small.heap < 1500 && small.bytes < 700, 'small receipts: ' + Math.round(small.heap) + ' B of memory and ' + Math.round(small.bytes) + ' B saved per fight');
  ok(whole.heap > 4 * small.heap, 'whole answers (v1489): ' + Math.round(whole.heap) + ' B of memory and ' + Math.round(whole.bytes) + ' B saved per fight');
  const perHour = small.heap * 28 * 1800 / 1048576;
  ok(perHour < 100, 'at the load test ~28 fights/s, the 30 min of campaign receipts hold ~' + Math.round(perHour) + ' MB (v1489: ~' + Math.round(whole.heap * 28 * 3600 / 1048576) + ' MB for its hour)');
}

function partPrune() {
  console.log('(b3) receipts expire a little at a time (receiptPrune: at most RECEIPT_PRUNE_MAX a call, every 5 s; queued as written, only the queue fronts are read)');
  const a = src.indexOf('const RECEIPT_KEEP_MS='), b = src.indexOf('function _receiptOwner', a);
  const touched = new Set(), ctx = vm.createContext({ DB: { idem: {} }, Date, Set, String, Math, Object, _touchOwner: k => touched.add(String(k).split(':')[0]), process: { env: { RECEIPT_SLICE: '0' } } });   // v1526i: these are the v1490 steps (RECEIPT_SLICE=0); the sliced seed: test_receipt_slice_1526.js
  vm.runInContext(src.slice(a, src.indexOf(';', a) + 1) + String.fromCharCode(10) + src.slice(src.indexOf('/* v1490 RECEIPTS EXPIRE', a), b), ctx);
  const now = 10 * 3600000, max = vm.runInContext('RECEIPT_PRUNE_MAX', ctx);
  for (let i = 0; i < 5000; i++) ctx.DB.idem['o' + (i % 900) + ':cresolve:' + i] = { t: now - 40 * 60000 };   // fights past their 30 min
  for (let i = 0; i < 3000; i++) ctx.DB.idem['o' + i + ':buy:' + i] = { t: now - 40 * 60000 };              // 1 h receipts, 40 min old: kept
  for (let i = 0; i < 20000; i++) ctx.DB.idem['y' + i + ':cresolve:' + i] = { t: now - 60000 };            // young fights
  const first = ctx.receiptPrune(now);
  ok(first === max, 'one call drops ' + first + ' receipts (the cap), not all 5,000 at once');
  ok(ctx.receiptPrune(now + 1000) === 0, 'at most one prune every 5 s (idem() and durableCommit share it)');
  let calls = 1, total = first; for (let n; (n = ctx.receiptPrune(now + calls * 5000)) > 0; calls++) total += n;
  const left = Object.keys(ctx.DB.idem);
  ok(total === 5000 && left.length === 23000 && !left.some(k => /:cresolve:/.test(k) && k[0] === 'o'), 'over ' + calls + ' calls every expired fight receipt went; the 3,000 1 h receipts and 20,000 young fights stay');
  ok(touched.size === 900, 'each owner of a dropped receipt is marked for saving (' + touched.size + ' players)');
  // receipts written through _rkn (every write site) are queued: a prune reads only the front of each queue, not the table
  let seen = 0; const raw = ctx.DB.idem, p = new Proxy(raw, { ownKeys: t => { seen += 1e6; return Reflect.ownKeys(t); }, get: (t, k) => { seen++; return t[k]; } });
  ctx.DB.idem = p; const t1 = now + 40 * 60000;
  for (let i = 0; i < 3000; i++) { const k = 'z' + i + ':cresolve:' + i; raw[k] = { t: t1 }; ctx._rqPush(k, t1); }   // new fights at t1
  ctx.receiptPrune.fullAt = t1; seen = 0; const n2 = ctx.receiptPrune(t1 + 10 * 60000);   // 10 min after the new fights: the 20,000 older fights (51 min) and the 3,000 1 h receipts (90 min) are past their keep
  ok(n2 === max && seen < 3 * max, 'a prune reads the queue fronts only: ' + seen + ' table reads for ' + n2 + ' drops (no walk of the ' + (left.length + 3000) + ' receipts)');
  let n3, tot2 = n2; for (let c = 1; (n3 = ctx.receiptPrune(t1 + 10 * 60000 + c * 5000)) > 0; c++) tot2 += n3;
  ok(tot2 === 23000 && Object.keys(raw).length === 3000, 'every receipt past its keep went (' + tot2 + '), the 3,000 new fights stay');
  raw['z5:cresolve:5'] = { t: t1 + 20 * 60000 }; ctx._rqPush('z5:cresolve:5', t1 + 20 * 60000);   // rewritten later: its first queue entry must not drop it
  ctx.receiptPrune(t1 + 45 * 60000); ok(raw['z5:cresolve:5'] && !raw['z6:cresolve:6'], 'a receipt rewritten later keeps its new keep; the others of its time go');
}

async function fights(S, p, n, tag) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const st = await S.req('POST', '/api/campaign/start', { mode: 'normal', node: 1, heroIds: SQUAD, requestId: tag + i + '-s' }, p.token, p.ip);
    if (st.status !== 200) { if (/stamina/i.test(JSON.stringify(st.body))) break; assert.fail('start ' + JSON.stringify(st.body).slice(0, 200)); }
    const body = { attemptId: st.body.attemptId, requestId: tag + i + '-r', inputLog: [[1, 'auto', -1, 1]], digest: WON, won: true, stars: 3, build: BUILD };
    const rs = await S.req('POST', '/api/campaign/resolve', body, p.token, p.ip);
    assert.equal(rs.status, 200, JSON.stringify(rs.body).slice(0, 200));
    out.push({ body, first: rs });
  }
  return out;
}
const receiptBytes = (db, ids) => { const w = WS.readWorld(db), idem = w.idem || {}; return ids.map(k => idem[k] ? JSON.stringify(idem[k]).length : -1); };

async function partC() {
  console.log('(c) real server: resends pay once, receipts on disk and in memory are small');
  const S = await R.server({ env: { SIM_RESOLVE_WAIT_MS: '10000' } });
  try {
    const B = await R.boot(S, 'rc', 1);
    const p = B.players[0];
    const led0 = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body;
    const list = await fights(S, p, 8, 'f');
    ok(list.length >= 4, list.length + ' campaign fights won');
    const led1 = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body;
    const L = x => x.ledger || x;
    const gold1 = L(led1).gold, px1 = L(led1).px;
    ok(gold1 > L(led0).gold, 'the fights paid gold (' + L(led0).gold + ' -> ' + gold1 + ')');
    for (const f of list) {
      const again = await S.req('POST', '/api/campaign/resolve', f.body, p.token, p.ip);
      assert.equal(again.status, 200); assert.deepEqual(again.body.reward, f.first.body.reward); assert.equal(again.body.won, true); assert.ok(again.body.ledger && again.body.ledger.gold === gold1, 'resend ledger is the current one');
    }
    const led2 = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body;
    ok(L(led2).gold === gold1 && L(led2).px === px1, 'resending every fight with its SAME requestId paid nothing more (gold ' + gold1 + ', xp ' + px1 + '); each resend answered the same reward + a current ledger');
    const keys = list.map(f => p.id + ':cresolve:' + f.body.requestId);
    const sizes = receiptBytes(S.db, keys), answer = list[0].first.bytes;
    ok(sizes.every(x => x > 0), 'every fight receipt is on disk');
    const avg = Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length);
    ok(Math.max(...sizes) <= MAX_RECEIPT_BYTES && avg * 4 < answer, 'receipt on disk ' + Math.min(...sizes) + '-' + Math.max(...sizes) + ' B per fight (avg ' + avg + ') vs the ' + answer + ' B answer');
    const w = WS.readWorld(S.db), rec = w.idem[keys[0]];
    ok(rec.rv === 1 && !rec.resp.ledger && rec.resp.reward && /^[0-9a-f]{32}$/.test(rec.h), 'the saved receipt = request id (its key) + outcome hash + the reward granted, no ledger');
    return { avg, answer };
  } finally { await S.kill(); }
}

async function partD() {
  console.log('(d) an old world with whole receipts loads small');
  const S = await R.server({ env: { SIM_RESOLVE_WAIT_MS: '10000' } });
  try {
    const B = await R.boot(S, 'mg', 1);
    const p = B.players[0];
    const list = await fights(S, p, 2, 'm');
    ok(list.length === 2, 'two fights booked');
    const ledA = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body; const goldA = (ledA.ledger || ledA).gold;
    await S.kill();
    // rewrite the saved receipts in the old format: the WHOLE answer (with a ~6 KB ledger), one past its keep, one shared
    const w = WS.readWorld(S.db), now = Date.now(), bigLedger = Object.assign({}, ledA.ledger || ledA, { pad: 'x'.repeat(6000) });
    const kNew = p.id + ':cresolve:' + list[0].body.requestId, kOld = p.id + ':cresolve:' + list[1].body.requestId;
    w.idem[kNew] = { t: now - 5 * 60000, resp: Object.assign({}, list[0].first.body, { ledger: bigLedger }) };
    w.idem[kOld] = { t: now - 45 * 60000, resp: Object.assign({}, list[1].first.body, { ledger: bigLedger }) };
    w.idem[p.id + ':skillup:old'] = { t: now - 50 * 60000, resp: { ok: true, level: 2, cost: 300, ledger: bigLedger } };
    w.idem['acctdel:old'] = { t: now - 60000, resp: { ok: true, pending: true } };
    for (let i = 0; i < 40; i++) w.idem[p.id + ':cresolve:bulk' + i] = { t: now - 2 * 60000, resp: { ok: true, won: true, reward: { gold: 1 }, ledger: bigLedger } };
    const before = JSON.stringify(w.idem).length;
    WS.writeWorld(S.db, w);
    ok(before > 250000, 'old-format world written: ' + Math.round(before / 1024) + ' KB of receipts');
    await S.start(B.adminId);
    let after = null, w2 = null;
    for (let i = 0; i < 60; i++) { try { w2 = WS.readWorld(S.db); } catch (e) { if (!/ENOENT|unreadable/.test(String(e && e.message))) throw e; await R.sleep(250); continue; }   /* v1516: the server is saving while this reads its files; a shard it just replaced is read again */ after = JSON.stringify(w2.idem).length; if (w2.idem[kNew] && w2.idem[kNew].rv === 1) break; await R.sleep(250); }
    ok(w2.idem[kNew] && w2.idem[kNew].rv === 1 && !w2.idem[kNew].resp.ledger && w2.idem[kNew].resp.reward, 'the boot made the kept receipt small on disk');
    ok(!w2.idem[kOld], 'a campaign receipt past its 30 min keep was dropped');
    ok(w2.idem[p.id + ':skillup:old'] && w2.idem[p.id + ':skillup:old'].rv === 1, 'a 50 min skill receipt is kept (1 h) and made small');
    ok(w2.idem['acctdel:old'] && w2.idem['acctdel:old'].resp.pending === true, 'a shared receipt is kept as it was');
    ok(after * 5 < before, 'receipts on disk ' + Math.round(before / 1024) + ' KB -> ' + Math.round(after / 1024) + ' KB');
    const again = await S.req('POST', '/api/campaign/resolve', list[0].body, p.token, p.ip);
    const ledB = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body;
    ok(again.status === 200 && again.body.won === true && JSON.stringify(again.body.reward) === JSON.stringify(list[0].first.body.reward) && again.body.ledger && !again.body.ledger.pad && (ledB.ledger || ledB).gold === goldA,
      'a resend of a migrated receipt answers its reward with the current ledger and pays nothing (gold ' + goldA + ')');
    const late = await S.req('POST', '/api/campaign/resolve', list[1].body, p.token, p.ip);
    const ledC = (await S.req('GET', '/api/ledger', null, p.token, p.ip)).body;
    ok(late.body.ok === false && (ledC.ledger || ledC).gold === goldA, 'a resend after the keep cannot pay either: "' + late.body.error + '" (the attempt is closed)');
  } finally { await S.kill(); }
}

async function partE(fixed) {
  console.log('(e) control: ' + CONTROL + ' (v1489, live) keeps whole answers');
  let dir = null;
  try { dir = R.controlTree(CONTROL); } catch (e) { console.log('  (control skipped: ' + e.message + ')'); return; }
  const S = await R.server({ dir, env: { SIM_RESOLVE_WAIT_MS: '10000' } });
  try {
    const B = await R.boot(S, 'ct', 1);
    const p = B.players[0];
    const list = await fights(S, p, 3, 'c');
    const sizes = receiptBytes(S.db, list.map(f => p.id + ':cresolve:' + f.body.requestId));
    const avg = Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length);
    ok(Math.max(...sizes) > MAX_RECEIPT_BYTES, 'control: whole receipts on disk, avg ' + avg + ' B per fight (fixed: ' + fixed.avg + ' B) - the (c) size check fails there');
  } finally { await S.kill(); }
}

(async () => {
  partA(); partB(); partMem(); partPrune();
  { console.log('(f) heap limit vs the service memory limit (server/memory-fit.js, logged at boot)');
    const MF = require('../server/memory-fit.js'), G = 2 ** 30;
    ok(!MF.judge(4288, 3 * G, 4 * G).ok, 'v1489 S1 settings (heap 4096 = 4288 MB in V8, MemoryHigh 3G, MemoryMax 4G) are reported as a mismatch');
    ok(MF.judge(4288, 6 * G, 7 * G).ok, 'launch settings (heap 4096, MemoryHigh 6G, MemoryMax 7G) agree');
    ok(!MF.judge(1000, 3 * G, 3 * G).ok && MF.judge(1000, null, null).ok, 'MemoryMax not above MemoryHigh is reported; no cgroup limit is fine');
    ok(/memory-fit\.js'\), _r=_mf\.check\(require\('v8'\)\)/.test(src), 'server.js logs the check at boot'); }
  const c = await partC();
  await partD();
  if (process.env.SKIP_CONTROL !== '1') await partE(c);
  console.log('small receipts 1490: ' + pass + ' checks passed');
  process.exit(0);
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
