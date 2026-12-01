'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.SETTINGS_TABS_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const start=page.indexOf('function settingsTabButtons('),end=page.indexOf('function renderSettings()',start);
assert(start>=0&&end>start,'Settings tabs need native keyboard controls');
const items=[['general','General'],['account','Account'],['support','Support'],['dev','Dev']];
const tabs=items.map(([k])=>({dataset:{settab:k},attrs:{},setAttribute(k,v){this.attrs[k]=v;},
  classList:{toggle(){}},focus(o){assert.equal(o.preventScroll,true);active=this;}}));
const panes=items.map(([k])=>({dataset:{pane:k},classList:{toggle(name,on){assert.equal(name,'on');panesOn[k]=on;}}}));
const root={querySelectorAll:s=>s==='[data-settab]'?tabs:panes}, sc={scrollTop:100};
const panesOn={},stored={};
let active=null, dev=0,fit=0;
const ctx=vm.createContext({
  setTab:'general',localStorage:{setItem(k,v){stored[k]=v;}},
  document:{getElementById:id=>id==='settings'?sc:null},setFitTabs(b){assert.equal(b,root);fit++;},
  devPanelOpen(){dev++;}
});
vm.runInContext(page.slice(start,end),ctx);
const html=ctx.settingsTabButtons(items,'general');
assert.equal([...html.matchAll(/<button type="button"[^>]+role="tab"/g)].length,4);
assert.match(html,/aria-controls="settings-pane-general" aria-selected="true" tabindex="0"/);
assert.equal([...html.matchAll(/tabindex="0"/g)].length,1);
assert.match(page,/id="settings-pane-\$\{k\}" role="tabpanel" aria-labelledby="settings-tab-\$\{k\}"/);
ctx.settingsWireTabs(root,'general');
const keys=(el,key,extra={})=>{
  let prevented=false;
  el.onkeydown({key,...extra,preventDefault(){prevented=true;}});
  return prevented;
};
assert.equal(active,tabs[0]);
assert(keys(tabs[0],'ArrowRight')); assert.equal(active,tabs[1]);
assert.equal(ctx.setTab,'general','arrow moves focus without opening or saving a panel');
assert.equal(tabs[0].tabIndex,-1); assert.equal(tabs[1].tabIndex,0);
assert(keys(tabs[1],'End')); assert.equal(active,tabs[3]); assert.equal(dev,0);
assert(keys(tabs[3],'ArrowRight')); assert.equal(active,tabs[0]);
assert(!keys(tabs[0],'ArrowRight',{altKey:true})); assert.equal(active,tabs[0]);
assert(keys(tabs[0],'ArrowLeft')); assert.equal(active,tabs[3]);
tabs[3].onclick(); // the native tab receives clicks from Enter and Space too
assert.equal(ctx.setTab,'dev'); assert.equal(dev,1); assert.equal(fit,1);
assert.equal(stored.ew_set_tab,'dev'); assert.equal(sc.scrollTop,0);
assert.equal(tabs[3].attrs['aria-selected'],'true');
assert.deepEqual(panesOn,{general:false,account:false,support:false,dev:true});
console.log('Settings tabs preserve device preference and support native selection and arrow-key focus');
