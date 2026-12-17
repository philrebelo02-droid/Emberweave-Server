// v1567 HOLD + TO LEVEL A SKILL (Phil 17 Dec 2026: "Can you make it so if i click and hold a skill it auto buys it at a slow pace at first,
// then speeding up, if you hold for 1 second it does 1 skill per .5 seconds then .4 then .3 then .2 then .1").
//  1. the hold clock (the page's own holdRepeater on a fake clock): held 0.9 s = no hold buy (the release is the ordinary tap = 1 buy);
//     held 1.0 s = the first hold buy, then gaps 0.5 / 0.4 / 0.3 / 0.2 / 0.1 / 0.1 ...; stops at no gold and at the cap; never two
//     buys at once (a slow reply = as fast as the replies come, no pile-up); nothing after the release.
//  2. the page wiring: the + starts the hold on pointerdown, the click after a hold buys nothing more, every hold buy goes through
//     skillUpgrade (the server route), release / leave / blur stop it; no browser long-press menu (contextmenu stop + touch-callout).
//  3. the server: /api/skill/upgrade is outside the 240-a-minute blanket and has its own 900-a-minute per-account limit - 600 upgrades
//     in a minute (10 a second, a full minute of holding) are never refused as "Slow down", the 901st is.
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');
const HTML=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
const SRC=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
let pass=0,fail=0;
const ok=(c,m,x)=>{ if(c){ pass++; console.log('  ok   '+m+(x===undefined?'':'  ['+JSON.stringify(x)+']')); } else { fail++; console.log('  FAIL '+m+(x===undefined?'':' '+JSON.stringify(x))); } };

/* ---- the page's own code, cut out of the page ---- */
const cut=(from,to)=>{ const a=HTML.indexOf(from), b=HTML.indexOf(to,a); if(a<0||b<0) throw new Error('not found: '+from); return HTML.slice(a,b); };
const CODE=cut('const HOLD_REPEAT=','function skillCanUp(');
const ctx=vm.createContext({Promise,console}); vm.runInContext(CODE+';this.HOLD_REPEAT=HOLD_REPEAT;this.holdRepeater=holdRepeater;this.holdRepeatGap=holdRepeatGap;',ctx);
const {holdRepeater,HOLD_REPEAT}=ctx;

/* a fake clock: timers run in time order; after each one every pending promise settles */
function fakeClock(){ let now=0, seq=0; const T=new Map();
  const flush=async()=>{ for(let i=0;i<20;i++) await new Promise(r=>setImmediate(r)); };
  return { get now(){ return now; },
    set:(fn,ms)=>{ const id=++seq; T.set(id,{at:now+ms,fn,id}); return id; }, clear:id=>{ T.delete(id); },
    async to(t){ await flush(); for(;;){ let nx=null; for(const x of T.values()) if(x.at<=t&&(!nx||x.at<nx.at||(x.at===nx.at&&x.id<nx.id))) nx=x; if(!nx) break; T.delete(nx.id); now=nx.at; nx.fn(); await flush(); } now=t; await flush(); },
    pending:()=>T.size }; }

/* a stand-in server: gold, a level, a cap, a reply delay; counts how many requests are open at once */
function fakeServer(clk,o){ const S={gold:o.gold, lv:o.lv||1, cap:o.cap||100, cost:o.cost||10, delay:o.delay||0, open:0, maxOpen:0, buys:[], calls:0};
  S.step=()=>new Promise(res=>{ S.calls++; S.open++; S.maxOpen=Math.max(S.maxOpen,S.open);
    const answer=()=>{ S.open--; if(S.gold<S.cost||S.lv>=S.cap){ res(false); return; } S.gold-=S.cost; S.lv++; S.buys.push(clk.now);
      res(S.gold>=S.cost&&S.lv<S.cap); };   /* like the page: true only while another upgrade is still possible */
    if(S.delay) clk.set(answer,S.delay); else answer(); });
  return S; }
const gaps=a=>a.slice(1).map((t,i)=>t-a[i]);

(async()=>{
  console.log('== 1. the hold clock ==');
  ok(HOLD_REPEAT.WAIT===1000&&JSON.stringify(HOLD_REPEAT.GAPS)==='[500,400,300,200,100]','1 s before the first hold buy, then 0.5 / 0.4 / 0.3 / 0.2 / 0.1 s',HOLD_REPEAT);
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:1e9}); const r=holdRepeater(sv.step,clk);
    await clk.to(900); r.stop(); await clk.to(5000);
    ok(sv.calls===0&&r.fired===0,'held 0.9 s: no hold buy (the release is the ordinary tap: 1 buy in all)',{calls:sv.calls}); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:1e9}); const r=holdRepeater(sv.step,clk);
    await clk.to(999); ok(sv.calls===0,'held 0.999 s: still nothing'); await clk.to(1000);
    ok(sv.buys.length===1&&sv.buys[0]===1000,'held 1.0 s: one buy at 1.0 s',sv.buys); r.stop(); await clk.to(9000);
    ok(sv.buys.length===1,'released at 1.0 s: nothing more'); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:1e9}); const r=holdRepeater(sv.step,clk);
    await clk.to(4000); r.stop(); await clk.to(9000);
    const g=gaps(sv.buys);
    ok(JSON.stringify(sv.buys.slice(0,6))==='[1000,1500,1900,2200,2400,2500]','buy times 1.0, 1.5, 1.9, 2.2, 2.4, 2.5 s',sv.buys.slice(0,8));
    ok(JSON.stringify(g.slice(0,4))==='[500,400,300,200]'&&g.slice(4).every(x=>x===100),'gaps 0.5, 0.4, 0.3, 0.2, then 0.1 s for as long as it is held',g);
    ok(sv.buys.length===21,'held 4 s: 21 buys (1 + 4 ramp + 16 at 0.1 s)',sv.buys.length);
    ok(sv.maxOpen===1,'never two requests open at once',sv.maxOpen); ok(clk.pending()===0,'no timer left after the release'); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:50,cost:10}); const r=holdRepeater(sv.step,clk);
    await clk.to(20000);
    ok(sv.buys.length===5&&sv.gold===0&&r.stopped&&sv.calls===5,'out of gold: 5 buys from 50 gold at 10, then it stops by itself (no 6th request)',{buys:sv.buys.length,gold:sv.gold,calls:sv.calls}); ok(clk.pending()===0,'and no timer is left'); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:0,cost:10}); const r=holdRepeater(sv.step,clk);
    await clk.to(5000); ok(sv.buys.length===0&&r.stopped&&sv.calls===1,'gold 0: the one try is refused and the hold stops',{calls:sv.calls}); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:1e9,lv:95,cap:100}); const r=holdRepeater(sv.step,clk);
    await clk.to(20000); ok(sv.lv===100&&sv.buys.length===5&&r.stopped&&sv.calls===5,'at the cap: level 95 -> 100 in 5 buys, then it stops by itself',{lv:sv.lv,calls:sv.calls}); }
  { const clk=fakeClock(), sv=fakeServer(clk,{gold:1e9,delay:250}); const r=holdRepeater(sv.step,clk);
    await clk.to(6000); r.stop(); const n=sv.calls; await clk.to(12000);
    const g=gaps(sv.buys).slice(4);
    ok(sv.maxOpen===1,'slow replies (0.25 s): never two requests open at once',sv.maxOpen);
    ok(g.length>5&&g.every(x=>x>=250&&x<=300),'slow replies: in the fast part it buys as fast as the replies come (one every 0.25-0.3 s), no pile-up',g);
    ok(sv.calls===n&&sv.open===0,'slow replies: nothing new after the release (the one open reply still lands)',{before:n,after:sv.calls}); }
  { const clk=fakeClock(); let threw=0; const r=holdRepeater(()=>{ threw++; throw new Error('x'); },clk); await clk.to(5000);
    ok(threw===1&&r.stopped,'a failed buy (error) stops the hold'); }

  console.log('== 2. the page wiring ==');
  const hold=cut('function skillCanUp(','function skillHoldEatClick(');
  ok(/if\(!\(await skillUpgrade\(key,idx\)\)\) return false;/.test(hold)&&!/api\(|fetch\(/.test(hold),'every hold buy is skillUpgrade (the server route), nothing else');
  ok(/_apiOnceBusy\.skill/.test(hold),'a hold buy waits while a tap\'s upgrade reply is still open (never two at once)');
  ok(/skillHoldLive\(\)/.test(hold)&&/detailHero===SKILL_HOLD\.key&&heroTab==='skills'/.test(hold)&&/!b\.disabled/.test(hold),'it stops on another screen / tab / hero, or when the + is disabled (no gold, at the hero level)');
  ok(/lv<SKILL_MAX&&lv<heroLevel\(key\)&&\(G\.gold\|\|0\)>=skillUpCost\(idx,lv\)/.test(hold),'skillCanUp = below the max, below the hero level, gold for the next price');
  const glob=cut('function skillHoldEatClick(','/* v1421 (Phil 18 Nov');
  ok(/addEventListener\('pointerup',_end,true\)/.test(glob)&&/addEventListener\('pointercancel',_end,true\)/.test(glob),'release / cancel stop it');
  ok(/if\(e\.type==='pointerup'&&long&&r\.fired===0\)/.test(glob)&&/SKILL_HOLD\.quietUntil=Date\.now\(\)\+600; \(async\(\)=>\{ if\(await skillUpgrade\(key,idx\)\) skillUpAfter\(\); \}\)\(\);/.test(glob)&&/Date\.now\(\)-SKILL_HOLD\.at>=450/.test(glob),
    'a 0.45-1 s press let go on the + is one buy (a phone sends no click after a long press); the click that may follow is eaten');
  ok(/addEventListener\('pointermove'/.test(glob)&&/elementFromPoint/.test(glob),'the finger / mouse leaving the + stops it');
  ok(/addEventListener\('blur'/.test(glob)&&/visibilitychange/.test(glob),'leaving the window / app stops it');
  const wire=cut("/* v1567: press and hold the + to keep buying","/* v1164 skill preview");
  ok(/el\.onclick=async\(\)=>\{ if\(skillHoldEatClick\(\)\) return; if\(await skillUpgrade\(key,\+el\.dataset\.skillup\)\) skillUpAfter\(\); \}/.test(wire),'a tap is still one upgrade; the click after a hold buys nothing more');
  ok(/addEventListener\('pointerdown',e=>\{ if\(e\.button!==0\|\|el\.disabled\|\|HVO\.on\) return; skillHoldStart\(e,key,\+el\.dataset\.skillup\); \}\)/.test(wire),'the + starts the hold on pointerdown (mouse and touch; not in view-only)');
  ok((HTML.match(/data-skillup="\$\{s\.idx\}"/g)||[]).length===1,'one + component (the Skills tab rows) - the hold covers every skill +');
  console.log('== 2b. no browser long-press menu ==');
  const first=HTML.slice(0,HTML.indexOf('</script>'));
  ok(/window\.addEventListener\('contextmenu',function\(e\)\{/.test(first)&&/e\.preventDefault\(\);/.test(first)&&/\{capture:true\}/.test(first),'the very first script stops the contextmenu (long press / right-click) on the whole game, as a window capture listener');
  ok(/t\.closest\('input,textarea,\[contenteditable\]/.test(first),'text fields keep their menu');
  ok(/\*\{margin:0;padding:0;box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;\}/.test(HTML),'every game element: no selection, no iOS touch callout');
  ok(/input,textarea,\[contenteditable\]:not\(\[contenteditable="false"\]\)\{user-select:text;-webkit-user-select:text;-webkit-touch-callout:default;\}/.test(HTML),'text fields stay selectable');

  console.log('== 3. the server limit ==');
  ok(/p!=='\/api\/skill\/upgrade' && mutationLimited\(req\)/.test(SRC),'/api/skill/upgrade is outside the 240-a-minute blanket');
  ok(/rateLimited\(req,'skillup:'\+me\.id,Math\.round\(SKILL_UP_PER_MIN\*RL_MUL\),60000\)/.test(SRC)&&/\nconst SKILL_UP_PER_MIN=Math\.max\(60,\+\(process\.env\.SKILL_UP_PER_MIN\|\|900\)\|\|900\);/.test(SRC),'its own per-account limit: 900 a minute');
  const H=require('./helpers/screens-1450.js');
  const {file}=H.seedDB({konwu:100},u=>{ u.led.gold=50000000; });
  const app=await H.server(file,{RL_MUL:'1',MUT_PER_MIN:'240'});
  try{
    const up=i=>app.api('/api/skill/upgrade','POST',{key:'konwu',idx:0,requestId:'hold-'+i});
    const t0=Date.now(); let oks=0, slow=0, other=0, lv=0, lastErr=''; const st={};
    for(let i=0;i<600;i++){ const r=await up(i); st[r.status]=(st[r.status]||0)+1; if(r.status===429) slow++; else if(r.body&&r.body.ok){ oks++; lv=r.body.level; } else { other++; lastErr=r.body&&r.body.error; } }
    const ms=Date.now()-t0;
    ok(ms<60000,'600 upgrade requests sent inside one minute ('+ms+' ms)');
    ok(slow===0,'600 in a minute (a full minute of holding at 10 a second): none refused as "Slow down"',st);
    ok(oks===99&&lv===100,'the skill went 1 -> 100 one paid upgrade at a time',{oks,lv});
    ok(other===501&&/already at max/.test(lastErr),'past the cap the route says so (400), it does not stop the limiter count',lastErr);
    const led=app.disk().led; ok(led&&led.skill&&led.skill.konwu&&led.skill.konwu[0]===100,'saved on disk: level 100',led&&led.skill&&led.skill.konwu);
    let first429=-1; for(let i=600;i<960;i++){ const r=await up(i); if(r.status===429){ first429=i+1; break; } }
    ok(Date.now()-t0<60000&&first429===901,'the 901st upgrade request in the minute is refused (own limit 900)',first429);
    const other1=await app.api('/api/save','POST',{});
    ok(other1.status!==429,'the skill hold does not use up the 240 blanket for the player\'s other writes',other1.status);
  } finally { await app.stop(); }
  console.log('test_skill_hold_1567.js: PASS: '+pass+'  FAIL: '+fail); process.exitCode=fail?1:0;
})().catch(e=>{ console.log('  FAIL crashed: '+(e.stack||e)); process.exitCode=1; });
