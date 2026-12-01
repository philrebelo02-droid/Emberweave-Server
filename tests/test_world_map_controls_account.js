'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_CTL_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const stored=new Map([['ew.wmCtlHidden','1']]);
const ctx={localStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v)}};
vm.createContext(ctx);
const start=page.indexOf('function wmCtlPreferenceKey('),end=page.indexOf('let _wmView=null,',start);
if(start>=0) vm.runInContext(page.slice(start,end),ctx);
else {
  // Baseline adapter: execute the original render's storage access, which has no account key.
  const read=page.match(/let hid=false; (try\{ hid=localStorage[^\n]+)/)?.[1];
  const write=page.match(/try\{ localStorage\.setItem\('ew\.wmCtlHidden',[^\n]+/)?.[0];
  assert(read&&write,'legacy collapse preference source found');
  vm.runInContext('function wmReadCtlHidden(){ let hid=false; '+read+';return hid;} function wmWriteCtlHidden(_,h){'+write+'}',ctx);
}
assert.equal(ctx.wmReadCtlHidden('alpha'),false,'unowned legacy collapse state must not be applied to a new viewer');
ctx.wmWriteCtlHidden('alpha',true);
assert.equal(ctx.wmReadCtlHidden('alpha'),true);
assert.equal(ctx.wmReadCtlHidden('beta'),false,'account B defaults open even after account A collapsed its bar');
assert.equal(ctx.wmReadCtlHidden(null),false);
ctx.wmWriteCtlHidden('beta',true);
ctx.wmWriteCtlHidden('alpha',false);
assert.equal(ctx.wmReadCtlHidden('beta'),true);
assert.equal(ctx.wmReadCtlHidden('alpha'),false);
ctx.wmWriteCtlHidden(null,true);
assert.equal(ctx.wmReadCtlHidden('guest'),false,'guest storage does not collide with a signed-in ID');
assert.equal(ctx.wmReadCtlHidden(null),true);
ctx.localStorage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
assert.equal(ctx.wmReadCtlHidden('alpha'),false);
assert.doesNotThrow(()=>ctx.wmWriteCtlHidden('alpha',true));
assert.match(page,/const accountId=zone\._wmAccountId; let hid=wmReadCtlHidden\(accountId\)/);
assert.match(page,/hd\.onclick=.*if\(accountId!==ACC\.id\) return; set\(!hid\); wmWriteCtlHidden\(accountId,hid\)/);
console.log('World Map bottom bar remembers the active viewer and defaults open for new viewers');
