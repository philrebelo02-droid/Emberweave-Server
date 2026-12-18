// v1570 ATTACK CARDS: A DAILY USE LIMIT BY PATRON LEVEL (Phil 15 Dec 2026 23:5x: "it shouldn't be attacks buyable per day. It should be attack cards
// 'usable per day'" / "even if a egp 3 has 20 attack cards he can only use 1 per day" / "The only place that should show you how many uses they have
// left is the world map attack screen. Over their attack button"; 18 Dec 07:1x: "The important part is you kept the daily use" / "The egp and edp is
// meant to have a limit to using cards per day" / "USING" / "Not buying"). Port of v1541's test_attack_cards_day_1541.js (8a79137f5) to live v1568.
// Real server on a free port + temp DB, its clock moved by the test (clock.cjs).
//  0. static: the ladder, the route checks the limit before it takes a card, the World Map badge over the attack button, no counter on the Patron
//     screen, the Patron chart says attack cards a day (never buys), every new text in 16 languages, both refusals have codes
//  1. the ladder over HTTP: EGP 0 = 0, EGP 2 = 0, EGP 3 = 1, EGP 5 = 2, EGP 15 = 5, EDP 15 = 10 (ledger + /api/patron/table)
//  2. EGP 0 and EGP 2 with a card: refused ("Attack cards can be used from EGP 3."), the card stays, no attacks added
//  3. EGP 3 with 20 cards: the 1st use adds 10 attacks (19 left), the 2nd is refused (19 still in the bag), a replay of the 1st is not a 2nd use
//  4. EGP 5 = 2 a day; EGP 15 = 5 a day (the 6th refused); EDP 15 = 10 a day (the 11th refused) - each refusal keeps the card
//  5. a server restart does not reset today's uses
//  6. two devices at once (8 parallel requests, two sign-ins of one account) cannot pass the limit
//  7. the next game day (09:00 ET) resets the uses, the cards are kept
//  8. the diamond attack buy still refuses ('Attacks cannot be bought with diamonds. Use an attack card.', no diamonds taken)
// v1573: the Patron screen has no card button (Phil 18 Dec); cards are used from the World Map attack screen at 0 attacks and from the Bag.
// Asserts (non-zero exit). On live v1568 (cdf1e21f8) it fails at step 0 (no daily limit).
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),cp=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-atkcards1570-')), dbFile=path.join(dir,'db.json');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,500):'')); pass++; console.log('  ok   '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
fs.writeFileSync(path.join(dir,'clock.cjs'),"const RealDate=Date;let off=Number(process.env.FIXTURE_T0)-RealDate.now();global.Date=class extends RealDate{constructor(...a){super(...(a.length?a:[RealDate.now()+off]));}static now(){return RealDate.now()+off;}};process.on('message',m=>{ if(m&&typeof m.add==='number'){ off+=m.add; process.send&&process.send({ok:1}); } });\n");
const T0=Date.UTC(2026,11,15,15,30,0);   // 10:30 ET, Tuesday 15 Dec 2026 - a game day began 1.5 h ago
let port,base,child,log='',clockAdd=0;
async function start(){ child=cp.spawn(process.execPath,['--require',path.join(dir,'clock.cjs'),'server.js'],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe','ipc'],
    env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,FIXTURE_T0:String(T0+clockAdd),NODE_ENV:'test',GAME_URL:'http://127.0.0.1:1',REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',RL_MUL:'1000',SIM_WORKERS:'0'}});
  child.stdout.on('data',x=>{ log=(log+x).slice(-8000); }); child.stderr.on('data',x=>{ log=(log+x).slice(-8000); });
  for(const t0=Date.now();Date.now()-t0<90000;){ if(child.exitCode!==null) throw Error('server exited: '+log); try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start '+log); }
async function stop(){ if(!child) return; const c=child; child=null; c.kill(); for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await delay(50); } }
async function advance(ms){ clockAdd+=ms; await new Promise((res,no)=>{ const to=setTimeout(()=>no(Error('clock ipc')),5000); child.once('message',()=>{ clearTimeout(to); res(); }); child.send({add:ms}); }); }
const P={};
async function call(who,route,data,tok){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':tok||P[who].token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const ledger=async who=>{ const l=(await call(who,'/api/ledger')).data; return l.ledger||l; };
const atk=async who=>(await ledger(who)).patron.attacks;
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users,db); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
let rq=0; const rid=p=>'t1570-'+p+'-'+(++rq);
const useCard=(who,id,tok)=>call(who,'/api/patron/use-attack-card',{requestId:id||rid(who)},tok);
const srv=fs.readFileSync(path.join(root,'server.js'),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const PATRON=require(path.join(root,'server','patron-benefits.js'));
const EC=require(path.join(root,'server','error-codes.js'));
const egpBase=[0,1,6,36,100,200,400,600,1000,1400,2000,3000,4000,8000,16000,30000];
const setPatron=(u,egp,extra)=>{ u.led.patron=Object.assign({v:1,base:egpBase[egp],prestiged:false,edpBase:0},extra||{}); };
const NO_LIMIT='No more attack cards today (', FROM3='Attack cards can be used from EGP 3.';

(async()=>{ try{
  console.log('== 0. static: server ladder, client, texts ==');
  ok(/const PATRON_ATTACK_CARD_USES=\[0,0,0,1,1,2,2,2,2,3,3,3,3,4,4,5\];/.test(srv),'the attack-card USE ladder is Phil\'s 9 Oct ladder (EGP 0-2 = 0, EGP 3 = 1 ... EGP 15 = 5)');
  ok(/function patronAttackCardUses\(led\)\{ const L=patronLevels\(led\); return PATRON_ATTACK_CARD_USES\[Math\.min\(15,L\.egp\)\]\+\(L\.prestiged\?Math\.floor\(L\.edp\/3\):0\); \}/.test(srv),'EDP adds 1 card a day per 3 EDP levels (10 at EDP 15)');
  ok(!/PATRON_ATTACK_BUYS|patronAttackBuys|buysMax:|attackBuys:/.test(srv)&&!/attackPack:\{n:10,cost:400\}/.test(srv),'no diamond attack-buy leftovers in server.js (ladder, ledger fields, 400-diamond pack)');
  { const at=srv.indexOf("p==='/api/patron/use-attack-card'"), route=srv.slice(at,at+1600);
    ok(at>0&&/const max=patronAttackCardUses\(led\), d=pvpDayOf\(me\);/.test(route)&&route.indexOf('if((d.cardUses|0)>=max)')>0&&route.indexOf('if((d.cardUses|0)>=max)')<route.indexOf('c.attack--')&&/durableCommit\(/.test(route),'the card route checks the per-day limit (per PvP game day, inside its durable commit) before it takes a card'); }
  { const uses=[...srv.matchAll(/cards\.attack--|c\.attack--|\.attack-=|\.attack=\(?[^;]*\)?-1/g)].map(m=>m[0]);
    ok(uses.length===1,'the attack-card route is the only server code that spends an attack card',uses); }
  { const callers=[...html.matchAll(/\/api\/patron\/use-attack-card/g)].length; ok(callers===1,'one client function uses a card (useAttackCard: the World Map option and the Bag, v1573), through the same server route',callers); }
  /* v1573 (Phil 18 Dec ~09:1x ET: "The attack card option should pop up over the attack button in world map when you have zero attacks" / "Second place to use it is in bag can click and use") */
  ok(/function apUseCardHtml\(ctype\)\{/.test(html)&&html.includes("if(!A||A.cap==null||Math.max(0,(A.cap|0)-(A.used|0))>0||!atkCardUsable(A)) return '';")&&/\$\{apUseCardHtml\(ctype\)\}\$\{apCardsHtml\(\)\}<button class="apGo" id="apGo"/.test(html),'v1573: the World Map attack screen offers "Use attack card" over the Attack button only at 0 attacks with a card and a use left today');
  ok(html.includes("items.push({kind:'attackCard'")&&html.includes('useOff:()=>!atkCardUsable()')&&html.includes('use.disabled=!!(item.useOff&&item.useOff());'),'v1573: the Bag lists attack cards with Use, greyed when none can be used today');
  ok(/function apCardsHtml\(\)/.test(html)&&/\$\{apCardsHtml\(\)\}<button class="apGo" id="apGo"/.test(html)&&/#atkPrep \.apCards\{position:absolute;left:1200px;top:712px;width:290px;height:48px/.test(html),'the World Map attack screen shows the attack cards left today right over its attack button (the v1541 badge)');
  { const rp=html.slice(html.indexOf('function renderPatron(){'),html.indexOf('async function patAct('));
    ok(rp.length>500&&!/atk_cards_left/.test(rp)&&!/row\([^)]*cardUses\b/.test(rp)&&/row\(t\('patron\.attack_cards'\),A\.cardUsesMax>0\?A\.cardUsesMax:'—'\)/.test(rp),'the Patron screen shows the perk number only (Attack cards a day), no uses-left row (Phil 15 Dec: only the World Map attack screen)');
    /* v1573 (Phil 18 Dec ~09:0x ET: "Remove the cards used from that egp screen" / "There is no point. Thats meant to only tell you what your patron level offers") */
    ok(!/id="patCard"|use_card|cards_used_today|use-attack-card/.test(rp),'v1573: the Patron screen has no attack-card button and no cards-used count');
    ok(html.includes("function atkCardUsable(A){ A=A||(patNow()||{}).attacks; const m=(A&&A.cardUsesMax)|0; return !!A&&(A.cards|0)>0&&m>0&&(A.cardUses|0)<m; }"),'the limit test uses the server\'s cardUses / cardUsesMax (no client count)'); }
  { const op=html.slice(html.indexOf('function openPatron(){'),html.indexOf('function atkCardUsable('));
    ok(op.includes(`ledgerSync().then(d=>{ if(d&&document.getElementById('patScreen')===o) renderPatron(); })`),'opening the Patron screen re-reads the server ledger and redraws, so the button comes back after the 09:00 ET reset');
    const pa=html.slice(html.indexOf('async function patAct('),html.indexOf('function shopSrv('));
    ok(pa.includes(`bannerMsg((r&&r.error)||t('patron.server_unreachable')); /* v1570: a refusal re-reads the server's numbers, so the buttons match them */ if(r&&r.error&&typeof ledgerSync==='function') ledgerSync().then(d=>{ if(d&&document.getElementById('patScreen')) renderPatron(); })`),'a Patron refusal re-reads the server ledger so the buttons match it'); }
  ok(!/\/api\/patron\/buy-attacks/.test(html)&&!/patron\.n_for|patron\.buy_attacks|patron\.attack_buys/.test(html.replace(/\nconst EW_LANG_EN=[^\n]*\n/,'\n')),'no buy button, row or text left in the page');
  ok(/patron-benefits\.js\?v=r1574/.test(html),'the chart file has a new version tag, so browsers load the new lines (v1574: Skyfall lines)');
  const pb=JSON.stringify(PATRON);
  ok(!/buy attacks|buying attacks|attack buys|buy attack cards/i.test(pb)&&PATRON.egp[0].includes('cannot use attack cards')&&PATRON.egp[3].includes('Unlocks attack cards: 1 card a day (+10 attacks each)')
    &&PATRON.egp[5].includes('2 attack cards a day')&&PATRON.egp[15].includes('5 attack cards a day')&&PATRON.edp[15].includes('10 attack cards a day'),'the Patron chart says attack cards a day at Phil\'s levels, never buys');
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  for(const c of CODES){ const d=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    ok(!('patron.cards_used_today' in d)&&typeof d['patron.use_card']==='string'&&/\{n\}/.test(d['patron.use_card']),c+': v1573 - the "cards used today" label is gone, "Use attack card ({n})" is there');
    ok(['patron.attack_cards','march.atk_cards_left','err.attack_cards_open_at_egp_3','err.no_more_attack_cards_today_a'].every(k=>typeof d[k]==='string'&&d[k].trim())&&/\{n\}/.test(d['march.atk_cards_left'])&&/\{max\}/.test(d['march.atk_cards_left'])&&/\{max\}/.test(d['err.no_more_attack_cards_today_a'])
      &&!('err.buying_attacks_opens_at_egp_3' in d)&&!('err.no_more_attack_buys_today_a' in d),c+': the attack-card texts are there, the attack-buy refusals are gone'); }
  for(const c of CODES.slice(1).concat(['en-XA'])){ const d=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.content.json'),'utf8'));
    ok(['cannot use attack cards','Unlocks attack cards: {0} card a day (+{1} attacks each)'].every(k=>typeof d[k]==='string'&&d[k].trim())&&!('cannot buy attacks' in d),c+': the chart\'s attack-card lines are translated'); }
  ok(EC.errorInfo(FROM3)?.code==='attack_cards_open_at_egp_3'&&EC.errorInfo('No more attack cards today (1 a day at your level).')?.vars?.max==='1','both refusals have codes (the limit is a var)');

  port=await new Promise(r=>{ const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{ const p=s.address().port; s.close(()=>r(p)); }); }); base='http://127.0.0.1:'+port;
  await start();
  for(const n of ['Z','W','T','F','X','D','Q']){ const g=await fetch(base+'/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:'atkcards1570-'+n+'-'+Date.now()})}).then(r=>r.json());
    P[n]={token:g.token,id:g.profile.id}; await call(n,'/api/ledger'); }
  // a second device of player Q: another token for the same account
  const tokQ2='t1570-second-device-token';
  await editDB((us,db)=>{ setPatron(us[P.Z.id],0); us[P.Z.id].led.cards={attack:1};
    setPatron(us[P.W.id],2); us[P.W.id].led.cards={attack:3};
    setPatron(us[P.T.id],3); us[P.T.id].led.cards={attack:20};
    setPatron(us[P.F.id],5); us[P.F.id].led.cards={attack:5};
    setPatron(us[P.X.id],15); us[P.X.id].led.cards={attack:7};
    setPatron(us[P.D.id],15,{prestiged:true,edpBase:750000}); us[P.D.id].led.cards={attack:12};
    setPatron(us[P.Q.id],3); us[P.Q.id].led.cards={attack:5};
    const h=require('crypto').createHash('sha256').update(tokQ2).digest('hex'); db.tokens=db.tokens||{}; db.tokens[h]={id:P.Q.id,iat:Date.now(),exp:Date.now()+86400000}; });

  console.log('== 1. the ladder ==');
  const a0={}; for(const n of ['Z','W','T','F','X','D','Q']) a0[n]=await atk(n);
  ok(a0.Z.cardUsesMax===0&&a0.W.cardUsesMax===0&&a0.T.cardUsesMax===1&&a0.F.cardUsesMax===2&&a0.X.cardUsesMax===5&&a0.D.cardUsesMax===10,'attack cards a day: EGP 0 = 0, EGP 2 = 0, EGP 3 = 1, EGP 5 = 2, EGP 15 = 5, EDP 15 = 10',['Z','W','T','F','X','D'].map(n=>a0[n].cardUsesMax));
  ok(a0.T.cardUses===0&&a0.T.cards===20&&!('buysMax' in a0.T)&&!('bought' in a0.T)&&!('buys' in a0.T),'the ledger shows the cards and today\'s uses, no dead buy fields',a0.T);
  { const L=await ledger('X'); ok(L.patron.rows&&L.patron.rows.attackCards===5&&!('attackBuys' in L.patron.rows),'the Patron rows carry attackCards (EGP 15 = 5)',L.patron.rows); }
  { const tb=(await call('T','/api/patron/table')).data; ok(tb&&JSON.stringify(tb.attackCards)==='[0,0,0,1,1,2,2,2,2,3,3,3,3,4,4,5]'&&!('attackBuys' in tb),'the Patron chart table serves attackCards',tb&&tb.attackCards); }

  console.log('== 2. below EGP 3 ==');
  for(const n of ['Z','W']){ const r=await useCard(n), a=await atk(n);
    ok(r.status===400&&r.data.ok===false&&r.data.error===FROM3&&r.data.errCode==='attack_cards_open_at_egp_3','EGP '+(n==='Z'?0:2)+': refused, attack cards open at EGP 3',r.data);
    ok(a.cards===a0[n].cards&&a.cap===a0[n].cap&&a.cardUses===0&&a.extra===0,'EGP '+(n==='Z'?0:2)+': the card stays in the bag and no attacks are added',a); }

  console.log('== 3. EGP 3 with 20 cards ==');
  const first=rid('T');
  { const r=await useCard('T',first), a=await atk('T');
    ok(r.status===200&&r.data.ok===true,'EGP 3: the 1st card today is used',r.data);
    ok(a.cards===19&&a.cap===a0.T.cap+10&&a.cardUses===1&&a.extra===10,'EGP 3: +10 attacks, 19 cards left, 1 use today',a); }
  { const r=await useCard('T'), a=await atk('T');
    ok(r.status===400&&r.data.ok===false&&r.data.error==='No more attack cards today (1 a day at your level).'&&r.data.errCode==='no_more_attack_cards_today_a'&&r.data.errVars&&r.data.errVars.max==='1','EGP 3: the 2nd card today is refused with the daily limit',r.data);
    ok(a.cards===19&&a.cap===a0.T.cap+10&&a.cardUses===1&&a.extra===10,'EGP 3: the refused card stays in the bag (19), no attacks added',a); }
  { const r=await useCard('T',first), a=await atk('T');
    ok(r.data.ok===true&&a.cards===19&&a.cardUses===1&&a.cap===a0.T.cap+10,'a replay of the 1st request is not a 2nd use',a); }

  console.log('== 4. EGP 5, EGP 15, EDP 15 ==');
  for(const [n,max,cards] of [['F',2,5],['X',5,7],['D',10,12]]){ const rs=[]; for(let i=0;i<max+1;i++) rs.push(await useCard(n)); const a=await atk(n), last=rs[max];
    ok(rs.slice(0,max).every(r=>r.data.ok===true)&&last.data.ok===false&&last.data.error==='No more attack cards today ('+max+' a day at your level).'&&a.cards===cards-max&&a.cardUses===max&&a.extra===10*max&&a.cap===a0[n].cap+10*max,
      (n==='F'?'EGP 5':n==='X'?'EGP 15':'EDP 15')+': '+max+' cards a day, card no. '+(max+1)+' refused and kept ('+(cards-max)+' left)',{err:last.data.error,cards:a.cards,uses:a.cardUses,cap:a.cap}); }

  console.log('== 5. a restart does not reset today ==');
  await delay(300); await stop(); await start();
  { const a=await atk('T'), r=await useCard('T'), b=await atk('T');
    ok(a.cardUses===1&&a.cards===19&&r.data.ok===false&&r.data.errCode==='no_more_attack_cards_today_a'&&b.cards===19,'after a restart EGP 3 still has its 1 use spent today (refused, 19 kept)',{a,err:r.data.error}); }

  console.log('== 6. two devices at once ==');
  { const rs=await Promise.all(Array.from({length:8},(_,i)=>useCard('Q',rid('Q'+i),i%2?tokQ2:undefined))), a=await atk('Q');
    const okN=rs.filter(r=>r.data.ok===true).length, refused=rs.filter(r=>r.data.errCode==='no_more_attack_cards_today_a').length;
    ok(okN===1&&refused===7&&a.cards===4&&a.cardUses===1&&a.extra===10,'8 requests at once from two sign-ins (EGP 3): exactly 1 card used, 7 refused, 4 cards kept, +10 attacks',{okN,refused,cards:a.cards,uses:a.cardUses,extra:a.extra,st:rs.map(r=>r.status)}); }

  console.log('== 7. the next game day ==');
  await advance(24*3600000);
  { const a=await atk('T'); ok(a.cardUses===0&&a.cards===19&&a.extra===0,'a new game day: uses back to 0, the 19 cards kept',a);
    const r=await useCard('T'), b=await atk('T');
    ok(r.data.ok===true&&b.cards===18&&b.cardUses===1&&b.cap===a.cap+10,'next day: 1 more card is used (18 left)',b);
    const r2=await useCard('T'), c=await atk('T');
    ok(r2.data.ok===false&&r2.data.errCode==='no_more_attack_cards_today_a'&&c.cards===18,'next day: the 2nd is refused again',r2.data); }
  { const a=await atk('D'); ok(a.cardUses===0&&a.cards===2,'EDP 15 on the new day: uses back to 0, the 2 cards kept',a); }

  console.log('== 8. the diamond buy stays gone ==');
  { const g0=(await ledger('X')).gems, r=await call('X','/api/patron/buy-attacks',{requestId:rid('X')}), a=await atk('X');
    ok(r.status===400&&r.data.ok===false&&r.data.error==='Attacks cannot be bought with diamonds. Use an attack card.'&&r.data.code==='no_diamond_attacks'&&(await ledger('X')).gems===g0&&a.extra===0,'POST /api/patron/buy-attacks still refuses and takes nothing',r.data); }
  console.log('test_attack_cards_day_1570.js: '+pass+' checks passed');
} catch(e){ console.error('FAIL',e&&e.stack||e); console.error(log.slice(-1500)); process.exitCode=1; } finally { await stop(); } })();
