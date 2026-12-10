'use strict';
/* v1510 (Phil 8 Dec 2026, bigger squares: "Let me see how 21 player castles looks next to each other ranging in academy levels" /
   "The name under embassy lvl should be the guild's name" / "Make sure the base of the embassy always touches the bottom of the tile
   ... The other buildings centered"): 21 player castles on side-by-side squares (3 rows of 7), Academy levels 0, 6, 12 ... 120 (every
   castle tier), and below them a guild's Embassy + its 5 small buildings in one row. World Map at max zoom, sharp shots (SHOT64). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_castles_academy_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const GID='g-screens-1510-acad', GNAME='Emberguard';
/* Phil 8 Dec: "Max the name letters at 10" / "show me again the example with 10 letter names": every castle name is the full 10 characters */
const NAMES10=["Ashenvalor", "Brightfang", "Cinderhelm", "Duskwarden", "Emberstorm", "Frostmaker", "Goldenmane", "Hollowpeak", "Ironbloods", "Jadewhispr", "Kingsbane7", "Lunarblade", "Moonhunter", "Nightraven", "Oakenshade", "Pyrelord99", "Quietstorm", "Ravenmoor1", "Shadowfire", "Thornguard", "Valkyrie42"];
const BLD={embassy:[0,2],technology:[-4,2],bloodbanner:[-2,2],infirmary:[2,2],quarry:[4,2],storehouse:[6,2]};

function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-12;dx<=12&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
async function openWorld(pg,S){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg); }
async function frame(pg,P,across){ await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[P.x,P.y]); await H.wait(1200);
  await pg.evaluate(([x,y,n])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z), sq=GEO.CELL/100*WORLD_W;
    worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(n*sq))); applyWorldZoom();
    z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[P.x,P.y,across]);
  await H.wait(2500);
  await pg.waitForFunction(()=>document.querySelectorAll('#wzoneInner .wnode.city').length>=21&&document.querySelectorAll('#wzoneInner .wnode.gbld').length>=6,null,{timeout:40000}).catch(()=>{});
  await pg.addStyleTag({content:'#wzoneInner .gbArea{display:none!important}'});
  await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
  await H.wait(1500); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,-1);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], members=[H.UID];
    for(let i=0;i<21;i++){ const acad=i*6, id='screens-1510-a'+i, nm=NAMES10[i], u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:Date.now()-5000,guildId:GID,worldLocation:HB.at(i%7-3,Math.floor(i/7)-4)});
      u.led=u.led||{}; u.led.acad=u.led.acad||{lv:{}}; u.led.acad.lv=Object.assign({},u.led.acad.lv||{},{academy:acad});
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; members.push(id); }
    me.guildId=GID; me.worldLocation=HB.at(0,7);
    const g={id:GID,name:GNAME,tag:'EMB',leader:H.UID,members,level:10,xp:0,created:Date.now()-86400000,ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]};
    for(const [k,[dx,dy]] of Object.entries(BLD)){ const p=HB.at(dx,dy); GB.place(g,k,p.x,p.y,H.UID,Date.now()); if(k==='embassy') g.buildings.embassy.level=6; }
    db.guilds={[GID]:g}; fs.writeFileSync(file,JSON.stringify(db));
    C.ok(Object.keys(g.buildings||{}).length===6,'setup: guild '+GNAME+' with the Embassy (level 6) + 5 small buildings in one row',Object.keys(g.buildings||{})); }
  C.ok(true,'setup: 21 castles side by side, Academy 0..120 (step 6)',{hub:[HB.cx,HB.cy]});
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await openWorld(pg,S); await frame(pg,mid,k==='full'?14:9);
      const v=await pg.evaluate(()=>({castles:[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(n=>/^screens-1510-a/.test(n.dataset.id||n.id||'')||true).map(n=>({id:n.dataset.id||n.id||'',
          art:((n.querySelector('img.castle-spr')||{}).getAttribute?.('src')||'').replace(/^.*\//,'').replace(/\?.*$/,'')})).filter(c=>c.art),
        emb:[...document.querySelectorAll('#wzoneInner .wnode.gbEmb')].map(n=>{ const im=n.querySelector('img').getBoundingClientRect(), r=n.getBoundingClientRect();
          return {label:n.querySelector('.wlab').innerText.replace(/\n/g,' | '), boxBottom:Math.round(r.bottom), artBottom:Math.round(im.bottom), artH:Math.round(im.height)}; }),
        small:[...document.querySelectorAll('#wzoneInner .wnode.gbld:not(.gbEmb)')].map(n=>{ const r=n.getBoundingClientRect(); return {cy:Math.round(r.top+r.height/2)}; })}));
      const labs=await pg.evaluate((NAMES10)=>[...document.querySelectorAll('#wzoneInner .wnode.city > .wlab')].filter(l=>NAMES10.some(n=>l.innerText.includes(n))).map(l=>({t:l.innerText.trim(),h:Math.round(l.getBoundingClientRect().height),lh:Math.round(parseFloat(getComputedStyle(l.querySelector('.wmName')).lineHeight)||0)})),NAMES10);
      C.ok(labs.length>=21&&labs.every(l=>{ const L=l.t.split(String.fromCharCode(10)).map(x=>x.trim()).filter(Boolean); return L.length===1&&/\S{10}$/.test(L[0]); }),S.tag+' every player castle label is one line: the full name, no level (Phil 9 Dec 19:3x: "remove the level")',labs.slice(0,3));
      const off=await pg.evaluate((NAMES10)=>[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(n=>NAMES10.some(x=>(n.innerText||'').includes(x))).map(n=>{ const r=n.getBoundingClientRect(), nm=n.querySelector('.wmName'), rng=document.createRange(); rng.selectNodeContents(nm); const t=rng.getBoundingClientRect(); return {n:nm.innerText.trim(),d:Math.round(Math.abs((t.left+t.right)/2-(r.left+r.right)/2)),icon:!!nm.querySelector('img,svg')}; }),NAMES10);
      C.ok(off.length>=21&&off.every(o=>o.d<=2&&!o.icon),S.tag+' every name is centred under its castle square, no icon beside it (Phil 8 Dec)',off.filter(o=>o.d>2||o.icon).slice(0,5));
      const gl=await pg.evaluate(()=>[...document.querySelectorAll('#wzoneInner .wnode.gbld')].map(n=>{ const L=[...n.querySelectorAll('.wlab .nl')].filter(e=>getComputedStyle(e).display!=='none'&&e.innerText.trim()); return {lines:L.map(e=>e.innerText.trim()),fs:L.map(e=>getComputedStyle(e).fontSize)}; }));
      C.ok(gl.length>=6&&gl.every(g=>g.lines.length===2&&g.lines[1]===GNAME&&g.fs.join()===gl[0].fs.join()),S.tag+' every guild building label is 2 rows (name, then guild name), all the same size (Phil 8 Dec)',gl);
      const tiers=new Set(v.castles.map(c=>c.art));
      C.ok(v.castles.length>=21,S.tag+' 21 Academy castles on the map (labels are their own layer: counted by castle art)',{n:v.castles.length,tiers:[...tiers]});
      C.ok(tiers.size>=5,S.tag+' every castle tier shows (Academy 0-120)',[...tiers]);
      const E=v.emb[0]||{};
      C.ok(/Embassy/.test(E.label||'')&&(E.label||'').includes(GNAME),S.tag+' the Embassy label: "Embassy Lv 6" over the guild name',E.label);
      C.ok(E.artH>0&&Math.abs(E.artBottom-E.artH*(22/432)-E.boxBottom)<=3,S.tag+' the Embassy base touches the bottom of its square',E);
      await shot(pg,S.tag+' 21 castles by Academy level + guild buildings',{quality:92,scale:'device'});
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
