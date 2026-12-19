'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
const confirms=[],requests=[],adopted=[],pins=[],messages=[];
let paints=0;
const ctx=vm.createContext({
  state:'world',ACC:{token:'a'},document:{getElementById:()=>null},
  REALM_MAP:{GEO:{footprint:(x,y)=>[[x,y]]},isLand:x=>x>=0,isCity:()=>false,isOasis:()=>false},
  snapX:x=>x,snapY:y=>y,teleSquareFree:()=>true,zoneOfPos:()=> 'crystor',zoneAccessible:()=>true,worldZoneDisplayName:x=>x,
  dropTelePin:(...args)=>pins.push(args),gameConfirm:(title,yes)=>confirms.push({title,yes}),
  api(route,method,body){return new Promise((resolve,reject)=>requests.push({route,method,body,resolve,reject}));},
  uid8:()=>String(requests.length+1),adoptWorldLocation:r=>adopted.push(r.id),
  saveG(){},bannerMsg:m=>messages.push(m),wmNote:m=>messages.push(m),renderWorldMap:()=>{paints++;},closeCityMenu(){},
  uiIcon:()=>'',hudIcon:()=>'',escapeHTML:s=>s,langMsg:s=>s,t:k=>k
});
vm.runInContext(part('let _teleMode=','// ---- teleport scrolls')+
  part('function toggleTeleMode()','function openTelePopout()')+
  part('function enterTeleMode()','function startTargetedTele()')+
  part('function teleportPlace(','function dropTelePin('),ctx);
(async()=>{
  ctx.enterTeleMode();
  ctx.teleportPlace(1,2);
  ctx.teleportPlace(3,4);
  const obsolete=confirms[0].yes();
  assert.equal(requests.length,0,'a superseded tile cannot send a relocation');
  await obsolete;
  ctx.leaveWorldMapControls();
  await confirms[1].yes();
  assert.equal(requests.length,0,'leaving the map invalidates the selection');
  ctx.enterTeleMode();
  ctx.teleportPlace(3,4);
  ctx.teleportPlace(-1,4);
  await confirms[2].yes();
  assert.equal(requests.length,0,'the newly refused tile invalidates the old confirmation');
  assert.deepEqual(pins.at(-1),[-1,4,false]);
  ctx.teleportPlace(5,6);
  const send=confirms[3].yes();
  assert.equal(requests[0].route,'/api/world/relocate');
  assert.deepEqual([requests[0].body.x,requests[0].body.y],[5,6]);
  await confirms[3].yes();
  assert.equal(requests.length,1,'same target is only sent once while pending');
  ctx.leaveWorldMapControls();
  ctx.enterTeleMode();
  const before=paints;
  requests[0].resolve({ok:true,id:'valid receipt'});
  await send;
  assert.deepEqual(adopted,['valid receipt'],'same-account movement receipt is kept');
  assert.equal(paints,before,'older receipt does not interrupt the newly armed visit');
  ctx.teleportPlace(7,8);
  const oldAccount=confirms[4].yes();
  ctx.ACC.token='b';
  requests[1].resolve({ok:true,id:'wrong account'});
  await oldAccount;
  assert.deepEqual(adopted,['valid receipt']);
  console.log('Targeted teleport confirms only the latest live tile and applies only same-account receipts');
})().catch(e=>{console.error(e);process.exitCode=1;});
