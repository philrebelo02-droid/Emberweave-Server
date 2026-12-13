// v1528 CHT-0018 (Phil: "no one is cheating" - cheat flags are false positives): the 60 s and today gain windows counted dev-panel
// grants ('admin:<what>'), so a player's NORMAL gains right after a dev grant were flagged as cheating. A dev grant is now logged but
// never counts toward either window; the grant itself still files its own 'TEST dev panel' case.
// Runs server.js's resource detector in a vm (same slice as test_cheat_resource_gain.js).
// CONTROL: the same steps on the detector with the v1528 lines taken out flag the normal gain (the bug is real and this test sees it).
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const src=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const start=src.indexOf('const SPIKE_GEMS ='), end=src.indexOf('/* A player\'s diamond history',start);
assert(start>=0&&end>start,'resource detector source found');
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
function detector(code){
  const box={clock:Date.UTC(2026,11,13,15,0,0)};
  class TestDate extends Date { static now(){ return box.clock; } }
  const DB={reports:[],feedback:[]}; let ids=0;
  const ctx=vm.createContext({DB,Date:TestDate,console:{log:()=>{}},uid:()=>'case-'+(++ids),writeDB:()=>{},worldPlanningDB:()=>DB,SAVE_ROUTES_NAMED:false,_worldSettlementPlanning:null,
    nyDayKey:t=>new Date(t||box.clock).toISOString().slice(0,10)});
  vm.runInContext(code,ctx); return {ctx,DB,box}; }
const body=src.slice(start,end);
ok(/if\(\/\^admin:\/\.test\(String\(g\.r\|\|''\)\)\) continue;/.test(body)&&/if\(!paid&&!admin\) u\.gainDay/.test(body),'the detector skips admin:* grants in the window and the day total');
function run(code){
  const {ctx,DB,box}=detector(code); const u={id:'p1',name:'P1'};
  const real=()=>DB.feedback.filter(f=>f.kind==='cheat'&&f.meta!=='dev panel');
  // 1. a dev grant of 5,000,001 gold (over the 5,000,000 window) - its own TEST case only
  ctx.resourceGain(u,'gold',5000001,'admin:gold',{devPanel:true});
  const test1=DB.feedback.filter(f=>f.meta==='dev panel'&&f.resource==='gold');
  const day1=DB.feedback.filter(f=>f.resource==='gold'&&f.scope==='day').length;
  // 2. ten seconds later the player earns 1,000 gold normally
  box.clock+=10000; ctx.resourceGain(u,'gold',1000,'campaign');
  // 3. same for the day: a dev grant of 50,000,001 gold, then a normal +1 an hour later
  box.clock+=3600000; ctx.resourceGain(u,'gold',50000001,'admin:adjust',{devPanel:true});
  box.clock+=3600000; ctx.resourceGain(u,'gold',1,'campaign');
  // 4. diamonds: a 2,001 dev grant then +10 from a quest - no gem-spike report for the player
  ctx.resourceGain(u,'gems',2001,'admin:diamonds',{devPanel:true}); box.clock+=5000; ctx.resourceGain(u,'gems',10,'quest');
  return {DB,u,real:real(),test1,day1,ctx,box}; }
{ const r=run(body);
  ok(r.test1.length===1&&/^TEST dev panel: \+5000001 gold in 60s \(latest \+5000001 from admin:gold\)/.test(r.test1[0].text),'a dev grant still files its own TEST dev panel case naming the grant ('+(r.test1[0]&&r.test1[0].text)+')');
  ok(r.day1===0,'a first-ever dev grant (empty day total) files no day case ('+r.day1+')');
  ok(r.real.length===0,'normal gains after dev grants (gold in 60 s, gold today, diamonds in 60 s) file NO cheat case ('+r.real.map(f=>f.text).join(' | ')+')');
  ok(r.u.gainDay.gold===1001,'the day total holds only the normal gold (1,000 + 1), not the grants ('+r.u.gainDay.gold+')');
  ok(r.u.gainLog.some(g=>g.r==='admin:gold'&&g.n===5000001),'the dev grant is still in the gain log for the audits');
  ok(!r.DB.reports.some(x=>x.kind==='gem-spike'&&!/^TEST/.test(x.detail||x.text||'')&&(x.amount|0)<2001),'no gem-spike report for +10 diamonds after a dev grant');
  // a normal spike still counts
  r.box.clock+=120000; r.ctx.resourceGain(r.u,'gold',5000001,'campaign');
  const c=r.DB.feedback.filter(f=>f.kind==='cheat'&&f.meta!=='dev panel'&&f.scope==='window');
  ok(c.length===1&&c[0].amount===5000001,'CONTROL: a real 5,000,001 gold gain in 60 s still files a case ('+(c[0]&&c[0].text)+')'); }
{ // CONTROL: the v1527 detector (v1528 lines removed) flags the normal gains
  const old=body.replace(/\r?\n    if\(\/\^admin:\/\.test\(String\(g\.r\|\|''\)\)\) continue;[^\n]*/,'').replace('if(!paid&&!admin) u.gainDay','if(!paid) u.gainDay');
  ok(old!==body&&!/\^admin:\/\.test\(String/.test(old),'CONTROL: the old detector is built');
  const r=run(old);
  ok(r.real.some(f=>f.scope==='window'&&f.resource==='gold'),'CONTROL: the old detector flags +1,000 gold after a dev grant as a 60 s spike');
  ok(r.real.some(f=>f.scope==='day'&&f.resource==='gold'),'CONTROL: the old detector flags +1 gold after a dev grant as a day spike'); }
console.log('test_cht0018_admin_grant_1528.js: '+pass+' checks passed');
