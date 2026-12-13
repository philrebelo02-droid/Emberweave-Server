'use strict';
/* v1039 BATTLE HELPER (Phil 6 Oct 2026: "When the server is stressing - high war time - my computer comes to support it if its not
   busy"). Runs on a machine that is NOT a game server (Phil's PC) and fights battles for the game servers when their own battle
   workers are backed up. It holds no world and saves nothing: a battle in, its result out.

   - Same engine or nothing: it fights only for a server whose engine fingerprint (server/sim-host.js fingerprint()) equals its
     own checkout's - the PC's C:/Emberweave/game-live is reset to the deployed commit on every deploy. A mismatch answers 409.
   - Not busy: when the rest of the machine uses more than its busy limit, or it is already fighting its limit of battles, it
     answers 503 and the server fights the battle itself. The server never waits on the helper beyond a short timeout.
   - Shared key: every battle request carries x-helper-key; anything else answers 401.
   - When its checkout changes (a deploy), it exits; the launcher starts it again on the new engine.

   v1040 TWO MODES (Phil 6 Oct 2026: "if there is major war going on, like world tree day, my computer gives a little more than low
   priority help"):
     normal - the OS's lowest priority (Windows: Idle), `workers` battles at once (4), helps while the rest of the PC is under
              `busyCpu` (0.5);
     major  - one step up (Windows: Below Normal - everything at normal priority, Ember included, still comes first),
              `majorWorkers` battles at once (8), helps while the rest of the PC is under `majorBusyCpu` (0.8).
   A server asks for major (?war=major on its health check, war:"major" on a battle) during World Tree day or after a minute of
   unbroken strain; the helper stays major until `majorHoldMs` (90 s) after the last such ask, then drops back.
   Config: JSON file SIM_HELPER_CONFIG (default %LOCALAPPDATA%/Emberweave/sim-helper.json): {key, port=8890, host="0.0.0.0",
   workers=4, busyCpu=0.5, majorWorkers=8, majorBusyCpu=0.8, majorHoldMs=90000}. Start: node server/sim-helper.js

   v1041 THE CLUSTER HELPS ITSELF (Phil 6 Oct 2026: "When ever a server is using less than 30% of its cpu it allots up to 50% of its
   cpu to helping other server" / "node 1-3 will actually allot 100% of their cpu to help main" / "A strained server will never offer
   help to another strained server"). Extra config, for a helper running beside a game server (its CT):
     share      - fraction of the machine's CPUs it may use (0.5 shared, 1 dedicated); sets workers when workers is not given;
     serve      - "any" or a list of server ids ("1", "2", ...) it fights for; a request from another server answers 503;
     strainUrl  - its own game server's /internal/strain; while that server is strained it offers no help (503);
     nice       - OS priority (Linux nice: 0 dedicated, 10 shared so its own game server always wins);
     role       - a label shown on /health ("shared", "dedicated").
   A shared helper is busy when the rest of the machine (its own game server) uses more than busyCpu (0.5 since v1043 - Phil: "So then
   push it to 50%" / "Instead of 30"; was 0.3) or that server is strained (v1043: late in 3 of the last 5 seconds, or queuing). */
const http = require('http'), os = require('os'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), GAME = path.join(ROOT, 'emberweave-heroes.html');
const CFG_FILE = process.env.SIM_HELPER_CONFIG || path.join(process.env.LOCALAPPDATA || os.homedir(), 'Emberweave', 'sim-helper.json');
const cfg = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'));
if (typeof cfg.key !== 'string' || cfg.key.length < 24) { console.error('sim-helper: config needs a key of 24+ characters'); process.exit(2); }
const PORT = +cfg.port || 8890, HOST = cfg.host || '0.0.0.0', KEY = Buffer.from(cfg.key);
const cpus = os.cpus().length;
/* v1491 SIGN-IN HASHES (Phil 4 Dec 2026: "Increase the amount of players we can do if possible ... Less lag for players also"): a helper
   whose config has `hash` (a number of hashes at once, or true = all cores but one) also works out password hashes for its servers
   when their own hash slots are full - the same PBKDF2 (server/hash-wire.js), sealed both ways under its key, nothing kept or logged.
   No `hash` = no hashing (the default: a machine is only given passwords when its owner opts it in). Its own thread pool is sized
   for it here, before anything uses the pool. */
const HASH_WIRE = require('./hash-wire.js');
let HASH_SLOTS = cfg.hash === true ? Math.max(1, cpus - 1) : Math.max(0, Math.min(cpus, Math.floor(+cfg.hash || 0)));
if (HASH_SLOTS && !HASH_WIRE.selfTest()) { console.error('sim-helper: PBKDF2 self-test failed - no sign-in hashing on this machine'); HASH_SLOTS = 0; }
if (HASH_SLOTS && !process.env.UV_THREADPOOL_SIZE) process.env.UV_THREADPOOL_SIZE = String(Math.max(4, HASH_SLOTS + 2));
let hashInFlight = 0;
const hashStats = { hashes: 0, hashRefusedBusy: 0, hashBad: 0, hashErrors: 0, hashMsTotal: 0 };
const shareWorkers = cfg.share ? Math.max(1, Math.round(cpus * Math.min(1, +cfg.share))) : 0;
const basePriority = cfg.nice !== undefined ? +cfg.nice : os.constants.priority.PRIORITY_LOW;
const MODES = {
  normal: { workers: Math.max(1, Math.min(+cfg.workers || shareWorkers || 4, cpus)), busy: +cfg.busyCpu || 0.5, priority: basePriority },
  major: { workers: Math.max(1, Math.min(+cfg.majorWorkers || +cfg.workers || shareWorkers || 8, cpus)), busy: +cfg.majorBusyCpu || +cfg.busyCpu || 0.8,
    priority: cfg.nice !== undefined ? +cfg.nice : os.constants.priority.PRIORITY_BELOW_NORMAL },
};
let SERVE = Array.isArray(cfg.serve) ? cfg.serve.map(String) : 'any', ROLE = cfg.role || (cfg.share ? (cfg.share >= 1 ? 'dedicated' : 'shared') : 'pc');
const serves = from => SERVE === 'any' || (from !== undefined && from !== null && SERVE.includes(String(from)));
// v1041: a helper beside a game server asks that server whether it is strained; a strained server never offers help
let homeStrained = false, strainUrl = cfg.strainUrl || null;
setInterval(async () => { if (!strainUrl) return; try { const j = await (await fetch(strainUrl, { signal: AbortSignal.timeout(1500) })).json(); homeStrained = !!j.strained; }
  catch (e) { homeStrained = false; } }, 2000).unref();
const HOLD_MS = +cfg.majorHoldMs || 90000;
let mode = 'normal', majorUntil = 0;
function setMode(m) {
  if (m === mode) return; mode = m;
  try { os.setPriority(0, MODES[m].priority); } catch (e) { console.error('sim-helper: could not set priority: ' + e.message); }
  console.log('sim-helper: ' + m + ' mode (' + MODES[m].workers + ' battles at once, priority ' + os.getPriority(0) + ')');
}
function askMajor() { majorUntil = Date.now() + HOLD_MS; setMode('major'); }
setInterval(() => { if (mode === 'major' && Date.now() > majorUntil) setMode('normal'); }, 1000).unref();
try { os.setPriority(0, MODES.normal.priority); } catch (e) { console.error('sim-helper: could not set priority: ' + e.message); }
/* v1490 ONE SERVER OPEN (Phil 4 Dec 2026): a server's next neighbour opens on its own when the open one is full, so the helper beside
   a not-yet-open game server can no longer wait for someone to run helper_phase.sh. Config:
     openUrl  - its own game server's /api/front/status ({id, open}); whenOpen - the config it switches to once that server has opened
                (open >= its own id): {role:'shared', share, busyCpu, nice, serve, strainUrl}.
   Until then it is what its config says (a dedicated helper: all of the machine). The switch is one way, like the open mark. */
function goShared(why) {
  const w = cfg.whenOpen || {}; if (ROLE === 'shared') return;
  ROLE = w.role || 'shared'; SERVE = Array.isArray(w.serve) ? w.serve.map(String) : 'any';
  const n = Math.max(1, Math.round(cpus * Math.min(1, +w.share || 0.5)));
  for (const m of ['normal', 'major']) { MODES[m].workers = Math.min(MODES[m].workers, n); MODES[m].busy = +w.busyCpu || 0.5; MODES[m].priority = w.nice !== undefined ? +w.nice : 10; }
  strainUrl = w.strainUrl || strainUrl;
  try { os.setPriority(0, MODES[mode].priority); } catch (e) { console.error('sim-helper: could not set priority: ' + e.message); }
  console.log('sim-helper: ' + why + ' - now shared (' + MODES.normal.workers + ' battles at once, busy over ' + MODES.normal.busy + ', priority ' + MODES.normal.priority + ')');
}
if (cfg.openUrl && cfg.whenOpen) { const checkOpen = async () => { if (ROLE === 'shared') return;
    try { const j = await (await fetch(cfg.openUrl, { signal: AbortSignal.timeout(1500) })).json();
      if (j && j.ok && j.id !== undefined && j.id !== null && j.id !== '' && j.open !== undefined && j.open !== null && +j.open >= +j.id) goShared('server ' + j.id + ' is open (open ' + j.open + ')'); }
    catch (e) {} };
  checkOpen(); setInterval(checkOpen, 10000).unref(); }

const FP = require('./sim-host.js').fingerprint(GAME);
const POOL_SIZE = Math.max(MODES.normal.workers, MODES.major.workers);
const newPool = () => require('./sim-pool.js').create(GAME, { size: POOL_SIZE, maxSize: POOL_SIZE, queueMax: POOL_SIZE * 2, timeoutMs: 15000 });
let pool = newPool();   // v1528: replaced after a thermal kill, once the machine has cooled
const stats = { started: Date.now(), battles: 0, majorBattles: 0, byServer: {}, refusedBusy: 0, refusedBuild: 0, refusedKey: 0, errors: 0 };
let inFlight = 0;

// "busy" = the REST of the machine: total CPU in use minus this process's own share
let others = 0, lastCpu = null, lastOwn = process.cpuUsage();
function sampleCpu() {
  const c = os.cpus(); let idle = 0, total = 0; for (const x of c) { idle += x.times.idle; for (const k in x.times) total += x.times[k]; }
  const own = process.cpuUsage();
  if (lastCpu) { const dT = total - lastCpu.total, dI = idle - lastCpu.idle, dOwn = ((own.user - lastOwn.user) + (own.system - lastOwn.system)) / 1000;
    if (dT > 0) others = Math.max(0, Math.min(1, (dT - dI - dOwn) / dT)); }
  lastCpu = { total, idle }; lastOwn = own;
}
sampleCpu(); setInterval(sampleCpu, 2000).unref();
/* v1528 THERMAL GUARD (5-server drill 13 Dec 2026: the S10 phone helper heated 46 -> 66 C in 1-2.5 min of battles and peaked at 84 C; its
   60 C close / 66 C kill never fired). Why: the S10 runs THIS file, which had no thermal code at all (its /health had no temperature in it),
   and the guard it does have - the rest of the machine's CPU (`others`) - is blind on Android: os.cpus() gives no CPU times there (the
   phone reported others 0 in every sample, and limit 1 / size 1 on an 8-core phone because os.cpus() is empty). Now the helper reads its
   own temperatures:
     - every sensor under /sys/class/thermal (thermal_zoneN/temp) and /sys/class/hwmon (tempN_input) - millidegrees or degrees - and
       takes the HOTTEST (one cool battery/skin zone never hides a hot CPU); values outside -30..150 C (a dead sensor) are ignored;
     - at closeC (60) it takes no battle and no sign-in hash (503, /health busy + hot, so the servers leave it alone) until it is back
       down to reopenC (55);
     - at killC (66) it also stops its battle workers at once (a battle in progress answers 503 - the server fights it elsewhere) and
       starts them again once cooled to reopenC;
     - no readable sensor for noSensorMs (10 s) counts as hot ('no-sensor', logged, on /health): a guard that cannot read never lets
       the machine run unguarded.
   On by default on Android (Termux: process.platform 'android'); elsewhere when the config has `thermal` (true or {closeC, killC,
   reopenC, everyMs, noSensorMs, dirs}). Off: "thermal": false in the config or SIM_HELPER_THERMAL=0 (=1 forces it on).
   SIM_HELPER_THERMAL_DIR = one folder laid out like /sys/class/thermal (the test's fake sensors).
   v1528b (the real S10, 13 Dec 2026: stuck 'killed' at 75 C): two zones of type lmh-dcvs-00 / lmh-dcvs-01 always read 75000 - Qualcomm
   limits-management THRESHOLDS, not temperatures (the CPU zones read 39-45 C idle). A zone whose `type` file matches an ignore pattern is
   skipped (an hwmon reading by its tempN_label or chip name): default /^lmh/i, /limit/i, /trip/i; the config's thermal.ignore (array of
   regex strings) replaces the default ([] = ignore nothing). /health thermal: hottest + hottestType, ignored (count), ignoredTypes. */
const THERMAL_IGNORE_DEFAULT = ['^lmh', 'limit', 'trip'];
const THERMAL = (() => { const c = cfg.thermal, env = process.env.SIM_HELPER_THERMAL, o = c && typeof c === 'object' ? c : {};
  const ignore = (Array.isArray(o.ignore) ? o.ignore : THERMAL_IGNORE_DEFAULT).map(String).filter(x => { try { new RegExp(x, 'i'); return true; } catch (e) { return false; } });
  const on = env === '0' ? false : env === '1' ? true : c === false ? false : (c !== undefined && c !== null) ? true : process.platform === 'android';
  const closeC = +o.closeC || 60, killC = +o.killC || 66;
  return { on, closeC, killC, reopenC: +o.reopenC || closeC - 5, everyMs: +o.everyMs || 2000, noSensorMs: +o.noSensorMs || 10000,
    dirs: Array.isArray(o.dirs) && o.dirs.length ? o.dirs.map(String) : process.env.SIM_HELPER_THERMAL_DIR ? [process.env.SIM_HELPER_THERMAL_DIR] : ['/sys/class/thermal', '/sys/class/hwmon'],
    ignore, ignoreRx: ignore.map(x => new RegExp(x, 'i')), ignored: 0, ignoredTypes: [],
    state: on ? 'ok' : 'off', c: null, hottest: null, hottestType: null, zones: 0, readAt: 0, lastReadOkAt: Date.now(), closes: 0, kills: 0, reopens: 0, readErrors: 0, err: null }; })();
function thermalRead() {   // -> {c, hottest, hottestType, zones, ignored, ignoredTypes, err}: the hottest sane reading of every sensor found
  let best = null, where = null, whereType = null, n = 0, err = null, ignored = 0; const ignoredTypes = [];
  const typeOf = file => { try { return fs.readFileSync(file, 'utf8').trim(); } catch (e) { return ''; } };
  const skip = t => { if (!t || !THERMAL.ignoreRx.some(rx => rx.test(t))) return false;
    ignored++; if (ignoredTypes.length < 8 && !ignoredTypes.includes(t)) ignoredTypes.push(t); return true; };
  const take = (file, label, type) => { let v; try { v = parseFloat(fs.readFileSync(file, 'utf8')); } catch (e) { err = err || (label + ': ' + e.code); return; }
    if (!Number.isFinite(v)) return; const c = Math.abs(v) >= 1000 ? v / 1000 : v; if (!(c > -30 && c < 150)) return;
    n++; if (best === null || c > best) { best = c; where = label; whereType = type || null; } };
  for (const dir of THERMAL.dirs) { let names; try { names = fs.readdirSync(dir); } catch (e) { err = err || (dir + ': ' + e.code); continue; }
    for (const name of names) {
      if (/^thermal_zone\d+$/.test(name)) { const t = typeOf(path.join(dir, name, 'type')); if (!skip(t)) take(path.join(dir, name, 'temp'), name, t); }
      else if (/^hwmon\d+$/.test(name)) { let fsn = []; try { fsn = fs.readdirSync(path.join(dir, name)); } catch (e) { continue; }
        const chip = typeOf(path.join(dir, name, 'name'));
        for (const f of fsn) if (/^temp\d+_input$/.test(f)) { const lab = typeOf(path.join(dir, name, f.replace(/_input$/, '_label')));
          if (!skip(lab) && !skip(chip)) take(path.join(dir, name, f), name + '/' + f, lab || chip); } } } }
  return { c: best, hottest: where, hottestType: whereType, zones: n, ignored, ignoredTypes, err }; }
function thermalTick() {
  if (!THERMAL.on) return; const now = Date.now(), r = thermalRead(), T = THERMAL; T.readAt = now; T.zones = r.zones; T.ignored = r.ignored; T.ignoredTypes = r.ignoredTypes; T.err = r.err;
  let c = r.c; if (c === null) { T.readErrors++; c = now - T.lastReadOkAt >= T.noSensorMs ? Infinity : null; } else { T.lastReadOkAt = now; T.c = +c.toFixed(1); T.hottest = r.hottest; T.hottestType = r.hottestType; }
  const was = T.state;
  if (c === Infinity) { if (was === 'ok') T.closes++; T.state = 'no-sensor'; }
  else if (c !== null && c >= T.killC) { if (was !== 'killed') { T.kills++; try { pool.close(); } catch (e) {} } T.state = 'killed'; }
  else if (c !== null && c >= T.closeC) { if (was === 'ok') { T.closes++; T.state = 'closed'; } else if (was === 'no-sensor') T.state = 'closed'; }
  else if (c !== null && c <= T.reopenC && was !== 'ok') { if (was === 'killed') pool = newPool(); T.reopens++; T.state = 'ok'; }
  else if (c !== null && was === 'no-sensor') T.state = 'closed';   // readable again, between reopen and close: still closed until cooled
  if (T.state !== was) console.log('sim-helper: thermal ' + was + ' -> ' + T.state + ' (' + (T.c === null ? 'no reading' : T.c + ' C at ' + T.hottest) + (r.err ? ', ' + r.err : '') + ')'); }
const thermalHot = () => THERMAL.on && THERMAL.state !== 'ok';
if (THERMAL.on) { thermalTick(); setInterval(thermalTick, THERMAL.everyMs).unref(); }
const busy = () => homeStrained || thermalHot() || others > MODES[mode].busy || inFlight >= MODES[mode].workers;

// a deploy changed the checkout -> exit; the launcher restarts on the new engine
setInterval(() => { try { if (require('./sim-host.js').fingerprint(GAME) !== FP) { console.log('sim-helper: engine changed on disk - restarting'); process.exit(0); } } catch (e) {} }, 60000).unref();

function keyOk(req) { const k = Buffer.from(String(req.headers['x-helper-key'] || '')); return k.length === KEY.length && crypto.timingSafeEqual(k, KEY); }
function reply(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(b) }); res.end(b); }
/* v1491: a sign-in hash. 503 = not now (the server hashes it itself): hashing off, another server's, this machine busy (its own game
   server strained or the rest of the machine over its busy limit) or every hash slot taken. The answer names the job it answers. */
const hashBusy = () => homeStrained || thermalHot() || others > MODES[mode].busy || hashInFlight >= HASH_SLOTS;
function hashRoute(req, res) {
  if (!HASH_SLOTS) { req.resume(); return reply(res, 404, { error: 'not found' }); }
  if (!keyOk(req)) { stats.refusedKey++; req.resume(); return reply(res, 401, { error: 'key' }); }
  let body = '', size = 0;
  req.on('data', d => { size += d.length; if (size > 64 * 1024) { req.destroy(); return; } body += d; });
  req.on('end', () => {
    let msg, job; try { msg = JSON.parse(body); } catch (e) { return reply(res, 400, { error: 'json' }); }
    if (!serves(msg.from)) return reply(res, 503, { busy: true, serves: SERVE });
    if (hashBusy()) { hashStats.hashRefusedBusy++; return reply(res, 503, { busy: true }); }
    try { job = HASH_WIRE.open(cfg.key, 'job', msg.sealed); } catch (e) { hashStats.hashBad++; return reply(res, 400, { error: 'sealed' }); }
    if (!HASH_WIRE.jobOk(job)) { hashStats.hashBad++; return reply(res, 400, { error: 'job' }); }
    hashInFlight++; const t0 = Date.now();
    HASH_WIRE.pbkdf2Job(job.pass, job.salt, job.iters, (e, key) => { hashInFlight--;
      if (e) { hashStats.hashErrors++; return reply(res, 503, { busy: true }); }
      hashStats.hashes++; hashStats.hashMsTotal += Date.now() - t0;
      reply(res, 200, { sealed: HASH_WIRE.seal(cfg.key, 'ans', { n: job.n, hash: key.toString('hex') }) }); });
  });
}
const METHODS = new Set(['auto', 'campaign', 'raid', 'replay', 'worldtree', 'line']);   // v1129: World Tree and Skyfall fights (sim-worker.js)

const server = http.createServer((req, res) => {
  const [route, query] = String(req.url || '').split('?');
  if (req.method === 'GET' && route === '/health') {
    if (/(^|&)war=major(&|$)/.test(query || '') && ROLE === 'pc') askMajor();   // major mode is the PC's (v1040); cluster roles are fixed
    return reply(res, 200, { ok: true, fp: FP, role: ROLE, serves: SERVE, mode, priority: os.getPriority(0), limit: MODES[mode].workers, busy: busy(),
      homeStrained, hot: thermalHot(), thermal: { ...THERMAL, dirs: undefined, ignoreRx: undefined }, others: +others.toFixed(2), ready: pool.stats.ready, size: POOL_SIZE, inFlight, ...stats,
      hash: HASH_SLOTS, hashInFlight, hashBusy: hashBusy(), ...hashStats });   // v1491
  }
  if (req.method === 'POST' && route === '/hash') return hashRoute(req, res);   // v1491
  if (req.method !== 'POST' || route !== '/battle') return reply(res, 404, { error: 'not found' });
  if (!keyOk(req)) { stats.refusedKey++; req.resume(); return reply(res, 401, { error: 'key' }); }
  let body = '', size = 0;
  req.on('data', d => { size += d.length; if (size > 4 * 1024 * 1024) { req.destroy(); return; } body += d; });
  req.on('end', () => {
    let msg; try { msg = JSON.parse(body); } catch (e) { return reply(res, 400, { error: 'json' }); }
    if (msg.fp !== FP) { stats.refusedBuild++; return reply(res, 409, { error: 'different build', fp: FP }); }
    if (!METHODS.has(msg.method) || !Array.isArray(msg.args)) return reply(res, 400, { error: 'method' });
    if (!serves(msg.from)) { stats.refusedOther = (stats.refusedOther || 0) + 1; return reply(res, 503, { busy: true, serves: SERVE }); }
    if (msg.war === 'major' && ROLE === 'pc') askMajor();
    if (busy()) { stats.refusedBusy++; return reply(res, 503, { busy: true }); }
    inFlight++; const wasMajor = mode === 'major';
    const who = msg.from ? 'server ' + String(msg.from).slice(0, 8) : 'unnamed';   // v1043: battles fought per server (Phil: "My computer helped server 3 howmuch?")
    pool.run(msg.method, msg.args).then(result => { stats.battles++; if (wasMajor) stats.majorBattles++; stats.byServer[who] = (stats.byServer[who] || 0) + 1; reply(res, 200, { result }); },
      e => { stats.errors++; reply(res, 503, { busy: true, error: e.message }); }).finally(() => { inFlight--; });
  });
});
server.listen(PORT, HOST, () => console.log('sim-helper (' + ROLE + ', serves ' + (SERVE === 'any' ? 'any server' : 'server ' + SERVE.join('+')) + '): ' + POOL_SIZE
  + ' battle workers (normal ' + MODES.normal.workers + ' at once, priority ' + MODES.normal.priority + '; major ' + MODES.major.workers + ') on ' + HOST + ':' + PORT
  + ', engine ' + FP.slice(0, 12) + (HASH_SLOTS ? ', ' + HASH_SLOTS + ' sign-in hashes at once' : '')));
