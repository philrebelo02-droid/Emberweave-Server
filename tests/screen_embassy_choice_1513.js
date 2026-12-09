'use strict';
/* v1513 (Phil 9 Dec 12:3x: "You click an enemy embassy, should have 2 options, attack and group attack. Then it brings up a normal attack screen.
   Attacking a citadel should only be capable in world map"). In a real browser on this checkout's server (temp DB, Group Attack on): my guild and an
   enemy guild (Ashfang) with an Embassy Lv5 near my castle. On the World Map, zoomed in (full screen + phone):
   - tapping the enemy Embassy opens the castle-style choice: its name and level, then exactly two buttons, Attack and Group Attack;
   - Attack opens the normal attack screen (the castle hero picker, #atkPrep) with the Attack button;
   - Group Attack opens the normal Group Attack picker (wait choice) titled Group Attack · Ashfang;
   - my own Embassy still opens its card (no Attack there).
   Prints SHOT64 lines; the choice on full screen also as embassy-attack-choice-1513.png for Phil. */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_embassy_choice_1513.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const MY='g-screens-1513-mine', EN='g-screens-1513-enemy';
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;   // open land over every square the test uses (x -30..0, y 0..6) plus a margin
    for(let dy=-4;dy<=10&&all;dy++) for(let dx=-34;dx<=4&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
async function openWorld(pg,S){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg); }
async function centre(pg,P){ await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[P.x,P.y]); await H.wait(2000);
  await pg.waitForFunction(gid=>document.querySelector('#wzoneInner .wnode.gbEmb:not(.own)')&&GUILD_BLDS.some(b=>b.gid===gid),EN,{timeout:30000}).catch(()=>{});
  await H.wait(800); }
async function tapEmb(pg,own,touch){ await pg.evaluate(()=>{ try{ closeCityMenu(); }catch(e){} document.getElementById('wmEmbCard')?.remove(); });
  const sel='#wzoneInner .wnode.gbEmb'+(own?'.own':':not(.own)');
  const r=await pg.evaluate(s=>{ const el=document.querySelector(s); if(!el) return null; el.scrollIntoView({block:'center',inline:'center'});
    const i=el.querySelector('img')||el, b=i.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height*0.6}; },sel);
  if(r){ if(touch) await pg.touchscreen.tap(r.x,r.y); else await pg.mouse.click(r.x,r.y); }
  await H.wait(700);
  const got=await pg.evaluate(()=>!!(document.getElementById('wmEmbMenu')||document.getElementById('wmEmbCard')));
  if(!got){ await pg.evaluate(s=>{ document.querySelector(s)?.click(); },sel); await H.wait(600); }   // a label over the tap point: the piece's own click
  return !!r; }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), now=Date.now(); let EP=null;
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID];
    const mk=(id,name,tag)=>({id,name,tag,leader:id===MY?H.UID:'u-enemy-lead',members:id===MY?[H.UID]:['u-enemy-lead'],level:6,xp:0,created:now-86400000,
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[],credentials:40,exp:0});
    const g=mk(MY,'Emberguard','EMB'), e=mk(EN,'Ashfang','ASH');
    const pm=HB.at(-30,0), pe=HB.at(0,0); GB.place(g,'embassy',pm.x,pm.y,H.UID,now-9*86400000); GB.place(e,'embassy',pe.x,pe.y,'u-enemy-lead',now-9*86400000);
    Object.assign(e.buildings.embassy,{level:5,build:300000}); Object.assign(g.buildings.embassy,{level:2,build:1000});
    me.guildId=MY; me.worldLocation=HB.at(-8,6); EP=e.buildings.embassy;
    db.guilds={[MY]:g,[EN]:e}; fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: my guild Emberguard (Embassy Lv2) and the enemy guild Ashfang (Embassy Lv5) near my castle'); }
  const s=await H.server(file,{WORLD_RALLY_ENABLED:'1'}); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await H.prep(pg); await openWorld(pg,S); await centre(pg,EP);
      C.ok(await tapEmb(pg,false,S.touch),S.tag+' the enemy Embassy is drawn on the World Map');
      const m=await pg.evaluate(()=>{ const p=document.getElementById('wmEmbMenu'); if(!p) return null; const r=p.getBoundingClientRect();
        return {title:p.querySelector('.cm-t')?.innerText||'', btn:[...p.querySelectorAll('.cm-b')].map(b=>({a:b.dataset.a,t:b.innerText.trim()})), card:!!document.getElementById('wmEmbCard'),
          box:{x:r.left,y:r.top,w:r.width,h:r.height}, on:r.width>0&&r.left>=-2&&r.top>=-2&&r.right<=innerWidth+2&&r.bottom<=innerHeight+2,
          sameLook:getComputedStyle(p).backgroundColor }; });
      C.ok(m&&/Embassy/.test(m.title)&&/Lv\s*5/.test(m.title)&&/Ashfang/.test(m.title),S.tag+' the choice names the Embassy, its level and guild',m&&m.title);
      C.ok(m&&m.btn.length===2&&m.btn[0].a==='attack'&&/^.*Attack$/.test(m.btn[0].t)&&!/Group/.test(m.btn[0].t)&&m.btn[1].a==='group'&&/Group Attack/.test(m.btn[1].t),S.tag+' exactly two buttons: Attack and Group Attack',m&&m.btn);
      C.ok(m&&!m.card&&m.on,S.tag+' no Embassy pop-up card, the choice is fully on screen',m&&{card:m.card,box:m.box});
      const castleLook=await pg.evaluate(()=>{ const d=document.createElement('div'); d.className='citymenu'; document.getElementById('wzoneInner').appendChild(d); const c=getComputedStyle(d).backgroundColor; d.remove(); return c; });
      C.ok(m&&m.sameLook===castleLook,S.tag+' it is the same menu as an enemy castle\'s',{emb:m&&m.sameLook,castle:castleLook});
      await shot(pg,S.tag+' enemy Embassy - Attack / Group Attack',{quality:92,scale:'device'});
      if(k==='full'){ const clip=await pg.evaluate(()=>{ const p=document.getElementById('wmEmbMenu'), e=document.querySelector('#wzoneInner .wnode.gbEmb:not(.own) img'); const a=p.getBoundingClientRect(), b=e?e.getBoundingClientRect():a;
          const x0=Math.max(0,Math.min(a.left,b.left)-160), y0=Math.max(0,Math.min(a.top,b.top)-120), x1=Math.min(innerWidth,Math.max(a.right,b.right)+160), y1=Math.min(innerHeight,Math.max(a.bottom,b.bottom)+120);
          return {x:x0,y:y0,width:x1-x0,height:y1-y0}; });
        const png=await pg.screenshot({type:'png',clip,scale:'device',timeout:30000});
        console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/embassy-attack-choice-1513.png '+png.toString('base64')); }
      // Attack -> the normal attack screen
      await (S.touch?pg.tap('#wmEmbMenu .cm-b[data-a="attack"]'):pg.click('#wmEmbMenu .cm-b[data-a="attack"]')); await H.wait(1500);
      const a=await pg.evaluate(()=>{ const o=document.getElementById('atkPrep'); return o?{go:o.querySelector('#apGo')?.innerText.trim(),title:o.querySelector('#apGo')?.title||'',grid:o.querySelectorAll('.apGrid .apT').length,mc:!!document.querySelector('.mc-overlay')}:null; });
      C.ok(a&&/Attack/.test(a.go)&&!/Group/.test(a.go)&&/Ashfang/.test(a.title)&&a.grid>0&&!a.mc,S.tag+' Attack opens the normal attack screen (castle hero picker) aimed at Ashfang\'s Embassy',a);
      await shot(pg,S.tag+' Attack - normal attack screen',{quality:88,scale:'device'});
      await pg.evaluate(()=>document.getElementById('atkPrep')?.remove()); await H.wait(300);
      // Group Attack -> the normal Group Attack picker
      await tapEmb(pg,false,S.touch);
      await (S.touch?pg.tap('#wmEmbMenu .cm-b[data-a="group"]'):pg.click('#wmEmbMenu .cm-b[data-a="group"]'));
      await pg.waitForFunction(()=>document.querySelector('.mc-overlay #mcTitle'),null,{timeout:20000}).catch(()=>{}); await H.wait(600);
      const g=await pg.evaluate(()=>{ const o=document.querySelector('.mc-overlay'); return o?{title:o.querySelector('#mcTitle')?.innerText||'',wait:!!o.querySelector('#mcWait'),go:o.querySelector('#mcGo')?.innerText.trim()}:null; });
      C.ok(g&&/Group Attack/.test(g.title)&&/Ashfang/.test(g.title)&&g.wait,S.tag+' Group Attack opens the normal Group Attack picker (gather time choice) aimed at Ashfang\'s Embassy',g);
      await shot(pg,S.tag+' Group Attack - normal picker',{quality:88,scale:'device'});
      await pg.evaluate(()=>document.querySelector('.mc-overlay')?.remove()); await H.wait(300);
      // my own Embassy: its card, no attack
      await centre(pg,{x:EP.x-0,y:EP.y}); await pg.evaluate(gid=>{ const b=GUILD_BLDS.find(x=>x.gid===gid&&x.kind==='embassy'); if(b) mapZoomCloseAt(b.x,b.y); },MY); await H.wait(1500);
      await tapEmb(pg,true,S.touch);
      const own=await pg.evaluate(()=>({card:!!document.getElementById('wmEmbCard'),menu:!!document.getElementById('wmEmbMenu'),attack:!!document.querySelector('#wmEmbCard #ecAttack')}));
      C.ok(own.card&&!own.menu&&!own.attack,S.tag+' my own Embassy opens its card - no attack anywhere but the enemy choice',own);
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
