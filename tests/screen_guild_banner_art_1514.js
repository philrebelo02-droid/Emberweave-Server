'use strict';
/* v1514 PAINTED GUILD BANNERS (Phil 9 Dec 2026 on the painted proof: "Much better"). Same {shape, emblem, color, img} a guild saves,
   drawn from the painted pieces in /assets/img/guild-banner/v1/ (cloth + frame + charge, tinted with the colourway; 16 px map pieces
   at 24 px or less). Phone 844x390 + full screen 1920x1080:
   - the World Map labels show the painted 16 px banners and the World Map fetches ONLY map/ pieces (no big pieces), lazily;
   - the guild screen header and the banner picker (all 20 shapes + 20 emblems + 20 colours + the big preview) show painted banners;
   - an uploaded picture is cut to the shape and sits inside the painted frame (every shape: nothing outside the mask + frame);
   - all 20 shapes x 20 emblems compose at both sizes without errors, each charge visible on its field;
   - with the pieces blocked, every banner stays the vector drawing (no broken image, no stuck swap tag).
   Shots (SHOT64 PNG lines): banner-art-1514-guild-phone / -shop-desktop / -worldmap-phone / -worldmap-desktop. */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js');
const TEST='screen_guild_banner_art_1514.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const GA='g-screens-1514-gbA', GB_='g-screens-1514-gbB';
const ART=/\/assets\/img\/guild-banner\/v1\//;
/* a 64x64 PNG picture (orange/blue checks) for Ashfang's uploaded banner */
function png64(){ const zlib=require('zlib'), W=64, H_=64, raw=Buffer.alloc((W*3+1)*H_);
  for(let y=0;y<H_;y++){ raw[y*(W*3+1)]=0; for(let x=0;x<W;x++){ const o=y*(W*3+1)+1+x*3, on=((x+y)>>3)&1; raw[o]=on?235:40; raw[o+1]=on?170:90; raw[o+2]=on?40:170; } }
  const crcT=(()=>{ const t=[]; for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
  const crc=b=>{ let c=0xffffffff; for(const x of b) c=crcT[(c^x)&255]^(c>>>8); return (c^0xffffffff)>>>0; };
  const chunk=(t,d)=>{ const l=Buffer.alloc(4); l.writeUInt32BE(d.length); const td=Buffer.concat([Buffer.from(t),d]); const c=Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l,td,c]); };
  const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(W,0); ihdr.writeUInt32BE(H_,4); ihdr[8]=8; ihdr[9]=2;
  return 'data:image/png;base64,'+Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]).toString('base64'); }
const BAN_A={shape:4,emblem:9,color:2,img:null}, BAN_B={shape:16,emblem:7,color:5,img:png64()};
const CASTLES=[['Ashenvalor',GA,-4,-2],['Brightfang',GA,-4,0],['Cinderhelm',GB_,4,-2],['Duskwarden',GB_,-4,2],['Emberstorm',null,0,2],['Glimmerholt',GB_,4,0]];

function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-6;dy<=6&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }
const press=(pg,S,sel)=>S.touch?pg.tap(sel,{timeout:10000}):pg.click(sel,{timeout:10000});
async function openWorld(pg,S,mid){ await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
  await press(pg,S,'#wall>[data-nav="world"]');
  await pg.waitForFunction(()=>state==='world'&&document.getElementById('wzone')&&document.getElementById('worldPictureMaster'),null,{timeout:60000});
  await H.wait(1500); await H.prep(pg);
  await pg.evaluate(([x,y])=>mapZoomCloseAt(x,y),[mid.x,mid.y]); await H.wait(2000);
  await pg.evaluate(([x,y,n])=>{ const z=document.getElementById('wzone'), b=worldZoomBounds(z), sq=GEO.CELL/100*WORLD_W;
    worldZoom=Math.max(b.min,Math.min(b.max,z.clientWidth/(n*sq))); applyWorldZoom();
    z.scrollLeft=x/100*WORLD_W*worldZoom-z.clientWidth/2+(typeof _wmPadX==='number'?_wmPadX:0); wzSetTop(z,y/100*WORLD_H-z.clientHeight/2/worldZoom); applyMapLOD(); },[mid.x,mid.y,S.w>1000?16:11]);
  await H.wait(2500); }
async function openGuild(pg,S){ await H.openBuilding(pg,'guild',S.touch);
  await pg.waitForFunction(()=>document.getElementById('guild').classList.contains('active')&&document.querySelector('#guildBody .gTabStrip'),null,{timeout:30000}).catch(()=>{});
  await H.wait(1000); await H.prep(pg); }
/* a painted <svg class="gBanner gbPainted"> really shows a decoded picture of the expected size */
const PAINTED=()=>{ window.__gbOk=async(sv,want)=>{ const im=sv&&sv.querySelector('image'); if(!im||!sv.classList.contains('gbPainted')) return {ok:false,why:'not painted'};
  const src=im.getAttribute('href')||''; const r=await new Promise(res=>{ const i=new Image(); i.onload=()=>res({w:i.naturalWidth,h:i.naturalHeight}); i.onerror=()=>res(null); i.src=src; });
  const box=sv.getBoundingClientRect(); return {ok:!!r&&r.w===want&&r.h===want&&box.width>0, key:sv.getAttribute('data-gbart'), nat:r&&r.w, css:Math.round(box.width*10)/10}; }; };
const shotPng=async(pg,name,clip)=>{ const b=await pg.screenshot(Object.assign({type:'png',scale:'device',timeout:30000},clip?{clip}:{})); console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/'+name+' '+b.toString('base64')); return name; };

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], mem={[GA]:[H.UID],[GB_]:[]};
    CASTLES.forEach(([nm,gid,dx,dy],i)=>{ const id='screens-1514-gb'+i, u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:Date.now()-5000,worldLocation:HB.at(dx,dy)}); delete u.guildId; if(gid){ u.guildId=gid; mem[gid].push(id); }
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; });
    me.guildId=GA; me.worldLocation=HB.at(0,0);
    const mk=(id,name,tag,banner)=>({id,name,tag,leader:mem[id][0],members:mem[id],level:5,xp:0,created:Date.now()-86400000,banner,
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]});
    db.guilds={[GA]:mk(GA,'Emberguard','EMB',BAN_A),[GB_]:mk(GB_,'Ashfang','ASH',BAN_B)};
    fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: your guild Emberguard (deep swallowtail, flame, green) with 2 more castles; Ashfang (lozenge, uploaded picture) with 3 castles; 1 guildless castle',{hub:[HB.cx,HB.cy]}); }
  const s=await H.server(file); let pg=null;
  try{
    for(const [k,tagPng] of [['phone','phone'],['full','desktop']]){ const S=H.SIZES[k];
      /* ---------- painted ---------- */
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:k==='phone'?2:1});
      const reqs=[], bad=[]; let phase='home';
      pg.on('request',r=>{ if(ART.test(r.url())) reqs.push({phase,u:r.url().replace(/^.*\/guild-banner\/v1\//,'')}); });
      pg.on('response',r=>{ if(ART.test(r.url())&&r.status()>=400) bad.push(r.status()+' '+r.url()); });
      await H.prep(pg); await pg.evaluate(PAINTED);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); });
      /* World Map first: only the 16 px map pieces, only for the banners on the map */
      phase='world'; await openWorld(pg,S,mid);
      await pg.waitForFunction(()=>{ const sv=[...document.querySelectorAll('#wzoneInner .wnode.city .wmGBan svg.gBanner')]; return sv.length>=6&&sv.every(x=>x.classList.contains('gbPainted')); },null,{timeout:30000}).catch(()=>{});
      const wm=await pg.evaluate(async()=>{ const out=[]; for(const el of document.querySelectorAll('#wzoneInner .wnode.city')){ const sv=el.querySelector('.wmGBan svg.gBanner'); if(!sv) continue;
          const r=await __gbOk(sv,16); out.push({n:el._wmCity?el._wmCity.name:'(you)',...r,pic:!!(el._wmCity&&el._wmCity.guildBanner&&el._wmCity.guildBanner.imgV)}); } return out; });
      C.ok(wm.length>=6&&wm.every(w=>w.ok&&/^m/.test(w.key||'')),S.tag+' World Map: every guild castle label shows the PAINTED banner from the native 16 px map pieces',wm);
      C.ok(wm.filter(w=>w.pic).length>=3&&wm.filter(w=>w.pic).every(w=>/-p\d+$/.test(w.key||'')),S.tag+' World Map: Ashfang\'s castles show their uploaded picture inside the painted frame',wm.filter(w=>w.pic));
      const wreq=[...new Set(reqs.filter(r=>r.phase==='world').map(r=>r.u))];
      C.ok(wreq.length>0&&wreq.every(u=>/^map\//.test(u))&&wreq.length<=9,S.tag+' World Map loads only the map pieces it needs (no 128 px pieces): '+wreq.length+' files',wreq);
      await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
      await H.wait(800);
      await shotPng(pg,'banner-art-1514-worldmap-'+tagPng+'.png');
      if(k==='phone'){ const clip=await pg.evaluate(()=>{ const rs=[...document.querySelectorAll('#wzoneInner .wnode.city .wlab')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight);
          if(!rs.length) return null; const x=Math.max(0,Math.min(...rs.map(r=>r.left))-30), y=Math.max(0,Math.min(...rs.map(r=>r.top))-60), r=Math.min(innerWidth,Math.max(...rs.map(r=>r.right))+30), b=Math.min(innerHeight,Math.max(...rs.map(r=>r.bottom))+10);
          return {x,y,width:r-x,height:b-y}; });
        if(clip) await shotPng(pg,'banner-art-1514-worldmap-phone-closeup.png',clip); }
      /* guild screen header */
      phase='guild'; await openGuild(pg,S);
      await pg.waitForFunction(()=>{ const sv=document.querySelector('#guildBody .gName svg.gBanner'); return sv&&sv.classList.contains('gbPainted'); },null,{timeout:20000}).catch(()=>{});
      const gh=await pg.evaluate(async()=>__gbOk(document.querySelector('#guildBody .gName svg.gBanner'),128));
      C.ok(gh.ok&&/^b4-9-2$/.test(gh.key||''),S.tag+' guild screen: the header shows your guild\'s PAINTED banner (deep swallowtail, flame, green)',gh);
      if(k==='phone') await shotPng(pg,'banner-art-1514-guild-phone.png');
      /* the banner picker: preview + 20 shapes + 20 emblems + 20 colours, all painted */
      await press(pg,S,'#gLeave'); await pg.waitForSelector('#gmBanner',{timeout:10000});
      await pg.waitForFunction(()=>{ const sv=document.querySelector('#gmBanPrev svg.gBanner'); return sv&&sv.classList.contains('gbPainted'); },null,{timeout:20000}).catch(()=>{});
      const mp=await pg.evaluate(async()=>__gbOk(document.querySelector('#gmBanPrev svg.gBanner'),128));
      C.ok(mp.ok,S.tag+' guild manage: the banner preview is painted',mp);
      await press(pg,S,'#gmBanner'); await pg.waitForSelector('#gbPrev',{timeout:10000});
      const allPainted=()=>pg.waitForFunction(()=>{ const o=[...document.querySelectorAll('.gbOpt svg.gBanner')], p=document.querySelector('#gbPrev svg.gBanner'); return o.length===60&&p&&p.classList.contains('gbPainted')&&o.every(x=>x.classList.contains('gbPainted')); },null,{timeout:45000}).catch(()=>{});
      await allPainted();
      const pk=await pg.evaluate(async()=>{ const rows={}; for(const kind of ['shape','emblem','color']){ const sv=[...document.querySelectorAll('.gbPick[data-row="'+kind+'"] .gbOpt svg.gBanner')];
          const rs=[]; for(const x of sv) rs.push(await __gbOk(x,128)); rows[kind]={n:sv.length,ok:rs.filter(r=>r.ok).length,keys:new Set(rs.map(r=>r.key)).size,bad:rs.filter(r=>!r.ok).slice(0,3)}; }
        return {rows,prev:await __gbOk(document.querySelector('#gbPrev svg.gBanner'),128)}; });
      C.ok(['shape','emblem','color'].every(r=>pk.rows[r].n===20&&pk.rows[r].ok===20&&pk.rows[r].keys===20)&&pk.prev.ok,S.tag+' banner picker: the big preview and all 20 shape, 20 emblem and 20 colour buttons are painted, each one different',pk);
      if(k==='full') await shotPng(pg,'banner-art-1514-shop-desktop.png');
      /* pick another emblem: the preview repaints with it */
      await pg.evaluate(()=>{ const b=document.querySelector('.gbOpt[data-k="emblem"][data-i="11"]'); if(b) b.scrollIntoView({block:'center'}); });
      await press(pg,S,'.gbOpt[data-k="emblem"][data-i="11"]'); await allPainted();
      const pv=await pg.evaluate(async()=>__gbOk(document.querySelector('#gbPrev svg.gBanner'),128));
      C.ok(pv.ok&&pv.key==='b4-11-2',S.tag+' banner picker: picking the sword repaints the preview with it',pv);
      await pg.evaluate(()=>document.querySelectorAll('.gmodal-ov,.modalOv,.mdl-ov').forEach(n=>n.remove()));
      /* an uploaded picture never leaves the frame: every shape, 128 and 16 px */
      const inside=await pg.evaluate(async pic=>{ const out=[]; const n=v=>String(v).padStart(2,'0');
        const px=async(src,S)=>{ const im=await new Promise((res,rej)=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=rej; i.src=src; }); const c=document.createElement('canvas'); c.width=c.height=S; const x=c.getContext('2d'); x.drawImage(im,0,0,S,S); return x.getImageData(0,0,S,S).data; };
        for(let sh=0;sh<20;sh++) for(const small of [false,true]){ const S=small?16:128, b={shape:sh,emblem:0,color:sh,img:pic};
          guildBannerSVG(b,small?16:120); const key=(small?'m':'b')+sh+'-0-'+sh+'-p'+_gbPicIds.get(pic), e=_gbArtMap.get(key); const url=e&&await e.p;
          if(!url){ out.push({sh,small,err:'no art'}); continue; }
          const a=await px(url,S), m=await px(GB_ART+(small?'map/field/mask-':'field/mask-')+n(sh)+'.webp',S), f=await px(GB_ART+(small?'map/frames/':'frames/')+n(sh)+'.webp',S);
          let outside=0, inPic=0, cells=0; for(let i=3;i<a.length;i+=4){ if(m[i]===0&&f[i]===0){ cells++; if(a[i]>8) outside++; } if(m[i]>250&&f[i]===0&&a[i]>250) inPic++; }
          out.push({sh,small,outside,cells,inPic}); }
        return out; },BAN_B.img);
      C.ok(inside.length===40&&inside.every(r=>!r.err&&r.outside===0&&r.inPic>(r.small?4:300)&&r.cells>0),S.tag+' uploaded picture: on all 20 shapes (128 and 16 px) the picture fills the shape and not one pixel shows outside the shape + frame',inside.filter(r=>r.err||r.outside||!(r.inPic>(r.small?4:300))).concat(inside.slice(0,2)));
      /* all 20 shapes x 20 emblems at both sizes: compose, decode, charge visible on the field */
      const grid=await pg.evaluate(async()=>{ const fails=[], weak=[]; let made=0, t0=performance.now();
        const blank=document.createElement('canvas'); blank.width=blank.height=1;
        for(let sh=0;sh<20;sh++) for(let em=0;em<20;em++) for(const small of [false,true]){ const co=(sh*7+em*3)%20, S=small?16:128, key=(small?'m':'b')+sh+'-'+em+'-'+co;
          try{ guildBannerSVG({shape:sh,emblem:em,color:co},small?16:120); const e=_gbArtMap.get(key), url=e&&await e.p; if(!url){ fails.push(key+' no art'); continue; }
            const n=v=>String(v).padStart(2,'0'), want={mask:small?'map/field/mask-'+n(sh)+'.webp':'field/mask-'+n(sh)+'.webp', frame:(small?'map/frames/':'frames/')+n(sh)+'.webp', charge:(small?'map/charges/':'charges/')+n(em)+'.webp'};
            if(!small) want.cloth='field/cloth.webp';
            const pc={}; for(const k of Object.keys(want)) pc[k]=await gbPiece(want[k]);
            const withC=gbCompose(sh,em,co,small,pc,null).getContext('2d').getImageData(0,0,S,S).data;
            const noC=gbCompose(sh,em,co,small,Object.assign({},pc,{charge:blank}),null).getContext('2d').getImageData(0,0,S,S).data;
            let diff=0, opaque=0; for(let i=0;i<withC.length;i+=4){ if(withC[i+3]>200) opaque++; if(Math.abs(withC[i]-noC[i])+Math.abs(withC[i+1]-noC[i+1])+Math.abs(withC[i+2]-noC[i+2])>60) diff++; }
            if(diff<(small?3:40)||opaque<S*S*0.3) fails.push(key+' charge px '+diff+' opaque '+opaque); else made++;
            if(diff<(small?6:150)) weak.push(key+':'+diff);   /* drawn, but low contrast (a dark charge colour on a dark field) */
          }catch(err){ fails.push(key+' '+String(err&&err.message||err).slice(0,80)); } }
        return {made,fails:fails.slice(0,12),nFail:fails.length,weak,ms:Math.round(performance.now()-t0)}; });
      if(grid.weak&&grid.weak.length) C.look(S.tag+' low-contrast charges (drawn, but few pixels stand out from the field) - art/palette note for Phil',grid.weak);
      C.ok(grid.made===800&&grid.nFail===0,S.tag+' all 20 shapes x 20 emblems compose at 128 px and 16 px (800 banners), every charge clearly visible on its field',grid);
      C.ok(bad.length===0,S.tag+' no banner piece failed to load',bad.slice(0,5));
      C.ok(pg._errs.length===0,S.tag+' no page errors (painted)',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null;

      /* ---------- the pieces blocked: everything stays the vector banner ---------- */
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,ctxOpt:{serviceWorkers:'block'}});   /* no service worker: every piece request reaches the route below */
      const fresh=await pg.evaluate(()=>_gbPieces.size);
      let blocked=0; await pg._ctx.route(ART,r=>{ blocked++; r.abort(); });
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); });
      await openGuild(pg,S); await H.wait(1500);
      const vg=await pg.evaluate(()=>{ const sv=document.querySelector('#guildBody .gName svg.gBanner'); return sv?{vector:!sv.classList.contains('gbPainted')&&!!sv.querySelector('path')&&!sv.querySelector('image'),stuck:sv.hasAttribute('data-gbp'),w:sv.getBoundingClientRect().width}:null; });
      await press(pg,S,'#gLeave'); await pg.waitForSelector('#gmBanner',{timeout:10000}); await press(pg,S,'#gmBanner'); await pg.waitForSelector('#gbPrev',{timeout:10000}); await H.wait(2500);
      const vp=await pg.evaluate(()=>{ const sv=[...document.querySelectorAll('#gbPrev svg.gBanner, .gbOpt svg.gBanner')];
        return {n:sv.length,vector:sv.filter(x=>!x.classList.contains('gbPainted')&&x.querySelector('path')).length,images:sv.filter(x=>x.querySelector('image')).length,stuck:sv.filter(x=>x.hasAttribute('data-gbp')).length}; });
      await pg.evaluate(()=>document.querySelectorAll('.gmodal-ov,.modalOv,.mdl-ov').forEach(n=>n.remove()));
      await openWorld(pg,S,mid); await H.wait(2000);
      const vw=await pg.evaluate(()=>{ const sv=[...document.querySelectorAll('#wzoneInner .wnode.city .wmGBan svg.gBanner')];
        return {n:sv.length,vector:sv.filter(x=>!x.classList.contains('gbPainted')&&x.querySelector('path')).length,painted:sv.filter(x=>x.classList.contains('gbPainted')).length,stuck:sv.filter(x=>x.hasAttribute('data-gbp')).length,
          broken:[...document.querySelectorAll('svg.gBanner image')].filter(i=>/^blob:|guild-banner/.test(i.getAttribute('href')||'')).length}; });
      C.ok(fresh===0&&blocked>0&&vg&&vg.vector&&!vg.stuck&&vg.w>0,S.tag+' pieces blocked: the guild screen header keeps the vector banner (no broken image)',{fresh,blocked,vg});
      C.ok(vp.n===61&&vp.vector===61&&vp.images===0&&vp.stuck===0,S.tag+' pieces blocked: the picker preview and all 60 buttons keep the vector banners',vp);
      C.ok(vw.n>=6&&vw.vector===vw.n&&vw.painted===0&&vw.broken===0&&vw.stuck===0,S.tag+' pieces blocked: the World Map labels keep the vector banners',vw);
      C.ok(pg._errs.length===0,S.tag+' no page errors (pieces blocked)',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
