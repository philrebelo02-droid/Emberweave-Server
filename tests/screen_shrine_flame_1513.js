'use strict';
/* v1513 SHRINE FLAME STEALING (Phil 9 Dec 2026): "When you click your shrine flame button it will show you either who's cores you are
   holdings, or if someone has yours it will show their name in red" / "the player can send it back by clicking in shrine flame clicking the
   players name then clicking send back flame". On the War Shrine screen (phone landscape + desktop):
   - holding 3 enemy flames: the badge says so; tapping it opens the flame panel - 3 names, time left, Tears an hour, 3 of 10 slots;
     tapping a name shows "Send back flame"; sending writes both players on the server and the row goes;
   - flame stolen: the badge and the panel name the holder in red, with the time until it comes home;
   - Utility: Flame Thief sits beside WAR DRUMS (row 12).
   Prints PNG shots (SHOTPNG <name> <base64>) of the panel holding 3 flames and of the stolen view. */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const W=require('../server/war-shrine.js');
const TEST='screen_shrine_flame_1513.js', C=H.checker(TEST);
const HEROES={vael:70,aureth:70,sylthaine:70,vireo:70,brannus:70,calypsa:70,dandra:70,grosk:70,umbris:70,lumi:70};
const HR=3600000, NOW=Date.now();
const SIZES=[{w:844,h:390,touch:true,tag:'phone 844x390'},{w:1280,h:720,touch:false,tag:'desktop 1280x720'}];
const VICTIMS=[['flv1','Grimfang',30],['flv2','Ashen Vow',70],['flv3','Moonreaver',100]];   // [id, name, hours held]
async function png(pg,name){ try{ const buf=await pg.screenshot({type:'png',scale:'css',timeout:30000}); console.log('SHOTPNG '+name+' '+buf.toString('base64')); }
  catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,160)+')'); } }
function seed(mode){
  const {file}=H.seedDB(HEROES,u=>{ u.led.tears=250000;
    u.led.shrine={r:{u_galemarch:1,u_forcedmarch:2,u_irongates:2,u_siegecraft:2,u_wardrums:1,u_flamethief:3},dimUntil:0,day:'2026-01-01',guard:0,held:[],fl:null};
    if(mode==='hold') u.led.shrine.held=VICTIMS.map(([id,name,h],i)=>({id,name,at:NOW-h*HR,tph:[10.42,4.17,20.83][i],paid:NOW-h*HR,frac:0}));
    if(mode==='stolen') u.led.shrine.fl={by:'flv1',name:'Grimfang',at:NOW-50*HR}; });
  const db=JSON.parse(fs.readFileSync(file,'utf8'));
  for(const [id,name,h] of VICTIMS){ db.users[id]={id,name,created:NOW-9e8,rank:1,coins:0,team:[],wall:[],roster:{},
      led:{v:1,migratedAt:NOW-9e8,rev:1,gold:0,gems:0,px:2e9,hero:{},unlocked:{},frags:{},txs:[],tears:0,
        shrine:{r:{f_prospector:1,f_tearwell:5},dimUntil:0,day:'',guard:0,held:[],fl:mode==='hold'?{by:H.UID,name:'You',at:NOW-h*HR}:null}}};
    db.byName[name.toLowerCase()]=id; }
  fs.writeFileSync(file,JSON.stringify(db)); return file; }
async function openShrine(pg,S){ await H.prep(pg); const how=await H.openBuilding(pg,'shrine',S.touch);
  await pg.waitForFunction(()=>document.querySelector('#wsMap .wsTree [data-ws]'),null,{timeout:30000}).catch(()=>{}); await H.wait(900); await H.prep(pg); return how; }
const tap=async(pg,S,sel)=>{ if(S.touch) await pg.tap(sel); else await pg.click(sel); await H.wait(500); };
(async()=>{
  C.ok(W.BY_ID.u_flamethief&&W.FLAME.holdMax===10,'setup: Flame Thief and the 10-flame cap exist');
  // 1. holding 3 flames
  { const file=seed('hold'); const s=await H.server(file); let pg=null;
    try{
      for(const S of SIZES){ const size=S.w+'x'+S.h;
        pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
        const how=await openShrine(pg,S);
        const b=await pg.evaluate(()=>({tx:SL.txt('#wsMap [data-wsflame]'),st:(document.querySelector('#wsMap [data-wsflame]')||{}).dataset?.wsflame,front:SL.front('#wsMap [data-wsflame]'),view:SL.inView('#wsMap [data-wsflame]')}));
        C.ok(b.st==='lit'&&/Shrine Flame lit/.test(b.tx)&&/\d held/.test(b.tx)&&b.front&&b.view,size+' the badge reads "Shrine Flame lit · N held" and nothing covers it ('+how+')',b);
        await tap(pg,S,'#wsMap [data-wsflame]');
        const p=await pg.evaluate(()=>{ const o=document.getElementById('wsFlPanel'); if(!o) return null;
          return {tx:SL.txt('#wsFlPanel'), rows:[...o.querySelectorAll('[data-wsfl]')].map(r=>r.innerText.replace(/\s+/g,' ').trim()), full:o.querySelectorAll('.wsFlSlot.wsFlFull').length, slots:o.querySelectorAll('.wsFlSlot').length,
            mine:(o.querySelector('[data-wsflmine]')||{}).dataset?.wsflmine, inView:SL.inView('#wsFlPanel'), rowsFront:[...o.querySelectorAll('[data-wsfl]')].every(r=>SL.front(r))}; });
        const n=S===SIZES[0]?3:2;
        C.ok(p&&p.rows.length===n&&p.full===n&&p.slots===10&&p.mine==='home'&&/Enemy flames you hold \(\d\/10\)/.test(p.tx)&&p.rows.every(r=>/Home in (\d+ d \d+ h|\d+ h \d+ min)/.test(r)&&/Tears of Blood an hour/.test(r)),
          size+' tapping it opens the flame panel: your flame is home, '+n+' enemy flames (name, time home, Tears an hour), '+n+' of 10 slots',p);
        C.ok(p&&p.inView&&p.rowsFront,size+' the panel is on screen and every name can be tapped',p&&{inView:p.inView,front:p.rowsFront});
        C.ok(p&&/Grimfang|Ashen Vow/.test(p.tx)&&/on each wall hit: 20%/.test(p.tx),size+' the names and your 20% steal chance (Flame Thief 3/5) show',p&&p.tx);
        if(S===SIZES[0]) await png(pg,'flame-panel-holding-3.png'); else await png(pg,'flame-panel-holding-2-desktop.png');
        // tap a name -> Send back flame
        const id=await pg.evaluate(()=>document.querySelector('#wsFlPanel [data-wsfl]').dataset.wsfl);
        await tap(pg,S,'#wsFlPanel [data-wsfl="'+id+'"]');
        const sb=await pg.evaluate(()=>({btn:SL.txt('#wsFlPanel [data-wsflsend]'),front:document.querySelector('#wsFlPanel [data-wsflsend]')?SL.front('#wsFlPanel [data-wsflsend]'):false}));
        C.ok(/Send back flame/.test(sb.btn)&&sb.front,size+' tapping the name shows "Send back flame"',sb);
        await tap(pg,S,'#wsFlPanel [data-wsflsend]');
        await pg.waitForFunction(n=>document.querySelectorAll('#wsFlPanel [data-wsfl]').length===n-1,n,{timeout:15000}).catch(()=>{});
        const after=await pg.evaluate(()=>({rows:document.querySelectorAll('#wsFlPanel [data-wsfl]').length,tx:SL.txt('#wsFlPanel')}));
        await H.wait(600); const dv=JSON.parse(fs.readFileSync(file,'utf8')).users[id];
        C.ok(after.rows===n-1&&/flame was sent home/.test(after.tx)&&dv&&!dv.led.shrine.fl&&dv.led.shrine.guard>Date.now(),size+' Send back flame: the row goes, the owner has it back and protected on the server',{after,owner:dv&&dv.led.shrine});
        await tap(pg,S,'#wsMap [data-wsflclose]');   /* v1523: the x sits on the pop-up's frame */
        C.ok(await pg.evaluate(()=>!document.getElementById('wsFlPanel')),size+' the panel closes');
        // Flame Thief beside WAR DRUMS
        await tap(pg,S,'[data-wstab="utility"]');
        /* v1523: the tree is laid out as tiles - Flame Thief is on WAR DRUMS' row, to its right; its pop-up names the Shrine Flame */
        const ut=await pg.evaluate(()=>{ const c=document.querySelector('#wsMap [data-ws="u_flamethief"]'), d=document.querySelector('#wsMap [data-ws="u_wardrums"]'); if(!c||!d) return null;
          c.scrollIntoView({block:'center'}); const a=c.getBoundingClientRect(), b=d.getBoundingClientRect();
          return {label:c.getAttribute('aria-label'),rank:c.innerText.replace(/\s+/g,''),sameRow:Math.abs((a.top+a.height/2)-(b.top+b.height/2))<b.height*0.2,right:a.left>b.right,front:SL.front(c)}; });
        if(ut&&ut.front) await tap(pg,S,'#wsMap [data-ws="u_flamethief"]');
        const ft=await pg.evaluate(()=>SL.txt('#wsMap .wsDet'));
        C.ok(ut&&ut.sameRow&&ut.right&&/Flame Thief/.test(ut.label)&&ut.rank==='3/5'&&/Shrine Flame/.test(ft)&&ut.front,size+' Utility: Flame Thief 3/5 sits beside WAR DRUMS',{ut,ft});
        await H.wait(300); if(S===SIZES[0]) await png(pg,'flame-thief-utility.png');
        try{ await pg._ctx.close(); }catch(_){} pg=null; }
    } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); } }
  // 2. your flame is stolen
  { const file=seed('stolen'); const s=await H.server(file); let pg=null;
    try{
      for(const S of SIZES){ const size=S.w+'x'+S.h;
        pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch});
        await openShrine(pg,S);
        const b=await pg.evaluate(()=>{ const e=document.querySelector('#wsMap [data-wsflame] .wsFlRed'); return {st:(document.querySelector('#wsMap [data-wsflame]')||{}).dataset?.wsflame,tx:SL.txt('#wsMap [data-wsflame]'),red:e?getComputedStyle(e).color:null,name:e&&e.innerText}; });
        C.ok(b.st==='stolen'&&/Flame taken by Grimfang/.test(b.tx)&&b.name==='Grimfang'&&b.red==='rgb(255, 75, 75)',size+' stolen: the badge says "Flame taken by Grimfang", the name in red',b);
        await tap(pg,S,'#wsMap [data-wsflame]');
        const p=await pg.evaluate(()=>{ const o=document.getElementById('wsFlPanel'), e=o&&o.querySelector('[data-wsflmine="stolen"] .wsFlRed'); return o?{tx:SL.txt('#wsFlPanel'),red:e?getComputedStyle(e).color:null,name:e&&e.innerText,first:o.querySelector('[data-wsflmine]')===o.querySelector('.wsFlHead').nextElementSibling}:null; });
        C.ok(p&&p.name==='Grimfang'&&p.red==='rgb(255, 75, 75)'&&p.first&&/has your Shrine Flame/.test(p.tx)&&/Home in 2 d 2[12] h/.test(p.tx)&&/You hold no enemy flames/.test(p.tx),size+' the panel opens with the holder\'s name in red at the top and the time until it comes home (2 d 22 h)',p);
        if(S===SIZES[0]) await png(pg,'flame-panel-stolen.png'); else await png(pg,'flame-panel-stolen-desktop.png');
        try{ await pg._ctx.close(); }catch(_){} pg=null; }
    } finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); } }
  C.done();
})().catch(e=>{ console.error(e); process.exit(1); });
