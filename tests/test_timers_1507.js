// v1507 timers (Phil 7 Dec: "Have you confirmed all timers and everything work properly, sky fall, world tree event and everything").
// 1) The World Tree calendar is saved into the world at boot from WORLD_TREE_FIRST_EVENT_AT (Server 5 sat with none until someone
//    opened /api/world-tree/status, so the sites and the tree-open check saw no event).
// 2) The launch reset clears the dev-only Skyfall war clock shift (DB.warTimeOffset).
// 3) The Starless Well 'resets in' counts on the server's clock, not the phone's.
const fs=require('fs'), path=require('path');
const ROOT=path.join(__dirname,'..'), src=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8'), srv=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
let P=0,F=0; const ck=(n,c,x)=>{ if(c){P++;console.log('  ok   '+n);} else {F++;console.log('  FAIL '+n+(x?' - '+x:''));} };
// 1
{ const i=srv.indexOf('World Tree calendar saved at boot'), L=srv.indexOf('  server.listen(PORT,');
  ck('boot saves the World Tree calendar before the server listens', i>0&&L>i&&srv.slice(i-400,i).includes("WORLD_TREE_CALENDAR.snapshot(DB,{firstEventAt:Date.parse(wtAt),save:writeDBNow})")&&srv.slice(i-400,i).includes('!DB.worldTreeCalendar')); }
{ const WTC=require(path.join(ROOT,'server/world-tree-calendar.js'));
  const DB={}; let saved=0; const at=Date.parse('2026-10-03T12:00:00Z'), now=Date.parse('2026-12-07T16:30:00Z');
  const before=WTC.snapshot(DB,{now});
  const c=WTC.snapshot(DB,{now,firstEventAt:at,save:()=>saved++});
  const after=WTC.snapshot(DB,{now});
  ck('an empty world has no calendar until it is saved; after the boot save every reader sees it', before.configured===false&&c.configured===true&&saved===1&&after.configured===true&&after.firstEventAt===at, JSON.stringify(after).slice(0,120));
  const keep=WTC.snapshot(DB,{now,firstEventAt:at+86400000,save:()=>saved++});
  ck('a saved calendar is never moved by a different setting', keep.firstEventAt===at&&saved===1); }
// 2
{ const LR=fs.readFileSync(path.join(ROOT,'server/launch-reset.js'),'utf8');
  ck('the launch reset wipes warTimeOffset with the other shared state', /const WIPE_SHARED = \[[^\]]*'warTimeOffset'\]/.test(LR)); }
// 3
{ const W=fs.readFileSync(path.join(ROOT,'server/starless-well.js'),'utf8');
  ck('the Well view sends the server time', W.includes('endsAt: cycleEnds(R.cycle), serverNow: Date.now(),'));
  ck('the Well countdown uses the server time offset', src.includes("WELL._skew=S.serverNow-Date.now();")&&src.includes("const hrs=Math.max(0,Math.ceil((S.endsAt-(Date.now()+(WELL._skew||0)))/3600000));")); }
// 4) Phil 7 Dec: "The idea is we offset all wars so that the other servers can always assist with battle helping" / "Yes fix them".
//    Servers 1, 3, 5 and Servers 2, 4 never fight Skyfall on the same days, and on each server Skyfall sign-up is the weekend opposite its World Tree.
{ const C=require(path.join(ROOT,'assets/ui/guild-war-calendar.js')), C1=C.withWeekOffset(1), DAY=86400000;
  const WT={odd:Date.parse('2026-10-03T12:00:00Z'), even:Date.parse('2026-10-10T12:00:00Z')};   // blueprint 26: Servers 1,3,5 / 2,4
  const wtSat=(first,key)=>{ const d=Date.parse(key+'T12:00:00Z'); return ((d-first)/DAY%14+14)%14===0; };
  let clash=0, regOnTree=0, warDaysA=0, warDaysB=0;
  for(let n=0;n<16*7;n++){ const key=new Date(Date.parse('2026-12-01T00:00:00Z')+n*DAY).toISOString().slice(0,10);
    const a=C.dayType(key), b1=C1.dayType(key);
    if(a==='war') warDaysA++; if(b1==='war') warDaysB++;
    if(a==='war'&&b1==='war') clash++;
    if(a==='registration'&&wtSat(WT.odd,key)) regOnTree++;
    if(b1==='registration'&&wtSat(WT.even,key)) regOnTree++; }
  ck('Servers 1,3,5 and Servers 2,4 never have Skyfall battle days on the same day (16 weeks)', clash===0&&warDaysA>0&&warDaysB>0, 'clash '+clash);
  ck('on every server Skyfall sign-up is the weekend opposite its World Tree (16 weeks)', regOnTree===0, 'overlaps '+regOnTree);
  const now=Date.parse('2026-12-07T16:40:00Z');
  ck('Servers 2,4 next Skyfall sign-up is Sat 12 Dec; Servers 1,3,5 Sat 19 Dec', new Date(C1.nextRegistration(now)).toISOString()==='2026-12-12T07:00:00.000Z'&&new Date(C.nextRegistration(now)).toISOString()==='2026-12-19T07:00:00.000Z');
  ck('the server picks a week later only on Servers 2 and 4, and tells the client', srv.includes("return (id==='2'||id==='4')?1:0;")&&srv.includes(".withWeekOffset(SKYFALL_WEEK_OFFSET);")&&srv.includes('cycleDays:14, weekOffset:SKYFALL_WEEK_OFFSET,'));
  ck('the in-game Skyfall calendar uses the server week and a fresh copy of the calendar file', src.includes("calendar=_gwc.withWeekOffset?_gwc.withWeekOffset(t.weekOffset|0):_gwc")&&src.includes('guild-war-calendar.js?v=gw2-week-offset-1507')); }
// 5) Audit 06 #116: the Skyfall coins banner showed the raw tier id ("+300 Münzen (participant)"). It now shows the tier in the player's language.
{ ck('the claim banner passes a translated tier, never the raw id', src.includes("tier:t(r.tier==='champion'||r.tier==='finalist'?'skyreward.'+r.tier:'skyfall.tier_participant')")&&!src.includes('{n:r.amount,tier:r.tier}'));
  const V=JSON.parse(src.match(/EW_LANG_V=(\{[^}]*\})/)[1]); let miss=[], same=[];
  for(const c of Object.keys(V)){ const pk=JSON.parse(fs.readFileSync(path.join(ROOT,'lang',c+'.json'),'utf8'));
    for(const k of ['skyfall.tier_participant','skyreward.champion','skyreward.finalist']) if(!pk[k]) miss.push(c+':'+k);
    if(c!=='en'&&c!=='fr'&&pk['skyfall.tier_participant']==='Participant') same.push(c); }
  ck('every language has the three tier words, translated', miss.length===0&&same.length===0, miss.concat(same).join(','));
  ck('inline English has the participant word', /"skyfall\.tier_participant":"Participant"/.test(src)); }
console.log('test_timers_1507.js: '+P+' passed, '+F+' failed'); process.exit(F?1:0);
