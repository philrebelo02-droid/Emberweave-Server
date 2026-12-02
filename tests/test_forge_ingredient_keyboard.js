'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.FORGE_PICK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const a=page.indexOf('function forgeCraftPick('),b=page.indexOf('/* v998 (Pool+Forge audit #19)',a);
assert(a>=0&&b>a);
const doc={activeElement:null}, controls={}, msgs=[], posts=[];
let rows=[], html='', closed=0;
const shell={close(){closed++;},body:{
  set innerHTML(s){
    html=s;
    rows=[...s.matchAll(/<button type="button" data-fcp="([^"]+)" aria-pressed="([^"]+)"/g)].map((m)=>({
      dataset:{fcp:m[1]},pressed:m[2],focus(options){assert.equal(options.preventScroll,true);doc.activeElement=this;}
    }));
    controls.go={};controls.cancel={};
  },
  querySelectorAll:s=>s==='[data-fcp]'?rows:[],
  querySelector:s=>s==='#fcpGo'?controls.go:controls.cancel
}};
const entries={helm:{id:'helm',qi:1,name:'Helm'},bronze:{quality:'brown',name:'Ingredient'},silver:{quality:'silver',name:'Not eligible'}};
const ctx=vm.createContext({FORGE:{cat:{meta:{qualities:['brown','silver']}},st:{items:{
  a:{d:'bronze'},b:{d:'bronze'},c:{d:'bronze',temper:1},bound:{d:'bronze',bound:true},worn:{d:'bronze'},wrong:{d:'silver'}
}}},FORGE_QCOLOR:{},forgeDef:k=>entries[k],forgeEquippedBy:id=>id==='worn',gearQualityLabel:k=>k,
  escapeHTML:k=>k,langDesc:k=>k,uiIcon:k=>k,t:k=>k,document:doc,modalShell:()=>shell,
  wireTap(el,fn){el.onclick=fn;},bannerMsg:s=>msgs.push(s),forgePost(p,body){posts.push({p,body});}});
vm.runInContext(page.slice(a,b),ctx);
ctx.forgeCraftPick('helm');
const chosen=()=>rows.filter(x=>x.pressed==='true').map(x=>x.dataset.fcp);
assert.equal(rows.length,3,'all eligible ingredients must be native keyboard controls');
assert.deepEqual(chosen(),['a','b']);
assert.match(html,/forge.destroy_warn/);
doc.activeElement=rows[2];rows[2].onclick();
assert.equal(doc.activeElement,rows[2],'focus stays on the same redrawn ingredient');
assert.deepEqual(chosen(),['b','c'],'the replacement rule is unchanged');
rows[1].onclick();controls.go.onclick();
assert.deepEqual(msgs,['forge.pick_two']);
assert.equal(posts.length,0);
rows[0].onclick();controls.go.onclick();
assert.equal(posts.length,1);assert.equal(posts[0].p,'/craft');
assert.deepEqual([...posts[0].body.ingredients],['c','a']);
assert.equal(closed,1);
console.log('Forge ingredient picker is keyboard-operable with the same eligibility and confirmation rules');
