'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_TIMER_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const get=(a,b)=>{const i=page.indexOf(a),j=page.indexOf(b,i);assert(i>=0&&j>i);return page.slice(i,j);};
const constants=page.match(/const WM_PIECE=0\.75, WM_CASTLE=1\.25, WM_MAX_SQ_PX=57\/WM_PIECE, WM_ZOOM_STEP=0\.15;/);
const rect=(left,top,right,bottom)=>({left,top,right,bottom,width:right-left,height:bottom-top});
const make=()=>({style:{},children:[],setAttribute(){},appendChild(el){el.parentElement=this;this.children.push(el);},
  remove(){this.parentElement.children=this.parentElement.children.filter(el=>el!==this);},
  getBoundingClientRect(){return this.className==='marchTimer'?rect(93,119,107,129):rect(90,90,110,113);},
  set innerHTML(_){this.children=[];}});
let markers=[];
const labels=()=>vehicle.children.flatMap(el=>[el,...el.children]).concat(mineLab.children).filter(el=>el.className?.startsWith('marchTimer'));
const group=make(),svg={querySelector:()=>group,getBoundingClientRect:()=>rect(0,0,400,200)},vehicle=make(),zone={clientWidth:1000,clientHeight:600},inner=make();
inner.querySelectorAll=sel=>/marchTimer/.test(sel)?[...mineLab.children]:/^\.wnode\.mine$/.test(sel)?mineNodes:markers;
/* v1536: the gathering clock is the first line of the worked mine's own label (.wlab) */
const mineLab=make(); mineLab.insertBefore=function(el){ el.parentElement=this; this.children=[el]; };
let mineNodes=[{style:{left:'10.8%',top:'10%'},querySelector:()=>mineLab}];
vehicle.getBoundingClientRect=()=>rect(20,10,420,210);
inner.querySelector=()=>null;   /* no group-attack pins; the mine is found by its square */
const ctx={WORLD_W:11000,GRID_COLS:1000,REALM_H_PX:6000,worldZoom:0,Date:{now:()=>1000},
  document:{getElementById:id=>({wzone:zone,wzoneInner:inner,marchSvg:svg,marchVeh:vehicle})[id],createElement:make,createElementNS:make},
  myCastlePos:()=>({x:10,y:10}),isAssetRef:()=>false,AIRSHIP_SHEET:'',AIRSHIP_IMG:'/assets/img/world-map/airship.webp',
  ewT:(key,{t})=>key+' '+t,activeMarches:()=>[
    {id:'east',fx:10.3,fy:10.2,dir:'out',ctype:'attack',depart:0,arrive:223000,out:223000,home:446000},
    {id:'west',fx:10.4,fy:10.2,dir:'in',ctype:'attack',depart:0,arrive:61000,out:61000,home:122000},
    {fx:10.8,fy:10,dir:'out',ctype:'mine',depart:0,reachAt:900,arrive:16000,out:900,home:16900},
    {fx:11,fy:10,dir:'out',ctype:'defend',stationed:true}],
  worldVisualMarchRows:rows=>rows,worldMarchCache:()=>null
};
vm.createContext(ctx);
vm.runInContext((constants?.[0]||'const WM_MAX_SQ_PX=57;')+get('function worldZoomBounds(','function applyWorldZoom(')+get('function fmtDur(','\n')+get('const MARCH_SHIP=','/* ============================== WORLD MINES'),ctx);
const max=ctx.worldZoomBounds(zone).max;
const projected=ctx.wmMarchOverlayPoint(rect(10,15,510,265),rect(5,5,405,205),30,40);
assert.deepEqual({...projected},{x:38.75,y:55},'nonuniform SVG viewport and HTML overlay share a screen-space anchor');
ctx.worldZoom=max-0.45;ctx.drawMarches();
assert.equal(vehicle.children.filter(el=>el.className==='marchShipWrap').length,3,'ship markers still draw below the threshold');
assert(!labels().length,'countdowns are hidden below the three closest zoom levels');
assert(constants,'timer threshold and zoom buttons use one step size');
for(const offset of [0,0.15,0.30]){
  ctx.worldZoom=max-offset;ctx.drawMarches();
  assert.deepEqual(labels().map(el=>el.textContent),['3:42','1:00','0:15'],'v1536 (Phil: "Just the timer is fine dont need to say mining")');
  assert.match(mineLab.children[0].style.cssText,/color:#ff3b3b;/,'v1536 (Phil: "Red or something"): the mining clock is red');
  const [timer]=labels(), [east,west]=vehicle.children;
  assert.equal(timer.parentElement,east);
  assert.match(east.style.cssText,/left:calc\(5\.00\d*% - 4\.95px\);top:calc\(5\.00\d*% - 4\.95px\)/);
  assert.equal(east.children[0].className,'marchShip','mount the animated propeller strip');
  const gap=Number(timer.style.cssText.match(/top:calc\(100% \+ ([0-9.]+)px\)/)[1])*ctx.worldZoom;
  assert(Math.abs(gap-6)<0.003,'six screen px below the wrapper bottom');
  assert.match(timer.style.cssText,/font-weight:400;.*letter-spacing:\.2px;.*text-shadow:0 0 1px #000,0 0 1px #000;/);
  assert.equal(east.children[0].style.transform,'translateY(-50%) scaleX(-1)');
  assert.equal(west.children[0].style.transform,'translateY(-50%)');
}
assert(!ctx.wmShowMarchTimers(zone,max-0.30001));
assert(ctx.wmShowMarchTimers(zone,max-0.29999));
ctx.worldZoom=max;ctx.Date.now=()=>2000;ctx.drawMarches();
assert(labels().some(el=>el.textContent==='3:41'));
const oldOverlay=vehicle.getBoundingClientRect;
vehicle.getBoundingClientRect=()=>rect(0,0,ctx.WORLD_W*ctx.worldZoom,100);
for(const [dpr,expected] of /* a square is 57/0.75 = 76 px at the closest zoom, so the ship is 68.4 px x dpr */ [[1,'detail-96'],[1.2,'detail-96'],[1.25,'detail-96'],[1.5,'detail-144'],[1.75,'detail-144'],[2,'detail-144'],[3,'detail-144']]){
  ctx.devicePixelRatio=dpr;ctx.drawMarches();
  const art=vehicle.children[0].children[0];
  assert.equal(art.style.backgroundImage,'url("/assets/img/world-map/airship-'+expected+'-spin.webp")','select a pre-sized strip for physical pixels');
  assert.match(art.style.filter,/^drop-shadow\(0 0 [0-9.]+px rgba\(0,0,0,\.55\)\)$/);
  assert.equal(art.style.animationDelay,'-880ms');
  assert.match(labels()[0].style.cssText,/color:#6ea8ff;/,'team color remains on the timer');
}
ctx.worldZoom=48/9.9;ctx.devicePixelRatio=1;   /* the zoom where the 9.9 px ship is 48 px wide */ ctx.drawMarches();
assert.equal(vehicle.children[0].children[0].style.backgroundImage,'url("/assets/img/world-map/airship-detail-48-spin.webp")');
for(const [size,width,height] of [['detail-48',48,36],['detail-64',64,48],['detail-96',96,72],['detail-144',144,107]]){
  const asset=fs.readFileSync(path.join(__dirname,'..','assets','img','world-map','airship-'+size+'-spin.webp'));
  assert.equal(asset.toString('ascii',8,16),'WEBPVP8L','each map sprite strip is a lossless WebP');
  assert.equal(asset[20],0x2f);
  const dimensionBits=asset.readUInt32LE(21);
  assert.equal((dimensionBits&0x3fff)+1,width*16);
  assert.equal(((dimensionBits>>14)&0x3fff)+1,height);
}
ctx.worldZoom=max;vehicle.getBoundingClientRect=oldOverlay;
ctx.drawMarches();
const frameA=vehicle.children[0].children[0];
assert.equal(frameA.style.animationDelay,'-880ms');
ctx.Date.now=()=>2070;ctx.drawMarches();
assert.notEqual(vehicle.children[0].children[0],frameA,'route repaint creates a new sprite node');
assert.equal(vehicle.children[0].children[0].style.animationDelay,'-950ms','new sprite continues the clock instead of resetting its propeller');
assert.match(page,/marchFly 1120ms steps\(16,jump-none\)/);
assert.match(page,/prefers-reduced-motion:reduce\)\{\.marchShip\{animation:none\}/);
assert.match(vehicle.children[0].children[0].style.filter,/^drop-shadow\(0 0 [0-9.]+px rgba\(0,0,0,\.55\)\)$/);
assert.equal(ctx.wmMarchFacing('east',-0.005),'scaleX(-1)','north/south keeps last horizontal heading');
assert.equal(ctx.wmMarchFacing('fresh',0),'none','new vertical march faces west');
markers=[{parentElement:{style:{left:'10%',top:'10%'}},getBoundingClientRect:()=>rect(92,117,108,126)}];
ctx.drawMarches();
assert(!labels().some(el=>el.textContent==='3:41'),'castle/mine label wins on overlap');
assert(vehicle.children[0].children[0].className==='marchShip','suppress only the clock, never the ship');
assert(labels().some(el=>el.className==='marchTimer mining'&&el.parentElement===mineLab),'gathering timer is in its own mine\'s label');
markers[0].getBoundingClientRect=()=>rect(92,150,108,160);
ctx.drawMarches();
assert(labels().some(el=>el.textContent==='3:41'),'nearby but non-overlapping marker does not hide clock');
ctx.wmSyncMarchClockZoom(inner,zone);
const atClosest=vehicle.children;
ctx.worldZoom=max-0.15;ctx.wmSyncMarchClockZoom(inner,zone);
assert.equal(vehicle.children,atClosest,'no extra redraw when staying on the same side of the threshold');
ctx.worldZoom=max-0.45;ctx.wmSyncMarchClockZoom(inner,zone);
assert(!labels().length,'crossing below the threshold hides all timers immediately');
assert(vehicle.children.some(el=>el.className==='marchShipWrap'),'zoom does not hide the ships');
ctx.worldZoom=max-0.30;ctx.wmSyncMarchClockZoom(inner,zone);
assert(labels().some(el=>el.textContent==='3:41'),'crossing back immediately restores the live timers');
console.log('World Map march countdowns tick under ships only at the three closest zoom levels');
