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
/* Ashfang has an UPLOADED picture (a real ~30 KB PNG, the size a player upload can be): castle rows must not carry it, the page fetches it once */
function bigPng(){ const zlib=require('zlib'), W=64, H_=64, raw=Buffer.alloc((W*3+1)*H_);
  for(let y=0;y<H_;y++){ raw[y*(W*3+1)]=0; for(let x=0;x<W;x++){ const o=y*(W*3+1)+1+x*3, on=((x+y)>>3)&1; raw[o]=on?235:40; raw[o+1]=on?170:90; raw[o+2]=on?40:170; } }
  const crcT=(()=>{ const t=[]; for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
  const crc=b=>{ let c=0xffffffff; for(const x of b) c=crcT[(c^x)&255]^(c>>>8); return (c^0xffffffff)>>>0; };
  const chunk=(t,d)=>{ const l=Buffer.alloc(4); l.writeUInt32BE(d.length); const td=Buffer.concat([Buffer.from(t),d]); const c=Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l,td,c]); };
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(W,0); ihdr.writeUInt32BE(H_,4); ihdr[8]=8; ihdr[9]=2;
  const pad=Buffer.concat([Buffer.from('Comment\0'),Buffer.alloc(30000,65)]);
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('tEXt',pad),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64'); }
const BAN_A={shape:1,emblem:3,color:0,img:null}, BAN_B={shape:2,emblem:7,color:5,img:bigPng()};
/* [name, guild, dx, dy] around the hub: 2 squares apart so the labels never touch */
const CASTLES=[['Ashenvalor',GA,-4,-2],['Brightfang',GA,-4,0],['Cinderhelm',GB_,4,-2],
  ['Duskwarden',GB_,-4,2],['Emberstorm',null,0,2],['Frostmaker',null,4,2],['Glimmerholt',GB_,4,0]];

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
      if(nm==='Glimmerholt') u.shieldUntil=Date.now()+3*3600000;   /* a shielded castle (peace dome) */
      if(nm==='Brightfang') u.wallDur={pct:20,t:Date.now()};       /* a burning castle (damaged wall) */
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; });
    me.guildId=GA; me.worldLocation=HB.at(0,0);
    const mk=(id,name,tag,banner)=>({id,name,tag,leader:mem[id][0],members:mem[id],level:5,xp:0,created:Date.now()-86400000,banner,
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]});
    db.guilds={[GA]:mk(GA,'Emberguard','EMB',BAN_A),[GB_]:mk(GB_,'Ashfang','ASH',BAN_B)};
    fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: 2 guilds with banners (5 member castles, Ashfang with an uploaded ~30 KB picture), 2 guildless castles, your castle in Emberguard',{hub:[HB.cx,HB.cy]}); }
  const s=await H.server(file); let pg=null;
  try{
    // the server row carries the banner object for a guild castle, nothing for a guildless one
    for(const [k,png] of [['phone','phone'],['full','desktop']]){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:k==='phone'?2:1});   /* phone sharp at 2x; full screen 1:1 keeps the PNG small */
      const imgReq=[]; pg.on('request',r=>{ if(/\/api\/guild\/banner-img/.test(r.url())) imgReq.push(r.url()); });
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); G.showGrid=true; });   /* the Grid ON: the shots show the tile lines */
      await openWorld(pg,S);
      await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[mid.x,mid.y]); await H.wait(2500);
      /* close zoom with the castle labels showing (the close level fits about this many squares across) */
      await pg.evaluate(([x,y,n])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z), sq=GEO.CELL/100*WORLD_W;
        worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(n*sq))); applyWorldZoom();
        z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[mid.x,mid.y,k==='full'?16:11]);
      await H.wait(2500);
      await pg.waitForFunction(n=>[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&/^screens-1513-gb/.test(e._wmCity.id)).length>=n,CASTLES.length,{timeout:40000}).catch(()=>{});
      { const sz=await pg.evaluate(()=>[..._rcRaw.values()].filter(c=>/^screens-1513-gb/.test(c.id)).map(c=>{ const j=JSON.stringify(c), w=Object.assign({},c); delete w.guildBanner;
          return {n:c.name, gb:c.guildBanner, extra:j.length-JSON.stringify(w).length, inline:/data:image/.test(j)}; }));
        const pic=sz.filter(r=>r.gb&&r.gb.imgV);
        C.ok(pic.length>=2&&pic.every(r=>r.extra<200&&!r.inline&&!('img' in r.gb)),S.tag+' a castle of a guild with an uploaded picture: the banner adds under 200 bytes to its row (no picture inline, just imgV)',sz); }
      if(k==='phone'){ const rows=await pg.evaluate(()=>REAL_CITIES.filter(c=>/^screens-1513-gb/.test(c.id)).map(c=>({n:c.name,b:c.guildBanner})));
        C.ok(rows.length===CASTLES.length&&rows.every(r=>{ const want=CASTLES.find(c=>c[0]===r.n); return want[1]?(r.b&&r.b.shape===(want[1]===GA?BAN_A:BAN_B).shape&&r.b.emblem===(want[1]===GA?BAN_A:BAN_B).emblem&&(want[1]===GA?!r.b.imgV:/^[0-9a-f]{10}$/.test(r.b.imgV||''))):r.b===null; }),
          'the World Map rows carry the owner\'s guild banner (none for a guildless castle)',rows); }
      const v=await pg.evaluate(()=>{ const zoom=typeof worldZoom==='number'?worldZoom:0, inner=document.getElementById('wzoneInner'), IR=inner.getBoundingClientRect();
        /* the castle tile's bottom grid line, from the tile geometry: the piece's top % is its tile centre, the tile is GEO.CELL % tall */
        const lineOf=el=>IR.top+(parseFloat(el.style.top)+GEO.CELL/2)/100*IR.height;
        const sqPx=parseFloat(getComputedStyle(inner).getPropertyValue('--wm-sq'))*worldZoom;
        const one=(el,name)=>{ const lab=el.querySelector(':scope > .wlab'), row=lab&&lab.querySelector('.wmPName'), ban=row&&row.querySelector('svg.gBanner'), any=lab&&lab.querySelector('svg,img');
          const txt=row&&row.querySelector(':scope > span:not(.wmGBan)'), r=el.getBoundingClientRect(), lr=lab?lab.getBoundingClientRect():null, R=row?row.getBoundingClientRect():null;
          const b=ban?ban.getBoundingClientRect():null, t=txt?txt.getBoundingClientRect():null;
          return {name, text:lab?lab.innerText.trim():'', lines:lab?lab.innerText.split(String.fromCharCode(10)).map(x=>x.trim()).filter(Boolean).length:0, banner:!!ban, anyIcon:!!any,
            bH:b?Math.round(b.height*10)/10:0, tH:t?Math.round(t.height*10)/10:0, font:row?getComputedStyle(row).fontSize:'',
            gap:b&&t?Math.round((t.left-b.right)*10)/10:null, nameDx:t?Math.round(Math.abs((t.left+t.right)/2-(IR.left+parseFloat(el.style.left)/100*IR.width))*10)/10:null, dy:b&&t?Math.round(Math.abs((b.top+b.bottom)/2-(t.top+t.bottom)/2)*10)/10:null,
            nameAt:R?Math.round(Math.abs((R.top+R.bottom)/2-lineOf(el))*10)/10:null, rowFirst:!!(row&&[...lab.children].filter(c=>!c.classList.contains('wmWarT'))[0]===row),
            rowH:R?Math.round(R.height*10)/10:0, centre:lr?Math.round(Math.abs((lr.left+lr.right)/2-(r.left+r.right)/2)*10)/10:null,
            labZ:lab?getComputedStyle(lab).zIndex:'', shadow:row?getComputedStyle(row).textShadow:'',
            role:el.getAttribute('role'), aria:el.getAttribute('aria-label')||'', tab:el.tabIndex,
            sharp:ban?getComputedStyle(ban).filter==='none'&&!/blur/.test(getComputedStyle(lab).filter||''):null}; };
        const others=[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&/^screens-1513-gb/.test(e._wmCity.id)).map(e=>one(e,e._wmCity.name));
        const me=document.querySelector('#wzoneInner .wnode.city.me');
        const npc=[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&!e._wmCity.real&&!e.classList.contains('me')).map(e=>{ const lab=e.querySelector(':scope > .wlab'), row=lab&&lab.querySelector('.wmPName'), r=e.getBoundingClientRect(), R=row?row.getBoundingClientRect():null;
          return {n:e._wmCity.name, t:lab?lab.innerText.trim():'', font:row?getComputedStyle(row).fontSize:'', icon:!!(lab&&lab.querySelector('svg,img')), aria:e.getAttribute('aria-label')||'',
            at:R?Math.round(Math.abs((R.top+R.bottom)/2-lineOf(e))*10)/10:null, onScreen:r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}; }).filter(x=>x.onScreen);
        const mines=[...document.querySelectorAll('#wzoneInner .wnode.mine')].map(e=>{ const r=e.getBoundingClientRect(), lab=e.querySelector(':scope > .wlab'); return {t:lab?lab.innerText.trim():'', on:r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight}; }).filter(m=>m.on&&m.t);
        const anyLv=[...document.querySelectorAll('#wzoneInner .wnode.city > .wlab')].map(l=>l.innerText).filter(t=>/Lv \d+/.test(t));
        return {zoom, nolab:inner.classList.contains('wm-nolab'), lab:getComputedStyle(inner).getPropertyValue('--wm-lab'), others, me:me?one(me,'(you)'):null, npc, mines, anyLv}; });
      C.ok(!v.nolab,S.tag+' the castle labels show at this zoom',{zoom:v.zoom,lab:v.lab});
      const want=n=>CASTLES.find(c=>c[0]===n)[1];
      const guilded=v.others.filter(o=>want(o.name)), guildless=v.others.filter(o=>!want(o.name)), all=v.others.concat(v.me?[v.me]:[]);
      /* v1513 (Phil 9 Dec 19:3x: "remove the level, remove the "you". Reduce the size of the names slightly and put the banner next to the names") */
      C.ok(all.every(o=>o.lines===1&&!/Lv \d+/.test(o.text)&&!/YOU/.test(o.text)),S.tag+' every player castle label is one row: no "Lv N", no "YOU"',all.map(o=>o.text));
      C.ok(v.others.every(o=>o.text===o.name)&&v.me&&v.me.text&&!/·/.test(v.me.text),S.tag+' the row text is just the name (your castle: just your name)',all.map(o=>o.text));
      C.ok(all.every(o=>o.font==='8px'),S.tag+' the name is 8 px (Phil 10 Dec 01:2x: "make the name font slightly smaller")',all.map(o=>o.font));
      C.ok(all.every(o=>o.nameDx!==null&&o.nameDx<=1),S.tag+' the NAME itself is centred under the castle (its centre within 1 px of the tile centre), the banner does not push it',all.map(o=>({n:o.name,dx:o.nameDx})));
      C.ok(guilded.length===5&&guilded.every(o=>o.banner),S.tag+' every guild castle shows its banner in the name row',guilded.map(o=>[o.name,o.banner]));
      C.ok(guilded.every(o=>o.gap!==null&&o.gap>=0&&o.gap<=4&&o.dy<=1.5),S.tag+' the banner hangs LEFT of the name (its right edge left of the name), vertically centred on it',guilded.map(o=>({n:o.name,gap:o.gap,dy:o.dy})));
      C.ok(guilded.every(o=>o.tH>0&&o.bH/o.tH>=1.15&&o.bH/o.tH<=1.45&&o.bH>=11),S.tag+' the banner is about 1.3x the name\'s text height',guilded.map(o=>({n:o.name,banner:o.bH,text:o.tH,x:o.tH?Math.round(o.bH/o.tH*100)/100:0})));
      C.ok(all.every(o=>o.rowFirst&&o.nameAt!==null&&o.nameAt<=2&&o.tH>0&&o.rowH<=o.tH+0.6),S.tag+' zoom '+v.zoom.toFixed(2)+': the name row is ON the grid line under the castle (its centre within 2 px of the tile bottom line), the banner does not make it taller',all.map(o=>({n:o.name,off:o.nameAt,row:o.rowH,text:o.tH})));
      /* Phil 20:4x: "I said remove the levels" - no level under ANY castle, NPC castles included; mines keep theirs */
      C.ok(v.anyLv.length===0,S.tag+' no "Lv N" under any castle on the map (players and NPC castles)',v.anyLv.slice(0,5));
      C.ok(v.npc.length>=1&&v.npc.every(n=>n.t===n.n&&!n.icon&&n.font==='8px'&&n.at!==null&&n.at<=2&&/Lv \d+$/.test(n.aria)),S.tag+' NPC castles show just the name, 8 px, in the same spot, no banner; their level stays in the screen-reader text',v.npc.slice(0,4));
      C.ok(v.mines.length>=1&&v.mines.every(m=>/Lv \d+/.test(m.t)),S.tag+' mines keep their name + level labels',v.mines.slice(0,4));
      C.ok(all.every(o=>/rgb\(0, 0, 0\)/.test(o.shadow)&&+o.labZ>=3),S.tag+' the row keeps the black text outline and draws over the castle art, dome and fire',all.map(o=>({n:o.name,z:o.labZ})));
      /* the uploaded picture: fetched ONCE for all of Ashfang's castles, then drawn in every one of their banners */
      await pg.waitForFunction(()=>{ const sp=[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&e._wmCity.guildBanner&&e._wmCity.guildBanner.imgV).map(e=>e.querySelector('.wmGBan'));
        return sp.length>=2&&sp.every(x=>x&&x.querySelector('svg[data-gbart*="-p"] image, svg:not([data-gbp]):not([data-gbart]) image')); },null,{timeout:20000}).catch(()=>{});
      /* v1514: the picture shows either in the vector banner (data:image/png) or in the PAINTED banner composed with it (blob:, key ends -p<n>) */
      const pic=await pg.evaluate(()=>[...document.querySelectorAll('#wzoneInner .wnode.city')].filter(e=>e._wmCity&&e._wmCity.guildBanner&&e._wmCity.guildBanner.imgV)
        .map(e=>{ const im=e.querySelector('.wmGBan image'), sv=e.querySelector('.wmGBan svg'), href=im?(im.getAttribute('href')||''):'';
          return {n:e._wmCity.name, img:!!im&&(/^data:image\/png/.test(href)||(/^blob:/.test(href)&&/-p\d+$/.test(sv.getAttribute('data-gbart')||''))), h:sv?Math.round(sv.getBoundingClientRect().height*10)/10:0}; }));
      C.ok(pic.length>=3&&pic.every(p=>p.img&&p.h>=12),S.tag+' every Ashfang castle draws the uploaded picture in its banner, same size',pic);
      C.ok(imgReq.length===1,S.tag+' the picture was fetched once for '+pic.length+' castles of that guild',imgReq);
      C.ok(guilded.every(o=>o.sharp===true),S.tag+' the banner is a sharp vector, no blur filter',guilded.map(o=>o.sharp));
      C.ok(guildless.length===2&&guildless.every(o=>!o.banner&&!o.anyIcon),S.tag+' a guildless castle shows just its name',guildless.map(o=>({n:o.name,t:o.text,icon:o.anyIcon})));
      C.ok(v.others.every(o=>o.centre!==null&&o.centre<=2),S.tag+' every label stays centred on its castle',v.others.map(o=>({n:o.name,d:o.centre})));
      C.ok(v.others.every(o=>o.role==='button'&&o.tab===0&&o.aria.startsWith(o.name+' · ')&&/Lv \d+$/.test(o.aria)),S.tag+' tap target + screen-reader text unchanged (the level stays in it)',v.others.map(o=>o.aria));
      C.ok(v.me&&v.me.banner&&v.me.role==='button'&&/Lv \d+$/.test(v.me.aria),S.tag+' your own castle: your guild\'s banner left of your name; the level + YOU stay in the screen-reader text',v.me);
      /* a shielded castle (dome) and a burning castle (fire): the label draws over them */
      await pg.waitForFunction(()=>{ const f=[...document.querySelectorAll('#wzoneInner .wnode.city')].find(e=>e._wmCity&&e._wmCity.name==='Brightfang'); return f&&f.classList.contains('wmFireReady'); },null,{timeout:20000}).catch(()=>{});
      const sb=await pg.evaluate(()=>{ const f=n=>[...document.querySelectorAll('#wzoneInner .wnode.city')].find(e=>e._wmCity&&e._wmCity.name===n);
        const sh=f('Glimmerholt'), bu=f('Brightfang'), z=e=>e?getComputedStyle(e).zIndex:'';
        return {dome:!!(sh&&sh.querySelector('.wmPeaceDome')), domeZ:z(sh&&sh.querySelector('.wmPeaceDome')), labZ:z(sh&&sh.querySelector(':scope > .wlab')),
          fire:!!(bu&&bu.classList.contains('wmFireReady')), fireZ:z(bu&&bu.querySelector('.wmCastleFireClip')), rowSeen:[sh,bu].every(e=>{ const r=e&&e.querySelector('.wmPName').getBoundingClientRect(); return r&&r.height>0&&r.width>0; })}; });
      C.ok(sb.dome&&sb.fire&&sb.rowSeen&&(+sb.labZ>(+sb.domeZ||0))&&(+sb.labZ>(+sb.fireZ||0)),S.tag+' shielded Glimmerholt (dome) and burning Brightfang (fire) still show, the name row drawn over them',sb);
      /* the war countdown floats above the name row */
      const war=await pg.evaluate(()=>{ const el=[...document.querySelectorAll('#wzoneInner .wnode.city')].find(e=>e._wmCity&&e._wmCity.name==='Ashenvalor'); if(!el) return null;
        const now=Date.now(); SERVER_WARS={token:ACC.token,byId:new Map([[String(el._wmCity.id),[{readyAt:now+25*60000,expireAt:now+85*60000,incoming:false}]]])}; wmWarLabel(el);
        const b=e=>e.getBoundingClientRect(), t=el.querySelector('.wmWarT'), nm=el.querySelector('.wmPName'), T=b(t), N=b(nm), lab=b(el.querySelector('.wlab'));
        return {txt:t.textContent, shown:!t.hidden&&T.height>0, aboveName:T.bottom<=N.top+1, nameAtBase:Math.abs(N.top-lab.top)<=3, centre:Math.round(Math.abs((T.left+T.right)/2-(lab.left+lab.right)/2)*10)/10}; });
      C.ok(war&&war.shown&&/^War in \d+:\d\d$/.test(war.txt)&&war.aboveName&&war.nameAtBase&&war.centre<=2,S.tag+' a war countdown sits above the name row, the name stays put',war);
      if(k==='phone'){   /* close-ups: the shielded and the burning castle with the [banner][Name] row */
        for(const [n,tag] of [['Glimmerholt','shielded'],['Brightfang','burning']]){
          const clip=await pg.evaluate(n=>{ const el=[...document.querySelectorAll('#wzoneInner .wnode.city')].find(e=>e._wmCity&&e._wmCity.name===n); if(!el) return null;
            const rs=[el.querySelector('img.castle-spr'),el.querySelector('.wmCastleFireClip'),el.querySelector('.wmPeaceDome'),el.querySelector('.wlab')].filter(Boolean).map(e=>e.getBoundingClientRect()).filter(r=>r.width>0);
            const x=Math.max(0,Math.min(...rs.map(r=>r.left))-14), y=Math.max(0,Math.min(...rs.map(r=>r.top))-10), r=Math.min(innerWidth,Math.max(...rs.map(r=>r.right))+14), b=Math.min(innerHeight,Math.max(...rs.map(r=>r.bottom))+10);
            return {x,y,width:r-x,height:b-y}; },n);
          if(!clip){ C.ok(false,S.tag+' close-up of '+n+' (castle on screen)'); continue; }
          const cb=await pg.screenshot({type:'png',clip,scale:'device',timeout:30000});
          console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/wm-guild-banner-1513-'+tag+'.png '+cb.toString('base64')); } }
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
      /* a second zoom (further out, labels still showing): every castle's row is still centred on its tile's bottom line */
      await pg.evaluate(([x,y])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z);   /* 80% of the game's own label cutoff (WM_LABEL_MAX_SQ squares across) */
        worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(0.8*WM_LABEL_MAX_SQ*(WORLD_W/GRID_COLS)))); applyWorldZoom();
        z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[mid.x,mid.y]);
      await H.wait(2500);
      const z2=await pg.evaluate(()=>{ const inner=document.getElementById('wzoneInner'), IR=inner.getBoundingClientRect();
        const rows=[...inner.querySelectorAll('.wnode.city')].map(el=>{ const r=el.getBoundingClientRect(), R=el.querySelector(':scope > .wlab .wmPName')?.getBoundingClientRect(); if(!R||!R.height||r.right<0||r.left>innerWidth||r.bottom<0||r.top>innerHeight) return null;
          return {n:(el._wmCity&&el._wmCity.name)||'(you)', d:Math.round(Math.abs((R.top+R.bottom)/2-(IR.top+(parseFloat(el.style.top)+GEO.CELL/2)/100*IR.height))*10)/10}; }).filter(Boolean);
        return {zoom:worldZoom, nolab:inner.classList.contains('wm-nolab'), rows}; });
      C.ok(!z2.nolab&&z2.rows.length>=6&&z2.zoom<v.zoom-0.3&&z2.rows.every(r=>r.d<=2),S.tag+' zoom '+z2.zoom.toFixed(2)+' (further out): every castle row still sits on its tile bottom grid line (within 2 px)',z2);
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
