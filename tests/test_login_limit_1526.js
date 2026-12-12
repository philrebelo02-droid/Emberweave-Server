// v1526 sign-in limit for a shared address (school / cafe / family): only FAILED sign-ins count toward the 15-a-minute limit per address.
//  - 16 sign-ins that work, from one address inside a minute: all 200 (v1525 refused the 16th);
//  - 16 wrong passwords from one address: the 16th is refused by the address limit (429 "Too many attempts");
//  - a sign-in that works takes back only its own hit, never the failures before it (14 wrong + 1 right + 1 wrong = 401, then 429);
//  - the per-account lockout is unchanged: the 11th wrong password for one account is "Too many wrong passwords";
//  - LOGIN_FAILS_ONLY=0 is v1525: the 16th good sign-in is refused.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-login1526-')), dbFile = path.join(dir, 'db.json');
let port, base, child, pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok  ' + m); }, delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start(extra) { const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: dbFile, ...(extra || {}) };
  delete env.CLOCK_FILE; delete env.RL_MUL; if (!extra || !('LOGIN_FAILS_ONLY' in extra)) delete env.LOGIN_FAILS_ONLY;
  child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  for (const t0 = Date.now(); Date.now() - t0 < 60000 && child.exitCode === null;) { try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await delay(100); } throw Error('no start'); }
async function stop() { if (!child) return; child.kill(); for (let i = 0; i < 400 && child.exitCode === null && child.signalCode === null; i++) { if (i === 200) try { child.kill('SIGKILL'); } catch (_) {} await delay(50); } child = null; }
async function login(name, pw) { const r = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, pass: pw }) });
  let j = {}; try { j = await r.json(); } catch (_) {} return { status: r.status, error: j.error || '' }; }
(async () => { try {
  port = await freePort(); base = 'http://127.0.0.1:' + port;
  await start();
  const names = []; for (let i = 0; i < 3; i++) { const n = 'login' + i + 'x'; const r = await fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: n, pass: 'password1' }) });
    const j = await r.json(); assert.ok(j.token, 'register ' + n + ': ' + JSON.stringify(j)); names.push(n); }
  await stop(); await start();   // a fresh process: the address windows are empty
  { const st = []; for (let i = 0; i < 16; i++) st.push((await login(names[i % 3], 'password1')).status);
    ok(st.every(s => s === 200), '16 sign-ins that work from one address inside a minute all succeed (' + st.join(',') + ')'); }
  { const st = []; let last = {}; for (let i = 0; i < 16; i++) { last = await login('nobody' + i + 'z', 'wrongpass'); st.push(last.status); }
    ok(st.slice(0, 15).every(s => s === 401) && st[15] === 429 && /Too many attempts/.test(last.error), '16 wrong passwords from one address: 15 x 401, the 16th is limited (' + st.join(',') + ')'); }
  await stop(); await start();
  { const st = []; for (let i = 0; i < 14; i++) st.push((await login('nobody' + i + 'z', 'wrongpass')).status);
    const good = await login(names[0], 'password1'), w15 = await login('nobodyAz', 'wrongpass'), w16 = await login('nobodyBz', 'wrongpass');
    ok(good.status === 200 && w15.status === 401 && w16.status === 429, 'a sign-in that works takes back only its own hit: 14 wrong + 1 right + 1 wrong = ' + w15.status + ', the next wrong = ' + w16.status); }
  await stop(); await start();
  { const st = []; let last = {}; for (let i = 0; i < 11; i++) { last = await login(names[1], 'wrongpass'); st.push(last.status); }
    ok(st.slice(0, 9).every(s => s === 401) && st[10] === 429 && /wrong passwords/.test(last.error), 'the per-account lockout is unchanged: by the 11th wrong password one account is locked (' + st.join(',') + ')');
    const r = await login(names[1], 'password1'); ok(r.status === 429, 'the locked account stays locked for the right password too (' + r.status + ')'); }
  await stop(); await start({ LOGIN_FAILS_ONLY: '0' });
  { const st = []; for (let i = 0; i < 16; i++) st.push((await login(names[2], 'password1')).status);
    ok(st.slice(0, 15).every(s => s === 200) && st[15] === 429, 'LOGIN_FAILS_ONLY=0 is v1525: the 16th good sign-in is refused (' + st.join(',') + ')'); }
  console.log('test_login_limit_1526.js: ' + pass + ' checks passed, 0 failed');
} catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; } finally { await stop(); } })();
