'use strict';
// v1489 SWING BEFORE PASSIVE (Phil 3 Dec 2026: "Fix passives too"; his rule "Never cancel an auto attack, unless to use the ult, or CC").
// v1473 made the ult and hard CC cancel a basic attack's pending blow. Left over: ~2% of basic-attack blows landed while a timed PASSIVE clip had the
// screen (the passive took it mid-swing, or a swing rolled while it showed) - a hit with no swing. The blow is NOT cancelled; the RENDERER now keeps
// the passive's clip waiting while a basic-attack blow is pending (and the idle filler never picks the passive sheet then).
// This test runs whole random fights through the REAL battle engine (server/sim-host.js) AND the real renderer's syncMesh (stub meshes, every clip
// marked loaded), the way loop() drives them (SIM_STEP ticks off a 60 fps render clock):
//   1. ENGINE: per tick, every unit's hp / x / y / alive / energy / atkCd / cast lock / root and the seeded RNG draws are IDENTICAL with the new
//      renderer, the old (v1473) renderer and no renderer at all - nothing the fix does reaches the fight.
//   2. RENDER: no basic-attack blow lands while the unit's on-screen clip is its passive (0), where the old renderer shows some (CONTROL).
// Run: node tests/test_passive_swing_1489.js [nFights]   (default 16; the lockdown measure used 48)
(function main() {
const path = require('path'), vm = require('vm'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..'), HTML = path.join(ROOT, 'emberweave-heroes.html');
const SRC = fs.readFileSync(HTML, 'utf8');
let pass = 0, fail = 0;
const ck = (name, ok, detail) => { if (ok) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('  FAIL ' + name + (detail ? ' - ' + detail : '')); } };
// CONTROL = this page with the v1489 lines switched off (the v1473 renderer)
const HOLD = 'const _swP=_swingPending(u);', FILL = "if(_passFree && !_swingPending(u)) _cand.push(['passive', clipDur(u.anim.passive)]);";
ck('the v1489 swing-before-passive hold is in the renderer (the held passive and the idle filler)', SRC.includes(HOLD) && SRC.includes(FILL));
const tmp = path.join(ROOT, '.test-passiveswing1489-' + process.pid + '.html');   // beside the page: sim-host loads the page's scripts from its folder
fs.writeFileSync(tmp, SRC.replace(HOLD, 'const _swP=false;').replace(FILL, "if(_passFree) _cand.push(['passive', clipDur(u.anim.passive)]);"));
process.on('exit', () => { try { fs.unlinkSync(tmp); } catch (e) {} });
const SH = require(path.join(ROOT, 'server/sim-host.js'));
const KEYS = JSON.parse(vm.runInContext(`JSON.stringify(Object.keys(BATTLE_ANIM).filter(k=>heroHasAnim(k)&&HERO_TYPES[k]))`, SH.load(HTML).ctx));
function rng(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(1489), pick = n => { const s = new Set(); while (s.size < n) s.add(KEYS[Math.floor(R() * KEYS.length)]); return [...s]; };
const N = Math.max(1, +(process.argv[2] || 16)), FIGHTS = [];
for (let i = 0; i < N; i++) FIGHTS.push([pick(3), pick(3), 1000 + i]);
// one fight: returns the engine trace digest and, with `render`, every basic-attack blow with the clip on screen when it landed
function fight(file, [a, f, seed], render) {
  const H = SH.load(file); const run = s => vm.runInContext(s, H.ctx);
  const r = JSON.parse(run(`(()=>{ window._p2guard=true; const svA=autoUlt; autoUlt=true; const tr=[]; let err=null; const blows=[];
    const _fs=fuseStrike; fuseStrike=function(u,tgt,clip,go,extra,rate,auto){ if(auto){ const g=go; go=function(){ blows.push([u.key,u._animSt||'',(u._abilAnim==='passive'&&(u._abilHold||0)>0)?1:0]); return g.apply(this,arguments); }; } return _fs(u,tgt,clip,go,extra,rate,auto); };
    try{ ended=false; state='battle'; CUR={mode:'replay',seed:${seed}}; battleTime=0; gameSpeed=1; groundHazards.length=0; seedBattle(${seed});
      let draws=0; const _r0=_brng; _brng=function(){ draws++; return _r0(); };
      units=[]; ${JSON.stringify(a)}.forEach((k,i)=>units.push(makeUnit(k,'ally',300+i*40,600+i*90,30,{owned:false,rank:3})));
      ${JSON.stringify(f)}.forEach((k,i)=>units.push(makeUnit(k,'enemy',900+i*40,600+i*90,30,{owned:false,rank:3})));
      const T={image:{width:1,height:1},repeat:{set(){}},offset:{set(){}}};
      units.forEach(u=>{ const B=BATTLE_ANIM[u.key]; if(!B||!heroHasAnim(u.key)) return; const set={};
        for(const s in B) set[s]=${render ? 'Object.assign({},B[s],{tex:T})' : 'B[s]'}; u.anim=set; ${render ? 'u.mesh=new THREE.Group(); u.sprite=new THREE.Sprite();' : ''} });
      window._p2guard=false;
      let acc=0; const RD=1/60;
      for(let fr=0; fr<60*90 && !ended; fr++){ acc+=RD*SIM_HZ*BATTLE_PACE; let n=Math.floor(acc); if(n>8)n=8; acc-=n;
        for(let i=0;i<n&&!ended;i++){ updateBattle(SIM_STEP);
          tr.push(units.map(u=>[Math.round(u.hp*100),Math.round(u.x*10),Math.round(u.y*10),u.alive?1:0,Math.round((u.energy||0)*100),Math.round((u.atkCd||0)*1000),Math.round((u._castT||0)*1000),Math.round((u._ultRootT||0)*1000)].join(':')).join('|')+'#'+draws); }
        ${render ? 'for(const u of units){ if(!u.mesh||!u.alive) continue; try{ syncMesh(u,RD); }catch(e){ if(!err) err=String(e&&e.stack||e).slice(0,300); } }' : ''} }
    } finally{ autoUlt=svA; window._p2guard=false; fuseStrike=_fs; }
    return JSON.stringify({digest:tr.join("\\n"), ticks:tr.length, err, blows}); })()`));
  r.digest = crypto.createHash('sha256').update(r.digest).digest('hex'); return r;
}
let same = true, blows = 0, onNew = [], onOld = [], errs = [];
for (const F of FIGHTS) {
  const bare = fight(HTML, F, false), nw = fight(HTML, F, true), od = fight(tmp, F, true);
  if (nw.err || od.err) errs.push(nw.err || od.err);
  const s = bare.digest === nw.digest && nw.digest === od.digest && bare.ticks === nw.ticks && nw.ticks === od.ticks; same = same && s;
  blows += nw.blows.length;
  const onP = r => r.blows.filter(b => b[1] === 'passive');
  onNew = onNew.concat(onP(nw)); onOld = onOld.concat(onP(od));
  console.log('      ' + F[0].join(',') + ' vs ' + F[1].join(',') + ' seed ' + F[2] + ': ' + nw.ticks + ' ticks, engine ' + (s ? 'identical' : 'DIFFERS') + '; ' + nw.blows.length + ' basic-attack blows, on the passive clip ' + onP(nw).length + ' (old renderer ' + onP(od).length + ')');
}
ck('the renderer runs headless with no error', !errs.length, errs[0]);
ck('ENGINE: ' + FIGHTS.length + ' whole fights tick-for-tick identical - new renderer, v1473 renderer, no renderer (hp, x, y, alive, energy, atkCd, cast lock, root, RNG draws)', same);
ck('RENDER: no basic-attack blow lands while the passive clip has the screen (' + blows + ' blows, ' + onNew.length + ' on the passive)', blows > 0 && onNew.length === 0, JSON.stringify(onNew.slice(0, 4)));
ck('CONTROL: the v1473 renderer lands some on the passive clip in the same fights (' + onOld.length + ')', onOld.length > 0, '');
try { fs.unlinkSync(tmp); } catch (e) {}
console.log((fail ? 'FAIL ' : 'PASS ') + pass + ' checks' + (fail ? ', ' + fail + ' failed' : ''));
if (fail) process.exitCode = 1;
})();
