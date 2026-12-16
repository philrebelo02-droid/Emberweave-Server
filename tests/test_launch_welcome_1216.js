/* v1544 LAUNCH WELCOME GIFT (Phil 16 Dec 2026: "Anyone who logs on the first week gets a welcome bonus of 1k diamonds").
   Two real servers on free ports with temp DBs and the account link between them (Server 1 = the account server, Server 2 = a satellite),
   their clocks moved by the test (clock.cjs: Date = real time + an offset the test sets over IPC), starting at 23:58 ET on 31 Dec 2026:
   - before the week: a ledger read pays nothing;
   - inside the week (1 Jan 2027 00:00 - 8 Jan 2027 00:00 ET): exactly 1,000 diamonds once, the flag and the "welcome" Inbox mail;
   - a second read and a second sign-in pay nothing; 12 reads at once (two tabs) pay once;
   - a test account, a computer player (isNpc), an admin and a guest get nothing;
   - the diamonds are free, not paid: reason 'launch-welcome', no EGP / Patron base, not 'purchased' in the alarm day total, no cheat case;
   - Reset all progress keeps the flag (no second gift); a restart keeps it;
   - across servers: a player first paid on Server 2 gets nothing on Server 1, a player paid on Server 1 gets nothing on Server 2, two reads
     at once on Server 2 pay once;
   - after the week: an account that never signed in during it, and a new one, get nothing.
   CONTROL: TP_ROOT=<a checkout without v1544 (30b5ff949)> must FAIL. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), cp = require('child_process');
const ROOT = process.env.TP_ROOT || path.join(__dirname, '..'), control = !!process.env.TP_ROOT;
let pass = 0, fail = 0; const ck = (m, c, d) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m + (d !== undefined ? ' - ' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 500) : '')); } };
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const GIFT = 1000, START = Date.UTC(2027, 0, 1, 5, 0, 0), END = Date.UTC(2027, 0, 8, 5, 0, 0);
const T0 = START - 2 * 60000;   // 31 Dec 2026 23:58 ET
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-lw1216-')), DB1 = path.join(tmp, 's1', 'db.json'), DB2 = path.join(tmp, 's2', 'db.json');
  fs.mkdirSync(path.dirname(DB1)); fs.mkdirSync(path.dirname(DB2));
  const CLOCK = path.join(tmp, 'clock.cjs');
  fs.writeFileSync(CLOCK, "const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
  const SECRET = 'link-' + Date.now(), P1 = await freePort(), P2 = await freePort(), procs = {}; let clockAdd = 0;
  const base0 = { ...process.env, DATABASE_URL: '', DB_STORE: '', RL_MUL: '1000', REG_PER_MIN: '500', REG_ACCOUNTS_PER_IP: '500', SIM_WORKERS: '0', ADMIN_IDS: '', MUT_PER_MIN: '5000',
    ALLOW_NEW_GUESTS: '1', ACCOUNT_LINK_SECRET: SECRET, NODE_ENV: 'test', GAME_URL: 'http://127.0.0.1:1' };
  delete base0.SHOP_FREE_PACKS; delete base0.ACCOUNT_AUTHORITY; delete base0.SERVER_ID; delete base0.SERVER_NAME;
  const ENV = { s1: { PORT: String(P1), DB_FILE: DB1 },
    s2: { PORT: String(P2), DB_FILE: DB2, ACCOUNT_AUTHORITY: 'http://127.0.0.1:' + P1, SERVER_ID: '2', SERVER_NAME: 'Server 2', ACCOUNT_STATUS_MS: '2000', COMP_SYNC_MS: '60000', LAUNCH_WELCOME_RETRY_MS: '600' } };
  const start = async (name) => { const port = +ENV[name].PORT;
    const p = cp.spawn(process.execPath, ['--require', CLOCK, 'server.js'], { cwd: ROOT, env: { ...base0, ...ENV[name], FIXTURE_T0: String(T0 + clockAdd) }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
    p.log = ''; p.stdout.on('data', d => { p.log = (p.log + d).slice(-20000); }); p.stderr.on('data', d => { p.log = (p.log + d).slice(-20000); }); procs[name] = p;
    for (const t0 = Date.now(); Date.now() - t0 < 90000;) { if (p.exitCode !== null) throw Error(name + ' exited: ' + p.log.slice(-600)); try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return; } catch (_) {} await delay(100); }
    throw Error(name + ' did not start: ' + p.log.slice(-600)); };
  const stop = async (name) => { const c = procs[name]; if (!c) return; await delay(800); c.kill(); for (let i = 0; i < 400 && c.exitCode === null && c.signalCode === null; i++) { if (i === 200) try { c.kill('SIGKILL'); } catch (_) {} await delay(50); } delete procs[name]; };
  const advance = async (ms) => { clockAdd += ms; for (const c of Object.values(procs)) await new Promise((ok, no) => { const to = setTimeout(() => no(Error('clock ipc')), 5000); c.once('message', () => { clearTimeout(to); ok(); }); c.send({ add: ms }); }); };
  const req = async (port, method, u, b, tok) => { const r = await fetch('http://127.0.0.1:' + port + u, { method, headers: { 'Content-Type': 'application/json', ...(tok ? { 'x-token': tok } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(b || {}) });
    let j = {}; try { j = await r.json(); } catch (_) {} return { status: r.status, body: j }; };
  const post = (u, b, tok, port) => req(port || P1, 'POST', u, b, tok);
  const led = async (tok, port) => { const r = await req(port || P1, 'GET', '/api/ledger', null, tok); const l = r.body.ledger || r.body; l._status = r.status; return l; };
  const login = async (n, port) => { const r = (await post('/api/login', { name: n, pass: PW }, null, port)).body; if (!r.token) throw Error('login ' + n + ' on ' + (port || P1) + ': ' + JSON.stringify(r)); return r.token; };
  const welcome = l => (l.amail || []).filter(m => m && m.teamSubject === 'welcome');
  const readDB = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const byName = (db, n) => Object.values(db.users).find(x => x && x.name === n);
  const PW = 'password1', tag = Date.now().toString(36).slice(-4);
  const N = { A: 'lwA' + tag, B: 'lwB' + tag, D: 'lwD' + tag, E: 'lwE' + tag, F: 'lwF' + tag, TG: 'lwT' + tag, NP: 'lwN' + tag, ADM: 'lwM' + tag, LATE: 'lwL' + tag };
  const T = {};
  try {
    await start('s1');
    for (const k of ['A', 'B', 'D', 'E', 'F', 'TG', 'NP', 'ADM']) { const r = await post('/api/register', { name: N[k], pass: PW }); if (!r.body.token) throw Error('register ' + N[k] + ': ' + JSON.stringify(r.body)); T[k] = r.body.token; }
    const guest = (await post('/api/guest', { deviceId: 'lw-dev-' + tag })).body; T.G = guest.token;
    // a test account, a computer player and an admin (edited in the stored world, as the admin routes would)
    await stop('s1');
    { const db = readDB(DB1); byName(db, N.TG).role = 'tester'; byName(db, N.NP).isNpc = true; byName(db, N.ADM).role = 'admin'; fs.writeFileSync(DB1, JSON.stringify(db)); }
    await start('s1'); await start('s2');
    for (const k of ['A', 'B', 'D', 'TG', 'ADM']) T[k] = await login(N[k]);
    { const db = readDB(DB1); ck('setup: a tester, a computer player and an admin', byName(db, N.TG).role === 'tester' && byName(db, N.NP).isNpc === true && byName(db, N.ADM).role === 'admin'); }

    console.log('== before the week (31 Dec 2026 23:58 ET) ==');
    const a0 = await led(T.A);
    ck('before the week: a ledger read pays nothing (no gift, no flag, no welcome mail)', a0._status === 200 && welcome(a0).length === 0 && Number.isFinite(a0.gems), { gems: a0.gems, amail: a0.amail, st: a0._status });
    const a0b = await led(T.A); ck('before the week: a second read still nothing', a0b.gems === a0.gems && welcome(a0b).length === 0, [a0.gems, a0b.gems]);
    const e2tok0 = await login(N.E, P2); const e0s2 = await led(e2tok0, P2); await delay(1500); const e0s2b = await led(e2tok0, P2);
    ck('before the week: nothing on Server 2 either', e0s2b.gems === e0s2.gems && welcome(e0s2b).length === 0, [e0s2.gems, e0s2b.gems]);

    console.log('== inside the week (1 Jan 2027 00:01 ET) ==');
    await advance(3 * 60000);
    const a1 = await led(T.A);
    ck('inside the week: exactly 1,000 diamonds on the first read', a1.gems === a0.gems + GIFT, [a0.gems, a1.gems]);
    const wm = welcome(a1);
    ck('inside the week: one "Welcome to Emberweave Heroes" team mail in the Inbox carrying the amount', wm.length === 1 && wm[0].gems === GIFT && wm[0].from === 'Emberweave Team' && wm[0].subj === 'Welcome to Emberweave Heroes' && /1,000 diamonds/.test(wm[0].text), a1.amail);
    const a2 = await led(T.A); ck('a second read pays nothing', a2.gems === a1.gems && welcome(a2).length === 1, [a1.gems, a2.gems]);
    const aTok2 = await login(N.A); const a3 = await led(aTok2); T.A = aTok2;
    ck('a second sign-in pays nothing', a3.gems === a1.gems && welcome(a3).length === 1, [a1.gems, a3.gems]);
    // two tabs: twelve reads at once
    const bs = await Promise.all(Array.from({ length: 12 }, () => led(T.B)));
    const bAfter = await led(T.B), bBefore = bAfter.gems - GIFT;
    ck('12 reads at once (two tabs): paid once - every answer is either before or after one gift, and the final balance is +1,000 once',
      bs.every(l => l._status === 200 && (l.gems === bAfter.gems || l.gems === bBefore)) && bs.some(l => l.gems === bAfter.gems) && welcome(bAfter).length === 1, bs.map(l => l.gems).concat([bAfter.gems]));
    // left out
    const tg0 = await led(T.TG), tg1 = await led(T.TG);
    ck('a test account (PREBETA on) gets nothing', welcome(tg1).length === 0 && tg1.gems === tg0.gems && tg1.tester === 1, [tg0.gems, tg1.gems, tg1.tester]);
    const np1 = await led(T.NP), np2 = await led(T.NP);
    ck('a computer player (isNpc) gets nothing', np1._status !== 200 || (welcome(np2).length === 0 && np2.gems === np1.gems), [np1._status, np1.gems, np2.gems]);
    const ad1 = await led(T.ADM), ad2 = await led(T.ADM);
    ck('an admin gets nothing', welcome(ad2).length === 0 && ad2.gems === ad1.gems, [ad1.gems, ad2.gems]);
    const g1 = await led(T.G), g2 = await led(T.G);
    ck('a guest (no account) gets nothing', g1._status === 200 && welcome(g2).length === 0 && g2.gems === g1.gems, [g1._status, g1.gems, g2.gems]);

    console.log('== across servers ==');
    // E: first sign-in of the week on Server 2 - paid there (the claim goes to Server 1 in the background)
    const e2tok = await login(N.E, P2); let e2 = null, e2s = await led(e2tok, P2); const e2g0 = e2s.gems;
    for (let i = 0; i < 40; i++) { e2 = await led(e2tok, P2); if (welcome(e2).length) break; await delay(250); }
    ck('Server 2: the first read of the week there pays 1,000 once (claimed on Server 1)', e2.gems === e0s2.gems + GIFT && welcome(e2).length === 1, [e0s2.gems, e2g0, e2.gems]);
    await delay(1500); const e2b = await led(e2tok, P2); ck('Server 2: later reads pay nothing more', e2b.gems === e2.gems, [e2.gems, e2b.gems]);
    T.E = await login(N.E); const e1a = await led(T.E); await delay(300); const e1b = await led(T.E);
    ck('the same account on Server 1 afterwards gets nothing (once per account, not per server)', welcome(e1b).length === 0 && e1b.gems === e1a.gems, [e1a.gems, e1b.gems, e1b.amail]);
    // A: paid on Server 1, then plays on Server 2
    const a2tok = await login(N.A, P2); const as0 = await led(a2tok, P2); await delay(2500); const as1 = await led(a2tok, P2); await delay(1000); const as2 = await led(a2tok, P2);
    ck('an account paid on Server 1 gets nothing on Server 2', welcome(as2).length === 0 && as2.gems === as0.gems && as1.gems === as0.gems, [as0.gems, as1.gems, as2.gems]);
    // F: two reads at once on Server 2
    const f2tok = await login(N.F, P2); const f0 = await led(f2tok, P2); const fz = await Promise.all(Array.from({ length: 8 }, () => led(f2tok, P2)));
    let f2 = null; for (let i = 0; i < 40; i++) { f2 = await led(f2tok, P2); if (welcome(f2).length) break; await delay(250); }
    await delay(1500); const f3 = await Promise.all([led(f2tok, P2), led(f2tok, P2)]);
    ck('Server 2: reads at once pay once', f2.gems === f0.gems + GIFT && f3.every(l => l.gems === f2.gems) && fz.every(l => l._status === 200), [f0.gems, f2.gems, f3.map(l => l.gems)]);

    console.log('== the gift is free, kept, and survives a reset and a restart ==');
    const ar0 = await led(T.A);
    const rp = await post('/api/account/reset-progress', {}, T.A); const ar1 = await led(T.A); const ar2 = await led(T.A);
    ck('Reset all progress keeps the flag: no second gift after it', rp.status === 200 && ar2.gems === ar1.gems && ar1.gems < ar0.gems, [ar0.gems, ar1.gems, ar2.gems]);
    await stop('s2'); await stop('s1');
    const db1 = readDB(DB1), db2 = readDB(DB2);
    const A = byName(db1, N.A), B = byName(db1, N.B), E1 = byName(db1, N.E);
    ck('the flag is stored on the account (Server 1): A and B paid on Server 1, E claimed by Server 2', !!(A.launchWelcome && A.launchWelcome.sv === '1' && A.launchWelcome.gems === GIFT && B.launchWelcome && B.launchWelcome.sv === '1' && E1.launchWelcome && E1.launchWelcome.sv === '2'), [A.launchWelcome, B.launchWelcome, E1.launchWelcome]);
    const E2 = Object.values(db2.users).find(x => x && x.gid === E1.id), A2 = Object.values(db2.users).find(x => x && x.gid === A.id);
    ck('Server 2 keeps its own flag: E paid there, A marked done (paid on Server 1)', !!(E2 && E2.launchWelcome && E2.launchWelcome.sv === '2' && E2.launchWelcome.gems === GIFT && A2 && A2.launchWelcome && A2.launchWelcome.sv === '1' && !A2.launchWelcome.gems), [E2 && E2.launchWelcome, A2 && A2.launchWelcome]);
    const gl = u => (u.gemLog || []).filter(g => g.r === 'launch-welcome'), tx = u => ((u.led && u.led.txs) || []).filter(t => t.src === 'launch-welcome');
    ck('B (12 reads at once): one gem log entry and one ledger transaction', gl(B).length === 1 && gl(B)[0].n === GIFT && tx(B).length === 1 && tx(B)[0].d.gems === GIFT, [gl(B), tx(B)]);
    ck('the diamonds are free, not paid: no purchase reason, no EGP / Patron base, not "purchased" in the day total',
      [B, E2].every(u => !(u.gemLog || []).some(g => /^purchase:|^patron-rebate:/.test(String(g.r))) && !(u.led && u.led.patron && (+u.led.patron.base || 0) > 0) && !(u.led && u.led.purchases && Object.keys(u.led.purchases).length) && !((u.gainDay || {}).gemsPaid > 0)),
      [B.led && B.led.patron, B.led && B.led.purchases, B.gainDay, E2 && E2.gainDay]);
    const cheat = (db1.feedback || []).concat(db2.feedback || []).filter(f => f && f.kind === 'cheat' && f.resource === 'gems');
    ck('no cheat case for the gift', cheat.length === 0, cheat.map(f => f.text));
    const npc = Object.values(db1.users).filter(u => u && u.isNpc && u.launchWelcome);
    const left = [N.TG, N.NP, N.ADM].map(n => byName(db1, n)).filter(u => u && u.launchWelcome);
    const guests = Object.values(db1.users).filter(u => u && u.guest && u.launchWelcome);
    ck('no computer player, tester, admin or guest holds the flag', npc.length === 0 && left.length === 0 && guests.length === 0, [npc.length, left.map(u => u.name), guests.length]);
    const lwCount = Object.values(db1.users).filter(u => u && u.launchWelcome && u.launchWelcome.gems > 0).length;
    ck('Server 1 paid exactly two players (A, B)', lwCount === 2, lwCount);

    console.log('== after the week (8 Jan 2027 00:01 ET) ==');
    clockAdd += END - (T0 + clockAdd) + 60000;   // the servers are stopped: they start on the new time
    await start('s1'); await start('s2');
    T.D = await login(N.D); const d0 = await led(T.D); const d1 = await led(T.D);
    ck('after the week: an account that never signed in during it gets nothing', welcome(d1).length === 0 && d1.gems === d0.gems, [d0.gems, d1.gems]);
    const late = (await post('/api/register', { name: N.LATE, pass: PW })).body; const l0 = await led(late.token), l1 = await led(late.token);
    ck('after the week: a new account gets nothing', !!late.token && welcome(l1).length === 0 && l1.gems === l0.gems, [l0.gems, l1.gems]);
    const d2tok = await login(N.D, P2); const ds0 = await led(d2tok, P2); await delay(1500); const ds1 = await led(d2tok, P2);
    ck('after the week: nothing on Server 2 either', ds1.gems === ds0.gems && welcome(ds1).length === 0, [ds0.gems, ds1.gems]);
    T.A = await login(N.A); const ak = await led(T.A);
    ck('a restart keeps the paid player paid once (the welcome mail still in the view, no new gift)', welcome(ak).length === 1 && ak.gems === ar2.gems, [ar2.gems, ak.gems]);
    const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
    ck('the week is one named constant quoting Phil', /Anyone who logs on the first week gets a welcome bonus of 1k diamonds/.test(srv) && /const LAUNCH_WELCOME_WEEK=Object\.freeze\(\{ start:Date\.UTC\(2027,0,1,5,0,0\), end:Date\.UTC\(2027,0,8,5,0,0\), gems:1000 \}\);/.test(srv));
    const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
    const codes = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'];
    const missing = []; for (const c of codes) { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8')); for (const k of ['mail.welcome_subj', 'mail.welcome_body']) if (!d[k] || (k === 'mail.welcome_body' && !d[k].includes('{n}'))) missing.push(c + ' ' + k); }
    ck('the welcome mail text is in all 16 languages and the page writes it (teamSubject welcome)', missing.length === 0 && /if\(subject==='welcome'\) return \{\.\.\.mail,from:ewT\('mail\.team_sender'\),subj:'\{i:h:gem\} '\+t\('mail\.welcome_subj'\)/.test(html), missing);
  } catch (e) { fail++; console.log('  FAIL threw: ' + (e && e.stack || e)); for (const [n, p] of Object.entries(procs)) console.log('--- ' + n + ' log tail:\n' + String(p.log).slice(-1500)); }
  finally { for (const n of Object.keys(procs)) await stop(n); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
  if (control) { console.log('CONTROL: ' + fail + ' check(s) failed (must be > 0)'); process.exit(fail > 0 ? 0 : 1); }
  console.log('test_launch_welcome_1216.js: ' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
