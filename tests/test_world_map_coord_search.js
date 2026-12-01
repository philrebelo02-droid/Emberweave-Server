'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_COORD_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const begin=page.indexOf('function openCoordSearch(');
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
const x=field('500'),y=field('310'),go={focus(){this.focused=true;}},cancel={},range={style:{}};
const els={'#csX':x,'#csY':y,'#csGo':go,'#csCancel':cancel,'#csRange':range};
let appended=false,opens=0;
const ov={style:{},events:{},querySelector:id=>els[id],querySelectorAll:()=>[x,y],
  addEventListener(k,fn){this.events[k]=fn;},remove(){appended=false;actions.push('close');}};
const ctx={
  GRID_COLS:1000,GRID_ROWS:596,closeCityMenu(){},viewCenterCoord:()=>({cx:500,cy:310}),
  ewT:key=>key,uiIcon:()=>'',document:{getElementById:id=>id===ov.id&&appended?ov:null,createElement:()=>ov,body:{appendChild(){appended=true;opens++;}}},
  centerOnCoord:(x,y)=>actions.push(['center',x,y]),dropCoordPin:(x,y)=>actions.push(['pin',x,y])
};
vm.createContext(ctx);
vm.runInContext(page.slice(begin,end),ctx);
const opener={isConnected:true,focus(){this.focused=true;}};
ctx.openCoordSearch({detail:0,currentTarget:opener});
assert(x.focused,'keyboard launch puts focus on X');
ctx.openCoordSearch({detail:0,currentTarget:opener});
assert.equal(opens,1,'pressing the launcher again does not stack a second dialog');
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
assert(opener.focused);
actions.length=0;
ctx.openCoordSearch({detail:0,currentTarget:opener});
let consumed=false;
ov.events.keydown({key:'Tab',target:x,shiftKey:true,preventDefault(){consumed=true;}});
assert(consumed&&go.focused,'Shift-Tab wraps to Go');
consumed=false;
ov.events.keydown({key:'Escape',target:x,isComposing:true,preventDefault(){assert.fail('native composition should handle Escape');}});
assert.deepEqual(actions,[]);
ov.events.keydown({key:'Escape',target:x,preventDefault(){consumed=true;},stopPropagation(){}});
assert(consumed&&opener.focused);
assert.deepEqual(actions,['close'],'Escape in a coordinate field closes only the coordinate dialog');
actions.length=0; consumed=false;
ctx.openCoordSearch({detail:0,currentTarget:opener});
ov.events.keydown({key:'Escape',target:cancel,preventDefault(){consumed=true;},stopPropagation(){}});
assert(consumed);
assert.deepEqual(actions,['close'],'Escape from Cancel honors the same modal boundary');
console.log('World Map coordinate search accepts exact grid cells and supports keyboard navigation');
