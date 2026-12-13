// v1527 THE SERVERS TABLE (Phil 12 Dec 2026: "I want low in green, for when its under 1000 online, when its 1000-1500 its orange saying
// Medium, when its 1500-2000 it says High in red, and when its 2000+ it says full" / "make a 4th one that says 'character name' and below
// their commander name will be next to the servers they are on or any server that person has a character on").
// A: the population thresholds - the page's own svrLoad (999 Low, 1000 Medium, 1499 Medium, 1500 High, 1999 High, 2000 Full) + controls.
// B: server/server-chars.js with a fake network: the secret and the account id ride in headers (never the URL), answers are cached,
//    two opens at once make one round of calls, a server that does not answer is "unknown" (and kept for less time).
// C: real servers - Server 1 (accounts) + Server 2 (linked) + a dead Server 3: an account that plays on both sees its name on 1 and 2
//    (asked on either server), 3 unknown; an account made on Server 2 has no Server 1 character (CONTROL: Server 1 holds its account
//    record); a guest sees only its own server; the server-to-server route refuses no secret / a wrong secret / a call through Cloudflare;
//    nobody's names leak to another account.
// Asserts (non-zero exit).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), vm = require('vm');
const { spawn } = require('child_process');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok ' + m); };
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

function extractFn(src, name) {
  const at = src.indexOf('\nfunction ' + name + '('); if (at < 0) throw new Error('no function ' + name);
  const i = at + 1; let depth = 0, j = src.indexOf('{', i), q = null;
  for (; j < src.length; j++) { const c = src[j];
    if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return src.slice(i, j + 1); } }
  throw new Error('unbalanced ' + name);
}

function partA() {
  console.log('A. population thresholds (server/front-door.js loadBand) and the page');
  const FD = require('../server/front-door.js');
  const page = fs.readFileSync(path.join(root, 'emberweave-heroes.html'), 'utf8');
  const c = { t: k => k }; vm.createContext(c); vm.runInContext(page.match(/\nconst SVR_LOADS=\[[^\]]*\];/)[0].replace('const ', 'var ') + '\n' + extractFn(page, 'svrLoadText'), c);
  const want = [[0, 'low'], [999, 'low'], [1000, 'medium'], [1499, 'medium'], [1500, 'high'], [1999, 'high'], [2000, 'full'], [2600, 'full']];
  for (const [n, w] of want) ok(FD.loadBand(n) === w, n + ' online -> ' + w + ' (' + FD.loadBand(n) + ')');
  ok(FD.loadBand(null) === null && FD.loadBand(undefined) === null && FD.loadBand(NaN) === null && FD.loadBand(-1) === null && FD.loadBand('1500') === null,
    'CONTROL: an unknown count (null / missing / NaN / negative / text) shows no tag - never "Low" for a server nobody counted');
  ok(c.SVR_LOADS.join() === 'low,medium,high,full' && ['low', 'medium', 'high', 'full'].map(c.svrLoadText).join() === 'svr.load_low,svr.load_medium,svr.load_high,svr.load_full', 'each level has its own translated word');
  const en = JSON.parse(fs.readFileSync(path.join(root, 'lang', 'en.json'), 'utf8'));
  ok(en['svr.load_low'] === 'Low' && en['svr.load_medium'] === 'Medium' && en['svr.load_high'] === 'High' && en['svr.load_full'] === 'Full', 'English words: Low, Medium, High, Full');
  ok(en['svr.servers'] === 'Servers' && en['svr.col_character'] === 'Character Name' && en['svr.col_population'] === 'Population Online' && en['svr.col_status'] === 'Status', 'column titles: Servers, Character Name, Population Online, Status');
  const open = extractFn(page, 'svrOpen');
  const cols = open.match(/svrCols"><span>'\+t\('([a-z_.]+)'\)\+'<\/span><span>'\+t\('([a-z_.]+)'\)\+'<\/span><span>'\+t\('([a-z_.]+)'\)\+'<\/span><span>'\+t\('([a-z_.]+)'\)/);
  ok(cols && cols.slice(1).join() === 'svr.servers,svr.col_character,svr.col_population,svr.col_status', 'Phil\'s order: Server | Name | Pop | Status (' + (cols && cols.slice(1).join()) + ')');
  ok(open.includes("SVR_LIST.map(s=>'<button class=\"svrRow\"") && !open.includes('SVR_LIST.filter('), 'all five servers are rows (not only the open one + this device\'s)');
  ok(!/(?<!svr)\.(online|held|accounts)\b/.test(open) && open.includes('SVR_LOADS.includes(row.load)'), 'the page shows the band the server sends - it never reads a count (Phil: "they dont need to see how many are online")');
  const row = extractFn(page, 'svrRowIn');
  ok(row.indexOf('svrCName') < row.indexOf('svrCChar') && row.indexOf('svrCChar') < row.indexOf('svrCLoad') && row.indexOf('svrCLoad') < row.indexOf('svrCState'), 'each row\'s cells are in the same order as the titles');
}

async function partB() {
  console.log('B. server/server-chars.js (fake network)');
  const SC = require('../server/server-chars.js');
  let t = 1e6, calls = [], down = new Set(), slow = new Set();
  const fetch = async (u, o) => { calls.push({ u, h: o.headers }); const id = u.match(/\/\/s(\d)/)[1];
    if (down.has(id)) throw new Error('down');
    if (slow.has(id)) await new Promise((r, j) => { o.signal.addEventListener('abort', () => j(new Error('aborted'))); });
    const has = id === '2'; return { ok: true, json: async () => ({ ok: true, has, name: has ? 'xann' : null }) }; };
  const L = SC.createCharLookup({ fetch, now: () => t, secret: () => 'sec-1527', timeoutMs: 300 });
  const peers = [{ id: '2', url: 'http://s2' }, { id: '3', url: 'http://s3' }];
  let v = await L.lookup('gid-a', peers);
  ok(JSON.stringify(v.chars) === '{"2":"xann"}' && v.unknown.length === 0, 'asks every other server: a character on Server 2 named xann, none on 3 (' + JSON.stringify(v) + ')');
  ok(calls.every(c => c.h['x-link-secret'] === 'sec-1527' && c.h['x-gid'] === 'gid-a' && !/gid-a|sec-1527/.test(c.u)), 'the secret and the account id ride in headers, never in the URL');
  const n0 = calls.length; t += 10000; v = await L.lookup('gid-a', peers);
  ok(calls.length === n0 && v.chars['2'] === 'xann', 'opened again 10 s later: answered from the cache, no new calls');
  t += 6000; await L.lookup('gid-a', peers); ok(calls.length === n0 + 2, 'after 15 s it asks again (the popup re-asks every 15 s)');
  const n1 = calls.length; await Promise.all([L.lookup('gid-b', peers), L.lookup('gid-b', peers), L.lookup('gid-b', peers)]);
  ok(calls.length === n1 + 2, 'three opens at once: one round of calls (' + (calls.length - n1) + ')');
  down.add('3'); slow.add('2'); const t0 = Date.now(); v = await L.lookup('gid-c', peers); const ms = Date.now() - t0;
  ok(JSON.stringify(v.unknown) === '["2","3"]' && Object.keys(v.chars).length === 0 && ms < 2000, 'a server down and one too slow (300 ms limit): both unknown, answered in ' + ms + ' ms');
  down.clear(); slow.clear(); const n2 = calls.length; t += 6000; v = await L.lookup('gid-c', peers);
  ok(calls.length === n2 + 2 && v.unknown.length === 0, 'an answer with unknown servers is kept only 5 s, then asked again');
  ok((await L.lookup('', peers)).unknown.length === 0 && (await L.lookup('g', [])).unknown.length === 0, 'no account id or no other servers: nothing asked');
}

function startSrv(port, dbDir, extra) {
  const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: path.join(dbDir, 'db.json'), SIM_WORKERS: '0', NODE_ENV: '',
    REG_PER_MIN: '200', REG_ACCOUNTS_PER_IP: '200', FRONT_CAP: '1', FRONT_POLL_MS: '200', FRONT_COUNT_MS: '250', FRONT_HOLD_MS: '1000',
    FRONT_STALE_MS: '1500', SVR_CHARS_MS: '400', FRONT_FAST_OPEN: '0', ACCOUNT_LINK_SECRET: 'test-link-secret-1527', ...extra };
  delete env.CLOCK_FILE; for (const k of Object.keys(extra)) if (extra[k] === null) delete env[k];
  const child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', d => { if (process.env.ST_DEBUG) process.stderr.write('[' + port + '] ' + d); });
  return child;
}
async function up(port) { for (const t0 = Date.now(); Date.now() - t0 < 60000;) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return true; } catch (_) {} await delay(100); } return false; }
const J = async (port, p, opt) => { try { const r = await fetch('http://127.0.0.1:' + port + p, opt); let j = null; try { j = await r.json(); } catch (_) {} return { status: r.status, j: j || {} }; } catch (e) { return { status: 0, j: {} }; } };
const post = (port, p, b, tok) => J(port, p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-token': tok } : {}) }, body: JSON.stringify(b || {}) });
const mine = (port, tok) => J(port, '/api/servers/mine', { headers: tok ? { 'x-token': tok } : {} });
const stopped = c => new Promise(r => { if (!c || c.exitCode !== null) return r(); const t = setTimeout(() => { try { c.kill('SIGKILL'); } catch (_) {} r(); }, 5000); c.once('exit', () => { clearTimeout(t); r(); }); c.kill(); });

async function partC(ctx) {
  console.log('C. real servers: Server 1 + Server 2 (linked) + a dead Server 3');
  const [p1, p2, pDead] = [await freePort(), await freePort(), await freePort()];
  const list = ['1|http://127.0.0.1:' + p1, '2|http://127.0.0.1:' + p2, '3|http://127.0.0.1:' + pDead].join(',');
  const d1 = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-tbl1527-s1-')), d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-tbl1527-s2-')); ctx.dirs.push(d1, d2);
  ctx.s1 = startSrv(p1, d1, { SERVER_ID: '1', FRONT_SERVERS: list });
  ctx.s2 = startSrv(p2, d2, { SERVER_ID: '2', FRONT_SERVERS: list, ACCOUNT_AUTHORITY: 'http://127.0.0.1:' + p1 });
  ok(await up(p1) && await up(p2), 'Server 1 and Server 2 up');
  const xan = await post(p1, '/api/register', { name: 'xan1527', pass: 'password1527', deviceId: 'dev-xan' });
  ok(!!xan.j.token, 'xan1527 signs up on Server 1');
  await J(p1, '/api/profile', { headers: { 'x-token': xan.j.token } });
  let a = {}; for (const t0 = Date.now(); Date.now() - t0 < 10000 && a.open !== 2; await delay(250)) a = (await J(p1, '/api/front/assign')).j;
  ok(a.open === 2, 'Server 1 reaches its cap (1 online here): Server 2 opens');
  let m0 = await mine(p1, xan.j.token);
  ok(m0.status === 200 && m0.j.chars['1'] === 'xan1527' && !('2' in m0.j.chars) && JSON.stringify(m0.j.unknown) === '[3]', 'before playing on Server 2: only the Server 1 name (' + JSON.stringify(m0.j) + ')');
  const xan2 = await post(p2, '/api/login', { name: 'xan1527', pass: 'password1527', deviceId: 'dev-xan' });
  ok(xan2.status === 200 && !!xan2.j.token, 'xan1527 signs in on Server 2 - a character there');
  await delay(500);   // past the lookup cache (SVR_CHARS_MS 400 here, 15 s live)
  let m = await mine(p1, xan.j.token);
  ok(m.status === 200 && m.j.here === 1 && m.j.chars['1'] === 'xan1527' && m.j.chars['2'] === 'xan1527' && !m.j.chars['3'] && JSON.stringify(m.j.unknown) === '[3]',
    'a character made on Server 2 shows up by itself: asked on Server 1, names on Servers 1 and 2, Server 3 (down) unknown (' + JSON.stringify(m.j) + ')');
  m = await mine(p2, xan2.j.token);
  ok(m.status === 200 && m.j.here === 2 && m.j.chars['1'] === 'xan1527' && m.j.chars['2'] === 'xan1527', 'asked on Server 2: the same two (' + JSON.stringify(m.j.chars) + ')');
  const other = await post(p2, '/api/register', { name: 'other1527', pass: 'password1527', deviceId: 'dev-other' });
  ok(!!other.j.token, 'other1527 signs up on Server 2 (its account is held by Server 1)');
  m = await mine(p2, other.j.token);
  ok(m.status === 200 && m.j.chars['2'] === 'other1527' && !('1' in m.j.chars) && Object.keys(m.j.chars).length === 1,
    'CONTROL: an account that never played on Server 1 has no Server 1 character, though Server 1 holds its account (' + JSON.stringify(m.j.chars) + ')');
  ok(!JSON.stringify(m.j).includes('xan1527'), 'no other player\'s name in the answer');
  const g = await post(p2, '/api/guest', { deviceId: 'dev-guest-1527' });
  const gm = await mine(p2, g.j.token);
  ok(g.j.token && gm.status === 200 && gm.j.guest === true && Object.keys(gm.j.chars).join() === '2', 'a guest: only the server it is on (' + JSON.stringify(gm.j) + ')');
  ok((await mine(p1, null)).status === 401 && (await mine(p1, 'nope')).status === 401, 'no token or a wrong token: 401');
  // Phil: "Obviously they dont need to see how many are online" - no count in anything a player can read
  const numbers = o => JSON.stringify(o).match(/"(online|held|accounts|cap|holdMs|ageMs)":/g) || [];
  const pubA = (await J(p1, '/api/front/assign')).j, pubS1 = (await J(p1, '/api/front/status')).j, pubS2 = (await J(p2, '/api/front/status')).j;
  ok(pubA.ok && pubA.rows.length === 3 && !numbers(pubA).length && pubA.rows.every(r => Object.keys(r).sort().join() === 'id,load,state,up'),
    'public /api/front/assign: each row is only id, state, up and the band - no count (' + JSON.stringify(pubA.rows) + ')');
  ok(pubA.rows[0].load === 'low' && pubA.rows[1].load === 'low' && pubA.rows[2].load === null, 'the band: Servers 1 and 2 Low (a few online), dead Server 3 none');
  ok(!numbers(pubS1).length && !numbers(pubS2).length && String(pubS1.open) === '2' && String(pubS1.id) === '1', 'public /api/front/status: id and the open server only (' + JSON.stringify(pubS1) + ')');
  const sec = { headers: { 'x-link-secret': 'test-link-secret-1527' } };
  const inA = (await J(p1, '/api/front/assign', sec)).j, inS = (await J(p1, '/api/front/status', sec)).j;
  ok(typeof inA.rows[0].online === 'number' && typeof inS.online === 'number' && typeof inS.held === 'number', 'CONTROL: the other servers (link secret) still get the counts the one-open-server rule needs');
  ok((await J(p1, '/api/front/status', { headers: { 'x-link-secret': 'test-link-secret-1527', 'cf-connecting-ip': '1.2.3.4' } })).j.online === undefined, 'the secret through Cloudflare: no counts');
  const prof = (await J(p1, '/api/profile', { headers: { 'x-token': xan.j.token } })).j; const gid = prof.profile && prof.profile.id;
  const ask = (port, h) => J(port, '/api/internal/character', { headers: h });
  ok((await ask(p2, { 'x-gid': gid })).status === 404, 'server-to-server route without the secret: 404');
  ok((await ask(p2, { 'x-gid': gid, 'x-link-secret': 'wrong' })).status === 404, 'with a wrong secret: 404');
  ok((await ask(p2, { 'x-gid': gid, 'x-link-secret': 'test-link-secret-1527', 'cf-connecting-ip': '1.2.3.4' })).status === 404, 'through Cloudflare (cf-connecting-ip), even with the secret: 404');
  let r = await ask(p2, { 'x-gid': gid, 'x-link-secret': 'test-link-secret-1527' });
  ok(r.status === 200 && r.j.has === true && r.j.name === 'xan1527' && Object.keys(r.j).sort().join() === 'has,name,ok', 'with the secret on the LAN: only { has, name } (' + JSON.stringify(r.j) + ')');
  r = await ask(p1, { 'x-gid': '__proto__', 'x-link-secret': 'test-link-secret-1527' });
  ok(r.status === 200 && r.j.has === false, 'CONTROL: a made-up id ("__proto__") has no character');
}

(async () => { const ctx = { dirs: [] };
  try { partA(); await partB(); await partC(ctx); console.log('test_server_table_1527.js: ' + pass + ' checks passed'); }
  catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of ['s1', 's2']) try { await stopped(ctx[k]); } catch (_) {}
    for (const d of ctx.dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
})();
