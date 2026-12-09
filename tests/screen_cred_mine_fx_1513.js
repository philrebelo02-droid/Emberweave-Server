'use strict';
/* v1513 (Phil 9 Dec: "I think the credentials ones needs to be animated" / "So the gold dust floats aroind"): in a real browser on this
   checkout's server (temp DB), a level-4 guild with its Quarry opened: one guild mine pays Diplomatic Credentials, one does not.
   On the World Map, zoomed in on them (desktop + phone):
   - the credential mine is drawn with the special base art and the sparkle strip over it, the strip loads, the overlay sits on the sprite;
   - it ANIMATES: the strip's frame changes over time;
   - a normal guild mine (and a field mine) keeps its usual art, no overlay, nothing moves;
   - tapping the credential mine: its info card shows the animated special icon and the credentials line; a normal one shows neither;
   - leaving the map stops the animation (nothing runs off screen).
   One screenshot per check (SHOT64 lines). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_cred_mine_fx_1513.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const GID='g-screens-1513cm';
const haulBase=level=>{ const L=Math.max(1,Math.min(10,level|0)); return Math.round((40+L*55)*(1+(L-1)*0.18)); };   // server.js mineHaulBase

function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/3);i<cells.length;i+=53){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-12;dy<=12&&all;dy++) for(let dx=-12;dx<=12&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

async function openWorld(pg,S){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg); }
async function centre(pg,P){ await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[P.x,P.y]); await H.wait(1500);
  for(let i=0;i<2;i++){ await pg.evaluate(()=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z); worldZoom=Math.min(b.max,worldZoom*1.45); applyWorldZoom(); }); await H.wait(300); }
  await pg.evaluate(([x,y])=>{ const z=document.getElementById('wzone'); z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[P.x,P.y]); await H.wait(2000);
  await pg.evaluate(()=>{ try{ refreshWorldMineField(); }catch(e){} });
  await pg.waitForFunction(()=>document.querySelector('#wzoneInner .wnode.mine.cmine'),null,{timeout:30000}).catch(()=>{});
  await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode.mine img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
  await H.wait(800); }

/* the drawn mines + the credential mine's frames sampled over ~1.3 s */
const look=(pg,credId,plainId)=>pg.evaluate(async([credId,plainId])=>{
  const inner=document.getElementById('wzoneInner'), q=id=>inner.querySelector('.wnode.mine[data-mine-id="'+CSS.escape(id)+'"]');
  const cm=q(credId), pm=q(plainId), field=inner.querySelector('.wnode.mine:not(.gmine)');
  const load=u=>new Promise(r=>{ const i=new Image(); i.onload=()=>r({u,ok:i.naturalWidth>0,w:i.naturalWidth,h:i.naturalHeight}); i.onerror=()=>r({u,ok:false}); i.src=u; });
  const out={cred:null,plain:null,field:null};
  if(cm){ const img=cm.querySelector('img.wm-mine-spr'), fx=cm.querySelector('.cmFx'), cs=fx&&getComputedStyle(fx), bg=cs&&(cs.backgroundImage.match(/url\("?([^")]+)"?\)/)||[])[1];
    const ir=img.getBoundingClientRect(), fr=fx?fx.getBoundingClientRect():null;
    const frames=[]; for(let i=0;i<10;i++){ if(fx) frames.push(getComputedStyle(fx).backgroundPositionX); await new Promise(r=>setTimeout(r,130)); }
    out.cred={cls:cm.className, art:img.getAttribute('src'), artOk:img.complete&&img.naturalWidth>0, fx:!!fx, on:!!fx&&fx.classList.contains('on'),
      strip:bg?await load(bg):null, anims:fx?fx.getAnimations().map(a=>a.playState):[], frames, distinct:new Set(frames).size,
      img:{w:+ir.width.toFixed(1),h:+ir.height.toFixed(1),cx:+(ir.left+ir.width/2).toFixed(1),cy:+(ir.top+ir.height/2).toFixed(1)},
      box:fr?{w:+fr.width.toFixed(1),h:+fr.height.toFixed(1),cx:+(fr.left+fr.width/2).toFixed(1),cy:+(fr.top+fr.height/2).toFixed(1)}:null}; }
  for(const [k,el] of [['plain',pm],['field',field]]) if(el){ const img=el.querySelector('img.wm-mine-spr');
    out[k]={cls:el.className, art:img&&img.getAttribute('src'), fx:!!el.querySelector('.cmFx'), anims:el.getAnimations({subtree:true}).length}; }
  return out; },[credId,plainId]);
async function tapMine(pg,id,touch){ const sel='#wzoneInner .wnode.mine[data-mine-id="'+id+'"]';
  await pg.evaluate(()=>{ try{ closeCityMenu(); }catch(e){} });
  const r=await pg.evaluate(s=>{ const el=document.querySelector(s); if(!el) return null; el.scrollIntoView({block:'center',inline:'center'}); const b=el.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}; },sel);
  if(r){ if(touch) await pg.touchscreen.tap(r.x,r.y); else await pg.mouse.click(r.x,r.y); }
  await H.wait(700);
  let card=await pg.evaluate(()=>{ const c=document.querySelector('#wzoneInner .citymenu'); return c?c.querySelector('.cm-t')?.innerText||'':null; });
  if(card==null){ await pg.evaluate(s=>{ const el=document.querySelector(s); if(el) el.click(); },sel); await H.wait(600); }   // a label / castle over the tap point: the mine's own click
  return pg.evaluate(async()=>{ const c=document.querySelector('#wzoneInner .citymenu'); if(!c) return null; const fx=c.querySelector('.cmIcon .cmFxHud'), frames=[];
    for(let i=0;i<8;i++){ if(fx) frames.push(getComputedStyle(fx).backgroundPositionX); await new Promise(r=>setTimeout(r,130)); }
    return {text:c.innerText.replace(/\s+/g,' ').slice(0,260), icon:!!c.querySelector('.cmIcon'), iconArt:c.querySelector('.cmIcon img')?.getAttribute('src')||null,
      iconOk:!!c.querySelector('.cmIcon img')&&c.querySelector('.cmIcon img').naturalWidth>0, distinct:new Set(frames).size, frames}; }); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), E=HB.at(0,0); let CRED=null, PLAIN=null;
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID];
    me.guildId=GID; me.worldLocation=HB.at(2,-9);
    const g={id:GID,name:'Gold Vow',tag:'GVW',leader:H.UID,members:[H.UID],level:4,xp:0,created:Date.now()-86400000,ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]};
    GB.place(g,'embassy',E.x,E.y,H.UID,Date.now()); const Q=HB.at(0,-5); GB.place(g,'quarry',Q.x,Q.y,H.UID,Date.now());
    if(g.buildings.quarry&&!(g.buildings.quarry.level>0)) g.buildings.quarry.level=1;
    const now=Date.now(), blocked=new Set(), out=GB.openMines(g,blocked,now,haulBase,Math.random);
    if(!out.ok) throw Error('openMines: '+out.code);
    const nodes=g.guildMines.nodes; nodes.forEach(n=>{ n.openAt=now; n.cred=false; });
    /* the credential mine and a normal one: the two nodes closest to the Embassy */
    nodes.sort((a,b)=>Math.hypot(a.x-E.x,a.y-E.y)-Math.hypot(b.x-E.x,b.y-E.y)); nodes[0].cred=true; CRED=nodes[0]; PLAIN=nodes[1];
    db.guilds={[GID]:g}; fs.writeFileSync(file,JSON.stringify(db)); }
  C.ok(!!CRED&&!!PLAIN,'setup: guild Gold Vow with the Quarry opened; one guild mine pays credentials, the next one does not',{cred:CRED&&{id:CRED.id,x:CRED.x,y:CRED.y},plain:PLAIN&&{id:PLAIN.id,x:PLAIN.x,y:PLAIN.y}});
  const s=await H.server(file); let pg=null;
  try{
    const api=await s.api('/api/world/mines'); const gm=(api.body&&api.body.guildMines)||[];
    C.ok(gm.some(n=>n.id===CRED.id&&n.cred===true)&&gm.some(n=>n.id===PLAIN.id&&n.cred===false),'server: /api/world/mines tells the map which guild mine pays credentials',gm.map(n=>n.id.slice(-4)+':'+n.cred));
    for(const k of ['desktop','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await openWorld(pg,S); await centre(pg,{x:(CRED.x+PLAIN.x)/2,y:(CRED.y+PLAIN.y)/2});
      const v=await look(pg,CRED.id,PLAIN.id); const s1=await shot(pg,S.tag+' credential mine sparkles',{quality:92,scale:'device'});
      const c=v.cred;
      C.ok(!!c&&/mine-guild-cred\.webp/.test(c.art)&&c.artOk&&c.fx&&c.strip&&c.strip.ok&&/sparkle/.test(c.strip.u),S.tag+' the credential mine wears the special base art with the sparkle strip over it (both load)',{...v.cred,frames:undefined,shot:s1});
      C.ok(!!c&&c.box&&Math.abs(c.box.cx-c.img.cx)<=1&&Math.abs(c.box.cy-c.img.cy)<=1&&Math.abs(c.box.w-c.img.w)<=1&&c.box.h<=c.img.h+1,S.tag+' the sparkle sits exactly on the mine sprite',c&&{img:c.img,box:c.box});
      C.ok(!!c&&c.on&&c.anims.includes('running')&&c.distinct>=4,S.tag+' the credential mine ANIMATES: the strip frame changes over time ('+(c?c.distinct:0)+' different frames in 1.3 s)',c&&{anims:c.anims,frames:c.frames});
      C.ok(!!v.plain&&/mine-guild\.png/.test(v.plain.art)&&!v.plain.fx&&v.plain.anims===0,S.tag+' a normal guild mine keeps its usual art and does not move',v.plain);
      if(v.field) C.ok(!v.field.fx&&v.field.anims===0&&!/cred/.test(v.field.art||''),S.tag+' a field mine is unchanged',v.field);
      const p1=await tapMine(pg,CRED.id,S.touch); const s2=await shot(pg,S.tag+' credential mine card');
      C.ok(!!p1&&p1.icon&&p1.iconOk&&/mine-icons-guild-cred\.webp/.test(p1.iconArt)&&p1.distinct>=3&&/Diplomatic Credentials/.test(p1.text),S.tag+' tapping it: the card shows the animated special icon and the credentials line',{...p1,frames:undefined,shot:s2});
      const p2=await tapMine(pg,PLAIN.id,S.touch); const s3=await shot(pg,S.tag+' normal guild mine card');
      C.ok(!!p2&&!p2.icon&&!/Diplomatic Credentials/.test(p2.text),S.tag+' a normal guild mine card: no special icon, no credentials line',{...p2,frames:undefined,shot:s3});
      /* leave the map: nothing keeps running off screen */
      await pg.evaluate(()=>{ try{ closeCityMenu(); }catch(e){} show('home'); }); await H.wait(800);
      const off=await pg.evaluate(()=>{ const fx=document.querySelector('#wzoneInner .wnode.mine.cmine .cmFx'); return {state, present:!!fx, running:fx?fx.getAnimations().filter(a=>a.playState==='running').length:0}; });
      C.ok(off.running===0,S.tag+' off the map the sparkle does not run',off);
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
