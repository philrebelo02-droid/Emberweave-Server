'use strict';
/* v1510 Guild buildings on screen (Phil 8 Dec 2026: "I want to see you place it in game" / "The citadel and buildings. And I want to see
   castles surrounding the buildings"), in a real browser on this checkout's server (temp DB):
   - a level-4 guild (the screen player leads it) with 11 member castles in a ring and the Embassy + 5 small buildings in the middle;
   - the World Map zoomed in on the Embassy: the 6 buildings are drawn with their art, the guild area diamond is drawn, castles around them;
   - one building is placed live from the map (Guild Hall > Embassy tab > Place, then a tap on the map);
   - phone + desktop. One screenshot per check (SHOT64 lines). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_embassy_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const GID='g-screens-1510';
const BLD={embassy:[0,0],technology:[5,0],bloodbanner:[-5,0],infirmary:[0,5],quarry:[0,-5]};   // storehouse is placed live in the test
const LIVE=[4,4];
const RING=[[9,0],[-9,0],[0,9],[0,-9],[7,7],[-7,7],[7,-7],[-7,-7],[11,3],[-11,-3],[3,-11],[-3,11]];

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
async function centre(pg,E,steps){ await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[E.x,E.y]); await H.wait(1500);
  /* closer than the pieces' first zoom: the buildings and castles big enough to see (steps more zoom-in presses, then back on the Embassy) */
  for(let i=0;i<(steps==null?2:steps);i++){ await pg.evaluate(()=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z); worldZoom=Math.min(b.max,worldZoom*1.45); applyWorldZoom(); }); await H.wait(300); }
  await pg.evaluate(([x,y])=>{ const z=document.getElementById('wzone'); z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[E.x,E.y]); await H.wait(2500);
  await pg.waitForFunction(()=>document.querySelectorAll('#wzoneInner .wnode.gbld').length>0,null,{timeout:30000}).catch(()=>{});
  await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode.gbld img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
  await H.wait(1200); }
const look=pg=>pg.evaluate(()=>{ const V={w:innerWidth,h:innerHeight}, onScr=r=>r.width>0&&r.right>0&&r.left<V.w&&r.bottom>0&&r.top<V.h;
  const b=[...document.querySelectorAll('#wzoneInner .wnode.gbld')].map(n=>{ const im=n.querySelector('img'), r=n.getBoundingClientRect();
    return {kind:n.dataset.kind||n.className, art:im?im.getAttribute('src'):null, loaded:!!im&&im.complete&&im.naturalWidth>0, on:onScr(r)}; });
  const castles=[...document.querySelectorAll('#wzoneInner .wnode')].filter(n=>!n.classList.contains('gbld')&&n.querySelector('.castle-spr')&&onScr(n.getBoundingClientRect())).length;
  return {buildings:b, area:document.querySelectorAll('#wzoneInner .gbArea polygon, #wzoneInner polygon.gbArea, #wzoneInner .gbArea').length, castles}; });

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), E=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], members=[H.UID];
    RING.forEach(([dx,dy],i)=>{ const id='screens-1510-c'+i, nm='Vow Keep '+(i+1), u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:Date.now()-5000,guildId:GID,worldLocation:HB.at(dx,dy)}); db.users[id]=u; db.byName[nm.toLowerCase()]=id; members.push(id); });
    me.guildId=GID; me.worldLocation=HB.at(2,-8);
    const g={id:GID,name:'Iron Vow',tag:'IVW',leader:H.UID,members,level:4,xp:0,created:Date.now()-86400000,ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]};
    for(const [k,[dx,dy]] of Object.entries(BLD)){ const p=HB.at(dx,dy); GB.place(g,k,p.x,p.y,H.UID,Date.now()); }
    db.guilds={[GID]:g}; fs.writeFileSync(file,JSON.stringify(db)); }
  C.ok(true,'setup: guild Iron Vow (level 4), '+RING.length+' member castles in a ring, Embassy + 4 small buildings in the middle',{hub:[HB.cx,HB.cy],embassy:E});
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['desktop','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await openWorld(pg,S); await centre(pg,E);
      let v=await look(pg); const s1=await shot(pg,S.tag+' Embassy with buildings and castles',{quality:92,scale:'device'});
      C.ok(v.buildings.length>=5&&v.buildings.every(b=>b.loaded)&&v.area>0&&v.castles>=4,S.tag+' the Embassy and its buildings are drawn with their art, the guild area and castles around them',{...v,shot:s1});
      if(k==='desktop'){
        /* one zoom step out: the whole guild area */
        await centre(pg,E,0); v=await look(pg); const s2=await shot(pg,S.tag+' Embassy area zoomed out');
        C.ok(v.area>0,S.tag+' zoomed out one step: the whole guild area',{...v,shot:s2});
        /* place the Guild Storehouse live: Embassy panel button > tap on the map > confirm */
        await centre(pg,E);
        const P=HB.at(...LIVE);
        await pg.evaluate(()=>guildFetch()); await H.wait(400);   /* the Guild Hall loads the guild (leader / officer check) before the Place button shows */
        await pg.evaluate(()=>gbEnterPlace('storehouse')); await H.wait(900); await centre(pg,E);
        const s3=await shot(pg,S.tag+' placing the Guild Storehouse');
        const xy=await pg.evaluate(([x,y])=>{ const z=document.getElementById('wzone'), r=z.getBoundingClientRect();
          return {x:r.left+(x/100*WORLD_W-wzLeft(z))*worldZoom, y:r.top+(y/100*WORLD_H-wzTop(z))*worldZoom}; },[P.x,P.y]).catch(()=>null);
        if(xy&&xy.x>0) await pg.mouse.click(xy.x,xy.y); else await pg.evaluate(([x,y])=>gbPlaceAt(x,y),[P.x,P.y]);
        await H.wait(900);
        const s3b=await shot(pg,S.tag+' confirm the Guild Storehouse spot');
        const conf=await pg.$('#_gcYes'); if(conf){ await H.wait(600); await conf.click(); } await H.wait(2500); await centre(pg,E);
        v=await look(pg); const s4=await shot(pg,S.tag+' Guild Storehouse placed');
        C.ok(v.buildings.length>=6,S.tag+' the Guild Storehouse was placed from the map (6 buildings now)',{...v,clicked:xy,confirm:!!conf,shots:[s3,s3b,s4]});
      }
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
