'use strict';
// v1527 SIM_BACKOFF_WAKE (drill v1526j: under load the checks finished ~17-20/s; once the fights stopped they FELL to ~2/s - S2's 43.5k
// backlog would take ~7 h). Two servers' real server/sim-pool.js share two stub helpers (in-process HTTP like sim-helper.js: a full helper
// answers 503); each server drains its backlog with the server's own dispatcher (campCheckPump: send while canTake('async') and under
// checkCapacity, else sleep until onFree or the 2 s fallback; a refused check goes back in the queue).
//  1. QUIET (no live battle): ON the two backlogs drain at most of the helpers' speed; SIM_BACKOFF_WAKE=0 (v1124) drains several times slower
//     (a 503 parks the helper 750 ms and nothing wakes the dispatcher until its 2 s timer).
//  2. BUSY (a stream of live battles on Server 1 while both drain): live battles get at least as many answers ON as OFF (no starving).
const assert = require('node:assert/strict'), path = require('node:path'), http = require('node:http');
const R = require('./helpers/split-rig.cjs');
const GAME = path.join(R.root, 'emberweave-heroes.html');
const HOST = require(path.join(R.root, 'server/sim-host.js')), POOL = require(path.join(R.root, 'server/sim-pool.js'));
const FP = HOST.fingerprint(GAME), KEY = 'drain-test-key-' + 'd'.repeat(16);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { if (c) { pass++; console.log('  ok  ' + m); } else { fail++; console.log('FAIL ' + m); } };
const LIMIT = 4, FIGHT = 50, N = 300;

function stubHelper(name) {
  const s = { name, inFlight: 0, served: 0, refused: 0, url: null };
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith('/health')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ fp: FP, ready: 1, limit: LIMIT, inFlight: s.inFlight, busy: s.inFlight >= LIMIT, others: 0 })); }
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      if (s.inFlight >= LIMIT) { s.refused++; res.writeHead(503); return res.end('{"busy":true}'); }
      s.inFlight++;
      setTimeout(() => { s.inFlight--; s.served++; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ result: { by: name } })); }, FIGHT);
    });
  });
  s.start = () => new Promise(r => srv.listen(0, '127.0.0.1', () => { s.url = 'http://127.0.0.1:' + srv.address().port; r(s); }));
  s.close = () => srv.close();
  return s;
}
function dispatcher(P, n) {   // server.js campCheckPump, as written
  const d = { q: n, done: 0, inFlight: 0, t: null, finished: null }; let resolve; d.finished = new Promise(r => { resolve = r; });
  const pump = () => {
    const cap = Math.max(1, P.checkCapacity('async'));
    while (d.q > 0 && d.inFlight < cap) {
      if (!P.canTake('async')) break;
      d.q--; d.inFlight++;
      P.run('auto', ['async'], { check: true, mode: 'backlog' }).then(() => { d.done++; if (d.done === n) resolve(); }, () => { d.q++; })
        .finally(() => { d.inFlight--; });
    }
    if (d.q > 0 && !d.t) d.t = setTimeout(() => { d.t = null; pump(); }, 2000);
  };
  P.onFree(() => { if (d.q > 0) pump(); });
  d.pump = pump; return d;
}
async function scenario(wake, live) {
  const A = await stubHelper('h1').start(), B = await stubHelper('h2').start();
  const helpers = [{ url: A.url, key: KEY, tier: 1, role: 'any' }, { url: B.url, key: KEY, tier: 1, role: 'any' }];
  const mk = self => POOL.create(GAME, { size: 1, helpers, fp: FP, self, checksLocal: false, backoffWake: wake, asyncWaiting: () => 1 });
  const P1 = mk('1'), P2 = mk('2');
  for (let i = 0; i < 100 && ![P1, P2].every(P => P.stats.helper.helpers.length === 2 && P.stats.helper.helpers.every(h => h.ok)); i++) await sleep(100);
  assert.ok([P1, P2].every(P => P.stats.helper.helpers.every(h => h.ok)), 'stub helpers ready');
  let stop = false; const lv = { done: 0, refused: 0 };
  const liveLoop = async () => { while (!stop) { try { await P1.run('auto', ['live'], { check: true, mode: 'city' }); lv.done++; } catch (e) { lv.refused++; await sleep(30); } } };
  const lives = live ? [liveLoop(), liveLoop()] : [];
  const D1 = dispatcher(P1, N), D2 = dispatcher(P2, N), t0 = Date.now();
  D1.pump(); D2.pump();
  const limitMs = live ? 4000 : 60000;
  await Promise.race([Promise.all([D1.finished, D2.finished]), sleep(limitMs)]);
  const ms = Date.now() - t0; stop = true; await Promise.all(lives);
  const out = { wake, live, ms, done: D1.done + D2.done, perSec: Math.round((D1.done + D2.done) / (ms / 1000)), refused: A.refused + B.refused, live: lv,
    wakes: (P1.stats.helper.backoffWakes || 0) + (P2.stats.helper.backoffWakes || 0) };
  for (const P of [P1, P2]) try { P.close(); } catch (e) {}
  A.close(); B.close();
  return out;
}

(async () => {
  const ideal = Math.round(2 * LIMIT * 1000 / FIGHT);   // two helpers x 4 slots x 20 fights/s
  const on = await scenario(true, false), off = await scenario(false, false);
  console.log('MEASURED quiet ON:  ' + JSON.stringify(on));
  console.log('MEASURED quiet OFF: ' + JSON.stringify(off));
  ok(on.done === 2 * N && on.perSec >= ideal * 0.5, 'QUIET ON: both backlogs (' + 2 * N + ' checks) drained at ' + on.perSec + '/s - the helpers can do ' + ideal + '/s (' + on.ms + ' ms)');
  ok(on.perSec >= 3 * off.perSec, 'CONTROL SIM_BACKOFF_WAKE=0 (v1124): ' + off.perSec + '/s (' + off.done + ' in ' + off.ms + ' ms) - a 503 parked the helper 750 ms and only the 2 s timer woke the dispatcher');
  const bon = await scenario(true, true), boff = await scenario(false, true);
  console.log('MEASURED busy ON:  ' + JSON.stringify(bon));
  console.log('MEASURED busy OFF: ' + JSON.stringify(boff));
  ok(bon.live.done >= 0.9 * boff.live.done && bon.live.done > 0, 'BUSY: live battles answered while both backlogs drain - ON ' + bon.live.done + ', OFF ' + boff.live.done + ' (not starved)');
  console.log('test_idle_drain_1527: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
