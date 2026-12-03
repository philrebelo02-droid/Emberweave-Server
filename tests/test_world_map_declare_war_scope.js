'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=s.indexOf('async function declareWarByMe('), b=s.indexOf('// Bots are PASSIVE',a), g=s.lastIndexOf('let wmWarDeclare=',a);
assert(a>=0&&b>a);
let seq=0; const calls=[],wars=[],reports=[];
const c=vm.createContext({ACC:{token:'old'},api:(...q)=>new Promise(resolve=>calls.push({q,resolve})),uid8:()=>String(++seq),
  resultReplyLost:r=>!r||r.error==='offline',langMsg:x=>x,ewT:k=>k,escapeHTML:x=>x,bannerMsg(){},
  pushWar:(...r)=>wars.push(r),wmWarDeclared(){},marchReport:(...r)=>reports.push(r)});
vm.runInContext(s.slice(g>=0?g:a,b),c);
const target={id:'castle',name:'Castle',real:true};
(async()=>{
  const first=c.declareWarByMe(target);calls[0].resolve({error:'offline'});await first;
  const retry=c.declareWarByMe(target);
  assert.equal(calls[1].q[2].requestId,calls[0].q[2].requestId,'retry uses the original declaration receipt');
  assert.equal(await c.declareWarByMe(target),false);assert.equal(calls.length,2);
  c.ACC.token='new'; calls[1].resolve({ok:true,readyAt:30,expireAt:72});
  assert.equal(await retry,false);assert.equal(wars.length,0,'old account declaration does not alter this map');
  const next=c.declareWarByMe(target); assert.notEqual(calls[2].q[2].requestId,calls[1].q[2].requestId);
  calls[2].resolve({ok:true,readyAt:30,expireAt:72});
  assert.equal(await next,true);assert.equal(wars.length,1);assert.equal(reports.length,1);
  console.log('Castle Declare War retries use the original receipt and ignore another account');
})().catch(e=>{console.error(e);process.exitCode=1;});
