// v1490 - one server open at a time (Phil 4 Dec 2026: "I dont want 5 servers open. I want 1 server open, and when the game reaches
// 2000 it opens server 2, when server 2 reaches 2000 it opens the next." / "I need to know the actual fail number then raise the cap
// to that"); later that day: "I'm thinking 1500 online players, actively online not signed up" / "I want 2000 per server" - the cap
// counts players ONLINE at once, held for a window (FRONT_HOLD_MS) so one spike never opens a server; accounts are still counted and
// shown. Replaces tests/test_front_door_1130.js (v1130's active-player placement).
// A: the rules (server/front-door.js openIndex / pick / createDecider), each with a control.
// B: real servers - Server 1 (accounts) + Server 2 (linked to it) + a dead Server 3 address, FRONT_CAP=2, hold 1.5 s: only Server 1
//    open at start, a closed server refuses a new player, the 2nd player online at once (held) opens Server 2, players already on a closed server still
//    sign in, Server 1 down (before and after Server 2 opened), the open mark survives a restart.
// C: the page's server-list and placement code (no browser - its functions run in node with a fake localStorage / network).
// Asserts (non-zero exit).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), vm = require('vm');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const FD = require('../server/front-door.js');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok ' + m); };
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

async function partA() {
  console.log('A. the rules');
  const L = FD.parseServers('1|a,2|b,3|c', 2000), now = 1e6;
  const st = o => new Map(Object.entries(o).map(([k, v]) => [k, v === null ? { ok: false, gotAt: now } : typeof v === 'object' ? { ok: true, ageMs: 0, gotAt: now, held: v.accounts, ...v } : { ok: true, held: v, online: v, ageMs: 0, gotAt: now }]));   // a number = players online (held)
  ok(L.length === 3 && L.every(s => s.cap === 2000) && FD.DEFAULT_CAP === 2000, 'list parsed in order, every server capped at the one setting (2000 by default)');
  ok(FD.parseServers('1|a|50,2|b', 2000)[0].cap === 50 && FD.parseServers('1|a', 777)[0].cap === 777, 'the cap can be set (FRONT_CAP) and per server');
  let r = FD.pick(L, st({ 1: 0, 2: 0, 3: 0 }), null, now);
  ok(r.open === '1' && r.server === '1' && r.rows.map(x => x.state).join() === 'open,closed,closed', 'at start only Server 1 is open; 2 and 3 closed');
  ok(FD.pick(L, st({ 1: 1999, 2: 0, 3: 0 }), '1', now).open === '1', 'Server 1 at 1,999 online - still Server 1');
  r = FD.pick(L, st({ 1: 2000, 2: 0, 3: 0 }), '1', now);
  ok(r.open === '2' && r.server === '2' && r.rows.map(x => x.state).join() === 'full,open,closed', 'Server 1 reaches 2,000 online (held) - Server 2 opens; Server 1 full, Server 3 still closed');
  ok(FD.pick(L, st({ 1: 1990, 2: 3, 3: 0 }), '2', now).open === '2', 'never goes back: Server 1 drops to 1,990 online (players log off) - Server 2 stays the open one');
  ok(FD.pick(L, st({ 1: 1990, 2: 3, 3: 0 }), '1', now).open === '1', 'CONTROL: without the saved mark the same counts give Server 1 (the mark is what holds it)');
  ok(FD.pick(L, st({ 1: 0, 2: 2000, 3: 0 }), '2', now).open === '3', 'not hardcoded to 2: Server 2 reaches the cap - Server 3 opens');
  ok(FD.pick(L, st({ 1: 2500, 2: 2500, 3: 2600 }), '3', now).open === '3', 'the last server full: it stays open (nothing after it)');
  ok(FD.pick(L, st({ 1: 2000, 2: 2000, 3: 0 }), '1', now).open === '3', 'two full at once (a restart) - straight to the first that is not full');
  ok(FD.pick(L, st({ 1: { held: 1500, online: 1500, accounts: 9000 }, 2: 0, 3: 0 }), '1', now).open === '1' && FD.pick(L, st({ 1: { held: 1500, online: 1500, accounts: 9000 }, 2: 0, 3: 0 }), '1', now).rows[0].accounts === 9000,
    'sign-ups do not count: 9,000 accounts but 1,500 online - Server 1 stays open (the row still shows the 9,000 accounts)');
  ok(FD.pick(L, st({ 1: { held: 1900, online: 2400 }, 2: 0, 3: 0 }), '1', now).open === '1', 'a spike: 2,400 online right now but only 1,900 held over the window - nothing opens');
  ok(FD.pick(L, st({ 1: { accounts: 5, open: '2' }, 2: 0, 3: 0 }), '1', now).open === '2', 'a peer that already opened Server 2 says so - adopted (every server agrees)');
  ok(FD.pick(L, st({ 1: { accounts: 5, open: '9' }, 2: 0, 3: 0 }), '1', now).open === '1', 'CONTROL: an open mark for a server not in the list is ignored');
  ok(FD.pick(L, st({ 1: null, 2: 0, 3: 0 }), '1', now).open === '1', 'Server 1 unknown (down): nothing opens on a guess');
  const stale = new Map([['1', { ok: true, held: 2000, ageMs: 0, gotAt: now - 20000 }], ['2', { ok: true, held: 0, ageMs: 0, gotAt: now }]]);
  ok(FD.pick(L, stale, '1', now, 10000).open === '1', 'a count read 20 s ago is not trusted - Server 2 does not open on it');
  // the hold window: the LOWEST online count over the last minute
  const H = FD.holdTracker(60000);
  H.add(0, 2500); ok(H.held(0) === 0, 'hold: a just-started server reports 0 held (it has not watched a whole minute yet)');
  for (let t = 5000; t <= 60000; t += 5000) H.add(t, t === 30000 ? 1200 : 2100);
  ok(H.held(60000) === 1200, 'hold: one dip to 1,200 inside the minute - held is 1,200');
  for (let t = 65000; t <= 95000; t += 5000) H.add(t, 2100);
  ok(H.held(95000) === 2100 && H.samples <= 14, 'hold: a full minute at 2,100 or more - held is 2,100 (old samples dropped)');
  const H2 = FD.holdTracker(60000); for (let t = 0; t <= 60000; t += 5000) H2.add(t, t === 55000 ? 5000 : 100);
  ok(H2.held(60000) === 100, 'hold CONTROL: one spike to 5,000 for 5 s - held stays 100');
  // placement when the open server does not answer
  r = FD.pick(L, st({ 1: 2100, 2: null, 3: 0 }), '2', now);
  ok(r.open === '2' && r.server === '1', 'open Server 2 not answering - the newest full server that answers (Server 1), never closed Server 3');
  r = FD.pick(L, st({ 1: null, 2: 0, 3: 0 }), '1', now);
  ok(r.open === '1' && r.server === null, 'open Server 1 not answering at start - no placement (Server 2 and 3 stay closed), the open mark still says 1');
  // the poller: the mark moves forward, is saved once, and a down peer keeps it
  let t = 1e6, s1 = 0, s2up = true; const saves = [];
  const fakeFetch = async u => { const id = u.match(/\/\/s(\d)/)[1]; if (id === '2' && !s2up) throw new Error('down');
    return { ok: true, json: async () => ({ ok: true, id, online: 0, held: 0, accounts: 0, ageMs: 0 }) }; };
  const d = FD.createDecider({ servers: FD.parseServers('1|http://s1,2|http://s2,3|http://s3', 2000), selfId: '1',
    selfCount: () => ({ online: s1, held: s1, accounts: 0, ageMs: 0 }), fetch: fakeFetch, now: () => t, staleMs: 10000, loadOpen: () => null, saveOpen: (id, from) => saves.push(from + '>' + id) });
  await d.poll(); ok(d.decide().open === '1' && d.opened('1') && !d.opened('2') && saves.length === 0, 'decider: starts with Server 1 open, Server 2 not opened, nothing saved');
  s1 = 2000; t += 3000; await d.poll(); ok(d.decide().open === '2' && d.opened('2') && !d.opened('3'), 'decider: its own held online count reaches the cap - Server 2 opened');
  ok(saves.join() === '1>2', 'decider: the move is saved once (' + saves.join() + ')');
  s1 = 1500; s2up = false; t += 3000; await d.poll(); ok(d.decide().open === '2' && saves.length === 1, 'decider: Server 2 down and Server 1 back under the cap - still Server 2 open, nothing saved again');
  const d2 = FD.createDecider({ servers: FD.parseServers('1|http://s1,2|http://s2', 2000), selfId: '2', selfCount: () => ({ online: 0, held: 0, accounts: 0, ageMs: 0 }),
    fetch: async () => { throw new Error('down'); }, now: () => t, loadOpen: () => '2' });
  await d2.poll(); ok(d2.decide().open === '2' && d2.opened('2'), 'decider: a saved mark (2) is kept at boot with every peer down');
}

function startSrv(port, dbDir, extra) {
  const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: path.join(dbDir, 'db.json'), SIM_WORKERS: '0', NODE_ENV: '',
    REG_PER_MIN: '200', REG_ACCOUNTS_PER_IP: '200', FRONT_CAP: '2', FRONT_POLL_MS: '200', FRONT_COUNT_MS: '250', FRONT_HOLD_MS: '1500',
    FRONT_STALE_MS: '1500', ACCOUNT_LINK_SECRET: 'test-link-secret-1490', FRONT_FAST_OPEN: '0', ...extra };   // v1526d: this test is the v1490 held-minute rule (test_front_fill_1526 covers FRONT_FAST_OPEN)
  delete env.CLOCK_FILE; for (const k of Object.keys(extra)) if (extra[k] === null) delete env[k];
  const child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', d => { if (process.env.FD_DEBUG) process.stderr.write('[' + port + '] ' + d); });
  return child;
}
async function up(port) { for (const t0 = Date.now(); Date.now() - t0 < 60000;) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return true; } catch (_) {} await delay(100); } return false; }
const J = async (port, p, opt) => { try { const r = await fetch('http://127.0.0.1:' + port + p, opt); let j = null; try { j = await r.json(); } catch (_) {} return { status: r.status, j: j || {} }; } catch (e) { return { status: 0, j: {} }; } };
const post = (port, p, b, tok) => J(port, p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-token': tok } : {}) }, body: JSON.stringify(b || {}) });
const SEC = { headers: { 'x-link-secret': 'test-link-secret-1490' } };   // v1527: counts need the link secret (players see a band only)
const assign = async port => (await J(port, '/api/front/assign', SEC)).j;
const stopped = c => new Promise(r => { if (!c || c.exitCode !== null) return r(); const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch (_) {} r(); }, 5000); c.once('exit', () => { clearTimeout(t); r(); }); c.kill(); });   // never hang on a server that will not stop

async function partB(ctx) {
  console.log('B. real servers (cap 2 online, held 1.5 s; Server 2 cap 5)');
  const [p1, p2, pDead] = [await freePort(), await freePort(), await freePort()];
  const list = ['1|http://127.0.0.1:' + p1, '2|http://127.0.0.1:' + p2 + '|5', '3|http://127.0.0.1:' + pDead].join(',');   // Server 2 capped at 5 here so it stays open through the checks
  const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-one1490-s1-')), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-one1490-s2-'));
  ctx.dirs = [d1, d2];
  const s1env = { SERVER_ID: '1', FRONT_SERVERS: list }, s2env = { SERVER_ID: '2', FRONT_SERVERS: list, ACCOUNT_AUTHORITY: 'http://127.0.0.1:' + p1 };
  // before this build: a player already on Server 2 (today's live servers 2-5 have a few) - Server 2 started without the rule
  ctx.s1 = startSrv(p1, d1, s1env); ctx.s2 = startSrv(p2, d2, { ...s2env, FRONT_SERVERS: null, SERVER_ID: null });
  ok(await up(p1) && await up(p2), 'Server 1 and Server 2 up');
  const early = await post(p2, '/api/register', { name: 'early1490', pass: 'password1490', deviceId: 'dev-early' });
  ok(!!early.j.token, 'a player who joined Server 2 before this build');
  const earlyId = (await J(p2, '/api/profile', { headers: { 'x-token': early.j.token } })).j.profile.id;
  await stopped(ctx.s2); ctx.s2 = startSrv(p2, d2, s2env); ok(await up(p2), 'Server 2 restarted with the rule');
  await delay(900);

  let a = await assign(p1); const row = (x, id) => (x.rows || []).find(r => r.id === id) || {};
  ok(a.server === 1 && a.open === 1 && row(a, 1).cap === 2 && row(a, 2).cap === 5 && row(a, 2).state === 'closed' && row(a, 3).state === 'closed', 'only Server 1 open at start (Server 2 and 3 closed): ' + JSON.stringify(a.rows));
  ok((await assign(p2)).open === 1, 'Server 2 answers the same (open 1)');
  let st2 = (await J(p2, '/api/front/status', SEC)).j;
  ok(st2.accounts === 1 && st2.open === '1', 'Server 2 counts its 1 player (' + JSON.stringify(st2) + ')');

  // a closed server starts no new player
  let r = await post(p2, '/api/register', { name: 'tooearly', pass: 'password1490', deviceId: 'dev-tooearly' });
  ok(r.status === 403 && r.j.serverClosed === true && r.j.openServer === 1 && r.j.errCode === 'server_not_open_yet', 'a new sign-up on closed Server 2 is refused, pointing to Server 1 (' + r.status + ' ' + r.j.error + ')');
  ok((await post(p1, '/api/login', { name: 'tooearly', pass: 'password1490' })).status !== 200, 'and no account was made for it on Server 1');
  // players already on the closed server still sign in
  r = await post(p2, '/api/login', { name: 'early1490', pass: 'password1490', deviceId: 'dev-early' });
  ok(r.status === 200 && r.j.profile && r.j.profile.id === earlyId, 'the player already on closed Server 2 still signs in there (same player)');

  // Server 1 fills: the account that reaches the cap opens Server 2
  const vet = await post(p1, '/api/register', { name: 'vet1490', pass: 'password1490', deviceId: 'dev-vet' });
  ok(!!vet.j.token, 'player 1 of 2 signs up on Server 1 (online there now)');
  await delay(2500);
  a = await assign(p1);
  ok(a.open === 1 && row(a, 1).held === 1 && row(a, 1).online === 1, 'CONTROL: 1 player online on Server 1 (cap 2), held a whole window - still Server 1 (' + JSON.stringify(row(a, 1)) + ')');
  r = await post(p2, '/api/login', { name: 'vet1490', pass: 'password1490', deviceId: 'dev-vet-s2' });
  ok(r.status === 403 && r.j.serverClosed === true, 'a Server 1 account starting a new player on closed Server 2 is refused too');
  const second = await post(p1, '/api/register', { name: 'second1490', pass: 'password1490', deviceId: 'dev-second' });
  ok(!!second.j.token, 'player 2 of 2 signs up on Server 1 (2 online at once)');
  await delay(400); a = await assign(p1);
  ok(a.open === 1, 'held, not a spike: 2 online for under the 1.5 s window - Server 2 not open yet (' + JSON.stringify(row(a, 1)) + ')');
  for (const t0 = Date.now(); Date.now() - t0 < 8000 && a.open !== 2; await delay(250)) a = await assign(p1);
  ok(a.open === 2 && a.server === 2 && row(a, 1).state === 'full' && row(a, 2).state === 'open' && row(a, 3).state === 'closed', '2 players online held for the window: Server 2 is open, Server 1 full, Server 3 closed (' + JSON.stringify(a.rows) + ')');
  ok(row(a, 1).held === 2 && row(a, 1).online === 2 && row(a, 1).accounts === 2 && row(a, 1).cap === 2, 'the list row shows Server 1 at 2 / 2 online (and its 2 accounts)');
  const fst = (await J(p1, '/api/front/status', SEC)).j;
  ok(fst.online === 2 && fst.held === 2 && fst.accounts === 2 && fst.holdMs === 1500, 'Server 1 status shows both counts: online 2 (held 2 over 1.5 s) and 2 accounts');
  ok((await assign(p2)).open === 2, 'Server 2 answers open 2 too');
  // the existing Server 1 players are untouched
  r = await post(p1, '/api/login', { name: 'vet1490', pass: 'password1490', deviceId: 'dev-vet' });
  ok(r.status === 200 && r.j.token, 'the existing Server 1 player still signs in on full Server 1');
  // Server 2 takes new players now; a sign-up made there is Server 2's, not Server 1's
  r = await post(p2, '/api/register', { name: 'newbie1490', pass: 'password1490', deviceId: 'dev-newbie' });
  ok(r.status === 200 && !!r.j.token, 'a new sign-up on Server 2 is accepted now');
  await delay(600);
  ok((await J(p1, '/api/front/status', SEC)).j.accounts === 2 && (await J(p2, '/api/front/status', SEC)).j.accounts === 2, 'Server 1 still counts 2, Server 2 counts 2 (its new player + the early one)');
  // v1130's placed sign-in is kept: a device placed on Server 2 that signs in to a Server 1 account is sent to Server 1
  r = await post(p2, '/api/login', { name: 'second1490', pass: 'password1490', deviceId: 'dev-new-phone', auto: 2 });
  ok(r.status === 409 && r.j.homeServer === 1, 'a placed device signing in on Server 2 with a Server 1 account is told it plays on Server 1');
  // Server 1 unreachable: the open mark is kept by Server 2
  await stopped(ctx.s1);
  for (const t0 = Date.now(); Date.now() - t0 < 10000; await delay(250)) { a = await assign(p2); if (row(a, 1).up === false) break; }   // Windows: a refused local connect can take ~2 s
  ok(a.open === 2 && a.server === 2 && row(a, 1).up === false, 'Server 1 down: Server 2 still answers open 2 and places new players on Server 2 (' + JSON.stringify(a) + ')');
  await stopped(ctx.s2); ctx.s2 = startSrv(p2, d2, s2env); ok(await up(p2), 'Server 2 restarted while Server 1 is down'); await delay(800);
  a = await assign(p2);
  ok(a.open === 2 && a.server === 2, 'the open mark survives the restart with Server 1 still down (saved: ' + JSON.stringify(a.open) + ')');
  const saved = JSON.parse(fs.readFileSync(path.join(d1, 'db.json'), 'utf8') || '{}');
  ctx.s1 = startSrv(p1, d1, s1env); ok(await up(p1), 'Server 1 back'); await delay(800);
  ok((await assign(p1)).open === 2, 'Server 1 back: still open 2 (it saved the move: ' + JSON.stringify((saved.frontOpen || {}).open || '(split store)') + ')');
}

async function partB2(ctx) {
  console.log('B2. Server 1 down before Server 2 opened');
  const [p1, p2] = [await freePort(), await freePort()];
  const list = '1|http://127.0.0.1:' + p1 + ',2|http://127.0.0.1:' + p2;
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-one1490-b2-')); ctx.dirs.push(d2);
  ctx.s3 = startSrv(p2, d2, { SERVER_ID: '2', FRONT_SERVERS: list, ACCOUNT_AUTHORITY: 'http://127.0.0.1:' + p1 });
  ok(await up(p2), 'Server 2 up, Server 1 never started');
  let a; for (const t0 = Date.now(); Date.now() - t0 < 10000; await delay(250)) { a = await assign(p2); if ((a.rows || []).length && !a.rows[0].up) break; }
  ok(a.open === 1 && a.server === null, 'no new player is placed on closed Server 2 while Server 1 is down (open 1, server null): ' + JSON.stringify({ open: a.open, server: a.server, reason: a.reason }));
  const g = await post(p2, '/api/guest', { deviceId: 'dev-b2' });
  ok(g.status === 403 && g.j.serverClosed === true, 'and Server 2 itself refuses a new player (' + g.status + ')');
}

// ---- C: the page's own code, run in node ----
function extractFn(src, name) {
  const i = src.indexOf('\nfunction ' + name + '(') >= 0 ? src.indexOf('\nfunction ' + name + '(') + 1 : src.indexOf('\nasync function ' + name + '(') + 1;
  if (i <= 0) throw new Error('no function ' + name);
  let depth = 0, j = src.indexOf('{', i), q = null;
  for (; j < src.length; j++) { const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && src[j + 1] === '/') { j = src.indexOf('\n', j); continue; }   // comments may hold quotes (the server's pick)
    if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return src.slice(i, j + 1); } }
  throw new Error('unbalanced ' + name);
}
async function partC() {
  console.log('C. the page: server list and placement (node, no browser)');
  const page = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
  const listSrc = page.match(/\nconst SVR_LIST=\[[\s\S]*?\];/)[0];
  const names = ['svrOn', 'svrFront', 'svrHere', 'svrOpenGet', 'svrOpenSet', 'svrHasSession', 'svrListed', 'svrRecentSet', 'svrAssignFetch', 'svrAssign', 'svrAutoPlace', 'svrPing'];
  function makeCtx(store, net, host, svr) {
    const ls = { _m: new Map(Object.entries(store)), getItem(k) { return this._m.has(k) ? this._m.get(k) : null; }, setItem(k, v) { this._m.set(k, String(v)); }, removeItem(k) { this._m.delete(k); } };
    const c = { localStorage: ls, location: { protocol: 'https:', hostname: host || 'emberweaveheroes.com', replaced: null, replace(u) { this.replaced = u; } },
      window: { EW_SVR: svr || 1 }, console, setTimeout, clearTimeout, Promise, JSON, parseInt, URLSearchParams,
      fetch: async u => { const m = String(u).match(/^https:\/\/([^/]+)(\/[^?]*)/); const r = net(m[1], m[2]); if (!r) throw new Error('down'); return { ok: true, json: async () => r }; },
      ensureGuest: cb => { c.guested = true; }, netGateUpdate: () => {} };
    vm.createContext(c);
    vm.runInContext(listSrc.replace('const SVR_LIST', 'var SVR_LIST') + '\nvar SVR_FRONT="emberweaveheroes.com";\n' + names.map(n => extractFn(page, n)).join('\n'), c);
    return c;
  }
  const hostId = h => h === 'emberweaveheroes.com' ? 1 : +((h.match(/^s(\d)\./) || [])[1] || 0);
  // the picker list: a new device sees only the open server (and where it is now)
  let c = makeCtx({ ew_open: '2' }, () => null);
  ok([1, 2, 3, 4, 5].filter(id => c.svrListed(id)).join() === '1,2', 'a device with no account: the list holds the open server (2) and the one it is on (1) - not 3, 4, 5');
  c = makeCtx({ ew_open: '2', 'ew_acc@s4': JSON.stringify({ token: 'x', id: 'u4' }) }, () => null);
  ok([1, 2, 3, 4, 5].filter(id => c.svrListed(id)).join() === '1,2,4', 'a device that plays on closed Server 4 still sees Server 4 (1,2,4)');
  c = makeCtx({ ew_open: '3', 'ew_acc@s4': JSON.stringify({ token: null, id: null }) }, () => null);
  ok([1, 2, 3, 4, 5].filter(id => c.svrListed(id)).join() === '1,3', 'CONTROL: a signed-out empty Server 4 entry does not list it');
  // v1527 (Phil 12 Dec 2026: all five servers in the table): every server is a row; svrListed now decides which rows can be TAPPED
  ok(extractFn(page, 'svrOpen').includes("SVR_LIST.map(s=>'<button class=\"svrRow\"") && extractFn(page, 'svrOpen').includes('svrListed(id,j&&+j.open)'), 'svrOpen lists every server and lets svrListed decide which can be tapped');
  // placement: the open server when this device reaches it
  const rows = (open) => [1, 2, 3, 4, 5].map(id => ({ id, state: id < open ? 'full' : id === open ? 'open' : 'closed' }));
  const placeWith = async (assignAns, upSet, store) => { const cc = makeCtx(store || {}, (h, p) => {
      const id = hostId(h); if (p === '/api/front/assign') return assignAns ? assignAns(id) : null;
      if (p === '/version.json') return upSet.includes(id) ? { build: 'x' } : null; return null; });
    cc.svrAutoPlace(); for (let i = 0; i < 80 && !cc.location.replaced && !cc.guested; i++) await delay(50); return cc; };
  c = await placeWith(() => ({ ok: true, server: 2, open: 2, rows: rows(2) }), [1, 2, 3, 4, 5]);
  ok(c.location.replaced === '/play?server=2' && c.localStorage.getItem('ew_server') === '2' && c.localStorage.getItem('ew_open') === '2', 'fresh install with Server 2 open: placed on Server 2 (and remembers it is the open one)');
  c = await placeWith(() => ({ ok: true, server: 1, open: 1, rows: rows(1) }), [1, 2, 3, 4, 5]);
  ok(!c.location.replaced && c.guested && c.localStorage.getItem('ew_server') === '1', 'fresh install with Server 1 open: stays on Server 1');
  // Server 1 (the front door) not answering: another server answers with the last known open list
  c = await placeWith(id => id === 1 ? null : { ok: true, server: 3, open: 3, rows: rows(3) }, [2, 3, 4, 5]);
  ok(c.location.replaced === '/play?server=3', 'Server 1 unreachable: Server 2-5 answer, the device goes to open Server 3');
  // the open server answers the others but not this device: the newest full server it reaches, never a closed one
  c = await placeWith(() => ({ ok: true, server: 3, open: 3, rows: rows(3) }), [1, 2, 4, 5]);
  ok(c.location.replaced === '/play?server=2', 'open Server 3 unreachable from this device: the newest full server it reaches (2), never closed 4 or 5');
  // nothing answers at all: Server 1 + the net gate, nothing stored
  c = await placeWith(() => null, [3, 4, 5]);
  ok(!c.location.replaced && c.guested && c.localStorage.getItem('ew_server') === null, 'no server answers the placement: nothing stored, Server 1 and the net gate (no closed server is picked)');
}

// ---- D: the battle helper beside a server that has not opened turns itself shared when that server opens ----
async function partD(ctx) {
  console.log('D. battle helper beside a closed server (server/sim-helper.js)');
  const http = require('http'); const [pf, ph] = [await freePort(), await freePort()];
  let open = '1';
  const fake = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' });
    res.end(req.url.startsWith('/api/front/status') ? JSON.stringify({ ok: true, id: '3', accounts: 0, open }) : JSON.stringify({ strained: false })); });
  await new Promise(r => fake.listen(pf, '127.0.0.1', r)); ctx.fake = fake;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-one1490-h-')); ctx.dirs.push(dir);
  const cfg = path.join(dir, 'helper.json');
  fs.writeFileSync(cfg, JSON.stringify({ key: 'k'.repeat(32), port: ph, host: '127.0.0.1', role: 'dedicated', share: 1, busyCpu: 1.01, nice: 0, serve: ['1'], workers: 1, majorWorkers: 1,
    openUrl: 'http://127.0.0.1:' + pf + '/api/front/status', whenOpen: { role: 'shared', share: 0.5, busyCpu: 0.5, nice: 10, serve: 'any', strainUrl: 'http://127.0.0.1:' + pf + '/internal/strain' } }));
  ctx.h = spawn(process.execPath, ['server/sim-helper.js'], { cwd: root, env: { ...process.env, SIM_HELPER_CONFIG: cfg }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const health = async () => (await J(ph, '/health')).j;
  let h = {}; for (const t0 = Date.now(); Date.now() - t0 < 60000 && !h.ok; await delay(250)) h = await health();
  ok(h.ok && h.role === 'dedicated' && JSON.stringify(h.serves) === '["1"]', 'its server (3) not open: the helper is dedicated, serving Server 1 (' + h.role + ' ' + JSON.stringify(h.serves) + ')');
  await delay(1500); h = await health();
  ok(h.role === 'dedicated', 'CONTROL: still dedicated while open is 1');
  open = '3';
  for (const t0 = Date.now(); Date.now() - t0 < 15000 && h.role !== 'shared'; await delay(500)) h = await health();
  // the shared nice is 10; a process already running nicer (the cluster suite runs every job at nice 19) cannot go below its own nice
  const wantNice = process.platform === 'win32' ? 10 : Math.max(10, os.getPriority(0));
  ok(h.role === 'shared' && h.serves === 'any' && h.priority === wantNice, 'its server opens (open 3): the helper turns shared on its own at nice ' + wantNice + ' (' + h.role + ', serves ' + JSON.stringify(h.serves) + ', priority ' + h.priority + ')');
}

(async () => { const ctx = { dirs: [] };
  try {
    await partA();
    await partB(ctx);
    await partB2(ctx);
    await partC();
    await partD(ctx);
    console.log('test_one_server_open_1490.js: ' + pass + ' checks passed');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of ['s1', 's2', 's3', 'h']) try { await stopped(ctx[k]); } catch (_) {} try { ctx.fake && ctx.fake.close(); } catch (_) {}
    for (const d of ctx.dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
})();
