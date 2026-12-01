'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_TIMER_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const get=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert(i>=0&&j>i);return page.slice(i,j);};
const constants=page.match(/const WM_MAX_SQ_PX=57, WM_ZOOM_STEP=0\.15;/);
const make=()=>({style:{},children:[],setAttribute(){},appendChild(el){this.children.push(el);},set innerHTML(_){this.children=[];}});
const group=make(),svg={querySelector:()=>group},vehicle=make(),zone={clientWidth:1000,clientHeight:600},inner=make();
const ctx={WORLD_W:11000,GRID_COLS:1000,REALM_H_PX:6000,worldZoom:0,Date:{now:()=>1000},
  document:{getElementById:id=>({wzone:zone,wzoneInner:inner,marchSvg:svg,marchVeh:vehicle})[id],createElement:make,createElementNS:make},
  myCastlePos:()=>({x:10,y:10}),isAssetRef:()=>false,AIRSHIP_SHEET:'',AIRSHIP_IMG:'/airship.webp',
  ewT:(key,{t})=>key+' '+t,activeMarches:()=>[
    {fx:10.3,fy:10,dir:'out',ctype:'attack',depart:0,arrive:223000,out:223000,home:446000},
    {fx:10.4,fy:10,dir:'in',ctype:'attack',depart:0,arrive:61000,out:61000,home:122000},
    {fx:10.8,fy:10,dir:'out',ctype:'mine',depart:0,reachAt:900,arrive:16000,out:900,home:16900},
    {fx:11,fy:10,dir:'out',ctype:'defend',stationed:true}],
  worldVisualMarchRows:rows=>rows
};
vm.createContext(ctx);
vm.runInContext((constants?.[0]||'const WM_MAX_SQ_PX=57;')+get('function worldZoomBounds(','function applyWorldZoom(')+get('function fmtDur(','\n')+get('const MARCH_SHIP=','/* ============================== WORLD MINES'),ctx);
const max=ctx.worldZoomBounds(zone).max;
ctx.worldZoom=max-0.45;ctx.drawMarches();
assert.equal(vehicle.children.filter(el=>el.className==='marchShipWrap').length,3,'ship markers still draw below the threshold');
assert(!vehicle.children.some(el=>el.className?.startsWith('marchTimer')),'countdowns are hidden below the three closest zoom levels');
assert(constants,'timer threshold and zoom buttons use one step size');
for(const offset of [0,0.15,0.30]){
  ctx.worldZoom=max-offset;ctx.drawMarches();
  const labels=vehicle.children.filter(el=>el.className?.startsWith('marchTimer'));
  assert.deepEqual(labels.map(el=>el.textContent),['3:42','1:00','mine.mining_t 0:15']);
  assert.match(labels[0].style.cssText,/translateY\([0-9.]+px\)/);
}
assert(!ctx.wmShowMarchTimers(zone,max-0.30001));
assert(ctx.wmShowMarchTimers(zone,max-0.29999));
ctx.worldZoom=max;ctx.Date.now=()=>2000;ctx.drawMarches();
assert(vehicle.children.some(el=>el.className==='marchTimer'&&el.textContent==='3:41'));
console.log('World Map march countdowns tick under ships only at the three closest zoom levels');
