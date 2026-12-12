'use strict';
/* v1527 GUILD BANNER EMBLEM: CENTRED BY DEFAULT, MOVABLE (Phil 12 Dec 2026: "The default symbols should be centered. Players can choose to
   move it though."). Phone 844x390 (DPR 2) + full screen 1920x1080 (DPR 1), in the real page:
   - all 20 shapes x 20 emblems, 128 px and map-label size: the painted charge's pixels are centred across, sit where the placement table
     puts them, and not one pixel lies off the shape's cloth; the same at the largest move the shared table allows (up/down/left/right);
   - the World Map labels: a guild that never moved its emblem draws centred (no move in its key); a guild that moved it draws the move;
   - the guild screen header and the banner editor: Move emblem pad (4 arrows + Centre) beside the big preview, the arrows move the emblem
     2 units a tap and stop at the cloth's edge (button greys out), Centre puts it back, dragging the preview moves it, a picture hides
     the pad; Save stores the move on the server, and the header + World Map label redraw with it;
   - the vector banner (pieces loading/failed) puts its emblem on the same spot; ChatGPT's contrast rim (sword on dark brown) is drawn.
   Shots (SHOT64): banner-centre-1527-proof-<phone|desktop> (before | after: 6 shapes x 3 emblems at 120 px + map size),
   banner-centre-1527-editor-<phone|desktop>, banner-centre-1527-editor-moved-<phone|desktop>, banner-centre-1527-worldmap-<phone|desktop>(-closeup). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_banner_centre_1527.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const GA='g-screens-1527-gbA', GB_='g-screens-1527-gbB';
const ART=/\/assets\/img\/guild-banner\/v1\//;
/* v1514's placement (charges top-aligned) - only for the before/after proof sheet */
const OLD_PLACE='69212da3662133a3355f9526355d952b3525959b3525959a352795973527959735429560354195633528959435289594352b958f352a95903b2189a33a218aa3352695983526959842217aa341217ca342217ba341217da3552154a3542157a3362193a3352194a335269598352795973523959f3523959e3525959a3525959a4f2160a34e2163a3442176a3432178a3354b954e35499552352195a2352295a16c26278d69262c8d355995263557952b3b26888d3b26888d3a268b8d3a268b8d353c9560353b956338268e8d38268e8d3626938d3626928d4426778d4326788d3a268a8d3a268a8d4b26698d4a266b8d4a266b8d49266c8d5b26488d5a264b8d40267f8d3f26808d3a268b8d3a268b8d3d26848d3d26858d3b26888d3b26888d5626538d5426568d4c26668d4b26688d3545954e354395523e26828d3e26828d6d2324816b23288139518d24394f8d2941237c8141237d8140237f8140237f8139368d5b39358d5d3e2382813e2382813c2386813c23868149236c8149236d8140237e8140237e814f2360814e2362814e2362814e2363815e2342815d234581452374814523758140237f8140237f81432379814323798141237d8141237d8159234c8158234e8150235e8150235f81393e8d4a393d8d4d44237781442377816d1f25856b1f29852e4ca32a2e4aa32f421e7a7f421e7a7f3e1f83853e1f83852e2da3692e2ba36c3c1f86853c1f86853a1f8a853a1f8a85471f7085471f70853e1f82853e1f82854e1f63854d1f65854d1f64854c1f6685601f3e795f1f4179431f7885431f78853e1f82853e1f8385411f7d85411f7d853f1f80853f1f8085581f4e85571f51854f1f60854e1f62852e36a3562e35a359411d7d88421f7b856f1e20736d1e2473364593253642932a4a1d6a6d4a1d6a6d451d7475451d74753628935f36279361441d7675441d7675421d7a75421d7a754f1e60734f1e6173471e7073471e7073541e5673541e5773541e5773531e5873641d3669631d38694b1e68734b1e6873471e7173471e7173491e6c73491e6c73471d7175461d72755d1e44735c1e4673561e5373551e55733631934d362f9351491d6c754a1e6a736b2e2993682e2e93356495263562952b382e8e93382e8e93372e9193372e91933547956035469563352e9493352e94933530958f352f9590412e7c93412e7d93372e9093372e9093482e6e93472e7093482e6f93472e7193592e4c93582e4f933d2e85933d2e8593372e9193372e91933a2e8a933a2e8a93382e8e93382e8e93542e5793532e59934a2e6b93492e6c933550954e354e95523c2e87933b2e88936b24289069242d902e57a32a2e54a32f3a208b903a208b9038248e9038248e902e37a3692e36a36c372491903724919034249690352495904324799042247a9039248d9039248d9049246c9049246d9049246d9048246e905a1e4a90591e4d903e2482903e24839038248e9038248e903c2487903b2488903a248b903a248b9055245590532458904b2469904a246a902e41a3562e3fa3593d2485903d2485906b33299568332e9550715f1850705f1b50485e6250485f624542757648456f714557754c49596d48504e5e5e504e5e5e4c4c66624e4d636050455f7151465d6e504d5e60504d5e604f3c6182503f5e7c4733719546337295592d4d95572d509550495f6950495f6938348f923c398688504b5e64504b5e644f4b6164504c5f625333589552335b9549336c954a346b9250645f3250635f3448416f794b4568716b1e2892691e2d92355495263552952b391e8d92391e8d923e2682833e2682833e3d82543e3c825648316e6d48316e6d3d2785803d2785804522758b4422768b381f8e91381f8e91491e6d92481e6f9250295e7c50295f7c5a1e4b92581e4e924b2d68744b2d6974381f8e91381f8e913b1e89923b1e89924a306b6e4a306b6e541e5692531e59924a1e6a92491e6c923540954e353e95523a1d8a953c1e87926c2b26896b2d2985325b9b2832599b2d4331787c4532757a473770714737707139428d5b39418d5d4f3f616050405f5e32259b9532259b954a306b7f49306c7f3e2d83853f2e80824521759d462472965639526c5639536c5721519d56235299523d5b65533e5963503f5f60503f5f603621939d3521949d513f5d60513f5d6051215d9d50215f9d52315a7c52325a7a32469b5232459b5539238d993a248a96692e2da4662e33a4356d9526356a952b3532959b3533959a363692933636929335509560354e95633e4082803e4082803538958f353895903a2e8aa43b3088a03534959835349598422e7ba4412e7da449386c8f49386d8f552e54a4532e58a4433d7885433d7985403f7f81403f7f813530959f3531959e403e7f83403e7f834f2e61a44d2e64a4453074a0443076a03559954e35579552352f95a2352f95a1692f2da1662f32a1356c9526356a952b3532959b3532959a3534959735349597354f9560354e956335359594353595943538958f353795903c2f87a13b2f88a13533959835339598432f78a1422f7aa1422f7aa1422f7ba1562f53a1542f56a1372f91a1362f92a135339598353495973530959f3530959e3532959a3532959a502f5fa14e2f62a1452f75a1442f77a13558954e35569552352f94a1352f95a16e1d227c6c1d267c2d46a52a2d43a530481d6f74471d7074421d7a7c421d7b7c2d26a56a2d25a56d411d7d7c411d7d7c3f1d817c3f1d817c4b1d687c4b1d697c431d797c431d797c511d5d7c501d5e7c501d5e7c501d5f7c621d3a71611d3c71471d707c471d707c421d7a7c421d7a7c451d747c451d757c431d787c431d787c5b1d497c5a1d4b7c521d5a7c521d5b7c2d30a5572d2ea55a451c757f461d737c692f2da1662f32a1306b9f2930689f2e322f9ba1322f9ba1302f9fa1302f9fa1304c9f67304b9f6930309f9e30309f9e30339f9930339f993c2f87a13b2f88a1302f9ea1302f9ea1432f78a1422f7aa1422f7aa1422f7ba1562f53a1542f56a1372f91a1362f92a1302f9ea1302f9ea1342f97a1332f98a1312f9ca1312f9ca1502f5fa14e2f62a1452f75a1442f77a130559f5430549f57352f94a1352f95a16b2d288f692d2c8f35619526355f952b3a2d8a8f3a2d8a8f392d8d8f392d8d8f3544956035439563372d908f372d908f352d958f352d948f432d788f432d798f392d8c8f392d8c8f4a2d6b8f492d6d8f492d6c8f482d6e8f5a2d4a8f592d4c8f3f2d818f3e2d828f392d8d8f392d8d8f3c2d868f3c2d878f3a2d8a8f3a2d8a8f552d548f542d578f4b2d688f4b2d698f354d954e354b95523d2d848f3d2d848f692e2da3662e33a33c6e86223c6c86273b38898e3b38898e31309d9f32319a9c314d9d65344e96633b3b89883b3b8988383a8f8a383a8f8a3c30869f3c30879f3d3c84873d3c8587422e7aa3412e7ca3422e7ba3412e7da3552e54a3542e57a33b3389983c3587952f2ea0a32f2ea0a33b3788913d38858e3b38898e3c3a868a4f2e60a34e2e63a3442e76a3432e78a33c5c86463c5b8649342e96a33630939f6a312b9d68332f99316c9d28346a962b3e3c83883e3c838845457576454575764459774d4559744d4e4f63624e4f636242457a75444677734a406b7f49406c7f3b3a888b3d3c8588422e7ba4412e7da45547557154475771552e54a4532e58a4514c5d67514c5d674f4f61624f4f6162322e9aa4322e9aa44f4d61654f4d61654f2e61a44d2e64a44e3c63884d3c64882d54a5572d53a55a3e38838f3f3a818b6a1e2b9a671e309a355895263556952b351e959b351e959a3520959735209597353b9560353a95633b2888873b2888873524958f352395903f1e819a3e1e829a351f9598351f9598461e739a451e759a4620729646207396581e4f9a561e529a3f24818f3e24828f351f959835209597361e929b361e929b3b25888c3b25888c521e5b9a511e5d9a471e709a471e719a3544954e35429552371d919d381e8e9a69182c9e6718319e41577d2041557d2441267d8241277d8141287d7f41287d7f413f7d51413e7d5341297d7c41297d7c412b7d78412b7d79411d7d95411e7d9341277d8041277d804519759c4419779d461c7297451b75985718519e5518549e41227d8a41227d8a41287d7f41287d7f41257d8541257d8541277d8141277d8151185d9e4f18609e4618729e4518749e41467d4241457d4541237d8841247d87692c2c9f672c319f30679f2930649f2e332c999f332c999f312c9d9f312c9d9f30489f6730479f69302c9f9e302c9f9e302f9f99302f9f993c2c869f3c2c879f312c9c9f312c9c9f442c779f432c799f432c789f422c7a9f562c529f552c559f372c909f372c909f312c9c9f312c9c9f352c959f342c969f322c9a9f322c9a9f502c5e9f4f2c619f462c739f452c759f30519f5430509f57362c929f362c939f';
const BAN_A={shape:12,emblem:11,color:17,img:null}, BAN_B={shape:0,emblem:8,color:2,img:null,ox:4,oy:-8};
const CASTLES=[['Ashenvalor',GA,-4,-2],['Brightfang',GA,-4,0],['Cinderhelm',GB_,4,-2],['Duskwarden',GB_,-4,2],['Glimmerholt',GB_,4,0]];

function hub(){ return require('./helpers/world-hub.js').pickHub({from:1/4,step:41,box:[-8,8,-6,6],clear:[[0,0]]}); }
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
const shotPng=async(pg,name,clip)=>{ const b=await pg.screenshot(Object.assign({type:'png',scale:'device',timeout:30000},clip?{clip}:{})); console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/'+name+' '+b.toString('base64')); return name; };
const keyOf=(pg,sel)=>pg.evaluate(s=>{ const sv=document.querySelector(s); return sv?(sv.getAttribute('data-gbart')||sv.getAttribute('data-gbp')||'vector'):null; },sel);

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), mid=HB.at(0,0);
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], mem={[GA]:[H.UID],[GB_]:[]};
    CASTLES.forEach(([nm,gid,dx,dy],i)=>{ const id='screens-1527-gb'+i, u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:Date.now()-5000,worldLocation:HB.at(dx,dy)}); delete u.guildId; if(gid){ u.guildId=gid; mem[gid].push(id); }
      db.users[id]=u; db.byName[nm.toLowerCase()]=id; });
    me.guildId=GA; me.worldLocation=HB.at(0,0);
    const mk=(id,name,tag,banner)=>({id,name,tag,leader:mem[id][0],members:mem[id],level:5,xp:0,created:Date.now()-86400000,banner,
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[]});
    db.guilds={[GA]:mk(GA,'Emberguard','EMB',BAN_A),[GB_]:mk(GB_,'Ashfang','ASH',BAN_B)};
    fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: your guild Emberguard (forked tongue, sword, dark brown - Phil\'s shot, never moved) with 1 more castle; Ashfang (heater, roundel, emblem moved 4 right 8 up) with 3 castles',{hub:[HB.cx,HB.cy]}); }
  const s=await H.server(file); let pg=null;
  try{
    for(const [k,tagPng] of [['phone','phone'],['full','desktop']]){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:k==='phone'?2:1});
      const bad=[]; pg.on('response',r=>{ if(ART.test(r.url())&&r.status()>=400) bad.push(r.status()+' '+r.url()); });
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); });

      /* ---------- every shape x emblem: centred, on the cloth; and at the largest moves ---------- */
      const grid=await pg.evaluate(async()=>{ const n=v=>String(v).padStart(2,'0'), blank=document.createElement('canvas'); blank.width=blank.height=1;
        const img=async(p)=>{ const im=await gbPiece(p); const c=document.createElement('canvas'); c.width=c.height=128; const x=c.getContext('2d'); x.drawImage(im,0,0,128,128); return x.getImageData(0,0,128,128).data; };
        const M=GUILD_BANNER_MOVE, fails=[], offc=[], moved=[], small=[]; let checked=0, movesChecked=0;
        for(let sh=0;sh<20;sh++){ const mask=await img('field/mask-'+n(sh)+'.webp'), frame=await img('frames/'+n(sh)+'.webp');
          for(let em=0;em<20;em++){ const co=(sh*7+em*3)%20, pc={}; const want={mask:'field/mask-'+n(sh)+'.webp',frame:'frames/'+n(sh)+'.webp',charge:'charges/'+n(em)+'.webp',cloth:'field/cloth.webp'};
            for(const kk of Object.keys(want)) pc[kk]=await gbPiece(want[kk]);
            const noC=gbCompose(sh,em,co,128,Object.assign({},pc,{charge:blank}),null).getContext('2d').getImageData(0,0,128,128).data;
            const look=(ox,oy,S)=>{ const sz=S||128, a=gbCompose(sh,em,co,sz,pc,null,ox,oy).getContext('2d').getImageData(0,0,sz,sz).data;
              const ref=S?gbCompose(sh,em,co,sz,Object.assign({},pc,{charge:blank}),null).getContext('2d').getImageData(0,0,sz,sz).data:noC;
              let x0=1e9,x1=-1,y0=1e9,y1=-1,cnt=0,off=0;
              for(let i=0;i<a.length;i+=4){ if(Math.abs(a[i]-ref[i])+Math.abs(a[i+1]-ref[i+1])+Math.abs(a[i+2]-ref[i+2])+Math.abs(a[i+3]-ref[i+3])<=40) continue;
                const p=i/4, X=p%sz, Y=(p/sz)|0; cnt++; if(X<x0)x0=X; if(X>x1)x1=X; if(Y<y0)y0=Y; if(Y>y1)y1=Y;
                const mx=Math.min(127,Math.round(X*128/sz)), my=Math.min(127,Math.round(Y*128/sz)); const j=(my*128+mx)*4+3; if(mask[j]<20&&(!S||frame[j]<20)) off++; }   /* map size: the heavier small frame + rim may sit on the frame, never off the banner */
              return {cnt,off,cx:(x0+x1+1)/2*100/sz,cy:(y0+y1+1)/2*100/sz}; };
            const r=look(0,0), p=gbPlace(sh,em,0); checked++;
            if(r.cnt<40||r.off) fails.push([sh,em,'centred',r]);
            if(Math.abs(r.cx-50)>1.6||Math.abs(r.cy-(p[1]+p[3]/2))>1.6) offc.push([sh,em,+r.cx.toFixed(1),+r.cy.toFixed(1),+(p[1]+p[3]/2).toFixed(1)]);
            const rs=look(0,0,gbSmallSize(16)); if(rs.cnt<6||rs.off) small.push([sh,em,rs]);
            /* the furthest the table lets it go: up, down, left, right */
            let up=0,dn=0; for(let oy=-2;oy>=-24&&M.maxX(sh,em,oy)>=0;oy-=2) up=oy; for(let oy=2;oy<=24&&M.maxX(sh,em,oy)>=0;oy+=2) dn=oy;
            for(const [ox,oy] of [[0,up],[0,dn],[-M.maxX(sh,em,0),0],[M.maxX(sh,em,0),0]]){ if(!ox&&!oy) continue; const m=look(ox,oy); movesChecked++;
              if(m.cnt<40||m.off) moved.push([sh,em,ox,oy,m]); } } }
        return {checked,movesChecked,fails:fails.slice(0,8),nFail:fails.length,offc:offc.slice(0,8),nOff:offc.length,moved:moved.slice(0,8),nMoved:moved.length,small:small.slice(0,8),nSmall:small.length}; });
      C.ok(grid.checked===400&&grid.nFail===0,S.tag+' all 400 shape x emblem banners (128 px): the charge is drawn and not one of its pixels lies off the shape\'s cloth',grid);
      C.ok(grid.nOff===0,S.tag+' all 400: the drawn charge is centred across (50) and sits where the centred placement puts it, down',grid.offc);
      C.ok(grid.nSmall===0,S.tag+' all 400 at map-label size: the charge shows and stays on the cloth',grid.small);
      C.ok(grid.movesChecked>=1200&&grid.nMoved===0,S.tag+' the largest moves the table allows ('+grid.movesChecked+': furthest up, down, left, right) keep every charge pixel on the cloth',grid.moved);

      /* the vector (pieces loading / failed) puts its emblem on the painted spot; the contrast rim is drawn for sword on dark brown */
      const vec=await pg.evaluate(async()=>{ window.GB_ART_OFF=1; const a=guildBannerSVG({shape:12,emblem:11,color:17},120), b=guildBannerSVG({shape:12,emblem:11,color:17,ox:4,oy:-6},120); window.GB_ART_OFF=0;
        const d=document.createElement('div'); d.style.cssText='position:fixed;left:0;top:0;opacity:0'; d.innerHTML=a+b; document.body.appendChild(d);
        const bx=[...d.querySelectorAll('svg')].map(sv=>{ const p=sv.querySelector('g path[transform]'); if(!p) return {none:true}; const r=p.getBBox(), m=/translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(p.getAttribute('transform'));
          return {cx:+m[1]+ +m[3]*(r.x+r.width/2),cy:+m[2]+ +m[3]*(r.y+r.height/2)}; });
        d.remove(); const p=gbPlace(12,11,0);
        const n=v=>String(v).padStart(2,'0'), pc={}; for(const [kk,f] of Object.entries({mask:'field/mask-12.webp',frame:'frames/12.webp',charge:'charges/11.webp',cloth:'field/cloth.webp'})) pc[kk]=await gbPiece(f);
        /* rim = warm-metal pixels the charge brings with it (the frame is warm metal too, so count only what the charge adds) */
        const blank=document.createElement('canvas'); blank.width=blank.height=1;
        const wa=gbCompose(12,11,17,128,pc,null).getContext('2d').getImageData(0,0,128,128).data, z=gbCompose(12,11,17,128,Object.assign({},pc,{charge:blank}),null).getContext('2d').getImageData(0,0,128,128).data;
        const isWarm=(d,i)=>d[i]>170&&d[i+1]>140&&d[i+2]<130; let warm=0; for(let i=0;i<wa.length;i+=4) if(isWarm(wa,i)&&!isWarm(z,i)) warm++;
        return {vec:bx,want:[p[0]+p[2]/2,p[1]+p[3]/2],warm}; });
      C.ok(vec.vec.length===2&&Math.abs(vec.vec[0].cx-vec.want[0])<1&&Math.abs(vec.vec[0].cy-vec.want[1])<1&&Math.abs(vec.vec[1].cx-vec.want[0]-4)<1&&Math.abs(vec.vec[1].cy-vec.want[1]+6)<1,
        S.tag+' the vector banner draws its emblem on the painted charge\'s centred spot, and moved by the guild\'s offset',vec);
      C.ok(vec.warm>100,S.tag+' contrast rim: the sword on dark brown (colourway 17) gets its warm-metal outline at full size ('+vec.warm+' px)',vec.warm);

      /* ---------- the before | after proof sheet ---------- */
      await pg.evaluate(async OLD=>{ const SH=[0,3,8,12,16,19], EM=[11,8,10], cols=[17,0,2];
        const oldPlace=(s,e,k)=>{ const o=((s*20+e)*2+k)*8, r=[]; for(let j=0;j<4;j++) r.push(parseInt(OLD.substr(o+j*2,2),16)/2.56); return r; };
        const n=v=>String(v).padStart(2,'0'), real=window.gbPlace;
        const draw=async(sh,em,co,S,before)=>{ const pc={}; for(const [kk,f] of Object.entries({mask:'field/mask-'+n(sh)+'.webp',frame:'frames/'+n(sh)+'.webp',charge:'charges/'+n(em)+'.webp',cloth:'field/cloth.webp'})) pc[kk]=await gbPiece(f);
          if(before) window.gbPlace=oldPlace; let c; try{ c=gbCompose(sh,em,co,S,pc,null); } finally{ window.gbPlace=real; }
          return c.toDataURL(); };
        const wrap=document.createElement('div'); wrap.id='gbProof'; wrap.style.cssText='position:fixed;inset:0;z-index:99999;background:#111318;color:#f0e3ca;font:13px Georgia,serif;overflow:auto;padding:10px 14px';
        let h='<div style="letter-spacing:2px;color:#c4b493;font-size:11px">EMBERWEAVE HEROES · GUILD BANNERS</div><div style="font-size:20px;margin:2px 0 8px">Emblem centred (v1527) - before | after</div>';
        h+='<div style="display:grid;grid-template-columns:repeat('+SH.length+',1fr);gap:8px">';
        for(const sh of SH){ h+='<div style="border:1px solid #605035;background:#201c18;padding:6px;text-align:center"><div style="font:600 11px system-ui;color:#efd59e">shape '+sh+'</div>';
          for(let i=0;i<EM.length;i++){ const em=EM[i], co=cols[i];
            const b1=await draw(sh,em,co,128,true), a1=await draw(sh,em,co,128,false), b2=await draw(sh,em,co,gbSmallSize(16),true), a2=await draw(sh,em,co,gbSmallSize(16),false);
            h+='<div style="display:flex;justify-content:center;align-items:center;gap:4px;margin:4px 0"><img src="'+b1+'" style="width:52px;height:52px;opacity:.95"><img src="'+b2+'" style="width:16px;height:16px"><span style="color:#8a7a5a">|</span><img src="'+a1+'" style="width:52px;height:52px"><img src="'+a2+'" style="width:16px;height:16px"></div>'; }
          h+='</div>'; }
        h+='</div><div style="margin-top:6px;font:11px system-ui;color:#c4b493">left of | = before (v1514, top-aligned), right = after; each at 52 px and at the 16 px map-label size. Sword on dark brown keeps ChatGPT\'s contrast rim in both.</div>';
        wrap.innerHTML=h; document.body.appendChild(wrap); },OLD_PLACE);
      await H.wait(600); await shotPng(pg,'banner-centre-1527-proof-'+tagPng+'.png');
      await pg.evaluate(()=>{ const w=document.getElementById('gbProof'); if(w) w.remove(); });

      /* ---------- World Map labels ---------- */
      await openWorld(pg,S,mid);
      await pg.waitForFunction(()=>{ const sv=[...document.querySelectorAll('#wzoneInner .wnode.city .wmGBan svg.gBanner')]; return sv.length>=5&&sv.every(x=>x.classList.contains('gbPainted')); },null,{timeout:30000}).catch(()=>{});
      const wm=await pg.evaluate(()=>[...document.querySelectorAll('#wzoneInner .wnode.city')].map(el=>{ const sv=el.querySelector('.wmGBan svg.gBanner'); return sv?{n:el._wmCity?el._wmCity.name:'(you)',key:sv.getAttribute('data-gbart')||'',painted:sv.classList.contains('gbPainted')}:null; }).filter(Boolean));
      const mine=wm.filter(w=>/\.12-11-17/.test(w.key)), theirs=wm.filter(w=>/\.0-8-2/.test(w.key));
      C.ok(mine.length>=2&&mine.every(w=>w.painted&&/^s\d+\.12-11-17$/.test(w.key)),S.tag+' World Map: your guild never moved its emblem, so its labels draw it centred (no move in the key)',wm);
      C.ok(theirs.length>=3&&theirs.every(w=>w.painted&&/^s\d+\.0-8-2-o4_-8$/.test(w.key)),S.tag+' World Map: Ashfang moved its emblem (4 right, 8 up), and every one of its labels draws the move',wm);
      await shotPng(pg,'banner-centre-1527-worldmap-'+tagPng+'.png');
      { const clip=await pg.evaluate(()=>{ const rs=[...document.querySelectorAll('#wzoneInner .wnode.city .wlab')].map(e=>e.getBoundingClientRect()).filter(r=>r.width>0&&r.right>0&&r.left<innerWidth&&r.bottom>0&&r.top<innerHeight);
          if(!rs.length) return null; const x=Math.max(0,Math.min(...rs.map(r=>r.left))-30), y=Math.max(0,Math.min(...rs.map(r=>r.top))-40), r=Math.min(innerWidth,Math.max(...rs.map(r=>r.right))+30), b=Math.min(innerHeight,Math.max(...rs.map(r=>r.bottom))+10);
          return {x,y,width:r-x,height:b-y}; });
        if(clip) await shotPng(pg,'banner-centre-1527-worldmap-'+tagPng+'-closeup.png',clip); }

      /* ---------- guild screen + the editor ---------- */
      await openGuild(pg,S);
      await pg.waitForFunction(()=>{ const sv=document.querySelector('#guildBody .gName svg.gBanner'); return sv&&sv.classList.contains('gbPainted'); },null,{timeout:20000}).catch(()=>{});
      C.ok(/^s\d+\.12-11-17$/.test(await keyOf(pg,'#guildBody .gName svg.gBanner')||''),S.tag+' guild screen header: your banner, centred');
      await press(pg,S,'#gLeave'); await pg.waitForSelector('#gmBanner',{timeout:10000});
      await press(pg,S,'#gmBanner'); await pg.waitForSelector('#gbPrev',{timeout:10000});
      await pg.waitForFunction(()=>{ const p=document.querySelector('#gbPrev svg.gBanner'); return p&&p.classList.contains('gbPainted'); },null,{timeout:30000}).catch(()=>{});
      const pad=await pg.evaluate(()=>{ const m=document.getElementById('gbMove'), r=m&&m.getBoundingClientRect(), p=document.querySelector('#gbPrev').getBoundingClientRect();
        const bs=[...document.querySelectorAll('.gbMvB')].map(b=>{ const q=b.getBoundingClientRect(); return {mv:b.dataset.mv,dis:b.disabled,w:q.width,h:q.height,txt:b.textContent,fits:b.scrollWidth<=b.clientWidth+1}; });
        return {shown:!!m&&!m.hidden&&r.width>0,title:m&&m.querySelector('.gbMvT').textContent,hint:m&&m.querySelector('.gbMvH').textContent,bs,beside:!!r&&(r.left>=p.right-2||r.top>=p.bottom-2),inView:!!r&&r.bottom<=innerHeight+400}; });
      C.ok(pad.shown&&pad.bs.length===5&&pad.title==='Move emblem'&&pad.bs.every(b=>b.w>=30&&b.h>=30&&b.fits)&&pad.bs.find(b=>b.mv==='c').dis&&pad.beside,S.tag+' editor: the Move emblem pad (up, down, left, right, Centre - Centre greyed while centred) sits beside the big preview, every button at least 30 px and its text fits',pad);
      await shotPng(pg,'banner-centre-1527-editor-'+tagPng+'.png');
      const pk=()=>keyOf(pg,'#gbPrev svg.gBanner');
      const waitKey=async re=>{ await pg.waitForFunction(r=>{ const sv=document.querySelector('#gbPrev svg.gBanner'); return sv&&new RegExp(r).test(sv.getAttribute('data-gbart')||sv.getAttribute('data-gbp')||''); },re.source,{timeout:15000}).catch(()=>{}); return pk(); };
      await press(pg,S,'.gbMvB[data-mv="u"]'); await press(pg,S,'.gbMvB[data-mv="u"]'); await press(pg,S,'.gbMvB[data-mv="r"]');
      let kk=await waitKey(/-o2_-4$/); C.ok(/^b12-11-17-o2_-4$/.test(kk||''),S.tag+' editor: up, up, right moves the emblem 2 right 4 up (2 units a tap)',kk);
      /* down until the cloth stops it: the button greys out and the key stops moving */
      let steps=0; for(;steps<20;steps++){ const dis=await pg.evaluate(()=>document.querySelector('.gbMvB[data-mv="d"]').disabled); if(dis) break; await press(pg,S,'.gbMvB[data-mv="d"]'); }
      const lowest=await pg.evaluate(()=>{ const M=GUILD_BANNER_MOVE; let dn=0; for(let oy=2;oy<=24&&M.maxX(12,11,oy)>=0;oy+=2) dn=oy; return dn; });
      kk=await waitKey(new RegExp('_'+lowest+'$'));
      C.ok(steps>0&&steps<20&&new RegExp('-o\\d+_'+lowest+'$').test(kk||''),S.tag+' editor: the down arrow stops (greys out) where the emblem would leave the cloth ('+lowest+' units down)',{steps,kk,lowest});
      await press(pg,S,'.gbMvB[data-mv="c"]'); kk=await waitKey(/^b12-11-17$/);
      C.ok(kk==='b12-11-17',S.tag+' editor: Centre puts the emblem back in the middle',kk);
      /* drag the big preview: 18 px right, 12 px up on the 120 px banner = about 15 right, 10 up */
      const box=await pg.evaluate(()=>{ const r=document.querySelector('#gbPrev').getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,k:r.width/120}; });
      await pg.mouse.move(box.x,box.y); await pg.mouse.down(); for(let i=1;i<=6;i++) await pg.mouse.move(box.x+3*i*box.k,box.y-2*i*box.k); await pg.mouse.up();
      kk=await waitKey(/-o\d+_-\d+$/); const dm=/-o(\d+)_(-\d+)$/.exec(kk||'');
      C.ok(!!dm&&+dm[1]>=8&&+dm[2]<=-4,S.tag+' editor: dragging the big preview moves the emblem with the finger (snapped to 2-unit steps, kept on the cloth)',kk);
      await H.wait(500); await shotPng(pg,'banner-centre-1527-editor-moved-'+tagPng+'.png');
      const want={ox:+dm[1],oy:+dm[2]};
      /* a picture banner has no emblem: the pad hides */
      await pg.evaluate(()=>{ const b=document.querySelector('.gbOpt[data-k="shape"][data-i="12"]'); if(b) b.scrollIntoView({block:'center'}); });
      /* save the move */
      await pg.evaluate(()=>document.getElementById('gbSave').scrollIntoView({block:'center'}));
      await press(pg,S,'#gbSave'); await H.wait(1500);
      const gv=await pg.evaluate(()=>GS.guild&&GS.guild.banner);
      C.ok(gv&&gv.ox===want.ox&&gv.oy===want.oy&&gv.shape===12&&gv.emblem===11,S.tag+' Save: the server stores the move (guild view returns it)',{gv,want});
      await openGuild(pg,S);
      await pg.waitForFunction(()=>{ const sv=document.querySelector('#guildBody .gName svg.gBanner'); return sv&&sv.classList.contains('gbPainted'); },null,{timeout:20000}).catch(()=>{});
      const hk=await keyOf(pg,'#guildBody .gName svg.gBanner');
      C.ok(new RegExp('^s\\d+\\.12-11-17-o'+want.ox+'_'+want.oy+'$').test(hk||''),S.tag+' guild screen header redraws with the move',hk);
      /* picture: the pad hides; then put the banner back (centred) for the next size */
      await press(pg,S,'#gLeave'); await pg.waitForSelector('#gmBanner',{timeout:10000}); await press(pg,S,'#gmBanner'); await pg.waitForSelector('#gbPrev',{timeout:10000});
      const hid=await pg.evaluate(()=>{ const c=document.createElement('canvas'); c.width=c.height=8; const x=c.getContext('2d'); x.fillStyle='#c84'; x.fillRect(0,0,8,8);
        const cur={shape:12,emblem:11,color:17,img:c.toDataURL('image/png'),ox:4,oy:4}; document.querySelectorAll('.gmodal-ov,.modalOv,.mdl-ov').forEach(n=>n.remove()); openGuildBanner(cur);
        const m=document.getElementById('gbMove'); return !!m&&m.hidden&&getComputedStyle(m).display==='none'; });
      C.ok(hid,S.tag+' editor: with an uploaded picture (no emblem) the Move emblem pad is hidden');
      await pg.evaluate(()=>{ document.querySelectorAll('.gmodal-ov,.modalOv,.mdl-ov').forEach(n=>n.remove()); openGuildBanner({img:null,ox:0,oy:0}); });
      await pg.waitForSelector('#gbSave',{timeout:10000}); await pg.evaluate(()=>document.getElementById('gbSave').scrollIntoView({block:'center'})); await press(pg,S,'#gbSave'); await H.wait(1200);
      const back=await pg.evaluate(()=>GS.guild&&GS.guild.banner);
      C.ok(back&&!back.ox&&!back.oy,S.tag+' Centre + Save: the stored move is cleared (centred again)',back);
      C.ok(bad.length===0,S.tag+' no banner piece failed to load',bad.slice(0,5));
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
