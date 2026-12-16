// v1489 EARLY ULTIMATES (Phil 3 Dec 2026, audit campaign-01 "Early stages teach ultimates": "Make 1-3 and 1-4 need one").
// The starter trio (Sylthaine, Vireo, Vael) at the level a new player really has on each stage fights 1-1 .. 1-5 on the real engine
// (server/sim-host.js = the page's own code, Affinities ON as live), 12 seeds with ultimates (AUTO) and 12 without, and the win counts are printed.
// Levels come from the data, not a guess: before stage n a new player has the first-clear playerXpFirst of 1-1 .. n-1 (the only account XP
// in reach - the Getting Started rewards pay none), the account level is read off the server's D_TROOP_INC curve, and a hero's level is
// min(account level, its own XP level on D_HERO_STEP) with the same first-clear heroXpFirst (server.js ledHeroLevel). XP potions are left
// out: the tutorial teaches them after 1-4 (quest14), and a hero can never pass the account level anyway.
// The trio's battle specs are the server's own (/api/admin/snapshot?spec=1 = campaignHeroSpec) on a temp DB.
// Targets: 1-1 / 1-2 stay easy (no ultimate needed); 1-3 / 1-4 win with ultimates (>= 10/12) and lose without (<= 3/12); 1-5 still needs one.
// CONTROL: the 04516018d 1-3 / 1-4 (no tune) are won without ultimates.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), cp = require('child_process'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), BASE = '04516018d', TRIO = ['sylthaine', 'vireo', 'vael'], SEEDS = 12;
let P = 0, F = 0;
const ck = (n, c, x) => { if (c) { P++; console.log('  ok   ' + n); } else { F++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const delay = ms => new Promise(r => setTimeout(r, ms));
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const arr = n => { const i = src.indexOf('const ' + n + '=[') + ('const ' + n + '=').length; return JSON.parse(src.slice(i, src.indexOf(']', i) + 1)); };
const cum = s => { const c = [0, 0]; for (let l = 2; l <= 100; l++) c[l] = c[l - 1] + s[l - 2]; return c; };
const TC = cum(arr('D_TROOP_INC')), HC = cum(arr('D_HERO_STEP'));
const lvlOf = (xp, c) => { let L = 1; while (L < 100 && xp >= c[L + 1]) L++; return L; };
const N = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', 'campaign-encounters.json'), 'utf8')).sort((a, b) => a.node - b.node);
const O = JSON.parse(cp.execSync('git show ' + BASE + ':server/campaign-encounters.json', { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
const IDS = ['1-1', '1-2', '1-3', '1-4', '1-5'];
const LV = {}; { let px = 0, hx = 0; for (const s of N.slice(0, 5)) { const pl = lvlOf(px, TC); LV[s.id] = { player: pl, hero: Math.min(pl, lvlOf(hx, HC)), px, hx }; px += s.rewards.playerXpFirst | 0; hx += s.rewards.heroXpFirst | 0; } }

async function specsAt(levels) {   // {level: {hero: spec}} from a real server on a temp DB
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-early-ult-')), dbFile = path.join(dir, 'db.json');
  const port = await new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const base = 'http://127.0.0.1:' + port; let child = null, err = '';
  const start = async () => { child = cp.spawn(process.execPath, ['server.js'], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, PORT: String(port), DB_FILE: dbFile, DB_STORE: '', DATABASE_URL: '', ALLOW_NEW_GUESTS: '1', NODE_ENV: 'test', SIM_WORKERS: '0', REG_PER_MIN: '1000', REG_ACCOUNTS_PER_IP: '1000' } });
    child.stderr.on('data', d => { err = (err + d).slice(-3000); });
    for (const t = Date.now(); Date.now() - t < 60000; ) { if (child.exitCode !== null) break; try { if ((await fetch(base + '/health')).ok) return; } catch (e) {} await delay(100); }
    throw Error('server did not start: ' + err); };
  const stop = async () => { if (child && child.exitCode === null) { const d = new Promise(r => child.once('exit', r)); child.kill(); await d; } };
  try {
    await start(); const acc = {};
    for (const L of levels) { const r = await (await fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'EU' + L + 'x' + (Date.now() % 100000), pass: 'Fixture123' }) })).json();
      acc[L] = r; await fetch(base + '/api/ledger', { headers: { 'x-token': r.token } }); }
    await delay(800); await stop();
    const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    for (const L of levels) { const u = db.users[acc[L].profile.id]; u.role = 'admin'; u.led.px = TC[L];   // exactly level L: a fresh account's trio, native stars, no gear
      for (const k of TRIO) { const h = u.led.hero[k]; if (!h || !u.led.unlocked[k]) throw Error('a new account does not own ' + k); h.xp = HC[L]; } }
    fs.writeFileSync(dbFile, JSON.stringify(db)); await start();
    const out = {};
    for (const L of levels) { out[L] = {}; for (const k of TRIO) { const d = await (await fetch(base + '/api/admin/snapshot?spec=1&hero=' + k, { headers: { 'x-token': acc[L].token } })).json();
      if (!d.spec || d.spec.level !== L) throw Error(k + ' spec at level ' + L + ': ' + JSON.stringify(d).slice(0, 120)); out[L][k] = d.spec; } }
    return out;
  } finally { await stop(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {} } }

(async () => {
  console.log('== the level a new player has on each stage (first clears only) ==');
  for (const id of IDS) console.log('  ' + id + ': account XP ' + LV[id].px + ' -> level ' + LV[id].player + ', hero XP ' + LV[id].hx + ' -> trio level ' + LV[id].hero);
  ck('1-3 and 1-4 are fought at trio level 4 (the levels this test was tuned at)', LV['1-3'].hero === 4 && LV['1-4'].hero === 4, LV);
  const levels = [...new Set(IDS.map(id => LV[id].hero))];
  const SPEC = await specsAt(levels);
  const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8'), flag = /const AFFINITIES_LIVE=(true|false);/;
  const tmp = path.join(ROOT, '.early_ult_1489_' + process.pid + '.html'); fs.writeFileSync(tmp, html.replace(flag, 'const AFFINITIES_LIVE=true;'));
  let host; try { host = require(path.join(ROOT, 'server', 'sim-host.js')).load(tmp); } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
  const wins = (stage, L, ult) => { vm.runInContext('autoUlt=' + ult + ';', host.ctx); const team = TRIO.map(k => host.snapFromSpecs([SPEC[L][k]])[0]); let w = 0;
    for (let s = 0; s < SEEDS; s++) if (host.sandbox.simCampaignReplay(JSON.parse(JSON.stringify(team)), JSON.parse(JSON.stringify(stage.waves)), (1234 + s * 7919) >>> 0, [], false)) w++; return w; };
  const R = {};
  console.log('== starter trio, ' + SEEDS + ' seeds: wins with ultimates / without ==');
  for (const id of IDS) { const st = N.find(s => s.id === id), L = LV[id].hero; R[id] = { ult: wins(st, L, true), no: wins(st, L, false) };
    const t = st.waves[0][0]; console.log('  ' + id + ' (trio L' + L + ', card ' + st.recommendedPower + (t.tuneHp ? ', enemies HP x' + t.tuneHp + ' dmg x' + t.tuneDmg : '') + '): with ultimates ' + R[id].ult + '/' + SEEDS + ', without ' + R[id].no + '/' + SEEDS); }
  for (const id of ['1-1', '1-2']) ck(id + ' stays easy: won without any ultimate (' + R[id].no + '/' + SEEDS + ')', R[id].no >= SEEDS - 1);
  for (const id of ['1-3', '1-4']) { ck(id + ' is won with ultimates (' + R[id].ult + '/' + SEEDS + ' >= 10)', R[id].ult >= 10); ck(id + ' is lost without them (' + R[id].no + '/' + SEEDS + ' <= 3)', R[id].no <= 3); }
  ck('1-5 still needs its ultimate (with ' + R['1-5'].ult + ', without ' + R['1-5'].no + ')', R['1-5'].ult >= 10 && R['1-5'].no <= 3);
  // data: only 1-3 / 1-4 carry the tune (v1216: Normal read back through preTalentNormal - the talent-era tune is pinned by test_talent_era_1216.js), on every enemy, the same in all three portals; nothing else in any stage moved
  for (const f of ['campaign-encounters.json', 'elite-campaign-encounters.json', 'veteran-campaign-encounters.json']) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'server', f), 'utf8')), C = require('./helpers/shop-heroes-1532').undoShop1532(f === 'campaign-encounters.json' ? require('./helpers/pre-talent-1440.js').preTalentNormal(raw) : raw), B = Object.fromEntries(JSON.parse(cp.execSync('git show ' + BASE + ':server/' + f, { cwd: ROOT, maxBuffer: 64 << 20 }).toString()).map(s => [s.id, s])), bad = [];
    const want = { '1-3': [1.9, 1.567], '1-4': [1.3, 1.202] };
    for (const s of C) { const t = want[s.id], strip = x => JSON.stringify(x, (k, v) => (k === 'recommendedPower' || (t && (k === 'tuneHp' || k === 'tuneDmg'))) ? undefined : v);
      if (strip(s) !== strip(B[s.id])) bad.push(s.id + ' moved');
      if (t) s.waves.forEach(w => w.forEach(m => { if (m.tuneHp !== t[0] || m.tuneDmg !== t[1]) bad.push(s.id + ' ' + m.key + ' not tuned'); })); }
    ck(f + ': every 1-3 enemy HP x1.9 / damage x1.567, every 1-4 enemy x1.3 / x1.202 (tuneHp / tuneDmg); rewards, picks and every other stage unchanged', bad.length === 0, [...new Set(bad)].slice(0, 6)); }
  // CONTROL: the base 1-3 / 1-4 are won without ultimates
  for (const id of ['1-3', '1-4']) { const n = wins(O.find(s => s.id === id), LV[id].hero, false); ck('CONTROL: the ' + BASE + ' ' + id + ' is won without ultimates (' + n + '/' + SEEDS + ')', n > 3); }
  console.log('test_early_ultimates_1489.js: ' + P + ' passed, ' + F + ' failed');
  process.exit(F ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
