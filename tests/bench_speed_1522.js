'use strict';
// v1522 bench (not in run_all - a measurement): api() time before/after the card-power stamp + castle rows by change.
// A real server, 6 signed-in players with a built-up roster (heroes unlocked, gear, glyphs, Temple, Academy, stars) cloned to
// BENCH_USERS castles (default 2,000 - the test 1e world size). For BENCH_S seconds the 6 players poll the World Map (/api/world/cities,
// a row pass at most every 16 s - BENCH_REFRESH_MS, past the v1521 15 s card cache as live (20 s) is) and the arena list, one of them upgrades a skill each round (a real change that must
// rebuild its row), and the power ranking is built once at the end. Reported: request time (median / p95 / max) per route, the row pass
// (ms per pass, rows rebuilt), the card cache. Run twice: v1522 (default) and DB_POWER_STAMP=0 CITY_ROWS_DIRTY=0 (the v1521 code).
// Starts servers: run on the cluster (cluster_suite --only bench_speed_1522).
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const LOC = require('../server/world-location.js');
const USERS = +process.env.BENCH_USERS || 2000, SECS = +process.env.BENCH_S || 75, REFRESH = process.env.BENCH_REFRESH_MS || '16000';   // > the v1521 15 s card TTL, as live (20 s)
const HEROES = ['vael', 'sylthaine', 'vireo', 'yenna', 'calypsa', 'sorrel', 'brannus', 'askel', 'tharl', 'kharos'];

function q(a, p) { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
async function run(tag, env) {
  env = Object.assign({ WORLD_CITIES_REFRESH_MS: REFRESH, RL_MUL: '100', MUT_PER_MIN: '100000' }, env);
  const S = await R.server({ env });
  try {
    const B = await R.boot(S, tag, 6, { heroes: HEROES });
    for (const p of B.players) for (const act of ['gear', 'glyphs', 'temple', 'academy', ['stars', 4], ['temper', 10]]) {
      const [a, n] = Array.isArray(act) ? act : [act];
      await S.req('POST', '/api/admin/led-grant', { userId: p.id, roster: a, n, gold: 50000000 }, B.A); }
    for (const p of B.players) await S.req('POST', '/api/save', { team: HEROES.slice(0, 5).map(key => ({ key })) }, p.token, p.ip);
    await R.sleep(800); await S.kill();
    const w = WS.readWorld(S.db), tpl = B.players.map(p => w.users[p.id]), locs = Object.values(w.users).map(u => u.worldLocation).filter(LOC.valid);
    let seed = 7; const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < USERS; i++) { const u = JSON.parse(JSON.stringify(tpl[i % tpl.length])), id = 'bench' + tag + i;
      u.id = id; u.name = 'Bench ' + tag + i; delete u.email; u.login = u.name.toLowerCase();
      const loc = LOC.place(locs, max => Math.floor(rnd() * max)); if (!loc) continue; u.worldLocation = loc; locs.push(loc);
      if (i % 7 === 0) u.wallDur = { pct: 60 + (i % 30), t: Date.now() };   // some walls still regrowing
      w.users[id] = u; }
    WS.writeWorld(S.db, w);
    const tb = Date.now(); try { await S.start(B.adminId, env); } catch (e) {   // 2,000 accounts can take longer than the rig's 30 s to load
      if (!S.child || S.child.exitCode !== null) throw e; let up = false;
      for (let i = 0; i < 600 && !up; i++) { try { up = (await fetch(S.base + '/health')).ok; } catch (_) {} if (!up) await R.sleep(200); }
      if (!up) throw e; }
    console.log('  boot with ' + Object.keys(w.users).length + ' accounts: ' + ((Date.now() - tb) / 1000).toFixed(1) + ' s');
    const tiles = p => { const c = Math.max(0, Math.min(9, Math.floor(p.loc.x / 10))), r = Math.max(0, Math.min(9, Math.floor(p.loc.y / 10))); return c + '_' + r; };
    const T = { cities: [], arena: [], skill: [] }; let rid = 0;
    const timed = async (k, m, route, body, p) => { const t0 = performance.now(); const r = await S.req(m, route, body, p.token, p.ip); T[k].push(performance.now() - t0); return r; };
    await timed('cities', 'GET', '/api/world/cities?tiles=' + tiles(B.players[0]), null, B.players[0]); T.cities.length = 0;   // the first pass after boot builds every row (both runs)
    const st0 = (await B.stat()).speed || {};
    const end = Date.now() + SECS * 1000; let round = 0;
    while (Date.now() < end) { round++;
      const p = B.players[round % 6];
      await timed('skill', 'POST', '/api/skill/upgrade', { key: HEROES[round % 5], idx: round % 4, requestId: 'bk' + (rid++) }, p);
      await Promise.all(B.players.map(x => timed('cities', 'GET', '/api/world/cities?tiles=' + tiles(x), null, x)));
      if (round % 3 === 0) await timed('arena', 'GET', '/api/arena/opponents', null, p);
      await R.sleep(1500); }
    const rk = await S.req('GET', '/api/rankings?board=power', null, B.players[0].token, B.players[0].ip);
    const st = (await B.stat()).speed || {}, passes = (st.passes | 0) - (st0.passes | 0);
    const line = k => k + ' n=' + T[k].length + ' median ' + q(T[k], 0.5).toFixed(1) + ' / p95 ' + q(T[k], 0.95).toFixed(1) + ' / max ' + q(T[k], 1).toFixed(1) + ' ms';
    console.log('== ' + tag + ' ' + JSON.stringify(env) + ' - ' + Object.keys(w.users).length + ' accounts, ' + round + ' rounds');
    console.log('  ' + line('cities') + '\n  ' + line('arena') + '\n  ' + line('skill'));
    console.log('  row pass: ' + passes + ' passes, ' + (passes ? ((st.passMs - (st0.passMs || 0)) / passes).toFixed(1) : '?') + ' ms per pass (max ' + (+st.maxPassMs || 0).toFixed(1) + '), rows rebuilt ' + ((st.rowsBuilt | 0) - (st0.rowsBuilt | 0)) + ', skipped ' + ((st.rowsSkipped | 0) - (st0.rowsSkipped | 0)) + ', changed ' + ((st.rowsChanged | 0) - (st0.rowsChanged | 0)));
    console.log('  cards: from the stamp cache ' + ((st.powerHit | 0) - (st0.powerHit | 0)) + ', computed ' + ((st.powerMiss | 0) - (st0.powerMiss | 0)) + '; marks ' + st.marks + ', epochs ' + st.epochs + '; power ranking build ' + (rk.body && rk.body.buildMs) + ' ms' + (st.rank ? ', longest slice ' + st.rank.lastMaxSliceMs + ' ms' : ''));
    return { cities: q(T.cities, 0.5), pass: passes ? (st.passMs - (st0.passMs || 0)) / passes : 0 };
  } finally { await S.kill(); }
}
(async () => {
  try {
    const on = await run('bn', {});
    const off = await run('bf', { DB_POWER_STAMP: '0', CITY_ROWS_DIRTY: '0' });
    console.log('== row pass ' + off.pass.toFixed(1) + ' -> ' + on.pass.toFixed(1) + ' ms; World Map request median ' + off.cities.toFixed(1) + ' -> ' + on.cities.toFixed(1) + ' ms');
    console.log('bench_speed_1522.js: 1 checks passed, 0 failed');
    process.exit(0);
  } catch (e) { console.error('FAIL ' + (e && e.stack || e)); console.log('bench_speed_1522.js: 0 checks passed, 1 failed'); process.exit(1); }
})();
