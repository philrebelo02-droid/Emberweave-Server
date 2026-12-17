// v1560 WALL DAMAGE RESCALE (Phil 17 Dec 2026 13:0x). Shown that a maxed War Shrine made a won 5-hero castle hit 52.5 % of a wall
// (105 % on the first hit with Breach, 77.5 % / 155 % with EDP 15), Phil: "No" / "That 50% should be 50% of that 10%".
// Every attacker wall bonus is now a percent OF the base hit (hitByLine x city-level mitigation):
//   War Shrine attack upgrades (one key, wallDmgPct) at most +50 %; Breach first won hit of the day +50 % more (x2.0 at max);
//   EDP up to +50 % at EDP 15 multiplied on top (Phil 17 Dec 13:4x: "Raise edp to 50% at edp15"); defender War Shrine protection (wallTakenPct) at most -30 % (was -55 %); Moat / Last Gate unchanged.
// The server's own code runs here: server/war-shrine.js (the tree) + server.js WALL_DUR..PATRON_COSTS (wallHit, shrineBreach, ...).
// CONTROL: live v1553 6052c7f2b - the same castle hit with the old code gives the old 52.5 / 105 / 77.5 / 155 %.
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let P = 0, F = 0;
const ok = (c, m, x) => { if (c) { P++; console.log('  ok   ' + m); } else { F++; console.log('  FAIL ' + m + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const T0 = Date.parse('2026-12-17T17:00:00Z');

/* one sandbox per server.js + war-shrine.js source pair */
function load(srv, wsSrc) {
  const m = { exports: {} }; new Function('module', 'exports', 'require', wsSrc)(m, m.exports, require); const W = m.exports;
  const src = srv.slice(srv.indexOf('const PATRON_EDP_ROWS='), srv.indexOf('const PATRON_COSTS='));
  const ctx = vm.createContext({ Math, Number, Object, Set, Date, JSON, guildInfirmarySettle() {},
    WAR_SHRINE: W, ensureLedger: u => (u.led = u.led || {}), shrineOf: u => ((u.led = u.led || {}).shrine = W.norm(u.led.shrine)),
    ensureAcad: u => ({ lv: { academy: u.acadLv | 0 } }), patronLevels: led => ({ prestiged: !!led.edp, edp: led.edp | 0, egp: 15 }),
    nyDayKey: t => new Date(t).toISOString().slice(0, 10),
    WORLD_LOCATION: { REGIONS: {}, footKeys: () => [], openInRegion: () => null }, worldBlockedKeys: () => new Set() });
  vm.runInContext(src + '\nthis.wallHit=wallHit; this.wallHitPct=wallHitPct; this.shrineBreach=shrineBreach; this.patronWallBonus=patronWallBonus;' +
    'this.WALL_BONUS=typeof WALL_BONUS!=="undefined"?WALL_BONUS:null;', ctx);
  return { W, ctx };
}
const maxed = (W, keys) => { const s = W.fresh(); for (const n of W.NODES) if (n.path === 'utility' && n.fx.some(([k]) => keys.includes(k))) s.r[n.id] = n.ranks; return s; };
/* one won castle hit the way the server makes it (castleArrivalPlan / rallyCastleLoot): hit.mult=shrineBreach(attacker); wallHit(...,0,...) */
function castleHit(env, o) {
  const { W, ctx } = env;
  const atk = o.atk || { led: { shrine: o.atkShrine ? maxed(W, ['wallDmgPct', 'wallPct', 'breach']) : W.fresh(), edp: o.edp | 0 } };
  const def = { acadLv: o.defLv | 0, worldLocation: { region: 'none', x: 1, y: 1 }, wallDur: { pct: 100, t: o.t || T0 },
    led: { shrine: o.defShrine ? maxed(W, ['wallTakenPct']) : W.fresh() } };
  const hit = { drop: 0 }; hit.mult = ctx.shrineBreach(atk, o.t || T0);
  ctx.wallHit(def, o.n == null ? 5 : o.n, o.t || T0, o.atkLv | 0, 0, 'x', null, hit);
  return { drop: hit.drop, atk };
}

const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8'), wsSrc = fs.readFileSync(path.join(ROOT, 'server', 'war-shrine.js'), 'utf8');
const E = load(srv, wsSrc), W = E.W;

// 1. the tree: every node value (at max rank), one key, the totals
{ const want = { siegecraft: 2, wallbreaker: 2, batteringram: 2, sapper: 3, catapult: 4, firebrand: 3, siegeengineer: 4, torchbearer: 5, trebuchet: 5,
    doombringer: 6, wreckingball: 9, breach: 5 };
  const wantT = { irongates: 3, stoneskin: 3, bastion: 5, fortress: 8, citadel: 11 };
  const got = {}, gotT = {}; for (const n of W.NODES) for (const [k, v] of n.fx) { if (k === 'wallDmgPct') got[n.k] = v; if (k === 'wallTakenPct') gotT[n.k] = v; }
  ok(JSON.stringify(got) === JSON.stringify(want), 'attack upgrades (+% of the base hit at max): Siegecraft 2, Wallbreaker 2, Battering Ram 2, Sapper 3, Catapult 4, Firebrand 3, Siege Engineer 4, Torchbearer 5, Trebuchet 5, Doombringer 6, Wrecking Ball 9, BREACH 5', got);
  ok(JSON.stringify(gotT) === JSON.stringify(wantT), 'defence upgrades (-% of each hit at max): Iron Gates 3, Stone Skin 3, Bastion 5, Fortress 8, Citadel 11', gotT);
  ok(!W.NODES.some(n => n.fx.some(([k]) => k === 'wallPct')), 'no upgrade gives added wall points any more (wallPct gone - Wallbreaker, Catapult, Torchbearer, Wrecking Ball are % of the hit)');
  const all = maxed(W, ['wallDmgPct', 'wallTakenPct', 'wallPct', 'breach']);
  ok(W.pct(all, 'wallDmgPct') === 50 && W.pct(all, 'wallTakenPct') === 30 && W.pct(all, 'wallPct') === 0 && W.hasBreach(all), 'whole tree: +50 % wall damage, -30 % wall damage taken, Breach owned');
  const lane = W.fresh(); lane.r.u_wreckingball = 1; ok(W.pct(lane, 'wallDmgPct') === 1.8, 'a lane upgrade gives a fifth a level (Wrecking Ball level 1 = +1.8 %)');
  const n = W.TREE.nodes.find(x => x.k === 'wreckingball'), b = W.TREE.nodes.find(x => x.k === 'breach');
  ok(n.text === '+9% wall damage per castle hit' && b.text === 'Your first won castle hit each day does +50% wall damage, +5% wall damage per castle hit', 'the tree the client gets says it in player words', [n.text, b.text]);
  ok(W.NODES.filter(x => x.wired).length === 163, 'every one of the 163 upgrades is still wired');
}
// 2. the castle hit, every combination (5 heroes, equal levels unless said)
const rows = [
  ['normal 5-hero hit', {}, 10],
  ['maxed War Shrine (+50 % of 10 %)', { atkShrine: true }, 15],
  ['maxed War Shrine, first won hit of the day (Breach +50 %)', { atkShrine: true, first: true }, 20],
  ['EDP 15 alone (+50 % of 10 %, Phil 13:4x \"Raise edp to 50% at edp15\")', { edp: 15 }, 15],
  ['EDP 6 alone (+20 %)', { edp: 6 }, 12],
  ['maxed War Shrine + EDP 15', { atkShrine: true, edp: 15 }, 22.5],
  ['maxed War Shrine + EDP 15, first hit', { atkShrine: true, edp: 15, first: true }, 30],
  ['normal hit vs maxed defender (-30 %)', { defShrine: true }, 7],
  ['maxed War Shrine vs maxed defender', { atkShrine: true, defShrine: true }, 10.5],
  ['everything maxed, first hit, vs maxed defender', { atkShrine: true, edp: 15, first: true, defShrine: true }, 21],
  ['maxed + EDP 15, city 4 levels above (-12 %, 3 % a level)', { atkShrine: true, edp: 15, defLv: 44, atkLv: 40 }, 19.8],
  ['maxed + EDP 15, city 30 levels above (counted as 10: -30 %)', { atkShrine: true, edp: 15, defLv: 70, atkLv: 40 }, 15.75],
  ['maxed + EDP 15, city 10 levels above (-30 %, the most it cuts)', { atkShrine: true, edp: 15, defLv: 50, atkLv: 40 }, 15.75],
  ['maxed, attacker 15 levels ABOVE the city (counted as 10: +30 %)', { atkShrine: true, defLv: 25, atkLv: 40 }, 19.5],
  ['everything maxed, first hit, attacker 10+ levels above: the most any hit can do', { atkShrine: true, edp: 15, first: true, defLv: 0, atkLv: 10 }, 39]
];
for (const [name, o, want] of rows) {
  const t = T0;   // every row uses a fresh attacker, so its first hit of the day IS the Breach hit (unless marked used below)
  const atk = { led: { shrine: o.atkShrine ? maxed(W, ['wallDmgPct', 'wallPct', 'breach']) : W.fresh(), edp: o.edp | 0 } };
  if (o.atkShrine && !o.first) atk.led.shrine.breachDay = new Date(t).toISOString().slice(0, 10);   // Breach already used today
  const got = castleHit(E, Object.assign({}, o, { atk, t })).drop;
  ok(near(got, want), name + ': ' + want + ' % of the wall', got);
}
// heroes 1-5, plain and fully maxed (first hit) - fewer heroes scale as before
{ const base = [1, 2, 3, 4, 5].map(n => castleHit(E, { n }).drop), top = [1, 2, 3, 4, 5].map(n => castleHit(E, { n, atkShrine: true, edp: 15 }).drop);
  ok(base.join() === '2,4,6,8,10', 'heroes 1-5, no bonus: 2 / 4 / 6 / 8 / 10 %', base);
  ok([6, 12, 18, 24, 30].every((v, i) => near(top[i], v)), 'heroes 1-5, everything maxed, first hit: 6 / 12 / 18 / 24 / 30 % (x3 of each line)', top);
  const later = [1, 2, 3, 4, 5].map(n => { const a = { led: { shrine: maxed(W, ['wallDmgPct', 'wallPct', 'breach']), edp: 15 } }; a.led.shrine.breachDay = '2026-12-17'; return castleHit(E, { n, atk: a }).drop; });
  ok([4.5, 9, 13.5, 18, 22.5].every((v, i) => near(later[i], v)), 'heroes 1-5, maxed + EDP 15, later hits: 4.5 / 9 / 13.5 / 18 / 22.5 %', later); }
// Breach: only the first won hit of the game day, and it is only +50 % of the base hit
{ const a = { led: { shrine: maxed(W, ['wallDmgPct', 'wallPct', 'breach']), edp: 0 } };
  const h = [castleHit(E, { atk: a, t: T0 }).drop, castleHit(E, { atk: a, t: T0 + 60000 }).drop, castleHit(E, { atk: a, t: T0 + 864e5 }).drop];
  ok(near(h[0], 20) && near(h[1], 15) && near(h[2], 20), 'Breach: first hit of the day 20 %, the next 15 %, next game day 20 % again', h);
  const nb = { led: { shrine: maxed(W, ['wallDmgPct', 'wallPct']), edp: 0 } }; delete nb.led.shrine.r.u_breach;
  ok(near(castleHit(E, { atk: nb }).drop, 14.5), 'without the BREACH hub (its own +5 %) a maxed lane tree is +45 %: 14.5 %'); }
// the defender side: Moat halves the first hit of the day as before, Last Gate as before
{ const moat = W.fresh(); moat.r.u_moat = 5; const a = { led: { shrine: maxed(W, ['wallDmgPct', 'wallPct', 'breach']), edp: 15 } };
  const def = { acadLv: 0, worldLocation: { region: 'none', x: 1, y: 1 }, wallDur: { pct: 100, t: T0 }, led: { shrine: moat } };
  const h1 = { drop: 0 }; h1.mult = E.ctx.shrineBreach(a, T0); E.ctx.wallHit(def, 5, T0, 0, 0, 'x', null, h1);
  const h2 = { drop: 0 }; h2.mult = E.ctx.shrineBreach(a, T0 + 1000); E.ctx.wallHit(def, 5, T0 + 1000, 0, 0, 'x', null, h2);
  ok(near(h1.drop, 15) && near(h2.drop, 22.5), 'Moat (max) halves the first hit of its day: 30 % -> 15 %, the next one 22.5 %', [h1.drop, h2.drop]); }
// the multiplier can never go past the rules, whatever is passed
{ const c = E.ctx;
  ok(c.WALL_BONUS && c.WALL_BONUS.shrineMaxPct === 50 && c.WALL_BONUS.breachPct === 50 && c.WALL_BONUS.edpMaxPct === 50 && c.WALL_BONUS.takenMaxPct === 30 && c.WALL_BONUS.maxMul === 3, 'WALL_BONUS: Shrine 50, Breach 50, EDP 50, defence 30 (percent of the base hit), x3 at most');
  ok(near(c.wallHitPct(5, 0, 0, 99), 30) && near(c.wallHitPct(5, 0, 50, 99), 39) && c.wallHitPct(5, 0, 0, 0) === 10 && c.wallHitPct(5, 0, 0, 0.5) === 10 && c.wallHitPct(5) === 10, 'wallHitPct: the multiplier is held between x1 and x3 (a 5-hero hit at equal levels is never above 30 %, never below 10 %; with the +30 % level gap never above 39 %)');
  const over = W.fresh(); for (const n of W.NODES) over.r[n.id] = n.ranks; const fake = { led: { shrine: over, edp: 99 } };
  ok(near(castleHit(E, { atk: fake }).drop, 30) && near(castleHit(E, { atk: { led: { shrine: { r: Object.assign({}, over.r) }, edp: 99 } }, atkLv: 99 }).drop, 39), 'every node + an out-of-range EDP + a huge level gap still hits 39 % at most'); }
// v1560 city-level gap, BOTH ways at 3 % a level (Phil 17 Dec 14:xx: "Both ways, 5% a level" / "Make is 3%" / "Actually make it max 10 levels"): a normal 5-hero hit
{ const g = [-40, -15, -11, -10, -8, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 9, 10, 11, 15, 30, 40].map(d => castleHit(E, { defLv: 50 + d, atkLv: 50 }).drop);
  const want = [13, 13, 13, 13, 12.4, 11.5, 11.2, 10.9, 10.6, 10.3, 10, 9.7, 9.4, 9.1, 8.8, 8.5, 8.2, 7.3, 7, 7, 7, 7, 7];
  ok(want.every((v, i) => near(g[i], v)), 'defender BELOW: +3 % a level, 10 below = 13 % (x1.30), 11/15/40 below still 13 %; equal 10 %; ABOVE: -3 % a level, 10 above = 7 % (x0.70), 11/15/30/40 above still 7 %', g);
  const r = d => castleHit(E, { defLv: 50 + d, atkLv: 50 }).drop / 10;
  ok(near(r(10), 0.7) && near(r(15), 0.7) && near(r(-10), 1.3) && near(r(-15), 1.3), 'level factor: defender +10 / +15 = x0.70, -10 / -15 = x1.30 ("Actually make it max 10 levels")');
  ok(/const WALL_LEVEL=Object\.freeze\(\{ pct:3, levels:10 \}\);/.test(srv) && /mitigatePerLevel:WALL_LEVEL\.pct, boostMaxPct:WALL_LEVEL\.pct\*WALL_LEVEL\.levels, mitigateMaxPct:WALL_LEVEL\.pct\*WALL_LEVEL\.levels/.test(srv), 'WALL_LEVEL 3 % a level, 10 levels each way (+-30 %); the City Wall tab gets the numbers'); }
// a dimmed Shrine Flame halves the Shrine part (Breach stays a +50 %)
{ const a = { led: { shrine: maxed(W, ['wallDmgPct', 'wallPct', 'breach']), edp: 0 } }; a.led.shrine.dimUntil = T0 + 3600000;
  ok(near(castleHit(E, { atk: a }).drop, 17.5), 'dimmed flame: Shrine +25 % + Breach +50 % = 17.5 % on the first hit', castleHit(E, { atk: a, t: T0 + 1 }).drop); }

// 3. one path for every castle hit
ok((srv.match(/hit\.mult=shrineBreach\((me,battleAt|actor,at)\);/g) || []).length === 2, 'city attacks and Group Attacks both set hit.mult=shrineBreach(...)');
ok(/wallFell=wallHit\(d,ids\.length,battleAt,ledPlayerLevel\(ensureLedger\(me\)\),0,me\.name,march\.depart,hit\);/.test(srv) &&
  /const fell=wallHit\(real,winning\.heroIds\.length,at,ledPlayerLevel\(led\),0,actor\.name,r\.departAt,hit\);/.test(srv), 'neither passes added points any more (EDP and the Shrine ride in hit.mult)');
ok(!/patronWallBonus\(me\)\+|patronWallBonus\(actor\)\+|'wallPct'\)/.test(srv), 'no "+EDP points + wallPct" sum left anywhere in server.js');
ok((srv.match(/wallHit\(/g) || []).length === 3, 'wallHit is called only from these two places (+ its definition)');
ok(/if\(out\)\{ out\.wallPct=wallPct; out\.drop=hit\.drop; \}/.test(srv) && /shrineFlameHit\(me,d,hit\.drop,/.test(srv), 'the Shrine Flame still reads the real drop (hit.drop)');

// 4. player text: the effect lines, the EDP lines, the patch note
{ const PB = require(path.join(ROOT, 'server', 'patron-benefits.js')); const B = PB.PATRON_BENEFITS || PB;
  ok([1, 15].every(e => (B.edp[e] || []).some(s => /more wall damage on every city attack hit$/.test(s))) && B.edp[15].some(s => s === '+50% more wall damage on every city attack hit') && B.edp[3].some(s => s === '+10% more wall damage on every city attack hit') && B.edp[1].some(s => s === '+3.3% more wall damage on every city attack hit') && !JSON.stringify(B).includes('(added)'),
    'the EDP chart: "+50% more wall damage on every city attack hit" at EDP 15 (EDP 3 +10 %, EDP 1 +3.3 %; no more "(added)")');
  const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
  ok(/row\(t\('patron\.wall_damage'\),'\+'\+\(Math\.round\(50\*e\/15\*10\)\/10\)\+'%'\)/.test(html), 'the Patron screen row shows the same +50*edp/15 % as the server');
  ok(!/of total wall durability as damage per city attack/.test(html), 'the page no longer rewrites the EDP line into "of total wall durability" (that was the added-points rule)');
  const CODES = ['en', 'es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'];
  const enOld = JSON.parse(cp.execSync('git show 6052c7f2b:lang/en.json', { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
  const h8 = s => require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 8);
  const V = JSON.parse(html.match(/\nconst EW_LANG_V=(\{.*?\});/)[1]), CV = JSON.parse(html.match(/\nconst EW_LANG_CV=(\{.*?\});/)[1]);
  for (const c of CODES) {
    const raw = fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8'), L = JSON.parse(raw);
    const old = JSON.parse(cp.execSync('git show 6052c7f2b:lang/' + c + '.json', { cwd: ROOT, maxBuffer: 64 << 20 }).toString());
    const keys = ['wsfx.wall_dmg_pct', 'wsfx.breach', 'patron.wall_damage', 'wall.dur_city_v'];
    ok(keys.every(k => L[k] && L[k] !== old[k]) && /\{v\}/.test(L['wsfx.wall_dmg_pct']) && /50/.test(L['wsfx.breach']) && !/\{v\}/.test(L['wsfx.breach']) && V[c] === h8(raw),
      c + ': Shrine wall damage, Breach and the EDP row say the new rule; EW_LANG_V matches', keys.map(k => L[k]));
  }
  ok(/"wsfx\.wall_dmg_pct":"\+\{v\}% wall damage per castle hit"/.test(html) && /"wsfx\.breach":"Your first won castle hit each day does \+50% wall damage"/.test(html), 'the page\'s built-in English pack has the new lines');
  const tpl = t => { let n = 0; return t.replace(/\{[^{}]*\}|<[^>]*>|&#?\w+;|\d+(?:\.\d+)?/g, m => ('{<&'.includes(m[0]) ? m : '{' + (n++) + '}')); };
  const notes = JSON.parse(fs.readFileSync(path.join(ROOT, 'patchnotes.json'), 'utf8')).patches, note = notes.find(n => /castle wall damage/i.test(n.title));
  ok(note && note.items.length === 5 && ![note.title, ...note.items].some(s => /\d/.test(s)), 'patch note "' + (note && note.title) + '": 5 items, no digits in the English', note);
  const edpKey = tpl('+10% more wall damage on every city attack hit');
  for (const c of CODES.filter(c => c !== 'en').concat(['en-XA'])) {
    const raw = fs.readFileSync(path.join(ROOT, 'lang', c + '.content.json'), 'utf8'), C = JSON.parse(raw);
    ok(note && [note.title, ...note.items].every(s => C[tpl(s)]) && C[edpKey] && /\{0\}/.test(C[edpKey]) && CV[c === 'en-XA' ? 'qps' : c] === h8(raw), c + ': the patch note and the EDP chart line are translated; EW_LANG_CV matches');
  }
}

// CONTROL: the live code (6052c7f2b) still makes the numbers Phil said no to
{ const g = p => cp.execSync('git show 6052c7f2b:' + p, { cwd: ROOT, maxBuffer: 64 << 20 }).toString();
  const L = load(g('server.js'), g('server/war-shrine.js')), LW = L.W;
  const live = o => { const atk = { led: { shrine: o.s ? maxed(LW, ['wallDmgPct', 'wallPct', 'breach']) : LW.fresh(), edp: o.edp | 0 } }; if (o.s && !o.first) atk.led.shrine.breachDay = '2026-12-17';
    const mult = L.ctx.shrineBreach(atk, T0);   // the live wallHit's own sum, before the 100 % wall cap: wallHitPct(n, .., EDP + wallPct points) x mult
    return L.ctx.wallHitPct(5, 0, 0, L.ctx.patronWallBonus(atk) + LW.pct(atk.led.shrine, 'wallPct')) * mult; };
  const v = [live({ s: true }), live({ s: true, first: true }), live({ s: true, edp: 15 }), live({ s: true, edp: 15, first: true })];
  ok(near(v[0], 52.5) && near(v[1], 105) && near(v[2], 77.5) && near(v[3], 155), 'CONTROL live 6052c7f2b: maxed 52.5 %, first hit 105 %, + EDP 15 77.5 % / 155 % (what Phil said no to)', v); }

console.log('test_shrine_wall_1560.js: ' + P + ' passed, ' + F + ' failed');
if (F) process.exit(1);
