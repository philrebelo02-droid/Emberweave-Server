'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
function part(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
const keys=['a','b','c','d','e'], reads=[], sends=[], rendered=[];
let overlay;
function makeOverlay(){return {
  isConnected:true,style:{},controls:new Map(),remove(){this.isConnected=false;},
  querySelector(k){if(!this.controls.has(k)) this.controls.set(k,{style:{},scrollTop:0});return this.controls.get(k);},
  querySelectorAll(k){
    let prefix;
    if(k==='[data-rsp-slot]')prefix='simple-slot';
    if(k==='.mc-hero')prefix='simple-hero';
    if(k==='.apTray .apS')prefix='attack-slot';
    if(k==='.apGrid .apT')prefix='attack-hero';
    if(!prefix) return [];
    return keys.map(x=>Object.assign(this.querySelector(prefix+x),{dataset:{k:x,rspSlot:x}}));
  }
};}
const ctx=vm.createContext({
  document:{getElementById:()=>null,createElement:makeOverlay,body:{appendChild:o=>{overlay=o;}}},
  window:{innerWidth:1300,innerHeight:800,addEventListener(){},removeEventListener(){}},
  G:{team:keys,unlocked:Object.fromEntries(keys.map(k=>[k,true]))},
  HERO_KEYS:keys,HERO_TYPES:{},ROSTER_CLASSES:['All'],ROSTER_CLASS_IC:{},rosterClassF:'All',
  apCss(){},committedHeroes:()=>new Set(),wallOrderedSquad:()=>['e','d'],activeMarches:()=>[],
  worldHeroHp:()=>new Promise(resolve=>reads.push(resolve)),
  ewT:k=>k,uiIcon:()=>'',statusIcon:()=>'',escapeHTML:s=>s,rosterClassName:x=>x,heroIcon:()=>'',heroLevel:()=>1,
  gridDist:()=>1,fmtDur:()=>'',marchOutMs:()=>1,marchPower:()=>1,myHeroPower:()=>1,pickerHpLine:()=>'',
  rsPickerHTML(_heroes,sel){rendered.push([...sel]);return '';},
  startMarch(kind,city,sel){sends.push({kind,id:city.id,sel:[...sel]});}
});
vm.runInContext(part('function rsPickerWire(','function openMineSelect(')+part('function openAttackPrep(','// simple text-input modal'),ctx);
const tick=()=>new Promise(setImmediate);
const city={id:'target',name:'Keep',x:20,y:10};
const tray=()=>[...overlay.innerHTML.matchAll(/class="apS" data-k="([^"]+)"/g)].map(m=>m[1]);
(async()=>{
  ctx.openMarchSelect('garrison',city);
  overlay.querySelector('simple-slota').onclick();
  overlay.querySelector('simple-herob').onclick();
  reads[0]({c:0});
  await tick();
  assert.deepEqual(rendered.at(-1),['d','e'],'garrison/defend must not recruit removed heroes after HP returns');
  overlay.querySelector('#mcGo').onclick();
  assert.deepEqual(sends.at(-1),{kind:'garrison',id:'target',sel:['d','e']});
  ctx.openAttackPrep('group',city,['a','b','c','d']);
  assert.deepEqual(tray(),['a','b','c','d']);
  overlay.querySelector('attack-slota').onclick();
  overlay.querySelector('attack-heroe').onclick();
  reads[1]({b:0});
  await tick();
  assert.deepEqual(tray(),['c','d','e'],'group attack keeps its edited line while removing a fallen hero');
  overlay.querySelector('#apGo').onclick();
  assert.deepEqual(sends.at(-1),{kind:'group',id:'target',sel:['c','d','e']});
  ctx.openAttackPrep('attack',city);
  overlay.querySelector('#apPreset').onclick();
  reads[2]({d:0});
  await tick();
  assert.deepEqual(tray(),['e'],'explicit Preset is not overwritten by the initial lineup');
  console.log('March and group-attack pickers preserve player lineup and explicit Preset after the HP read');
})().catch(e=>{console.error(e);process.exitCode=1;});
