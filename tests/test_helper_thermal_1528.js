'use strict';
// v1528 THERMAL GUARD (5-server drill 13 Dec 2026: the S10 phone helper peaked at 84 C; its 60 C close / 66 C kill never fired - the helper
// it runs, server/sim-helper.js, read no temperature at all, and its CPU guard is blind on Android). A real server/sim-helper.js reading FAKE
// sensors (SIM_HELPER_THERMAL_DIR = a folder laid out like /sys/class/thermal: millidegree zones, a cool battery zone, a dead zone, junk):
//   1. cool (45 C): battles answered (200), /health not busy, thermal ok, the hottest zone named;
//   2. one zone at 61 C while the battery zone stays at 38 C: closed - battles 503, /health busy + hot (a cool zone never hides a hot one);
//   3. 67 C: killed - the battle workers stop (ready 0), battles 503;
//   4. cooled to 54 C: open again - workers back (ready > 0), battles 200;
//   5. sensors unreadable (all gone): after noSensorMs it counts as hot ('no-sensor', busy) - a failed read never runs unguarded;
//   6. "thermal": false (and SIM_HELPER_THERMAL=0): off - a hot fake sensor changes nothing (the v1527 helper).
// Asserts, exits non-zero. Runs on the cluster.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..'), GAME = path.join(root, 'emberweave-heroes.html');
const SH = require(path.join(root, 'server/sim-host.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m, x) => { if (!c) throw Error(m + (x !== undefined ? ' ' + JSON.stringify(x).slice(0, 400) : '')); pass++; console.log('  ok  ' + m); };
const freePort = () => new Promise((res, rej) => { const s = net.createServer().on('error', rej).listen(0, '127.0.0.1', () => { const n = s.address().port; s.close(() => res(n)); }); });
const KEY = 'thermal-1528-' + 't'.repeat(20), FP = SH.fingerprint(GAME), host = SH.load(GAME);
const spec = key => ({ key, level: 10, stars: 1, pips: 0, ref: 0, glyphRank: 0, tt: {}, ex: { techCrit: 0, techCritRes: 0, techHeal: 0, equip: {} }, fAtk: 0, fHp: 0, fApow: 0,
  techArmor: 0, techMr: 0, techHeal: 0, apMul: 1, skillLv: [1, 1, 1, 1], gearSkill: null, templeBonuses: null });
const snaps = keys => JSON.parse(JSON.stringify(host.snapFromSpecs(keys.map(spec))));
const ARGS = [snaps(['vael', 'vireo']), snaps(['rhukk', 'lumi']), 1528];

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-thermal-1528-')), sensors = path.join(temp, 'thermal');
function setZones(list) {   // list of strings (file contents) - one thermal_zoneN/temp each; null = no sensors at all
  fs.rmSync(sensors, { recursive: true, force: true }); if (list === null) return;
  list.forEach((v, i) => { const z = path.join(sensors, 'thermal_zone' + i); fs.mkdirSync(z, { recursive: true });
    if (v && typeof v === 'object') { fs.writeFileSync(path.join(z, 'type'), v.type + '\n'); v = v.v; }   // v1528b: a zone with a `type` file
    fs.writeFileSync(path.join(z, 'temp'), v + '\n'); });
  fs.mkdirSync(path.join(sensors, 'cooling_device0'), { recursive: true }); }   // not a sensor: ignored
const zones = hot => ['38000', '45000', '-273000', 'N/A', String(hot)];   // battery 38 C, skin 45 C, a dead zone, junk, the CPU

async function startHelper(cfgExtra, env, anyHealth) {   // anyHealth: up = /health answers (a helper hot at boot never gets ready workers)
  const port = await freePort(), cfg = path.join(temp, 'cfg-' + port + '.json');
  fs.writeFileSync(cfg, JSON.stringify({ key: KEY, port, host: '127.0.0.1', workers: 1, busyCpu: 5, ...cfgExtra }));
  const child = spawn(process.execPath, [path.join(root, 'server/sim-helper.js')], { cwd: root, env: { ...process.env, SIM_HELPER_CONFIG: cfg, SIM_HELPER_THERMAL_DIR: sensors, ...env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let log = ''; child.stdout.on('data', d => log = (log + d).slice(-4000)); child.stderr.on('data', d => log = (log + d).slice(-4000));
  const url = 'http://127.0.0.1:' + port;
  const H = { url, log: () => log, close: () => child.kill(),
    health: async () => (await fetch(url + '/health')).json(),
    battle: async () => { const r = await fetch(url + '/battle', { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper-key': KEY }, body: JSON.stringify({ fp: FP, method: 'auto', args: ARGS }) });
      return { status: r.status, body: await r.json().catch(() => ({})) }; },
    until: async (fn, ms = 8000) => { let j = null; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { try { j = await H.health(); if (fn(j)) return j; } catch (e) {} } return j; } };
  const j = await H.until(x => x && (anyHealth || x.ready > 0), 60000); if (!j || !(anyHealth || j.ready > 0)) { child.kill(); throw Error('helper did not start: ' + log); }
  return H;
}

(async () => {
  let H = null;
  try {
    const want = JSON.stringify(host.auto(JSON.parse(JSON.stringify(ARGS[0])), JSON.parse(JSON.stringify(ARGS[1])), ARGS[2]));
    setZones(zones(45000));
    H = await startHelper({ thermal: { closeC: 60, killC: 66, everyMs: 150, noSensorMs: 800 } });
    let j = await H.until(x => x.thermal && x.thermal.c === 45);
    ok(j.thermal.on && j.thermal.state === 'ok' && j.thermal.c === 45 && j.thermal.hottest === 'thermal_zone1' && j.thermal.zones === 3 && !j.busy && !j.hot,
      '45 C: thermal ok, the hottest sane zone read (dead zone and junk ignored), not busy', j.thermal);
    let b = await H.battle(); ok(b.status === 200 && JSON.stringify(b.body.result) === want, 'cool: a battle is fought (same result as the engine here)');

    setZones(zones(61000));
    j = await H.until(x => x.thermal && x.thermal.state === 'closed');
    ok(j.thermal.state === 'closed' && j.busy && j.hot && j.thermal.c === 61 && j.thermal.hottest === 'thermal_zone4' && j.thermal.closes === 1,
      '61 C on the CPU zone (battery zone still 38 C): closed - /health busy + hot', j.thermal);
    b = await H.battle(); ok(b.status === 503, 'closed: a battle is refused (503 - the server fights it elsewhere)');
    setZones(zones(58000)); await sleep(500); j = await H.health();
    ok(j.thermal.state === 'closed' && j.busy, '58 C (above the 55 C reopen line): still closed', j.thermal);

    setZones(zones(67000));
    j = await H.until(x => x.thermal && x.thermal.state === 'killed' && x.ready === 0);
    ok(j.thermal.state === 'killed' && j.thermal.kills === 1 && j.ready === 0 && j.busy, '67 C: killed - its battle workers stopped (ready 0)', { t: j.thermal, ready: j.ready });
    b = await H.battle(); ok(b.status === 503, 'killed: a battle is refused');

    setZones(zones(54000));
    j = await H.until(x => x.thermal && x.thermal.state === 'ok' && x.ready > 0, 60000);
    ok(j.thermal.state === 'ok' && j.ready > 0 && !j.busy && j.thermal.reopens === 1, '54 C: open again - the battle workers are back', { t: j.thermal, ready: j.ready });
    b = await H.battle(); ok(b.status === 200 && JSON.stringify(b.body.result) === want, 'cooled: battles are fought again (same result)');

    setZones(null);
    j = await H.until(x => x.thermal && x.thermal.state === 'no-sensor');
    ok(j.thermal.state === 'no-sensor' && j.busy && j.hot && j.thermal.readErrors > 0 && j.thermal.err, 'no readable sensor for 0.8 s: counted as hot (no-sensor, busy, the error shown)', j.thermal);
    b = await H.battle(); ok(b.status === 503, 'no sensor: a battle is refused');
    ok(/thermal ok -> closed/.test(H.log()) && /-> killed/.test(H.log()) && /-> no-sensor/.test(H.log()), 'every change is logged');
    H.close(); H = null;

    /* v1528b (the real S10, 13 Dec 2026: stuck 'killed' at 75 C): Qualcomm limits-management zones (type lmh-dcvs-00 / -01) always read
       75000 - thresholds, not temperatures. Skipped by type (default /^lmh/, /limit/, /trip/); the CPU zones at 40-41 C decide. */
    const s10 = [{ type: 'cpu-0-0-usr', v: '40000' }, { type: 'cpu-1-0-usr', v: '41000' }, { type: 'lmh-dcvs-00', v: '75000' }, { type: 'lmh-dcvs-01', v: '75000' },
      { type: 'pm8150b-ibat-limit', v: '80000' }, { type: 'cpu-trip-hot', v: '95000' }, '39000'];
    setZones(s10);
    H = await startHelper({ thermal: { closeC: 60, killC: 66, everyMs: 150, noSensorMs: 800 } });
    j = await H.until(x => x.thermal && x.thermal.c === 41);
    ok(j.thermal.state === 'ok' && j.thermal.c === 41 && j.thermal.hottest === 'thermal_zone1' && j.thermal.hottestType === 'cpu-1-0-usr' && j.thermal.zones === 3
      && j.thermal.ignored === 4 && ['lmh-dcvs-00', 'lmh-dcvs-01', 'pm8150b-ibat-limit', 'cpu-trip-hot'].every(t => j.thermal.ignoredTypes.includes(t)) && !j.busy && !j.hot && j.ready > 0,
      'S10 zones: lmh-dcvs-00/01 at 75 C (+ a limit and a trip zone) ignored by type, CPU zones at 40-41 C decide - ok, not busy, workers up', j.thermal);
    ok(Array.isArray(j.thermal.ignore) && j.thermal.ignore.join() === '^lmh,limit,trip' && j.thermal.ignoreRx === undefined, '/health shows the ignore patterns (default ^lmh, limit, trip), how many zones were skipped and which');
    b = await H.battle(); ok(b.status === 200 && JSON.stringify(b.body.result) === want, 'S10 zones: battles fought');
    H.close(); H = null;
    H = await startHelper({ thermal: { closeC: 60, killC: 66, everyMs: 150, noSensorMs: 800, ignore: [] } }, {}, true);
    j = await H.until(x => x.thermal && x.thermal.state === 'killed');
    ok(j.thermal.state === 'killed' && j.thermal.ignored === 0 && j.thermal.c === 95, 'CONTROL thermal.ignore [] (ignore nothing = the v1528 helper): the threshold zones count - killed at their 75-95 C', j.thermal);
    H.close(); H = null;
    H = await startHelper({ thermal: { closeC: 60, killC: 66, everyMs: 150, noSensorMs: 800, ignore: ['^lmh', '['] } }, {}, true);
    j = await H.until(x => x.thermal && x.thermal.state === 'killed');
    ok(j.thermal.ignore.join() === '^lmh' && j.thermal.ignored === 2 && j.thermal.c === 95 && j.thermal.hottestType === 'cpu-trip-hot', 'thermal.ignore replaces the default (only ^lmh here; a bad regex is dropped) - the trip zone counts again', j.thermal);
    H.close(); H = null;

    setZones(zones(84000));
    for (const [what, cfgExtra, env] of [['"thermal": false', { thermal: false }, {}], ['SIM_HELPER_THERMAL=0', { thermal: { closeC: 60 } }, { SIM_HELPER_THERMAL: '0' }]]) {
      H = await startHelper(cfgExtra, env); await sleep(600); j = await H.health();
      ok(j.thermal.on === false && j.thermal.state === 'off' && !j.busy && !j.hot, what + ': off - 84 C on the fake sensor changes nothing', j.thermal);
      b = await H.battle(); ok(b.status === 200, what + ': battles fought as before');
      H.close(); H = null; }
    if (process.platform !== 'android') { H = await startHelper({}, {}); await sleep(400); j = await H.health();
      ok(j.thermal.on === false, 'no thermal config off Android: off by default (on Android, Termux, it is on by default)'); H.close(); H = null; }
    console.log('PASS ' + pass + ' checks');
  } catch (e) { console.log('FAIL after ' + pass + ' checks: ' + (e && e.stack || e) + (H ? '\n' + H.log() : '')); process.exitCode = 1; }
  finally { if (H) H.close(); try { fs.rmSync(temp, { recursive: true, force: true }); } catch (e) {} }
})();
