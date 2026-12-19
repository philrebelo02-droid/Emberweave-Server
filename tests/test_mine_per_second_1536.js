'use strict';
// v1536 (Phil 14 Dec 2026) - world mines:
//  ASK 9  "Left in the mine" counts the squads mining it, and mining is per second ("It's mining done per second"): a retreat at the
//         mine brings home what was mined up to that second (floor), a full trip pays its haul once, a retreat on the way out takes nothing.
//  ASK 10 "I never received any mail when retreating from the mine": a retreat (or a turn-back) puts ONE report in the Mines tab, on top.
//  ASK 11 "If the mine has 15% or less ore left it disappears and another mine spawns another spot in the world of that level" / "If you
//         retreat" / "You can mine until its zero": checked when the LAST squad leaves; same level + ore, a free spot, starts full;
//         squads still on the way turn back; mines per level unchanged.
// Part A runs the server's own stock code (sliced from server.js) in a vm; part B is a real server (short fixture marches); part C the page's mail.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),os=require('node:os'),net=require('node:net');
const {spawn}=require('node:child_process');
const ROOT=path.join(__dirname,'..');
const SRC=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
let pass=0; const ok=(c,m)=>{ assert.ok(c,m); pass++; console.log('  ok '+m); };
const between=(s,a,b)=>{ const i=s.indexOf(a); assert.ok(i>=0,'missing '+a.slice(0,60)); const j=s.indexOf(b,i); assert.ok(j>i,'missing '+b.slice(0,60)); return s.slice(i,j); };
const fnText=(s,head)=>{ const i=s.indexOf(head); assert.ok(i>=0,'missing '+head); let d=0,j=head.endsWith('{')?i+head.length-1:s.indexOf(')',i+head.length-1)+1; j=s.indexOf('{',j); for(;j<s.length;j++){ const c=s[j]; if(c==='{')d++; else if(c==='}'){ d--; if(!d) return s.slice(i,j+1); } } throw Error('unbalanced '+head); };

// ---------------- A. the stock code itself ----------------
const WORLD_MINES=require('../server/world-mines.js');
function sandbox(){
  const ctx={DB:{users:{}},WORLD_MINES,MINE_HAUL:require('../server/mine-haul.js'),WORLD_LOCATION:require('../server/world-location.js'),console,Math,Object,Number,String,Array,JSON,Set,Map,Infinity,
    marchListTrim:(l)=>l,_dp:()=>{},GUILD_BLD:{blockedKeys:()=>[],guildMineKeys:()=>[]},FOOT:0};
  vm.createContext(ctx);
  vm.runInContext(between(SRC,'const MINE_HAULS=3;','function worldView(u,now){')
    +fnText(SRC,'function worldBlockedKeys(u,now){')
    +between(SRC,'let _mineUndo=null;','function worldMineMarches(')
    +fnText(SRC,'function worldMineMarches(u,now=Date.now()){')
    +';this.mineHaulBase=mineHaulBase;this.mineTotal=mineTotal;this.mineLeft=mineLeft;this.mineFree=mineFree;this.mineMiningOf=mineMiningOf;this.mineStockState=mineStockState;'
    +'this.mineMarchMined=mineMarchMined;this.mineMarchRelease=mineMarchRelease;this.mineMoveIfLow=mineMoveIfLow;this.mineFieldLive=mineFieldLive;this.mineNodeLive=mineNodeLive;'
    +'this.mineShared=mineShared;this.worldMineMarches=worldMineMarches;this.MINE_MOVE_AT=MINE_MOVE_AT;',ctx);
  return ctx;
}
{
  const S=sandbox(), now0=Date.now(), ep=WORLD_MINES.epochAt(now0), field=WORLD_MINES.field(ep);
  const node=field.find(n=>n.level===3), haul=S.mineHaulBase(3), total=S.mineTotal(node), G=600000;
  ok(total===haul*3,'a mine holds three hauls ('+total+')');
  const st=S.mineStockState(ep), mining=S.mineMiningOf(st);
  // a squad reaches the mine at now0 and mines one haul over G ms
  const reach=now0, A={id:'mA',node,depart:now0-60000,reachAt:reach,gatherFullMs:G,haul,take:haul,arriveAt:reach+G,homeAt:reach+G+60000};
  S.mineShared(mining,A.id,{n:node.id,at:reach,g:G,haul,take:haul});
  ok(S.mineLeft(node,ep,reach-1000)===total,'before the squad reaches the mine nothing is gone');
  ok(S.mineLeft(node,ep,reach+G/2)===total-Math.floor(haul/2),'half way through mining, "left" is down by half a haul (per second, live)');
  ok(S.mineLeft(node,ep,reach+G/4)>S.mineLeft(node,ep,reach+G/4+1000),'"left" keeps dropping second by second');
  ok(S.mineFree(node,ep)===total-haul,'a new send sees only what no squad holds (stock - reservations)');
  // retreat at 50 %
  const half=S.mineMarchMined(A,reach+G/2);
  ok(half===Math.floor(haul/2),'a retreat at 50% of mining brings home floor(haul/2) = '+half);
  st.used[node.id]=(st.used[node.id]|0)+half; S.mineMarchRelease(A);
  ok(!mining[A.id],'the retreat releases the reservation');
  ok(S.mineLeft(node,ep,reach+G)===total-half,'the mine is down by exactly what came home, and keeps the rest');
  // a full trip: pays its take once, no double count
  const B={id:'mB',node,depart:now0,reachAt:reach+1000,gatherFullMs:G,haul,take:haul,arriveAt:reach+1000+G,homeAt:reach+1000+G+60000};
  S.mineShared(mining,B.id,{n:node.id,at:B.reachAt,g:G,haul,take:haul});
  const beforeEnd=S.mineLeft(node,ep,B.arriveAt);
  ok(S.mineMarchMined(B,B.arriveAt)===haul,'a full trip has mined one whole haul at the end');
  st.used[node.id]+=haul; S.mineMarchRelease(B);
  ok(S.mineLeft(node,ep,B.arriveAt+5000)===beforeEnd&&beforeEnd===total-half-haul,'full trip: left is the same just before and after it settles (counted once)');
  // a retreat on the way out takes nothing
  const C={id:'mC',node,depart:now0,reachAt:now0+999999,gatherFullMs:G,haul,take:haul};
  ok(S.mineMarchMined(C,now0+5000)===0,'a retreat before reaching the mine mined nothing');
  // two squads cannot take ore that is not there; mining down to zero
  const free=S.mineFree(node,ep); S.mineShared(mining,'mD',{n:node.id,at:now0+10,g:G,haul,take:Math.min(haul,free)});
  ok(S.mineFree(node,ep)===Math.max(0,free-haul),'a second squad reserves only what is free');
  S.mineShared(mining,'mE',{n:node.id,at:now0+10,g:G,haul,take:Math.min(haul,S.mineFree(node,ep))});
  ok(S.mineFree(node,ep)===0,'with every ore reserved a further send is refused (free 0) - "you can mine until its zero"');
  ok(/mineFree\(node,epoch\)<=0\) return \{ok:false,error:'That mine is empty/.test(SRC),'the start route refuses a send when nothing is free (the existing small message)');
}
{ // ASK 11: the last squad out of a mine at <= 15 % moves it
  const S=sandbox(), now=Date.now(), ep=WORLD_MINES.epochAt(now), field=WORLD_MINES.field(ep);
  const idx=field.findIndex(n=>n.level===4), node=field[idx], total=S.mineTotal(node), haul=S.mineHaulBase(4), st=S.mineStockState(ep), mining=S.mineMiningOf(st);
  const perLevel=f=>{ const c={}; for(const n of f) c[n.level+':'+n.res]=(c[n.level+':'+n.res]|0)+1; return JSON.stringify(Object.entries(c).sort()); };
  const before=perLevel(S.mineFieldLive(ep));
  st.used[node.id]=total-Math.floor(total*0.16);
  ok(S.mineMoveIfLow(node,now)===false,'16% left: the mine stays');
  // a squad still mining keeps it in place even at <= 15 %
  st.used[node.id]=total-Math.floor(total*0.15);
  S.mineShared(mining,'mX',{n:node.id,at:now-1000,g:600000,haul,take:Math.floor(total*0.15)});
  ok(S.mineMoveIfLow(node,now)===false,'15% left but another squad is still mining: it stays until the last one leaves');
  // a squad on its way (reaches later)
  const U={id:'uW',worldMineMarches:[{id:'mW',node,heroIds:['a'],depart:now-2000,reachAt:now+50000,gatherFullMs:600000,haul,take:haul,arriveAt:now+650000,homeAt:now+700000,resolved:false}]};
  S.mineShared(mining,'mW',{n:node.id,at:now+50000,g:600000,haul,take:haul});
  delete mining.mX; st.used[node.id]=total-Math.floor(total*0.15);
  ok(S.mineMoveIfLow(node,now)===true,'the last squad leaves at 15% left: the mine moves');
  const live=S.mineFieldLive(ep), moved=live[idx];
  ok(moved.id===node.id+'r1'&&moved.level===node.level&&moved.res===node.res&&moved.region===node.region,'one new mine of the same level, ore and zone ('+moved.id+')');
  ok(moved.gx!==node.gx||moved.gy!==node.gy,'it stands somewhere else ('+node.gx+','+node.gy+' -> '+moved.gx+','+moved.gy+')');
  ok(S.mineLeft(moved,ep,now)===total,'the new mine starts full');
  ok(!S.mineNodeLive(node.id,now)&&S.mineNodeLive(moved.id,now),'the old mine is gone from the field, the new one is there');
  ok(perLevel(live)===before&&live.length===field.length,'mines per level (and ore) unchanged: '+live.length);
  const keys=new Set(); let clash=false; for(const n of live) for(const k of WORLD_MINES.cellKeys(n.gx,n.gy)){ if(keys.has(k)) clash=true; keys.add(k); }
  ok(!clash,'the new spot shares no square with another mine');
  ok(!mining.mW,'the squad on its way lost its reservation');
  S.worldMineMarches(U,now+1000); const w=U.worldMineMarches[0];
  ok(w.resolved&&w.mineGone&&w.receipt.recalled&&w.receipt.granted===0&&w.homeAt<=now+2000+2000,'a squad still on its way turns back: nothing mined, home from where it was');
  ok(S.mineMoveIfLow(moved,now)===false,'the new mine (full) does not move');
  // restart: everything lives in DB.mineStock
  const S2=sandbox(); S2.DB.mineStock=JSON.parse(JSON.stringify(S.DB.mineStock));
  ok(S2.mineFieldLive(ep)[idx].id===moved.id&&S2.mineFieldLive(ep)[idx].gx===moved.gx,'the move survives a restart (DB.mineStock.moved)');
  // the next field (epoch) starts clean
  const S3=sandbox(); S3.DB.mineStock=JSON.parse(JSON.stringify(S.DB.mineStock));
  ok(S3.mineFieldLive(ep+1)[idx].id===WORLD_MINES.field(ep+1)[idx].id,'the next 8-hour field resets the moves with the stock');
}
ok(/if\(partial\)\{ const travel=/.test(SRC)&&/partial=now<march\.arriveAt;/.test(SRC),'a retreat at the mine fights and settles what was mined (recall route)');
ok(/granted=partial\?Math\.floor\(take\*minerMul\)/.test(SRC),'a partial haul pays floor(mined x bonus)');
ok(/mineMarchRelease\(march\); mineMoveIfLow\(march\.node,now\);/.test(SRC),'every settle (trip end, retreat) releases and runs the 15% check');

// ---------------- C. the page: one mail on top of the Mines tab ----------------
{
  const html=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
  const EN=JSON.parse(fs.readFileSync(path.join(ROOT,'lang','en.json'),'utf8'));
  const ctx={G:{mail:{inbox:[],war:[],mines:[{subj:'old',t:1}],scouts:[]},res:{}},HERO_TYPES:{vael:{name:'Vael'}},Date,Math,Object,JSON,Array,String,Number,
    ewT:(k,v)=>String(EN[k]||k).replace(/\{(\w+)\}/g,(_,x)=>v&&x in v?v[x]:'{'+x+'}'),mnResName:r=>r,mnResIcon:()=>'*',langMsg:x=>x,langErrNote:()=>{},
    ensureMail(){},updateMailBadges(){},updateHubChrome(){},saveG(){},rptCollected(){},adoptLedger(){},MAIL_CAP:{mines:100}};
  vm.createContext(ctx);
  vm.runInContext(between(html,'const MINE_MAIL_FORMATS={','const MINE_MAIL_LEGACY_DICTS=')+fnText(html,'function mineRetreatMail(m,r){')
    +fnText(html,'function mineMailText({res,kind,amount,extra,error,level,cap,lost,by}){')+fnText(html,'function addMineResultMail(')+fnText(html,'function addMail(kind,m){')
    +fnText(html,'function mineLabel(m){')+';this.mineRetreatMail=mineRetreatMail;',ctx);
  // an old-style mine mail (text only, from before v1422) is still recognised; the newer reports have no old-style text and must not break the tab
  { const RES=[['iron'],['crystal'],['silver'],['coal']], lx={RES,mnResIcon:()=>'*',Object,Map,JSON,String,Array}; vm.createContext(lx);
    vm.runInContext(between(html,'const MINE_MAIL_FORMATS={','function mineCapMore(')+between(html,'const MINE_MAIL_LEGACY_DICTS=','function mineMailText(')+'let mineLegacyIndex;'+fnText(html,'function mineLegacyMailSource(mail){')+';this.src=mineLegacyMailSource;this.dicts=MINE_MAIL_LEGACY_DICTS;',lx);
    const I='{i:u:mode-mine} ', fill=(s,v)=>s.replace(/\{(\w+)\}/g,(_,k)=>v[k]??''); let bad=[];
    for(const d of lx.dicts) for(const [res] of RES){ const v={res:d['res.'+res],amt:'* 37',hut:d['bld.witches_hut']};
      let r; try{ r=lx.src({from:I+fill(d['mine.res_mine'],v),subj:I+fill(d['mine.cleared'],v),body:fill(d['mine.cleared_body'],v)}); }catch(e){ r={err:e.message}; }
      if(!r||r.res!==res||r.kind!=='cleared') bad.push([d['mine.cleared'],res,r]); }
    ok(lx.dicts.length>1&&!bad.length,'old-style mine mails are recognised in all '+lx.dicts.length+' old texts x 4 ores: '+JSON.stringify(bad.slice(0,2))); }
  const m={res:'iron',mineLevel:3,serverMineId:'mm1'};
  ctx.mineRetreatMail(m,{ok:true,recalled:true,partial:true,won:true,granted:118,mined:118,injuries:[{key:'vael',before:10000,after:7400}]});
  ctx.mineRetreatMail(m,{ok:true,recalled:true,granted:118});   // the same retreat again (a retry) is not mailed twice
  const top=ctx.G.mail.mines[0];
  ok(ctx.G.mail.mines.length===2&&top.subj.includes('Retreated'),'retreat -> ONE mail in the Mines tab, newest on top: '+top.subj);
  ok(top.body.includes('Lv 3')&&top.body.includes('118')&&top.body.includes('Vael -26%'),'the mail names the mine, what came home and the HP lost: '+top.body);
  const e={res:'coal',mineLevel:2,serverMineId:'mm2'}; ctx.mineRetreatMail(e,{ok:true,recalled:true,granted:0,mined:0});
  ok(/Nothing was brought home/.test(ctx.G.mail.mines[0].body),'a retreat on the way out says nothing was mined');
  const g={res:'coal',mineLevel:2,serverMineId:'mm3'}; ctx.mineRetreatMail(g,{ok:true,recalled:true,mineGone:true,granted:0});
  ok(/ran dry/.test(ctx.G.mail.mines[0].subj),'a turn-back from a mine that moved is mailed too');
  ok(/api\('\/api\/world\/mine\/recall','POST',\{marchId:m\.serverMineId,requestId:'rc'\+m\.serverMineId\}\)\.then\(r=>\{ if\(r&&r\.ok\) mineRetreatMail\(m,r\); \}\)/.test(html),'Retreat mails the server\'s answer');
  ok(/\/\^\(attack\|siege\|embattack\|group\)\$\/\.test\(lm\.ctype\|\|''\)&&!hasWarMail\(marchId\)\)\{ addMail\('war'/.test(html),'an attack that is recalled gets a War report too (its normal end mails one)');
  for(const c of ['es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi']){ const L=JSON.parse(fs.readFileSync(path.join(ROOT,'lang',c+'.json'),'utf8'));
    assert.ok(['mine.retreated','mine.retreat_hauled','mine.retreat_empty','mine.retreat_held','mine.gone','mine.gone_body','mine.hp_lost','march.retreat_war_body'].every(k=>L[k]&&L[k]!==EN[k]),c); }
  ok(true,'the mail lines are in all 15 languages');
}

// ---------------- B. a real server: send -> left drops; retreat at the mine -> partial haul; retreat -> reservation released ----------------
async function freePort(){ const s=net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const p=s.address().port; await new Promise(r=>s.close(r)); return p; }
(async()=>{
  if(process.env.MINE1536_NO_SERVER){ console.log('test_mine_per_second_1536.js: '+pass+' checks passed (part B skipped)'); return; }   // a quick check of parts A + C only
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-mine1536-')), db=path.join(dir,'db.json'), port=await freePort(), base='http://127.0.0.1:'+port;
  let child=null; const MS=6000;
  const request=async(method,route,data,token)=>(await fetch(base+route,{method,headers:{...(token?{'x-token':token}:{}),...(data?{'content-type':'application/json'}:{})},body:data?JSON.stringify(data):undefined})).json();
  const start=async(admin)=>{ child=spawn(process.execPath,['server.js'],{cwd:ROOT,windowsHide:true,stdio:'ignore',env:{...process.env,PORT:String(port),DB_FILE:db,ADMIN_IDS:admin||'',
      REG_PER_MIN:'200',REG_ACCOUNTS_PER_IP:'200',NODE_ENV:'test',WORLD_MINE_TEST_MS:String(MS),}});
    for(const t0=Date.now();Date.now()-t0<60000;){ if(child.exitCode!==null) throw Error('server exited'); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await new Promise(r=>setTimeout(r,100)); } throw Error('no server'); };
  const stop=async()=>{ if(!child) return; const c=child; child=null; c.kill(); await new Promise(r=>{ if(c.exitCode!==null) r(); else { c.once('exit',r); setTimeout(r,3000); } }); };
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  try{
    await start(); const admin=await request('POST','/api/register',{name:'mine1536',pass:'password1'}); assert.ok(admin.token); await sleep(700); await stop();
    await start(admin.profile.id);
    const grant=await request('POST','/api/admin/led-grant',{userId:admin.profile.id,unlock:['vael','sylthaine','vireo','kharos','umbris','lumi'],heroKeys:['vael','sylthaine','vireo','kharos','umbris','lumi'],px:900000,heroXp:200000},admin.token);
    assert.equal(grant.ok,true,JSON.stringify(grant));
    const map=await request('GET','/api/world/mines',null,admin.token); assert.equal(map.ok,true);
    const node=map.nodes.find(n=>n.level===1), total=node.total;
    // 1) send -> left drops while they mine
    const s1=await request('POST','/api/world/mine/start',{mineId:node.id,heroIds:['vael','sylthaine','vireo'],requestId:'m1536-a'},admin.token);
    assert.equal(s1.ok,true,JSON.stringify(s1)); ok(s1.take===s1.haul&&s1.gatherFull===MS,'start answers the reserved take ('+s1.take+') and the full gather time');
    await sleep(Math.max(0,s1.depart+s1.travel+MS*0.5-Date.now()));
    const mid=(await request('GET','/api/world/mines',null,admin.token)).nodes.find(n=>n.id===node.id);
    ok(mid.left<total&&Array.isArray(mid.drain)&&mid.drain.length===1,'while mining, "left" has dropped ('+mid.left+' of '+total+') and the field lists the squad on it');
    // 2) retreat at the mine -> part of a haul; the mine down by exactly that
    const r1=await request('POST','/api/world/mine/recall',{marchId:s1.marchId,requestId:'m1536-rc1'},admin.token);
    assert.equal(r1.ok,true,JSON.stringify(r1));
    ok(r1.recalled&&r1.partial&&r1.won===true,'a retreat at the mine fights the guardians then (won)');
    ok(r1.mined>0&&r1.mined<s1.haul&&r1.granted===Math.floor(r1.mined),'it brings home what was mined so far: '+r1.mined+' of '+s1.haul+' (granted '+r1.granted+')');
    const after=(await request('GET','/api/world/mines',null,admin.token)).nodes.find(n=>n.id===node.id);
    ok(after.left===total-r1.mined&&!after.drain,'the mine is down by exactly what came home; the reservation is gone ('+after.left+')');
    const again=await request('POST','/api/world/mine/recall',{marchId:s1.marchId,requestId:'m1536-rc1'},admin.token);
    ok(again.granted===r1.granted,'a retried retreat pays nothing twice');
    // 3) retreat on the way out -> nothing, reservation released
    await sleep(Math.max(0,r1.homeAt?r1.homeAt-Date.now()+300:MS+300));
    const node2=map.nodes.filter(n=>n.level===1)[1];
    const s2=await request('POST','/api/world/mine/start',{mineId:node2.id,heroIds:['kharos','umbris','lumi'],requestId:'m1536-b'},admin.token);
    assert.equal(s2.ok,true,JSON.stringify(s2));
    const r2=await request('POST','/api/world/mine/recall',{marchId:s2.marchId,requestId:'m1536-rc2'},admin.token);
    ok(r2.ok&&r2.recalled&&r2.granted===0&&r2.mined===0,'a retreat on the way out mines nothing');
    const n2=(await request('GET','/api/world/mines',null,admin.token)).nodes.find(n=>n.id===node2.id);
    ok(n2.left===n2.total&&!n2.drain,'its reservation is released (the mine is full again)');
    console.log('test_mine_per_second_1536.js: '+pass+' checks passed, 0 failed');
  } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} }
})().catch(e=>{ console.error(e); process.exit(1); });
