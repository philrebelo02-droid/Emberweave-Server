// v1533 THE DAILY SHOPS (Phil 14 Dec 2026, Open Projects/SHOP PITCH 14DEC2026.md + v2 1-6). Real server on a free port + temp DB, its clock
// moved by the test (clock.cjs: Date = real time + an offset the test sets over IPC), so a game day (09:00 ET) can pass in a second.
//  1. per player, per day: two players get different stock; one player the same stock all day (and after a restart); a new stock after 09:00 ET
//  2. Market one-time buys: SOLD (left 0) after one buy, a second buy is refused, nothing taken; the buy is idempotent (same requestId)
//  3. level scaling at L1 / L30 / L70 / L100: the v3 Market's same 6 slots (gold = half a gold buy, glyphs 500 / 900, hero fragments 20 / 30 / 50 diamonds), Arena / Spire rotating 2/3/4
//  4. Grosk / Zahri (Arena) and Meridian / Oakmir (Spire): 5 fragments for 500 coins, 10 a day each, then refused; the old Arena route shares the count
//  5. re-rolls: rotating unsold slots only, fixed heroes and SOLD slots stay; Market 0.5x..2.5x the gold slot, Arena/Spire 50..250 coins; a 6th is refused
//  6. Spire Coins: Story clear 20 + 5 x stage (first clear x5), Survive 10 a minute, 1,000 a day; a too-early clear, too many minutes, a reused or
//     unknown token pay nothing
//  7. migration: an old ledger (hourly led.market, arenaShopDay, today's Shady buys) opens without a crash and nothing can be bought twice today
//  8. no mythical hero and none of the 4 shop heroes is ever on the Market; no mythical anywhere (40 days x 2 players)
//  9. old routes (/api/market/frag, Shady shields3 / arena coins / teleport x5) answer shop_changed and take nothing
// 10. every new text is in all 16 languages; every new refusal has a code
// Asserts (non-zero exit).
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shops1533-')), dbFile=path.join(dir,'db.json');
const DS=require(path.join(root,'server','daily-shops.js'));
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{if(m&&typeof m.add==='number'){off+=m.add;process.send({off});}});");
/* v1566: T0 is relative to now (it was a fixed 15 Dec 2026, which failed once that day was past: the next reset it saw was before the real
   clock). T0 = 10:30 ET of the latest game day that began (09:00 ET) at least 1.5 h ago, so a game day began exactly 1.5 h before T0; stepped
   back a day while New York changes its clock within 4 days, so the +6 h / +17 h / +24 h steps below land where they say. */
const ET_FMT=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const etOff=t=>{ const g={}; for(const p of ET_FMT.formatToParts(new Date(t))) g[p.type]=+p.value; return Date.UTC(g.year,g.month-1,g.day,g.hour%24,g.minute,g.second)-Math.floor(t/1000)*1000; };   // ET minus UTC (-5 h / -4 h)
const gameDayKey=t=>new Date(t-9*3600000+etOff(t-9*3600000)).toISOString().slice(0,10);   // = server.js nyDayKey
const gameDayStart=t=>{ const [Y,M,D]=gameDayKey(t).split('-').map(Number), loc=Date.UTC(Y,M-1,D,9); return loc-etOff(loc); };   // that day's 09:00 ET
let T0=gameDayStart(Date.now()-1.5*3600000)+1.5*3600000;
for(let i=0;i<10&&etOff(T0)!==etOff(T0+4*86400000);i++) T0=gameDayStart(T0-86400000)+1.5*3600000;
const DAY0=gameDayKey(T0), RESET1=gameDayStart(T0)+86400000;   // the game day at T0 and its next 09:00 ET reset
let port,base,child,log='';
async function start(){ child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(T0+clockAdd),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const t0=Date.now();Date.now()-t0<60000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
let clockAdd=0;
async function advance(ms){ clockAdd+=ms; await new Promise((ok,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); ok(); }); child.send({add:ms}); }); }
const P={};   // players: name -> {token,id}
async function call(who,route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':P[who].token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const ledger=async who=>{ const l=(await call(who,'/api/ledger')).data; return l.ledger||l; };
const shop=async(who,name)=>{ const r=await call(who,'/api/shops/state/'+name); assert(r.data&&r.data.ok,'state '+name+' '+JSON.stringify(r.data).slice(0,200)); return r.data.shop; };
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
async function readDB(){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); await start(); return db; }
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
const INC=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
const pxFor=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };
const MYTHIC=JSON.parse(srv.match(/const POOL_MYTHIC=(\[[^\]]*\])/)[1].replace(/'/g,'"'));
const SHOP4=['grosk','zahri','meridian','oakmir'];
let rq=0; const rid=p=>'t1533-'+p+'-'+(++rq);
const sigs=v=>v.slots.map(s=>s.sig).join('|');

(async()=>{ try{
  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port;
  await start();
  for(const n of ['A','B','C','M']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'shops1533-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id}; await call(n,'/api/ledger'); }
  const setL=(u,L,extra)=>{ u.led.px=pxFor(L); u.led.gold=50000000; u.led.gems=100000; u.coins=50000; u.led.spireCoins=20000; Object.assign(u.led,extra||{}); };
  await editDB(us=>{ setL(us[P.A.id],30); setL(us[P.B.id],30); setL(us[P.C.id],1); setL(us[P.M.id],30); });

  console.log('== 1. per player, per day ==');
  const a1=await shop('A','market'), a2=await shop('A','market'), b1=await shop('B','market');
  ok(a1.level===30&&a1.slots.map(s=>s.s).join()==='g1,g2,fg,fn,h1,h3','L30 Market has the 6 v3 slots ('+a1.slots.map(s=>s.s).join(',')+')');
  ok(sigs(a1)===sigs(a2),'the same player sees the same Market twice');
  ok(sigs(a1)!==sigs(b1),'two players at the same level get different Markets');
  const aA=await shop('A','arena'), bA=await shop('B','arena');
  /* An L30 Arena has 2 rotating slots drawn from 6 weighted items, so two players with their own seeds still get the same pair about 4%
     of the time - comparing just A and B was a flaky check. Instead: the seed is per player (source), the live stock is a full roll, and
     the real roller over 300 players' server-style seeds gives many different stocks with a pair matching only at the odds of the pool. */
  ok(/function shopsSeedOf\(me,name,dk,rr\)\{ return id=>rr\?srvSeed\('shop:'\+name,me\.id,dk,id,'r'\+rr\):srvSeed\('shop:'\+name,me\.id,dk,id\); \}/.test(srv),'the shop seed is per player, per day, per slot (shopsSeedOf: srvSeed shop:<name>, player id, day, slot)');
  ok(aA.slots.filter(s=>!s.fixed).length===2&&bA.slots.filter(s=>!s.fixed).length===2,'an L30 Arena rolls its 2 rotating slots for each player');
  { const crypto=require('crypto'), secret=crypto.randomBytes(32), seed=(...p)=>crypto.createHmac('sha256',secret).update(p.join('|')).digest().readUInt32BE(0)>>>0;   // = server.js srvSeed
    const cx={L:30,gsa:3500,res:350,stamMax:120,shieldGems:150,minLevels:[0,1,5,10,15,20,30,40,50,60,70,80,90],tierName:q=>'T'+q,glyphPairs:()=>[{fam:'ember',slot:0}],heroes:[],fullGlyph:()=>null};
    const stock=id=>DS.rollSlots('arena',cx,DS.slotIds('arena',30),[],sl=>seed('shop:arena',id,DAY0,sl)).filter(s=>!s.fixed).map(s=>s.id).join(), N=300;
    const rolls=[]; for(let i=0;i<N;i++) rolls.push(stock('p'+i));
    let same=0; for(let i=1;i<N;i++) if(rolls[i]===rolls[i-1]) same++;
    ok(new Set(rolls).size>=15&&same/(N-1)<0.12,'players get different Arena rotating items ('+new Set(rolls).size+' different stocks over '+N+' players; next-door players matched '+same+'x of '+(N-1)+')'); }
  const day1=a1.day; ok(day1===DAY0&&a1.nextReset===RESET1,'the view says the day and the next 09:00 ET reset ('+day1+', '+new Date(a1.nextReset).toISOString()+')',{day1,DAY0,nextReset:a1.nextReset,RESET1});
  await advance(6*3600000);   // 16:30 ET, same game day
  ok(sigs(await shop('A','market'))===sigs(a1),'still the same stock six hours later');
  await stop(); await start();
  ok(sigs(await shop('A','market'))===sigs(a1),'still the same stock after a server restart');
  await advance(17*3600000);   // 09:30 ET next day
  const a3=await shop('A','market'); ok(a3.day!==day1&&sigs(a3)!==sigs(a1),'a new game day (09:00 ET) rolls a new Market ('+a3.day+')');
  const day2=a3.day;

  console.log('== 2. Market one-time buys, SOLD, idempotent ==');
  { const v=await shop('A','market'), it=v.slots.find(s=>s.pay==='gold'), g0=(await ledger('A')).gold, req=rid('m');
    const r1=await call('A','/api/shops/buy',{shop:'market',slot:it.s,sig:it.sig,requestId:req});
    ok(r1.data.ok===true&&r1.data.cost===it.price,'buys Market '+it.s+' ('+it.k+') for '+it.price+' gold',r1.data);
    const g1=(await ledger('A')).gold; ok(g0-g1===it.price,'exactly the shown price is taken ('+(g0-g1)+')');
    const r2=await call('A','/api/shops/buy',{shop:'market',slot:it.s,sig:it.sig,requestId:req});
    ok(r2.data.ok===true&&(await ledger('A')).gold===g1,'the same requestId again answers the same and takes nothing more (idempotent)');
    const sold=(await shop('A','market')).slots.find(s=>s.s===it.s); ok(sold.left===0&&sold.sig===it.sig,'the slot shows SOLD (left 0) and keeps its item until the restock');
    const r3=await call('A','/api/shops/buy',{shop:'market',slot:it.s,sig:it.sig,requestId:rid('m')});
    ok(r3.data.ok===false&&r3.data.errCode==='that_item_is_sold_out_for'&&(await ledger('A')).gold===g1,'a second buy is refused (sold out), nothing taken',r3.data);
    const other=v.slots.find(s=>s.s!==it.s&&s.pay==='gold');
    const r4=await call('A','/api/shops/buy',{shop:'market',slot:other.s,sig:it.sig,requestId:rid('m')});
    ok(r4.data.ok===false&&r4.data.errCode==='shop_changed','a buy naming a different item than the slot holds is refused (shop_changed)',r4.data);
  }

  console.log('== 3. level scaling L1 / L30 / L70 / L100 ==');
  for(const L of [1,30,70,100]){
    await editDB(us=>{ setL(us[P.C.id],L); }); await advance(24*3600000);
    const l=await ledger('C'), gsa=l.shop.goldAmount, v=await shop('C','market');
    ok(v.slots.length===6&&v.slots.map(s=>s.s).join()==='g1,g2,fg,fn,h1,h3'&&!(v.locks||[]).length,'L'+L+': Market has the same 6 slots, no level locks ('+v.slots.map(s=>s.s+':'+s.k).join(',')+')');
    const fp=x=>x.off>0?(x.price===DS.dealPrice(x.full,x.off)?x.full:-1):x.price;   /* Phil 15 Dec deals: the full price, a deal at exactly its deal price */
    const half=DS.amt(DS.bracketOf(L).market.g1.price,{L,gsa,res:0,stamMax:0}), top=DS.glyphTopTier(L,[1,5,13,18,24,30,36,43,50,57,65,72,79,86,93,100]), fq=DS.bracketOf(L).market.g1.qtyByTier[top], by=Object.fromEntries(v.slots.map(s=>[s.s,s]));
    ok(['g1','g2'].every(s=>by[s].k==='glyph'&&by[s].qi===top&&by[s].qty===fq&&fq>=1&&fq<=30&&by[s].pay==='gold'&&fp(by[s])===half)&&by.g1.key!==by.g2.key,'L'+L+': '+fq+' '+by.g1.q+' glyph fragments (within 3x of the Diamond Pool) x2 families ('+by.g1.key+' / '+by.g2.key+'), '+half+' gold each');
    ok(by.fg.k==='fullglyph'&&by.fg.qi===top&&by.fg.pay==='gems'&&fp(by.fg)===500&&by.fg.qty>0,'L'+L+': a completed '+by.fg.q+' glyph (your tier) for 500 diamonds');
    ok(by.fn.k==='fullglyph'&&by.fn.qi===Math.min(15,top+1)&&by.fn.pay==='gems'&&fp(by.fn)===900&&by.fn.qty>0,'L'+L+': a completed '+by.fn.q+' glyph (next tier) for 900 diamonds');
    ok(by.h1.k==='hero'&&[1,2].includes(by.h1.stars)&&by.h1.qty>=1&&by.h1.qty<=3&&by.h1.pay==='gems'&&fp(by.h1)===by.h1.qty*({1:20,2:30})[by.h1.stars],'L'+L+': '+by.h1.qty+' fragments of a '+by.h1.stars+'-star hero for '+by.h1.price+' diamonds (20 / 30 each by stars, Phil 14 Dec)');
    ok(by.h3.k==='hero'&&by.h3.stars===3&&by.h3.qty>=1&&by.h3.qty<=2&&by.h3.pay==='gems'&&fp(by.h3)===50*by.h3.qty,'L'+L+': '+by.h3.qty+' fragments of a 3-star hero for '+by.h3.price+' diamonds (50 each)');
    if(L>=10){ const ar=await shop('C','arena'), rot=ar.slots.filter(s=>!s.fixed).length, wantR=DS.rotatingCount(L);
      ok(rot===wantR&&ar.slots.filter(s=>s.fixed).map(s=>s.hero).join()==='grosk,zahri','L'+L+': Arena = Grosk + Zahri + '+wantR+' rotating ('+ar.slots.map(s=>s.id||s.hero).join(',')+')');
      for(const s of ar.slots.filter(s=>!s.fixed)){ if(s.k==='gold') ok(s.amount===3*gsa,'L'+L+' Arena gold pouch = 3 gold buys ('+s.amount+')'); if(s.k==='gems') ok(s.amount===40&&s.price===300&&s.limit===1,'L'+L+' Arena diamonds 40 for 300, 1 a day'); } }
    else ok((await shop('C','arena')).locked===10,'L1: the Arena shop is closed (opens at 10)');
    if(L>=40){ const sp=await shop('C','spire'); ok(sp.slots.filter(s=>!s.fixed).length===DS.rotatingCount(L)&&sp.slots.filter(s=>s.fixed).map(s=>s.hero).join()==='meridian,oakmir'&&!sp.slots.some(s=>s.k==='gems'),'L'+L+': Spire = Meridian + Oakmir + '+DS.rotatingCount(L)+' rotating, never diamonds'); }
    else ok((await shop('C','spire')).locked===40,'L'+L+': the Spire shop is closed (opens at 40)');
  }
  { await editDB(us=>{ setL(us[P.C.id],29); }); await advance(24*3600000); const v29=await shop('C','market');
    await editDB(us=>{ setL(us[P.C.id],30); }); const v30=await shop('C','market');
    ok(v29.slots.length===6&&v30.slots.length===6&&sigs(v29)===sigs(v30),'a level-up mid-day keeps the 6 already rolled (the Market never grows)'); }

  console.log('== 4. Grosk / Zahri / Meridian / Oakmir: 10 a day each ==');
  await editDB(us=>{ setL(us[P.M.id],45); us[P.M.id].led.frags={}; }); await advance(24*3600000);
  for(const [name,f1,f2] of [['arena','grosk','zahri'],['spire','meridian','oakmir']]){
    for(const [slot,hero] of [['f1',f1],['f2',f2]]){
      const v=await shop('M',name), it=v.slots.find(s=>s.s===slot); ok(it.hero===hero&&it.qty===5&&it.price===500&&it.limit===10,name+' '+slot+' = '+hero+' 5 for 500, 10 a day');
      let n=0; for(let i=0;i<12;i++){ const r=await call('M','/api/shops/buy',{shop:name,slot,sig:it.sig,requestId:rid('f')}); if(r.data.ok) n++; else ok(r.data.errCode==='that_item_is_sold_out_for','buy '+(i+1)+' of '+hero+' refused: sold out for today',r.data); }
      ok(n===10&&((await ledger('M')).frags||{})[hero]===50,hero+': exactly 10 buys a day, 50 fragments');
    }
  }
  ok(/groskfrag:\{cost:500,frag:'grosk',n:5,day:10,slot:'f1'\}/.test(srv),'the old Arena route maps Grosk to the same fixed slot');
  { const r=await call('M','/api/arena/shop',{item:'groskfrag',requestId:rid('old')}); ok(r.data.ok===false,'the old Arena route shares today\'s Grosk count (an 11th is refused there too)',r.data); }
  await advance(24*3600000);
  { const it=(await shop('M','arena')).slots.find(s=>s.s==='f1'); const r=await call('M','/api/shops/buy',{shop:'arena',slot:'f1',sig:it.sig,requestId:rid('f')});
    ok(r.data.ok===true&&it.left===10,'the next game day Grosk sells again (10 left)'); }

  console.log('== 5. re-rolls ==');
  { const v=await shop('A','market'); const bought=v.slots.find(s=>s.pay==='gold'&&s.left>0);
    await call('A','/api/shops/buy',{shop:'market',slot:bought.s,sig:bought.sig,requestId:rid('rr')});
    const gsa=(await ledger('A')).shop.goldAmount; let prev=await shop('A','market');
    for(let i=0;i<5;i++){ const g0=(await ledger('A')).gold, cost=prev.rerollCost;
      const want=DS.rerollCost('market',i,gsa,30), slot=DS.marketSlotGold(30,gsa);
      ok(cost===want&&want===DS.nice(Math.max((i+1)*0.5*slot,DS.marketGoldFloor(30)))&&prev.rerollPay==='gold','Market re-roll '+(i+1)+' costs '+(i+1)*0.5+'x the '+slot+'-gold slot ('+cost+')');
      const r=await call('A','/api/shops/reroll',{shop:'market',rr:i,requestId:rid('rr')});
      ok(r.data.ok===true&&g0-(await ledger('A')).gold===cost,'re-roll '+(i+1)+' takes '+cost+' gold',r.data);
      const nv=r.data.shop, keep=nv.slots.find(s=>s.s===bought.s);
      ok(keep&&keep.sig===prev.slots.find(s=>s.s===bought.s).sig&&keep.left===0,'the SOLD slot stays SOLD and unchanged');
      if(i===0) ok(nv.slots.filter(s=>s.s!==bought.s).some(s=>s.sig!==prev.slots.find(x=>x.s===s.s).sig),'the unsold slots got a new roll');
      prev=nv; }
    ok(prev.rerollCost===null&&prev.rr===5,'after 5 re-rolls no cost is offered');
    const r6=await call('A','/api/shops/reroll',{shop:'market',rr:5,requestId:rid('rr')}); ok(r6.data.ok===false&&r6.data.errCode==='shop_no_rerolls','a 6th re-roll is refused',r6.data);
    const rq0=rid('rr'), gA=(await ledger('B')).gold, rB=await call('B','/api/shops/reroll',{shop:'market',rr:0,requestId:rq0}), rB2=await call('B','/api/shops/reroll',{shop:'market',rr:0,requestId:rq0});
    ok(rB.data.ok&&rB2.data.ok&&rB2.data.rr===1&&gA-(await ledger('B')).gold===rB.data.cost,'a re-roll replayed with the same requestId is charged once');
  }
  { await editDB(us=>{ us[P.A.id].coins=50000; }); let v=await shop('A','arena'); const fx=v.slots.filter(s=>s.fixed).map(s=>s.sig).join();
    for(let i=0;i<5;i++){ ok(v.rerollCost===50*(i+1)&&v.rerollPay==='coins','Arena re-roll '+(i+1)+' costs '+(50*(i+1))+' arena coins');
      const c0=(await ledger('A')).arenaCoins, r=await call('A','/api/shops/reroll',{shop:'arena',rr:i,requestId:rid('ar')});
      ok(r.data.ok&&(c0==null||c0-(await ledger('A')).arenaCoins===50*(i+1))&&r.data.shop.slots.filter(s=>s.fixed).map(s=>s.sig).join()===fx,'Arena re-roll '+(i+1)+': coins taken, Grosk + Zahri unchanged',r.data); v=r.data.shop; }
    const s6=await call('A','/api/shops/reroll',{shop:'arena',rr:5,requestId:rid('ar')}); ok(s6.data.ok===false,'a 6th Arena re-roll is refused');
    const sh=await call('A','/api/shops/reroll',{shop:'shady',rr:0,requestId:rid('sh')}); ok(sh.data.ok===false,'the Shady Market has no re-roll (no diamond re-rolls)'); }

  console.log('== 6. Spire Coins ==');
  { const sc=async()=>(await ledger('M')).spireCoins|0;
    await editDB(us=>{ us[P.M.id].led.spireCoins=0; }); await advance(24*3600000);
    const st=await call('M','/api/spire/run/start',{mode:'story',stage:3,requestId:rid('s')}); ok(st.data.ok&&typeof st.data.tok==='string','a Story run gets a token');
    const e0=await call('M','/api/spire/run/end',{tok:st.data.tok,won:true,t:1800,requestId:rid('s')});
    ok(e0.data.ok===false&&e0.data.errCode==='spire_run_unchecked'&&(await sc())===0,'a Story clear reported 0 s after its token pays nothing (the boss comes at 30:00)',e0.data);
    const e0b=await call('M','/api/spire/run/end',{tok:st.data.tok,won:true,t:1800,requestId:rid('s')}); ok(e0b.data.ok===false&&e0b.data.errCode==='spire_run_no_pay','the token is spent by any report - a second report pays nothing');
    const s1=await call('M','/api/spire/run/start',{mode:'story',stage:3,requestId:rid('s')}); await advance(31*60000);
    const endReq=rid('s'), e1=await call('M','/api/spire/run/end',{tok:s1.data.tok,won:true,t:1810,requestId:endReq});
    ok(e1.data.ok&&e1.data.paid===(20+5*3)*5&&e1.data.first===true,'first clear of stage 3 after 31 min pays (20 + 5x3) x5 = 175',e1.data);
    const e1r=await call('M','/api/spire/run/end',{tok:s1.data.tok,won:true,t:1810,requestId:endReq}); ok(e1r.data.paid===175&&(await sc())===175,'the same report replayed pays once (idempotent)');
    const s2=await call('M','/api/spire/run/start',{mode:'story',stage:3,requestId:rid('s')}); await advance(31*60000);
    const e2=await call('M','/api/spire/run/end',{tok:s2.data.tok,won:true,t:1805,requestId:rid('s')}); ok(e2.data.paid===35&&e2.data.first===false,'a second clear of stage 3 pays 35');
    const fresh=()=>editDB(us=>{ us[P.M.id].led.spire.day.r=0; });   // v1576: 3 new runs a game day - these pay checks need more runs in one day
    await fresh();
    const s3=await call('M','/api/spire/run/start',{mode:'story',stage:5,requestId:rid('s')}); await advance(40*60000);
    const e3=await call('M','/api/spire/run/end',{tok:s3.data.tok,won:false,t:2400,requestId:rid('s')}); ok(e3.data.ok&&e3.data.paid===0,'a lost Story run pays nothing');
    const v1=await call('M','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(10*60000+3000);
    const sv=await call('M','/api/spire/run/end',{tok:v1.data.tok,t:3000,requestId:rid('s')}); ok(sv.data.ok===false&&sv.data.errCode==='spire_run_unchecked','Survive claiming 50 minutes after 10 real minutes pays nothing',sv.data);
    const v2=await call('M','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(10*60000+3000);
    const sv2=await call('M','/api/spire/run/end',{tok:v2.data.tok,t:605,requestId:rid('s')}); ok(sv2.data.paid===100,'10 Survive minutes pay 100',sv2.data);
    await fresh();
    const bad=await call('M','/api/spire/run/end',{tok:'nope',t:60,requestId:rid('s')}); ok(bad.data.ok===false,'an unknown token pays nothing');
    const before=await sc(), v3=await call('M','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(150*60000);
    const sv3=await call('M','/api/spire/run/end',{tok:v3.data.tok,t:9000,requestId:rid('s')});
    ok(sv3.data.capped===true&&sv3.data.today.n===1000&&(await sc())-before===1000-310,'the day stops at 1,000 Spire Coins from runs (paid '+sv3.data.paid+' of '+sv3.data.due+')',sv3.data);
    const v4=await call('M','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(5*60000+2000);
    ok((await call('M','/api/spire/run/end',{tok:v4.data.tok,t:300,requestId:rid('s')})).data.paid===0,'nothing more that day');
    await advance(24*3600000); const v5=await call('M','/api/spire/run/start',{mode:'survive',requestId:rid('s')}); await advance(2*60000+2000);
    ok((await call('M','/api/spire/run/end',{tok:v5.data.tok,t:120,requestId:rid('s')})).data.paid===20,'the next game day pays again');
    const low=await call('C','/api/spire/run/start',{mode:'story',stage:1,requestId:rid('s')}); await editDB(us=>{ setL(us[P.C.id],39); });
    ok((await call('C','/api/spire/run/start',{mode:'story',stage:1,requestId:rid('s')})).data.errCode==='spire_opens_40','below level 40 no run token');
    const sm=await shop('M','spire'); ok(sm.spireToday&&sm.spireToday.cap===1000&&sm.balance.coins===(await sc()),'the Spire shop shows the coins and today\'s run total');
    void low; }

  console.log('== 7. migration from old ledgers ==');
  { await advance(24*3600000); const now0=T0+clockAdd;   // the server's moved clock (tx times must fall in the server's game day)
    await editDB(us=>{ const u=us[P.B.id]; delete u.led.shops; u.led.market={ts:now0,offers:[{i:0,hero:'brannus',qty:2,pay:'gold',price:1100,bought:true}]}; u.led.marketDay={k:'old',n:3};
      u.arenaShopDay={k:'__TODAY__',groskfrag:7,zahrifrag:12}; u.led.txs=(u.led.txs||[]).concat([{id:'x1',t:now0-60000,src:'shop:shields3',d:{gems:-550}},{id:'x2',t:now0-50000,src:'world:scrolls',d:{gems:-500}},{id:'x3',t:now0-40000,src:'world:scrolls',d:{gems:-120}}]); });
    const today=(await shop('A','market')).day;
    await editDB(us=>{ us[P.B.id].arenaShopDay.k=today; });
    const m=await shop('B','market'); ok(m.slots.length===6&&m.slots.every(s=>s.left===1),'an old ledger with the hourly Market opens the daily Market (6 slots, none sold)');
    const ar=await shop('B','arena'); ok(ar.slots.find(s=>s.s==='f1').left===3&&ar.slots.find(s=>s.s==='f2').left===0,'today\'s 7 Grosk / 12 Zahri buys from the old Arena shop count (3 / 0 left)');
    await shop('B','shady'); const db=await readDB(), u=db.users[P.B.id];
    const src=x=>(db.users[x].led.txs||[]).map(t=>String(t.src||''));
    ok(src(P.A.id).some(s=>s.startsWith('shop:market:'))&&src(P.A.id).includes('shop:market:reroll')&&src(P.M.id).includes('shop:arena:hero:grosk')&&src(P.M.id).includes('spire:story')&&src(P.M.id).includes('spire:survive'),'every buy, re-roll and Spire pay wrote a ledger tx line');
    ok(!u.led.market&&!u.led.marketDay&&!u.arenaShopDay,'the old fields are gone (led.market, led.marketDay, arenaShopDay)');
    ok((u.led.shops.shady.ic.shields3|0)===1&&(u.led.shops.shady.ic.teleport5|0)===1,'today\'s Shady Shields x3 and Teleport x5 (500) count as bought today; the 120-diamond single scroll does not',u.led.shops.shady.ic);
    const yest=await (async()=>{ await editDB(us=>{ const x=us[P.C.id]; delete x.led.shops; x.arenaShopDay={k:'2000-01-01',groskfrag:10,zahrifrag:10}; setL(x,30); }); return shop('C','arena'); })();
    ok(yest.slots.find(s=>s.s==='f1').left===10,'an arenaShopDay from another day does not count'); }

  console.log('== 8. never a mythical hero, never a shop hero on the Market ==');
  { await editDB(us=>{ setL(us[P.A.id],100); setL(us[P.B.id],60); for(const id of [P.A.id,P.B.id]){ us[id].led.frags=us[id].led.frags||{}; for(const k of MYTHIC.concat(SHOP4)) us[id].led.frags[k]=500; } });
    let seen=0, heroes=new Set(), dealable=0, deals=0, badDeal=[];
    for(let d=0;d<40;d++){ await advance(24*3600000);
      for(const who of ['A','B']){ for(const name of ['market','arena','spire','shady']){ const v=await shop(who,name);
        for(const s of v.slots){ seen++;
          if(name==='market'||name==='shady'){ dealable++; if(s.off>0){ deals++; if(!([10,20,30,40,50,60].includes(s.off)&&s.full>s.base&&s.base>=1&&s.base===DS.dealPrice(s.full,s.off))) badDeal.push(name+' '+s.s+' '+s.full+'->'+s.base+' -'+s.off); } }
          else if(s.off||s.full) badDeal.push(name+' '+s.s+' has a deal (Arena / Spire never)'); if(s.k==='hero'){ heroes.add(s.hero); assert(!MYTHIC.includes(s.hero),'mythical '+s.hero+' on '+name);
          if(name==='market') assert(!SHOP4.includes(s.hero),'shop hero '+s.hero+' on the Market'); else assert(s.fixed&&(name==='arena'?['grosk','zahri']:['meridian','oakmir']).includes(s.hero),'hero '+s.hero+' on '+name); } } } } }
    ok(seen>800&&heroes.size>=10,'40 days x 2 players x 4 shops: '+seen+' items, '+heroes.size+' heroes, no mythical, the 4 shop heroes only on their own shop');
    ok(!badDeal.length&&deals/dealable>=0.04&&deals/dealable<=0.18,'deals (Phil 15 Dec): '+deals+' of '+dealable+' Market / Shady offers are deals ('+(100*deals/dealable).toFixed(1)+' %, about 10 %), each 10-60 % off at its deal price; never in the Arena or Spire shop',badDeal.slice(0,5)); }

  console.log('== 8b. a deal is sold at its deal price ==');
  { await editDB(us=>{ const st=us[P.A.id].led.shops.market, it=st.slots.find(x=>x.pay==='gold');
      st.n={}; it.off=30; it.full=it.full||it.price; it.price=DS.dealPrice(it.full,30); });
    const v=await shop('A','market'), it=v.slots.find(s=>s.off===30), g0=(await ledger('A')).gold;
    ok(it&&it.full>it.price&&it.price===DS.dealPrice(it.full,30)&&/:-30$/.test(it.sig),'the Market shows the 30 % deal ('+(it&&it.full)+' -> '+(it&&it.price)+' gold)',it);
    const r=await call('A','/api/shops/buy',{shop:'market',slot:it.s,sig:it.sig,requestId:rid('deal')});
    ok(r.data.ok===true&&r.data.cost===it.price&&g0-(await ledger('A')).gold===it.price,'the buy takes the deal price, not the full price ('+(r.data.error||r.data.cost)+')',r.data); }

  console.log('== 9. old routes ==');
  { const g0=(await ledger('A')).gold, gm0=(await ledger('A')).gems;
    const r1=await call('A','/api/market/frag',{offer:0,heroKey:'brannus',qty:2,pay:'gold',requestId:rid('o')});
    const r2=await call('A','/api/shop/buy',{what:'shields3',requestId:rid('o')}), r3=await call('A','/api/shop/buy',{what:'arenacoins',requestId:rid('o')});
    const r4=await call('A','/api/world/buy-scrolls',{offer:'targeted5',requestId:rid('o')}), r5=await call('A','/api/market/offers');
    ok([r1,r2,r3].every(r=>r.data.ok===false&&r.data.errCode==='shop_changed')&&r4.data.ok===false&&(await ledger('A')).gold===g0&&(await ledger('A')).gems===gm0,'old Market / Shady routes answer shop_changed and take nothing',[r1,r2,r3,r4].map(r=>r.data.errCode||r.data.error));
    ok(/if\(String\(b\.offer\)==='targeted5'\) return \{ok:false,error:SHOP_CHANGED\}/.test(srv),'the old Teleport x5 offer is refused with shop_changed');
    ok(r5.data.ok&&r5.data.moved===true&&r5.data.offers.length===0,'the old hourly offers route lists nothing'); }

  console.log('== 10. translations + refusal codes ==');
  { const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8'), sv=fs.readFileSync(path.join(root,'survivors-dev.html'),'utf8');
    const used=new Set([...(html+sv).matchAll(/['"](shops\.[a-z0-9_]+)['"]/g)].map(m=>m[1]));
    const codes=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
    const errs=['shop_unknown','shop_not_open','shop_changed','shop_no_rerolls','shop_nothing_to_reroll','glyphs_unavailable','not_enough_spire_coins','spire_coins_at_limit','spire_opens_40','spire_run_no_pay','spire_run_unchecked'].map(k=>'err.'+k);
    const EN=JSON.parse(fs.readFileSync(path.join(root,'lang','en.json'),'utf8')), tok=s=>(String(s).match(/\{[^{}]*\}/g)||[]).sort().join();
    ok(used.size>=25,'the page and the Spire frame use '+used.size+' shops.* texts');
    for(const c of codes){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
      const miss=[...used,...errs,'market.screen_sub','ftut.market.1','ftut.market.2','ftut.market.3','ftut.shadymarket.3'].filter(k=>typeof L[k]!=='string'||!L[k].trim()||tok(L[k])!==tok(EN[k])||(c!=='en'&&k.startsWith('shops.')&&L[k]===EN[k]&&/[a-z]{4}/i.test(EN[k])&&!Object.keys(L).some(q=>q.startsWith('swarm.passive_')&&L[q]===L[k]))   /* a Run Upgrade may share the language's live in-run passive name (Ember strings check F2: de / id Magnet) */);
      ok(miss.length===0,c+': every new text is there, translated, with the same {vars}',miss.slice(0,5)); }
    ok(html.includes('const EW_LANG_EN='+fs.readFileSync(path.join(root,'lang','en.json'),'utf8')+';'),'the page\'s inline English pack = lang/en.json');
    const V=JSON.parse(html.match(/\nconst EW_LANG_V=(\{.*?\});/)[1]);
    ok(codes.every(c=>V[c]===require('crypto').createHash('sha1').update(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8')).digest('hex').slice(0,8)),'EW_LANG_V hashes match every lang file');
    const EC=require(path.join(root,'server','error-codes.js'));
    for(const s of ['Unknown shop.','That shop is not open yet.',"The shop has changed. Reopen it to see today's stock.",'No re-rolls left today.','Nothing left to re-roll today.','Glyphs are not available right now.','Not enough Spire Coins.','You are at the Spire Coin limit.','The Swarm Spire opens at level 40.','This run cannot pay Spire Coins.','That run could not be checked, so it pays nothing.'])
      assert(EC.errorInfo(s),'no code for '+s);
    ok(true,'every new refusal text has a code');
    const all=Object.values(EN).filter((v,i)=>Object.keys(EN)[i].startsWith('shops.')).join(' ');
    ok(!/\b(fortnite|clash|raid shadow|afk arena|vampire survivors|diablo|league of legends|old school|runescape)\b/i.test(all),'no new text names another game'); }

  console.log('\ntest_shops_1533.js: '+pass+' checks passed');
  await stop(); process.exit(0);
} catch(e){ console.error('FAIL',e&&e.message||e); console.error(log.slice(-2000)); await stop(); process.exit(1); } })();
