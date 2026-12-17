'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const server=fs.readFileSync(process.argv[2]||'server.js','utf8');
const html=fs.readFileSync(process.argv[3]||'emberweave-heroes.html','utf8');
const read=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,a);return s.slice(i,j);};
const c=vm.createContext({academyWallPct:u=>u.pct,
  academyMarchChanged:(a,u,pct)=>a.pct!==pct,academyMarchCurrent:a=>({full:a.full}),
  worldFightSnaps:(source,u,_host,_now,pct=u.pct)=>source.snaps.map(s=>({...s,wall:pct})),
  worldAcademySpecs:(academy,pct)=>academy.specs.map(s=>({...s,wall:pct})),kingSheltered:()=>false,   /* v1547: no World Tree Shelter Law here */
  WORLD_TREE_SIEGE:require('../server/world-tree-siege.js')});   /* v1558: v1546 skips a World Tree / oasis line past its 8 h / 12 h stay (none here) */
vm.runInContext(read(server,'function cityPayExpired(','function cityPayClock(')+read(server,'function siegeDefenders(','/* v1240'),c);
const A={id:'a',pct:70}, B={id:'b',pct:20}, base={pct:100,specs:[{key:'vael'}]};
const sources=[],fought=[];
const foe=c.siegeDefenders({garrison:[{uid:'expired',arriveAt:1,cityPay:{expiresAt:4},snaps:[{key:'vireo',hp:50}]},{uid:'b',arriveAt:1,academy:base,snaps:[{key:'vireo',hp:50}]},
  {uid:'b',arriveAt:99,academy:base,snaps:[{key:'fritz',hp:50}]}]},4,sources,fought);
assert.deepEqual(JSON.parse(JSON.stringify(fought.map(l=>[l.uid,l.keys]))),[['b',['vireo']]]);
assert.deepEqual(JSON.parse(JSON.stringify(sources.map(s=>s.keys))),[['vireo']]);
const got=c.siegeFightEntry({snaps:[{key:'vael',hp:50}],academy:base,foe,foeAcademy:sources},A,id=>id==='b'?B:null,{},4);
assert.equal(got.snaps[0].wall,70);assert.equal(got.foe[0].wall,20);
assert.equal(got.academy.pct,70);assert.equal(got.academy.specs[0].wall,70);
assert.equal(foe[0].wall,undefined);assert.equal(base.pct,100);
/* v1514 ARRIVAL ORDER: the server fights a siege at its turn in the site's queue (siegeArrivalPlan: fight-time academy for the attacker - worldFightSnaps at
   academyWallPct now - and for every garrison line it meets - siegeLineChain); prepare / resolve only read that result and the client plays its replay */
const routes=read(server,"if((p==='/api/world/siege/start'","if(p==='/api/world/sieges'");
assert.match(routes,/arrivalSettleMarch\(me,marchId\)/);
assert.doesNotMatch(routes,/fightPreparedAt|siegeFightEntry\(/);
const plan=read(server,'function siegeArrivalPlan(','function siegeFightEntry(');
assert.match(plan,/worldFightSnaps\(march,me,host,now,academyWallPct\(me,now\),'attack'\)/);   // v1547: + the World Tree attack buffs at the fight
assert.match(plan,/siegeLineChain\(sieges,site,land,now,aSnaps,march\.seed>>>0,host,lineOwner\)/);
const chain=read(server,'function siegeLineChain(','const cityPaySite=');
assert.match(chain,/worldFightSnaps\(\{academy:x\.l\.academy,snaps:st\},u,host,now,undefined,'reinforce'\)/);   // v1547: + the World Tree defence buffs
const client=read(html,"const owner={game:G,id:ACC.id,token:ACC.token};","const {error,errCode,errVars,errWhenMs}=r;");
assert(!client.includes('/api/world/siege/prepare')&&!client.includes('simFightResult('),'the client no longer fights the siege itself');
assert.match(client,/api\('\/api\/world\/siege\/resolve','POST',\{marchId:m\.serverCityId,requestId:m\.siegeRid\}\)/);
console.log('Siege fight entry: line owners at fight-time academy; the server fights it, the client reads the result');
