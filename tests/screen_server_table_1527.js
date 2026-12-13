'use strict';
/* v1527 THE SERVERS TABLE on screen (Phil 12 Dec 2026: "I want low in green ... Medium ... High in red ... 2000+ it says full" / "more
   professional and emberweave style ... titles above" / his drawing: Server | Name | Pop | Status, all five servers).
   The popup opens with every server answering as on live (the page's svrPing / svrAssign / svrMine answer the way the cluster would):
     Server 1 (current) full, 2,140 online - Full;  Server 2 full, 1,730 - High (a character "xann");  Server 3 full, 1,210 - Medium (no
     character: shown, not tappable);  Server 4 open, 640 - Low + Recommended;  Server 5 not open yet - a dash, "Not open yet".
   Checked at phone 844x390, phone 780x360, desktop 1280x720 and full screen 1920x1080, and in German and Russian at phone size: the four
   titles in order over their columns, every cell inside its column (nothing cut or spilling), the colours, who can be tapped, the
   names, the whole table on screen. The real /api/servers/mine answers this account's own name. LIVE (phone + desktop, popup left open):
   Server 2 stops answering -> Offline row (red dot, dash), answers again -> back to Online + High by itself; counts cross the lines; the
   open server moves (Recommended follows); a new character appears. PNG shots: SHOTPNG <name> <base64>.
   On a build without the table (the "before" run) it only takes the shots. */
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_server_table_1527.js', C=H.checker(TEST);
const HEROES={vael:30,aureth:30,sylthaine:30,vireo:30,brannus:30};
const RUNS=[
  {w:844,h:390,touch:true,lang:'en',tag:'phone 844x390',shot:'phone'},
  {w:780,h:360,touch:true,lang:'en',tag:'phone 780x360',shot:'phone-small'},
  {w:1280,h:720,touch:false,lang:'en',tag:'desktop 1280x720',shot:'desktop'},
  {w:1920,h:1080,touch:false,lang:'en',tag:'full screen 1920x1080',shot:'fullscreen'},
  {w:844,h:390,touch:true,lang:'de',tag:'phone 844x390 German',shot:'phone-de'},
  {w:844,h:390,touch:true,lang:'ru',tag:'phone 844x390 Russian',shot:'phone-ru'},
  {w:1280,h:720,touch:false,lang:'ru',tag:'desktop 1280x720 Russian',shot:'desktop-ru'},
];
/* the rows as /api/front/assign sends them to a player: the band from the server's own function, never the count */
const FD=require('../server/front-door.js');
const band=(state,n)=>state==='closed'?null:FD.loadBand(n);
const ASSIGN={ok:true,server:4,open:4,rows:[
  {id:1,state:'full',up:true,load:band('full',2140)},{id:2,state:'full',up:true,load:band('full',1730)},{id:3,state:'full',up:true,load:band('full',1210)},
  {id:4,state:'open',up:true,load:band('open',640)},{id:5,state:'closed',up:true,load:null}]};
const CHARS={1:'xan',2:'xann'};
async function png(pg,name){ try{ const buf=await pg.screenshot({type:'png',scale:'css',timeout:30000}); console.log('SHOTPNG '+name+' '+buf.toString('base64')); }
  catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,160)+')'); } }
(async()=>{
  const {file}=H.seedDB(HEROES); const s=await H.server(file); let pg=null;
  try{
    for(const R of RUNS){ const size=R.tag;
      pg=await H.game(s.port,{w:R.w,h:R.h,touch:R.touch,lang:R.lang}); await H.clean(pg); await H.prep(pg);
      const isNew=await pg.evaluate(()=>typeof svrRowIn==='function');
      if(isNew && R===RUNS[0]){
        const m=await pg.evaluate(async()=>{ const j=await api('/api/servers/mine'); return {j,name:ACC.name}; });
        C.ok(m.j&&m.j.ok&&m.j.chars&&m.j.chars['1']===m.name&&m.j.guest===false&&Object.keys(m.j.chars).join()==='1','the real /api/servers/mine answers this account\'s own name on this server (no other servers on a lone test server)',m.j); }
      /* the page's three network calls answer from data the test can change while the popup is open (refresh every 400 ms here, 15 s live) */
      await pg.evaluate(([A,CH])=>{ window.__SA=JSON.parse(JSON.stringify(A)); window.__SC=Object.assign({},CH); window.__SP={1:true,2:true,3:true,4:true,5:true};
        window.EW_SVR_REFRESH_MS=400;
        window.svrPing=s=>Promise.resolve(!!window.__SP[s.id]); window.svrAssign=()=>Promise.resolve(JSON.parse(JSON.stringify(window.__SA)));
        window.svrMine=()=>Promise.resolve({ok:true,here:1,chars:Object.assign({},window.__SC),unknown:[]}); svrOpen(); },[ASSIGN,CHARS]);
      await pg.waitForFunction(()=>{ const r=document.querySelectorAll('#svrPanel .svrRow'); return r.length&&[...r].every(b=>!/…/.test(b.innerText)); },null,{timeout:15000}).catch(()=>{});
      await H.wait(400);
      if(!isNew){ await png(pg,'before-'+R.shot+'.png'); C.ok(await pg.evaluate(()=>!!document.getElementById('svrPanel')),size+' (before) the old panel opens'); try{ await pg._ctx.close(); }catch(_){} pg=null; continue; }
      const L=await pg.evaluate(()=>({cols:['svr.servers','svr.col_character','svr.col_population','svr.col_status'].map(k=>t(k)),
        load:['svr.load_low','svr.load_medium','svr.load_high','svr.load_full'].map(k=>t(k)),on:t('svr.online'),off:t('svr.offline'),soon:t('svr.not_open'),cur:t('svr.current'),rec:t('svr.recommended')}));
      const g=await pg.evaluate(()=>{ const box=document.querySelector('#svrPanel .svrBox'), cols=[...document.querySelectorAll('#svrPanel .svrCols > span')];
        const rr=e=>{ const r=e.getBoundingClientRect(); return {x:r.left,r:r.right,y:r.top,b:r.bottom,w:r.width,h:r.height}; };
        const spill=e=>e.scrollWidth>e.clientWidth+1;
        const rows=[...document.querySelectorAll('#svrPanel .svrRow')].map(b=>{ const cells=[...b.querySelectorAll(':scope > .svrC')];
          const inner=[...b.querySelectorAll('.svrTag,.svrNm,.svrChar,.svrState,.svrDot')].map(e=>({c:e.className,...rr(e),cell:rr(e.closest('.svrC'))}));
          const lt=b.querySelector('.svrLoad');
          return {id:+b.dataset.id,dis:b.disabled,cells:cells.map(rr),spill:cells.some(spill)||[...b.querySelectorAll('.svrChar')].some(e=>e.scrollWidth>e.clientWidth+1&&!e.title),
            out:inner.filter(i=>i.x<i.cell.x-1||i.r>i.cell.r+1).map(i=>i.c),
            name:b.querySelector('.svrNm').innerText, chips:[...b.querySelectorAll('.svrName .svrTag')].map(e=>e.innerText.trim()),
            ch:b.querySelector('.svrChar').innerText.trim(), load:lt?lt.dataset.load:null, loadTx:lt?lt.innerText.trim():b.querySelector('.svrCLoad').innerText.trim(),
            loadCol:lt?getComputedStyle(lt).color:null, st:b.querySelector('.svrState').innerText.trim(), rect:rr(b), front:SL.front(b)}; });
        const list=document.querySelector('#svrPanel .svrList');
        return {box:rr(box),inView:SL.inView(box),cols:cols.map(c=>({tx:c.innerText.trim(),...rr(c),spill:spill(c)})),rows,listScroll:list.scrollHeight>list.clientHeight+1,
          vw:innerWidth,vh:innerHeight,frame:getComputedStyle(box,'::after').borderImageSource}; });
      C.ok(g.inView&&g.box.w<=g.vw&&g.box.h<=g.vh,size+' the table is on screen',{box:g.box,vw:g.vw,vh:g.vh});
      C.ok(/shrine-inset-frame/.test(g.frame),size+' framed in the gold inset frame',g.frame);
      C.ok(g.cols.map(c=>c.tx).join('|')===L.cols.join('|'),size+' titles in Phil\'s order: '+L.cols.join(' | '),g.cols.map(c=>c.tx));
      C.ok(g.cols.every(c=>!c.spill)&&g.cols.every((c,i)=>i===0||c.x>=g.cols[i-1].r-0.5),size+' no title spills out of its column',g.cols.map(c=>[c.tx,Math.round(c.x),Math.round(c.r)]));
      C.ok(g.rows.map(r=>r.id).join()==='1,2,3,4,5',size+' all five servers listed',g.rows.map(r=>r.id));
      C.ok(g.rows.every(r=>r.cells.length===4&&r.cells.every((c,i)=>Math.abs(c.x-g.cols[i].x)<=16)),size+' each cell sits under its title',g.rows.map(r=>r.cells.map(c=>Math.round(c.x))).concat([g.cols.map(c=>Math.round(c.x))]));
      C.ok(g.rows.every(r=>!r.spill&&!r.out.length),size+' nothing spills out of a cell (chips, names, status)',g.rows.map(r=>({id:r.id,spill:r.spill,out:r.out})));
      const by=id=>g.rows.find(r=>r.id===id)||{};
      C.ok(by(1).load==='full'&&by(2).load==='high'&&by(3).load==='medium'&&by(4).load==='low'&&by(5).load===null&&by(5).loadTx==='–',
        size+' population: 2,140 Full, 1,730 High, 1,210 Medium, 640 Low, not-open Server 5 a dash',g.rows.map(r=>[r.id,r.load,r.loadTx]));
      C.ok(by(1).loadTx===L.load[3]&&by(2).loadTx===L.load[2]&&by(3).loadTx===L.load[1]&&by(4).loadTx===L.load[0],size+' in this language\'s words',g.rows.map(r=>r.loadTx));
      C.ok(by(4).loadCol==='rgb(79, 224, 129)'&&by(3).loadCol==='rgb(255, 166, 61)'&&by(2).loadCol==='rgb(255, 91, 80)'&&by(1).loadCol==='rgb(255, 227, 222)',size+' colours: Low green, Medium orange, High red, Full white on dark red',g.rows.map(r=>[r.id,r.loadCol]));
      C.ok(by(1).ch==='xan'&&by(2).ch==='xann'&&by(3).ch==='–'&&by(4).ch==='–'&&by(5).ch==='–',size+' character names on Servers 1 and 2, a dash on the others',g.rows.map(r=>[r.id,r.ch]));
      C.ok([1,2,3,4].every(i=>by(i).st===L.on)&&by(5).st===L.soon,size+' status: Online, and Server 5 "'+L.soon+'"',g.rows.map(r=>[r.id,r.st]));
      C.ok(by(1).chips.includes(L.cur)&&by(4).chips.includes(L.rec)&&!by(2).chips.length,size+' Current on Server 1, Recommended on the open Server 4',g.rows.map(r=>[r.id,r.chips]));
      C.ok(!by(1).dis&&!by(2).dis&&by(3).dis&&!by(4).dis&&by(5).dis,size+' tappable: 1 (here), 2 (a character), 4 (open); not 3 (full, no character) or 5 (not open)',g.rows.map(r=>[r.id,r.dis]));
      if(R.touch&&R.w>=844) C.ok(g.rows.every(r=>r.rect.b<=g.box.b&&r.front),size+' all five rows show without scrolling',{rows:g.rows.map(r=>Math.round(r.rect.b)),box:Math.round(g.box.b),scroll:g.listScroll});
      else C.ok(g.rows.every(r=>r.front)||g.listScroll,size+' every row shows (or the list scrolls inside the frame)',{scroll:g.listScroll});
      C.ok(!pg._errs.length,size+' no page errors',pg._errs.slice(0,3));
      await png(pg,'after-'+R.shot+'.png');
      if(R.shot==='phone'||R.shot==='desktop'){   // LIVE: the popup stays open while the servers change
        const rowNow=()=>pg.evaluate(()=>[...document.querySelectorAll('#svrPanel .svrRow')].map(b=>{ const lt=b.querySelector('.svrLoad'), d=b.querySelector('.svrDot');
          return {id:+b.dataset.id,status:b.dataset.status,st:b.querySelector('.svrState').innerText.trim(),dot:getComputedStyle(d).backgroundColor,load:lt?lt.dataset.load:null,
            pop:b.querySelector('.svrCLoad').innerText.trim(),ch:b.querySelector('.svrChar').innerText.trim(),dis:b.disabled,rec:!!b.querySelector('.svrRec')}; }));
        await pg.evaluate(([b4,b5])=>{ window.__SP[2]=false; const r=window.__SA.rows; r[3].state='full'; r[3].load=b4; r[4].state='open'; r[4].load=b5; window.__SA.open=5; window.__SA.server=5; window.__SC[3]='xan3'; },[band('full',1600),band('open',20)]);
        await pg.waitForFunction(()=>{ const b=document.querySelector('#svrPanel .svrRow[data-id="2"]'); return b&&b.dataset.status==='offline'&&document.querySelector('#svrPanel .svrRow[data-id="5"] .svrLoad'); },null,{timeout:8000}).catch(()=>{});
        await H.wait(500); let v=await rowNow(); const at=id=>v.find(r=>r.id===id)||{};
        C.ok(at(2).status==='offline'&&at(2).st===L.off&&at(2).dot==='rgb(224, 80, 74)'&&at(2).pop==='–'&&at(2).load===null&&at(2).dis,size+' LIVE: Server 2 stops answering - its row turns Offline by itself: red dot, "Offline", population a dash (no stale High), not tappable',at(2));
        C.ok(at(4).load==='high'&&!at(4).rec&&at(5).load==='low'&&at(5).status==='online'&&at(5).rec&&!at(5).dis,size+' LIVE: Server 4 climbs to 1,600 (High) and fills, Server 5 opens: Low, Online, Recommended moves to it, tappable',{4:at(4),5:at(5)});
        C.ok(at(3).ch==='xan3'&&!at(3).dis,size+' LIVE: a character made on Server 3 shows its name and the row becomes tappable',at(3));
        await png(pg,'live-server2-offline-'+R.shot+'.png');
        await pg.evaluate(()=>{ window.__SP[2]=true; });
        await pg.waitForFunction(()=>{ const b=document.querySelector('#svrPanel .svrRow[data-id="2"]'); return b&&b.dataset.status==='online'; },null,{timeout:8000}).catch(()=>{});
        await H.wait(300); v=await rowNow();
        C.ok(at(2).status==='online'&&at(2).st===L.on&&at(2).dot==='rgb(62, 207, 110)'&&at(2).load==='high'&&!at(2).dis,size+' LIVE: Server 2 answers again - the row flips back by itself: green dot, "Online", High',at(2));
        await pg.evaluate(b=>{ window.__SA.rows[1].load=b; },band('full',999));
        await pg.waitForFunction(()=>{ const e=document.querySelector('#svrPanel .svrRow[data-id="2"] .svrLoad'); return e&&e.dataset.load==='low'; },null,{timeout:8000}).catch(()=>{});
        v=await rowNow(); C.ok(at(2).load==='low',size+' LIVE: Server 2 drops to 999 online - Low',at(2));
        C.ok(!pg._errs.length,size+' LIVE: no page errors',pg._errs.slice(0,3));
        await pg.evaluate(()=>svrClose()); await H.wait(1000);
        C.ok(await pg.evaluate(()=>!document.getElementById('svrPanel')),size+' closed: the refresh stops with the popup'); }
      try{ await pg._ctx.close(); }catch(_){} pg=null; }
  } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})().catch(e=>{ console.error(e); process.exit(1); });
