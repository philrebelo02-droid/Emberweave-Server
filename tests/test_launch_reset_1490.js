// v1490 LAUNCH RESET (Phil 4 Dec 2026: "First when the server opens all accounts that isnt a dev gets wiped to zero egp and level 1,
// complete progress reset"). A copy of a world in a temp folder - never a live server or a load-test copy:
//  - a world with a dev, two players with progress (EGP, gold, diamonds, level, gear, glyphs, mail, guild, world map, Vault), a test
//    account, a guest, an LT- load-test account, a guild of players, a guild with the dev, wars and a compensation;
//  - the dry run changes nothing; it refuses while the game answers on the port; --apply refuses another server's number;
//  - --apply writes a backup that holds the whole old world, then: the dev is byte-for-byte the same, every player is exactly a new
//    account (ledger + profile compared with a brand-new sign-up), they still sign in with the same password, the LT- account is gone,
//    5,000 bots again, the players' guild is gone, the dev's guild keeps only the dev, wars empty, the compensation ended.
// CONTROL: the player's ledger differs from a new account before the reset (the comparison can fail).
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const WS = require('../server/world-store.js');
let pass = 0; const ok = (c, m) => { assert(c, m); pass++; console.log('  ok ' + m); };
const delay = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : (v && typeof v === 'object') ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-launchreset-')), DBF = path.join(dir, 'db.json');
let port, child = null;
function env(extra) { return { ...process.env, ALLOW_NEW_GUESTS: '1', DATABASE_URL: '', PORT: String(port), DB_FILE: DBF, SIM_WORKERS: '0', NODE_ENV: '',
  REG_PER_MIN: '200', REG_ACCOUNTS_PER_IP: '200', SERVER_ID: '1', FRONT_SERVERS: '1|http://127.0.0.1:' + port, ...extra }; }
function start(extra) { child = spawn(process.execPath, ['server.js'], { cwd: root, env: env(extra), stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  child.stderr.on('data', d => { if (process.env.LR_DEBUG) process.stderr.write(d); }); }
const stop = () => new Promise(r => { if (!child || child.exitCode !== null) return r(); const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} r(); }, 8000); child.once('exit', () => { clearTimeout(t); r(); }); child.kill(); });
async function up() { for (const t0 = Date.now(); Date.now() - t0 < 60000;) { try { if ((await fetch('http://127.0.0.1:' + port + '/api/health')).ok) return true; } catch (_) {} await delay(100); } return false; }
const J = async (p, opt) => { const r = await fetch('http://127.0.0.1:' + port + p, opt); let j = null; try { j = await r.json(); } catch (_) {} return { status: r.status, j: j || {} }; };
const post = (p, b, tok) => J(p, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { 'x-token': tok } : {}) }, body: JSON.stringify(b || {}) });
const get = (p, tok) => J(p, { headers: { 'x-token': tok } });
const cli = (args, extra) => spawnSync(process.execPath, ['server.js', '--launch-reset', ...args], { cwd: root, env: env(extra), encoding: 'utf8', timeout: 120000, windowsHide: true });
// a ledger / profile with the values that differ between any two accounts (ids, times, names, rank, castle spot) taken out
function norm(v, k) {
  if (Array.isArray(v)) return k === 'txs' ? '[txs]' : v.map(x => norm(x));
  if (v && typeof v === 'object') { const o = {}; for (const key of Object.keys(v).sort()) {
    if (/^(id|name|login|created|rank|cityX|cityY|migratedAt|ts|t|at|rev|lastSeen|serverNow|now|email)$/.test(key)) continue; o[key] = norm(v[key], key); } return o; }
  if (typeof v === 'number' && v > 1e12) return 'T';
  return v;
}

(async () => {
  try {
    port = await freePort();
    console.log('1. a world copy with progress (temp folder ' + dir + ')');
    start(); ok(await up(), 'server up on a fresh temp world');
    const reg = async n => { const r = await post('/api/register', { name: n, pass: 'password1490', deviceId: 'dev-' + n }); assert(r.j.token, 'register ' + n + ' ' + JSON.stringify(r.j)); await get('/api/ledger', r.j.token); return r.j; };
    const dev = await reg('Phil1490'), p1 = await reg('Player1490'), p2 = await reg('Second1490'), tst = await reg('Tester1490'), lt = await reg('LT-0042');
    const g = await post('/api/guest', { deviceId: 'dev-guest1490' }); await get('/api/ledger', g.j.token);
    await stop();
    const w = JSON.parse(fs.readFileSync(DBF, 'utf8'));
    const U = n => Object.values(w.users).find(u => u.name === n);
    const D = U('Phil1490'), P = U('Player1490'), Q = U('Second1490'), T = U('Tester1490'), L = U('LT-0042');
    D.role = 'admin'; T.role = 'tester';
    for (const u of [D, P, Q]) { u.led.gold = 123456; u.led.gems = 789; u.led.px = 999999; u.led.patron = { egp: 4200 }; u.led.camp.cleared = 37;
      u.glyphs = { owned: ['g1'] }; u.gear = { items: [{ id: 'x' }] }; u.dust = 55; u.coins = 900; u.pvpMail = [{ t: 1, txt: 'hi' }]; u.adminMail = [{ id: 'AM-1' }];
      u.worldLocation = { x: 5, y: 6 }; u.worldCityMarches = [{ id: 'm' }]; u.shields = 3; u.renames = 2; u.qc = { q: 9 }; }
    P.email = 'player@example.test'; P.bannedUntil = 0;
    w.guilds = { G1: { id: 'G1', name: 'Players Guild', leader: P.id, members: [P.id, Q.id], reqs: [] },
                 G2: { id: 'G2', name: 'Dev Guild', leader: P.id, members: [P.id, D.id], reqs: [{ id: Q.id }] } };
    P.guildId = 'G1'; Q.guildId = 'G1'; D.guildId = 'G2';
    w.wars = { a: { attacker: 'G1' } }; w.dungeonProgress = { [P.id]: { highestClearedFloor: 9 }, [D.id]: { highestClearedFloor: 4 } };
    w.comps = [{ id: 'C1', until: Date.now() + 86400000, servers: 'all', rewards: { gems: 10 } }];
    w.users['bot_7'].rank = 999999;   // a bot knocked out of its place
    fs.writeFileSync(DBF, JSON.stringify(w));
    let devBefore = canon(w.users[D.id]); const worldBefore = sha(canon(w));

    console.log('2. dry run and refusals');
    let r = cli([], { DB_STORE: 'split' });
    ok(r.status === 0 && /accounts reset to a new player: 4 \(of them 1 test accounts, 1 guests\)/.test(r.stdout) && /dev accounts kept as they are: 1 - Phil1490/.test(r.stdout)
      && /load-test \(LT-\) accounts removed: 1/.test(r.stdout) && /DRY RUN/.test(r.stdout), 'dry run prints the counts and the dev by name:\n' + r.stdout.trim());
    const noBackup = () => !fs.existsSync(path.join(dir, 'backups')) || !fs.readdirSync(path.join(dir, 'backups')).some(f => /pre-launch-reset/.test(f));
    ok(noBackup(), 'the dry run wrote no backup');
    ok(sha(canon(JSON.parse(fs.readFileSync(DBF, 'utf8')))) === worldBefore, 'world file byte-equal after the dry run');
    start(); ok(await up(), 'game started again (to prove the refusal)');
    r = cli(['--apply', '--server', '1']);
    ok(r.status !== 0 && /stop it first/.test(r.stderr), 'with the game running the reset refuses (' + r.stderr.trim() + ')');
    ok(noBackup(), 'the refused run wrote no backup');
    await stop();
    // the game's own boot may tidy records (that is not the reset): the dev is compared with the world as it stands now
    devBefore = canon(WS.readWorld(DBF).users[D.id]);
    r = cli(['--apply', '--server', '2'], { DB_STORE: 'split' });
    ok(r.status !== 0 && /does not name this server/.test(r.stderr), '--server 2 on Server 1 is refused');

    console.log('3. apply');
    r = cli(['--apply', '--server', '1'], { DB_STORE: 'split' });
    ok(r.status === 0 && /LAUNCH RESET DONE on Server 1: 4 accounts reset, 1 dev accounts kept, 1 load-test accounts removed, 5000 bots/.test(r.stdout), 'apply: ' + (r.stdout.trim().split('\n').pop()) + (r.status ? ' ERR ' + r.stderr : ''));
    const bf = fs.readdirSync(path.join(dir, 'backups')).filter(f => /^pre-launch-reset-.*\.json$/.test(f));
    ok(bf.length === 1, 'the backup file exists: ' + bf[0]);
    const bk = JSON.parse(fs.readFileSync(path.join(dir, 'backups', bf[0]), 'utf8'));
    ok(canon(bk.users[D.id]) === devBefore && bk.users[P.id].led.gold === 123456 && bk.users[L.id] && bk.guilds.G1, 'the backup holds the whole old world (player gold 123456, the LT- account, the guilds)');
    const a = WS.readWorld(DBF);
    ok(canon(a.users[D.id]) === devBefore, 'the dev account is exactly as before (every field)');
    ok(!a.users[L.id] && !Object.values(a.users).some(u => /^LT-/.test(u.name)), 'the LT- load-test account is removed');
    const bots = Object.values(a.users).filter(u => u.isNpc);
    ok(a.worldBotsOff === true, 'v1508 Phil 7 Dec: the world map bot castles are switched off by the launch reset');
    ok(bots.length === 5000 && a.users.bot_7.rank === 8 && new Set(bots.map(b => b.rank)).size === 5000, '5,000 bots again, ranks 1..5000 (bot_7 back at 8)');
    ok(!a.guilds.G1 && a.guilds.G2 && a.guilds.G2.members.join() === D.id && a.guilds.G2.leader === D.id && !a.guilds.G2.reqs.length, 'players-only guild gone; the dev guild keeps only the dev (now its leader)');
    ok(Object.keys(a.wars || {}).length === 0 && !a.dungeonProgress[P.id] && a.dungeonProgress[D.id] && a.comps[0].until <= Date.now(), 'wars empty, the player Vault progress gone (dev kept), the compensation ended');
    const pa = a.users[P.id];
    ok(pa.name === 'Player1490' && pa.login === 'Player1490' && pa.hash === P.hash && pa.email === 'player@example.test' && pa.created === P.created, 'the player keeps name, login, password and email');
    ok(!pa.glyphs && !pa.gear && !pa.pvpMail && !pa.adminMail && !pa.worldLocation && !pa.guildId && !pa.shields && !pa.renames && pa.coins === 0 && pa.led.gold === 1000 && pa.led.gems === 300 && pa.led.px === 0 && !pa.led.patron && pa.led.camp.cleared === 0,
      'only the starter 1,000 gold + 300 diamonds; no XP, EGP, stages, gear, glyphs, mail, guild, world map, shields');
    ok(pa.rank > 5000 && !Object.values(a.tokens || {}).some(t => (t && (t.id || t)) === P.id), 'ranked after the bots; old sessions signed out');

    console.log('4. a reset player == a brand-new account, and still signs in');
    start({ DB_STORE: 'split' }); ok(await up(), 'game up on the reset world');
    const fresh = await post('/api/register', { name: 'Fresh1490', pass: 'password1490', deviceId: 'dev-fresh' });
    const li = await post('/api/login', { name: 'Player1490', pass: 'password1490', deviceId: 'dev-Player1490' });
    ok(li.status === 200 && li.j.token, 'the reset player signs in with the same name and password');
    const lf = (await get('/api/ledger', fresh.j.token)).j, lp = (await get('/api/ledger', li.j.token)).j;
    const pf = (await get('/api/profile', fresh.j.token)).j.profile, pp = (await get('/api/profile', li.j.token)).j.profile;
    ok(canon(norm(lp)) === canon(norm(lf)), 'the reset player\'s ledger is exactly a new account\'s (level, gold, diamonds, EGP, heroes, stages, stamina)');
    // the one intended difference: like the player's own Reset all progress, the reset account holds an explicit EMPTY cloud save,
    // so a phone that still has the old game in its storage cannot upload it back (a brand-new account has none yet)
    ok(pp.roster && pp.roster.__save === '{}' && !(pf.roster && pf.roster.__save), 'the reset account cloud save is an explicit empty one (an old phone cannot put the old save back)');
    const noSave = o => { const c = JSON.parse(JSON.stringify(o)); if (c.roster) delete c.roster.__save; return c; };
    ok(canon(norm(noSave(pp))) === canon(norm(noSave(pf))), 'the reset player\'s profile is exactly a new account\'s (team, roster, coins)');
    const ld = (await post('/api/login', { name: 'Phil1490', pass: 'password1490', deviceId: 'dev-Phil1490' }));
    const ldv = (await get('/api/ledger', ld.j.token)).j;
    ok(ld.status === 200 && canon(norm(ldv)) !== canon(norm(lf)), 'CONTROL: the dev still has progress - their ledger is not a new account\'s');
    const lt2 = (await post('/api/login', { name: 'Tester1490', pass: 'password1490', deviceId: 'dev-Tester1490' }));
    const ltl = lt2.j.token ? (await get('/api/ledger', lt2.j.token)).j : null;
    const noTester = o => { const c = JSON.parse(JSON.stringify(o || {})); delete c.tester; return c; };   // the test-account tag stays (PREBETA removes them later)
    ok(lt2.status === 200 && ltl.tester && canon(norm(noTester(ltl))) === canon(norm(noTester(lf))), 'the test account is reset to a new account too, keeps its test tag, and signs in');
    await stop();
    console.log('5. undo: the backup goes back as the world');
    const imp = spawnSync(process.execPath, ['server/world-store.js', 'import', DBF, path.join(dir, 'backups', bf[0])], { cwd: root, encoding: 'utf8', windowsHide: true });
    const back = WS.readWorld(DBF);
    ok(imp.status === 0 && canon(back.users[D.id]) === devBefore && back.users[P.id].led.gold === 123456 && back.users[L.id] && back.guilds.G1, 'world-store import puts the old world back (player gold 123456, LT-, guilds): ' + imp.stdout.trim());
    console.log('test_launch_reset_1490.js: ' + pass + ' checks passed');
  } catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
  finally { await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} }
})();
