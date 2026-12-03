'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {TRACKS,split,contribution}=require('../server/world-rally-academy.js');
const mix={atk:.78,hp:10,ap:.78,heal:.8404,armor:.13,mr:.13,crit:.8404,critres:.8404};
test('contribution is additive from helper lines only, and the solver targets an even share',()=>{
  const h=contribution([{uid:'a',name:'A',power:100_000},{uid:'b',name:'B',power:80_000},{uid:'bad',power:NaN}]);
  assert.deepEqual(h.map(x=>x.added),[15_000,12_000]);
  const add=h.reduce((s,x)=>s+x.added,0);
  for(const count of [1,3,5]){
    const out=split(add,count,mix,(i,flat)=>40_000+i*300+TRACKS.reduce((s,k)=>s+flat[k],0)*(.7+i*.1));
    for(const x of out){
      assert.ok(TRACKS.every(k=>x.points[k]>0));
      assert.ok(Math.abs(x.power-add/count)<add/count*.005);
    }
    assert.ok(Math.abs(out.reduce((s,x)=>s+x.power,0)-add)<add*.005);
  }
});
test('zero contribution gives zero levels',()=>{
  assert.deepEqual(split(0,1,mix,()=>60),[{points:Object.fromEntries(TRACKS.map(k=>[k,0])),power:0}]);
});
test('200k starter plus 100k and 80k helpers gives the canonical 227k through server combat power',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),SIM=require('../server/sim.js');
  const src=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
  const from=src.indexOf('const POWER_K='),until=src.indexOf('/* 14 Nov 2026 TALENTS IN THE POWER NUMBER');
  const c=vm.createContext({SIM});
  vm.runInContext(src.slice(from,until),c);
  const heroes=['vael','sylthaine','vireo','brannus','mirelle'];
  const raw=(i,f)=>c.unitCardPower(SIM.heroCombatStats(heroes[i],{level:60,stars:5,
    ratings:{atkFlat:750+f.atk,hpFlat:7500+f.hp,apowFlat:750+f.ap,crit:f.crit,critRes:f.critres,healPow:f.heal},
    extra:{armorRating:f.armor,mrRating:f.mr}}),heroes[i],{healRating:f.heal,critResRating:f.critres});
  const blank=Object.fromEntries(TRACKS.map(k=>[k,0]));
  // Flat card rewards such as glyph and talent tier contribute to total power, not to the combat-stat slope.
  const price=(i,points)=>40_000+(raw(i,points)-raw(i,blank));
  const gain=contribution([{power:100_000},{power:80_000}]).reduce((a,h)=>a+h.added,0);
  const result=split(gain,heroes.length,mix,price);
  assert.ok(result.every(h=>TRACKS.every(k=>h.points[k]>0)&&Math.abs(h.power-5400)<27));
  const total=result.reduce((n,h,i)=>n+price(i,h.points),0);
  assert.ok(Math.abs(total-227_000)<135,'power='+total);
});
test('combat-only spec applies all eight Academy channels without editing the original snapshot',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),SIM=require('../server/sim.js');
  const src=fs.readFileSync(require('node:path').join(__dirname,'../server.js'),'utf8');
  const from=src.indexOf('const RALLY_ACAD_FIELDS='),until=src.indexOf('function rallyCalibratePower(',from);
  assert.ok(from>=0&&until>from);
  const c=vm.createContext({SIM});
  vm.runInContext(src.slice(from,until),c);
  // v1489: Ability Power growth follows the damage type, so an Attack hero (Vael) has no ability line and takes no Academy AP; a Mage takes all eight
  const base={key:'sylthaine',level:60,fAtk:400,fHp:5800,fApow:200,techArmor:30,techMr:40,techHeal:20,ex:{techCrit:10,techCritRes:11,techHeal:20}};
  const a={atk:13,hp:170,ap:13,heal:14,armor:2,mr:2,crit:14,critres:14};
  const up=c.rallyAddAcademyToSpec(base,a);
  assert.deepEqual(JSON.parse(JSON.stringify(up)),{...base,fAtk:413,fHp:5970,fApow:213,techArmor:32,techMr:42,techHeal:34,ex:{techCrit:24,techCritRes:25,techHeal:34}});
  assert.equal(base.ex.techHeal,20);
  const atk=c.rallyAddAcademyToSpec({...base,key:'vael'},a);
  assert.equal(atk.fApow,200,'an Attack hero with no ability line gets no Academy Ability Power');
  assert.equal(atk.fAtk,413);
});
