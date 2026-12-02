'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const start=html.indexOf('function wmRestoreCoordPin(');
const drop=html.indexOf('function dropCoordPin(');
const end=html.indexOf('/* v1391',drop);
const restoreLine=html.split(/\r?\n/).find(l=>l.includes('if(_keep')&&(l.includes('wmRestoreCoordPin(zone)')||l.includes('dropCoordPin(_lastPin')));
assert(drop>=0&&end>drop&&restoreLine);
let now=1000, zone={isConnected:true,_wmAccountId:'a'};
const scheduled=[];
const inner={
  current:null,
  querySelector(){return this.current;},
  appendChild(pin){this.current=pin;pin.parentNode=this;}
};
const ctx=vm.createContext({
  ACC:{id:'a'},Date:{now:()=>now},worldZoom:1,_lastPin:null,REALM_MAP:{GEO:{xOf:x=>x,yOf:y=>y}},uiIcon:()=>'pin',
  document:{getElementById:id=>id==='wzone'?zone:inner,createElement:()=>({style:{},remove(){if(this.parentNode?.current===this) this.parentNode.current=null;this.parentNode=null;}})},
  setTimeout(fn,ms){scheduled.push({fn,ms});}
});
vm.runInContext(html.slice(start<0?drop:start,end)+'\nfunction restore(zone){const _keep=true;'+restoreLine.replace(/\/\/.*$/,'')+'}',ctx);
ctx.dropCoordPin(24,9);
assert.equal(ctx._lastPin.until,7000);
now=2000;
const saved=ctx._lastPin, orig=inner.current;
const oldZone=zone;
zone={isConnected:true,_wmAccountId:'b'};
ctx.ACC.id='b';
ctx.restore(zone);
assert.equal(inner.current,orig,'a new account cannot restore the previous account pin');
assert.equal(ctx._lastPin,saved);
ctx.ACC.id='a';
zone={isConnected:true,_wmAccountId:'a'};
oldZone.isConnected=false;
ctx.restore(oldZone);
assert.equal(inner.current,orig,'a detached rebuild cannot change the current map');
ctx.restore(zone);
assert.notEqual(inner.current,orig,'a valid rebuild restores the current account pin');
assert.equal(ctx._lastPin.until,7000);
assert.equal(scheduled[1].ms,5000);
const replacement=inner.current;
now=7000;
scheduled[0].fn();
assert.equal(inner.current,replacement,'the retired timer cannot remove the new marker');
assert(ctx._lastPin,'the retired timer cannot clear the replacement entry');
scheduled[1].fn();
assert.equal(inner.current,null);
assert.equal(ctx._lastPin,null);
console.log('Coordinate pin survives only its own account and live map rebuild, without extending its lifetime');
