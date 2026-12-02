'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
const requests=[],mail=[],banners=[];
let now=100000,saves=0,badges=0;
const ctx=vm.createContext({
  ACC:{token:'first'},G:{},Date:{now:()=>now},MARCH_PAGE_T0:1,
  LANG:{cur:'en'},HERO_TYPES:{h:{name:'Vael'}},uid8:()=>String(requests.length+1),
  api(path,method,body){return new Promise((resolve,reject)=>requests.push({path,method,body,resolve,reject}));},
  ewT:(key,vars)=>key+(vars?' '+Object.values(vars).join(' '):''),langErrNote(){},langMsg:x=>x,
  addMail:(tab,row)=>mail.push({tab,...row}),marchReport:(_subj,body)=>banners.push(body),updateMailBadges(){badges++;},saveG(){saves++;}
});
vm.runInContext(part('function scoutMailText(','const LEGACY_WAR_FORMATS=')+
  'function resolveScout(m){'+part("  if(m.ctype==='scout' && ACC.token","  if(m.ctype==='defend')")+'}',ctx);
const tick=()=>new Promise(setImmediate);
const trip=()=>({ctype:'scout',real:true,tId:'keep',tName:'North Keep'});
const result={ok:true,rank:4,power:1200,team:[{key:'h',level:20,stars:3,hp:50}],allyDefenders:2,shieldedUntil:1000000};
(async()=>{
  ctx.resolveScout(trip());
  ctx.ACC.token='second';
  ctx.G={};
  requests[0].resolve(result);
  await tick();
  assert.equal(mail.length,0,'old account result must not enter current Scouts mail');
  assert.equal(saves,0);
  const m=trip();
  ctx.resolveScout(m);
  now+=31000;
  ctx.resolveScout(m);
  assert.equal(requests[2].body.requestId,requests[1].body.requestId,'repeat read uses the same scout request ID');
  requests[1].resolve({ok:false,error:'refused'});
  await tick();
  assert.equal(mail.length,0,'superseded attempt cannot settle or publish a report');
  requests[2].resolve(result);
  await tick();
  assert.equal(mail[0].tab,'scouts');
  assert.match(mail[0].subj,/North Keep/);
  assert.match(mail[0].body,/1,200.*Vael 20 3.*march.scout_hp 50.*march.ally_squad_n 2.*march.shield_up/);
  assert.match(banners[0],/march.scouts_return/);
  assert.equal(badges,1);
  const recalled=trip();
  ctx.resolveScout(recalled);
  recalled.retreated=true; recalled.resolved=true;
  requests[3].resolve(result);
  await tick();
  assert.equal(mail.length,1,'returning scouts do not append a stale report');
  const retry=trip();
  const start=now;
  ctx.resolveScout(retry);
  requests[4].resolve({error:'offline'});
  await tick();
  assert.equal(retry.arrive,start+30000);
  assert.equal(retry.resolved,undefined);
  console.log('Scout results reach the correct Mail tab once and ignore old account, attempt and recall replies');
})().catch(e=>{console.error(e);process.exitCode=1;});
