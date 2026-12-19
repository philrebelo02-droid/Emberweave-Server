'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('let wmBookmarkPick='), b=html.indexOf('function openCoordSearch',a);
assert(a>=0&&b>a,'bookmark modal must be implemented');
assert.match(html,/mapButton\('mapBookmarks'/); assert.match(html,/wmBookmarkTarget\(zone,e\),\{capture:true\}/);
const calls=[],positions=[]; let modal;
function element(){const els=new Map();return {children:[],style:{},isConnected:true,value:'',
  focus(){},setAttribute(){},addEventListener(){},querySelector(s){if(!els.has(s))els.set(s,element());return els.get(s);},
  appendChild(n){this.children.push(n);},append(...ns){this.children.push(...ns);},replaceChildren(){this.children=[];}};}
const ctx=vm.createContext({ACC:{token:'one'},state:'world',_teleMode:false,_wMoved:false,
  tapToWorldPct:()=>({x:1,y:2}),coordOf:()=>({cx:9,cy:8}),viewCenterCoord:()=>({cx:3,cy:4}),
  document:{getElementById:()=>element(),createElement:element},closeCityMenu(){},ewT:(k,args)=>k+JSON.stringify(args||{}),escapeHTML:x=>x,
  modalShell(){ const body=element(),ov=element(); return modal={body,ov,close(){body.isConnected=false;}}; },
  uid8:()=>String(calls.length),resultReplyLost:r=>!r||r.error==='offline',bannerMsg(){},wmNote(){},
  centerOnCoord:(...p)=>positions.push(['center',...p]),dropCoordPin:(...p)=>positions.push(['pin',...p]),
  api:(url,method,body)=>new Promise(resolve=>calls.push({url,method,body,resolve}))});
vm.runInContext(html.slice(a,b),ctx);
const q=id=>modal.body.querySelector('#wmBm'+id), tick=()=>new Promise(setImmediate), blank=()=>({ok:true,bookmarks:[]});
(async()=>{
  ctx.openMapBookmarks();
  assert.match(q('Coord').textContent,/3.*4/); assert.equal(q('Save').disabled,true);
  calls[0].resolve(blank()); await tick();
  q('Pick').onclick(); assert(!modal.body.isConnected);
  let stopped=0; const event={detail:1,preventDefault(){},stopImmediatePropagation(){stopped++;}};
  ctx._wMoved=true; ctx.wmBookmarkTarget({},event); assert.equal(stopped,0);
  ctx._wMoved=false; ctx.wmBookmarkTarget({},event); assert.equal(stopped,1);
  assert.match(q('Coord').textContent,/9.*8/); calls[1].resolve(blank()); await tick();
  q('Name').value='<B>'; q('Form').onsubmit({preventDefault(){}});
  assert.equal(calls[2].body.x,9); assert.equal(calls[2].body.y,8);
  const row={id:'id',name:'<B>',x:9,y:8}; calls[2].resolve({ok:true,bookmark:row}); await tick();
  const list=q('List'); assert.match(list.children[0].children[0].textContent,/<B>/);
  list.children[0].children[0].onclick(); assert.deepEqual(positions,[['center',9,8],['pin',9,8]]);
  ctx.openMapBookmarks(); calls[3].resolve({ok:true,bookmarks:[row]}); await tick();
  q('List').children[0].children[1].onclick(); assert.equal(calls[4].body.op,'delete');
  calls[4].resolve({ok:true,id:'id'}); await tick(); assert.match(q('List').children[0].textContent,/bookmark_empty/);
  const versions=JSON.parse(html.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]);
  assert.equal(Object.keys(versions).length,16);
  const keys=[...new Set(html.slice(a,b).match(/wmap\.bookmark[a-z_]*/g))]; assert.equal(keys.length,10);
  for(const [code,hash] of Object.entries(versions)){
    const text=fs.readFileSync(`lang/${code}.json`,'utf8'), d=JSON.parse(text);
    assert.equal(crypto.createHash('sha1').update(text).digest('hex').slice(0,8),hash,code);
    keys.forEach(k=>assert.ok(d[k],`${code}: ${k}`));
    assert.match(d['wmap.bookmark_delete_named'],/\{name\}/);
    assert.match(d['wmap.bookmark_target'],/\{x\}/); assert.match(d['wmap.bookmark_target'],/\{y\}/);
  }
  console.log('Bookmark modal: current spot, tap mode, add, jump, delete and 16 locale dictionaries pass');
})().catch(e=>{console.error(e);process.exitCode=1;});
