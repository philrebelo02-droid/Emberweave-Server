// v1526b id-less saves named: player routes that change only the signed-in player (_ME_ONLY_ROUTES - shop, ledger spend/earn, heroes,
// Vault, campaign sweep, academy, ...) save that player instead of asking for a whole-world save (a scan every other save waits behind).
//  - ON: 5 x /api/tx/spend ask for no whole save (DB_STORE_TRACE_FULL fullCallers unchanged);
//  - SAVE_ROUTES_NAMED=0 is v1526: the same calls ask for whole saves;
//  - either way the spends are on disk: after a restart the gold is 5 lower.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
let port, base, child, pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok  ' + m); }, delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start(dbFile, extra) { const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: dbFile, NODE_ENV: 'test', DB_STORE_TRACE_FULL: '1', ...(extra || {}) };
  delete env.CLOCK_FILE; if (!extra || !('SAVE_ROUTES_NAMED' in extra)) delete env.SAVE_ROUTES_NAMED;
  child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  for (const t0 = Date.now(); Date.now() - t0 < 90000 && child.exitCode === null;) { try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await delay(100); } throw Error('no start'); }
async function stop() { if (!child) return; child.kill(); for (let i = 0; i < 400 && child.exitCode === null && child.signalCode === null; i++) { if (i === 200) try { child.kill('SIGKILL'); } catch (_) {} await delay(50); } child = null; }
async function call(method, route, data, token) { const r = await fetch(base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
  let j = {}; try { j = await r.json(); } catch (_) {} j._status = r.status; return j; }
const fullN = s => Object.values((s && s.fullCallers) || {}).reduce((a, v) => a + (typeof v === 'number' ? v : (v && v.n) || 0), 0);
async function one(label, extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-srn1526-')), dbFile = path.join(dir, 'db.json');
  await start(dbFile, extra);
  const reg = await call('POST', '/api/register', { name: 'saver' + label, pass: 'password1' }); assert.ok(reg.token && reg.profile && reg.profile.id, 'register: ' + JSON.stringify(reg).slice(0, 200));
  const id = reg.profile.id; await stop(); await start(dbFile, { ...(extra || {}), ADMIN_IDS: id });
  const tok = (await call('POST', '/api/login', { name: 'saver' + label, pass: 'password1' })).token; assert.ok(tok, 'login');
  { const gr = await call('POST', '/api/admin/led-grant', { gold: 100 }, tok); assert.ok(gr._status === 200, 'led-grant: ' + JSON.stringify(gr).slice(0, 200)); }
  const g0 = (await call('GET', '/api/ledger', null, tok)).gold; assert.ok(g0 >= 5, 'gold to spend: ' + g0);
  await delay(800); const s0 = await call('GET', '/api/dev/save-stats', null, tok); assert.ok(s0._status === 200, 'save-stats: ' + s0._status);
  for (let i = 0; i < 5; i++) { const r = await call('POST', '/api/tx/spend', { what: 'gold', amount: 1, reason: 'test', requestId: label + '-sp' + i }, tok); assert.ok(r.ok, 'spend: ' + JSON.stringify(r).slice(0, 200)); }
  await delay(800); const s1 = await call('GET', '/api/dev/save-stats', null, tok);
  const whole = fullN(s1) - fullN(s0);
  await stop(); await start(dbFile, extra);
  const tok2 = (await call('POST', '/api/login', { name: 'saver' + label, pass: 'password1' })).token, g1 = (await call('GET', '/api/ledger', null, tok2)).gold;
  await stop(); return { whole, g0, g1, by: s1.fullCallers };
}
(async () => { try {
  port = await freePort(); base = 'http://127.0.0.1:' + port;
  const on = await one('on'), off = await one('off', { SAVE_ROUTES_NAMED: '0' });
  console.log('  on:  ' + JSON.stringify({ whole: on.whole, g0: on.g0, g1: on.g1 }));
  console.log('  off: ' + JSON.stringify({ whole: off.whole, g0: off.g0, g1: off.g1 }));
  ok(off.whole >= 1, 'SAVE_ROUTES_NAMED=0 is v1526: 5 spends asked for ' + off.whole + ' whole-world save(s)');
  ok(on.whole === 0, 'ON: 5 spends asked for no whole-world save (' + on.whole + ')');
  ok(on.g1 === on.g0 - 5 && off.g1 === off.g0 - 5, 'the spends are on disk either way: after a restart the gold is 5 lower (on ' + on.g0 + ' -> ' + on.g1 + ', off ' + off.g0 + ' -> ' + off.g1 + ')');
  console.log('test_save_routes_named_1526.js: ' + pass + ' checks passed, 0 failed');
} catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; } finally { await stop(); } })();
