'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const h=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const clip=(a,b)=>{const i=h.indexOf(a),j=h.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return h.slice(i,j);};
class Node{
  constructor(tag){this.tag=tag;this.isConnected=true;this.nodes={};this.style={};this.dataset={};this.scrollTop=0;}
  set innerHTML(markup){this.markup=markup;this.nodes={};for(const m of markup.matchAll(/id="([^"]+)"/g))this.nodes[m[1]]=new Node('div');
    this.tiles=markup.includes('test-tiles')?[Object.assign(new Node('button'),{dataset:{k:'vireo'}})]:[];}
  querySelector(q){return this.nodes[q.slice(1)]||null;}
  querySelectorAll(q){return q==='.mc-hero'?this.tiles||[]:[];}
  append(){} after(){} remove(){this.isConnected=false;}
}
let hpDone,overlay;
const clicks=[];
const c={
  document:{createElement:t=>new Node(t),body:{appendChild:n=>{overlay=n;}}},
  committedHeroes:()=>new Set(),wallAutoPick:f=>['vael'].filter(f),HERO_KEYS:['vael','vireo'],G:{unlocked:{vael:true,vireo:true},team:['vael']},
  rallyIdentity:()=>1,ewT:(k,p)=>k+(p?.t||''),escapeHTML:s=>s,siegeSiteDisplayName:s=>s,uiIcon:()=>'',statusIcon:()=>'',gridDist:()=>1,
  fmtDur:ms=>String(ms),marchOutMs:()=>300,rsPickerHTML:()=>'<div class="test-tiles"></div>',rsPickerWire:()=>{},
  myHeroPower:()=>40,marchPower:()=>40,worldHeroHp:()=>new Promise(r=>{hpDone=r;}),
  pickerHpLine:()=>'',rallyPost:async(...p)=>{clicks.push(p);return true;},openRallyPanel:()=>{},
  startMarch:()=>{throw Error('wrong march path');}
};
vm.createContext(c);
vm.runInContext(clip('function openMarchSelect(','// simple text-input modal'),c);
(async()=>{
  c.openMarchSelect('rally-join',{id:'city',name:'Test',siteId:'city',x:10,y:20,rallyId:'r',rallyTravel:600});
  const close=overlay.querySelector('#mcX'),go=overlay.querySelector('#mcGo');
  const list=overlay.querySelector('#mcRoster');
  hpDone({vael:100,vireo:100});
  await new Promise(r=>setImmediate(r));
  assert.equal(overlay.querySelector('#mcGo'),go,'refresh must keep the actual Join button attached');
  assert.equal(overlay.querySelector('#mcX'),close);
  assert.ok(list,'roster scroll must be separate from the action header');
  assert.match(h,/.mc-roster{[^}]*overflow:auto/);
  assert.ok(overlay.querySelector('#mcSummary').markup.includes('>600</b>'),'uses the server-authoritative rally ETA');
  list.scrollTop=37;
  list.querySelectorAll('.mc-hero')[0].onclick();
  assert.equal(overlay.querySelector('#mcGo'),go,'selection must keep the same Join button');
  assert.equal(list.scrollTop,37);
  await go.onclick({currentTarget:go});
  assert.deepEqual(JSON.parse(JSON.stringify(clicks.map(args=>args.slice(0,3)))),[['join',{rallyId:'r',heroIds:['vael','vireo']},1]]);
  const banners=[];
  Object.assign(c,{crypto:{randomUUID:()=> 'id'},api:async()=>({ok:false,code:'guild'}),bannerMsg:msg=>banners.push(msg)});
  vm.runInContext(clip('const _rallyRequestIds=', 'function openRallyPicker('),c);
  c.openMarchSelect('rally-join',{id:'city',name:'Test',siteId:'city',x:10,y:20,rallyId:'closed'});
  const current=overlay,submit=current.querySelector('#mcGo');
  await submit.onclick();
  assert.equal(current.isConnected,true,'a refusal must preserve retry and selection');
  assert.equal(current.querySelector('#mcGo'),submit,'refusal must keep the same submit node');
  assert.equal(submit.disabled,false,'retry enabled after a refusal');
  const notice=current.querySelector('#mcNotice');
  assert.ok(notice,'the refusal needs a notice inside the frontmost picker');
  assert.equal(notice.textContent,'rally.guild','the localized error must survive roster render');
  assert.deepEqual(banners,[],'picker errors must not use a background banner');
  hpDone({vael:100,vireo:100});
  await new Promise(r=>setImmediate(r));
  assert.equal(notice.textContent,'rally.guild','late HP refresh must not clear the error');
  await c.rallyPost('leave',{rallyId:'closed'},1);
  assert.deepEqual(banners,['rally.guild'],'non-picker actions still use their original banner');
  const panel=clip('function openAttackPrep(','function openMarchSelect(');
  assert.doesNotMatch(panel,/fmtDur\(rally\?/,'ordinary attack panel cannot read the picker-only rally variable');
  console.log('March action buttons survive asynchronous HP updates and roster edits, and the Join posts once.');
})().catch(e=>{console.error(e);process.exitCode=1;});
