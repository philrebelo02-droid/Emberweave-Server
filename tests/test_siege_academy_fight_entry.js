'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const server=fs.readFileSync(process.argv[2]||'server.js','utf8');
const html=fs.readFileSync(process.argv[3]||'emberweave-heroes.html','utf8');
const read=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert(i>=0&&j>i,a);return s.slice(i,j);};
const c=vm.createContext({academyWallPct:u=>u.pct,
  academyMarchChanged:(a,u,pct)=>a.pct!==pct,academyMarchCurrent:a=>({full:a.full}),
  worldFightSnaps:(source,u,_host,_now,pct=u.pct)=>source.snaps.map(s=>({...s,wall:pct})),
  worldAcademySpecs:(academy,pct)=>academy.specs.map(s=>({...s,wall:pct}))});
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
const routes=read(server,"if((p==='/api/world/siege/start'","if(p==='/api/world/sieges'");
assert.match(routes,/if\(!march\.fightPreparedAt\)\{[^]*Object\.assign\(march,siegeFightEntry\(/);
assert.match(routes,/host\.auto\(march\.snaps,march\.foe,march\.seed>>>0\)/);
const client=read(html,"const owner={game:G,id:ACC.id,token:ACC.token};","const {error,errCode,errVars,errWhenMs}=r;");
assert(client.indexOf('/api/world/siege/prepare')<client.indexOf('simFightResult('));
assert.match(client,/simFightResult\(JSON\.parse\(JSON\.stringify\(entry\.snaps\)\),JSON\.parse\(JSON\.stringify\(entry\.foe\)\),entry\.seed/);
console.log('Siege preparation uses each selected line owner and the same snapshots for client and replay');
