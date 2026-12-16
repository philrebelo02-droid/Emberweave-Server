'use strict';
// v1040 major war mode (Phil 6 Oct 2026: "if there is major war going on, like world tree day, my computer gives a little more than
// low priority help"). A real server/sim-helper.js process:
// - normal mode = lowest priority, `workers` battles at once; a major ask -> below-normal priority, `majorWorkers` at once; it drops
//   back `majorHoldMs` after the last ask;
// - a battle pool asks for major when its server says so (warLevel) and after a stretch of unbroken strain, not otherwise;
// - a REAL game server on World Tree day (calendar in its 24 h event phase) puts the helper in major mode; the same server on an
//   ordinary day leaves it normal.
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..'), GAME = path.join(root, 'emberweave-heroes.html');
const HOST = require(path.join(root, 'server/sim-host.js')), POOL = require(path.join(root, 'server/sim-pool.js'));
const BATTLES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/battles_1039.json'), 'utf8'));
const P = os.constants.priority;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok  ' + m); };
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
const KEY = 'test-helper-key-' + 'z'.repeat(16), kids = [];
async function startHelper(extra) {
  const port = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-helper-')), cfg = path.join(dir, 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify(Object.assign({ key: KEY, port, host: '127.0.0.1', workers: 2, majorWorkers: 6, busyCpu: 5, majorBusyCpu: 5, majorHoldMs: 2000 }, extra || {})));
  const child = spawn(process.execPath, [path.join(root, 'server/sim-helper.js')], { env: { ...process.env, SIM_HELPER_CONFIG: cfg }, stdio: 'ignore', windowsHide: true });
  kids.push(child); const url = 'http://127.0.0.1:' + port;
  for (const _t0 = Date.now(); Date.now() - _t0 < 60000; ) { try { const j = await (await fetch(url + '/health')).json(); if (j.ready > 0) return { url, child }; } catch (e) {} await sleep(200); }   /* 11 Nov: a 60 s deadline, not an iteration count (was 150 tries) */
  throw Error('helper did not start');
}
const health = async (url, q) => (await fetch(url + '/health' + (q || ''))).json();
async function waitFor(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { const v = await fn(); if (v) return v; await sleep(250); } return null; }
async function burst(url, fp, n, war) {
  return Promise.all(BATTLES.slice(0, n).map(b => fetch(url + '/battle', { method: 'POST', headers: { 'x-helper-key': KEY },
    body: JSON.stringify({ fp, method: 'auto', args: [b.snaps, b.foe, b.seed], war }) }).then(r => r.status)));
}
(async () => {
  try {
    const FP = HOST.fingerprint(GAME), H = await startHelper();
    for (let i = 0; i < 60 && (await health(H.url)).ready < 6; i++) await sleep(250);

    const h0 = await health(H.url);
    ok(h0.mode === 'normal' && h0.priority === P.PRIORITY_LOW && h0.limit === 2, 'normal mode: lowest priority (' + h0.priority + '), 2 battles at once');
    const sN = await burst(H.url, FP, 6);
    ok(sN.filter(s => s === 200).length >= 1 && sN.filter(s => s === 503).length >= 1, 'normal mode: 6 at once -> ' + sN.filter(s => s === 200).length + ' fought, ' + sN.filter(s => s === 503).length + ' handed back (busy)');

    const h1 = await health(H.url, '?war=major');
    /* v1368 (flakes, 11 Nov run 010033: "major ask: priority kept (19), 6 battles at once" failed on one CT): sim-helper.js caps a mode's battles
       at the machine's CPU count (Math.min(majorWorkers, cpus)); a CT with fewer than 6 CPUs gives fewer. The test expects what the helper
       is told to give on THIS machine - still more than normal mode's 2 whenever the machine has more than 2 CPUs. */
    const MAJOR = Math.min(6, os.cpus().length);
    /* v1357 (flakes): the cluster runs jobs at nice 19 as an unprivileged user, and Linux never lets such a process raise its priority again */
    const CAN_RAISE = process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0);
    ok(h1.mode === 'major' && h1.limit === MAJOR && (MAJOR <= 2 || h1.limit > h0.limit) && (CAN_RAISE ? h1.priority === P.PRIORITY_BELOW_NORMAL : h1.priority >= P.PRIORITY_BELOW_NORMAL), 'major ask: ' + (CAN_RAISE ? 'below-normal priority' : 'priority kept (this user cannot raise it)') + ' (' + h1.priority + '), ' + h1.limit + ' battles at once (mode ' + h1.mode + ', ' + os.cpus().length + ' CPUs: expected ' + MAJOR + ')');
    const sM = await burst(H.url, FP, MAJOR, 'major');
    ok(sM.every(s => s === 200), 'major mode: ' + MAJOR + ' at once -> all ' + MAJOR + ' fought');
    const back = await waitFor(async () => { const h = await health(H.url); return h.mode === 'normal' && h.priority === P.PRIORITY_LOW ? h : null; }, 6000);
    ok(!!back, 'no further asks: back to normal and lowest priority after the hold');

    // a pool asks for major only when told (warLevel) or after unbroken strain
    const A = POOL.create(GAME, { size: 1, helpers: [{ url: H.url, key: KEY }], fp: FP, warLevel: () => 'major' });
    const okA = await waitFor(async () => A.stats.helper.major === true && (await health(H.url)).mode === 'major');
    ok(!!okA, 'pool told "major" (World Tree day): its health checks put the helper in major mode');
    A.close(); await waitFor(async () => (await health(H.url)).mode === 'normal', 8000);
    const Q = POOL.create(GAME, { size: 1, helpers: [{ url: H.url, key: KEY }], fp: FP, warLevel: () => null, stressLagMs: 1e9 });
    await sleep(6500);
    ok(Q.stats.helper.major === false && (await health(H.url)).mode === 'normal', 'pool on an ordinary day without strain: the helper stays normal');
    Q.close();
    const S = POOL.create(GAME, { size: 1, helpers: [{ url: H.url, key: KEY }], fp: FP, stressLagMs: 0.000001, majorAfterMs: 1500 });
    const okS = await waitFor(async () => S.stats.helper.major === true && (await health(H.url)).mode === 'major');
    ok(!!okS, 'unbroken strain for majorAfterMs: the pool asks for major on its own');
    S.close();

    // a real game server on World Tree day vs an ordinary day
    async function serverRun(firstEventAt) {
      const G = await startHelper({ majorHoldMs: 60000 }), port = await freePort(), base = 'http://127.0.0.1:' + port;
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-majorwar-'));
      const env = { ...process.env, PORT: String(port), DB_FILE: path.join(temp, 'db.json'), NODE_ENV: 'test', SIM_WORKERS: '1', SIM_HELPERS: G.url, SIM_HELPER_KEY: KEY, SERVER_SECRET: 'major-war-test' };
      if (firstEventAt) env.WORLD_TREE_FIRST_EVENT_AT = new Date(firstEventAt).toISOString(); else delete env.WORLD_TREE_FIRST_EVENT_AT;
      const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true }); kids.push(srv);
      for (const _t0 = Date.now(); Date.now() - _t0 < 60000 && !(srv && srv.exitCode !== null); ) { try { if ((await fetch(base + '/health')).ok) break; } catch (e) {} await sleep(100); }   /* 11 Nov: a 60 s deadline, not an iteration count (was 200 tries) */
      const cal = await (await fetch(base + '/api/world-tree/status')).json();
      const h = await waitFor(async () => { const x = await health(G.url); return x.mode === 'major' ? x : null; }, 12000) || await health(G.url);
      srv.kill(); G.child.kill(); await (async(c)=>{ for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await new Promise(r=>setTimeout(r,50)); } if(c.exitCode===null&&c.signalCode===null) throw new Error('server pid '+c.pid+' did not exit within 20 s (SIGKILL sent at 10 s) - stopping the test here, no DB edit or restart'); })(srv); await (async(c)=>{ for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await new Promise(r=>setTimeout(r,50)); } if(c.exitCode===null&&c.signalCode===null) throw new Error('server pid '+c.pid+' did not exit within 20 s (SIGKILL sent at 10 s) - stopping the test here, no DB edit or restart'); })(G.child); return { cal, h };   /* 11 Nov: until it has exited (the port is free); 12 Nov: throws if it never does */
    }
    const day = await serverRun(Date.now() - 3600000);
    // v1105 (10 Oct 2026, Phil: "Have to restart sims"): only a World Tree that is SWITCHED ON is a major war - its event window alone
    // held Phil's PC in major mode (which suspends every simulation) for 24 h on S2/S4 with the Tree off. The Tree is off in this build
    // (server/world-tree-sites.js enabled:false), so its event day must leave the helper in normal mode.
    // v1546 (Phil 16 Dec 2026: "All reward pay outs for events should be switched on"): the World Tree now runs on the live sieges and its
    // sites read enabled during the event, so World Tree day is a major war again (Phil 6 Oct). Read from a real event-phase calendar.
    const treeOn = (await (async () => { try { const CYC = require(path.join(root, 'assets', 'ui', 'world-tree-cycle.js')), t = Date.now(), f = t - 3600000;
      return require(path.join(root, 'server', 'world-tree-sites.js')).snapshot({ configured: true, serverNow: t, firstEventAt: f, ...CYC.phase(f, t) }).enabled === true; } catch (e) { return false; } })());
    ok(day.cal.phase === 'event' && day.h.mode === (treeOn ? 'major' : 'normal'), 'real server on World Tree day (calendar phase ' + day.cal.phase + ', World Tree ' + (treeOn ? 'on' : 'off') + '): helper ' + (treeOn ? 'in major mode' : 'stays normal (v1105)'));
    const plain = await serverRun(null);
    ok(plain.cal.configured === false && plain.h.mode === 'normal', 'same server on an ordinary day (no World Tree calendar): helper stays normal');

    console.log('PASS ' + pass + ' checks');
  } catch (e) { console.log('FAIL after ' + pass + ' checks: ' + (e.stack || e.message)); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill(); } catch (e) {} } for (const k of kids) await (async(c)=>{ for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await new Promise(r=>setTimeout(r,50)); } if(c.exitCode===null&&c.signalCode===null) throw new Error('server pid '+c.pid+' did not exit within 20 s (SIGKILL sent at 10 s) - stopping the test here, no DB edit or restart'); })(k); process.exit(); }   /* 11 Nov: until it has exited (the port is free); 12 Nov: throws if it never does */
})();
