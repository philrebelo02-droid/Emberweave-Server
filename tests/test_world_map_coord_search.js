'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_COORD_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const begin=page.indexOf('function openCoordSearch(){');
const end=page.indexOf('function raidCity(',begin);
assert(begin>=0&&end>begin);
const actions=[];
const field=value=>({
  value,style:{},attributes:{},events:{},
  get valueAsNumber(){return this.value===''?NaN:Number(this.value);},
  setAttribute(key,value){this.attributes[key]=value;},
  getAttribute(key){return this.attributes[key];},
  focus(){this.focused=true;},
  addEventListener(key,fn){this.events[key]=fn;}
});
const x=field('500'),y=field('310'),go={},cancel={},range={style:{}};
const els={'#csX':x,'#csY':y,'#csGo':go,'#csCancel':cancel,'#csRange':range};
const ov={style:{},querySelector:id=>els[id],querySelectorAll:()=>[x,y],addEventListener(){},remove(){actions.push('close');}};
const ctx={
  GRID_COLS:1000,GRID_ROWS:596,closeCityMenu(){},viewCenterCoord:()=>({cx:500,cy:310}),
  ewT:key=>key,uiIcon:()=>'',document:{createElement:()=>ov,body:{appendChild(){}}},
  centerOnCoord:(x,y)=>actions.push(['center',x,y]),dropCoordPin:(x,y)=>actions.push(['pin',x,y])
};
vm.createContext(ctx);
vm.runInContext(page.slice(begin,end),ctx);
ctx.openCoordSearch();
for(const [badX,badY] of [['','310'],['1.9','310'],['-1','310'],['1000','310'],['500','596']]){
  x.value=badX;y.value=badY;go.onclick();
  assert.deepEqual(actions,[],'an invalid coordinate neither closes nor moves the map');
}
assert.equal(y.attributes['aria-invalid'],'true');
assert(y.focused);
y.value='595';
y.events.input();
assert.equal(y.attributes['aria-invalid'],'false');
assert.equal(range.style.color,'');
x.value='0';
let prevented=false;
y.events.keydown({key:'Enter',preventDefault(){prevented=true;}});
assert(prevented);
assert.deepEqual(actions,['close',['center',0,595],['pin',0,595]]);
console.log('World Map coordinate search accepts only exact grid cells');
