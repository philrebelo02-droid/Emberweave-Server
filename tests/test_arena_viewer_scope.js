'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('let ARENA='),b=html.indexOf('function bindArenaDailyClaim(',a);assert(a>=0&&b>a);
const calls=[];let saves=0;
const c=vm.createContext({ACC:{id:'one',token:'old'},G:{arenaRank:400},HERO_TYPES:{h:{}},teamPower:()=>100,
  api:url=>new Promise(resolve=>calls.push({url,resolve})),saveG(){saves++;}});
vm.runInContext(html.slice(a,b)+'\nfunction currentArena(){return ARENA;}',c);
(async()=>{
  const old=c.arenaSync();const oldLadder=c.arenaSyncLadder();
  c.ACC.id='two';c.ACC.token='new';c.G={arenaRank:800};
  const latest=c.arenaSync();const latestLadder=c.arenaSyncLadder();
  calls[0].resolve({rank:33,opponents:[],arena:{attemptsLeft:0}}); calls[1].resolve({entries:[{you:true,name:'Old'}]});
  assert.equal(await old,false); assert.equal(await oldLadder,false);
  assert.equal(c.G.arenaRank,800,'late opponents cannot replace the new account rank');assert.equal(c.G.arenaOpps,undefined);assert.equal(saves,0);
  assert.equal(calls.length,4,'new account can fetch while old requests are hanging');
  calls[2].resolve({rank:800,opponents:[{id:'n',name:'New',team:[{key:'h'}]}],arena:{attemptsLeft:4}});
  calls[3].resolve({entries:[{you:true,name:'New'}]});
  assert.equal(await latest,true); assert.equal(await latestLadder,true);
  assert.equal(c.currentArena().att.attemptsLeft,4);assert.equal(c.currentArena().ladder[0].name,'New');assert.equal(saves,1);
  console.log('Arena opponents and ladder requests never publish to another viewer');
})().catch(e=>{console.error(e);process.exitCode=1;});
