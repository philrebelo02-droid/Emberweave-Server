'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.HUB_LOCK_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const a=page.indexOf('function townLockHold('),b=page.indexOf('function clampLockTip(',a);
assert(a>=0&&b>a);
let now=10000,next=0;
const jobs=new Map(),events={};
const set=()=>new Set();
const classes=()=>{const s=set();return {add:key=>s.add(key),remove:key=>s.delete(key),contains:key=>s.has(key)};};
const lab={classList:classes(),addEventListener:(k,fn)=>{events[k]=fn;}};
const wrap={classList:classes()};
const ctx={
  Date:{now:()=>now},clampLockTip(){},
  clearTimeout:k=>jobs.delete(k),setTimeout(fn,ms){jobs.set(++next,{fn,ms});return next;}
};
vm.createContext(ctx);vm.runInContext(page.slice(a,b),ctx);ctx.townLockHold(lab,wrap);
const p=(x,y)=>({clientX:x,clientY:y});
events.pointerdown(p(0,0));events.pointermove(p(20,0));events.pointerup(p(20,0));
assert(!wrap.classList.contains('show'));assert.equal(lab._tipUntil,0,'a drag cannot save a hidden tooltip for the next repaint');
events.pointerdown(p(0,0));events.pointerleave();events.pointerup(p(1,1));
assert(!wrap.classList.contains('show'),'releasing after leaving is not a new tap');
events.pointerdown(p(0,0));events.pointerup(p(1,1));
assert(wrap.classList.contains('show'));assert.equal(lab._tipUntil,now+2200);
jobs.get(next).fn();now+=3000;
events.pointerdown(p(0,0));assert.equal(jobs.get(next).ms,300);jobs.get(next).fn();
assert(wrap.classList.contains('show'),'long hold still opens level tip');
events.pointerup(p(0,0));assert.equal(lab._tipUntil,now+1400);
console.log('Hub locked-building tips only survive a repaint after a genuine tap or hold');
