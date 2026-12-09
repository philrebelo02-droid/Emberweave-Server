'use strict';
/* v1513 (Phil 9 Dec 2026: "I want the alliance banner to be left of their level in world map please" / "The banner needs to not be too small"):
   World Map at the close zoom, castles of two guilds with banners, two guildless castles and your own castle (in a guild).
   Every guild castle: the banner sits LEFT of "Lv N" on the same row (vertically centred), at least 20 screen px tall, the label still
   centred under the castle, the tap target + screen-reader text unchanged; a guildless castle has no banner.
   Phone 844x390 + full screen 1920x1080; both shots also printed as PNG SHOT64 lines (wm-guild-banner-1513-phone.png / -desktop.png). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js');
const TEST='screen_wm_guild_banner_1513.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const GA='g-screens-1513-gbA', GB_='g-screens-1513-gbB';
const BAN_A={shape:1,emblem:3,color:0,img:null}, BAN_B={shape:2,emblem:7,color:5,img:null};
/* [name, guild, dx, dy] around the hub: 2 squares apart so the labels never touch */
const CASTLES=[['Ashenvalor',GA,-4,-2],['Brightfang',GA,0,-2],['Cinderhelm',GB_,4,-2],
  ['Duskwarden',GB_,-4,2],['Emberstorm',null,0,2],['Frostmaker',null,4,2]];

function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-6;dy<=6&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
async function openWorld(pg,S){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], mem={[GA]:[H.UID],[GB_]:[]};
    CASTLES.forEach(([nm,gid,dx,dy],i)=>{ const id='screens-1513-gb'+i, u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:Date.now()-5000,worldLocation:HB.at(dx,dy)}); delete u.guildId; if(gid){ u.guildId=gid; mem[gid].push(id); }
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; });
    me.guildId=GA; me.worldLocation=HB.at(0,0);
    const mk=(id,name,tag,banner)=>({id,name,tag,leader:mem[id][0],members:mem[id],level:5,xp:0,created:Date.now()-86400000,banner,
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]});
    db.guilds={[GA]:mk(GA,'Emberguard','EMB',BAN_A),[GB_]:mk(GB_,'Ashfang','ASH',BAN_B)};
    fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: 2 guilds with banners (4 member castles), 2 guildless castles, your castle in Emberguard',{hub:[HB.cx,HB.cy]}); }
  const s=await H.server(file); let pg=null;
  try{
    // the server row carries the banner object for a guild castle, nothing for a guildless one
    for(const [k,png] of [['phone','phone'],['full','desktop']]){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:k==='phone'?2:1});   /* phone sharp at 2x; full screen 1:1 keeps the PNG small */
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); });
      await openWorld(pg,S);
      await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[mid.x,mid.y]); await H.wait(2500);
      /* close zoom with the castle labels showing (the close level fits about this many squares across) */
      await pg.evaluate(([x,y,n])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z), sq=GEO.CELL/100*WORLD_W;
        worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(n*sq))); applyWorldZoom();
        z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[mid.x,mid.y,k==='full'?16:11]);
      await H.wait(2500);
      await pg.waitForFunction(n=>[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&/^screens-1513-gb/.test(e._wmCity.id)).length>=n,CASTLES.length,{timeout:40000}).catch(()=>{});
      if(k==='phone'){ const rows=await pg.evaluate(()=>REAL_CITIES.filter(c=>/^screens-1513-gb/.test(c.id)).map(c=>({n:c.name,b:c.guildBanner})));
        C.ok(rows.length===CASTLES.length&&rows.every(r=>{ const want=CASTLES.find(c=>c[0]===r.n); return want[1]?(r.b&&r.b.shape===(want[1]===GA?BAN_A:BAN_B).shape&&r.b.emblem===(want[1]===GA?BAN_A:BAN_B).emblem):r.b===null; }),
          'the World Map rows carry the owner\'s guild banner (none for a guildless castle)',rows); }
      const v=await pg.evaluate(()=>{ const zoom=typeof worldZoom==='number'?worldZoom:0;
        const one=(el,name)=>{ const lab=el.querySelector(':scope > .wlab'), lv=lab&&lab.querySelector('.wmLv'), ban=lv&&lv.querySelector('svg.gBanner'), any=lab&&lab.querySelector('svg,img');
          const txt=lv&&[...lv.childNodes].find(n=>n.nodeType===1&&!n.classList.contains('wmGBan'));
          const r=el.getBoundingClientRect(), lr=lab?lab.getBoundingClientRect():null, b=ban?ban.getBoundingClientRect():null, t=txt?txt.getBoundingClientRect():null;
          return {name, lvText:lv?lv.innerText.trim():'', banner:!!ban, anyIcon:!!any,
            bH:b?Math.round(b.height*10)/10:0, bW:b?Math.round(b.width*10)/10:0, gap:b&&t?Math.round((t.left-b.right)*10)/10:null,
            dy:b&&t?Math.round(Math.abs((b.top+b.bottom)/2-(t.top+t.bottom)/2)*10)/10:null,
            nameH:(()=>{ const nm=lab&&lab.querySelector('.nl:not(.wmLv):not(.wmWarT)'); return nm?Math.round(nm.getBoundingClientRect().height*10)/10:0; })(),
            lvH:t?Math.round(t.height*10)/10:0,
            centre:lr?Math.round(Math.abs((lr.left+lr.right)/2-(r.left+r.right)/2)*10)/10:null,
            role:el.getAttribute('role'), aria:el.getAttribute('aria-label')||'', tab:el.tabIndex,
            sharp:ban?getComputedStyle(ban).filter==='none'&&!/blur/.test(getComputedStyle(lab).filter||''):null, onScreen:r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}; };
        const others=[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&/^screens-1513-gb/.test(e._wmCity.id)).map(e=>one(e,e._wmCity.name));
        const me=document.querySelector('#wzoneInner .wnode.city.me');
        return {zoom, nolab:document.getElementById('wzoneInner').classList.contains('wm-nolab'), lab:getComputedStyle(document.getElementById('wzoneInner')).getPropertyValue('--wm-lab'), others, me:me?one(me,'(you)'):null}; });
      C.ok(!v.nolab,S.tag+' the castle labels show at this zoom',{zoom:v.zoom,lab:v.lab});
      const want=n=>CASTLES.find(c=>c[0]===n)[1];
      const guilded=v.others.filter(o=>want(o.name)), guildless=v.others.filter(o=>!want(o.name));
      C.ok(guilded.length===4&&guilded.every(o=>o.banner),S.tag+' every guild castle shows its banner on the level line',guilded.map(o=>[o.name,o.banner]));
      C.ok(guilded.every(o=>o.gap!==null&&o.gap>=0&&o.gap<=8&&o.dy<=2),S.tag+' the banner is LEFT of "Lv N" on the same row, vertically centred',guilded.map(o=>({n:o.name,gap:o.gap,dy:o.dy})));
      C.ok(guilded.every(o=>o.bH>=20),S.tag+' the banner is at least 20 px tall on screen (name + level lines together: '+(guilded[0]?(guilded[0].nameH+guilded[0].lvH):0)+' px)',guilded.map(o=>({n:o.name,h:o.bH,w:o.bW})));
      C.ok(guilded.every(o=>o.sharp===true),S.tag+' the banner is a sharp vector, no blur filter',guilded.map(o=>o.sharp));
      C.ok(guildless.length===2&&guildless.every(o=>!o.banner&&!o.anyIcon),S.tag+' a guildless castle has no banner',guildless);
      C.ok(v.others.every(o=>/^Lv \d+$/.test(o.lvText)),S.tag+' the level line text is still just "Lv N" (no new text)',v.others.map(o=>o.lvText));
      C.ok(v.others.every(o=>o.centre!==null&&o.centre<=2),S.tag+' every label stays centred under its castle',v.others.map(o=>({n:o.name,d:o.centre})));
      C.ok(v.others.every(o=>o.role==='button'&&o.tab===0&&o.aria.startsWith(o.name+' · ')&&/Lv \d+$/.test(o.aria)),S.tag+' tap target + screen-reader text unchanged (worldMapTarget)',v.others.map(o=>o.aria));
      C.ok(v.me&&v.me.banner&&v.me.bH>=20&&v.me.gap>=0&&v.me.dy<=2&&v.me.centre<=2&&v.me.role==='button',S.tag+' your own castle shows your guild\'s banner left of your level',v.me);
      // tapping a guild castle still opens its menu
      const tapped=await pg.evaluate(()=>{ const el=[...document.querySelectorAll('#wzoneInner .wnode.city')].find(e=>e._wmCity&&e._wmCity.name==='Ashenvalor'); if(!el) return null;
        el.click(); return !!(typeof cityMenuEl!=='undefined'&&cityMenuEl&&cityMenuEl.isConnected); });
      C.ok(tapped===true,S.tag+' a tap on a guild castle still opens its menu',tapped);
      await pg.evaluate(()=>{ try{ closeCityMenu(); }catch(_){} }); await H.wait(600);
      await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
      await H.wait(1000);
      const buf=await pg.screenshot({type:'png',scale:'device',timeout:30000});
      fs.writeFileSync(require('path').join(require('os').tmpdir(),'wm-guild-banner-1513-'+png+'.png'),buf);
      console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/wm-guild-banner-1513-'+png+'.png '+buf.toString('base64'));
      await shot(pg,S.tag+' World Map castles with guild banners',{quality:92,scale:'device'});
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
