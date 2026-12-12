// v1526f SIGN-UP FIXES (server.js /api/register, newPlayerRefusal).
// A. FRONT_SIGNUP_AFTER - launch drill run A: S1 ended at 2,529 on a 2,000 cap. A sign-up took its placement back BEFORE the password hash,
//    then waited 20-29 s in the hash line counted nowhere (not placed, not online), so more players were sent to S1. Now the placement is
//    taken back when the account exists. A real Server 1 (cap 50, one hash at a time): one placed player signs up behind 40 others in the
//    hash line -
//    ON: it stays counted as placed the whole time it waits, and is taken back once its account exists;
//    CONTROL FRONT_SIGNUP_AFTER=0 (v1526e): it drops out of the count while it waits.
// B. REG_NAME_FIRST - run A: 597 bots looped on 409 'name taken', each after a whole hash. With the hash line busy, a taken name is
//    refused at once (ON) instead of after the line (CONTROL REG_NAME_FIRST=0).
// Asserts, exits non-zero.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process');
const root = path.join(__dirname, '..');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok  ' + m); }, delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const kids = [], dirs = [];
async function server(extra) {
  const port = await freePort(), dead = await freePort(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-sua1526-')); dirs.push(dir);
  const env = { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: path.join(dir, 'db.json'), SIM_WORKERS: '0', NODE_ENV: '',
    REG_PER_MIN: '500', REG_ACCOUNTS_PER_IP: '500', HASH_CONCURRENCY: '1', SERVER_ID: '1', FRONT_CAP: '50', FRONT_POLL_MS: '200', FRONT_COUNT_MS: '250',
    FRONT_HOLD_MS: '4000', FRONT_STALE_MS: '1500', FRONT_PLACE_PER_KEY: '1', FRONT_FAST_OPEN: '1',
    FRONT_SERVERS: '1|http://127.0.0.1:' + port + ',2|http://127.0.0.1:' + dead + '|5', ...extra };
  delete env.CLOCK_FILE; delete env.FRONT_SIGNUP_AFTER; delete env.REG_NAME_FIRST; Object.assign(env, extra);
  const c = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: 'ignore', windowsHide: true }); kids.push(c);
  const b = 'http://127.0.0.1:' + port;
  for (const t0 = Date.now(); Date.now() - t0 < 60000; await delay(100)) { try { if ((await fetch(b + '/api/health')).ok) break; } catch (_) {} }
  await delay(500);
  const J = async (p, opt) => { const t0 = Date.now(); try { const r = await fetch(b + p, opt); let j = {}; try { j = await r.json(); } catch (_) {} return { status: r.status, j, ms: Date.now() - t0 }; } catch (e) { return { status: 0, j: {}, ms: Date.now() - t0 }; } };
  const reg = (name, ip) => J('/api/register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ name, pass: 'password1526', deviceId: 'd-' + name }) });
  const st = async () => (await J('/api/front/status')).j;
  const stop = () => new Promise(r => { if (c.exitCode !== null) return r(); c.once('exit', r); c.kill('SIGKILL'); setTimeout(r, 3000); });
  return { J, reg, st, stop };
}
async function partA(label, extra) {
  const S = await server(extra);
  await S.J('/api/front/assign', { headers: { 'x-forwarded-for': '10.7.7.7' } });
  let s = await S.st(); assert.ok(s.placed === 1, 'setup: one placement (' + JSON.stringify(s) + ')');
  const line = Array.from({ length: 40 }, (_, i) => S.reg('sua' + label + 'q' + i, '10.8.0.' + (i + 1)));   // 40 sign-ups ahead in the hash line (longer than the 2 x FRONT_COUNT_MS = 500 ms hold, so the control shows the drop)
  await delay(30); let done = false; const t0 = Date.now(); const mine = S.reg('sua' + label + 'me', '10.7.7.7').then(r => { done = true; return r; });
  const seen = []; await delay(150);
  while (!done) { const x = await S.st(); if (!done) seen.push(x.placed); await delay(25); }
  const r = await mine, waited = Date.now() - t0; await Promise.all(line); await delay(600); s = await S.st();
  await S.stop();
  return { ok: r.status === 200 && !!r.j.token, waited, seen: seen.length, minPlaced: Math.min(...seen), maxPlaced: Math.max(...seen), after: s.placed };
}
async function partB(label, extra) {
  const S = await server(extra);
  const first = await S.reg('tkn' + label, '10.9.0.1'); assert.ok(first.status === 200, 'setup: the name is made (' + first.status + ' ' + JSON.stringify(first.j) + ')');   // names are 10 letters at most (v1510)
  const line = Array.from({ length: 12 }, (_, i) => S.reg('sua' + label + 'b' + i, '10.9.1.' + (i + 1)));
  await delay(30); const dup = await S.reg('tkn' + label, '10.9.0.2'); await Promise.all(line); await S.stop();
  return { status: dup.status, ms: dup.ms };
}
(async () => {
  try {
    const on = await partA('on', {}), off = await partA('off', { FRONT_SIGNUP_AFTER: '0' });
    console.log('MEASURED A on:  ' + JSON.stringify(on)); console.log('MEASURED A off: ' + JSON.stringify(off));
    ok(on.ok && off.ok && on.seen >= 3 && off.seen >= 3, 'the placed player signed up behind 40 others in both runs (waited ' + on.waited + ' / ' + off.waited + ' ms, ' + on.seen + ' / ' + off.seen + ' looks)');
    ok(on.minPlaced === 1, 'ON: counted as placed the whole time it waited in the hash line (placed ' + on.minPlaced + '-' + on.maxPlaced + ')');
    ok(on.after === 0, 'ON: taken back once its account exists (placed ' + on.after + ' after)');
    ok(off.minPlaced === 0, 'CONTROL FRONT_SIGNUP_AFTER=0 (v1526e): it dropped out of the count while waiting (placed ' + off.minPlaced + '-' + off.maxPlaced + ')');
    const bOn = await partB('on', {}), bOff = await partB('off', { REG_NAME_FIRST: '0' });
    console.log('MEASURED B on:  ' + JSON.stringify(bOn)); console.log('MEASURED B off: ' + JSON.stringify(bOff));
    ok(bOn.status === 409 && bOff.status === 409, 'a taken name is refused either way (' + bOn.status + ' / ' + bOff.status + ')');
    ok(bOn.ms < 300 && bOff.ms > bOn.ms + 300, 'ON: refused before the hash line - ' + bOn.ms + ' ms (CONTROL REG_NAME_FIRST=0: ' + bOff.ms + ' ms, after the line)');
    console.log('PASS test_signup_after_1526 (' + pass + ' checks)');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { for (const k of kids) { try { k.kill('SIGKILL'); } catch (_) {} } await delay(300); for (const d of dirs) try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) {} }
})();
