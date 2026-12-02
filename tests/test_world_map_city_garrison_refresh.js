'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('async function openSiegePanel('), end=html.indexOf('function openWorldTreeMenu(',start);
assert(start>=0&&end>start);
let active=null, overlay=null;
const requests=[], recalled=[];
function element(id=''){
  const descendants=new Map();
  const e={id,style:{},dataset:{},children:[],isConnected:true,disabled:false,
    addEventListener(){},setAttribute(){},
    appendChild(n){this.children.push(n);},remove(){this.detach();},detach(){this.isConnected=false;for(const n of [...this.children,...descendants.values()]) n.detach();},
    focus(opts){assert.equal(opts.preventScroll,true);active=this;},
    contains(n){return !!n&&(this===n||this.children.some(c=>c.contains(n))||[...descendants.values()].some(c=>c.contains(n)));},
    querySelector(s){if(!descendants.has(s))descendants.set(s,element(s.slice(1)));return descendants.get(s);},
    querySelectorAll(s){return s==='[data-return]'?this.children.flatMap(r=>r.children).filter(b=>b.dataset.return):[];}
  };
  Object.defineProperty(e,'innerHTML',{get(){return this._html||'';},set(v){this._html=v;for(const n of [...this.children,...descendants.values()]) n.detach();this.children=[];descendants.clear();}});
  return e;
}
const site={id:'city-test',kind:'city',name:'Hollin',guardLevel:10};
const holder=(owner,garrison)=>({name:owner,type:'guild',owner,garrison});
const line=(marchId)=>({marchId,name:marchId,heroIds:[],mine:true,power:20});
const siege={myId:'player',holder:holder('mine',[line('before')])};
const ctx=vm.createContext({
  siegeApi:()=>({byId:()=>site,holderOf:s=>s.holder,isCapital:()=>false,distance:()=>1,ownedBy:h=>h.owner==='mine',garrisonLabel:(_s,h)=>h.garrison.length,refusal:()=>null,garrisonRefusal:()=>null}),
  siegeRefresh:()=>new Promise(resolve=>requests.push(resolve)),
  document:{get activeElement(){return active;},querySelectorAll:()=>[],createElement:()=>element(),body:{appendChild:o=>{overlay=o;}}},
  _siegeState:siege,ACC:{token:'token',id:'player'},LANG:{cur:'en'},HERO_TYPES:{},
  siegeViewerGuild:()=>null,closeCityMenu(){},myCastlePos:()=>({}),siegeArmiesFree:()=>true,siegeProtectionText:()=>'',
  ewT:k=>k,t:k=>k,siegeSiteDisplayName:n=>n,uiIcon:()=>'',statusIcon:()=>'',fmtDur:()=>'',bannerMsg(){},
  recallServerCity:async id=>{recalled.push(id);return true;}
});
vm.runInContext(html.slice(start,end),ctx);
const listed=()=>overlay.querySelector('#sgList').children.map(r=>r.dataset.marchId).filter(Boolean);
const tick=()=>new Promise(setImmediate);
(async()=>{
  const open=ctx.openSiegePanel('city-test');
  const view=overlay.querySelector('#spView');
  view.focus({preventScroll:true});
  view.onclick();
  assert.equal(active,overlay.querySelector('#sgBack'),'opening Garrison from its card moves focus to Back');
  active.onclick();
  assert.equal(active,overlay.querySelector('#spView'),'Back restores focus to View Garrison on the siege card');
  active.onclick();
  assert.deepEqual(listed(),['before']);
  overlay.querySelector('#sgBack').focus({preventScroll:true});
  siege.holder=holder('mine',[line('latest')]);
  requests[0]();
  await open;
  assert.deepEqual(listed(),['latest'],'the open garrison should redraw from the completed city refresh');
  assert.equal(active,overlay.querySelector('#sgBack'),'redraw keeps focus on Back');
  const b=overlay.querySelector('#sgList').querySelectorAll('[data-return]')[0];
  b.focus({preventScroll:true});
  const returning=b.onclick();
  await tick();
  assert.deepEqual(recalled,['latest']);
  overlay._refreshSiege();
  assert.equal(b.isConnected,false); assert.equal(active.dataset.return,'latest','refresh keeps the matching Return focused');
  siege.holder=holder('mine',[]);
  requests[1]();
  await returning;
  assert.deepEqual(listed(),[],'a confirmed return refreshes the current garrison even after its original row was replaced');
  assert.equal(active,overlay.querySelector('#sgBack'),'focus falls back to Back if the returned line is gone');
  siege.holder=holder('other',[line('not-ours')]);
  overlay._refreshSiege();
  assert.match(overlay.innerHTML,/id="spAttack"/,'losing city ownership returns to the city card');
  assert.equal(active,overlay.querySelector('#spClose'),'ownership change keeps focus on a safe action');
  console.log('City garrison shows refreshed lines, handles recall across repaints, and exits when ownership changes');
})().catch(e=>{console.error(e);process.exitCode=1;});
