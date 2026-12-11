'use strict';
// v1522 SPEED (test 1e profile 10 Dec 06:39: card/team power 9.2% + 7.5%, worldCityRowsRefresh 8.5% of the busy thread).
// Card power is kept per player behind a stamp (version bumped by every save path + epoch + wall % + Skyfall Academy bonus); a castle row
// is rebuilt only when the player, its guild's banner/title or a time it shows changed (Ember's CITY ROWS PLAN 10 DEC 2026).
// The proof is byte identity with a fresh build. A real server (journal store + io worker), SPEED_AUDIT=1: /api/dev/speed-audit runs a
// row pass, then compares EVERY cached castle row with a fresh build (fresh power) and EVERY owned hero's cached card power (card and
// no-talents number) with heroCardPower.
//  (a) equal start: every row and every card equal after the first pass
//  (b) 1,000 random changes through real routes (dev roster acts, hero unlocks, team / wall line, skill upgrade, star step, rename,
//      Academy research + collect, guild create + banner, arena rank swap, planted shield / Skyfall title / wall damage / Skyfall boost),
//      each followed by an audit: 0 row differences, 0 card differences
//  (c) time only, no change: a shield ends, a Skyfall title ends, the Skyfall Academy boost starts and ends, a burnt wall regrows -
//      audits at those times (clock held for the audit) find 0 differences
//  (d) restart: every row rebuilt, 0 differences
//  (e) the gain: most rows were skipped (not rebuilt) and most card reads came from the stamp cache
//  (f) DB_POWER_STAMP=0 CITY_ROWS_DIRTY=0: every row is rebuilt each pass and no card comes from the stamp cache (the v1521 code)
// Starts servers: run on the cluster (cluster_suite --only). Asserts, exits non-zero.
const assert = require('node:assert/strict');
const R = require('./helpers/split-rig.cjs');
const SIM = require('../server/sim.js');
const ok = R.ok;
const N = +process.env.SPEED_N || 8, CHANGES = +process.env.SPEED_CHANGES || 1000;
const ENV = { SPEED_AUDIT: '1', WORLD_CITIES_REFRESH_MS: '0', CITY_ROWS_CANARY: '0', RL_MUL: '1000', MUT_PER_MIN: '100000' };   // canary off: a stale row must show in the audit, not be healed
const HEROES = Object.keys(SIM.HERO_BASE).filter(k => /^[a-z][a-z0-9_]*$/.test(k));
const ACAD = ['academy', 'atk', 'hp', 'ap', 'heal', 'armor', 'mr', 'crit', 'critres'];
const ROSTER = [['cmdlevel', () => 20 + rnd(100)], ['herolevel', () => 1 + rnd(100)], ['stars', () => 1 + rnd(5)], ['gear'], ['temper', () => rnd(30)],
  ['academy'], ['temple'], ['glyphs'], ['journal'], ['stages'], ['frags', () => 50 + rnd(200)]];
let seed = 1522; function rnd(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * n); }
const pick = a => a[rnd(a.length)];

async function main() {
  const S = await R.server({ env: ENV });
  try {
    const B = await R.boot(S, 'sp', N), A = B.A;
    const owned = new Map(B.players.map(p => [p.id, ['vael', 'sylthaine', 'vireo']]));
    for (const p of B.players) { const g = await S.req('POST', '/api/admin/led-grant', { userId: p.id, gold: 50000000, gems: 500000 }, A); assert.equal(g.body.ok, true); }
    const audit = async (at, plant) => { const r = await S.req(plant ? 'POST' : 'GET', '/api/dev/speed-audit' + (at ? '?at=' + at : ''), plant ? { plant } : null, A);
      assert.equal(r.body.ok, true, 'audit answered: ' + JSON.stringify(r.body).slice(0, 200)); return r.body; };
    const a0 = await audit();
    ok(a0.rows >= N && a0.rowBad === 0 && a0.pwBad === 0, '(a) equal start: ' + a0.rows + ' castle rows, ' + a0.pw + ' cards - 0 differences');
    const kinds = Object.create(null); let bad = null, rows = 0, cards = 0, n = 0, rid = 0;
    const tally = (k, r) => { kinds[k] = kinds[k] || [0, 0]; kinds[k][r && r.status === 200 && r.body && r.body.ok !== false && !r.body.error ? 0 : 1]++; };
    const changes = [
      ['roster', 3, async p => { const [act, f] = pick(ROSTER); return S.req('POST', '/api/admin/led-grant', { userId: p.id, roster: act, n: f ? f() : undefined }, A); }],
      ['unlock', 2, async p => { const ks = [pick(HEROES), pick(HEROES)]; const o = owned.get(p.id); for (const k of ks) if (!o.includes(k)) o.push(k);
        return S.req('POST', '/api/admin/led-grant', { userId: p.id, unlock: ks, heroKeys: ks, heroXp: rnd(400000) }, A); }],
      ['team', 3, async p => { const o = owned.get(p.id).slice().sort(() => rnd(3) - 1).slice(0, 1 + rnd(5));
        return S.req('POST', '/api/save', rnd(2) ? { team: o.map(key => ({ key })) } : { wall: rnd(4) ? o.map(key => ({ key })) : [] }, p.token, p.ip); }],
      ['skill', 3, async p => S.req('POST', '/api/skill/upgrade', { key: pick(owned.get(p.id)), idx: rnd(4), requestId: 'sk' + (rid++) }, p.token, p.ip)],
      ['star', 2, async p => S.req('POST', '/api/hero/star-step', { heroKey: pick(owned.get(p.id)), requestId: 'st' + (rid++) }, p.token, p.ip)],
      ['rename', 1, async p => S.req('POST', '/api/account/rename', { name: 'Sp' + rnd(1e6), requestId: 'rn' + (rid++) }, p.token, p.ip)],
      ['academy', 2, async p => { const r = await S.req('POST', '/api/academy/research', { track: pick(ACAD), requestId: 'ac' + (rid++) }, p.token, p.ip);
        await S.req('GET', '/api/academy', null, p.token, p.ip); return r; }],
      ['guild', 1, async p => { const c = await S.req('POST', '/api/guild/create', { name: 'Speed ' + rnd(1e6) }, p.token, p.ip);
        return c.body && c.body.guild ? c : S.req('POST', '/api/guild/banner', { banner: rnd(5) ? { shape: rnd(4), emblem: rnd(6), color: rnd(8) } : null }, p.token, p.ip); }],
      ['arena', 1, async p => S.req('POST', '/api/admin/led-grant', { userId: p.id, arenaRank: 1 }, A)],
      ['plant', 2, async p => { const now = Date.now(), k = rnd(4);
        const plant = k === 0 ? { id: p.id, shieldUntil: rnd(2) ? now + 3600000 : 0 } : k === 1 ? { id: p.id, skyfallChampionUntil: rnd(2) ? now + 3600000 : 0 }
          : k === 2 ? { id: p.id, wallDur: { pct: 40 + rnd(60), t: now } } : { id: p.id, skyfallBoost: rnd(2) ? { season: 1, bonus: 1 + rnd(5), at: now - 1000, expiresAt: now + 3600000 } : null };
        const r = await audit(0, plant); return { status: 200, body: { ok: true }, audit: r }; }],
    ];
    const bag = []; for (const c of changes) for (let i = 0; i < c[1]; i++) bag.push(c);
    for (; n < CHANGES && !bad; n++) {
      const c = pick(bag), p = pick(B.players), r = await c[2](p); tally(c[0], r);
      const a = await audit(); rows += a.rows; cards += a.pw;
      if (a.rowBad || a.pwBad) bad = { n, kind: c[0], rowBad: a.rowBad, pwBad: a.pwBad, ex: a.ex };
    }
    const kindsTxt = Object.keys(kinds).map(k => k + ' ' + kinds[k][0] + (kinds[k][1] ? '/' + kinds[k][1] + ' refused' : '')).join(', ');
    ok(!bad && n === CHANGES, '(b) ' + n + ' random changes (' + kindsTxt + '), each audited: ' + rows + ' rows and ' + cards + ' cards compared - 0 differences' + (bad ? ' FIRST DIFF ' + JSON.stringify(bad).slice(0, 900) : ''));
    const applied = Object.keys(kinds).filter(k => kinds[k][0] > 0);
    ok(applied.length >= 9, '(b) every kind of change was applied at least once: ' + applied.join(', '));

    // (c) time only
    const t = Date.now(), [p0, p1, p2, p3] = B.players;
    await audit(0, { id: p0.id, shieldUntil: t + 20000 }); await audit(0, { id: p1.id, skyfallChampionUntil: t + 30000 });
    await audit(0, { id: p2.id, wallDur: { pct: 95, t } }); await audit(0, { id: p3.id, skyfallBoost: { season: 1, bonus: 4, at: t + 10000, expiresAt: t + 40000 } });
    const times = [t + 5000, t + 15000, t + 25000, t + 35000, t + 45000, t + 3 * 3600000, t + 30 * 3600000]; let tb = 0; const revs = [];
    for (const at of times) { const a = await audit(at); tb += a.rowBad + a.pwBad; revs.push(a.rev); if (a.rowBad || a.pwBad) console.log('  time ' + (at - t) + ' ms: ' + JSON.stringify(a.ex).slice(0, 600)); }
    ok(tb === 0 && revs[revs.length - 1] > revs[0], '(c) shield end, Skyfall title end, Skyfall boost start/end, a wall regrowing - audited at +5 s .. +30 h: 0 differences (rows changed: rev ' + revs[0] + ' -> ' + revs[revs.length - 1] + ')');

    // (d) restart
    await S.kill(); await S.start(B.adminId, ENV);
    const ad = await audit();
    ok(ad.rowBad === 0 && ad.pwBad === 0 && ad.speed.rowsSkipped === 0 && ad.speed.rowsBuilt === ad.rows, '(d) after a restart every row is built (' + ad.rows + ') - 0 differences');
    // (e) walls planted above regrow (a burning wall rebuilds its row every pass): mend them, then two passes with nothing changed
    const tw = Date.now(); for (const p of B.players) await audit(0, { id: p.id, wallDur: { pct: 100, t: tw } });
    const a1 = await audit(), a2 = await audit(), a3 = await audit();
    const rebuilt = (a3.speed.rowsBuilt - a1.speed.rowsBuilt), marks = a3.speed.marks - a1.speed.marks, epochs = a3.speed.epochs - a1.speed.epochs;
    ok(rebuilt === 0 && a2.rowBad + a3.rowBad + a2.pwBad + a3.pwBad === 0 && a3.speed.powerHit > a1.speed.powerHit, '(e) nothing changed: the next two passes rebuilt ' + rebuilt + ' of ' + (2 * a1.rows) + ' rows (marks ' + marks + ', epochs ' + epochs + '); cards from the stamp cache ' + (a3.speed.powerHit - a1.speed.powerHit) + ', computed ' + (a3.speed.powerMiss - a1.speed.powerMiss));
    const st = await B.stat();
    ok(st.speed && st.speed.powerStamp === true && st.speed.cityRowsDirty === true && st.speed.marks > 0, '(e) save-stats speed: ' + JSON.stringify(Object.assign({}, st.speed, { canaryLast: undefined })));
  } finally { await S.kill(); }

  // (f) off switches
  const S2 = await R.server({ env: Object.assign({}, ENV, { DB_POWER_STAMP: '0', CITY_ROWS_DIRTY: '0' }) });
  try {
    const B = await R.boot(S2, 'so', 3);
    for (let i = 0; i < 3; i++) await S2.req('GET', '/api/dev/speed-audit', null, B.A);
    const st = await B.stat();
    ok(st.speed.powerStamp === false && st.speed.cityRowsDirty === false && st.speed.rowsSkipped === 0 && st.speed.powerHit === 0 && st.speed.rowsBuilt >= 3 * 3,
      '(f) DB_POWER_STAMP=0 CITY_ROWS_DIRTY=0: every row rebuilt each pass (' + st.speed.rowsBuilt + '), no stamp-cache card');
  } finally { await S2.kill(); }
}

(async () => {
  let failed = false;
  try { await main(); } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  console.log('test_speed_1522.js: ' + R.passed() + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
