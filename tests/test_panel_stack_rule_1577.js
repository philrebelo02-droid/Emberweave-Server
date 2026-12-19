'use strict';
/* Phil 14 Dec 2026: "If I click something open it should never pop up behind the panel I clicked it open on". The shared top-layer rule
   (ewTopLayer / ewStackLift) runs here in a sandbox with the page's own source and stub elements: no server, no browser. The real-screen
   audit of every panel is test_panel_stack_1537.js. */
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const page=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8').replace(/\r\n/g,'\n');
const i=page.indexOf('const EW_STACK_SKIP='), j=page.indexOf('\nfunction modalShell(){',i); assert(i>0&&j>i,'the stack rule is in the page');
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const handlers={}; let observe=null;
class HTMLElement{ constructor(id,z,o={}){ Object.assign(this,{id,style:{zIndex:String(z)},nodeType:1,isConnected:true,o}); }
  contains(x){ return x===this; } matches(){ return !!this.o.dialog; } querySelector(){ return null; } getClientRects(){ return [1]; }
  getBoundingClientRect(){ return this.o.small?{width:100,height:30}:{width:800,height:400}; } }
const body={children:[]}; let now=1e6;
const ctx={HTMLElement,innerWidth:800,innerHeight:400,document:{body,querySelectorAll:()=>[]},Date:{now:()=>now},
  getComputedStyle:e=>({position:e.o.position||'fixed',display:e.o.hidden?'none':'block',visibility:'visible',zIndex:e.style.zIndex}),
  addEventListener:(t,f)=>{ handlers[t]=f; },MutationObserver:class{ constructor(f){ observe=f; } observe(){} }};
vm.createContext(ctx); vm.runInContext(page.slice(i,j)+'\nthis.top=ewTopLayer;this.above=ewAboveLayers;this.MAX=EW_TOP_MAX;',ctx);
const put=(...l)=>{ body.children=l; l.forEach(e=>e.parentNode=body); }, E=(id,z,o)=>new HTMLElement(id,z,o), z=e=>+e.style.zIndex;
const open=e=>{ body.children.push(e); e.parentNode=body; observe([{addedNodes:[e]}]); };
{ const marches=E('marches',12000), rally=E('rallyLobby',11980); put(marches,rally); ctx.top(rally); ok(z(rally)>z(marches),'Group Attack (11980) lands above Marches (12000)'); }
{ const a=E('a',20000), b=E('b',12000); put(a); handlers.click(); open(b); ok(z(b)===20001,'a window opened by a tap lands above a 20000 panel'); }
{ const a=E('a',12000), b=E('b',20000); put(a); handlers.click(); open(b); ok(z(b)===20000,'a window already on top keeps its own layer'); }
{ const a=E('a',12000), b=E('b',11000); put(a); handlers.click(); now+=6000; open(b); ok(z(b)===11000,'a layer that nobody tapped open (6 s later) is not moved'); }
{ const a=E('a',12000), b=E('chip',11000,{small:true}); put(a); handlers.click(); open(b); ok(z(b)===11000,'a small floating piece is not a window and is not moved'); }
{ const n=E('ewNotify',14500), gone=E('old',20000,{hidden:true}), b=E('b',12000); put(n,gone,b); ctx.top(b); ok(z(b)===12000,'the notification card and hidden panels do not count'); }
{ const guide=E('ftutBar',30000), a=E('a',ctx.MAX), b=E('b',12000); put(guide,a,b); ctx.top(b); ok(z(b)===ctx.MAX,'nothing is lifted over the guide bar'); }
{ const a=E('a',20000), n=E('ewNotify',14500); put(a,n); ctx.above(n,14500); ok(z(n)===20001,'a notification shows above a 20000 panel'); put(n); ctx.above(n,14500); ok(z(n)===14500,'and goes back to its own layer when the panel is gone'); }
const fn=name=>{ const a=page.indexOf('function '+name+'('); return page.slice(a,page.indexOf('\nfunction ',a+10)); };
for(const f of ['openRallyPanel','openPatchNotes','openStatChart','openGlossaryCard','modalShell']) ok(/ewTopLayer\(/.test(fn(f)),f+' uses the shared top layer');
ok(/\.gmodal-ov'\)\?\.remove\(\); openRallyPanel\(\)/.test(fn('drawServerMarchInfo')),'Marches closes when Group Attack opens from it');
console.log('test_panel_stack_rule_1577.js: '+pass+' checks passed');
