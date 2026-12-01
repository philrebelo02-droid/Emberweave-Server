'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.ARENA_SCOPE_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const s=page.indexOf('function openArenaTop('),e=page.indexOf('const ARC_THUMB=',s);
assert(s>=0&&e>s);
const requests=[], rendered=[];
const ctx=vm.createContext({state:'arena',arenaReportOpenSeq:0,ACC:{token:'old'},G:{},
  api(route){return new Promise(resolve=>requests.push({route,resolve}));},
  renderArenaTop(rows,failed){rendered.push({kind:'top',rows,failed});},renderArenaReports(){rendered.push({kind:'record'});}});
vm.runInContext(page.slice(page.slice(s-6,s)==='async '?s-6:s,e),ctx);
(async()=>{
  const stale=ctx.openArenaTop();
  assert.equal(requests[0].route,'/api/arena/top');
  ctx.state='home';
  requests[0].resolve({ok:true,battles:[{id:'stale'}]}); await stale;
  assert.equal(rendered.length,0,'Arena Top Pick must not open over another screen');
  ctx.state='arena';
  const late=ctx.openArenaTop();
  const current=ctx.openArenaReport(false);
  assert.equal(requests[2].route,'/api/arena/reports');
  requests[2].resolve({defenses:[{seed:17,atkName:'Challenger'}]}); await current;
  assert.equal(rendered.at(-1).kind,'record');
  assert.equal(ctx.G.arenaReports.defenses[0].oppName,'Challenger');
  requests[1].resolve({ok:true,battles:[{id:'late'}]}); await late;
  assert.equal(rendered.length,1,'latest report choice owns the shared overlay');
  const oldAccount=ctx.openArenaReport(false);
  ctx.ACC.token='new';
  requests[3].resolve({defenses:[{atkName:'Old account'}]}); await oldAccount;
  assert.equal(ctx.G.arenaReports.defenses[0].oppName,'Challenger');
  assert.equal(rendered.length,1,'previous-account reports are never painted');
  const returned=ctx.openArenaTop();
  // Simulate navigating away and back before the response (show invalidates the request).
  assert.match(page,/if\(name!==state\)\{ vaultScreenEpoch\+\+; arenaReportOpenSeq\+\+; \}/);
  ctx.arenaReportOpenSeq+=2;
  requests[4].resolve({ok:true,battles:[]}); await returned;
  assert.equal(rendered.length,1);
  const latest=ctx.openArenaTop();
  requests[5].resolve({ok:true,battles:[{id:'current'}]}); await latest;
  assert.equal(rendered.at(-1).rows[0].id,'current');
  assert.equal(rendered.at(-1).failed,false);
  console.log('Arena Top Pick and Record ignore stale choices, screens, and accounts');
})().catch(e=>{console.error(e);process.exitCode=1;});
