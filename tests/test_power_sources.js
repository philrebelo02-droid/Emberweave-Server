/* Regression checks for permanent hero-power sources that must reach authoritative combat. */
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm');
const ROOT=path.resolve(__dirname,'..');
let pass=0,fail=0;
function ck(name,ok,detail){ if(ok){pass++;console.log('  ✓ '+name);}else{fail++;console.log('  ✗ '+name+(detail?' — '+detail:''));} }

const sim=require('../server/sim.js');
const ref0=sim.heroCombatStats('vael',{level:100,stars:5,pips:0,ref:0});
const ref19=sim.heroCombatStats('vael',{level:100,stars:5,pips:0,ref:16});
/* v1369 (Phil 11 Nov 2026: "make sure the stats they gain is flat, not percentage" / "All flat damage"): the star track (6th bronze star,
   silver, gold, mythical) adds FLAT Health / Attack damage / Ability power - step 16 = 6000/600/600 total, 5 stars = 1200/120/120 -
   and the same series of flat Armor / Magic Resist (Phil "yes add it"; +20% "increase the power slightly": 5 stars = 120, step 16 = 600). */
{ const d=sim.starFlatFrom(5,0,16), c=sim.starFlatFrom(5,0,0);
  ck('the star track adds flat Health (+'+(d.hp-c.hp)+')',ref19.maxHp-ref0.maxHp===d.hp-c.hp,'got '+(ref19.maxHp-ref0.maxHp));
  ck('the star track adds flat Attack damage (+'+(d.atk-c.atk)+')',ref19.atkP-ref0.atkP===d.atk-c.atk,'got '+(ref19.atkP-ref0.atkP));
  ck('the star track adds flat Armor (+'+(d.armor-c.armor)+')',Math.abs(ref19.armor-ref0.armor-(d.armor-c.armor))<1e-9,'got '+(ref19.armor-ref0.armor));
  ck('the star track adds flat Magic Resist (+'+(d.mr-c.mr)+')',Math.abs(ref19.mr-ref0.mr-(d.mr-c.mr))<1e-9,'got '+(ref19.mr-ref0.mr)); }
/* v1094 (Temple of Ash v2): the bars are FLAT stats on the glyph-flat ratings path (was +20 % of HP / Attack for a full class bar) */
const temple=require('../server/temple-of-ash.js'),effects=require('../server/temple-effects.js');
const templeHero={steps:{health:200,attack:200,armorMr:0,pen:0},boonsUnlocked:[false,false,false,false,false]};
const templeBonus=temple.heroBonuses(templeHero,'Bruiser','Attack');
const temple0=sim.heroCombatStats('tick',{level:100,stars:5,pips:0,ref:0});
const tR={},tX={}; effects.coreRatings(tR,tX,templeBonus);
const templeUp=effects.applyCore(sim.heroCombatStats('tick',{level:100,stars:5,pips:0,ref:0,ratings:tR,extra:tX}),templeBonus);
ck('Temple full physical Health bar adds +7,000 authoritative HP',templeUp.maxHp===temple0.maxHp+7000,
  'got '+templeUp.maxHp+' from '+temple0.maxHp);
ck('Temple full physical Attack bar adds +480 authoritative Attack damage',templeUp.atkP===temple0.atkP+480,
  'got '+templeUp.atkP+' from '+temple0.atkP);
ck('Temple Health and Attack bars do not touch defenses',templeUp.armor===temple0.armor && templeUp.mr===temple0.mr);

const host=require('../server/sim-host.js').load(path.join(ROOT,'emberweave-heroes.html'));
const gearSkill={name:'Power-source probe',slot:'Weapon',defId:'E01',type:'energy',params:{n:20},desc:'probe'};
const spec={key:'vael',level:30,stars:3,pips:0,ref:0,glyphRank:6,tt:{},ex:{},fAtk:0,fHp:0,fApow:0,apMul:1,skillLv:[1,1,1,1],gearSkill};
const snap=host.snapFromSpecs([spec])[0];
ck('equipped Gear Active survives the server-frozen campaign snapshot',!!snap.gearSkill && snap.gearSkill.defId==='E01' && snap.gearSkill.type==='energy');
ck('snapshot starts Gear Active unused',snap.gearSkill && snap.gearSkill.used===false);
const kindled=host.snapFromSpecs([Object.assign({},spec,{templeBonuses:templeBonus})])[0];
ck('Temple bonuses reach the frozen playable campaign snapshot as the same flats',Math.abs(kindled.maxHp-snap.maxHp-7000)<1e-6 && Math.abs(kindled.dmg-snap.dmg-480)<1e-6,'hp +'+(kindled.maxHp-snap.maxHp)+' dmg +'+(kindled.dmg-snap.dmg));
function gearProbe(type,params,setup,read){
  return vm.runInContext(`(()=>{ units=[]; ended=false; paused=false;
    const u=makeUnit('vael','ally',100,100,20,{owned:false});
    const a=makeUnit('vireo','ally',300,100,20,{owned:false});
    const e=makeUnit('sylthaine','enemy',700,100,20,{owned:false});
    units=[u,a,e]; ${setup||''}
    u.gearSkill={used:false,name:'probe',type:${JSON.stringify(type)},params:${JSON.stringify(params)}};
    castGearSkill(u); return (${read}); })()`,host.ctx);
}
const hold=gearProbe('untarget',{dur:0,ccImmune:3},'',`({used:u.gearSkill.used,t:u._gearImmovableT,noTarget:!!u._noTarget})`);
ck('Hold Fast grants displacement immunity instead of untargetability',hold.used&&hold.t===3&&!hold.noTarget);
const highShield=gearProbe('shield',{who:'self',pct:.2,dur:5,ifBelow:.35},'',`({used:u.gearSkill.used,shield:u.shield})`);
ck('Heartward Pendant cannot be consumed above its low-health threshold',!highShield.used&&highShield.shield===0);
const conduit=gearProbe('energy',{n:45,selfArmorCut:.15,dur:2},'',`({energy:u.energy,cut:u._gearArmorCut,t:u._gearArmorCutT})`);
ck('Mana Conduit applies its temporary armor penalty',conduit.energy===80&&conduit.cut===.15&&conduit.t===2);
const silenced=gearProbe('silence',{target:'farCaster',dur:1.25},`const f=makeUnit('vael','enemy',900,100,20,{owned:false});units.push(f);`,`({caster:e.silencedT||0,farPhysical:f.silencedT||0})`);
ck('Scrollkeeper Sash targets the farthest caster, not the nearest or farthest physical hero',Math.abs(silenced.caster-1.25*0.70)<1e-9&&silenced.farPhysical===0);
const vamp=gearProbe('buff',{as:1.25,vamp:.25,dur:3},'',`({v:u._gearVampPct,t:u._gearVampT})`);
ck('Furnace Heart applies its written spell-vamp window',vamp.v===.25&&vamp.t===3);
const pulled=gearProbe('heal',{who:'lowest',pct:.08,pull:1},'a.hp=1;',`({before:300,after:a.x})`);
ck('Beacon Standard pulls the lowest-health ally toward its user',pulled.after<pulled.before);
const delayed=gearProbe('heal',{who:'allies',pct:.09,delay:2},'a.hp=1;',`({now:a.hp,pending:a._gearDelayedHeals&&a._gearDelayedHeals.length})`);
ck('Dream Lantern schedules its heal instead of healing immediately',delayed.now===1&&delayed.pending===1);
const aim=gearProbe('next',{kind:'crit'},'',`({flag:u._gearNextCrit,crit:u.glyphCrit,buff:u.dmgBuffT})`);
ck('Aiming Band arms exactly the next hit without permanent Crit or a timed damage buff',aim.flag==='hit'&&aim.crit===0&&aim.buff===0);
const surge=gearProbe('next',{kind:'crit',spell:1},'',`({flag:u._gearNextCrit,crit:u.glyphCrit,buff:u.dmgBuffT})`);
ck('Surge Band arms exactly the next spell without permanent Crit',surge.flag==='spell'&&surge.crit===0&&surge.buff===0);
const orb=gearProbe('next',{kind:'dmg',mult:1.4,spell:1},'',`({repeat:u._gearRepeatSpell,buff:u.dmgBuffT})`);
ck('Orb of Reverberation arms a 40% repeat instead of a generic buff',Math.abs(orb.repeat-.4)<1e-9&&orb.buff===0);

const html=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
const a=html.indexOf('function doEffect(u,type,o)');
const b=html.indexOf('let aimCtr=',a);
const head=html.slice(a,b);
ck('Academy AP is not multiplied a second time inside the shared ability resolver',
  !/let apB=[^;]*apMul/.test(head) && !/let dB=[^;]*apMul/.test(head));
const powerStart=html.indexOf('function heroPower(key,opt)');
const powerHead=html.slice(powerStart,html.indexOf('const armor=',powerStart));
const hpLine=(powerHead.match(/const hp\s*=[^\n]+/)||[''])[0];
const atkLine=(powerHead.match(/const atkP\s*=[^\n]+/)||[''])[0];
const critLine=(html.match(/const crit\s*=\s*Math\.min[^\n]+/)||[''])[0];
ck('displayed Hero Power includes Academy HP and Attack flats',/techFlat\('hp',undefined,opt\)/.test(hpLine)&&/techFlat\('atk',undefined,opt\)/.test(atkLine));   /* v1099: Academy tracks are whole flat points (techFlat) */
ck('displayed Hero Power counts socket and gear Crit once',!/tt\.crit\|\|/.test(critLine));
const powerReturn=(html.match(/return Math\.round\(POWER_K\*Math\.sqrt\(ehp\*dps\)[^\n]+/)||[''])[0];
ck('disabled legacy equipment does not add cosmetic Hero Power',!/equipTierSum/.test(powerReturn));


const gearCatalog=JSON.parse(fs.readFileSync(path.join(ROOT,'server','gear-catalog.json'),'utf8'));
const passiveKey={
  'Health':'hp','Attack':'atk','Ability Power':'apow','Armor':'armor','Magic Resist':'mr',
  'Crit':'crit','Crit Resist':'critRes','Crit Resistance':'critRes','Energy':'energy',
  'Energy Regen':'energy','Haste':'haste','Tenacity':'ctrlRes','Control Resist':'ctrlRes',
  'Accuracy':'acc','Block':'block','Lifesteal':'lifesteal','Armor Pierce':'armorPen',
  'Magic Pierce':'magicPen','Healing Power':'healPow','Shielding':'shieldStr',
  'Barrier Strength':'shieldStr','Dodge':'eva','Attack Speed':'atkSpd','HP Regen':'regen',
  'Resistance':'mr','Range':'range','Move Speed':'moveSpd'
};
let typed=true, typedDetail='';
for(const d of gearCatalog.items){
  for(const label of d.passive.split(',').map(x=>x.trim())){
    const key=passiveKey[label];
    if(key && !Object.prototype.hasOwnProperty.call(d.stats,key)){ typed=false; typedDetail=d.id+' missing '+key; break; }
  }
  if(!typed) break;
}
ck('every written Forge passive is delivered by its matching typed stat',typed,typedDetail);
const mobility=sim.heroCombatStats('vael',{level:20,stars:3,ratings:{moveSpd:100,range:100}});
ck('Forge movement and range ratings survive the authoritative snapshot',Math.abs(mobility.moveSpd-1.1)<1e-9&&Math.abs(mobility.rangeMul-1.1)<1e-9);
const mobileSpec=Object.assign({},spec,{tt:{moveSpd:100,range:100}});
const mobileSnap=host.snapFromSpecs([mobileSpec])[0];
ck('Forge movement and range ratings reach the real-time campaign unit',mobileSnap.speed>snap.speed&&mobileSnap.range>snap.range);

console.log('\nPASS: '+pass+'  FAIL: '+fail);
process.exit(fail?1:0);
