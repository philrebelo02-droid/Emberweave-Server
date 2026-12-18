'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const page=fs.readFileSync(process.env.WM_MARCH_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const i=page.indexOf('function openMarchInfo(){');
const j=page.indexOf("  s.body.querySelectorAll('[data-retreat]')",i);
assert(i>=0&&j>i);
const body={innerHTML:''};
const trip={id:'mine-trip',dir:'out',ctype:'mine',tName:'Level 3 Emberite Mine',reachAt:200,arrive:700,home:900};
let now=100;
const ctx={
  modalShell:()=>({body}),Date:{now:()=>now},activeMarches:()=>[trip],
  ewT:(key,v={})=>key+'['+(v.name??v.t??'')+']',fmtDur:value=>value,
  escapeHTML:x=>x,iconize:x=>x,uiIcon:()=>'',shieldActive:()=>false,drawServerMarchInfo(){},
  marchMinedSoFar:()=>null,resIconHtml:()=>''   /* v1565: the per-second mined line (no server haul on this local trip) */
};
vm.createContext(ctx);
vm.runInContext(page.slice(i,j)+'}',ctx);
const render=t=>{now=t;ctx.openMarchInfo();return body.innerHTML;};
let html=render(100);
assert(html.includes('mine.mining_x[Level 3 Emberite Mine]'));
assert(!html.includes('march.l_attacking'));
assert(html.includes('march.eta[100]')&&html.includes('data-retreat="mine-trip"'));
html=render(320);
assert(html.includes('mine.mining_t[380]')&&html.includes('data-retreat="mine-trip"'));
html=render(730);
assert(html.includes('march.returning[170]')&&!html.includes('data-retreat'));
trip.retreated=true;trip.retStart=340;trip.retDur=150;
html=render(350);
assert(html.includes('march.returning[140]')&&!html.includes('data-retreat'));
trip.retreated=false;trip.ctype='scout';trip.arrive=420;
html=render(320);
assert(html.includes('march.l_scouting')&&html.includes('march.eta[100]')&&!html.includes('mine.mining_t'));
console.log('World Map Marches labels and times mining phases correctly');
