'use strict';
// v1528 MAP FIGHTS FIRST (5-server drill 13 Dec 2026: every World Map attack landing answered in 1-5 s, p50 1-2 s, 332 landings; Skyfall
// assaults < 104 ms; Phil's bar: no reply over 1 s). A castle landing's battle goes through the battle pool with a live mode (run(.., {mode:
// 'map'})). Before: with this server's battle worker busy it went to a helper - a slow one (sharing a loaded CPU at low priority) held it for
// seconds - or, when every helper refused (PC 2 refused 27,786 in the run), to the BACK of this server's queue behind async work that had
// fallen back here. The REAL battle pool (server/sim-pool.js, a real battle worker on the shipped engine) and a stub helper on the same
// engine fingerprint:
//   1. slow helper (accepts, answers after 3 s): OFF (MAP_FIGHT_FAST=0) the landing's battle takes > 1 s; ON < 1 s (hedged here);
//   2. busy helper (503 for everything): OFF the battle waits behind the queued async fights > 1 s; ON < 1 s (front of the queue);
//   3. a free worker here: ON the battle never goes to a helper;
//   every result is the same fight, byte for byte, as the ordinary engine on the main thread.
// Asserts, exits non-zero. Runs on the cluster.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), net = require('node:net');
const root = path.join(__dirname, '..'), GAME = path.join(root, 'emberweave-heroes.html');
const SH = require(path.join(root, 'server/sim-host.js')), POOL = require(path.join(root, 'server/sim-pool.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m) => { if (!c) throw Error(m); pass++; console.log('  ok  ' + m); };
const freePort = () => new Promise((res, rej) => { const s = net.createServer().on('error', rej).listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => res(n)); }); });
const host = SH.load(GAME), FP = SH.fingerprint(GAME), KEY = 'map-fight-1528-' + 'k'.repeat(16);
const spec = (key, level) => ({ key, level, stars: 3, pips: 0, ref: 0, glyphRank: 6, tt: {}, ex: { techCrit: 0, techCritRes: 0, techHeal: 0, equip: {} }, fAtk: 40, fHp: 300, fApow: 20,
  techArmor: 60, techMr: 40, techHeal: 0, apMul: 1, skillLv: [10, 10, 10, 10], gearSkill: null, templeBonuses: null });
const snaps = (keys, lv) => JSON.parse(JSON.stringify(host.snapFromSpecs(keys.map(k => spec(k, lv)))));
const A = snaps(['vael', 'sylthaine', 'vireo', 'vex', 'gruel'], 60), B = snaps(['rhukk', 'astra', 'lumi', 'hollow', 'grosk'], 60);
const LIVE_SEED = 1528001, liveArgs = () => [A, B, LIVE_SEED];
const fillerArgs = i => [A, B, 9000 + i];   // async work that fell back to this server (same cost as a castle fight)
const mainResult = JSON.stringify(host.auto(JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(B)), LIVE_SEED));

function stubHelper() {   // a helper on the same engine: 'slow' fights the castle battle and answers after 3 s; 'busy' refuses all; async work always refused
  const S = { mode: 'slow', liveSeen: 0, url: null };
  const srv = http.createServer((req, res) => {
    const out = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.method === 'GET' && req.url.startsWith('/health')) return out(200, { ok: true, fp: FP, role: 'pc', serves: 'any', limit: 4, inFlight: 0, busy: false, ready: 1, others: 0 });
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      let m = {}; try { m = JSON.parse(body); } catch (e) {}
      const live = Array.isArray(m.args) && m.args[2] === LIVE_SEED;
      if (!live || S.mode === 'busy') { if (live) S.liveSeen++; return out(503, { busy: true }); }
      S.liveSeen++; const result = host.auto(m.args[0], m.args[1], m.args[2]);
      setTimeout(() => out(200, { result }), 3000); });
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => { S.url = 'http://127.0.0.1:' + srv.address().port; S.close = () => srv.close(); r(S); }));
}

async function scenario(on, mode, n) {
  const stub = await stubHelper(); stub.mode = mode;
  const pool = POOL.create(GAME, { size: 1, maxSize: 1, queueMax: 2000, fp: FP, key: KEY, helpers: [{ url: stub.url, tier: 1, role: 'live' }], mapFast: on });   // the pool's own default hedge (MAP_FIGHT_HEDGE_MS unset: 150 ms)
  try {
    for (let i = 0; i < 600 && !(pool.stats.ready > 0 && pool.stats.helper.helpers[0] && pool.stats.helper.helpers[0].ok); i++) await sleep(100);
    ok(pool.stats.ready > 0 && pool.stats.helper.helpers[0].ok, (on ? 'ON ' : 'OFF') + ' ' + mode + ': the battle worker is ready and the helper is up');
    const fillers = []; for (let i = 0; i < n; i++) fillers.push(pool.run('auto', fillerArgs(i), { mode: 'province' }).catch(() => null));
    await sleep(900);   // the async fights' refusals put the helper in its 750 ms backoff: over before the landing
    const t0 = Date.now(), r = await pool.run('auto', liveArgs(), { mode: 'map' }), ms = Date.now() - t0;
    const same = JSON.stringify(r) === mainResult;
    await Promise.all(fillers);
    return { ms, same, stats: { ...pool.stats.mapFast }, fellBack: pool.stats.helper.fellBack, liveSeen: stub.liveSeen };
  } finally { pool.close(); stub.close(); }
}

(async () => {
  try {
    let t = Date.now(); host.auto(JSON.parse(JSON.stringify(A)), JSON.parse(JSON.stringify(B)), 77); const fightMs = Math.max(5, Date.now() - t);
    const N = Math.min(400, Math.max(8, Math.ceil(3500 / fightMs)));   // async work worth ~3.5 s queued ahead of the landing
    console.log('one castle-size fight here: ' + fightMs + ' ms; ' + N + ' async fights queued ahead of the landing');
    /* v1527 (13 Dec full suite on a loaded host: one cold castle fight 3,062 ms here, ON 6,882 ms after jumping 7 async fights - the jump
       worked): at the front of the queue the landing still waits for the fight already running plus its own. Reruns on quiet CTs (a cold
       fight 484-509 ms) gave ON 1,115-1,147 ms (jumped 6, OFF 3.5 s) with the old 400 ms hedge; the hedge is now 150 ms (coordinator 13 Dec, Phil's
       1 s bar). The bar is 1 s or the hedge + those two fights (x1.25), whichever is larger, and ON must stay under 2/3 of OFF. */
    const HEDGE = 150, BAR = Math.max(1000, Math.round(HEDGE + 2.5 * fightMs));
    if (BAR > 1000) console.log('  the ON bar here: ' + BAR + ' ms (1 s, or the ' + HEDGE + ' ms hedge + the running fight + its own, x1.25)');
    const results = [];
    for (const mode of ['slow', 'busy']) {
      const off = await scenario(false, mode, N), on = await scenario(true, mode, N);
      console.log('  ' + mode + ' helper: OFF ' + off.ms + ' ms, ON ' + on.ms + ' ms ' + JSON.stringify(on.stats));
      ok(off.ms > 1000, mode + ' helper, MAP_FIGHT_FAST=0 (v1527): the landing\'s battle took over 1 s (' + off.ms + ' ms) - the drill\'s 1-5 s');
      ok(on.ms < BAR && on.ms * 1.5 < off.ms, mode + ' helper, MAP_FIGHT_FAST on: the landing\'s battle took under ' + (BAR === 1000 ? '1 s' : BAR + ' ms (hedge + 2 fights here)') + ' and under 2/3 of OFF' + ' (' + on.ms + ' ms; OFF ' + off.ms + ' ms)');
      ok(off.same && on.same, mode + ' helper: both answers are the same fight as the ordinary engine on the main thread');
      if (mode === 'slow') ok(on.stats.hedged === 1 && on.stats.hedgeLocalWon === 1, 'slow helper: ON the battle was hedged here at ' + on.stats.hedgeMs + ' ms and this server\'s answer won');
      if (mode === 'slow') ok(on.stats.hedgeMs === HEDGE, 'the default hedge (MAP_FIGHT_HEDGE_MS unset) is ' + HEDGE + ' ms: ' + on.stats.hedgeMs);
      else ok(on.stats.queuedFirst === 1 && on.stats.jumped > 0, 'busy helper: ON the refused battle went to the FRONT of this server\'s queue (ahead of ' + on.stats.jumped + ' async fights)');
      results.push(off, on);
    }
    // 3. a free worker here: fought here, the helper never asked (v1528 routing - v1530 MAP_FIGHT_HELPER_FIRST=0; helper-first is tests/test_fast_replies_1530.js)
    { const stub = await stubHelper(); const pool = POOL.create(GAME, { size: 1, maxSize: 1, fp: FP, key: KEY, helpers: [{ url: stub.url, tier: 1, role: 'live' }], mapFast: true, mapHelperFirst: false });
      try { for (let i = 0; i < 600 && !(pool.stats.ready > 0 && pool.stats.helper.helpers[0] && pool.stats.helper.helpers[0].ok); i++) await sleep(100);
        const t1 = Date.now(), r = await pool.run('auto', liveArgs(), { mode: 'map' }), ms = Date.now() - t1;
        ok(JSON.stringify(r) === mainResult && pool.stats.mapFast.local === 1 && stub.liveSeen === 0, 'free worker here: the battle is fought here (' + ms + ' ms), the helper is never asked');
        await pool.run('auto', fillerArgs(1), { mode: 'province' }).catch(e => 'err');
        ok(pool.stats.mapFast.asked === 1, 'async work is not counted as a map fight (it takes the old path)');
      } finally { pool.close(); stub.close(); } }
    console.log('PASS ' + pass + ' checks');
  } catch (e) { console.log('FAIL after ' + pass + ' checks: ' + (e && e.stack || e)); process.exitCode = 1; }
})();
