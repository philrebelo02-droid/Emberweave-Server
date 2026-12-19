'use strict';
/* Phil 14 Dec 2026, World Map: "I dont need this massive text popping up on the screen when I do actions please remove it". wmNote (the small card
   at the top) runs here with the page's own source and stub elements; failures still go to bannerMsg, which opens the OK pop-up (Phil 18 Dec:
   "Should only be for failures"). No server, no browser. */
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const page=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8').replace(/\r\n/g,'\n');
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const i=page.indexOf('function wmNote(t){'), j=page.indexOf('\n// (matIcon deleted with MATS)',i); assert(i>0&&j>i,'wmNote is in the page');
const cls=()=>{ const s=new Set(); return {add:x=>s.add(x),remove:x=>s.delete(x),contains:x=>s.has(x)}; };
let el=null, big=[], locked=false, held=[], timers=[];
const mk=()=>({classList:cls(),style:{},setAttribute(){},set innerHTML(h){ this.html=h; this.firstElementChild={}; },get innerHTML(){ return this.html; }});
const ctx={window:{},document:{getElementById:()=>el,createElement:mk,body:{appendChild:x=>{ el=x; }}},langMsg:s=>s,rewardLocked:()=>locked,queueBehindReward:f=>held.push(f),
  isRefusalMsg:s=>/could not/.test(s),bannerMsg:s=>big.push(s),ewAboveLayers:(e,z)=>{ e.style.zIndex=String(z); },ntfToast(){},clearTimeout(){},setTimeout:(f,ms)=>{ timers.push([f,ms]); return 1; }};
vm.createContext(ctx); vm.runInContext(page.slice(i,j)+'\nthis.wmNote=wmNote;',ctx);
ctx.wmNote('Retreating from Lv 4 Voidglass Mine\nTroops returning home');
ok(el&&el.id==='ewNotify'&&el.classList.contains('show')&&/Retreating from Lv 4 Voidglass Mine<br>Troops/.test(el.html)&&!big.length,'a retreat shows the small note at the top, no big text');
ok(timers.at(-1)[1]===3000,'it leaves after 3 seconds'); timers.at(-1)[0](); ok(!el.classList.contains('show'),'and is gone then');
ctx.wmNote('The team could not leave.'); ok(big.length===1&&!el.classList.contains('show'),'a failure goes to the OK pop-up path, not the note');
ctx.wmNote('offline'); ok(big.at(-1)==='offline','a lost connection too (bannerMsg words it for the player)');
ctx.wmNote('<div class="castle-receipt">'); ok(big.length===3,'the castle receipt keeps its own card');
ctx.wmNote(''); ok(!el.classList.contains('show'),'an empty message shows nothing');
locked=true; ctx.wmNote('Army returning'); ok(held.length===1&&!el.classList.contains('show'),'over a reward screen the note waits'); locked=false; held[0](); ok(el.classList.contains('show'),'and shows after it');
/* no World Map action or result calls the big text directly any more */
for(const k of ["march.retreating'","mine.mining_x',{name:mineLabel","march.army_returning'","march.loot_from'","march.shield_broke'","march.peace_lifted'","wover.teleported_to'","wover.wild_done'","wover.teleport'","gbld.placed_banner'","gbld.mines_banner'","gshop.shield_on'"]){
  const at=[...page.matchAll(new RegExp("(bannerMsg|wmNote)\\([^;]{0,60}"+k.replace(/[.{()]/g,'\\$&'),'g'))];
  ok(at.length>0&&at.every(m=>m[1]==='wmNote'),k.replace(/'.*/,'')+' uses the small note'); }
ok(/wmNote\(marchVerb\(ctype\)/.test(page)&&/wmNote\(notice\?\?iconize\(/.test(page),'march sent and march results use the small note');
console.log('test_world_map_note_1577.js: '+pass+' checks passed');
