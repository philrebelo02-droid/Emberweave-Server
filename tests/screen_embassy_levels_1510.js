'use strict';
/* v1510 (Phil 8 Dec 2026: "I want to see all 10 on the map"): ten guilds, each with its Embassy at levels 1..10, in two rows of five
   on open land, the World Map zoomed in on them. Each Embassy holds its 3x3 squares and shows its level's art. The guild areas are hidden
   for the picture only (ten overlapping diamonds would cover the buildings; the real rules keep areas apart). One shot per size (SHOT64). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_embassy_levels_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const NAMES=['Iron Vow','Ash Lantern','Crow Court','Ember Pact','Gold Thorn','Sky Anvil','Moon Oath','Storm Banner','Deep Root','High Crown'];
const SPOT=i=>[(i%5-2)*4, i<5?-3:3];   // two rows of five, 4 squares apart (v1510: 1x1 on the bigger squares)

function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-15;dx<=15&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
async function openWorld(pg,S){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg); }
/* zoom so about `across` squares fit the screen width, centred on (x, y) */
async function frame(pg,P,across){ await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[P.x,P.y]); await H.wait(1200);
  await pg.evaluate(([x,y,n])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z), sq=GEO.CELL/100*WORLD_W;
    worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(n*sq))); applyWorldZoom();
    z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[P.x,P.y,across]);
  await H.wait(2500);
  await pg.waitForFunction(()=>document.querySelectorAll('#wzoneInner .wnode.gbEmb').length>=10,null,{timeout:30000}).catch(()=>{});
  await pg.addStyleTag({content:'#wzoneInner .gbArea{display:none!important}'});
  await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode.gbEmb img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
  await H.wait(1200); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID]; db.guilds={};
    for(let i=0;i<10;i++){ const gid='g-lv-'+(i+1), [dx,dy]=SPOT(i), p=HB.at(dx,dy);
      const g={id:gid,name:NAMES[i],tag:'L'+(i+1),leader:i===0?H.UID:'nobody-'+i,members:i===0?[H.UID]:[],level:10,xp:0,created:Date.now()-864e5,ranks:[],memberRank:{},log:[]};
      GB.place(g,'embassy',p.x,p.y,g.leader,Date.now()); g.buildings.embassy.level=i+1; db.guilds[gid]=g; }
    me.guildId='g-lv-1'; me.worldLocation=HB.at(0,9);
    fs.writeFileSync(file,JSON.stringify(db)); }
  C.ok(true,'setup: ten guilds, Embassies at levels 1-10 in two rows of five, 6 squares apart',{hub:[HB.cx,HB.cy]});
  const s=await H.server(file); let pg=null;
  try{
    for(const [k,across] of [['full',24],['phone',16]]){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});   /* Phil: "Show me in good quality" */
      await openWorld(pg,S); await frame(pg,mid,across);
      const v=await pg.evaluate(()=>[...document.querySelectorAll('#wzoneInner .wnode.gbEmb')].map(n=>{ const im=n.querySelector('img'), r=n.getBoundingClientRect();
        return {art:(im&&im.getAttribute('src')||'').replace(/^.*\//,''), ok:!!im&&im.naturalWidth>0, w:Math.round(r.width), onScreen:r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}; }));
      const arts=new Set(v.filter(b=>b.ok).map(b=>b.art)), sh=await shot(pg,S.tag+' all 10 Embassy levels',{quality:92,scale:'device'});
      C.ok(arts.size===10&&v.every(b=>b.onScreen),S.tag+' all 10 Embassy levels on the map, each with its own art and on screen',{arts:[...arts].sort(),embassies:v.length,shot:sh});
      if(k==='full'){ for(const [row,dy] of [['levels 1-5',-3],['levels 6-10',3]]){ await frame(pg,HB.at(0,dy),12); await shot(pg,S.tag+' close '+row,{quality:92,scale:'device'}); } }
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
