// v1526f HOT ROUTES SCOPED (SAVE_ROUTES_SCOPED, server.js). Launch drill run C: 3,941 whole-world scans in 80 min on S1 (each walks every
// player - 36% of the game thread). pool/wish, signin/claim, skill/upgrade and comp/claim change only their own player and now name it,
// so a save inside them that names nobody saves that player instead of asking for a whole-world save.
//  - ON: a sign-in claim, a 10x gold wish, a skill upgrade and a compensation claim ask for no whole-world save (DB_STORE_TRACE_FULL);
//  - SAVE_ROUTES_SCOPED=0 is v1526e: the same four calls ask for at least one;
//  - either way the changes are on disk: after a restart the gold the wish took is still gone and today's sign-in is already claimed.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
let port, base, child, pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok  ' + m); }, delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start(dbFile, extra) { const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: dbFile, NODE_ENV: 'test', DB_STORE_TRACE_FULL: '1', RL_MUL: '1000', ...(extra || {}) };
  delete env.CLOCK_FILE; if (!extra || !('SAVE_ROUTES_SCOPED' in extra)) delete env.SAVE_ROUTES_SCOPED;
  child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  for (const t0 = Date.now(); Date.now() - t0 < 90000 && child.exitCode === null;) { try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await delay(100); } throw Error('no start'); }
async function stop() { if (!child) return; child.kill(); for (let i = 0; i < 400 && child.exitCode === null && child.signalCode === null; i++) { if (i === 200) try { child.kill('SIGKILL'); } catch (_) {} await delay(50); } child = null; }
async function call(method, route, data, token) { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {} j._status = r.status; return j; }
const timerKey = k => /Timeout|listOnTimeout|processTimers|_sweepIfDue|_armDirty|setInterval|bootFinish/.test(k);
const fullN = s => Object.entries((s && s.fullCallers) || {}).filter(([k]) => !timerKey(k)).reduce((a, [, v]) => a + (typeof v === 'number' ? v : (v && v.n) || 0), 0);
async function one(label, extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-rsc1526-')), dbFile = path.join(dir, 'db.json'), name = 'scoped' + label;
  await start(dbFile, extra);
  const reg = await call('POST', '/api/register', { name, pass: 'password1' }); assert.ok(reg.token && reg.profile && reg.profile.id, 'register: ' + JSON.stringify(reg).slice(0, 200));
  const id = reg.profile.id; await stop(); await start(dbFile, { ...(extra || {}), ADMIN_IDS: id });
  const tok = (await call('POST', '/api/login', { name, pass: 'password1' })).token; assert.ok(tok, 'login');
  { const gr = await call('POST', '/api/admin/led-grant', { gold: 50000 }, tok); assert.ok(gr._status === 200, 'led-grant: ' + JSON.stringify(gr).slice(0, 200)); }
  const led0 = await call('GET', '/api/ledger', null, tok), hero = Object.keys((led0.heroes || led0.heroLv || {})).concat(['vael'])[0];
  await delay(1500); const s0 = await call('GET', '/api/dev/save-stats', null, tok); assert.ok(s0._status === 200, 'save-stats: ' + s0._status);
  const r = {};
  r.signin = await call('POST', '/api/signin/claim', { requestId: 'si-' + label }, tok);
  r.wish = await call('POST', '/api/pool/wish', { pool: 'gold', n: 10, requestId: 'wi-' + label }, tok);
  r.skill = await call('POST', '/api/skill/upgrade', { key: hero, idx: 0, requestId: 'sk-' + label }, tok);
  r.comp = await call('POST', '/api/comp/claim', { id: 'no-such-comp', requestId: 'co-' + label }, tok);
  await delay(800); const s1 = await call('GET', '/api/dev/save-stats', null, tok);
  const whole = fullN(s1) - fullN(s0), goldMem = (await call('GET', '/api/ledger', null, tok)).gold;
  await stop(); await start(dbFile, extra);
  const tok2 = (await call('POST', '/api/login', { name, pass: 'password1' })).token, goldDisk = (await call('GET', '/api/ledger', null, tok2)).gold;
  const again = await call('POST', '/api/signin/claim', { requestId: 'si2-' + label }, tok2);
  await stop();
  return { whole, status: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v._status + (v.ok === false ? ':' + v.error : '')])), wishOk: !!(r.wish && r.wish.ok), signinOk: !!(r.signin && r.signin.ok),
    gold0: led0.gold, goldMem, goldDisk, againRefused: again._status === 400 && /Already/.test(String(again.error || '')), by: s1.fullCallers };
}
(async () => { try {
  port = await freePort(); base = 'http://127.0.0.1:' + port;
  const on = await one('on'), off = await one('off', { SAVE_ROUTES_SCOPED: '0' });
  console.log('MEASURED on:  ' + JSON.stringify(on));
  console.log('MEASURED off: ' + JSON.stringify(off));
  ok(on.signinOk && on.wishOk && off.signinOk && off.wishOk, 'the sign-in claim and the 10x gold wish worked in both runs (' + JSON.stringify(on.status) + ')');
  ok(off.whole >= 1, 'SAVE_ROUTES_SCOPED=0 is v1526e: the four calls asked for ' + off.whole + ' whole-world save(s)');
  ok(on.whole === 0, 'ON: the four calls asked for no whole-world save (' + on.whole + ')');
  ok(on.goldMem < on.gold0 && on.goldDisk === on.goldMem && off.goldDisk === off.goldMem, 'on disk either way: after a restart the gold is what the wish left (on ' + on.gold0 + ' -> ' + on.goldMem + ' -> ' + on.goldDisk + ', off ' + off.goldMem + ' -> ' + off.goldDisk + ')');
  ok(on.againRefused && off.againRefused, "on disk either way: after a restart today's sign-in is already claimed");
  console.log('PASS test_routes_scoped_1526 (' + pass + ' checks)');
} catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; } finally { await stop(); } })();
