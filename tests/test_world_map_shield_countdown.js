'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_SHIELD_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const begin=page.indexOf('function wmShieldStatus('),end=page.indexOf('// Guild shop modal (world-map Shield button)',begin);
assert(begin>=0&&end>begin,'shield status uses an independent, testable in-place update');
let ms=12000, tick, cleared=0, visible=true, writes=0, activated=0;
const attrs=new Map(),face={textContent:''},label={textContent:''},use={};
const btn={dataset:{},querySelector:()=>face,getAttribute:k=>attrs.get(k),setAttribute(k,v){attrs.set(k,v)}};
const body={isConnected:true,querySelector(id){
  if(id==='#shActiveLeft'&&this.innerHTML.includes('shActiveLeft')) return label;
  if(id==='#shUse'&&this.innerHTML.includes('shUse')) return use;
  return null;
},get innerHTML(){return this.html||''},set innerHTML(s){this.html=s;writes++}};
const ctx=vm.createContext({G:{shieldItems:2},ACC:{token:''},shieldLeft:()=>ms,fmtDur:x=>Math.ceil(x/1000)+'s',
  ewT:(k,v)=>k+(v?.t?' '+v.t:''),statusIcon:()=>'',modalShell:()=>({body,close(){}}),
  document:{getElementById:id=>id==='wbShield'&&visible?btn:null},
  setInterval(fn,t){assert.equal(t,1000);tick=fn;return 7;},clearInterval(id){assert.equal(id,7);cleared++;},
  useShieldItem(){activated++;return false;}});
vm.runInContext(page.slice(begin,end),ctx);
ctx.wmTickShieldButton();
assert.equal(face.textContent,'12s');assert.equal(btn.dataset.active,'true');assert.equal(attrs.get('aria-label'),'wover.shield · 12s');
ctx.openShield();assert.match(body.innerHTML,/gshop.active_left 12s/);
ms=11001;ctx.wmTickShieldButton();tick();
assert.equal(face.textContent,'12s');assert.equal(writes,1,'no reconstruction while timer is ticking');
ms=10900;ctx.wmTickShieldButton();tick();
assert.equal(label.textContent,'gshop.active_left 11s');assert.equal(face.textContent,'11s');assert.equal(btn.title,'gshop.protection_shield · 11s');
ms=0;ctx.wmTickShieldButton();tick();
assert.equal(face.textContent,'2');assert.equal(btn.dataset.active,undefined);assert.equal(attrs.get('aria-label'),'wover.shield · 2');
assert.match(body.innerHTML,/shUse/);assert.equal(writes,2,'expiry swaps the dialog to owned shields once');
use.onclick();assert.equal(activated,1,'existing shield action remains wired');
tick();assert.equal(writes,2);
ctx.G.shieldItems=3;tick();assert.equal(writes,3,'inventory refreshes after a pending shop purchase');assert.match(body.innerHTML,/<b>3<\/b>/);
body.isConnected=false;tick();assert.equal(cleared,1);
visible=false;assert.doesNotThrow(()=>ctx.wmTickShieldButton());
assert.match(page,/setInterval\(\(\)=>\{ wmTickCityProtection\(\); wmTickShieldButton\(\);[^}]*\},1000\)/);
console.log('World Map Shield countdown and popout update in place and switch at expiry');
