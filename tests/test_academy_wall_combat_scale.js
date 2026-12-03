'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const server=fs.readFileSync(process.argv[2]||'server.js','utf8');
const html=fs.readFileSync(process.argv[3]||'emberweave-heroes.html','utf8');
const take=(s,from,to)=>{const a=s.indexOf(from),b=s.indexOf(to,a);assert(a>=0&&b>a,from);return s.slice(a,b);};
const sc=vm.createContext({wallView:u=>({pct:u.wallPct}),SKYFALL_SEASON_REWARDS_ENABLED:false});
vm.runInContext(take(server,'const TECH_BASE_SRV=','function learnResCostSrv')+
  take(server,'function academyWallPct(u','/* ---- v250'),sc);
const cc=vm.createContext({G:{tech:{}},LED:{st:{wall:{pct:100}}},skyfallAcademyBonus:()=>0});
vm.runInContext(take(html,'const TECH_BASE=','// v1099: Ability Power research'),cc);
const lv=Object.fromEntries(['atk','hp','ap','armor','mr','crit','critres','heal'].map(k=>[k,35]));
cc.G.tech=lv;
const u={led:{acad:{lv}},wallPct:100};
const full=sc.acadCombat(u);
for(const [track,field] of Object.entries({atk:'atkFlat',hp:'hpFlat',ap:'apFlat',armor:'armorRating',mr:'mrRating',crit:'critRating',critres:'critResRating',heal:'healRating'})){
  assert(full[field]>0);
  for(const pct of [100,70,0]){
    u.wallPct=pct;cc.LED.st.wall.pct=pct;
    const wanted=Math.round(full[field]*pct/100);
    assert.equal(sc.acadCombat(u)[field],wanted,track+' server at '+pct+'%');
    assert.equal(cc.techFlat(track),wanted,track+' client at '+pct+'%');
    assert.equal(cc.techFlat(track,undefined,{skyfall:true}),full[field],track+' client Skyfall exemption');
    assert.equal(sc.acadCombat(u,{skyfall:true})[field],full[field],track+' Skyfall exemption');
    assert.equal(sc.acadCombat({...u,isNpc:true})[field],full[field],track+' NPC unchanged');
  }
}
console.log('Academy flats match wall durability on server and client, with full Skyfall and NPC stats');
