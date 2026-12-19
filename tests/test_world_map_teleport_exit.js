'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_TELE_EXIT_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const hook=page.match(/  if\(state==='world'&&name!=='world'\) leaveWorldMapControls\(\);/);
assert(hook,'full navigation cancels map-only controls');
const a=page.indexOf('function closeTelePopout(){'),b=page.indexOf('function openTelePopout()',a);
const c=page.indexOf('function enterTeleMode(){'),d=page.indexOf('function randSpotInRegion(',c);
assert(a>=0&&b>a&&c>=0&&d>c);
let renders=0,menus=0,popouts=0,confirmation=null,adoptions=0;
let picker=makePicker();
function makePicker(){return {isConnected:true,remove(){popouts++;this.isConnected=false;}};}
const ctx={
  state:'world',name:'world',_teleMode:true,document:{getElementById:id=>id==='telePopout'&&picker.isConnected?picker:null},
  closeCityMenu(){menus++;},renderWorldMap(keep){assert(keep);renders++;},bannerMsg(){},wmNote(){},uiIcon:()=>'',t:k=>k,
  ACC:{token:'same'},teleportTotal:()=>0,G:{gems:200},TELE_SCROLL_COST:120,hudIcon:()=>'',uid8:()=>'',saveG(){},
  gameConfirm(_,callback){confirmation=callback;},api:async()=>({ok:true}),adoptWorldLocation(){adoptions++;}
};
vm.createContext(ctx);vm.runInContext(page.slice(a,b)+page.slice(c,d)+'function navigate(){'+hook[0]+'}',ctx);
ctx.navigate();assert(ctx._teleMode,'a rebuild does not disarm targeting');
ctx.name='home';ctx.navigate();assert(!ctx._teleMode);assert.equal(menus,1);assert.equal(popouts,1);
ctx.state='home';ctx.enterTeleMode();assert(!ctx._teleMode);assert.equal(renders,0,'a delayed result cannot arm targeting in town');
ctx.state='world';ctx.enterTeleMode();assert(ctx._teleMode);assert.equal(renders,1);
async function checkPurchase(){
  picker=makePicker();ctx.startTargetedTele();
  ctx.name='home';ctx.navigate(); // leave and return before the old receipt arrives
  picker=makePicker();
  await confirmation();
  assert.equal(adoptions,1,'the purchased scroll is still recorded');
  assert(!ctx._teleMode,'an obsolete picker cannot arm a new map visit');
  ctx.startTargetedTele();await confirmation();
  assert(ctx._teleMode,'an open picker still arms teleport after buying');
}
checkPurchase().then(()=>console.log('World Map teleport targeting is cancelled on full navigation')).catch(error=>{console.error(error);process.exitCode=1;});
