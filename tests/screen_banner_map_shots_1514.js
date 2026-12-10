'use strict';
/* v1514 small guild banners (Phil 10 Dec on the World Map labels: "The 16px are horrible"). Screenshots for Phil, no pass/fail on looks:
   - World Map on a phone 844x390 at devicePixelRatio 3 + the labels cropped at device pixels; full screen 1920x1080 at DPR 1;
   - a contact sheet: all 20 colours x 10 shape/emblem pairs at the World Map label size (13 px, and 13 px x 1.3 = the label at its
     largest zoom), at DPR 1, 2 and 3.
   Checks only that every banner on the map and the sheet finished drawing (painted) and the page threw nothing.
   Shots (SHOT64 PNG lines): bannermap-1514-<phone|desktop>.png, bannermap-1514-phone-labels.png, bannermap-1514-sheet-dpr<1|2|3>.png */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js');
const TEST='screen_banner_map_shots_1514.js', C=H.checker(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
/* six guilds, olive (11) and dark brown (17) among them */
const GUILDS=[['g-bm1514-a','Emberguard','EMB',{shape:4,emblem:9,color:2}],['g-bm1514-b','Olivewood','OLV',{shape:0,emblem:3,color:11}],
  ['g-bm1514-c','Mudhollow','MUD',{shape:9,emblem:14,color:17}],['g-bm1514-d','Ashfang','ASH',{shape:16,emblem:7,color:5}],
  ['g-bm1514-e','Ironveil','IRN',{shape:12,emblem:18,color:13}],['g-bm1514-f','Crimson Oath','CRO',{shape:2,emblem:1,color:0}]];
const CASTLES=[['Ashenvalor',0,-4,-2],['Brightfang',1,-4,0],['Cinderhelm',2,4,-2],['Duskwarden',3,-4,2],['Emberstorm',4,0,2],['Glimmerholt',5,4,0],['Hollowmere',1,0,-2],['Ironhold',2,4,2]];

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
const shotPng=async(pg,name,clip)=>{ const b=await pg.screenshot(Object.assign({type:'png',scale:'device',timeout:30000},clip?{clip}:{})); console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/'+name+' '+b.toString('base64')); return name; };
const allDrawn=(pg,sel)=>pg.waitForFunction(s=>{ const sv=[...document.querySelectorAll(s)]; return sv.length>0&&sv.every(x=>x.classList.contains('gbPainted')); },sel,{timeout:60000}).then(()=>true).catch(()=>false);

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], mem={}; GUILDS.forEach(g=>{ mem[g[0]]=[]; }); mem[GUILDS[0][0]].push(H.UID);
    CASTLES.forEach(([nm,gi,dx,dy],i)=>{ const id='screens-bm1514-'+i, u=JSON.parse(JSON.stringify(me)), gid=GUILDS[gi][0];
      Object.assign(u,{id,name:nm,created:Date.now()-5000,worldLocation:HB.at(dx,dy),guildId:gid}); mem[gid].push(id);
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; });
    me.guildId=GUILDS[0][0]; me.worldLocation=HB.at(0,0);
    db.guilds={}; GUILDS.forEach(([id,name,tag,b])=>{ db.guilds[id]={id,name,tag,leader:mem[id][0],members:mem[id],level:5,xp:0,created:Date.now()-86400000,banner:Object.assign({img:null},b),
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]}; });
    fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: 8 guild castles of 6 guilds (olive 11 and dark brown 17 included) around your castle',{hub:[HB.cx,HB.cy]}); }
  const s=await H.server(file); let pg=null;
  try{
    /* ---------- World Map: phone DPR 3, full screen DPR 1 ---------- */
    for(const [k,dpr,tag] of [['phone',3,'phone'],['full',1,'desktop']]){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr});
      await H.prep(pg); await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); });
      await openWorld(pg,S,mid);
      await pg.waitForFunction(()=>document.querySelectorAll('#wzoneInner .wnode.city .wmGBan svg.gBanner').length>=8,null,{timeout:40000}).catch(()=>{});
      const ok=await allDrawn(pg,'#wzoneInner .wnode.city .wmGBan svg.gBanner');
      await pg.waitForFunction(()=>[...document.querySelectorAll('#wzoneInner .wnode img')].every(i=>i.complete),null,{timeout:30000}).catch(()=>{});
      await H.wait(1000);
      const info=await pg.evaluate(()=>({dpr:devicePixelRatio,lab:getComputedStyle(document.getElementById('wzoneInner')).getPropertyValue('--wm-lab'),
        ban:[...document.querySelectorAll('#wzoneInner .wnode.city .wmGBan svg.gBanner')].map(sv=>{ const r=sv.getBoundingClientRect(); return {key:sv.getAttribute('data-gbart'),css:Math.round(r.width*10)/10}; })}));
      C.ok(ok&&info.ban.length>=8,S.tag+' DPR '+dpr+': every guild castle label shows its painted banner',info);
      await shotPng(pg,'bannermap-1514-'+tag+'.png');
      if(k==='phone'){ const clip=await pg.evaluate(()=>{ const rs=[...document.querySelectorAll('#wzoneInner .wnode.city .wlab')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight);
          if(!rs.length) return null; const x=Math.max(0,Math.min(...rs.map(r=>r.left))-12), y=Math.max(0,Math.min(...rs.map(r=>r.top))-12), r=Math.min(innerWidth,Math.max(...rs.map(r=>r.right))+12), b=Math.min(innerHeight,Math.max(...rs.map(r=>r.bottom))+8);
          return {x,y,width:r-x,height:b-y}; });
        if(clip) await shotPng(pg,'bannermap-1514-phone-labels.png',clip); }
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
    /* ---------- contact sheet: 20 colours x 10 shape/emblem pairs at the map label size, DPR 1 / 2 / 3 ---------- */
    for(const dpr of [1,2,3]){
      pg=await H.game(s.port,{w:1280,h:720,touch:false,dpr});
      await H.prep(pg);
      const box=await pg.evaluate(()=>{ const PAIRS=[[0,3],[2,1],[4,9],[6,12],[8,18],[9,14],[11,5],[12,18],[16,7],[19,16]];
        const scr=typeof WM_GBAN_SCR==='number'?WM_GBAN_SCR:1.3, px=typeof WM_GBAN_PX==='number'?WM_GBAN_PX:13;
        const d=document.createElement('div'); d.id='bmSheet';
        d.style.cssText='position:fixed;left:0;top:0;z-index:2147483647;background:#3d4a32;padding:8px;font:10px sans-serif;color:#e8e0c8;display:grid;grid-template-columns:22px repeat(10,22px) 14px repeat(10,22px);row-gap:3px;align-items:center;justify-items:center';
        let h='<b></b>'; for(let i=0;i<10;i++) h+='<b style="font-size:7px">'+PAIRS[i].join('/')+'</b>'; h+='<b></b>'; for(let i=0;i<10;i++) h+='<b style="font-size:7px">x1.3</b>';
        for(let co=0;co<20;co++){ h+='<span>'+co+'</span>';
          for(const sc of [1,scr]){ if(sc!==1) h+='<span></span>';
            for(const [sh,em] of PAIRS) h+='<span style="display:block;line-height:0;transform:scale('+sc+');transform-origin:50% 50%">'+guildBannerSVG({shape:sh,emblem:em,color:co},px,scr)+'</span>'; } }
        d.innerHTML=h; document.body.appendChild(d); const r=d.getBoundingClientRect(); return {x:0,y:0,width:Math.ceil(r.width),height:Math.ceil(r.height)}; });
      const ok=await allDrawn(pg,'#bmSheet svg.gBanner');
      await H.wait(500);
      const keys=await pg.evaluate(()=>[...new Set([...document.querySelectorAll('#bmSheet svg.gBanner')].map(s=>(s.getAttribute('data-gbart')||'vector').replace(/\d+-\d+-\d+$/,'')))]);
      C.ok(ok,'contact sheet DPR '+dpr+': all 400 banners painted',{keys});
      await shotPng(pg,'bannermap-1514-sheet-dpr'+dpr+'.png',box);
      C.ok(pg._errs.length===0,'contact sheet DPR '+dpr+': no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
