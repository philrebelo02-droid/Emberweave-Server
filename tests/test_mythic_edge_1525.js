// v1525 MYTHICAL EDGE (Phil 9 Dec 2026, open orders 17NOV2026 ~783-797) - hidden, part of each Mythical's own base stat line.
// Melee + Support Mythicals: whole Armor / Magic Resist x1.10, +5% Crit Resist. Caster Mythicals: ignore 15% of the target's Magic Resist.
// Marksman Mythicals: ignore 15% of the target's Armor (no Marksman Mythical yet - checked on a stand-in line).
// No text anywhere; card power never shows it. Server core, page engine and the hero screen agree.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), cp = require('child_process'), Module = require('module');
const ROOT = path.join(__dirname, '..');
process.on('uncaughtException', e => { console.log('  FAIL crashed: ' + (e && e.stack || e)); console.log('test_mythic_edge_1525.js: crashed'); process.exit(1); });
let PASS = 0, FAIL = 0;
const ck = (n, c, x) => { if (c) { PASS++; console.log('  ok   ' + n); } else { FAIL++; console.log('  FAIL ' + n + (x !== undefined ? ' - ' + JSON.stringify(x) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= (tol == null ? 1e-9 : tol);
const SIM = require(path.join(ROOT, 'server', 'sim.js')), C = SIM.CORE;

const TOUGH = ['konwu', 'aureth', 'hurne', 'hollow', 'hero61'], CASTER = ['vulmar'];
const MYTH = TOUGH.concat(CASTER);
const PLAIN = ['grosk', 'vael', 'meridian', 'deepcleft', 'aldren', 'mellan', 'kharos', 'brannus'];
const OFF = { noMythEdge: true };

console.log('== 1. the Mythicals and their own stat lines ==');
{ const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const m = /const POOL_MYTHIC=\[([^\]]+)\]/.exec(src); const pool = m ? m[1].replace(/'/g, '').split(',').map(s => s.trim()).sort() : [];
  ck('the six Mythicals are the Mythical pool', JSON.stringify(pool) === JSON.stringify(MYTH.slice().sort()), pool);
  const roles = Object.fromEntries(MYTH.map(k => [k, SIM.HERO_BASE[k].role]));
  ck('classes: konwu/aureth/hurne Bruiser, hollow Assassin, hero61 Support, vulmar Mage',
    JSON.stringify(roles) === JSON.stringify({ konwu: 'Bruiser', aureth: 'Bruiser', hurne: 'Bruiser', hollow: 'Assassin', hero61: 'Support', vulmar: 'Mage' }), roles);
  ck('no other hero line carries the edge fields', Object.keys(SIM.HERO_BASE).filter(k => !MYTH.includes(k)).every(k => { const b = SIM.HERO_BASE[k]; return !b.armorPct && !b.mrPct && !b.critRes0 && !b.arIgnore && !b.mrIgnore; }));
}
for (const lv of [1, 50, 100]) {
  for (const k of TOUGH) {
    const on = SIM.heroCombatStats(k, { level: lv }), off = SIM.heroCombatStats(k, { level: lv, extra: OFF });
    ck(k + ' L' + lv + ': Armor x1.10, Magic Resist x1.10, Crit Resist +5%, nothing else moves',
      near(on.armor, off.armor * 1.10, 1e-6) && near(on.mr, off.mr * 1.10, 1e-6) && near(on.critRes, Math.min(0.75, off.critRes + 0.05)) &&
      on.maxHp === off.maxHp && on.atkP === off.atkP && on.atkM === off.atkM && on.mrIgnore === 0 && on.arIgnore === 0,
      { a: [on.armor, off.armor], m: [on.mr, off.mr], c: [on.critRes, off.critRes] });
  }
  const v = SIM.heroCombatStats('vulmar', { level: lv }), v0 = SIM.heroCombatStats('vulmar', { level: lv, extra: OFF });
  ck('vulmar L' + lv + ': ignores 15% Magic Resist (none with the edge off), his own defences unchanged', v.mrIgnore === 0.15 && v0.mrIgnore === 0 && v.arIgnore === 0 && v.armor === v0.armor && v.mr === v0.mr && v.critRes === v0.critRes);
  for (const k of PLAIN) { const a = SIM.heroCombatStats(k, { level: lv }), b = SIM.heroCombatStats(k, { level: lv, extra: OFF });
    if (lv === 50) ck(k + ' (not Mythical) is untouched', JSON.stringify(a) === JSON.stringify(b) && !a.mrIgnore && !a.arIgnore); }
}
{ // gear / glyph / star ratings ride inside the x1.10 ("naturally in their stats as they grow")
  const R = { armor: 300, mr: 200 }, on = SIM.heroCombatStats('hurne', { level: 80, ratings: R, extra: { armorRating: 150, mrRating: 90 } }),
    off = SIM.heroCombatStats('hurne', { level: 80, ratings: R, extra: { armorRating: 150, mrRating: 90, noMythEdge: true } });
  ck('the x1.10 covers gear, glyph and Academy armour too', near(on.armor, off.armor * 1.1, 1e-6) && near(on.mr, off.mr * 1.1, 1e-6) && off.armor > 1500);
  const capped = SIM.heroCombatStats('hurne', { level: 80, ratings: { critRes: 1500 } });
  ck('Crit Resist stays inside the 75% cap', capped.critRes === 0.75);
}

console.log('== 2. percent penetration (server core) ==');
const T = o => Object.assign({ key: 't', role: 'Bruiser', healer: false, maxHp: 1e7, hp: 1e7, energy: 0, atkP: 0, atkM: 0, heal: 0, speed: 1, level: 50,
  armor: 0, mr: 0, armorPen: 0, magicPen: 0, arIgnore: 0, mrIgnore: 0, crit: 0, critDmg: 0.6, critRes: 0, energyReg: 0, startEnergy: 0, regen: 0,
  lifesteal: 0, eva: 0, acc: 0, block: 0, dmgBonus: 1, dmgRed: 0, haste: 1, shieldStr: 1, ctrlHit: 0, ctrlRes: 0, healPow: 0, shieldPool: 0 }, o);
const hitK = (src, tgt, kind) => { const t = T(tgt); C.applyDamage(C.mulberry32(11), [], 1, 'A', T(src), t, 100000, kind, { noCrit: true, noDodge: true }); return 1e7 - t.hp; };
{ const raw = hitK({}, {}, 'magic');
  const got = hitK({ mrIgnore: 0.15, magicPen: 40 }, { mr: 900 }, 'magic'), want = Math.round(raw * (1 - C.defToDR(900 * 0.85 - 40, 50)));
  ck('magic: 15% of MR ignored BEFORE flat Magic Pen', Math.abs(got - want) <= 1, { got, want });
  ck('magic: the MR ignore does nothing to a physical hit', hitK({ mrIgnore: 0.15 }, { armor: 900 }, 'phys') === hitK({}, { armor: 900 }, 'phys'));
  const gotP = hitK({ arIgnore: 0.15, armorPen: 40 }, { armor: 900 }, 'phys'), wantP = Math.round(raw * (1 - C.defToDR(900 * 0.85 - 40, 50)));
  ck('phys (stand-in Marksman line): 15% of Armor ignored before flat Armor Pen', Math.abs(gotP - wantP) <= 1, { gotP, wantP });
  ck('more damage than without the ignore', got > hitK({ magicPen: 40 }, { mr: 900 }, 'magic') && gotP > hitK({ armorPen: 40 }, { armor: 900 }, 'phys'));
  const stand = Object.assign({}, SIM.HERO_BASE.meridian, { arIgnore: 0.15 }), u = C.buildUnit('meridian', stand, 1, 1, {}, { level: 10 });
  ck('a Marksman line with arIgnore builds a unit that carries it', u.arIgnore === 0.15 && u.mrIgnore === 0);
}

console.log('== 3. the page engine and the hero screen ==');
const host = require(path.join(ROOT, 'server', 'sim-host.js')).load(path.join(ROOT, 'emberweave-heroes.html'));
const run = e => vm.runInContext(e, host.ctx);
const HT = JSON.parse(run('JSON.stringify(HERO_TYPES)'));
ck('page HERO_TYPES lines carry the same fields as the server lines', Object.keys(SIM.HERO_BASE).filter(k => HT[k]).every(k =>
  ['armorPct', 'mrPct', 'critRes0', 'arIgnore', 'mrIgnore'].every(f => (+HT[k][f] || 0) === (+SIM.HERO_BASE[k][f] || 0))));
const pageUnit = (k, team, lv, strip) => JSON.parse(run('(()=>{ const t=HERO_TYPES[' + JSON.stringify(k) + '], sv={};' +
  (strip ? 'for(const f of ["armorPct","mrPct","critRes0","arIgnore","mrIgnore"]){ sv[f]=t[f]; delete t[f]; }' : '') +
  'try{ const q=_uidSeq; const u=makeUnit(' + JSON.stringify(k) + ',' + JSON.stringify(team) + ',0,0,' + lv + ',{owned:false}); _uidSeq=q;' +
  ' return JSON.stringify({a:u.armorRating,m:u.mrRating,c:u.critRes||0,ai:u.arIgnore||0,mi:u.mrIgnore||0}); }' +
  'finally{ for(const f in sv) if(sv[f]!==undefined) t[f]=sv[f]; } })()'));
for (const k of TOUGH) for (const team of ['ally', 'enemy']) {
  const on = pageUnit(k, team, 50, false), off = pageUnit(k, team, 50, true);
  ck('page ' + team + ' ' + k + ': Armor / MR x1.10, Crit Resist +5% (enemy Mythicals too)', near(on.a, off.a * 1.1, 1e-6) && near(on.m, off.m * 1.1, 1e-6) && near(on.c, off.c + 0.05, 1e-9), { on, off });
}
{ const v = pageUnit('vulmar', 'enemy', 50, false); ck('page vulmar carries the 15% MR ignore', v.mi === 0.15 && v.ai === 0);
  const g = pageUnit('grosk', 'enemy', 50, false), g0 = pageUnit('grosk', 'enemy', 50, true); ck('page grosk (not Mythical) untouched', JSON.stringify(g) === JSON.stringify(g0)); }
{ // page == server: the same ratio on both engines
  const k = 'hurne', sOn = SIM.heroCombatStats(k, { level: 50 }), sOff = SIM.heroCombatStats(k, { level: 50, extra: OFF });
  const pOn = pageUnit(k, 'enemy', 50, false), pOff = pageUnit(k, 'enemy', 50, true);
  ck('page and server raise Hurne\'s Armor / MR by the same factor', near(pOn.a / pOff.a, sOn.armor / sOff.armor, 1e-9) && near(pOn.m / pOff.m, sOn.mr / sOff.mr, 1e-9));
}
{ const m = run('(()=>{ const s={mrIgnore:0.15,magicPen:40}, t={mrRating:900,lvl:50}; return [_defMulRaw(s,t,"magic",1), 1-defToDR(900*0.85-40,50), _defMulRaw({magicPen:40},t,"magic",1)]; })()');
  ck('page: 15% MR ignore before flat Magic Pen', near(m[0], m[1], 1e-12) && m[0] > m[2], m);
  const a = run('(()=>{ const s={arIgnore:0.15,armorPen:40}, t={armorRating:900,lvl:50}; return [_defMulRaw(s,t,"phys",1), 1-defToDR(900*0.85-40,50), _defMulRaw(s,t,"phys",0.5), 1-defToDR(900*0.5*0.85-40,50)]; })()');
  ck('page: 15% Armor ignore before flat Armor Pen, and it multiplies with Sundering grace', near(a[0], a[1], 1e-12) && near(a[2], a[3], 1e-12), a);
}
{ const html = fs.readFileSync(path.join(ROOT, 'emberweave-heroes.html'), 'utf8');
  const i = html.indexOf("if(heroTab==='stats'){"), seg = html.slice(i, i + 4000);
  /* 16 Dec (stat breakdown): the tab reads heroShownStats, whose numbers come from heroStatBreakdown (= makeUnit) */
  const bdSeg = html.slice(html.indexOf('function heroStatBreakdown('), html.indexOf('function heroGlyphBonuses('));
  ck('hero screen Armor and Magic Resist show the x1.10 (the fight\'s number)', seg.includes('const armorFlat=_SS.armor;') && seg.includes('const mrFlat=_SS.mr;') && bdSeg.includes("['armor','hero.stat_armor','armor','armorPct'") && bdSeg.includes("['mr','hero.stat_mr','mr','mrPct'") && bdSeg.includes('const f=1+(+t[pctK]||0)'));
  ck('hero screen Crit Resist shows the +5%', seg.includes("_SS.critRes+'%'") && bdSeg.includes('Math.min(0.75,(mul.critRes||0)+(+t.critRes0||0))'));
  const rowsOf = h => { const j = h.indexOf("if(heroTab==='stats'){"), g = h.slice(j, j + 4000), r0 = g.indexOf('const rows=[');
    return (g.slice(r0, g.indexOf('];', r0)).match(/\[statIcon\(|\['<span|\[ewT\(/g) || []).length; };
  let baseHtml = ''; try { baseHtml = cp.execSync('git show e54faf51c:emberweave-heroes.html', { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }); } catch (e) {}
  ck('the hero screen has the same rows as before (no new line)', rowsOf(html) === rowsOf(baseHtml) && rowsOf(html) >= 15, [rowsOf(html), rowsOf(baseHtml)]);
}

console.log('== 4. HIDDEN: no text, no comment, no card power ==');
{ /* v1527 release: the edge came in with merge 8c3b464f7 on top of the other v1527 features (17b24544a), and the release's own patch note
     came after it - so the hidden checks read exactly what that merge changed (17b24544a -> 8c3b464f7); the shipped tree's patch notes and
     language packs are checked for any mention below. On the branch alone this was e54faf51c -> the working tree. */
  const BASE = '17b24544a', NOW = '8c3b464f7';
  const gitOf = (rev, f) => { try { return cp.execSync('git show ' + rev + ':' + f, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 << 20 }).replace(/\r\n/g, '\n'); } catch (e) { return null; } };
  const baseOf = f => gitOf(BASE, f), nowOf = f => gitOf(NOW, f);
  /* lines added / removed vs the base commit (multiset), read straight from git show - no git diff needed on the test host */
  const delta = f => { const o = baseOf(f), n = nowOf(f), cnt = new Map(); if (o == null || n == null) return null;
    for (const l of o.split('\n')) cnt.set(l, (cnt.get(l) || 0) + 1);
    const add = []; for (const l of n.split('\n')) { const c = cnt.get(l) || 0; if (c > 0) cnt.set(l, c - 1); else add.push(l); }
    const del = []; for (const [l, c] of cnt) for (let i = 0; i < c; i++) del.push(l); return { add, del }; };
  const textFiles = ['patchnotes.json'].concat(fs.readdirSync(path.join(ROOT, 'lang')).filter(n => n.endsWith('.json')).map(n => 'lang/' + n));
  const moved = textFiles.filter(f => { const o = baseOf(f), n = nowOf(f); return o == null || o !== n; });
  ck('no patch note and no language pack changes (' + textFiles.length + ' files read from ' + BASE + ')', textFiles.length > 30 && moved.length === 0, moved);
  for (const f of ['emberweave-heroes.html', 'hero61.js']) {   // served to players: view-source must show nothing
    const d = delta(f); if (!d) { ck(f + ': readable at ' + BASE, false); continue; }
    const { add, del } = d;
    ck(f + ': a handful of changed lines only', add.length > 0 && add.length <= 12, add.length);
    const comments = ls => new Set(ls.flatMap(l => (l.match(/\/\*[\s\S]*?\*\/|\/\/[^'"]*$/g) || [])));
    const strings = ls => new Set(ls.flatMap(l => (l.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) || [])));
    const cAdd = comments(add), cDel = comments(del), sAdd = strings(add), sDel = strings(del);
    ck(f + ': no new comment', [...cAdd].every(c => cDel.has(c)), [...cAdd].filter(c => !cDel.has(c)));
    ck(f + ': no new text string', [...sAdd].every(s => sDel.has(s)), [...sAdd].filter(s => !sDel.has(s)));
    ck(f + ': no new mention of "myth" / "hidden" / "edge"', ['myth', 'hidden', 'edge'].every(w => add.join('\n').split(new RegExp(w, 'i')).length === del.join('\n').split(new RegExp(w, 'i')).length));
  }
  const langDir = path.join(ROOT, 'lang'); const packs = fs.readdirSync(langDir).filter(n => n.endsWith('.json'));
  { const pn = fs.readFileSync(path.join(ROOT, 'patchnotes.json'), 'utf8');
    ck('the shipped patch notes never mention it', !/myth[a-z]*[^"]{0,80}(edge|armou?r|magic resist|penetrat|ignore)/i.test(pn)); }
  ck('no UI language pack talks about it', packs.every(n => !/mythi[a-z]*[^"]{0,80}(armou?r|resist|penetrat|ignore)/i.test(fs.readFileSync(path.join(langDir, n), 'utf8'))));
}
// card power: the server in-process (no port, throwaway db)
const dirs = []; process.on('exit', () => { for (const d of dirs) try { for (const f of fs.readdirSync(d)) fs.unlinkSync(path.join(d, f)); fs.rmdirSync(d); } catch (e) {} });
function loadServer() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ew-me1525-')); dirs.push(tmp);
  process.env.DB_FILE = path.join(tmp, 'db.json'); process.env.PORT = '0'; process.env.DATABASE_URL = '';
  const http = require('http'), fakeHttp = Object.assign({}, http, { createServer: () => ({ listen() {}, on() {}, prependListener() {}, close() {}, address() { return { port: 0 }; } }) });
  const req = Module.createRequire(path.join(ROOT, 'server.js')), myReq = n => n === 'http' ? fakeHttp : req(n), noop = () => ({ unref() {}, ref() {} });
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const log = console.log, err = console.error; console.log = () => {}; console.error = () => {};
  try {
    const wrap = vm.runInThisContext('(function(exports,require,module,__filename,__dirname,setInterval,setTimeout){' + src +
      '\n;return {heroCardPower,unitCardPower,snapshotHeroFromServer,ensureLedger,D_HERO_CUM,D_TROOP_CUM,getDB:()=>DB,SIM};})', { filename: 'server.js' });
    const m = { exports: {} }; return wrap(m.exports, myReq, m, path.join(ROOT, 'server.js'), ROOT, noop, noop);
  } finally { console.log = log; console.error = err; }
}
const S = loadServer();
let uid = 0;
function serverUser(key, lv) {
  const u = { id: 'me1525-' + (++uid), name: 'ME' + uid, guest: true, created: Date.now(), roster: {} }; S.getDB().users[u.id] = u; S.ensureLedger(u);
  const led = u.led; led.px = S.D_TROOP_CUM[60]; led.unlocked = led.unlocked || {}; led.unlocked[key] = true;
  led.hero[key] = { xp: S.D_HERO_CUM[lv], stars: 3, pips: 0, ref: 0 };
  led.acad = { lv: { academy: 60, atk: 30, hp: 30, ap: 30, heal: 30, armor: 30, mr: 30, crit: 30, critres: 30 }, learn: {}, res: { iron: 0, crystal: 0, silver: 0, coal: 0 } };
  return u;
}
for (const k of MYTH) {
  const u = serverUser(k, 70), with1 = S.heroCardPower(u, k);
  const b = S.SIM.HERO_BASE[k], sv = {}; for (const f of ['armorPct', 'mrPct', 'critRes0', 'arIgnore', 'mrIgnore']) { sv[f] = b[f]; delete b[f]; }
  let without; try { without = S.heroCardPower(u, k); } finally { for (const f in sv) if (sv[f] !== undefined) b[f] = sv[f]; }
  const fight = S.snapshotHeroFromServer(u, k, null, {}), card = S.snapshotHeroFromServer(u, k, null, { noMythEdge: true });
  ck(k + ': card power identical with and without the edge (' + with1 + ')', with1 > 0 && with1 === without, { with1, without });
  if (TOUGH.includes(k)) ck(k + ': the hero FIGHTS with the edge (Armor x1.10 in the server snapshot)', near(fight.armor, card.armor * 1.1, 1e-6) && near(fight.mr, card.mr * 1.1, 1e-6));
  else ck(k + ': the hero FIGHTS with the 15% MR ignore', fight.mrIgnore === 0.15);
}
{ const npc = k => S.unitCardPower(S.SIM.heroCombatStats(k, { level: 60, stars: 3, extra: OFF }), k), np2 = k => S.unitCardPower(S.SIM.heroCombatStats(k, { level: 60, stars: 3 }), k);
  ck('the NPC card (no account) is also priced without it', TOUGH.every(k => npc(k) < np2(k)) && fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').includes("Math.min(5,h.rank|0)), extra:{noMythEdge:true}}), h.key))"));
}

console.log('test_mythic_edge_1525.js: ' + PASS + ' passed, ' + FAIL + ' failed');
process.exit(FAIL ? 1 : 0);
