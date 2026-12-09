'use strict';
/* v1510 UPDATE (Phil 8 Dec 2026): tap-to-learn is GONE - a tap only selects a talent and shows its tooltip, the header Learn button is the only
   way to spend (one point a press, only a press that starts on it), its tap area is its art. The checks below (from line ~88) test THAT; the
   notes underneath describe the old v1489 build for history.
   v1489 TAP-TO-LEARN (Phil 3 Dec 2026, lockdown line "Tap-to-learn - learning a talent with a single tap": "Build it").
   A real browser (headless) against a real local server on a temp DB (never live), at the phone 844 x 390 (touch) and the desktop 1280 x 720:
     - every talent a tap would learn shows what the tap spends ("1 pt") on the talent itself, and only those; the chip stays inside its talent
       and covers no other talent or rank badge; the board fits the screen;
     - one tap (one click) learns EXACTLY one rank: the points left go down by the shown cost (1), the server saved it (its DB) and agrees;
     - a double tap / double click only reads (tooltip), it spends nothing;
     - a locked talent (tier not open) and an unaffordable one (no points left) learn nothing on a tap and say why in a small note ON the
       board (not the big banner): inside the board, under its header (never over the tree tabs / Points / Learn / Reset), 2 lines at most, gone
       after ~2.5 s, one at a time - checked in German (the longest) too, at 844x390, 1024x768 and 1280x720;
     - the header's Learn button still puts one more point into the selected talent (the kept path), Reset keeps its 1000-diamond confirm.
   Run: node --test tests/test_tap_to_learn_1489.js
   Screenshots (before = the base page served in place of this one, after = this page): set TAP_SHOTS=<folder>. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),net=require('node:net'),os=require('node:os');
const root=path.resolve(__dirname,'..'),T=require(path.join(root,'talents.js')),TEMPLE=require(path.join(root,'server/temple-of-ash.js')),token='tap-learn-token',start=Date.now();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const STEP=JSON.parse(/const D_HERO_STEP=(\[[^\]]+\])/.exec(fs.readFileSync(path.join(root,'server.js'),'utf8'))[1]);
const xpFor=level=>{ let x=0; for(let L=2;L<=level;L++) x+=STEP[L-2]; return x; };
const SHOTS=process.env.TAP_SHOTS||''; if(SHOTS) fs.mkdirSync(SHOTS,{recursive:true});
const BASE=process.env.TAP_BASE_REV||'';   // a git revision whose page is served for the "before" screenshots (the test itself never needs it)
const ONE='vex';   // seeded at level 10: exactly one talent point

async function server(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emberweave-tap-learn-')),file=path.join(dir,'db.json');
  const user={id:'tap-learn-user',name:'Tap Learn',created:start-1000,rank:1,coins:0,team:['vael'],wall:['vael'],roster:{},qc:{wish:0},
    led:{v:1,migratedAt:start-1000,rev:1,gold:100000,gems:1000,px:2000000000,hero:{vael:{xp:xpFor(100),stars:1,pips:0,ref:0},[ONE]:{xp:xpFor(10),stars:1,pips:0,ref:0}},unlocked:{vael:true,[ONE]:true},frags:{},camp:{cleared:20,stars:{},att:null},stam:{v:60,ts:start},temple:TEMPLE.newState(),txs:[],quests:{claimed:{},chainStep:0}}};
  fs.writeFileSync(file,JSON.stringify({users:{[user.id]:user},byName:{'tap learn':user.id},tokens:{[crypto.createHash('sha256').update(token).digest('hex')]:{id:user.id,iat:start,exp:start+90*86400000}},seeded:true,seedVersion:3,heroIdV:3,guilds:{},idem:{},feedback:[],reports:[],meta:{rollSecret:'tap-learn-test'}}));
  const s=net.createServer(); await new Promise(r=>s.listen(0,'127.0.0.1',r)); const port=s.address().port; await new Promise(r=>s.close(r));
  let log=''; const env={...process.env,DATABASE_URL:'',PORT:String(port),DB_FILE:file,NODE_ENV:'test',SIM_WORKERS:'0',GAME_URL:'http://127.0.0.1:1',TALENTS_ENABLED:'true'}; delete env.CLOCK_FILE;
  const child=cp.spawn(process.execPath,[path.join(root,'server.js')],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe'],env});
  child.stdout.on('data',x=>log+=x); child.stderr.on('data',x=>log+=x);
  for(let i=0;;i++){ if(child.exitCode!==null) throw Error(log.slice(-2000)); try{ if((await fetch('http://127.0.0.1:'+port+'/api/health')).ok) break; }catch{} if(i>400) throw Error('server not ready: '+log.slice(-1000)); await wait(50); }
  const stop=async()=>{ if(child.exitCode===null) await new Promise(r=>{ child.once('exit',r); child.kill(); }); };
  return {port,stop,disk:()=>JSON.parse(fs.readFileSync(file,'utf8')).users[user.id]};
}
let _browser=null;
async function browser(){ if(_browser) return _browser; const {chromium}=require('playwright');
  const launch=o=>chromium.launch(Object.assign({headless:true,ignoreDefaultArgs:['--mute-audio'],args:['--disable-audio-output']},o||{}));
  try{ _browser=await launch(); }catch(e){ _browser=await launch({channel:'chrome'}); } return _browser; }
test.after(async()=>{ if(_browser) await _browser.close(); });
/* the game, signed in as the seeded player; `html` = another page served in place of this one (the "before" screenshots) */
async function game(port,w,h,touch,html,lang){ const b=await browser();
  const ctx=await b.newContext(Object.assign({viewport:{width:w,height:h}},touch?{hasTouch:true,isMobile:true,deviceScaleFactor:2}:{}));
  if(lang) await ctx.addInitScript(l=>{ try{ localStorage.setItem('ew_lang',l); }catch(e){} },lang);
  await ctx.addInitScript(tok=>{ try{ localStorage.setItem('ew_acc',JSON.stringify({token:tok,name:'Tap Learn',rank:1,coins:0,id:'tap-learn-user',created:Date.now()-1000})); }catch(e){}
    const Px=new Proxy(function(){},{get:(t,k)=>k==='then'?undefined:(k===Symbol.toPrimitive?()=>0:(['value','currentTime','sampleRate'].includes(k)?0:Px)),apply:()=>Px,construct:()=>Px,set:()=>true});
    window.AudioContext=function(){ return Px; }; window.webkitAudioContext=window.AudioContext; },token);
  const pg=await ctx.newPage(); pg._errs=[]; pg.on('pageerror',e=>pg._errs.push(String(e.message)));
  if(html) await pg.route(u=>new URL(u).pathname==='/play',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html}));
  await pg.goto('http://127.0.0.1:'+port+'/play',{waitUntil:'domcontentloaded'});
  await pg.waitForFunction(()=>typeof renderHeroDetail==='function'&&typeof api==='function'&&typeof adoptLedger==='function',null,{timeout:90000});
  await wait(1500); await pg.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p) p.click(); }); await wait(1000);
  const ok=await pg.evaluate(async()=>{ G.tutSkipped=true; G.tutDone=true; G.ftutOff=true; document.querySelectorAll('#tutOffer').forEach(n=>n.remove()); const d=await ledgerSync(); return !!(d&&ACC.token&&G.unlocked.vael); });
  assert.equal(ok,true,'signed in as the seeded player');
  return pg; }
const openTalents=async(pg,key)=>{ await pg.evaluate(key=>{ document.querySelectorAll('#tutOffer').forEach(n=>n.remove()); detailHero=key; heroTab='talents'; popoutScreen('heroDetail'); renderHeroDetail(); },key);
  await pg.waitForFunction(()=>document.querySelectorAll('.tl-cell').length>0,null,{timeout:15000}); await wait(400); };
const rank=(pg,key,id)=>pg.evaluate(([key,id])=>((G.talents&&G.talents[key])||{r:{}}).r[id]|0,[key,id]);
const pts=pg=>pg.evaluate(()=>document.getElementById('tlPts').textContent);
const left=(key,b,lv)=>T.pointsTotal(lv)-T.spent(key,b||{r:{}}).total;
/* the board's note: its text, lines, inside the board panel, clear of the header controls, and the big banner not used */
const note=pg=>pg.evaluate(()=>{ const n=document.getElementById('tlNoteMsg'); const b=document.getElementById('banner'), big=!!(b&&b.classList.contains('show')&&b.textContent.trim());
  if(!n) return {shown:false,big,count:0}; const s=n.querySelector('span'), r=s.getBoundingClientRect(), pn=document.getElementById('tlPw').getBoundingClientRect(), V={w:innerWidth,h:innerHeight};
  const lh=parseFloat(getComputedStyle(s).lineHeight)*(r.height/s.offsetHeight||1), pad=(parseFloat(getComputedStyle(s).paddingTop)+parseFloat(getComputedStyle(s).paddingBottom))*(r.height/s.offsetHeight||1);
  const hit=q=>{ const o=q.getBoundingClientRect(); return Math.min(r.right,o.right)-Math.max(r.left,o.left)>0.5&&Math.min(r.bottom,o.bottom)-Math.max(r.top,o.top)>0.5; };
  return {shown:true,big,count:document.querySelectorAll('#tlNoteMsg').length,text:s.textContent,lines:Math.round((r.height-pad)/lh),clipped:s.scrollHeight>s.clientHeight+1,
    inBoard:r.left>=pn.left-0.5&&r.right<=pn.right+0.5&&r.top>=pn.top-0.5&&r.bottom<=pn.bottom+0.5, onScreen:r.left>=0&&r.right<=V.w&&r.top>=0&&r.bottom<=V.h,
    overHeader:[...document.querySelectorAll('#tlPnl .tl-bn,#tlPlq,#tlLearn,#tlReset')].filter(hit).map(e=>e.id||e.className), fontPx:Math.round(parseFloat(getComputedStyle(s).fontSize)*(r.width/s.offsetWidth||1)),u:(TAL.u||1)*(TAL.k||1)}; });   /* v1489c: the whole Talents window is scaled to the screen too */
const noteOk=(n,what)=>{ assert.equal(n.shown,true,what+': the note shows on the board'); assert.equal(n.big,false,what+': not the big banner'); assert.equal(n.count,1,what+': one note at a time');
  assert.equal(n.inBoard,true,what+': inside the talent board'); assert.equal(n.onScreen,true,what+': on the screen'); assert.deepEqual(n.overHeader,[],what+': never over the header controls');
  assert.ok(n.lines<=2&&!n.clipped,what+': two lines at most ('+n.lines+')'); assert.ok(n.fontPx>=10&&n.fontPx<=22*Math.max(1,n.u),what+': the board\'s font size ('+n.fontPx+' px, board scale '+n.u+')'); };   /* v1489 (Phil 3 Dec: "All the same wide screen"): the note grows with the board on a bigger screen */
const banner=pg=>pg.evaluate(()=>{ const b=document.getElementById('banner'); return b&&b.classList.contains('show')?b.textContent.trim():''; });
const clearBanner=pg=>pg.evaluate(()=>{ const b=document.getElementById('banner'); if(b){ b.classList.remove('show'); b.textContent=''; } try{ bannerMsg._html=null; }catch(e){} });
const press=(pg,touch,sel)=>touch?pg.tap(sel):pg.click(sel);
const shot=async(pg,name)=>{ await wait(300); if(SHOTS) await pg.screenshot({path:path.join(SHOTS,name+'.png')});
  if(/^after-/.test(name)){ try{ const buf=await pg.screenshot({type:'jpeg',quality:55,scale:'css'}); console.log('SHOT64 test_tap_to_learn_1489/'+name+'.jpg '+buf.toString('base64')); }catch(e){} } };   /* v1510: SHOT64 lines - the shots come back in the cluster log */
/* the cost chips: on every talent a tap would learn and on no other; each inside its own talent, over no other talent or rank badge */
const chips=pg=>pg.evaluate(()=>{ const out={can:0,chip:0,wrong:[],bad:[],texts:new Set()}; const cells=[...document.querySelectorAll('.tl-cell')];
  const R=e=>e.getBoundingClientRect(), hit=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5;
  for(const c of cells){ const ch=c.querySelector('.tl-tc1'), on=!!ch&&getComputedStyle(ch).display!=='none', can=c.classList.contains('can');
    if(can) out.can++; if(on) out.chip++; if(on!==can) out.wrong.push(c.dataset.tl);
    if(on){ out.texts.add(ch.textContent); const r=R(ch), cr=R(c); if(r.left<cr.left-0.5||r.right>cr.right+0.5||r.top<cr.top-0.5||r.bottom>cr.bottom+0.5) out.bad.push(c.dataset.tl+' outside its talent');
      if(hit(r,R(c.querySelector('.tl-rk')))) out.bad.push(c.dataset.tl+' over its rank badge');
      for(const o of cells){ if(o!==c&&(hit(r,R(o))||hit(r,R(o.querySelector('.tl-rk'))))) out.bad.push(c.dataset.tl+' over '+o.dataset.tl); } } }
  out.texts=[...out.texts]; return out; });
/* nothing of the hero panel is wider than the screen; the board is inside its panel */
const fits=pg=>pg.evaluate(()=>{ const V=ewGameView(), out=[]; for(const el of document.querySelectorAll('#heroDetailBody .tl-panel,#tlPw,.tl-cell,.tl-bn,#tlCard')){ const r=el.ewGameRect(); if(r.width&&(r.left<-1||r.right>V.width+1)) out.push((el.id||el.className)+' '+Math.round(r.left)+'..'+Math.round(r.right)+' of '+V.width); } return out.slice(0,5); });

/* v1510 (Phil 8 Dec 2026: "This learn talent button at the top bugs, its hit box is too large and often it auto learned a talent for me without
   me clicking it" / "Thats 18/91 I accidently clicked without ever clicking learn talent"): the v1489 tap-to-learn is GONE. A tap on a talent only
   selects it and shows what it does (the tooltip, pinned); the header's Learn talent button is the ONLY way to spend a point, one point a press, and only
   a press that starts on the button itself counts (a drag ending on it spends nothing). Its tap area is no bigger than the button you see. */
const learnBox=pg=>pg.evaluate(()=>{ const b=document.getElementById('tlLearn'), r=b.getBoundingClientRect(), V={w:innerWidth,h:innerHeight};
  const at=(x,y)=>{ if(x<0||y<0||x>=V.w||y>=V.h) return 'off'; const e=document.elementFromPoint(x,y); return e&&(e===b||b.contains(e))?'learn':((e&&(e.id||e.className))||'none')+''; };
  const m=3, cx=(r.left+r.right)/2, cy=(r.top+r.bottom)/2;
  return {w:r.width,h:r.height,inside:at(cx,cy),out:[at(r.left-m,cy),at(r.right+m,cy),at(cx,r.top-m),at(cx,r.bottom+m)]}; });
for(const [w,h,touch,tag] of [[844,390,true,'phone-844x390'],[1024,768,true,'tablet-1024x768'],[1280,720,false,'desktop-1280x720']]){
  test('tap selects, Learn learns at '+tag+': a '+(touch?'tap':'click')+' on a talent spends nothing; one Learn press = one rank; a drag onto Learn spends nothing',async()=>{ const s=await server(); let pg; try{
    pg=await game(s.port,w,h,touch);
    await openTalents(pg,'vael'); assert.deepEqual(await fits(pg),[],'the board fits the screen');
    const trees=T.trees('vael'), first=trees[0].talents.find(t=>t[1]===1&&!t[7]), deep=trees[0].talents.find(t=>t[1]===2&&!t[7]);
    const c0=await chips(pg); assert.ok(c0.can>0,'some talents can be learned'); assert.equal(c0.chip,c0.can,'the cost chip is on every learnable talent'); assert.deepEqual(c0.wrong,[],'and on no other');
    assert.deepEqual(c0.texts,['1 pt'],'it says what learning it costs'); assert.deepEqual(c0.bad,[],'each chip inside its own talent, over no other talent or badge');
    assert.equal(await pts(pg),'Points: 0 / 91');
    // the Learn button: off with nothing selected; its tap area is the button you see, not more
    assert.equal(await pg.evaluate(()=>document.getElementById('tlLearn').disabled),true,'Learn is off with nothing selected');
    { const lb=await learnBox(pg); assert.equal(lb.inside,'learn','the middle of the button is the button'); assert.deepEqual(lb.out.filter(x=>x==='learn'),[],'3 px outside the button is NOT the button ('+JSON.stringify(lb)+')'); }
    // ONE tap: selects + shows, spends NOTHING (Phil 8 Dec)
    await press(pg,touch,'#tl_'+first[0]); await wait(900);
    assert.equal(await rank(pg,'vael',first[0]),0,'a tap on a talent learns nothing'); assert.equal(await pts(pg),'Points: 0 / 91','no point spent');
    assert.equal(s.disk().led.talents,undefined,'nothing reached the server');
    assert.match(await pg.evaluate(id=>document.getElementById('tl_'+id).className,first[0]),/\bsel\b/,'the tapped talent is selected');
    assert.equal(await pg.evaluate(()=>!!document.getElementById('tlCard')),true,'and its tooltip shows what it does');
    assert.equal(await pg.evaluate(()=>(document.querySelector('#tlCard .tl-ch')||{}).textContent||''),'Press Learn talent to spend 1 talent point.','the tooltip says Learn spends the point');
    await shot(pg,'after-'+tag+'-1-one-tap-shows-only');
    // many taps (Phil's 18 accidental points): still nothing
    for(let i=0;i<6;i++){ await press(pg,touch,'#tl_'+first[0]); await wait(i%2?450:120); }
    await wait(700); assert.equal(await rank(pg,'vael',first[0]),0,'six taps and double taps learn nothing'); assert.equal(s.disk().led.talents,undefined,'still nothing on the server');
    assert.equal(await pg.evaluate(()=>!!document.getElementById('tlCard')),true,'a double tap still shows the tooltip');
    // Learn: one press = exactly one rank; the server saved it
    await pg.evaluate(()=>talentTipHide()); await wait(200);
    await press(pg,touch,'#tlLearn'); await pg.waitForFunction(id=>(((G.talents||{}).vael)||{r:{}}).r[id]===1&&!TAL.busy,first[0],{timeout:15000}); await wait(500);
    assert.equal(await rank(pg,'vael',first[0]),1,'one Learn press = one rank'); assert.equal(await pts(pg),'Points: 1 / 91','one point spent');
    assert.deepEqual(s.disk().led.talents.vael,{r:{[first[0]]:1}},'the server saved exactly that rank');
    await press(pg,touch,'#tlLearn'); await pg.waitForFunction(id=>(((G.talents||{}).vael)||{r:{}}).r[id]===2&&!TAL.busy,first[0],{timeout:15000});
    assert.equal(await pts(pg),'Points: 2 / 91','a second press, a second rank');
    // a drag / scroll that ENDS on Learn (the press started on the board) spends nothing
    { const sp=await pg.evaluate(()=>{ const b=document.getElementById('tlLearn').getBoundingClientRect(), c=document.querySelector('.tl-cell').getBoundingClientRect();
        return {x0:c.left+c.width/2,y0:c.top+c.height/2,x1:b.left+b.width/2,y1:b.top+b.height/2}; });
      await pg.mouse.move(sp.x0,sp.y0); await pg.mouse.down(); await pg.mouse.move(sp.x1,sp.y1,{steps:8}); await pg.mouse.up(); await wait(900);
      assert.equal(await rank(pg,'vael',first[0]),2,'a drag that ends on Learn learns nothing'); assert.deepEqual(s.disk().led.talents.vael,{r:{[first[0]]:2}},'nothing more on the server'); }
    // a LOCKED talent: a tap shows why, Learn stays off, nothing is spent
    await pg.evaluate(id=>document.getElementById('tl_'+id).scrollIntoView({block:'center'}),deep[0]); await wait(450);
    await press(pg,touch,'#tl_'+deep[0]); await wait(800);
    assert.equal(await rank(pg,'vael',deep[0]),0,'a locked talent does not learn');
    assert.match(await pg.evaluate(()=>(document.querySelector('#tlCard .tl-cw')||{}).textContent||''),/^Spend \d+ more points? in this tree to open this tier\.$/,'its tooltip says why');
    assert.equal(await pg.evaluate(()=>document.getElementById('tlLearn').disabled),true,'Learn is off on it');
    await shot(pg,'after-'+tag+'-2-locked-tap-says-why');
    // NO POINTS: a level-10 hero with one point
    await openTalents(pg,ONE); const o=T.trees(ONE)[0].talents.filter(t=>t[1]===1&&!t[7]); assert.ok(o.length>=2); assert.equal(left(ONE,null,10),1,'one point to spend');
    await press(pg,touch,'#tl_'+o[0][0]); await wait(600); assert.equal(await rank(pg,ONE,o[0][0]),0,'the tap alone learns nothing');
    await pg.evaluate(()=>talentTipHide()); await press(pg,touch,'#tlLearn'); await pg.waitForFunction(([k,id])=>(((G.talents||{})[k])||{r:{}}).r[id]===1&&!TAL.busy,[ONE,o[0][0]],{timeout:15000}); await wait(500);
    assert.equal(await pts(pg),'Points: 1 / 1'); assert.deepEqual(s.disk().led.talents[ONE],{r:{[o[0][0]]:1}});
    assert.equal((await chips(pg)).chip,0,'no points left: no talent shows a cost');
    await press(pg,touch,'#tl_'+o[1][0]); await wait(600);
    assert.equal(await rank(pg,ONE,o[1][0]),0,'no points: nothing learned'); assert.equal(await pg.evaluate(()=>document.getElementById('tlLearn').disabled),true,'Learn is off with no points left');
    assert.equal(await pg.evaluate(()=>(document.querySelector('#tlCard .tl-cw')||{}).textContent||''),'No talent points left.','the tooltip says why');
    // the server is still the authority: a direct learn past the points is refused
    const direct=await pg.evaluate(([k,id])=>api('/api/talents/learn','POST',{key:k,id,requestId:'tap-direct-'+Date.now()}),[ONE,o[1][0]]); assert.equal(direct.ok,false); assert.match(direct.error,/No talent points left/);
    assert.deepEqual(await fits(pg),[],'the board still fits the screen');
    assert.deepEqual(pg._errs,[],'no page errors');
  } finally{ if(pg) await pg.context().close(); await s.stop(); } });
}
/* the longest language: German - the tooltip's Learn line and a why line fit; a learn refused by the server still says why in the small board note */
for(const [w,h,touch,tag] of [[844,390,true,'phone-844x390'],[1280,720,false,'desktop-1280x720']]){
  test('German, '+tag+': tap shows, the why-line and the board note fit in the longest language',async()=>{ const s=await server(); let pg; try{
    pg=await game(s.port,w,h,touch,null,'de');
    assert.equal(await pg.evaluate(()=>LANG.cur),'de');
    await openTalents(pg,'vael'); const deep=T.trees('vael')[0].talents.find(t=>t[1]===2&&!t[7]);
    await pg.evaluate(id=>document.getElementById('tl_'+id).scrollIntoView({block:'center'}),deep[0]); await wait(450);
    await press(pg,touch,'#tl_'+deep[0]); await wait(800);
    const want=await pg.evaluate(id=>talentLearnRestriction('vael',talentBuild('vael'),id),deep[0]);
    assert.equal(await pg.evaluate(()=>(document.querySelector('#tlCard .tl-cw')||{}).textContent||''),want,'the German why line'); assert.match(want,/Gib noch \d+ Punkte/);
    // the note path (a Learn the page lets through but the rules refuse) still fits: one at a time, inside the board
    await pg.evaluate(id=>{ talentTipHide(); talentLearn('vael',id); },deep[0]); await wait(600);
    { const n=await note(pg); noteOk(n,'de locked'); assert.equal(n.text,want); }
    await pg.evaluate(id=>talentSay('vael','x '+id),deep[0]); assert.equal((await note(pg)).count,1,'a new note replaces the old');
    await shot(pg,'after-de-'+tag+'-why');
    assert.deepEqual(pg._errs,[],'no page errors');
  } finally{ if(pg) await pg.context().close(); await s.stop(); } });
}
