'use strict';
// v1569 guild research Help cooldown (Phil 18 Dec 2026 07:3x: Help "should reset 24 hours after the person clicks help so everyone has their own cd";
// 07:4x: "The help cooldown goes down 1 hour per level the building gains"):
//  1. RULE (server/guild-buildings.js): each player's own cooldown on a building = (25 - building level) h - 24 h at level 1, 15 h at level 10.
//     Level 1 refused at 23 h 59 m, allowed at 24 h; level 10 allowed at 15 h; two players each have their own cooldown; a building that
//     levels up during a cooldown changes the NEXT click's cooldown (the running one keeps the level it was clicked at); a pre-v1569 click = 24 h;
//     the help is still 1 hour off; stale entries pruned at 24 h; the view's helpReadyAt is the same number the click refuses with.
//  2. WORDING: no "today" on Help - the page's Help button shows "Help again in {time}" from helpReadyAt, the refusal "You can help this building
//     again in {time}." (server English + err code + all 15 languages + en-XA-free keys), the Technology text no longer says "once a day".
//  3. PAGE: gbResearchRows (the real page code, run in a vm) draws the countdown from helpReadyAt, disabled; "Help" when the cooldown is over.
//  4. HTTP: a real server refuses with the player's own time left and readyAt = the view's helpReadyAt; another member can still help.
// Asserts (non-zero exit).
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path'), net=require('node:net'), vm=require('node:vm');
const {spawn}=require('node:child_process');
const root=path.resolve(__dirname,'..'), GB=require(path.join(root,'server/guild-buildings.js')), EC=require(path.join(root,'server/error-codes.js'));
const H1=3600000, M1=60000; let P=0; const ok=(c,n,x)=>{ assert.ok(c,n+(x!==undefined?' '+JSON.stringify(x).slice(0,400):'')); P++; console.log('  ok   '+n); };
const CODES=['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8'));
function guildAt(level){ const g={exp:1e9,buildings:{technology:{level}}}; GB.researchStart(g,'technology','academy',0); g.research.technology.run.endsAt=1e15; return g; }
const fmtHM=ms=>{ const mn=Math.max(1,Math.ceil(ms/M1)); return Math.floor(mn/60)+'h '+(mn%60)+'m'; };

(async()=>{ const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-ghelp-1569-')); let proc=null;
try{
  // ---- 1. the rule ----
  ok(GB.researchHelpCdMs(1)===24*H1&&GB.researchHelpCdMs(2)===23*H1&&GB.researchHelpCdMs(10)===15*H1&&GB.researchHelpCdMs(0)===24*H1&&GB.researchHelpCdMs(99)===15*H1,'cooldown = (25 - level) h: 24 h at level 1, 15 h at level 10');
  { const g=guildAt(1), t0=1e12, e0=g.research.technology.run.endsAt;
    ok(GB.researchHelp(g,'technology','a',t0).ok&&g.research.technology.run.endsAt===e0-H1,'level 1: a help takes 1 hour off');
    const r=GB.researchHelp(g,'technology','a',t0+24*H1-M1); ok(r.code==='helped'&&r.readyAt===t0+24*H1,'level 1: refused at 23 h 59 m, ready at exactly 24 h',r);
    ok(GB.researchView(g,'technology','a',t0+24*H1-M1).helpReadyAt===r.readyAt&&GB.researchView(g,'technology','a',t0+24*H1-M1).helpedToday===true,'the view\'s helpReadyAt is the same number the click refuses with');
    ok(GB.researchHelp(g,'technology','a',t0+24*H1).ok,'level 1: allowed at 24 h'); }
  { const g=guildAt(10), t0=1e12;
    ok(GB.researchHelp(g,'technology','a',t0).ok,'level 10: a help');
    ok(GB.researchHelp(g,'technology','a',t0+15*H1-1).code==='helped'&&GB.researchView(g,'technology','a',t0).helpReadyAt===t0+15*H1,'level 10: refused a moment before 15 h; helpReadyAt = +15 h');
    ok(GB.researchHelp(g,'technology','a',t0+15*H1).ok,'level 10: allowed at 15 h'); }
  { const g=guildAt(3), t0=1e12;
    ok(GB.researchHelp(g,'technology','a',t0).ok&&GB.researchHelp(g,'technology','b',t0+5*H1).ok,'two players help 5 h apart');
    ok(GB.researchHelp(g,'technology','b',t0+6*H1).code==='helped'&&GB.researchView(g,'technology','b',t0+6*H1).helpReadyAt===t0+5*H1+22*H1,'player b is on b\'s own cooldown (22 h at level 3 from b\'s click)');
    ok(GB.researchView(g,'technology','a',t0+6*H1).helpReadyAt===t0+22*H1&&GB.researchView(g,'technology','c',t0+6*H1).helpReadyAt===0,'player a has a\'s own ready time; c never helped');
    ok(GB.researchHelp(g,'technology','a',t0+22*H1).ok&&GB.researchHelp(g,'technology','b',t0+22*H1).code==='helped','at 22 h a can help again, b still waits');
    ok(GB.researchHelp(g,'technology','b',t0+27*H1).ok,'b can help at its own 22 h'); }
  { const g=guildAt(1), t0=1e12;
    ok(GB.researchHelp(g,'technology','a',t0).ok,'level 1: a helps (24 h cooldown)');
    g.buildings.technology.level=5;   // levels up during the cooldown: level 5 = 20 h
    ok(GB.researchHelp(g,'technology','a',t0+20*H1).code==='helped'&&GB.researchView(g,'technology','a',t0+20*H1).helpReadyAt===t0+24*H1,'the building levels up mid-cooldown: the running cooldown keeps its click level (still 24 h)');
    ok(GB.researchHelp(g,'technology','a',t0+24*H1).ok,'allowed at 24 h');
    ok(GB.researchView(g,'technology','a',t0+24*H1).helpReadyAt===t0+44*H1&&GB.researchHelp(g,'technology','a',t0+44*H1-1).code==='helped'&&GB.researchHelp(g,'technology','a',t0+44*H1).ok,'the next click uses the new level: 20 h'); }
  { const g=guildAt(10), t0=1e12; g.researchHelp={technology:{old:t0}};   // a click saved before v1569 (no cooldown entry)
    ok(GB.researchHelp(g,'technology','old',t0+15*H1).code==='helped'&&GB.researchView(g,'technology','old',t0).helpReadyAt===t0+24*H1&&GB.researchHelp(g,'technology','old',t0+24*H1).ok,'a click saved before v1569 keeps its 24 h');
    GB.researchHelp(g,'technology','x',t0+30*H1); g.researchHelp.technology.gone=t0; g.researchHelpCd.technology.gone=15*H1;
    GB.researchHelp(g,'technology','y',t0+48*H1);
    ok(!('gone' in g.researchHelp.technology)&&!('gone' in g.researchHelpCd.technology)&&('x' in g.researchHelp.technology),'stale entries are pruned at the longest cooldown (24 h), both maps'); }
  ok(GB.researchHelp(guildAt(1),'technology','z',1e12)&&GB.RESEARCH_HELP_MS===H1,'the help amount stays 1 hour');

  // ---- 2. wording ----
  const today=/today/i;
  const help=['gbld.help','gbld.help_again_in','gbld.hm','err.help_building_again_in','gbld.about_technology'];
  ok(help.every(k=>typeof EN[k]==='string'&&!today.test(EN[k]))&&EN['gbld.help_again_in']==='Help again in {time}'&&EN['err.help_building_again_in']==='You can help this building again in {time}.'&&!/once a day/.test(EN['gbld.about_technology']),'English Help texts never say "today" / "once a day"',help.map(k=>EN[k]));
  for(const c of CODES){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    ok(help.every(k=>typeof L[k]==='string'&&L[k]&&(String(L[k]).match(/\{[a-z]+\}/g)||[]).sort().join()===(EN[k].match(/\{[a-z]+\}/g)||[]).sort().join()),c+': every Help text translated with the same {vars}'); }
  const rowsSrc=html.slice(html.indexOf('const GB_RES_FX='),html.indexOf('let _gbResTick=0;'));
  ok(rowsSrc.length>500&&!/gbld\.helped_today|helpedToday/.test(rowsSrc)&&/helpReadyAt/.test(rowsSrc)&&/gbld\.help_again_in/.test(rowsSrc),'the page\'s Help button reads helpReadyAt, never the "Helped today" text');
  const route=srv.slice(srv.indexOf("if(p==='/api/guild/research/help'"),srv.indexOf("if(p==='/api/guild/embassy/upgrade'"));
  ok(route.length>200&&!/already helped today/i.test(route)&&/You can help this building again in /.test(route),'the server refusal no longer says "today"');
  ok(JSON.stringify(EC.errorInfo('You can help this building again in 5h 12m.'))===JSON.stringify({code:'help_building_again_in',vars:{time:'5h 12m'}}),'the refusal carries its translation code and time');

  // ---- 3. the page draws the countdown from helpReadyAt ----
  { const ctx={escapeHTML:s=>String(s),gbName:k=>k,gbShort:n=>String(n),fmtDur:ms=>String(ms),Date:{now:()=>NOW}};
    let NOW=0; Object.defineProperty(ctx,'Date',{value:{now:()=>NOW}});
    ctx.ewT=(k,v)=>String(EN[k]==null?k:EN[k]).replace(/\{(\w+)\}/g,(m,n)=>v&&v[n]!=null?v[n]:m);
    vm.createContext(ctx); vm.runInContext(rowsSrc+';this.gbResearchRows=gbResearchRows;this.gbHelpHM=gbHelpHM;',ctx);
    const g=guildAt(4), t0=1e12; GB.researchHelp(g,'technology','me',t0);
    NOW=t0+(21*H1-(5*H1+12*M1));   // 5 h 12 m left of level 4's 21 h
    const R=GB.researchView(g,'technology','me',NOW), b=ctx.gbResearchRows({research:{technology:R},canManage:false},'technology').match(/<button[^>]*data-gbhelp[^>]*>([^<]*)<\/button>/);
    ok(b&&b[1]==='Help again in 5h 12m'&&/disabled/.test(b[0])&&b[1]==='Help again in '+fmtHM(R.helpReadyAt-NOW),'the button shows "Help again in 5h 12m", disabled - the countdown matches helpReadyAt',b&&b[0]);
    NOW=R.helpReadyAt; const R2=GB.researchView(g,'technology','me',NOW), b2=ctx.gbResearchRows({research:{technology:R2},canManage:false},'technology').match(/<button[^>]*data-gbhelp[^>]*>([^<]*)<\/button>/);
    ok(b2&&b2[1]==='Help'&&!/disabled/.test(b2[0]),'at helpReadyAt the button is "Help" again',b2&&b2[0]);
    ok(ctx.gbHelpHM(15*H1)==='15h 0m'&&ctx.gbHelpHM(1)==='0h 1m','the time reads hours and minutes (never 0 m while still waiting)'); }

  // ---- 4. over HTTP ----
  const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
  const dbFile=path.join(temp,'db.json'); let base;
  const start=async()=>{ const port=await freePort(); base='http://127.0.0.1:'+port;
    proc=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',SIM_WORKERS:'0',PORT:String(port),DB_FILE:dbFile}});
    for(const e=Date.now()+60000;Date.now()<e;){ if(proc.exitCode!==null) throw Error('server stopped'); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await new Promise(r=>setTimeout(r,100)); } throw Error('no start'); };
  const stop=async()=>{ if(!proc) return; const c=proc; proc=null; if(c.exitCode!==null) return; const d=new Promise(r=>c.once('exit',r)); c.kill(); await d; };
  const call=async(tok,route,body)=>{ const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-token':tok},body:body?JSON.stringify(body):undefined}); let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; };
  await start();
  const guest=async n=>{ const g=(await call('','/api/guest',{deviceId:'ghelp1569-'+n+'-'+Date.now()})).data; await call(g.token,'/api/ledger'); return {token:g.token,id:g.profile.id}; };
  const A=await guest('a'), B=await guest('b');
  await new Promise(r=>setTimeout(r,400)); await stop();
  const clickAt=Date.now()-(H1+M1);   // A helped 1 h 1 m ago at level 1 (24 h): 22 h 59 m left
  { const w=JSON.parse(fs.readFileSync(dbFile,'utf8')); w.guilds=w.guilds||{};
    w.guilds.gh={id:'gh',name:'Help Hall',members:[A.id,B.id],leader:A.id,level:4,exp:100000,buildings:{technology:{level:1}},
      research:{technology:{lv:{},help:{},run:{line:'academy',to:1,startAt:Date.now(),endsAt:Date.now()+100*H1}}},researchHelp:{technology:{[A.id]:clickAt}},researchHelpCd:{technology:{[A.id]:24*H1}}};
    w.users[A.id].guildId='gh'; w.users[B.id].guildId='gh'; fs.writeFileSync(dbFile,JSON.stringify(w)); }
  await start();
  const r1=await call(A.token,'/api/guild/research/help',{building:'technology'});
  ok(r1.status===400&&r1.data.code==='helped'&&r1.data.readyAt===clickAt+24*H1,'HTTP: A is refused with A\'s own ready time',r1.data);
  ok(/^You can help this building again in 22h (59|58)m\.$/.test(r1.data.error||'')&&r1.data.errCode==='help_building_again_in'&&r1.data.errVars&&/^22h/.test(r1.data.errVars.time),'HTTP: "You can help this building again in 22h 59m." with its code - no "today"',r1.data);
  const mine=(await call(A.token,'/api/guild/mine')).data; const RA=mine&&mine.guild&&mine.guild.embassy&&mine.guild.embassy.research&&mine.guild.embassy.research.technology;
  ok(RA&&RA.helpReadyAt===r1.data.readyAt&&RA.helpedToday===true,'HTTP: the guild view\'s helpReadyAt = the refusal\'s readyAt',RA&&{helpReadyAt:RA.helpReadyAt,readyAt:r1.data.readyAt});
  const r2=await call(B.token,'/api/guild/research/help',{building:'technology'});
  ok(r2.data.ok===true,'HTTP: B has B\'s own cooldown and can help',r2.data);
  const r3=await call(B.token,'/api/guild/research/help',{building:'technology'});
  ok(r3.status===400&&r3.data.code==='helped'&&Math.abs(r3.data.readyAt-(Date.now()+24*H1))<120000,'HTTP: B now waits 24 h from B\'s click (level 1)',r3.data);
  console.log('PASS test_guild_help_cd_1569: '+P+' checks');
}catch(e){ console.error('FAIL test_guild_help_cd_1569: '+(e&&e.message||e)); process.exitCode=1; }
finally{ if(proc){ try{ proc.kill(); }catch(_){} } try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(_){} } })();
