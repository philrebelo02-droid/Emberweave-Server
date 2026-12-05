// v1491 SIGN-IN HASHES ON THE HELPERS (Phil 4 Dec 2026: "Increase the amount of players we can do if possible ... Less lag for players
// also"). Server 1 topped out at ~34 password sign-ins / new accounts a second (4 local hash slots). When its own slots are full a
// password hash now goes to a battle helper that offers hashing, sealed both ways. Checks:
//   - the wire (server/hash-wire.js): seal/open round trip; a changed byte, the wrong key or the wrong direction does not open; the
//     RFC 7914 PBKDF2 self-test; only the job shapes the server makes are accepted;
//   - a real server (HASH_CONCURRENCY 1) + a real helper (sim-helper.js, hash 4): 40 parallel sign-ups and 40 parallel sign-ins all
//     work, the helper did some of the hashes, every stored hash equals pbkdf2Sync(password, salt, 210000) worked out here, a wrong
//     password is still refused, the helper's logs and the wire carry no password (a recording proxy sits between them);
//   - the helper refuses a wrong key (401) and a server with the wrong key still signs everyone in (its own slots);
//   - a helper with no `hash` in its config is never sent a password (404 on /hash, server remote count 0);
//   - a helper that answers a wrong hash is caught by the spot check (HASH_SPOT_EVERY=1) and is not asked again;
//   - the main thread answers (health p99) during a 120-sign-up burst.
// Usage: node tests/test_signin_hash_helpers_1491.js [repo dir]
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), http = require('http'), net = require('net'), crypto = require('crypto');
const dir = process.argv[2] || path.join(__dirname, '..');
const R = require(path.join(dir, 'tests', 'helpers', 'split-rig.cjs'));
const WS = require(path.join(dir, 'server', 'world-store.js'));
const W = require(path.join(dir, 'server', 'hash-wire.js'));
const ok = R.ok, sleep = R.sleep;
const KEY = 'helper-key-1491-0123456789abcdef';
const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : null; };
const kids = new Set(); process.on('exit', () => { for (const c of kids) { try { c.kill('SIGKILL'); } catch (e) {} } });

async function helper(cfgExtra, tag) {
  const port = await R.freePort(), cfgf = path.join(os.tmpdir(), 'v1491-helper-' + tag + '-' + process.pid + '.json');
  fs.writeFileSync(cfgf, JSON.stringify(Object.assign({ key: KEY, port, host: '127.0.0.1', workers: 2, majorWorkers: 2, busyCpu: 1, majorBusyCpu: 1, nice: 0 }, cfgExtra)));
  let log = '';
  const c = cp.spawn(process.execPath, [path.join(dir, 'server', 'sim-helper.js')], { cwd: dir, env: Object.assign({}, process.env, { SIM_HELPER_CONFIG: cfgf }), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  kids.add(c); c.stdout.on('data', d => { log += d; }); c.stderr.on('data', d => { log += d; });
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 600; i++) { try { const j = await (await fetch(url + '/health')).json(); if (j.ready > 0) return { url, port, c, log: () => log, health: async () => (await fetch(url + '/health')).json(), kill: () => { c.kill('SIGKILL'); kids.delete(c); try { fs.unlinkSync(cfgf); } catch (e) {} } }; } catch (e) {} await sleep(200); }
  throw Error('helper not ready: ' + log);
}
// a TCP proxy that records every byte the server sends to the helper and back
async function recorder(target) {
  const port = await R.freePort(); let bytes = [];
  const s = net.createServer(a => { const b = net.connect(target, '127.0.0.1'); a.on('data', d => { bytes.push(d); b.write(d); }); b.on('data', d => { bytes.push(d); a.write(d); });
    a.on('error', () => b.destroy()); b.on('error', () => a.destroy()); a.on('close', () => b.end()); b.on('close', () => a.end()); });
  await new Promise(r => s.listen(port, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + port, text: () => Buffer.concat(bytes).toString('latin1'), close: () => s.close() };
}
// a helper that lies: right key, right seal, wrong hash
async function liar() {
  const port = await R.freePort(); let asked = 0;
  const s = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => {
    if (req.url.startsWith('/health')) { res.end(JSON.stringify({ ok: true, fp: 'x', ready: 0, limit: 1, hash: 4, serves: 'any' })); return; }
    if (req.url === '/hash') { asked++; const job = W.open(KEY, 'job', JSON.parse(b).sealed);   // answers after the local hashes are done, so a local slot is free for the spot check
      setTimeout(() => res.end(JSON.stringify({ sealed: W.seal(KEY, 'ans', { n: job.n, hash: '0'.repeat(64) }) })), 1500); return; }
    res.statusCode = 404; res.end('{}'); }); });
  await new Promise(r => s.listen(port, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + port, asked: () => asked, close: () => s.close() };
}
async function stats(S, A) { return (await S.req('GET', '/api/dev/save-stats', null, A)).body; }
async function burst(S, n, tag, ipBase, fn) { return Promise.all(Array.from({ length: n }, (_, i) => fn(i, '10.' + ipBase + '.' + (i >> 8) + '.' + ((i & 255) + 1)))); }

(async () => {
  console.log('== the wire');
  { const m = W.seal(KEY, 'job', { pass: 'secret-pass', salt: 'ab', iters: 210000, n: 'x1' });
    ok(JSON.stringify(m).indexOf('secret-pass') < 0, 'a sealed job does not carry the password readable');
    ok(W.open(KEY, 'job', m).pass === 'secret-pass', 'it opens with the key and direction it was sealed with');
    let bad = 0; const t = Object.assign({}, m, { ct: Buffer.from(Buffer.from(m.ct, 'base64').map((b, i) => i === 3 ? b ^ 1 : b)).toString('base64') });
    for (const f of [() => W.open(KEY, 'ans', m), () => W.open(KEY + 'x', 'job', m), () => W.open(KEY, 'job', t), () => W.open(KEY, 'job', { v: 1 })]) { try { f(); } catch (e) { bad++; } }
    ok(bad === 4, 'the wrong direction, the wrong key, a changed byte or a broken message do not open (' + bad + '/4)');
    ok(W.selfTest(), 'PBKDF2 self-test (RFC 7914 vector) passes on this Node');
    ok(W.jobOk({ pass: 'p', salt: 'a', iters: 210000, n: 'x' }) && W.jobOk({ pass: 'p', salt: 'a', iters: 60000, n: 'x' }) && !W.jobOk({ pass: 1, salt: 'a', iters: 210000, n: 'x' })
      && !W.jobOk({ pass: 'p', salt: 'a', iters: 10, n: 'x' }) && !W.jobOk({ pass: 'p', salt: 'a', iters: 210000.5, n: 'x' }) && !W.jobOk({ pass: 'p'.repeat(5000), salt: 'a', iters: 210000, n: 'x' }),
      'only the job shapes the server makes are accepted (210k / 60k, string password and salt)'); }

  console.log('== a server with one hash slot + a hashing helper behind a recording proxy');
  const H = await helper({ hash: 4 }, 'h');
  const hh = await H.health(); ok(hh.hash === 4, 'the helper offers 4 sign-in hashes at once (/health hash ' + hh.hash + ')');
  const rec = await recorder(H.port);
  const S = await R.server({ env: { HASH_CONCURRENCY: '1', SIM_WORKERS: '1', SIM_HELPERS: rec.url + '|1|live|0', SIM_HELPER_KEY: KEY, SERVER_ID: '1', HASH_SPOT_EVERY: '1000', REG_PER_MIN: '5000', REG_ACCOUNTS_PER_IP: '5000' } });
  const B = await R.boot(S, 'hz', 0, { world: false });
  await sleep(6000);   // the pool's first helper polls
  const PW = i => 'Pw-1491-' + i + '-' + crypto.randomBytes(3).toString('hex');
  const users = Array.from({ length: 40 }, (_, i) => ({ name: 'hz' + i + 'x', pass: PW(i) }));
  const reg = await burst(S, 40, 'r', 71, (i, ip) => S.req('POST', '/api/register', { name: users[i].name, pass: users[i].pass }, null, ip));
  ok(reg.every(r => r.status === 200 && r.body.token), '40 parallel sign-ups all made their account (' + reg.filter(r => r.body.token).length + '/40)');
  let st = await stats(S, B.A); const sh = st.signup.hash;
  ok(sh.remote > 0 && sh.remoteDone > 0, 'the helper worked out some of them (sent ' + sh.remote + ', done ' + sh.remoteDone + ', failed ' + sh.remoteFailed + ')');
  ok((await H.health()).hashes > 0, 'the helper counts its hashes (' + (await H.health()).hashes + ')');
  const login = await burst(S, 40, 'l', 72, (i, ip) => S.req('POST', '/api/login', { name: users[i].name, pass: users[i].pass }, null, ip));
  ok(login.every(r => r.status === 200 && r.body.token), '40 parallel sign-ins with the right password all work (' + login.filter(r => r.body.token).length + '/40)');
  const wrong = await burst(S, 12, 'w', 73, (i, ip) => S.req('POST', '/api/login', { name: users[i].name, pass: users[i].pass + 'x' }, null, ip));
  ok(wrong.every(r => r.status === 401), '12 parallel wrong passwords are all refused');
  st = await stats(S, B.A); ok(st.signup.hash.remoteDone >= sh.remoteDone + 5, 'sign-ins went to the helper too (done ' + st.signup.hash.remoteDone + ')');
  ok(st.signup.hash.n >= 92, 'every hash was made (local + helper = ' + st.signup.hash.n + ')');
  await R.quiet(() => stats(S, B.A)); await S.stop(); await sleep(500);
  const w = WS.readWorld(S.db); let same = 0;
  for (const u of users) { const id = Object.keys(w.users).find(k => w.users[k].name === u.name), x = w.users[id];
    if (x && x.iters === 210000 && crypto.pbkdf2Sync(u.pass, x.salt, 210000, 32, 'sha256').toString('hex') === x.hash) same++; }
  ok(same === 40, 'every stored hash = pbkdf2Sync(password, salt, 210000, 32, sha256) worked out here: same strength, same bytes (' + same + '/40)');
  const wire = rec.text(), logs = H.log() + S.log();
  ok(users.every(u => wire.indexOf(u.pass) < 0), 'no password crossed the wire readable (' + wire.length + ' bytes recorded between server and helper)');
  ok(/\/hash/.test(wire), 'the recording did see the /hash calls');
  ok(users.every(u => logs.indexOf(u.pass) < 0), 'no password in the helper or server logs');
  rec.close();

  console.log('== wrong key: the helper refuses, the server signs everyone in itself');
  { const r = await fetch(H.url + '/hash', { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper-key': 'nope' }, body: '{}' });
    ok(r.status === 401, 'the helper answers 401 to a wrong key');
    const S2 = await R.server({ env: { HASH_CONCURRENCY: '1', SIM_WORKERS: '1', SIM_HELPERS: H.url + '|1|live|0', SIM_HELPER_KEY: 'wrong-key-0123456789abcdefgh', SERVER_ID: '1', REG_PER_MIN: '5000', REG_ACCOUNTS_PER_IP: '5000' } });
    const B2 = await R.boot(S2, 'hk', 0, { world: false }); await sleep(6000);
    const rr = await burst(S2, 16, 'k', 74, (i, ip) => S2.req('POST', '/api/register', { name: 'hk' + i + 'y', pass: 'password-' + i }, null, ip));
    ok(rr.every(r => r.status === 200 && r.body.token), '16 parallel sign-ups all made (' + rr.filter(r => r.body.token).length + '/16)');
    const s2 = await stats(S2, B2.A); ok(s2.signup.hash.remoteDone === 0, 'none was hashed by the helper (remote done ' + s2.signup.hash.remoteDone + ', failed ' + s2.signup.hash.remoteFailed + ')');
    await S2.kill(); }
  H.kill();

  console.log('== a helper without `hash` is never sent a password');
  { const H0 = await helper({}, 'h0'); ok((await H0.health()).hash === 0, 'it offers no hashing (/health hash 0)');
    const r = await fetch(H0.url + '/hash', { method: 'POST', headers: { 'content-type': 'application/json', 'x-helper-key': KEY }, body: '{}' }); ok(r.status === 404, '/hash answers 404 there');
    const S3 = await R.server({ env: { HASH_CONCURRENCY: '1', SIM_WORKERS: '1', SIM_HELPERS: H0.url + '|1|live|0', SIM_HELPER_KEY: KEY, SERVER_ID: '1', REG_PER_MIN: '5000', REG_ACCOUNTS_PER_IP: '5000' } });
    const B3 = await R.boot(S3, 'h0', 0, { world: false }); await sleep(6000);
    const rr = await burst(S3, 16, 'z', 75, (i, ip) => S3.req('POST', '/api/register', { name: 'h0' + i + 'z', pass: 'password-' + i }, null, ip));
    ok(rr.every(r => r.body.token), '16 parallel sign-ups all made');
    const s3 = await stats(S3, B3.A); ok(s3.signup.hash.remote === 0, 'the server sent it nothing (remote ' + s3.signup.hash.remote + ')');
    await S3.kill(); H0.kill(); }

  console.log('== a helper that answers a wrong hash is caught by the spot check and dropped');
  { const L = await liar();
    const S4 = await R.server({ env: { HASH_CONCURRENCY: '2', SIM_WORKERS: '1', SIM_HELPERS: L.url + '|1|live|0', SIM_HELPER_KEY: KEY, SERVER_ID: '1', HASH_SPOT_EVERY: '1', REG_PER_MIN: '5000', REG_ACCOUNTS_PER_IP: '5000' } });
    const B4 = await R.boot(S4, 'hl', 1, { world: false });   // one player (hlP0) signs in below: a sign-in as the admin would end the admin's own session await sleep(6000);
    let s4 = null;
    for (let round = 0; round < 12; round++) {
      await burst(S4, 3, 'q', 76, (i, ip) => S4.req('POST', '/api/login', { name: 'hlP0', pass: 'password1' }, null, ip));
      await sleep(400); s4 = await stats(S4, B4.A); if (s4.signup.hash.spotMismatch > 0) break; }
    ok(s4.signup.hash.spotMismatch === 1, 'the spot check found the wrong answer (mismatches ' + s4.signup.hash.spotMismatch + ', helper asked ' + L.asked() + ')');
    ok(s4.battles.pool.hash.disabled === 1, 'that helper is off for hashing (disabled ' + s4.battles.pool.hash.disabled + ')');
    const asked = L.asked();
    const rr = await burst(S4, 12, 'q', 77, (i, ip) => S4.req('POST', '/api/login', { name: 'hlP0', pass: 'password1' }, null, ip));
    ok(rr.every(r => r.status === 200), 'after it, 12 parallel sign-ins with the right password all work');
    ok(L.asked() === asked, 'and the lying helper was not asked again (' + L.asked() + ' = ' + asked + ')');
    await S4.kill(); L.close(); }

  console.log('== the main thread answers during a sign-up burst with the helper');
  { const H5 = await helper({ hash: 4 }, 'h5');
    const S5 = await R.server({ env: { SIM_WORKERS: '1', SIM_HELPERS: H5.url + '|1|live|0', SIM_HELPER_KEY: KEY, SERVER_ID: '1', REG_PER_MIN: '5000', REG_ACCOUNTS_PER_IP: '5000' } });
    await R.boot(S5, 'hb', 0, { world: false }); await sleep(6000);
    let run = true; const lat = []; const pinger = (async () => { while (run) { const t0 = Date.now(); await fetch(S5.base + '/health'); lat.push(Date.now() - t0); await sleep(10); } })();
    const rr = await burst(S5, 120, 'b', 78, (i, ip) => S5.req('POST', '/api/register', { name: 'hb' + i + 'q', pass: 'password-' + i }, null, ip));
    run = false; await pinger;
    const P99 = +process.env.EW_P99_MS || (process.env.SUITE_SIDE === 'cluster' ? 500 : 100);
    ok(rr.every(r => r.body.token), '120 parallel sign-ups all made (' + rr.filter(r => r.body.token).length + '/120)');
    ok(pct(lat, 0.99) < P99, 'health p99 ' + pct(lat, 0.99) + ' ms during them (' + lat.length + ' pings) < ' + P99);
    await S5.kill(); H5.kill(); }

  await S.kill();
  console.log('\n' + R.passed() + ' checks passed');
  process.exit(0);
})().catch(e => { console.error('FAIL', e && e.stack || e); process.exit(1); });
