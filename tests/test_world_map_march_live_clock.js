'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_CLOCK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function openMarchInfo(){'),end=page.indexOf('\n}',start);
assert(start>=0&&end>start);
let now=1000,tick,cleared=false;
const trip={id:'m1',dir:'out',ctype:'mine',tName:'Mine',reachAt:2000,arrive:4000,home:5000};
const enemy={id:'enemy',dir:'in',ctype:'attack',tName:'Enemy',arrive:5000,home:6000};
const button={disabled:false,hidden:false,dataset:{retreat:'m1'}};
const makeClock=(index,btn)=>({dataset:{marchClock:String(index)},textContent:'initial',parentElement:{querySelector:()=>btn}});
const clocks=[makeClock(0,null),makeClock(1,button)];
const body={innerHTML:'',querySelectorAll:q=>q==='[data-retreat]'?[button]:q==='[data-march-clock]'?clocks:[]};
const ov={isConnected:true};
const ctx={
  Date:{now:()=>now},activeMarches:()=>[trip,enemy],modalShell:()=>({body,ov}),
  ewT:(key,v={})=>key+'['+(v.t??v.name??'')+']',fmtDur:x=>x,iconize:x=>x,escapeHTML:x=>x,uiIcon:()=>'',shieldActive:()=>false,drawServerMarchInfo(){},
  setInterval(fn,delay){assert.equal(delay,1000);tick=fn;return 17;},
  clearInterval(id){assert.equal(id,17);cleared=true;}
};
vm.createContext(ctx);vm.runInContext(page.slice(start,end+2),ctx);ctx.openMarchInfo();
assert.match(body.innerHTML,/data-march-clock="1"/);
button.disabled=true;
now=3000;tick();
assert.equal(clocks[0].textContent,'march.eta[2000]');
assert.equal(clocks[1].textContent,'mine.mining_t[1000]');
assert(button.disabled&&!button.hidden,'the existing in-flight button is not replaced or re-enabled');
now=4500;tick();
assert.equal(clocks[1].textContent,'march.returning[500]');
assert(button.hidden,'outdated Retreat control vanishes once the party returns');
ov.isConnected=false;tick();assert(cleared);
console.log('World Map Marches countdowns update while the panel is open and stop on close');
