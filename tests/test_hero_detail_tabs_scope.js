'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const render=html.slice(html.indexOf('function renderHeroDetail(){'));
assert.match(render,/body\.contains\(focused\).*focused\.dataset\.tab/,'capture the focused tab before replacing its node');
assert.match(render,/aria-pressed="\$\{heroTab===id\}"/,'announce the selected native button');
assert.match(render,/heroDetailWireTabs\(body,key,focusTab\)/,'restore focus after drawing');
const start=html.indexOf('function heroDetailWireTabs(');
const code=html.slice(start,html.indexOf('function renderHeroDetail(){',start));
const calls=[];
const frames=[];
let active=true;
let short=false;
let tabs=[];
const content={style:{},ewGameRect:()=>({height:140})};
const host={
  scrollTop:0,
  classList:{contains:k=>k==='active'?active:short},
  querySelector:()=>({ewGameRect:()=>({bottom:48,height:25})}),
  ewGameRect:()=>({top:0,bottom:400})
};
const body={
  querySelectorAll:()=>tabs,
  querySelector(sel){return sel==='.hd-tabcontent'?content:tabs.find(b=>sel.includes('"'+b.dataset.tab+'"'));}
};
const ctx=vm.createContext({
  detailHero:'Vael',heroTab:'stats',
  document:{getElementById:()=>host},
  requestAnimationFrame:fn=>frames.push(fn),
  renderHeroDetail(){ mount(focused); }
});
vm.runInContext(code,ctx);
let focused='';
function mount(oldFocus){
  tabs.forEach(b=>{b.isConnected=false;});
  tabs=['stats','skills','lore'].map(tab=>({
    dataset:{tab},isConnected:true,parentElement:{ewGameRect:()=>({height:32})},
    ewGameRect:()=>({top:80}),
    focus:options=>{calls.push([tab,options.preventScroll]);}
  }));
  ctx.heroDetailWireTabs(body,ctx.detailHero,oldFocus);
}
mount('');
assert.deepEqual(calls,[],'never steal focus from outside the tab bar');
focused='skills';
tabs[1].onclick();
assert.deepEqual(calls,[['skills',true]],'keyboard focus stays on the replacement button without browser scroll');
assert.equal(host.scrollTop,30);
assert.equal(content.style.minHeight,'310px');
const earlier=frames.shift();
focused='lore';
tabs[2].onclick();
assert.equal(host.scrollTop,60);
earlier();
assert.equal(host.scrollTop,60,'RAF from an earlier tab must not move the new tab');
frames.shift()();
assert.equal(host.scrollTop,90,'the current tab can finish aligning after layout');
tabs[1].onclick();
const oldHero=frames.shift();
ctx.detailHero='Orryn';
oldHero();
assert.equal(host.scrollTop,120,'RAF from another hero must not adjust scroll');
mount('');
tabs[2].onclick();
const closed=frames.shift();
active=false;
closed();
assert.equal(host.scrollTop,150,'a closed panel is untouched');
active=true;
short=true;
tabs[0].onclick();
frames.shift()();
assert.equal(host.scrollTop,150,'short Talents layout keeps its existing behavior');
console.log('Hero Detail focus and deferred tab alignment pass');
