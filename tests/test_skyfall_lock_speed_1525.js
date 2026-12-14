'use strict';
/* v1525 SKYFALL AT SCALE (Skyfall load test 11 Dec 2026, build bf4d5eb96, 16 guilds x 65 members: the 18:00 lock froze the game - every
   route timed out - and in the live round saving the tournament took ~0.4 s of game thread per save and wrote the whole war each march).
   A 16 x 65 Skyfall on a fixture server (journal store), run twice from the SAME world:
     OFF = SKY_LOCK_SLICE=0 SKY_DEEP_SAVE=0 SKY_VIEW_CACHE=0 (v1524 behaviour), ON = the defaults.
   Each run: the Monday lock, then the 18:00 lock, while a pinger hits /health every 20 ms (the longest wait = the longest game-thread
   stall); then MARCHES real marches; the save log bytes per march (save-stats store.bytes.journal) and the deep piece bytes are read.
   Checks: ON's longest stall at each lock is well under OFF's and under 1 s; ON writes far fewer bytes per march; ON's boards after the
   lock are the SAME as OFF's (every tower's lines, power and health, the no-shows); ON's tournament reloads exactly after a restart.
   Prints the measured numbers (MEASURED lines) for the notes. */
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
/* every /api/guild-war call from one address shares the server's limit of 30 per 30 s ('gwar'): the whole test runs from one
   address, so it keeps under 28 per 30.5 s (a refused call would read as a missing march or an empty board) */
{ const _fetch = globalThis.fetch, hits = [];
  globalThis.fetch = async (url, opt) => { if (String(url).includes('/api/guild-war')) { for (;;) { const now = Date.now(); while (hits.length && now - hits[0] > 30500) hits.shift();
        if (hits.length < 28) { hits.push(now); break; } await new Promise(r => setTimeout(r, hits[0] + 30600 - now)); } }
    return _fetch(url, opt); };
  globalThis.gwIdle = async () => { const w = hits.length ? hits[hits.length - 1] + 30600 - Date.now() : 0; if (w > 0) await new Promise(r => setTimeout(r, w)); }; }
const root = path.join(__dirname, '..');
const GUILDS = +(process.env.SKY_TEST_GUILDS || 16), MEMBERS = +(process.env.SKY_TEST_MEMBERS || 65), HEROES_OWNED = 25, MARCHES = 12;
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok   ' + m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const LIVE = new Set(), T0 = Date.now(), step = m => console.log('  .. ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s  ' + m);
setTimeout(() => { console.log('FAIL watchdog: still running after 40 min (the last step above is where it stood)'); process.exit(1); }, 40 * 60000).unref();
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }

function fixture(dir, extraEnv) {
  const f = { dir, db: path.join(dir, 'db.json'), child: null, base: null, log: '' };
  f.req = async (method, route, data, token) => { for (let i = 0; ; i++) {   // a busy answer (503) is asked again, as the client does (same body, same requestId)
    const r = await fetch(f.base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    const j = await r.json().catch(() => ({ error: 'no JSON (' + r.status + ')' })); if (r.status !== 503 || i >= 300) { if (r.status >= 500) console.log('  .. ' + method + ' ' + route + ' -> ' + r.status + ' ' + JSON.stringify(j).slice(0, 200)); return j; }
    f.busy = (f.busy | 0) + 1; await sleep(Math.min(2000, (j && j.retryAfterMs) || 500)); } };
  f.start = async (adminId, env) => { LIVE.add(f); const n = await freePort(); f.base = 'http://127.0.0.1:' + n;
    f.child = spawn(process.execPath, ['--max-old-space-size=6144', 'server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(n), DB_FILE: f.db, ADMIN_IDS: adminId || '', NODE_ENV: 'test',
      REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', DATABASE_URL: '', ...(extraEnv || {}), ...(env || {}) } });
    f.child.stderr.on('data', d => { f.log = (f.log + d).slice(-4000); });
    for (const t0 = Date.now(); Date.now() - t0 < 180000;) { if (f.child.exitCode !== null) throw Error('fixture server exited: ' + f.log);
      try { if ((await fetch(f.base + '/health')).ok) return; } catch (_) {} await sleep(150); }
    throw Error('fixture server not ready: ' + f.log); };
  f.stop = async () => { if (!f.child) return; const c = f.child; f.child = null; const gone = () => c.exitCode !== null || c.signalCode !== null;
    const ex = new Promise(r => { if (gone()) r(); else c.once('exit', r); }); c.kill(); await Promise.race([ex, sleep(60000)]); if (!gone()) { try { c.kill('SIGKILL'); } catch (_) {} await ex; } };
  return f;
}
/* the longest gap the game thread leaves a /health ping waiting, while fn runs.
   v1529 (the LOAD bell read 600 ms on some runs and 1200 ms on others of the SAME commit - 1610da65 1201 then 600, 2376a0d9 1201 then 600):
   the pinger shared fetch's connection pool with the test's own calls, so a ping now and then went out on a NEW connection, and under the
   SKY_TEST_BUSY_MS spin a new connection needs two loop turns (the accept in one, the request in the next) = 2 x BUSY, a cost of the
   test's socket, not of the game thread. The pinger now keeps ONE warm keep-alive socket of its own (opened before fn), so every ping
   measures the game thread's turns; reused=false pings are counted (newSock) so a reconnect can never hide in the number. */
const http = require('node:http');
async function stallDuring(f, fn) {
  let stop = false, max = 0, n = 0, newSock = 0, maxNew = false;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1, keepAliveMsecs: 1000 });
  const ping = () => new Promise(res => { const t0 = Date.now(); const rq = http.get(f.base + '/health', { agent }, r => { r.resume(); r.on('end', () => res({ ms: Date.now() - t0, reused: !!rq.reusedSocket })); r.on('error', () => res({ ms: Date.now() - t0, reused: !!rq.reusedSocket })); });
    rq.on('error', () => res({ ms: Date.now() - t0, reused: false })); rq.setTimeout(120000, () => rq.destroy()); });
  await ping();   // open the socket before fn starts
  const pinger = (async () => { while (!stop) { const p = await ping(); if (!p.reused) newSock++; if (p.ms > max) { max = p.ms; maxNew = !p.reused; } n++; await sleep(20); } })();
  try { await fn(); } finally { stop = true; await pinger; agent.destroy(); }
  return { max, n, newSock, maxNew };
}
/* v1526c: the kernel's accept-queue overflows (Linux, /proc/net/netstat TcpExt ListenOverflows) - a dropped handshake is resent after 1+2+4+8 s */
function listenOverflows() { try { const L = fs.readFileSync('/proc/net/netstat', 'utf8').split('\n').filter(l => l.startsWith('TcpExt:')); const k = L[0].split(/\s+/), v = L[1].split(/\s+/); return +v[k.indexOf('ListenOverflows')]; } catch (_) { return null; } }
/* every kernel TCP counter (Linux /proc/net/netstat + /proc/net/snmp), to see what changed while a request was held */
function tcpCounters() { const o = {}; for (const fn of ['/proc/net/netstat', '/proc/net/snmp']) { try { const L = fs.readFileSync(fn, 'utf8').split('\n'); for (let i = 0; i + 1 < L.length; i += 2) { const k = L[i].split(/\s+/), v = L[i + 1].split(/\s+/); if (!/^(TcpExt|Tcp|IpExt|Ip):$/.test(k[0])) continue; for (let j = 1; j < k.length; j++) o[k[0] + k[j]] = +v[j]; } } catch (_) {} } return o; }
const tcpDelta = (a, b) => { const d = {}; for (const k of Object.keys(b)) if (/^(TcpExt|Tcp|IpExt|Ip):/.test(k) && !/CurrEstab|InOctets|OutOctets|InPkts|OutPkts|InReceives|InDelivers|OutRequests|InSegs|OutSegs|NoECTPkts|TCPHPHits|TCPPureAcks|TCPHPAcks|DelayedACKs|TCPRcvCoalesce|TCPOrigDataSent|TCPAutoCorking|TCPDelivered|TCPAckCompressed|TCPBacklogCoalesce/.test(k) && b[k] - (a[k] | 0)) d[k] = b[k] - (a[k] | 0); return d; };
async function waitFor(what, fn, ms) { for (const t0 = Date.now(); Date.now() - t0 < ms;) { const v = await fn(); if (v) return v; await sleep(300); } throw Error('timed out waiting for ' + what); }
const boardKey = m => { const sides = [m.you, m.foe].filter(Boolean).map(s => ({ name: s.name, missed: [s.missedMembers, s.missedLines],
  towers: s.citadels.map(c => c.defenders.map(d => [d.name, d.line, d.power, d.hpPct, d.alive, d.heroes.join(',')].join('/')).sort()) })).sort((a, b) => a.name < b.name ? -1 : 1);
  return JSON.stringify(sides); };

(async () => {
  const HEROES = Object.keys(require(path.join(root, 'server', 'sim.js')).HERO_BASE).slice(0, HEROES_OWNED);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-sky1525-')), live = [];
  const out = { };
  try {
    /* ---- 1. the world: two real accounts per side of the first match, the rest cloned ---- */
    const F0 = fixture(path.join(tmp, 'build')); fs.mkdirSync(F0.dir); step('building the world');
    await F0.start('');
    const dev = await F0.req('POST', '/api/register', { name: 'skyDev25', pass: 'password1' });
    await F0.stop(); await F0.start(dev.profile.id);
    const real = [];
    for (let i = 0; i < 2; i++) { const u = await F0.req('POST', '/api/register', { name: 'skyReal25' + i, pass: 'password1' }); assert.ok(u.token, JSON.stringify(u));
      const g = await F0.req('POST', '/api/admin/led-grant', { userId: u.profile.id, unlock: HEROES, heroKeys: HEROES, heroXp: 300000, px: 900000 }, dev.token); assert.equal(g.ok, true, JSON.stringify(g));
      const gu = await F0.req('POST', '/api/guild/create', { name: 'Sky Real ' + i }, u.token); assert.ok(gu.guild && gu.guild.id, JSON.stringify(gu));
      real.push({ id: u.profile.id, token: u.token, gid: gu.guild.id }); }
    const st0 = await F0.req('GET', '/api/guild-war/status', null, real[0].token), now = Date.now();
    let opening = st0.tournament.registrationOpensAt; if (now >= st0.tournament.registrationLocksAt) opening = st0.tournament.nextRegistrationOpensAt || opening + 14 * 86400000;
    assert.equal((await F0.req('POST', '/api/guild-war/debug-warp', { offsetMs: Math.max(now, opening + 60000) - Date.now() }, dev.token)).state, 'registration');
    for (const r of real) assert.equal((await F0.req('POST', '/api/guild-war/place', { lane: 0 }, r.token)).ok, true);
    await sleep(600); await F0.stop();
    { const db = JSON.parse(fs.readFileSync(F0.db, 'utf8')), proto = db.users[real[0].id], t = db.tournaments.current;
      const gids = real.map(r => r.gid);
      for (let g = 2; g < GUILDS; g++) { const id = 'skyg' + g; db.guilds[id] = Object.assign(JSON.parse(JSON.stringify(db.guilds[real[0].gid])), { id, name: 'Sky G' + g, leader: null, members: [] }); gids.push(id); }
      let k = 0;
      for (const gid of gids) { const g = db.guilds[gid];
        while (g.members.length < MEMBERS) { const id = 'skyc' + (k++), u = JSON.parse(JSON.stringify(proto)); u.id = id; u.name = 'Sc' + k; u.login = 'sc' + k; delete u.gid; delete u.email;
          u.guildId = gid; u.skyLane = (k * 7) % 5; if (k % 13 === 0) delete u.skyLane;   // a few never pick a tower: no-shows
          db.users[id] = u; db.byName[u.name.toLowerCase()] = id; g.members.push(id); if (!g.leader) g.leader = id; } }
      t.entrants = gids.map((gid, i) => ({ guildId: gid, name: db.guilds[gid].name, banner: db.guilds[gid].banner || null, registeredAt: 1000 + i, lines: [], powerPool: 0, seedPool: 0, indicative: true }));   // as /register leaves it; the Monday lock recomputes every guild
      fs.writeFileSync(F0.db, JSON.stringify(db)); }
    step('world written; starting the OFF / ON runs');
    ok(true, 'world built: ' + GUILDS + ' guilds x ' + MEMBERS + ' members, ' + HEROES_OWNED + ' heroes each (' + Math.round(fs.statSync(F0.db).size / 1048576) + ' MB)');

    /* ---- 2. the same world, OFF and ON ---- */
    /* v1526: LOAD-1525 / LOAD = the game thread kept busy SKY_TEST_BUSY_MS in every turn of the event loop (a crowded server: the 2,000-player
       run measured ~0.6 s turns), locks only - the fixed 12 ms slices of v1525 (SKY_LOCK_TARGET_MS=0) against the slices sized to the turn */
    const BUSY = String(+(process.env.SKY_TEST_BUSY_MS || 600));
    for (const mode of ['OFF', 'ON', 'LOAD-1525', 'LOAD']) {
      const v1525 = { SKY_BELL_NAMED: '0', DB_STORE_PLAN_TARGET_MS: '0', DB_STORE_STEP_CAP_MS: '0' };
      const env = mode === 'OFF' ? Object.assign({ SKY_LOCK_SLICE: '0', SKY_DEEP_SAVE: '0', SKY_VIEW_CACHE: '0' }, v1525) : mode === 'LOAD-1525' ? Object.assign({ SKY_TEST_BUSY_MS: BUSY, SKY_LOCK_TARGET_MS: '0' }, v1525)
        : mode === 'LOAD' ? { SKY_TEST_BUSY_MS: BUSY } : {};
      /* the round's bell: warp to 2 s before it, wait until the match is finished, then until a whole-world scan it started is done;
         the longest game-thread stall, the scans it started, how long saves waited behind a scan (planWaits) and the scan's steps */
      const bell = async (F, warp) => {
        const sv = async () => { const r = await F.req('GET', '/api/dev/save-stats', null, dev.token); return Object.assign({}, r.store || {}, { fullCallers: r.fullCallers || {} }); };
        const mb = (await F.req('GET', '/api/guild-war/match', null, real[0].token)).match, s0 = await sv(), n0 = ((s0.plans || {}).scan || {}).n | 0, w0 = s0.planWaits || { n: 0, ms: 0, maxMs: 0 };
        await warp(mb.endsAt - 2000); const t0 = Date.now();
        const st = await stallDuring(F, async () => { await waitFor('the bell', async () => { const m = (await F.req('GET', '/api/guild-war/match', null, real[0].token)).match; return m && m.state === 'finished'; }, 600000); });
        const tLive = Date.now() - t0; let s1 = await sv();
        for (let i = 0; i < (env.SKY_BELL_NAMED === '0' ? 120 : 6); i++) { await sleep(1000); s1 = await sv(); if ((((s1.plans || {}).scan || {}).n | 0) > n0) break; }
        const w1 = s1.planWaits || { n: 0, ms: 0, maxMs: 0 }, fc = {}; for (const k of Object.keys(s1.fullCallers)) { const d = (s1.fullCallers[k] | 0) - ((s0.fullCallers || {})[k] | 0); if (d) fc[k] = d; }
        return { stallMs: st.max, newSock: st.newSock, maxOnNewSock: st.maxNew, finishedAfterMs: tLive, scans: ((((s1.plans || {}).scan || {}).n) | 0) - n0, scanMs: ((s1.plans || {}).scan || {}).lastMs | 0, savesHeld: w1.n - w0.n, heldMaxMs: w1.maxMs, scanSteps: (s1.planSteps || {}).scan || null, wholeSaves: fc }; };
      /* v1526c: the NEXT ROUND OPENS (R16 results -> QF planning) the way a player trips it: warp to 2 s before planningOpensAt and poll.
         Then the first planning views of both real members (each builds its guild's officer roster cold: every member's lines). The longest
         game-thread stall, the pass that opened the round (speed.skyLock.maxSyncMs), the whole-world saves it made, the scans it started. */
      const qfOpen = async (F, warp) => {
        const sv = async () => await F.req('GET', '/api/dev/save-stats', null, dev.token);
        const m = (await F.req('GET', '/api/guild-war/match', null, real[0].token)).match, at = m && m.nextPrepOpensAt;
        if (!at) throw Error('no next prep time on the R16 board: ' + JSON.stringify(m).slice(0, 300));
        await warp(at - 2000); await sleep(300); const s0 = await sv(), n0 = ((((s0.store || {}).plans || {}).scan || {}).n) | 0;
        const views = []; let rounds = 0;
        const st = await stallDuring(F, async () => {
          await waitFor('QF planning', async () => { const s = await F.req('GET', '/api/guild-war/status', null, real[0].token); rounds = ((s.tournament || {}).bracket || []).length; return rounds >= 2 && s.match && s.match.state === 'planning'; }, 600000);
          for (let i = 0; i < 6; i++) { const t0 = Date.now(); await F.req('GET', '/api/guild-war/status', null, real[i % 2].token); views.push(Date.now() - t0); } });
        await sleep(1500); const s1 = await sv(), fc = {};
        for (const k of Object.keys(s1.fullCallers || {})) { const d = (s1.fullCallers[k] | 0) - (((s0.fullCallers || {})[k]) | 0); if (d) fc[k] = d; }
        /* v1526c (load agent, 12 Dec: 16 s stalls ~6-8 s after QF and SF planning opened, not CPU - replies waiting on disk writes): what the
           round-open save writes and how long the disk took - journal bytes, the tournament piece's patch, io jobs, checkpoints */
        const io0 = (s0.store || {}).io || {}, io1 = (s1.store || {}).io || {}, j0 = io0.journal || {}, j1 = io1.journal || {}, d0 = (s0.store || {}).deep || {}, d1 = (s1.store || {}).deep || {};
        const disk = { journalBytes: ((((s1.store || {}).bytes || {}).journal) | 0) - ((((s0.store || {}).bytes || {}).journal) | 0), deepBytes: (d1.bytes | 0) - (d0.bytes | 0), deepSaves: (d1.saves | 0) - (d0.saves | 0), deepLast: d1.last, deepWhole: (d1.whole | 0) - (d0.whole | 0),
          ioJobs: (io1.jobs | 0) - (io0.jobs | 0), ioMaxMs: io1.maxMs, ioLastMs: io1.lastMs, appendBytes: (j1.appendBytes | 0) - (j0.appendBytes | 0), checkpoints: (j1.checkpoints | 0) - (j0.checkpoints | 0), ckptWall: j1.ckptWall || null,
          syncMs: j1.lineMs && j0.lineMs ? Math.round(j1.lineMs.sync - j0.lineMs.sync) : null, writeMs: j1.lineMs && j0.lineMs ? Math.round(j1.lineMs.write - j0.lineMs.write) : null, jobMax: j1.jobMax || null, pieceBytes: null };
        try { const d = F.db + '.d', ls = fs.readdirSync(d); disk.pieceBytes = Math.max(0, ...ls.filter(x => /^p-tournaments-/.test(x)).map(x => fs.statSync(path.join(d, x)).size));
          disk.journalFileBytes = Math.max(0, ...ls.filter(x => /^j-\d+\.log$/.test(x)).map(x => fs.statSync(path.join(d, x)).size)); } catch (_) {}
        console.log('  .. QF open disk: ' + JSON.stringify(disk));
        return { disk, stallMs: st.max, rounds, viewMs: views, openPassMs: (((s1.speed || {}).skyLock || {}).maxSyncMs | 0) > (((s0.speed || {}).skyLock || {}).maxSyncMs | 0) ? (((s1.speed || {}).skyLock || {}).maxSyncMs | 0) : 'at most ' + (((s0.speed || {}).skyLock || {}).maxSyncMs | 0), scans: (((((s1.store || {}).plans || {}).scan || {}).n) | 0) - n0, wholeSaves: fc }; };
      const F = fixture(path.join(tmp, mode), Object.assign({ DB_STORE: 'split', DB_STORE_TRACE_FULL: '1' }, env)); fs.mkdirSync(F.dir); fs.copyFileSync(F0.db, F.db);
      step(mode + ': starting'); await F.start(dev.profile.id); const R = out[mode] = {}; step(mode + ': up');
      const warp = at => F.req('POST', '/api/guild-war/debug-warp', { offsetMs: at - Date.now() }, dev.token);
      const S0 = await F.req('GET', '/api/guild-war/status', null, real[0].token), T = S0.tournament; if (!T) throw Error('status without a tournament: ' + JSON.stringify(S0).slice(0, 300));
      /* the dev warp locks synchronously (v1525) - so warp to 2 s BEFORE each lock and let the clock reach it: the lock then runs the
         way a player meets it (the next request / the 2 s tick), sliced when SKY_LOCK_SLICE is on */
      await warp(T.registrationLocksAt - 2000);
      const mon = await stallDuring(F, async () => {
        await waitFor('the Monday lock', async () => (await F.req('GET', '/api/guild-war/status', null, real[0].token)).tournament.state === 'bracket', 600000); });
      R.monday = mon.max; step(mode + ': Monday lock done, longest stall ' + mon.max + ' ms');
      const first = (await F.req('GET', '/api/guild-war/status', null, real[0].token)).tournament.bracket[0];
      await sleep(3000);   // the bracket's own save settles
      { let wres = null; const tc0 = tcpCounters(), ov0 = listenOverflows(), tw = Date.now(), b0 = F.busy | 0, wst = await stallDuring(F, async () => { wres = await warp(first.schedule.lockAt - 2000); }), w = wres; R.lockWarp = { stallMs: wst.max, pings: wst.n, ms: Date.now() - tw, busyRetries: (F.busy | 0) - b0, state: w && w.state, error: w && w.error, lateMs: w && w.now ? w.now - first.schedule.lockAt : null, listenOverflows: ov0 == null ? null : listenOverflows() - ov0, tcp: tcpDelta(tc0, tcpCounters()) };
        { const rw = ((await F.req('GET', '/api/dev/save-stats', null, dev.token)).speed || {}).replyWait || {}; R.lockWarp.server = (rw.slow || []).filter(x => /debug-warp/.test(x.route)).slice(-1)[0] || 'no slow entry (the server saw it under 1 s)'; }
        console.log('  .. ' + mode + ' 18:00 warp: ' + JSON.stringify(R.lockWarp)); }
      const lock = await stallDuring(F, async () => {
        await waitFor('the 18:00 lock', async () => { const m = (await F.req('GET', '/api/guild-war/match', null, real[0].token)).match; return m && m.state === 'live'; }, 600000); });
      R.lock = lock.max; step(mode + ': 18:00 lock done, longest stall ' + lock.max + ' ms');
      if (mode.startsWith('LOAD')) { await sleep(1500); const sl = (await F.req('GET', '/api/dev/save-stats', null, dev.token)).speed.skyLock; R.skyLock = sl;
        console.log('MEASURED ' + mode + ' (busy ' + BUSY + ' ms a turn): ' + JSON.stringify(sl && sl.last));
        await gwIdle(); R.bell = await bell(F, warp); step(mode + ': bell done, longest stall ' + R.bell.stallMs + ' ms');
        console.log('MEASURED ' + mode + ' bell: ' + JSON.stringify(R.bell));
        await gwIdle(); R.qf = await qfOpen(F, warp); step(mode + ': QF planning open, longest stall ' + R.qf.stallMs + ' ms'); console.log('MEASURED ' + mode + ' QF open: ' + JSON.stringify(R.qf));
        await F.stop(); continue; }
      await sleep(4000);   // the lock's own save (a scan in steps) finishes
      const s1 = await F.req('GET', '/api/dev/save-stats', null, dev.token); R.skyLock = s1.speed && s1.speed.skyLock;
      const m0 = (await F.req('GET', '/api/guild-war/match', null, real[0].token)).match;
      R.board = boardKey(m0);
      R.planningOrLive = m0.state;
      /* marches: the two real members of match 1 take turns; each reply waits for its save */
      const rawLen = async () => { const r = await fetch(F.base + '/api/guild-war/match', { headers: { 'x-token': real[0].token, 'accept-encoding': 'identity' } }); return (await r.text()).length; };
      await gwIdle();   // the marches' reply times must not include the pacing wait
      const len0 = await rawLen();
      const j0 = s1.store.bytes.journal; let landed = 0, replyMax = 0;
      const marchStall = await stallDuring(F, async () => {
        for (let i = 0; i < MARCHES; i++) { const who = real[i % 2], t0 = Date.now();
          const a = await F.req('POST', '/api/guild-war/assault', { fromLane: 0, requestId: 'sky25-' + mode + '-' + i }, who.token);
          replyMax = Math.max(replyMax, Date.now() - t0); if (a && a.ok) landed++; await sleep(150); } });
      await sleep(1500);
      R.viewBytes0 = len0; R.viewBytes1 = await rawLen();
      { const txt = async (who, q) => (await fetch(F.base + '/api/guild-war/match' + q, { headers: { 'x-token': who.token, 'accept-encoding': 'identity' } })).text();
        let same = true; for (const who of real) { const a = await txt(who, ''), b = await txt(who, '?skyNoRaw=1'); if (a !== b) { same = false; let i = 0; while (i < a.length && a[i] === b[i]) i++; console.log('  .. RAW DIFF at ' + i + ': ' + a.slice(Math.max(0, i - 80), i + 80) + ' || ' + b.slice(Math.max(0, i - 80), i + 80)); } }
        R.rawSame = same; } R.bytesPerFight = Math.round((R.viewBytes1 - len0) / Math.max(1, landed));
      /* the reply cost a member's poll pays: 40 polls of the board (compressed as a browser asks), server-side ms from speed.replies */
      const r0 = await F.req('GET', '/api/dev/save-stats', null, dev.token), m0r = ((r0.speed && r0.speed.replies && r0.speed.replies.top) || []).find(x => x.route === '/api/guild-war/match') || { n: 0, ms: 0 };
      for (let i = 0; i < 40; i++) await fetch(F.base + '/api/guild-war/match', { headers: { 'x-token': real[i % 2].token, 'accept-encoding': 'br, gzip' } }).then(r => r.arrayBuffer());
      const r1 = await F.req('GET', '/api/dev/save-stats', null, dev.token), m1r = ((r1.speed && r1.speed.replies && r1.speed.replies.top) || []).find(x => x.route === '/api/guild-war/match') || { n: 0, ms: 0 };
      R.pollMs = +((m1r.ms - m0r.ms) / Math.max(1, m1r.n - m0r.n)).toFixed(2);
      const s2 = await F.req('GET', '/api/dev/save-stats', null, dev.token);
      step(mode + ': marches done'); R.landed = landed; R.journalPerMarch = Math.round((s2.store.bytes.journal - j0) / Math.max(1, landed)); R.marchReplyMax = replyMax; R.marchStall = marchStall.max;
      R.deep = s2.store.deep || null; R.view = s2.speed && s2.speed.skyfall;
      R.pieceMissed = s2.store.pieceMissed | 0; R.replies = s2.speed && s2.speed.replies;
      await gwIdle(); R.bell = await bell(F, warp); step(mode + ': bell done, longest stall ' + R.bell.stallMs + ' ms'); console.log('MEASURED ' + mode + ' bell: ' + JSON.stringify(R.bell));
      const getMatch = async (tag) => { for (let i = 0; i < 20; i++) { const r = await F.req('GET', '/api/guild-war/match', null, real[0].token);
          if (r && r.match) return r.match; console.log('  .. ' + mode + ' ' + tag + ', /match answered ' + JSON.stringify(r).slice(0, 300)); await sleep(3000); } return null; };
      const before = await getMatch('before restart');
      await sleep(800); await F.stop(); await F.start(dev.profile.id);
      const after = await getMatch('after restart');
      R.reloadSame = JSON.stringify(before) === JSON.stringify(after);
      if (!R.reloadSame && before && after) { const a = JSON.stringify(before), b = JSON.stringify(after); let i = 0; while (i < a.length && a[i] === b[i]) i++; console.log('  .. ' + mode + ' RELOAD DIFF at ' + i + ': ' + a.slice(Math.max(0, i - 120), i + 80) + ' || ' + b.slice(Math.max(0, i - 120), i + 80)); }
      R.layout = JSON.parse(fs.readFileSync(F.db, 'utf8')).layout;
      await gwIdle(); R.qf = await qfOpen(F, warp); step(mode + ': QF planning open, longest stall ' + R.qf.stallMs + ' ms'); console.log('MEASURED ' + mode + ' QF open: ' + JSON.stringify(R.qf));
      await F.stop();
      console.log('MEASURED ' + mode + ': ' + JSON.stringify({ mondayStallMs: R.monday, lockStallMs: R.lock, marchesLanded: R.landed, journalBytesPerMarch: R.journalPerMarch,
        marchReplyMaxMs: R.marchReplyMax, stallDuringMarchesMs: R.marchStall, skyLock: R.skyLock, deep: R.deep, view: R.view && R.view.view, layout: R.layout, pieceMissed: R.pieceMissed, viewBytes: [R.viewBytes0, R.viewBytes1], bytesPerFight: R.bytesPerFight, pollMs: R.pollMs, replies: R.replies }));
    }
    const A = out.OFF, B = out.ON;
    ok(A.planningOrLive === 'live' && B.planningOrLive === 'live', 'both runs reached the live round');
    ok(A.board === B.board, 'the boards after the 18:00 lock are the same OFF and ON (every tower\'s lines, power, health, heroes, the no-shows)');
    ok(B.lock < 1000 && B.lock < A.lock, '18:00 lock: longest game-thread stall ' + A.lock + ' ms OFF -> ' + B.lock + ' ms ON');
    ok(B.monday < 1000 && B.monday <= A.monday, 'Monday lock: longest stall ' + A.monday + ' ms OFF -> ' + B.monday + ' ms ON');
    ok(A.landed === MARCHES && B.landed === MARCHES, 'every march landed in both runs (' + A.landed + ' / ' + B.landed + ')');
    ok(B.journalPerMarch * 10 < A.journalPerMarch, 'save log per march: ' + A.journalPerMarch + ' bytes OFF -> ' + B.journalPerMarch + ' bytes ON');
    ok(B.deep && B.deep.missed === 0 && B.pieceMissed === 0, 'ON: no change was missed by a shortcut (deep audit missed ' + (B.deep && B.deep.missed) + ')');
    ok(A.layout === 'journal-v2' && B.layout === 'journal-v3', 'the world file says journal-v2 OFF and journal-v3 ON (' + A.layout + ' / ' + B.layout + ')');
    ok(B.rawSame === true, 'ON: the spliced board reply is byte for byte the plain one, for both members (' + B.viewBytes1 + ' bytes; ' + B.bytesPerFight + ' bytes per fight)');
    console.log('MEASURED poll: ' + A.pollMs + ' ms OFF -> ' + B.pollMs + ' ms ON a board poll (server: build + JSON + compress)');
    ok(A.reloadSame && B.reloadSame, 'the war reloads exactly after a restart, OFF and ON');
    /* v1526: the LOAD bound allows one busy turn per slice: a loaded suite host doubled the lock's work (1022 ms vs 431) so it took 12 slices
       and 7.5 s (full suite 1212-185753) - still 7x faster than v1525's 55 s, which is the claim. */
    { const L0 = (out['LOAD-1525'].skyLock || {}).last || {}, L1 = (out.LOAD.skyLock || {}).last || {}, on = (B.skyLock || {}).last || {};
      /* v1526: when the ON warp reply reached the test after the lock time (rerun 1212-192050: an 18.5 s client-side wait, the server saw it under
         1 s), the clock was already past 18:00 and the dev warp locked synchronously (v1525, by design) - no sliced job to read; the boards OFF = ON
         check above still covers that lock. LOAD always slices. */
      const onLate = ((out.ON.lockWarp || {}).lateMs | 0) > 0; if (onLate) console.log('  NOTE ON warp landed ' + out.ON.lockWarp.lateMs + ' ms late - its lock ran in the warp (sync), only LOAD is checked for the sliced commit');
      ok((onLate || (on.matches === 8 && on.matchesLive === 8)) && L1.matches === 8 && L1.matchesLive === 8, 'all 8 matches of the round go live in the one commit (ON ' + on.matchesLive + '/' + on.matches + ', spread ' + on.lockedSpreadMs + ' ms; LOAD ' + L1.matchesLive + '/' + L1.matches + ', spread ' + L1.lockedSpreadMs + ' ms)');
      ok(L1.wallMs > 0 && L1.wallMs < Math.max(5000, (L1.slices + 1) * (+BUSY + 150)) && L1.wallMs * 2 < L0.wallMs, 'under load (a ' + BUSY + ' ms turn) the 18:00 lock lands in ' + L1.wallMs + ' ms (' + L1.slices + ' slices, longest ' + L1.maxSliceMs + ' ms) - v1525 slices took ' + L0.wallMs + ' ms (' + L0.slices + ' slices)');
      ok(L1.maxSliceMs <= 130 && on.maxSliceMs <= 40, 'no long freeze from the lock: longest slice ' + L1.maxSliceMs + ' ms under load, ' + on.maxSliceMs + ' ms quiet'); }
    { const b0 = out.OFF.bell, b1 = out.ON.bell, l0 = out['LOAD-1525'].bell, l1 = out.LOAD.bell;
      /* the dev warp itself saves the whole world (a dev tool) - the bell's own whole save is the one from warAdvance */
      const war = b => Object.keys(b.wholeSaves || {}).filter(k => /warAdvance|getTournament|warEscrow/.test(k)).length;
      ok(war(b0) >= 1 && war(l0) >= 1 && war(b1) === 0 && war(l1) === 0, 'the bell saves the tournament only: whole-world saves from the war at the bell ' + war(b0) + ' OFF / ' + war(l0) + ' LOAD-1525 -> ' + war(b1) + ' ON / ' + war(l1) + ' LOAD (' + JSON.stringify(b1.wholeSaves) + ')');
      ok(l1.stallMs <= l0.stallMs + 200, 'bell under load: longest stall ' + l0.stallMs + ' ms (v1525) -> ' + l1.stallMs + ' ms; saves held behind a scan ' + l0.savesHeld + ' (longest ' + l0.heldMaxMs + ' ms) -> ' + l1.savesHeld);
    }
    { const q0 = out.OFF.qf, q1 = out.ON.qf, ql = out.LOAD.qf;
      const war = q => Object.keys(q.wholeSaves || {}).filter(k => /warAdvance|getTournament|warEscrow/.test(k)).length;
      ok(q1.rounds >= 2 && ql.rounds >= 2, 'the quarter-finals open by the clock (rounds on the bracket: ON ' + q1.rounds + ', LOAD ' + ql.rounds + ')');
      ok(war(q1) === 0 && war(ql) === 0, 'opening the next round saves the tournament only (whole-world saves from the war: OFF ' + war(q0) + ' -> ON ' + war(q1) + ' / LOAD ' + war(ql) + ')');
      ok(q1.stallMs < 1000, 'QF planning opens without a freeze: longest stall ' + q0.stallMs + ' ms OFF -> ' + q1.stallMs + ' ms ON, ' + ql.stallMs + ' ms LOAD (busy ' + BUSY + ' ms a turn); the opening pass ' + q1.openPassMs + ' ms ON'); }
    console.log('PASS test_skyfall_lock_speed_1525 (' + pass + ' checks)');
  } finally { for (const f of LIVE) { try { await f.stop(); } catch (_) {} } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exitCode = 1; });
