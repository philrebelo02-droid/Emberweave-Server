'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('function rsPickerWire('), end=html.indexOf('// send a squad to mine:',start);
assert(start>=0&&end>start);
const keys=['a','b','c','d','e','f'], picks=[], sends=[], reads=[];
let overlay;
function makeOverlay(){return {
  style:{},isConnected:true,buttons:{},remove(){this.isConnected=false;},
  querySelector(k){return this.buttons[k]||(this.buttons[k]={});},
  querySelectorAll(k){
    if(k==='[data-rsp-slot]')return keys.map(x=>this.buttons['slot'+x]||(this.buttons['slot'+x]={dataset:{rspSlot:x}}));
    if(k==='.mc-hero')return keys.map(x=>this.buttons['hero'+x]||(this.buttons['hero'+x]={dataset:{k:x}}));
    return [];
  }
};}
const ctx=vm.createContext({
  document:{createElement:makeOverlay,body:{appendChild:x=>{overlay=x;}}},
  G:{team:keys,unlocked:Object.fromEntries(keys.map(k=>[k,true]))},HERO_KEYS:keys,
  mineReqPower:()=>1,mineReqLevel:()=>1,mineOddsHint:()=>'even',mineOddsText:()=>'',committedHeroes:()=>new Set(),wallAutoPick:f=>keys.filter(f).slice(0,5),
  marchGatePower:k=>k.length,heroLevel:()=>1,myHeroPower:()=>1,
  worldHeroHp:()=>new Promise(resolve=>reads.push(resolve)),
  uiIcon:()=>'',statusIcon:()=>'',ewT:k=>k,escapeHTML:s=>s,mineLabel:m=>m.id,
  mnResColor:()=>'',resIconHtml:()=>'',mineYieldShown:()=>1,mnResName:()=>'',pickerHpLine:()=>'',
  rsPickerHTML(_heroes,sel){picks.push([...sel]);return '';},
  startMine(m,sel){sends.push({id:m.id,sel:[...sel]});}
});
vm.runInContext(html.slice(start,end),ctx);
const tick=()=>new Promise(setImmediate);
(async()=>{
  ctx.openMineSelect({id:'ore',level:1});
  assert.deepEqual(picks.at(-1),['a','b','c','d','e']);
  overlay.buttons.slota.onclick();
  overlay.buttons.herob.onclick();
  assert.deepEqual(picks.at(-1),['c','d','e']);
  reads[0]({c:0});
  await tick();
  assert.deepEqual(picks.at(-1),['d','e'],'the health reply must not re-add intentionally removed heroes');
  overlay.buttons['#mcGo'].onclick();
  assert.deepEqual(sends,[{id:'ore',sel:['d','e']}]);
  ctx.openMineSelect({id:'untouched',level:1});
  reads[1]({a:0});
  await tick();
  assert.deepEqual(picks.at(-1),['b','c','d','e','f'],'untouched presets still replace a fallen hero in order');
  ctx.openMineSelect({id:'dismissed',level:1});
  overlay.buttons['#mcX'].onclick();
  const num=picks.length;
  reads[2]({a:0});
  await tick();
  assert.equal(picks.length,num,'a closed picker is not redrawn');
  console.log('Mine dispatch preserves deliberate squad picks when health finishes loading');
})().catch(e=>{console.error(e);process.exitCode=1;});
