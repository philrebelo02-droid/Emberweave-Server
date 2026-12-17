'use strict';
// v1127 PER-ATTACK ACCOUNT COPY: a world attack plans on copy-on-first-touch views of the attacker's, defender's and allies' accounts
// instead of whole JSON copies. The fight must not change at all:
//  - one seeded world (8 attacker/defender pairs with different squads and levels, defenders with a wall and big untouched fields:
//    a stored save blob, war mail, ledger history) is copied twice and run on THIS tree and on 59eaefba (whole copies) with the same
//    server secret and the same requests: declare, march, attack - two rounds, so the first fight's wounds carry into the second;
//  - every attack reply (the fight result, its replay: seed, snapshots, foe, duration in ticks, hp/energy per unit) and every
//    account afterwards (ledger, Witch's Hut HP, marches, mail) are identical after dropping only ids and clock fields;
//  - the copy is smaller: bytes copied per attack (save-stats attackCopy) vs the whole accounts' JSON size;
//  - control: a tree whose staged copy drops one field the fight reads (the hero ledger) must be caught by the same comparison.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const R = require('./helpers/split-rig.cjs');
const WS = require('../server/world-store.js');
const SQUADS = [['vael', 'sylthaine', 'vireo'], ['brannus', 'yenna', 'seyla'], ['kharos', 'tharl', 'orryn'], ['hobb', 'askel', 'calypsa']];
const CLOCK = /^(t|ts|at|now|iat|exp|created|lastSeen|depart|arrive|home|reachAt|readyAt|expireAt|startedAt|landedAt|resolvedAt|sentAt|serverNow|mtime|day|dayKey|skillImported)$|At$|Ms$/;
const IDS = /^(id|marchId|mid|requestId|rid|key|engine|sz|wallPct|wallFell|newLoc|wallDur|wallFellAt|wall|_talCrit0)$/;   // v1323: the City Wall's durability (Phil 9 Nov) is new in every reply and account - nothing the fight reads   // v1129: engine = the client BUILD_ID, which every release bumps (not part of the fight); 4 Nov 2026: sz = the v1258 snapshot's UNIT_SIZE stamp (59eaefba's snapshots have none)
// v1466: _talCrit0 (the talent crit already inside glyphCrit) is a new snapshot field 59eaefba never wrote - it is 0 for these talent-free squads; the fights themselves still compare
/* v1509 War Shrine (Phil 7 Dec): Tears of Blood earned per kill are new bookkeeping the old tree never wrote - the fights still compare */
const SHRINE_KEYS = /^(tears|shrine|shrineDimmed)$/;
function unShrine(v) { if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.txs)) return v; const n = v.txs.filter(t => t && t.src === 'shrine-tears').length; if (!n) return v; return { ...v, txs: v.txs.filter(t => !(t && t.src === 'shrine-tears')), rev: typeof v.rev === 'number' ? v.rev - n : v.rev }; }
/* v1556 Achievement Journal (Phil 17 Dec): feats earned in these fights (or credited at boot for what the save already proves) are new
   bookkeeping the old tree never wrote - led.ach, its journal:<id> ledger rows and gain-log lines, the diamonds they paid and the rev bumps (rev left out of every ledger, old and new). The fights still compare. */
function unJournal(v) { if (v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.gainLog)) v = { ...v, gainLog: v.gainLog.filter(g => !(g && g.r === 'journal')) }; if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.txs) || !('rev' in v)) return v; const paid = Object.values((v.ach && v.ach.paid) || {}).reduce((s, p) => s + ((p && p.gems) | 0), 0); const o = { ...v, txs: v.txs.filter(t => !(t && typeof t.src === 'string' && /^journal:/.test(t.src))) }; delete o.ach; delete o.rev; if (typeof o.gems === 'number') o.gems -= paid; return o; }
function norm(v, k) {
  v = unShrine(unJournal(v));
  if (Array.isArray(v)) return v.map(x => norm(x));
  if (v && typeof v === 'object') { const o = {}; for (const kk of Object.keys(v).sort()) { if (CLOCK.test(kk) || IDS.test(kk) || SHRINE_KEYS.test(kk)) continue; o[kk] = norm(v[kk], kk); } return o; }
  if (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v)) return '<id>';
  return v;
}
const digest = v => JSON.stringify(norm(v));

// the seed world: built once on this tree, stored as split-v1 so both trees read it
async function seedWorld() {
  const S = await R.server({ env: { DB_STORE_PIECES: '0' } });
  try {
    const B = await R.boot(S, 'ak', 16);
    for (let i = 0; i < 16; i++) {
      const p = B.players[i], sq = SQUADS[i % SQUADS.length];
      const g = await S.req('POST', '/api/admin/led-grant', { userId: p.id, unlock: sq, heroKeys: sq, px: 900000 + i * 40000, heroXp: 150000 + i * 30000 }, B.A);
      assert.equal(g.body.ok, true, JSON.stringify(g.body).slice(0, 120));
      await S.req('POST', '/api/save', { wall: sq.map(k => ({ key: k })), roster: { __save: JSON.stringify({ filler: 'z'.repeat(20000 + i * 1000), whispers: {} }) } }, p.token, p.ip);
    }
    await R.sleep(800); await S.kill();
    const w = WS.readWorld(S.db);
    for (const p of B.players) { const u = w.users[p.id]; u.pvpMail = Array.from({ length: 20 }, (_, j) => ({ id: 'pm' + j, from: 'x', kind: 'note', t: j, text: 'q'.repeat(300) })); }
    WS.writeWorld(S.db, w);
    return { db: S.db, B };
  } finally { await S.kill(); }
}

async function runOn(dir, seed) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-atkcopy-')), db = path.join(temp, 'db.json');
  fs.copyFileSync(seed.db, db); fs.cpSync(seed.db + '.d', db + '.d', { recursive: true });
  const S = await R.server({ dir, temp, db, env: { DB_STORE_PIECES: '0' } });
  await S.start(seed.B.adminId);
  try {
    const A = (await S.req('POST', '/api/login', { name: 'akAdm', pass: 'password1' })).body.token;
    const P = seed.B.players, replies = [];
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 8; i++) {
        const atk = P[i], def = P[8 + i], sq = SQUADS[i % SQUADS.length];
        if (round === 0) { const w = await S.req('POST', '/api/world/war/declare', { defId: def.id, requestId: 'ac-war-' + i }, atk.token, atk.ip);
          assert.ok(w.body.ok, 'declare ' + JSON.stringify(w.body).slice(0, 160)); await R.sleep(Math.max(0, (w.body.readyAt || 0) - Date.now()) + 60); }
        const m = await S.req('POST', '/api/world/city/start', { defId: def.id, heroIds: sq, requestId: 'ac-march-' + round + '-' + i }, atk.token, atk.ip);
        if (!m.body.ok && /0% HP/.test(m.body.error || '')) { replies.push({ skipped: 'fallen squad' }); continue; }   // a squad wiped in round 1 cannot march again (the same on both trees)
        assert.ok(m.body.ok, 'march ' + JSON.stringify(m.body).slice(0, 160)); await R.sleep(Math.max(0, m.body.arriveAt - Date.now()) + 60);
        /* v1514: the castle fight's seed is tied to the march (its start request id); the old tree seeds by the attack's request id - the same id here keeps both fights equal */
        let a = null; for (let t = 0; t < 20; t++) { a = await S.req('POST', '/api/pvp/attack', { defId: def.id, marchId: m.body.marchId, requestId: 'ac-march-' + round + '-' + i }, atk.token, atk.ip); if (a.status !== 503) break; await R.sleep(200); }
        assert.ok(a.body.ok, 'attack ' + JSON.stringify(a.body).slice(0, 200));
        replies.push(a.body);
      }
    }
    await R.sleep(500);
    const st = (await S.req('GET', '/api/dev/save-stats', null, A)).body;
    await S.kill();
    const w = WS.readWorld(db), accounts = {};
    for (const p of P) { const u = w.users[p.id]; accounts[p.id] = { led: u.led, witch: u.witch, worldCityMarches: u.worldCityMarches, worldWars: u.worldWars, pvpMail: (u.pvpMail || []).slice(-20), pvpDay: u.pvpDay, gainLog: u.gainLog, wall: u.wall, team: u.team }; }
    // v1455 (065f739d2, lockdown Mail fixes "No lost reports"): a player keeps 200 war reports (PVP_MAIL_KEEP, was 20), so this tree still holds the
    // 20 seeded notes that 59eaefba drops - only the newest 20 (the ones both trees keep) are compared
    const sizes = P.slice(0, 16).map(p => JSON.stringify(w.users[p.id]).length);
    return { replies, accounts, copy: st.attackCopy || null, sizes };
  } finally { await S.kill(); }
}

function compare(a, b) {
  const diffs = [];
  a.replies.forEach((r, i) => { if (digest(r) !== digest(b.replies[i])) diffs.push('attack ' + i); });
  for (const id of Object.keys(a.accounts)) if (digest(a.accounts[id]) !== digest(b.accounts[id])) { diffs.push('account ' + id.slice(0, 6));
    if (process.env.DBG && diffs.length === 1) { const x = norm(a.accounts[id]), y = norm(b.accounts[id]); const walk = (p, u, v) => { if (JSON.stringify(u) === JSON.stringify(v)) return; if (u && v && typeof u === 'object' && typeof v === 'object') { for (const k of new Set([...Object.keys(u), ...Object.keys(v)])) walk(p + '.' + k, u[k], v[k]); } else console.log('DIFF', p, String(JSON.stringify(u)).slice(0, 150), '|', String(JSON.stringify(v)).slice(0, 150)); }; walk('', x, y); } }
  return diffs;
}

// a deliberately broken copy for the control: the staged ledger hides the hero levels the fight reads
// 4 Nov 2026: this tree runs as a copy too (unbroken for the comparison), its game page with the 2 Nov global engine changes undone (v1254 enemy
// nerf, v1258 resize, v1260 wave hold - tests/helpers/global-1254-1260.js), so the fights still compare with 59eaefba; test_size_1258 checks the resize
function brokenTree(name, intact) {
  const dir = path.join(R.root, name || '.ctl-broken-copy'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const tar = execFileSync('git', ['archive', '--format=tar', 'HEAD', '--', '.', ':!assets'], { cwd: R.root, maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', dir.split(path.sep).join('/')], { input: tar, maxBuffer: 1 << 30 });
  for (const f of ['server.js', ...fs.readdirSync(path.join(R.root, 'server')).filter(n => /\.js$/.test(n)).map(n => 'server/' + n)]) fs.copyFileSync(path.join(R.root, f), path.join(dir, f));   // this tree's code, whatever is committed (v1128: every server module - store-io.js is new)
  fs.symlinkSync(path.join(R.root, 'assets'), path.join(dir, 'assets'), 'junction');
  { const g = path.join(dir, 'emberweave-heroes.html'); fs.writeFileSync(g, require('./helpers/global-1254-1260.js').undoText(fs.readFileSync(path.join(R.root, 'emberweave-heroes.html'), 'utf8'))); }
  { /* v1397 (Phil 17 Nov: "raise the base health of all classes now" / "everyone double + 1000 for everyone but tanks" / "thats at 100"; branch v1397-hp):
       the HP rule also lives in server/sim.js (the server's snapshots) - undone there like the page, so the fights still compare with 59eaefba;
       tests/test_tank_hp.js and tests/test_parity_harness.js check v1397 itself */
    const p = path.join(dir, 'server/sim.js'); fs.writeFileSync(p, require('./helpers/global-1254-1260.js').hp1397Back(fs.readFileSync(p, 'utf8'))); }
  { /* v1370 (Phil 11 Nov, approved): stars are flat stats, not a multiplier - the old star rule is put back in this copy (page, sim, spec) so the
       fights still compare with 59eaefba; tests/test_refine_mythical_1369.js checks the star track itself */
    const U = require('./helpers/star-track-undo-1370.js'), ed = (f, fn) => { const p = path.join(dir, f); fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8'))); };
    ed('emberweave-heroes.html', U.undoPage); ed('server/sim.js', U.undoSim); ed('server.js', U.undoServer); }
  { /* v1473 (Phil 29 Nov): the ult / hard CC cancel a basic attack's pending blow - switched off in this copy so the fights still compare with 59eaefba;
       tests/test_battle_rules_1464.js (line 6) checks the cancel itself */
    const p = path.join(dir, 'emberweave-heroes.html'); fs.writeFileSync(p, require('./helpers/mythedge-1525.js').undoText(require('./helpers/growth-1489.js').undoText(require('./helpers/swing-cancel-1473.js').undoText(fs.readFileSync(p, 'utf8'))))); }
  { /* v1489 (Phil 3 Dec: growth by damage type; "Ship it, but fix Aldren"): Attack / Ability Power growth (and with it the server's ability-line
       test for Academy / star AP flats, sim.js hasAbilityLine) also lives in server/sim.js - undone there like the page, so the fights still compare
       with 59eaefba; tests/test_sim_parity.js and audit/growth-by-damage-type-03DEC2026.md check v1489 itself */
    const p = path.join(dir, 'server/sim.js'); fs.writeFileSync(p, require('./helpers/mythedge-1525.js').undoText(require('./helpers/growth-1489.js').undoText(fs.readFileSync(p, 'utf8')))); }
  { /* v1289 (Phil 5 Nov: "Yenna, sorrel, gruel" -> 1 star): their stars also live in the server copy - undone like the page, so the
       fights still compare with 59eaefba */
    const undoStars = (f, re) => { const p = path.join(dir, f); if (!fs.existsSync(p)) return; let s = fs.readFileSync(p, 'utf8'); for (const k of ['gruel', 'sorrel', 'yenna']) s = s.replace(re(k), m => m.replace(/(stars"?:\s*)1/, '$12')); fs.writeFileSync(p, s); };
    undoStars('server/sim.js', k => new RegExp('\\n\\s*' + k + ':\\{[^\\n]*?stars:1'));
    undoStars('hero_base.json', k => new RegExp('"' + k + '":\\s*\\{[^{}]*?"stars":\\s*1'));
    { const p = path.join(dir, 'server.js'); let s = fs.readFileSync(p, 'utf8'); s = s.replace(/const POOL_START_STARS=\{[^}]*\}/, m => m.replace(/\bgruel:1/, 'gruel:2')); fs.writeFileSync(p, s); } }
  if (intact) return dir;
  const f = path.join(dir, 'server.js'); let s = fs.readFileSync(f, 'utf8');
  const marker = "function _stageAccount(live,depth){\r\n  const out={}, copied=new Map(), touched=new Set();";
  assert.ok(s.includes(marker) || s.includes(marker.replace(/\r\n/g, '\n')), 'broken-tree marker present');
  s = s.replace(/(function _stageAccount\(live,depth\)\{\r?\n  const out=\{\}, copied=new Map\(\), touched=new Set\(\);)/, "$1 if(live&&live.hero&&live.unlocked) live={...live,hero:{}};");
  fs.writeFileSync(f, s); return dir;
}

(async () => {
  let failed = false, broken = null, mineDir = null;
  try {
    const seed = await seedWorld();
    mineDir = brokenTree('.ctl-this-tree', true);
    const mine = await runOn(mineDir, seed), ctl = await runOn(R.controlTree(), seed);
    /* v1520 (march-slim): this tree keeps settled marches small (no squad snapshots, no Witches Hut copy, the holder's own fields) - the
       control's accounts get the same record shapes (server/march-slim.js, as test_war_watch_1491), everything else is compared as before */
    { const MSL = require('../server/march-slim.js'), K = new Set([undefined, '', 'castle', 'embattack', 'siege', 'mine']);
      if (process.env.DB_MARCH_SLIM !== '0') for (const a of Object.values(ctl.accounts)) for (const L of [a && a.worldCityMarches, a && a.worldMineMarches]) if (Array.isArray(L)) for (const m of L) MSL.slimOld(m, K); }
    const diffs = compare(mine, ctl);
    R.ok(mine.replies.length === 16 && ctl.replies.length === 16, '16 attacks ran on both trees (8 pairs x 2 rounds)');
    R.ok(diffs.length === 0, 'every attack reply (result + replay: seed, snapshots, foe, duration in ticks, units) and every account after is identical to ' + R.CONTROL_SHA + ' (whole copies) - ' + (diffs.length ? 'DIFF: ' + diffs.join(', ') : '0 differences'));
    const r0 = mine.replies[0], dur = (r0.replay && r0.replay.durationSec) || (r0.battle && r0.battle.durationSec);
    R.ok(mine.replies.filter(r => !r.skipped).length >= 8 && mine.replies.filter(r => !r.skipped).every(r => r.replay && Array.isArray(r.replay.snaps) && r.replay.snaps.length), 'the compared replies carry the full replay (' + mine.replies.filter(r => !r.skipped).length + ' fights; first ' + dur + ' s)');
    const whole = mine.sizes.reduce((x, y) => x + y, 0) / mine.sizes.length, perAttack = mine.copy ? mine.copy.bytesCopied / mine.replies.filter(r => !r.skipped).length : null;
    R.ok(mine.copy && mine.copy.accounts === 2 * mine.replies.filter(r => !r.skipped).length && perAttack < whole, 'bytes copied per attack: ' + Math.round(perAttack) + ' B for two accounts (was two whole accounts, ' + Math.round(2 * whole) + ' B)');
    broken = brokenTree();
    const bad = await runOn(broken, seed), badDiffs = compare(bad, ctl);
    R.ok(badDiffs.length > 0, 'CONTROL: a copy that hides the hero ledger from the fight is caught by the same comparison (' + badDiffs.length + ' differences)');
  } catch (e) { failed = true; console.error('FAIL ' + (e && e.stack || e)); }
  finally { R.removeControlTree(); if (mineDir) { try { fs.unlinkSync(path.join(mineDir, 'assets')); } catch (_) {} fs.rmSync(mineDir, { recursive: true, force: true }); } if (broken) { try { fs.unlinkSync(path.join(broken, 'assets')); } catch (_) {} fs.rmSync(broken, { recursive: true, force: true }); } }
  console.log('test_attack_copy.js: ' + R.passed() + ' checks passed, ' + (failed ? 1 : 0) + ' failed');
  process.exit(failed ? 1 : 0);
})();
