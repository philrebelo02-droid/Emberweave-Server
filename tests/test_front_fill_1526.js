// v1526d FULL MEANS FULL (FRONT_FAST_OPEN, server/front-door.js). Launch drill plan 12 Dec: in a ~30/s sign-up rush Server 1 took
// ~1,800 more players during the minute it had to HOLD the cap, plus every player placed there while still typing - up to ~3,800 on a
// 2,000 cap. Now a server is full the moment online + placed-not-yet-signed-up reaches the cap; the open mark still only moves forward.
// A: a simulated launch rush, 30 new players a second for 5 minutes, through the real deciders (Server 1 = the front door that places
//    every fresh install, Server 2 and 3 polled as peers; fake clock and network). Each placed player signs up 5-90 s later on the
//    server they were placed on, as the page does; a sign-up on a server that has not opened yet is a REFUSAL (newPlayerRefusal).
//    ON: Server 1 stops at the cap (small margin), Server 2 opens at once, Server 3 after it, nobody refused. With 20% who never sign
//    up: Server 1 still never goes over (it fills a little under). Sign-ups straight to Server 1 with no placement (a bot that skips the
//    front door): over by at most ~1 s of sign-ups. CONTROL FRONT_FAST_OPEN=0 (v1490): Server 1 goes far over the cap.
// B: real server - Server 1 with cap 2: one address asking for a placement again and again counts once; a placed player who signs up is
//    not counted twice; the 2nd player opens Server 2 AT ONCE (no minute's hold); full Server 1 still takes a player placed earlier and
//    its own player signs back in; a placement alone fills it; CONTROL FRONT_FAST_OPEN=0: nothing opens before the hold.
// Asserts (non-zero exit).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const FD = require('../server/front-door.js');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok ' + m); };
const delay = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- A: the rush ---------------- */
async function rush(o) {
  const CAP = o.cap || 2000, RATE = o.rate || 30, SECS = o.secs || 300, TICK = 100, POLL = 3000, COUNT_MS = o.fast ? 1000 : 5000;
  let seed = o.seed || 1526; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let t = 1e9; const now = () => t;
  const ids = ['1', '2', '3'], list = FD.parseServers(ids.map(i => i + '|sim://' + i).join(','), CAP);
  const S = {}, D = {};
  for (const id of ids) {
    S[id] = { online: 0, accounts: 0, cache: null, hold: FD.holdTracker(60000), grow: FD.growthTracker(120000), openedAt: null, onlineAtOpen: null };
    const count = () => { const s = S[id]; if (!s.cache || t - s.cache.at >= COUNT_MS) { s.hold.add(t, s.online); s.grow.add(t, s.accounts);
        s.cache = { online: s.online, accounts: s.accounts, held: s.hold.held(t), grown: s.grow.grown(t), at: t }; } return s.cache; };
    S[id].count = count;
  }
  const fetchFor = async url => { const id = url.match(/sim:\/\/(\d)/)[1], c = S[id].count();
    return { ok: true, json: async () => ({ ok: true, id, online: c.online, held: c.held, accounts: c.accounts, grown: c.grown, ageMs: t - c.at, open: D[id].openId() }) }; };
  for (const id of ids) D[id] = FD.createDecider({ servers: list, selfId: id, fast: !!o.fast, placeMs: 120000, placePerKey: 3, countMs: COUNT_MS, now, staleMs: 10000,
    selfCount: () => { const c = S[id].count(); return { online: c.online, held: c.held, accounts: c.accounts, grown: c.grown, ageMs: t - c.at }; },
    fetch: fetchFor, loadOpen: () => null, saveOpen: () => {} });
  for (const id of ids) await D[id].poll();
  const due = []; let refused = 0, placedN = 0, abandoned = 0, signed = 0, firstOn2 = null; const placedOn = { 1: 0, 2: 0, 3: 0 };
  const signUp = async (id, key) => {   // newPlayerRefusal: a server not opened yet polls once more, then refuses; a pass takes back its placement
    const d = D[id]; if (!d.opened(id)) { await d.poll(); if (!d.opened(id)) { refused++; return; } } d.noteSignup(key);
    S[id].online++; S[id].accounts++; signed++; if (id === '2' && firstOn2 === null) firstOn2 = t; };
  const end = t + SECS * 1000 + 100000;
  for (let i = 0, nextPoll = t + POLL; t < end; t += TICK) {
    if (t < end - 100000) for (let k = 0; k < RATE * TICK / 1000; k++) {
      i++;
      if (o.direct) { await signUp(D['1'].openId()); continue; }   // straight to the open server as Server 1 names it, no placement asked
      const r = D['1'].decide(); if (r.server === null) continue; D['1'].notePlaced(r.server, 'ip' + i); placedN++; placedOn[r.server]++;
      if (rnd() < (o.abandon || 0)) { abandoned++; continue; }
      due.push({ at: t + 5000 + Math.floor(rnd() * 85000), id: r.server, key: 'ip' + i });
    }
    due.sort((a, b) => a.at - b.at);
    while (due.length && due[0].at <= t) { const x = due.shift(); await signUp(x.id, x.key); }
    for (const id of ids) if (S[id].openedAt === null && D['1'].opened(id) && id !== '1') { S[id].openedAt = t; S[id].onlineAtOpen = S[String(+id - 1)].online; }
    if (t >= nextPoll) { for (const id of ids) await D[id].poll(); nextPoll += POLL; }
  }
  return { s1: S['1'].online, s2: S['2'].online, s3: S['3'].online, refused, placed: placedN, placedOn, abandoned, signed,
    s2OpenAtS1: S['2'].onlineAtOpen, s3OpenAtS2: S['3'].onlineAtOpen, firstOn2Ms: firstOn2 && S['2'].openedAt ? firstOn2 - S['2'].openedAt : null };
}

async function partA() {
  console.log('A. a 30/s launch rush for 5 minutes, cap 2,000 (simulated clock)');
  const on = await rush({ fast: true }), off = await rush({ fast: false });
  const onAb = await rush({ fast: true, abandon: 0.2 }), onDirect = await rush({ fast: true, direct: true }), offDirect = await rush({ fast: false, direct: true });
  for (const [k, v] of Object.entries({ on, off, onAb, onDirect, offDirect })) console.log('MEASURED ' + k + ': ' + JSON.stringify(v));
  ok(on.s1 <= 2000 + 10 && on.s1 >= 1950, 'ON: Server 1 stops at the cap (margin 10) - ' + on.s1 + ' players (cap 2,000)');
  ok(on.s2 <= 2000 && on.s3 > 0, 'ON: Server 2 filled to ' + on.s2 + ' and Server 3 opened after it (' + on.s3 + ')');
  ok(on.refused === 0 && off.refused === 0 && onAb.refused === 0 && onDirect.refused === 0, 'nobody refused in any run (ON ' + on.refused + ', OFF ' + off.refused + ', 20% never sign up ' + onAb.refused + ', no placement ' + onDirect.refused + ')');
  ok(on.signed === on.placed, 'ON: every placed player signed up somewhere (' + on.signed + ' of ' + on.placed + ')');
  ok(off.s1 >= 2000 + 1000, 'CONTROL FRONT_FAST_OPEN=0 (v1490): Server 1 overfills to ' + off.s1 + ' (the held minute + the players still typing)');
  ok(onAb.s1 <= 2000, 'ON, 20% placed but never sign up: Server 1 still never goes over - ' + onAb.s1 + ' (fills under: they count until ' + 120 + ' s pass)');
  ok(onDirect.s1 <= 2000 + 60, 'ON, sign-ups that skip the placement: Server 1 over by at most ~1 s of them - ' + onDirect.s1 + ' (CONTROL OFF ' + offDirect.s1 + ')');
  ok(offDirect.s1 > onDirect.s1 + 1000, 'CONTROL: the same with FRONT_FAST_OPEN=0 - ' + offDirect.s1);
}

/* ---------------- B: a real server ---------------- */
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
function startSrv(port, dbDir, extra) {
  const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: path.join(dbDir, 'db.json'), SIM_WORKERS: '0', NODE_ENV: '',
    REG_PER_MIN: '200', REG_ACCOUNTS_PER_IP: '200', FRONT_CAP: '2', FRONT_POLL_MS: '200', FRONT_COUNT_MS: '250', FRONT_HOLD_MS: '4000',
    FRONT_STALE_MS: '1500', FRONT_PLACE_PER_KEY: '1', ...extra };
  delete env.CLOCK_FILE; for (const k of Object.keys(extra)) if (extra[k] === null) delete env[k];
  const child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', d => { if (process.env.FD_DEBUG) process.stderr.write('[' + port + '] ' + d); });
  return child;
}
async function up(port) { for (const t0 = Date.now(); Date.now() - t0 < 60000;) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return true; } catch (_) {} await delay(100); } return false; }
const J = async (port, p, opt) => { try { const r = await fetch('http://127.0.0.1:' + port + p, opt); let j = null; try { j = await r.json(); } catch (_) {} return { status: r.status, j: j || {} }; } catch (e) { return { status: 0, j: {} }; } };
const post = (port, p, b, tok) => J(port, p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-token': tok } : {}) }, body: JSON.stringify(b || {}) });
const stopped = c => new Promise(r => { if (!c || c.exitCode !== null) return r(); const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch (_) {} r(); }, 5000); c.once('exit', () => { clearTimeout(t); r(); }); c.kill(); });

async function server(ctx, fast) {
  const p1 = await freePort(), pDead = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-fill1526-')); ctx.dirs.push(dir);
  const list = ['1|http://127.0.0.1:' + p1, '2|http://127.0.0.1:' + pDead + '|5'].join(',');   // Server 2 is not running: only the open mark is read
  const c = startSrv(p1, dir, { SERVER_ID: '1', FRONT_SERVERS: list, FRONT_FAST_OPEN: fast ? '1' : '0' }); ctx.kids.push(c);
  ok(await up(p1), (fast ? 'ON' : 'OFF') + ': Server 1 up'); await delay(400);
  const st = async () => (await J(p1, '/api/front/status')).j, reg = (n, dev) => post(p1, '/api/register', { name: n, pass: 'password1526', deviceId: dev });
  return { p1, c, st, reg };
}
async function partB(ctx) {
  console.log('B. a real Server 1 (cap 2)');
  const A = await server(ctx, true);
  for (let i = 0; i < 3; i++) await J(A.p1, '/api/front/assign');
  let s = await A.st(); ok(s.fast === true && s.placed === 1 && s.open === '1' && s.fill === 1, 'ON: one address asks for a placement 3 times - counted once (placed ' + s.placed + ', fill ' + s.fill + '), still Server 1');
  const v1 = await A.reg('fill1526a', 'dev-a'); ok(!!v1.j.token, 'ON: that player signs up on Server 1');
  await delay(800); s = await A.st(); ok(s.online === 1 && s.placed === 0 && s.fill === 1 && s.open === '1', 'ON: not counted twice - its sign-up took back its placement: online 1, placed ' + s.placed + ', fill ' + s.fill + ' (cap 2), still Server 1');
  const t0 = Date.now(), v2 = await A.reg('fill1526b', 'dev-b'); ok(!!v2.j.token, 'ON: a 2nd player signs up (reaching the cap)');
  for (s = await A.st(); s.open !== '2' && Date.now() - t0 < 3000; s = await A.st()) await delay(50);
  const openMs = Date.now() - t0; ok(s.open === '2', 'ON: Server 2 opens at once - ' + openMs + ' ms after the sign-up that filled Server 1 (the hold is 4 s)');
  const v3 = await A.reg('fill1526c', 'dev-c'); ok(!!v3.j.token, 'ON: full Server 1 still takes a player who was placed there before it filled (not refused)');
  const back = await post(A.p1, '/api/login', { name: 'fill1526a', pass: 'password1526' }); ok(back.status === 200 && !!back.j.token, 'ON: its own player signs back in on full Server 1');
  await stopped(A.c);
  const B = await server(ctx, true);
  await post(B.p1, '/api/register', { name: 'fill1526d', pass: 'password1526', deviceId: 'dev-d' }); await delay(400);   // signed up with no placement (from the server list)
  await J(B.p1, '/api/front/assign', { headers: { 'x-forwarded-for': '10.9.9.9' } });
  s = await B.st(); ok(s.open === '2' && s.online === 1, 'ON: 1 online + 1 placed and not yet signed up = the cap - Server 2 open (fill ' + s.fill + ')');
  await stopped(B.c);
  const C = await server(ctx, false);
  await C.reg('fill1526e', 'dev-e'); await C.reg('fill1526f', 'dev-f'); await delay(1200);
  s = await C.st(); ok(s.fast === false && s.online === 2 && s.open === '1', 'CONTROL FRONT_FAST_OPEN=0: 2 online for 1.2 s of a 4 s hold - still Server 1 (v1490)');
  for (const t1 = Date.now(); s.open !== '2' && Date.now() - t1 < 8000; s = await C.st()) await delay(200);
  ok(s.open === '2', 'CONTROL: after the hold Server 2 opens (v1490)');
  await stopped(C.c);
}

(async () => {
  const ctx = { dirs: [], kids: [] };
  try { await partA(); await partB(ctx); console.log('PASS test_front_fill_1526 (' + pass + ' checks)'); }
  catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of ctx.kids) await stopped(k); for (const d of ctx.dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
})();
