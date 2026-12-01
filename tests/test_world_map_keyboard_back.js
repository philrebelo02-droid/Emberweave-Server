'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_BACK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const begin=page.indexOf('function kbBackTarget(){');
const end=page.indexOf('const KB={ steps:0 };',begin);
assert(begin>=0&&end>begin);
let overlay=null,chat=null,menu=null,tele=null,teleMode=false;
const actions=[];
const ctx={
  state:'world',_popout:null,
  kbOverlays:()=>overlay?[{t:{el:overlay}}]:[],
  kbVisible:el=>Boolean(el&&el.visible!==false),
  closeCityMenu(){actions.push('menu');menu=null;},
  show(name){actions.push(name);ctx.state=name;},
  get cityMenuEl(){return menu;},
  get _teleMode(){return teleMode;},
  document:{getElementById:id=>({
    chatWidget:chat?{style:{display:'block'},classList:{contains:()=>false}}:null,
    cwToggle:chat,wbTele:tele,world:{querySelectorAll:()=>[]}
  })[id]}
};
vm.createContext(ctx);
vm.runInContext(page.slice(begin,end),ctx);
menu={isConnected:true};
teleMode=true;
tele={click(){actions.push('tele');teleMode=false;}};
overlay={click(){actions.push('overlay');overlay=null;}};
chat={click(){actions.push('chat');chat=null;}};
for(const next of ['overlay','chat','menu','tele']){
  ctx.kbStep();
  assert.equal(actions.at(-1),next);
  assert.equal(ctx.state,'world');
}
ctx.kbStep();
assert.equal(ctx.state,'home');
assert.deepEqual(actions,['overlay','chat','menu','tele','home']);
ctx.state='world';
menu={isConnected:false};
ctx.kbStep();
assert.equal(ctx.state,'home','an old disconnected menu does not consume Backspace');
console.log('World Map keyboard back dismisses one layer at a time');
