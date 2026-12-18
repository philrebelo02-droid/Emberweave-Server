// v1569 - Guild Shop prices (Phil 18 Dec 2026 ~07:0x ET: "Should take 4 days to get a attack card about to make it 2500 coins";
// ~07:1x ET: "Teleport cards 1000"). Slot 14 Attack Card 1000 -> 2500 guild coins (still once a week); slot 12 Teleport Scroll
// 1200 -> 1000 guild coins (still a 72 h cooldown); slot 13 Wild Teleport Scroll stays 600. Real server on a free port + temp DB:
//  - client GUILD_SHOP and server GUILD_SHOP_SRV show the same prices (2500 / 1000 / 600);
//  - Attack Card: 2499 coins is refused and nothing is taken; 2500 buys it, takes 2500, +1 card; the weekly limit still holds;
//  - Teleport Scroll: 999 coins is refused and nothing is taken; 1000 buys it, takes 1000, +1 scroll; the 72 h cooldown still holds.
// Asserts (non-zero exit). Fails on live v1567 (Attack Card 1000, Teleport Scroll 1200).
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gsp1569-')), dbFile=path.join(dir,'db.json');
let port,base,child,token,id,pass=0; const ok=(c,m)=>{ assert(c,m); pass++; }, delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100);} throw new Error('server did not start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db,db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
let rid=0; const buy=what=>call('/api/shop/buy',{what,requestId:'gsp-'+(++rid)});
const cards=()=>((disk().users[id].led.cards||{}).attack|0), tele=()=>(((disk().users[id].worldTravel||{}).teleScrolls)|0);
(async()=>{ try{
  // 1. client and server show the same price
  const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const m=srv.match(/const GUILD_SHOP_SRV=(\{[^\n]*?\});/); ok(m,'server defines GUILD_SHOP_SRV'); const S=Function('return '+m[1])();
  const block=html.slice(html.indexOf('const GUILD_SHOP=['),html.indexOf('];',html.indexOf('const GUILD_SHOP=[')));
  const C={}; for(const x of block.matchAll(/\{name:'([^']*)',desc:'[^']*',cost:(\d+),server:'gshop:(\d+)'/g)) C[+x[3]]={name:x[1],cost:+x[2]};
  ok(S[14]&&S[14].attackCard===1&&S[14].cost===2500,'server: Attack Card (slot 14) costs 2500 guild coins (is '+(S[14]&&S[14].cost)+')');
  ok(C[14]&&C[14].name==='Attack Card'&&C[14].cost===2500,'client: Attack Card shows 2500 guild coins (shows '+(C[14]&&C[14].cost)+')');
  ok(S[12]&&S[12].tele===1&&S[12].cost===1000,'server: Teleport Scroll (slot 12) costs 1000 guild coins (is '+(S[12]&&S[12].cost)+')');
  ok(C[12]&&C[12].name==='Teleport Scroll'&&C[12].cost===1000,'client: Teleport Scroll shows 1000 guild coins (shows '+(C[12]&&C[12].cost)+')');
  ok(S[13]&&S[13].wild===1&&S[13].cost===600&&C[13]&&C[13].cost===600,'Wild Teleport Scroll (slot 13) unchanged at 600 on both sides');
  ok(/const GSHOP_WEEK_LIMIT=\{[^}]*\b14:1\b/.test(srv),'the Attack Card weekly limit is still 1');
  ok(/const GSHOP_COOLDOWN_MS=\{[^}]*\b12:72\*3600000/.test(srv),'the Teleport Scroll cooldown is still 72 h');

  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'gsp1569-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  // 2. Attack Card: 2499 refused, nothing taken
  await editDB((db,u)=>{ u.led.guildCoins=2499; db.guilds=db.guilds||{}; db.guilds.gsp={id:'gsp',name:'Price Guild',members:[id],level:7,exp:0}; u.guildId='gsp'; });
  const a0=await buy('gshop:14'), La0=await led();
  ok(a0.data.ok===false&&/Not enough guild coins/.test(a0.data.error||''),'Attack Card at 2499 coins is refused ('+(a0.data.error||'ok')+')');
  ok(La0.guildCoins===2499&&cards()===0,'the refused buy takes nothing (coins '+La0.guildCoins+', cards '+cards()+')');
  // 3. at 2500 the buy works: -2500, +1 card
  await editDB((db,u)=>{ u.led.guildCoins=2500; });
  const a1=await buy('gshop:14'), La1=await led();
  ok(a1.data.ok===true&&a1.data.got&&a1.data.got.attackCards===1,'Attack Card at 2500 coins sells ('+(a1.data.error||'ok')+')');
  ok(La1.guildCoins===0&&cards()===1,'it takes 2500 coins and adds 1 attack card (coins '+La1.guildCoins+', cards '+cards()+')');
  // 4. the weekly limit still holds
  await editDB((db,u)=>{ u.led.guildCoins=10000; });
  const a2=await buy('gshop:14'), La2=await led();
  ok(a2.data.ok===false&&/Sold out for this week/.test(a2.data.error||''),'a second Attack Card this week is refused ('+(a2.data.error||'ok')+')');
  ok(La2.guildCoins===10000&&cards()===1,'the sold-out refusal takes nothing (coins '+La2.guildCoins+', cards '+cards()+')');
  await editDB((db,u)=>{ u.led.gshopWk.wk='2000-01-03'; });
  const a3=await buy('gshop:14'), La3=await led();
  ok(a3.data.ok===true&&La3.guildCoins===7500&&cards()===2,'a new week sells one more at 2500 ('+(a3.data.error||'coins '+La3.guildCoins)+')');
  // 5. Teleport Scroll: 999 refused, nothing taken
  await editDB((db,u)=>{ u.led.guildCoins=999; });
  const t0=await buy('gshop:12'), Lt0=await led();
  ok(t0.data.ok===false&&/Not enough guild coins/.test(t0.data.error||''),'Teleport Scroll at 999 coins is refused ('+(t0.data.error||'ok')+')');
  ok(Lt0.guildCoins===999&&tele()===0,'the refused buy takes nothing (coins '+Lt0.guildCoins+', scrolls '+tele()+')');
  // 6. at 1000 the buy works: -1000, +1 scroll
  await editDB((db,u)=>{ u.led.guildCoins=1000; });
  const t1=await buy('gshop:12'), Lt1=await led();
  ok(t1.data.ok===true&&t1.data.got&&t1.data.got.teleScrolls===1,'Teleport Scroll at 1000 coins sells ('+(t1.data.error||'ok')+')');
  ok(Lt1.guildCoins===0&&tele()===1,'it takes 1000 coins and adds 1 teleport scroll (coins '+Lt1.guildCoins+', scrolls '+tele()+')');
  // 7. the 72 h cooldown still holds
  await editDB((db,u)=>{ u.led.guildCoins=10000; });
  const t2=await buy('gshop:12'), Lt2=await led();
  ok(t2.data.ok===false&&/on cooldown/.test(t2.data.error||''),'a second Teleport Scroll right away is on cooldown ('+(t2.data.error||'ok')+')');
  ok(Lt2.guildCoins===10000&&tele()===1&&Lt2.gshopCd&&Lt2.gshopCd[12]>71*3600000&&Lt2.gshopCd[12]<=72*3600000,'nothing taken, about 72 h left ('+(Lt2.gshopCd&&Lt2.gshopCd[12])+' ms)');
  await editDB((db,u)=>{ u.led.gshopCd[12]-=71*3600000; });
  const t3=await buy('gshop:12'); ok(t3.data.ok===false&&/on cooldown/.test(t3.data.error||''),'71 h later it is still on cooldown');
  await editDB((db,u)=>{ u.led.gshopCd[12]-=3600000+60000; });
  const t4=await buy('gshop:12'), Lt4=await led();
  ok(t4.data.ok===true&&Lt4.guildCoins===9000&&tele()===2,'72 h + 1 min later it sells again at 1000 ('+(t4.data.error||'coins '+Lt4.guildCoins)+')');
  // 8. the Wild Teleport Scroll still costs 600
  await editDB((db,u)=>{ u.led.guildCoins=600; });
  const w1=await buy('gshop:13'), Lw1=await led();
  ok(w1.data.ok===true&&Lw1.guildCoins===0,'Wild Teleport Scroll still sells at 600 ('+(w1.data.error||'coins '+Lw1.guildCoins)+')');
  console.log('PASS test_gshop_attack_card_price_1569: '+pass+' checks');
} catch(e){ console.error('FAIL test_gshop_attack_card_price_1569: '+(e&&e.message||e)); process.exitCode=1; }
  finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
