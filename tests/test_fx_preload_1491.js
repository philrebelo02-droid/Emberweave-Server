// v1491 (4 Dec 2026, smaller first download, option 1): a fight preloads only the spell sheets that someone in THAT fight can cast.
// Before: Shellwark's generic 'nova' skill named Ceraline's wax art (the code that shatters a Sealing Wax coat, and the coat's reset),
// so 11 heroes / monsters that never lay wax downloaded her wax pool, eruption and shatter before every fight (about 0.93 MB, in 1-1).
// Now art a skill draws only while it consumes state another skill lays comes along only when a fighter in the fight lays that state.
//
// This test walks EVERY hero's and monster's kit, headless through server/sim-host.js (no browser):
//  1. old vs new: the v1490 lists are rebuilt from this same page with the two v1491 lines put back; the only sheets any fighter lost
//     are the gated state art (the wax set), and only fighters that never lay that state lost them. Core (GPU) lists are unchanged.
//  2. kit walk: every sheet named in the fighter's kit rows, monster kit, ultimate (ULT_DEF + HERO_ULT_ART), weapon tips, warm lists,
//     own-FX, auto-attack ball / projectile, sheets named after it, and every sheet literal in the effect code of each skill type,
//     ultimate and passive it has, is on its list (nothing a fighter casts pops in).
//  3. talents: a talent can only cast the hero's own skills / ultimate (covered by 2); any state a talent LAYS that gates art must also
//     be laid by that hero's own kit, so the gated art is already on its list.
//  4. fights: the first campaign fight (1-1) carries no wax art; Ceraline brings all of it; Shellwark + Ceraline brings the shatter too.
// Exit 0 = all passed.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const HTML = path.join(root, 'emberweave-heroes.html');
const SH = require(path.join(root, 'server', 'sim-host.js'));
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; console.log('  ok   ' + m); };
const J = (ctx, s) => JSON.parse(vm.runInContext('JSON.stringify(' + s + ')', ctx));

// ---- the v1490 behaviour, rebuilt from this page (so the comparison follows any later change to the rest of the code)
const src = fs.readFileSync(HTML, 'latin1');
const NEWLINK = String.raw`const linked=blk=>{ const s=new Set(); for(const x of blk.matchAll(/\.(_[A-Za-z]\w{2,})\s*=(?!=)\s*(?!(?:0|null|false|undefined)\b(?!\.))/g)){`;
const OLDLINK = String.raw`const linked=blk=>{ const s=new Set(); for(const x of blk.matchAll(/\.(_[A-Za-z]\w{2,})\s*=(?!=)/g)){`;
const NEWGATE = 'const G=gateOf(b);', OLDGATE = 'const G=null;';
console.log('== 0. the page has the v1491 lines (and the control can put the v1490 ones back) ==');
ok(src.split(NEWLINK).length === 2, 'linked() counts only real writes (a reset to 0 / null is the state ending)');
ok(src.split(NEWGATE).length === 2, 'skill blocks split off the art they draw only while consuming another fighter\'s state');
const oldFile = path.join(root, '.fxpre_1490_' + process.pid + '.html');   // beside the page: sim-host loads the page's own scripts from its folder
fs.writeFileSync(oldFile, src.replace(NEWLINK, () => OLDLINK).replace(NEWGATE, () => OLDGATE), 'latin1');
let NEW, OLD;
try {
  const DUMP = `(function(){ const MT=(typeof MONSTER_TYPES!=='undefined')?MONSTER_TYPES:{}; const keys=Object.keys(HERO_TYPES).concat(Object.keys(MT));
    const per={}; for(const k of keys) per[k]={c:fxSheetKeys([k],1),f:fxSheetKeys([k])}; return {keys,heroes:Object.keys(HERO_TYPES),per}; })()`;
  const hn = SH.load(HTML), ho = SH.load(oldFile);
  NEW = J(hn.ctx, DUMP); OLD = J(ho.ctx, DUMP); NEW.ctx = hn.ctx;
} finally { try { fs.unlinkSync(oldFile); } catch (e) {} }
const ctx = NEW.ctx, R = s => vm.runInContext(s, ctx);
const STATE = J(ctx, `(function(){ const m=fxCodeSheets(), g={}; for(const t in m.gate) for(const f in m.gate[t]) for(const n of m.gate[t][f]) (g[f]=g[f]||[]).includes(n)||g[f].push(n); return g; })()`);
console.log('   gated state art: ' + JSON.stringify(STATE));
const GATED = new Set([].concat(...Object.values(STATE)));
// the fields a fighter's own kit lays (non-zero writes in its skill types and passives) - the same reading fxSheetKeys uses
R(`window.__fw=function(k){ const CI=fxCodeSheets(), HT=HERO_TYPES, MT=(typeof MONSTER_TYPES!=='undefined')?MONSTER_TYPES:{}, t=HT[k]||MT[k]||{}, s=new Set(), ty=new Set();
  if(t.ability) ty.add(t.ability); for(const K of [(typeof KITS!=='undefined'&&KITS[k])||{}, (typeof MONSTER_KITS!=='undefined'&&MONSTER_KITS[k])||{}]) for(const n in K){ const r=K[n];
    if(r&&typeof r==='object'){ if(r.type) ty.add(r.type); if(r.pass){ ty.add(r.pass); CI.passWr(r.pass).forEach(f=>s.add(f)); } } }
  for(const x of ty) (CI.wr[x]||[]).forEach(f=>s.add(f)); return [...s]; };`);

console.log('== 1. old (v1490) vs new lists, all ' + NEW.keys.length + ' fighters ==');
ok(NEW.keys.length >= 130 && NEW.keys.length === OLD.keys.length, 'every hero and monster walked (' + NEW.keys.length + ')');
let coreSame = true, onlyGated = true, gainedNone = true, wrongDrop = [], dropped = {};
for (const k of NEW.keys) {
  const n = NEW.per[k], o = OLD.per[k];
  if (n.c.join() !== o.c.join()) { coreSame = false; console.log('   core changed: ' + k); }
  const N = new Set(n.f), O = new Set(o.f), lost = o.f.filter(x => !N.has(x)), got = n.f.filter(x => !O.has(x));
  if (got.length) { gainedNone = false; console.log('   ' + k + ' gained ' + got); }
  if (lost.length) { dropped[k] = lost; if (lost.some(x => !GATED.has(x) && !/^wax(erupt|pool)$/.test(x))) { onlyGated = false; console.log('   ' + k + ' lost ' + lost); }
    const fw = J(ctx, `__fw(${JSON.stringify(k)})`); if (fw.some(f => /^_wax/.test(f))) wrongDrop.push(k); }
}
console.log('   dropped: ' + Object.keys(dropped).length + ' fighters, ' + JSON.stringify([...new Set([].concat(...Object.values(dropped)))]));
ok(coreSame, 'the GPU (core) list of every fighter is unchanged (memory budget as before)');
ok(gainedNone, 'no fighter gained a sheet');
ok(onlyGated, 'the only sheets dropped are state art (the wax pool / eruption / shatter), nothing a fighter casts itself');
ok(wrongDrop.length === 0, 'no fighter that lays wax lost any wax art' + (wrongDrop.length ? ': ' + wrongDrop : ''));
ok(Object.keys(dropped).length >= 1 && dropped.shellwark, 'Shellwark (the 1-1 boss line) no longer brings Ceraline\'s wax art');
ok(NEW.per.ceraline.f.join() === OLD.per.ceraline.f.join(), 'Ceraline\'s list is exactly what it was');

console.log('== 2. every kit: skills, ultimates, passives, own FX, autos - all on the fighter\'s own list ==');
const KITWALK = J(ctx, `(function(){ const F=FX2_DEF, P=(typeof FX_PLATE_DEF!=='undefined')?FX_PLATE_DEF:{}, isK=n=>typeof n==='string'&&!!(F[n]||P[n]);
  const g=n=>{ try{ return (0,eval)('typeof '+n+'!=="undefined"?'+n+':null'); }catch(e){ return null; } };
  const HT=HERO_TYPES, MT=g('MONSTER_TYPES')||{}, UD=g('ULT_DEF')||{}, HA=g('HERO_ULT_ART')||{}, TF=g('TIPFX')||{}, OW=g('SKP_OWNFX')||{}, W1=g('FX1115_WARM')||{}, W2=g('FX1123_WARM')||{},
    CB=g('CASTER_BALL')||{}, AP=g('AUTO_PROJ_FX')||{}, K1=g('KITS')||{}, K2=g('MONSTER_KITS')||{};
  const ALLK=Object.keys(HT).concat(Object.keys(MT)).filter(h=>h.length>=3);
  const code=String(_doEffectCore).split(/\\n\\s*case '/), blk={}; for(let i=1;i<code.length;i++){ const b=code[i], t=b.slice(0,b.indexOf("'")); if(t) blk[t]=(blk[t]||'')+b; }
  const res={}; for(const k of ALLK){ const want={}, add=(n,why)=>{ if(isK(n)) want[n]=why; };
    const walk=(o,d,why)=>{ if(o==null||d>3) return; if(typeof o==='string') return add(o,why); if(typeof o==='object') for(const x in o) walk(o[x],d+1,why); };
    const t=HT[k]||MT[k]||{}, types=new Set(); if(t.ability) types.add(t.ability);
    walk(K1[k],0,'kit'); walk(K2[k],0,'monster kit'); walk(HA[k],0,'ultimate art'); walk(TF[k],0,'weapon tip'); walk(W1[k],0,'warm'); walk(W2[k],0,'warm'); if(t.ability) walk(UD[t.ability],0,'ultimate');
    if(CB[k]&&CB[k].fx) add(CB[k].fx,'auto ball'); if(AP[k]) add(AP[k],'auto projectile');
    for(const n in F) if(n.indexOf(k+'_')===0) add(n,'named'); for(const n in P) if(n.indexOf(k+'_')===0) add(n,'named');
    for(const K of [K1[k]||{},K2[k]||{}]) for(const s in K){ const r=K[s]; if(r&&typeof r==='object'){ if(r.type) types.add(r.type); if(r.pass) types.add(r.pass); if(r.ownFx&&OW[r.ownFx]) add(OW[r.ownFx],'own FX'); } }
    if(HA[k]&&HA[k].ownFx&&OW[HA[k].ownFx]) add(OW[HA[k].ownFx],'own FX');
    /* sheet names written in the effect code of each of its skill types (a name another hero owns is that hero's table row, not this fighter's) */
    for(const ty of types){ const b=blk[ty]; if(!b) continue; for(const x of b.matchAll(/'([a-z][a-z0-9_]*)'/g)){ const n=x[1]; if(!isK(n)) continue; if(ALLK.some(h=>h!==k&&n.indexOf(h)===0&&n.indexOf(k)!==0)) continue; add(n,'code of '+ty); } }
    res[k]=want; } return res; })()`);
let miss = [], nWant = 0;
for (const k of NEW.keys) { const L = new Set(NEW.per[k].f); for (const n in KITWALK[k] || {}) { nWant++; if (!L.has(n)) miss.push(k + ':' + n + ' (' + KITWALK[k][n] + ')'); } }
console.log('   ' + nWant + ' sheet uses checked');
ok(nWant > 300, 'the kit walk found the fighters\' sheets (' + nWant + ')');
ok(miss.length === 0, 'every sheet a fighter\'s kit, ultimate, passives, autos or skill code uses is preloaded' + (miss.length ? ': ' + miss.slice(0, 12).join(', ') : ''));

console.log('== 3. talents: what a learned talent can cast or lay is already on the hero\'s list ==');
const TAL = fs.readFileSync(path.join(root, 'talents-fx.js'), 'utf8');
const segs = TAL.split(/return module\.exports;\}\)\(\);?/);
const casts = /E\.(castSlot|castUlt|castUltFree)\(/;
let segHeroes = 0, castOwn = true, stateBad = [];
const gateFields = Object.keys(STATE);
for (const s of segs) {
  const h = (s.match(/\n\s*hero:\s*'([^']+)'/) || [])[1]; if (!h) continue; segHeroes++;
  if (casts.test(s) && !NEW.per[h]) castOwn = false;
  for (const f of gateFields) {
    const re = new RegExp('\\.' + f + '\\s*=(?!=)\\s*(?!(?:0|null|false|undefined)\\b(?!\\.))', 'g');
    if (re.test(s)) { const fw = J(ctx, `__fw(${JSON.stringify(h)})`); if (!fw.includes(f)) stateBad.push(h + ' lays ' + f); else console.log('   ' + h + '\'s talents lay ' + f + ' - its kit does too: ' + STATE[f] + ' on its list'); }
  }
}
ok(segHeroes >= 40, 'every hero\'s talent code read (' + segHeroes + ' heroes)');
ok(castOwn, 'talents cast only the hero\'s own skills / ultimate (castSlot, castUlt): their art is the kit\'s, checked in 2');
ok(stateBad.length === 0, 'no talent lays gated state its hero\'s kit does not' + (stateBad.length ? ': ' + stateBad : ''));
ok(/castSlot:\(u,slot,t\)=>\{ const ab=slot==='blue'\?u\.blueAb:u\.greenAb;/.test(src), 'the talent cast bridge casts the unit\'s own green / blue skill');

console.log('== 4. fights ==');
const L = keys => J(ctx, 'fxSheetKeys(' + JSON.stringify(keys) + ')');
const WAX = ['waxshatter', 'waxerupt', 'waxpool'];
const f11 = L(['vael', 'sylthaine', 'vireo', 'ooznik', 'grushak', 'skulk', 'shellwark', 'cindertusk']);
ok(WAX.every(n => !f11.includes(n)), 'the first campaign fight (1-1) no longer downloads the wax pool / eruption / shatter');
const fc = L(['ceraline', 'vael']);
ok(WAX.every(n => fc.includes(n)), 'a fight with Ceraline brings all of her wax art');
const fcs = L(['ceraline', 'shellwark']);
ok(WAX.every(n => fcs.includes(n)), 'Ceraline + Shellwark: the coat Shellwark\'s nova can shatter is laid, so the shatter is preloaded too');
const allKeys = NEW.keys, every = new Set();
for (const k of allKeys) NEW.per[k].f.forEach(n => every.add(n));
const unowned = J(ctx, `Object.keys(FX2_DEF).filter(n=>n.indexOf('__')!==0)`).filter(n => !every.has(n));
const unownedOld = new Set(); { const e2 = new Set(); for (const k of allKeys) OLD.per[k].f.forEach(n => e2.add(n)); J(ctx, `Object.keys(FX2_DEF)`).forEach(n => { if (!e2.has(n)) unownedOld.add(n); }); }
ok(unowned.every(n => unownedOld.has(n)), 'no spell sheet left every fighter\'s list (the same ' + unowned.length + ' unused as before)');

console.log('\nALL ' + pass + ' CHECKS PASSED');
