'use strict';
// v1509 War Shrine stage 2 (Phil 8 Dec 2026): "Make sure they are all working. Remember these perks are for WORLDMAP only".
// Every fight perk must (1) turn into a rating the fight reads, (2) obey its place (PvP / mine / group / defence), and
// (3) never reach a campaign, arena or trial fight - only world-map fights pass opt.shrine to campaignHeroSpec.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const W=require(path.join(root,'server','war-shrine.js'));
let P=0; const ok=(c,n)=>{assert.ok(c,n);P++;console.log('  ok   '+n);};
const maxed=ids=>{const s=W.fresh(); for(const id of ids) s.r[id]=W.BY_ID[id].ranks; return s;};
const NOW=Date.now();

// 1. each fight perk becomes the fight's own rating (20 points = 1 %)
{ const one=(id,role,kind,ctx)=>W.fightRatings(W.fightAdd(maxed([id]),role,kind||'pvp',NOW,ctx));
  const cases=[['w_bloodthirst','Tank','lifesteal'],['w_bulwarkstance','Tank','block'],['w_nightcloak','Assassin','eva'],
    ['w_executioner','Marksman','critDmg'],['w_quickdraw','Assassin','atkSpd'],['w_quickmind','Mage','haste'],['w_unbreakable','Bruiser','ctrlRes'],
    ['w_juggernaut','Tank','dmgRed'],['w_irondiscipline','Support','defense'],['w_wellspring','Mage','startEnergy'],['w_sagecalm','Support','energy'],
    ['w_sunder','Tank','armorPen'],['w_sunder','Tank','magicPen']];
  for(const [id,role,rt] of cases) ok(one(id,role)[rt]>0, W.BY_ID[id].name+' gives '+role+' '+rt);
  const sa=W.fightAdd(maxed(['w_bloodthirst']),'Tank','pvp',NOW), r=W.fightRatings(sa);
  ok(r.lifesteal===Math.round(sa.lifesteal*20),'percent perks are x20 ratings (lifesteal '+sa.lifesteal+'% -> '+r.lifesteal+')');
  const se=W.fightAdd(maxed(['w_wellspring']),'Mage','pvp',NOW);
  ok(W.fightRatings(se).startEnergy===Math.round(se.startEnergy/0.35),'start energy converts at the fight\'s 0.35 a point');
  ok(Object.keys(W.fightRatings(W.fightAdd(W.fresh(),'Tank','pvp',NOW))).length===0,'no upgrades = no ratings');
  ok(Object.keys(one('w_bloodthirst','Mage')).length===0,'class perks skip the wrong class (Bloodthirst is Tank/Bruiser)');
  ok(W.fightAdd(maxed(['w_spellecho']),'Mage','pvp',NOW).ability>0,'Spell Echo raises ability power for Mage');
}
// 2. place rules: PvP-only, mine-only, group-only, defence-only
{ const g=(id,kind,ctx,k)=>W.fightAdd(maxed([id]),'Tank',kind,NOW,ctx)[k];
  ok(g('w_veteranscars','pvp',{},'dmgTaken')>0&&g('w_veteranscars','mine',{},'dmgTaken')===0,'Veteran Scars: PvP fights only');
  ok(g('f_minergrit','mine',{},'hpPct')>0&&g('f_minergrit','pvp',{},'hpPct')===0,'Miner Grit: mine fights only');
  ok(g('w_rallycry','pvp',{group:true},'atkPct')>0&&g('w_rallycry','pvp',{},'atkPct')===0,'Rally Cry: group attacks only');
  ok(g('u_supplywagons','pvp',{group:true},'hpPct')>0&&g('u_supplywagons','pvp',{},'hpPct')===0,'Supply Wagons: group attacks only');
  ok(g('w_garrisondrill','pvp',{def:true},'hpPct')>0&&g('w_garrisondrill','pvp',{},'hpPct')===0,'Garrison Drill: defending only');
  ok(g('u_guardtowers','pvp',{def:true},'hpPct')>0&&g('u_guardtowers','pvp',{group:true},'hpPct')===0,'Guard Towers: defending only');
}
// 3. world map only: the server applies shrine perks only inside campaignHeroSpec's opt.shrine branch, and only world-map
//    callers (they carry the wall % or the group/defence context) pass it. Campaign / arena / trials / harness pass nothing.
{ const src=fs.readFileSync(path.join(root,'server.js'),'utf8'), lines=src.split(/\r?\n/);
  const a=src.indexOf('function campaignHeroSpec('), body=src.slice(a,src.indexOf('\nfunction ',a+10));
  const uses=[...body.matchAll(/WAR_SHRINE\.\w+/g)].map(m=>m.index), gate=body.indexOf('if(opt&&opt.shrine)');
  ok(gate>0&&uses.length>=2&&uses.every(i=>i>gate),'campaignHeroSpec touches the shrine only inside if(opt&&opt.shrine)');
  const calls=lines.map((l,i)=>[l,i+1]).filter(([l])=>/campaignHeroSpec\(/.test(l)&&!/function campaignHeroSpec/.test(l));
  const withS=calls.filter(([l])=>/shrine:/.test(l)), noS=calls.filter(([l])=>!/shrine:/.test(l));
  ok(withS.length>=8,'world-map fights pass the shrine ('+withS.length+' call sites)');
  ok(withS.every(([l])=>/wallPct|shrineCtx|World Tree/.test(l)),'every shrine call site is a world-map fight (wall % or group/defence context)');
  ok(withS.every(([l])=>/shrine:'(pvp|mine)'/.test(l)),'shrine kind is only pvp or mine');
  ok(noS.every(([l])=>!/wallPct|shrineCtx/.test(l)),'no world-map fight forgets the shrine');
  ok(noS.length>=6,'campaign / arena / trials / harness specs carry no shrine ('+noS.length+' call sites)');
  ok(/fightRatings\(sa\)/.test(body),'the fight perks reach the spec ratings');
}
// 4. the fight reads every rating the shrine writes (client makeUnit / mulsFromTotals)
{ const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const m=html.slice(html.indexOf('function mulsFromTotals'),html.indexOf('function heroMuls'));
  for(const k of ['dmgRed','ctrlRes','startEnergy','energy']) ok(new RegExp('gf\\.'+k+'\\b').test(m),'the fight reads '+k);
  for(const k of ['lifesteal','block','eva','critDmg','atkSpd','haste','defense','armorPen','magicPen']) ok(new RegExp('tt\\.'+k+'\\b').test(html),'the fight reads '+k);
  ok(/S\.mul\|\|mulsFromTotals\(S\.tt/.test(html),'server specs go through mulsFromTotals(spec.tt)');
}
console.log('\n'+P+' passed');
