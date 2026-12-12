'use strict';
/* v1526c SAVE_NAMED_BYPASS through the server: a whole-world scan is held open 20 s (DB_STORE_SCAN_HOLD_MS; started by an id-less save -
   the admin notice clear), then a route that saves only its player (POST /api/guild-war/lines with no lines: writeDB([me.id])) is timed.
   ON: its reply comes in under 1 s while the scan is still open (the server cuts the named batch past the scan). SAVE_NAMED_BYPASS=0: the
   reply waits for the scan (v1526b). The admin notice reply itself does not wait for its save (a timer save). The boot's own save is let
   finish first (it is held too) so the named batch meets only the notice's scan. save-stats namedHeld says why a batch waited. */
const assert = require('assert'), path = require('path'), fs = require('fs'), os = require('os'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; console.log('  ok   ' + m); };
const HOLD = 20000;
async function freePort() { const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const n = s.address().port; await new Promise(r => s.close(r)); return n; }
function fixture(dir) {
  const f = { db: path.join(dir, 'db.json'), child: null, base: null, log: '' };
  f.req = async (method, route, data, token) => { const r = await fetch(f.base + route, { method, headers: { ...(token ? { 'x-token': token } : {}), ...(data ? { 'content-type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined });
    return r.json().catch(() => ({ status: r.status })); };
  f.start = async (adminId, env) => { const n = await freePort(); f.base = 'http://127.0.0.1:' + n;
    f.child = spawn(process.execPath, ['server.js'], { cwd: root, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, PORT: String(n), DB_FILE: f.db, ADMIN_IDS: adminId || '', NODE_ENV: 'test',
      REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000', DATABASE_URL: '', DB_STORE: 'split', ...(env || {}) } });
    f.child.stderr.on('data', d => { f.log = (f.log + d).slice(-3000); });
    for (const t0 = Date.now(); Date.now() - t0 < 120000;) { if (f.child.exitCode !== null) throw Error('server exited: ' + f.log); try { if ((await fetch(f.base + '/health')).ok) return; } catch (_) {} await sleep(150); }
    throw Error('server not ready: ' + f.log); };
  f.stop = async () => { if (!f.child || f.child.exitCode !== null) return; const ex = new Promise(r => f.child.once('exit', r)); f.child.kill(); await Promise.race([ex, sleep(30000)]); };
  return f;
}
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-npsh-')), out = {}; const live = [];
  try {
    for (const mode of ['ON', 'OFF']) {
      const dir = path.join(tmp, mode); fs.mkdirSync(dir); const F = fixture(dir); live.push(F);
      await F.start('', {}); const dev = await F.req('POST', '/api/register', { name: 'nps' + mode, pass: 'password1' }); assert.ok(dev.token, JSON.stringify(dev));
      await F.stop(); await F.start(dev.profile.id, { DB_STORE_SCAN_HOLD_MS: String(HOLD), SAVE_NAMED_BYPASS: mode === 'ON' ? '1' : '0' });
      const sv = async () => (await F.req('GET', '/api/dev/save-stats', null, dev.token)).store || {};
      await sleep(1500);
      for (let t0 = Date.now(), quiet = 0; quiet < 3; ) { const s = await sv(); quiet = (!s.planKind && !s.scanHeld) ? quiet + 1 : 0; if (Date.now() - t0 > 90000) throw Error(mode + ': the boot save never finished'); await sleep(300); }
      const n0 = (await sv()).scans | 0, tScan = Date.now();
      await F.req('POST', '/api/admin/notice', { clear: true }, dev.token);   // an id-less save: a whole-world scan, held
      let held = null; for (const t0 = Date.now(); !(held && held.n > n0); ) { if (Date.now() - t0 > 30000) throw Error(mode + ': the scan never reached its hold'); await sleep(100); held = (await sv()).scanHeld; }
      const t0 = Date.now(), r = await F.req('POST', '/api/guild-war/lines', { lines: [] }, dev.token), namedMs = Date.now() - t0;
      const s0 = await sv(), openAtReply = !!(s0.scanHeld && s0.scanHeld.n === held.n);
      for (const t1 = Date.now(); (await sv()).planKind; ) { if (Date.now() - t1 > 60000) break; await sleep(200); }
      const s1 = await F.req('GET', '/api/dev/save-stats', null, dev.token), scanMs = Date.now() - tScan;
      out[mode] = { namedMs, ok: !!(r && r.ok), openAtReply, scanMs, namedPastScan: s1.namedPastScan | 0, namedHeld: s1.namedHeld || null, namedDuringScan: (s1.store || {}).namedDuringScan || null };
      console.log('MEASURED ' + mode + ': ' + JSON.stringify(out[mode]));
      await F.stop();
    }
    ok(out.ON.ok && out.OFF.ok, 'the named route answered ok in both runs');
    ok(out.ON.scanMs >= HOLD - 2000 && out.OFF.scanMs >= HOLD - 2000, '(setup) the scan was held open: ' + out.ON.scanMs + ' / ' + out.OFF.scanMs + ' ms');
    ok(out.ON.namedPastScan >= 1 && !out.OFF.namedPastScan, 'ON: the named batch was cut past the scan (' + out.ON.namedPastScan + 'x); OFF: never');
    ok(out.ON.namedMs < 1000 && out.ON.openAtReply, 'ON: a named save\'s reply came in ' + out.ON.namedMs + ' ms while the scan was still open');
    ok(out.OFF.namedMs >= 5000, 'SAVE_NAMED_BYPASS=0: it waited for the scan, ' + out.OFF.namedMs + ' ms (v1526b)');
    console.log('PASS test_named_past_scan_http_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const f of live) { try { await f.stop(); } catch (_) {} } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
})();
