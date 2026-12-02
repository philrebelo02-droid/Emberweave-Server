'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('async function arenaStartServer('), b=html.indexOf('/* Arena Reports',a); assert(a>=0&&b>a);
let started=0;const calls=[];
function pending(...r){return new Promise(resolve=>calls.push({r,resolve}));}
const c=vm.createContext({ACC:{id:'one',token:'one'},state:'menu',CUR:{},G:{team:['hero']},ARENA:{},_arenaStartBusy:false,
  api:pending,apiOnce:pending,uid8:()=>1,startVersus(){started++;},trimTeam:x=>x});
vm.runInContext(html.slice(a,b),c);
const receipt={ok:true,mySnaps:[{key:'hero'}],foeSnaps:[{key:'foe'}],seed:3,fightId:'fixed'};
(async()=>{
  const before=c.arenaStartServer({id:'foe'});c.state='home';calls[0].resolve(receipt);await before;
  assert.equal(started,0,'a late Arena fight cannot start after leaving its team picker');
  assert.equal(c._arenaStartBusy,false);
  c.state='menu';const valid=c.arenaStartServer({id:'foe'});calls[1].resolve(receipt);await valid;
  assert.equal(started,1);assert.equal(c.CUR.arenaFightId,'fixed');
  assert.equal(calls[1].r[1],'/api/arena/start');assert.equal(calls[1].r[2].oppId,'foe');assert.equal(typeof calls[1].r[3],'function');
  console.log('Arena fight startup only opens on the initiating team picker and uses guarded receipt retries');
})().catch(e=>{console.error(e);process.exitCode=1;});
