// v1526 dead calls freed fast: a socket that never finishes its request headers is closed by the server within the headers timeout
// (+ the check interval), not Node's 60 s + 30 s. HTTP_TIMEOUTS=0 = Node's defaults (v1525): the same socket is still open.
//  - a normal request on a keep-alive socket still works; a held-open idle socket is not the subject (keepAliveTimeout is unchanged).
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-http1526-')), dbFile = path.join(dir, 'db.json');
let port, base, child, pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok  ' + m); }, delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
async function start(extra) { const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: dbFile, ...(extra || {}) };
  for (const k of ['HTTP_TIMEOUTS', 'HTTP_HEADERS_TIMEOUT_MS', 'HTTP_REQUEST_TIMEOUT_MS', 'HTTP_CHECK_MS']) if (!extra || !(k in extra)) delete env[k];
  child = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true });
  for (const t0 = Date.now(); Date.now() - t0 < 60000 && child.exitCode === null;) { try { if ((await fetch(base + '/health')).ok) return; } catch (_) {} await delay(100); } throw Error('no start'); }
async function stop() { if (!child) return; child.kill(); for (let i = 0; i < 400 && child.exitCode === null && child.signalCode === null; i++) { if (i === 200) try { child.kill('SIGKILL'); } catch (_) {} await delay(50); } child = null; }
// open a socket, send half a request, report when (ms) the server closed it - or null if still open after waitMs
function halfRequest(waitMs) { return new Promise(res => { const t0 = Date.now(), s = net.connect(port, '127.0.0.1'); let done = false;
  const end = v => { if (done) return; done = true; try { s.destroy(); } catch (_) {} res(v); };
  s.on('connect', () => s.write('GET /health HTTP/1.1\r\nHost: x\r\n'));   // no blank line: the headers never finish
  s.on('data', () => {}); s.on('close', () => end(Date.now() - t0)); s.on('error', () => end(Date.now() - t0));
  setTimeout(() => end(null), waitMs); }); }
// two requests on one keep-alive socket
function keepAliveTwice() { return new Promise((res, rej) => { const s = net.connect(port, '127.0.0.1'); let buf = '', n = 0;
  s.on('connect', () => s.write('GET /health HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n'));
  s.on('data', d => { buf += d; const m = buf.match(/HTTP\/1\.1 200/g); if (m && m.length > n) { n = m.length; if (n === 1) s.write('GET /health HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'); } });
  s.on('close', () => res(n)); s.on('error', rej); setTimeout(() => { s.destroy(); res(n); }, 10000); }); }
(async () => { try {
  port = await freePort(); base = 'http://127.0.0.1:' + port;
  await start({ HTTP_HEADERS_TIMEOUT_MS: '2000', HTTP_CHECK_MS: '500' });
  { const ms = await halfRequest(8000); ok(ms !== null && ms >= 1500 && ms < 4500, 'ON (2 s headers, 0.5 s check): a call that never finishes its headers is closed in ' + ms + ' ms'); }
  { const n = await keepAliveTwice(); ok(n === 2, 'ON: two requests on one keep-alive socket both answered (' + n + ')'); }
  await stop(); await start({ HTTP_TIMEOUTS: '1' });
  { const ms = await halfRequest(8000); ok(ms === null, 'ON defaults (20 s headers): the same call is still open after 8 s (' + ms + ')'); }
  await stop(); await start({ HTTP_TIMEOUTS: '0', HTTP_HEADERS_TIMEOUT_MS: '2000', HTTP_CHECK_MS: '500' });
  { const ms = await halfRequest(8000); ok(ms === null, 'HTTP_TIMEOUTS=0 is v1525 (Node 60 s): the same call is still open after 8 s (' + ms + ')'); }
  console.log('test_http_timeouts_1526.js: ' + pass + ' checks passed, 0 failed');
} catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; } finally { await stop(); } })();
