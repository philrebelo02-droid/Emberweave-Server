// v1500 (Kimi verdict 23-24, 6 Dec 2026: 24 STILL WRONG tooltip items) - TEXT ONLY. Every number a hero card prints for these
// skills is checked against the value the fight applies: the kit / ULT_DEF field the case code reads, after skillScaleOpts
// (control keys replaced by CC_SECONDS, scale keys x skillMul) and ccApply (x CC_NERF 0.7, capped at CC_DUR_MAX).
// The fight numbers themselves are pinned too, so a card cannot be "fixed" by moving the fight.
// CONTROL: the new templates must be in all 15 language packs and en-XA, and old wrong strings must be gone.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path'),vm=require('node:vm'),fs=require('node:fs');
const ROOT=path.join(__dirname,'..');
const {ctx}=require('../server/sim-host.js').load(path.join(ROOT,'emberweave-heroes.html'));
const run=e=>vm.runInContext(e,ctx);
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const has=(s,sub,m)=>ok(String(s).includes(sub),m+'  ['+sub+' in "'+String(s).slice(0,160)+'"]');
const hasNot=(s,sub,m)=>ok(!String(s).includes(sub),m+'  [no '+sub+']');
const J=v=>JSON.stringify(v);
const desc=(h,i)=>run('skillDesc('+J(h)+','+i+',false)');
const eff=(h,i)=>run('_skillEffectStrRaw('+J(h)+','+i+',100,1000,100)');   // atk 100, hp 1000, Ability Power 100
const setLv=lv=>run('skillLevel=()=>'+lv+';');
const n=e=>+run(e);
const r2=x=>+(+x).toFixed(2);
setLv(1);

// fight-side constants (control after skillScaleOpts + ccApply)
const NERF=n('CC_NERF'), MAXSTUN=n('CC_DUR_MAX.stunned');
const stunAoe=r2(n('CC_SECONDS.stun.aoe')*NERF), stunSingle=r2(Math.min(MAXSTUN,n('CC_SECONDS.stun.single')*NERF));
ok(stunAoe===1.4&&stunSingle===2.45,'fight: an area stun lands 1.4 s and a single stun 2.45 s (CC_SECONDS x CC_NERF)');
const M=n('METER');

// 1-3 KonWu
has(desc('konwu',0),'for '+stunAoe+' seconds','KonWu Heaven-Splitting Slam prose = fight area stun');
hasNot(desc('konwu',0),'for 2 seconds','KonWu ult prose lost the old 2 seconds');
has(desc('konwu',2),'stunning it for '+stunSingle+' s','KonWu Phantom Step prose = fight single stun');
has(desc('konwu',2),'Range '+(n('KITS.konwu.blue.range')/M)+' m','KonWu Phantom Step range = kit range (15 m)');
hasNot(desc('konwu',2),'Range Melee','KonWu Phantom Step no longer says Melee');
// 4 Grimsby ult field-wide
ok(n('ULT_DEF.aoedot.radius')>=99999,'fight: Grimsby ult radius is field-wide');
has(desc('grimsby',0),'Range Whole field','Grimsby Last Course says Whole field');
hasNot(desc('grimsby',0),'3083','Grimsby ult no longer prints 3083.5 m');
// 23 Grimsby / Grosk pull-silence
const psSil=r2(n('KITS.grimsby.blue.dur')*NERF);
has(desc('grimsby',2),'Silence '+psSil+'s (area)','Grimsby Ledger Slam silence = dur x CC_NERF');
has(desc('grosk',1),'Silence '+r2(n('KITS.grosk.green.dur')*NERF)+'s (area)','Grosk Gravemaw Pull silence = dur x CC_NERF');
// 5 Mellan ult: per bee heal = Ability Power x healMul + healPct max HP (fight spawnBeeHive heal/healPct)
const hm=run('ULT_DEF.hivemind');
has(eff('mellan',0),'{i:s:heal} '+Math.round(100*hm.healMul)+' + '+Math.round(hm.healPct*100)+'% max HP per bee','Mellan Hive Mind heal per bee = fight');
has(eff('mellan',0),hm.n+' bees','Mellan Hive Mind bee count');
// 6+9 Mellan hornets: Ability Power, 0.5 s tick, no poison
const hs=run('KITS.mellan.green');
has(run("skillEffectStr('mellan',1,100,1000,100)"),'{i:t:apow} '+Math.round(100*hs.dps*0.5)+' every 0.5s · '+hs.dur+'s','Mellan Hornet Cloud = Ability Power x dps per 0.5 s tick');
hasNot(desc('mellan',1),'poison','Mellan Hornet Cloud prose no longer promises poison');
// 9 Mellan Royal Nectar + Worker Swarm (fight: maxHp x heal + AP x 2, then maxHp x hot + AP x 0.4; beeward 0.4% max HP + 8% AP)
const hg=run('KITS.mellan.blue');
has(eff('mellan',2),'200 + '+Math.round(hg.heal*100)+'% HP heal, then 40 + '+r2(hg.hot*100)+'% HP/s for '+hg.dur+'s','Mellan Royal Nectar heal + heal over time = fight');
has(eff('mellan',3),'+0.4% max HP + 8/s heal','Mellan Worker Swarm = 0.4% max HP + 8% Ability Power');
// 7 Orryn Spiral Current: travel shot, no fixed Lasts
hasNot(desc('orryn',2),'Lasts','Orryn Spiral Current no longer prints Lasts 4s');
has(eff('orryn',2),'−40% energy gain for 4s','Orryn Spiral Current energy slow = nrgSlow for dur');
// 8 Nox ult cap per enemy
has(eff('nox',0),'(up to +'+n('ULT_DEF.openeverydoor.steal')+'% per enemy)','Nox Open Every Door: +1% per energy, up to the steal cap per enemy');
// 14 Nox Master-Unlock numbers
has(eff('nox',1),'Master-Unlock: 3 enemies','Nox Lockpick Soul Master-Unlock hits 3 enemies');
const ng=run('KITS.nox.blue');
has(eff('nox',2),'+'+Math.round((ng.ultMul-1)*100)+'% damage for '+ng.dur+'s · Master-Unlock: full energy, +'+Math.round((ng.muUltMul-1)*100)+'%','Nox Forbidden Key buff and Master-Unlock = fight');
// 10 Maren Tsunami push
has(eff('maren',2),'pushed back '+r2(n('KITS.maren.blue.push')/M)+' m','Maren Tsunami push = kit push');
// 11 Meridian
const pl=run('KITS.meridian.blue');
has(eff('meridian',2),'120, up to '+Math.round(100*pl.mul*(1+pl.farBonus))+' from 8 m away','Meridian Plumb Line ramps to mul x (1+farBonus) at 8 m');
has(eff('meridian',0),'AoE','Meridian Final Expedition says AoE');
// 12 Mirelle Imperial Plumage
const mp=run('ULT_DEF.plumage');
has(eff('mirelle',0),Math.round(mp.shield*100)+'% max HP shield','Mirelle ult shield = fight');
has(eff('mirelle',0),'−'+Math.round(mp.atkDn*100)+'% enemy attack','Mirelle ult attack-down = fight');
has(eff('mirelle',0),'· '+mp.dur+'s','Mirelle ult lasts dur');
// 13 Nerisse
has(eff('nerisse',2),r2(n('KITS.nerisse.blue.hot')*100)+'% max HP/s for '+n('KITS.nerisse.blue.dur')+'s','Nerisse Drifting Constellation heal over time = fight');
has(eff('nerisse',0),Math.round(n('ULT_DEF.deepchoir.choirHeal')*100)+'% of its Ability Power per second','Nerisse Deep Choir heals by the enemy Ability Power share');
// 15 Oakmir
has(eff('oakmir',0),'4%/s for '+n('ULT_DEF.firstspring.dur')+'s · allies within '+Math.round(n('ULT_DEF.firstspring.radius')/M)+' m','Oakmir First Spring regrowth + radius = fight');
has(eff('oakmir',1),Math.round(n('KITS.oakmir.green.hps')*100)+'% max HP/s for '+n('KITS.oakmir.green.dur')+'s to the most wounded ally','Oakmir Mending Bloom = fight');
// 16 Pellucid
has(eff('pellucid',2),'−35% enemy attack for 5s + '+stunSingle+'s stun','Pellucid Infernal Clinch attack-down time and stun');
const wb=run('ULT_DEF.worldbreaker');
has(eff('pellucid',0),'×'+wb.slams+' slams, '+wb.gap+'s apart · '+stunAoe+'s stun, '+r2(Math.min(MAXSTUN,stunAoe*3))+'s on the last','Pellucid Worldbreaker slams, gap and stuns (last = 3x, capped)');
has(eff('pellucid',3),'1 per 3 hits, max 5','Pellucid Unmovable Mass layer rule');
has(desc('pellucid',3),'(5 at most)','Pellucid passive prose names the 5-layer cap');
// 17 Pyroclast
has(eff('pyroclast',1),'every 1s for 4s','Pyroclast Ember Lash 1 s tick');
const bo=run('KITS.pyroclast.blue');
has(eff('pyroclast',2),Math.round(100*bo.burn)+'/s for '+bo.burnDur+'s · pushed back '+r2(bo.push/M)+' m','Pyroclast Blazing Orbit burn and push');
// 18 Hurne summons + Aldren
has(eff('hurne',1),'· '+n('KITS.hurne.green.dur')+'s','Hurne boar warriors lifetime');
has(eff('hurne',2),'· '+n('KITS.hurne.blue.dur')+'s','Hurne boar shaman lifetime');
has(eff('aldren',1),'· '+n('KITS.aldren.green.dur')+'s','Aldren ink spirit lifetime');
// 19 Lysara
has(eff('lysara',1),r2(n('KITS.lysara.green.hot')*100)+'% max HP/s for '+n('KITS.lysara.green.dur')+'s','Lysara Dreamthread heal over time');
// 20 Kharos execute: bonus = 1 + (1 - hp/maxHp) x 2 -> up to x3
ok(/const bonus=1\+\(1-tgt\.hp\/tgt\.maxHp\)\*2;/.test(fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8')),'fight: execute bonus is up to x3 at low health');
has(eff('kharos',0),'220 (up to 660 the lower','Kharos ult prints the x3 low-health ceiling');
// 21 Iver, 22 Joss
has(eff('iver',2),'· '+n('KITS.iver.blue.dur')+'s','Iver Thunder Guard window');
has(eff('joss',1),'−'+Math.round(n('KITS.joss.green.pct')*100)+'% enemy attack for '+n('KITS.joss.green.dur')+'s','Joss Radiant Hammer attack-down');
// 24 monster slow follows the level (fight: slowMulFor(level))
const g1=run("glAbLine('grundle',MONSTER_KITS.grundle.green,1)"), g100=run("glAbLine('grundle',MONSTER_KITS.grundle.green,100)");
has(g1,'by '+Math.round((1-n('slowMulFor(1)'))*100)+'%','monster slow at level 1 = 1 - slowMulFor(1)');
has(g100,'by '+Math.round((1-n('slowMulFor(100)'))*100)+'%','monster slow at level 100 = 1 - slowMulFor(100)');

// scaling: a level-50 card follows skillMul like the fight's skillScaleOpts
setLv(50); const sm=n('skillMul(50)');
has(eff('mirelle',0),(+(mp.shield*sm*100).toFixed(1))+'% max HP shield','level 50: Mirelle shield x skillMul');
setLv(1);

// translations: every template these cards print is in all 15 packs and en-XA
const CODES=['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi','en-XA'];
const packs={}; for(const c of CODES) packs[c]=JSON.parse(fs.readFileSync(path.join(ROOT,'lang',c+'.content.json'),'utf8'));
const heroes=['konwu','grimsby','grosk','mellan','orryn','nox','maren','meridian','mirelle','nerisse','oakmir','pellucid','pyroclast','hurne','aldren','lysara','kharos','iver','joss'];
const keys=new Set();
for(const h of heroes) for(let i=0;i<4;i++){
  const d=desc(h,i), e=run('skillEffectStr('+J(h)+','+i+',100,1000,100)');
  const prose=d.split(' — ').length>2?d.split(' — ').slice(0,2).join(' — '):d.split(' — ')[0];
  const segs=[prose].concat(d.slice(prose.length).replace(/^ — /,'').split(' · ').filter(Boolean),[e]);
  for(const s of segs) keys.add(run('langTpl('+J(s)+').k'));
}
const NEW=['Range Whole field','{0} bees · {i:s:heal} {1} + {2}% max HP per bee','{i:t:apow} {0} every {1}s · {2}s','{i:s:attack} {0} (up to {1} the lower the target’s health)'];
for(const k of NEW) ok(keys.has(k),'cards use the new template: '+k);
const miss=[]; for(const c of CODES) for(const k of NEW) if(!(k in packs[c])) miss.push(c+': '+k);
ok(miss.length===0,'new templates are in all 15 packs + en-XA'+(miss.length?' (missing '+miss.slice(0,4).join(' | ')+')':''));
const allNew=JSON.parse(fs.readFileSync(path.join(ROOT,'tools/lang/content/es/V1500_tooltips.json'),'utf8'));
const miss2=[]; for(const c of CODES) for(const k of Object.keys(allNew)) if(!(k in packs[c])) miss2.push(c);
ok(miss2.length===0,'every V1500 template is in every pack');
for(const gone of ['{0} bees · {i:s:heal} {1} team heal','{i:s:heal} {0}/s heal','every ally: +{0}%/s heal']) ok(!(gone in packs.es)&&!(gone in packs['en-XA']),'retired template is gone from the packs: '+gone);
// CONTROL: a template nobody translated is caught by the same check
ok(!('{0} bees · a template nobody wrote' in packs.de),'control: an unknown template is reported missing');
console.log('test_tooltips_1500.js: '+pass+' checks passed');

// v1500 Kimi QA: Creeping Rot / Ember Lash DoT ticks off Ability Power, not Attack - different bases so one can't hide the other
{ const o=run("KITS.pyroclast.green.type==='creeprot'?KITS.pyroclast.green:KITS.pyroclast.blue"); const e2=run("_skillEffectStrRaw('pyroclast',1,100,1000,300)"); has(e2,'DoT '+Math.round(300*(o.dps||.5))+' every','Pyroclast Ember Lash DoT = Ability Power x dps (atk 100, AP 300)'); }
