// v1527 GUILD BANNER EMBLEM: CENTRED BY DEFAULT, MOVABLE BY THE GUILD (Phil 12 Dec 2026 on ChatGPT's contrast proof, sword high on the
// forked tongue: "The default symbols should be centered. Players can choose to move it though.").
//  1. server/guild-banner-move.js: 400 rows (20 shapes x 20 emblems) of 25 heights; the centre always fits; clamp() always lands on a fit,
//     is idempotent, even-stepped, within +-24, and leaves a fitting offset alone;
//  2. the page's GB_PLACE: every charge is centred across (50) and sits on its shape's optical centre down (frozen per shape from
//     tools/guild-banner/centre_analyse.py), except the few the frame forces off it, which still sit inside the field; the sword on the
//     forked tongue (12-11) is 10 units lower than v1514 had it; the page loads the shared module and draws through gbOffset;
//  3. over HTTP (temp DB): POST /api/guild/banner - no move = nothing stored (centred); a move is stored, rounded to even and clamped onto
//     the cloth; junk / out-of-box numbers are refused (400 bad_banner, the banner untouched); a picture banner drops the move; the guild
//     view and the World Map castle row carry the move.
// Asserts (non-zero exit).
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-gbcentre-')), dbFile=path.join(dir,'db.json');
let port,base,child,pass=0;
const ok=(c,m,x)=>{ if(!c){ console.log('  FAIL '+m+(x!==undefined?' '+JSON.stringify(x).slice(0,600):'')); } assert(c,m); pass++; console.log('  ok '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,RL_MUL:'1000',REG_PER_MIN:'100',REG_ACCOUNTS_PER_IP:'100'},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(100); } throw Error('no start'); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; await delay(300); }
async function call(route,data,tok){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(tok?{'x-token':tok}:{})},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));

/* the optical centre (down) of each shape's open field, from centre_analyse.py (0.7 x height-middle + 0.3 x area-middle) */
const CYO=[49.5,44.8,41.9,47.0,45.0,46.8,48.7,50.0,46.1,49.8,50.0,50.0,44.1,50.0,47.9,49.9,50.0,48.4,48.1,50.8];
/* the open field's top/bottom per shape (100 box) */
const FIELD=[[11,90.2],[11,79.8],[11,74],[11,85.5],[10.2,83.5],[11,82.8],[11,88],[10.2,89.8],[11,86.2],[10.5,87.2],[10,90],[11,89],[10.2,82],[11,89],[13.2,82.8],[10.2,89.8],[9.5,90.5],[11,89.5],[8.2,91],[12.8,90.5]];

(async()=>{ try{
  /* ---- 1. the move table ---- */
  const M=require('../server/guild-banner-move.js');
  ok(M.MAX===24&&M.STEP===2,'move module: offsets are even steps up to 24 units of the 100 box');
  let rows=0, centreFits=0, roomy=0;
  for(let sh=0;sh<20;sh++) for(let em=0;em<20;em++){ const r=M.row(sh,em); if(r&&r.length===25&&/^[-0-9abc]+$/.test(r)) rows++; if(M.fits(sh,em,0,0)) centreFits++;
    if(M.maxX(sh,em,0)>=2||M.maxX(sh,em,-2)>=0||M.maxX(sh,em,2)>=0) roomy++; }
  ok(rows===400,'move module: 400 rows of 25 heights',rows);
  ok(centreFits===400,'move module: the centred default fits on every shape x emblem',centreFits);
  ok(roomy>=390,'move module: (almost) every banner has room to move its emblem at least one step ('+roomy+'/400)',roomy);
  let bad=[]; const rnd=(a,b)=>a+Math.random()*(b-a);
  for(let i=0;i<6000;i++){ const sh=i%20, em=(i*7)%20, ox=rnd(-60,60), oy=rnd(-60,60), c=M.clamp(sh,em,ox,oy);
    if(!M.fits(sh,em,c.ox,c.oy)) bad.push(['nofit',sh,em,ox,oy,c]);
    const c2=M.clamp(sh,em,c.ox,c.oy); if(c2.ox!==c.ox||c2.oy!==c.oy) bad.push(['notidem',sh,em,c,c2]);
    if(Math.abs(c.ox)>24||Math.abs(c.oy)>24||c.ox%2||c.oy%2) bad.push(['range',c]);
    if(Math.sign(c.oy)&&Math.sign(c.oy)!==Math.sign(oy)) bad.push(['flip',sh,em,oy,c]); }
  ok(bad.length===0,'move module: 6000 random moves clamp onto the cloth, even steps, +-24, idempotent, never flipped to the other side',bad.slice(0,4));
  ok(JSON.stringify(M.clamp(3,8,undefined,null))==='{"ox":0,"oy":0}'&&JSON.stringify(M.clamp(11,0,0,-4))==='{"ox":0,"oy":-4}','move module: no move = centre; a fitting move is kept');

  /* ---- 2. the page ---- */
  const page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const PL=page.match(/const GB_PLACE='([0-9a-f]{6400})';/); ok(!!PL,'page: GB_PLACE is 6400 hex digits (20 x 20 x 2 slots x 4 numbers)');
  const P=(sh,em,k)=>{ const o=((sh*20+em)*2+k)*8, r=[]; for(let j=0;j<4;j++) r.push(parseInt(PL[1].substr(o+j*2,2),16)/2.56); return r; };
  const across=[], down=[], off=[], outside=[], slots=[];
  for(let sh=0;sh<20;sh++) for(let em=0;em<20;em++){ const [x,y,w,h]=P(sh,em,0), cx=x+w/2, cy=y+h/2;
    if(Math.abs(cx-50)>0.6) across.push([sh,em,cx]);
    if(Math.abs(cy-CYO[sh])<=0.6) down.push(1); else off.push([sh,em,+cy.toFixed(1)]);
    if(y<FIELD[sh][0]-0.5||y+h>FIELD[sh][1]+0.5) outside.push([sh,em,y,y+h]);
    if(PL[1].substr(((sh*20+em)*2)*8,8)!==PL[1].substr(((sh*20+em)*2+1)*8,8)) slots.push([sh,em]); }
  ok(across.length===0,'page: every one of the 400 charges is centred across its shape',across.slice(0,5));
  ok(down.length>=350,'page: '+down.length+'/400 charges sit on their shape\'s optical centre (the rest are moved by the frame: deep swallowtail, forked points)',off);
  ok(off.every(([sh])=>[3,4,8,12,17].includes(sh)),'page: the only charges off the optical centre are on the forked/pointed shapes whose frame forces them (3 4 8 12 17)',off);
  ok(outside.length===0,'page: no charge reaches past its shape\'s open field, top or bottom',outside.slice(0,5));
  ok(slots.length===0,'page: the main and map slots hold the same centred placement',slots.slice(0,3));
  { const [,y,,h]=P(12,11,0); ok(y+h/2>=43&&y+h/2<=45,'page: the sword on the forked tongue (Phil\'s shot) is centred at '+(y+h/2).toFixed(1)+' (v1514: 33.4, high)'); }
  ok(/<script src="\/server\/guild-banner-move\.js\?v=[^"]+"><\/script>/.test(page),'page: loads the shared move table');
  ok(/function gbOffset\(b\)/.test(page)&&/r\[0\]\+=ox\|\|0; r\[1\]\+=oy\|\|0;/.test(page)&&/-o'\+off\.ox\+'_'\+off\.oy/.test(page),'page: the painted banner draws and keys the move');
  ok(/<path transform="'\+vt\+'"/.test(page),'page: the vector banner (pieces loading / failed) puts its emblem on the same spot');
  ok(/plain=\{shape:b\.shape,emblem:b\.emblem,color:b\.color,img:null,ox:b\.ox\|0,oy:b\.oy\|0\}/.test(page),'page: World Map labels keep the move');
  ok(/const contrastPair=em===11&&co===17;/.test(page),'page: ChatGPT\'s contrast rim for the sword on dark brown is in');
  const draws=(page.match(/guildBannerSVG\(/g)||[]).length;
  ok(draws===16,'page: every banner is still drawn through guildBannerSVG (16 call sites incl. its definition), so the move reaches all of them',draws);
  const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
  ok(/'\/server\/guild-banner-move\.js'\]\);/.test(srv)&&/if\(p==='\/server\/guild-banner-move\.js'\) return serveFile/.test(srv),'server: serves the move table (edge list + route)');

  /* ---- 3. HTTP ---- */
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const L=(await call('/api/register',{name:'gbcLead',pass:'password1'})).data; assert(L&&L.token,'register');
  const S2=(await call('/api/register',{name:'gbcMate',pass:'password1'})).data; assert(S2&&S2.token,'register 2');
  await call('/api/ledger',null,L.token); await call('/api/ledger',null,S2.token); await delay(400); await stop();
  { const db=disk(), a=L.profile.id, b=S2.profile.id; db.guilds=db.guilds||{};
    db.guilds.gc1={id:'gc1',name:'Centre Hall',leader:a,members:[a,b],reqs:[],level:3,exp:0,motd:'',log:[],createdAt:Date.now()-86400000,banner:{shape:12,emblem:11,color:17,img:null}};
    db.users[a].guildId='gc1'; db.users[b].guildId='gc1'; for(const id of [a,b]) if(db.users[id].led) db.users[id].led.px=1000;
    fs.writeFileSync(dbFile,JSON.stringify(db)); }
  await start();
  const ban=()=>disk().guilds.gc1.banner;
  let r=await call('/api/guild/mine',null,L.token);
  ok(r.status===200&&r.data.guild&&r.data.guild.banner&&r.data.guild.banner.ox===undefined&&r.data.guild.banner.oy===undefined,'an existing guild banner has no move = drawn centred',r.data.guild&&r.data.guild.banner);
  r=await call('/api/guild/banner',{banner:{shape:12,emblem:11,color:17}},L.token); await delay(300);
  ok(r.status===200&&!('ox' in ban())&&!('oy' in ban()),'saving with no move stores no move',ban());
  r=await call('/api/guild/banner',{banner:{shape:12,emblem:11,color:17,ox:4,oy:-6}},L.token); await delay(300);
  ok(r.status===200&&ban().ox===4&&ban().oy===-6&&r.data.guild.banner.ox===4&&r.data.guild.banner.oy===-6,'a move that fits is stored as sent and returned in the guild view',ban());
  r=await call('/api/guild/banner',{banner:{shape:12,emblem:11,color:17,ox:3,oy:'-5'}},L.token); await delay(300);
  ok(r.status===200&&ban().ox===4&&ban().oy===-6,'odd numbers (and a numeric string) round to the nearest even step',ban());
  r=await call('/api/guild/banner',{banner:{shape:0,emblem:8,color:2,ox:100,oy:-100}},L.token); await delay(300);
  const c0=ban(); ok(r.status===200&&M.fits(0,8,c0.ox|0,c0.oy|0)&&(c0.ox|0)>0&&(c0.oy|0)<0,'a move past the cloth is clamped to the nearest spot that keeps the whole emblem on it',c0);
  r=await call('/api/guild/banner',{banner:{shape:0,emblem:8,color:2,ox:0,oy:0}},L.token); await delay(300);
  ok(r.status===200&&!('ox' in ban())&&!('oy' in ban()),'Centre (0,0) clears the move',ban());
  await call('/api/guild/banner',{banner:{shape:5,emblem:6,color:4,ox:2,oy:2}},L.token);
  for(const t0=Date.now();Date.now()-t0<5000;await delay(100)){ const b=ban(); if(b&&b.shape===5&&b.emblem===6&&b.ox===2&&b.oy===2) break; }   /* v1527 merge: the save reaches the disk on its own time on the v1526 save path - take 'keep' only once it has */
  const keep=JSON.stringify(ban());
  for(const [ox,oy,why] of [['abc',0,'text'],[101,0,'past the box'],[0,-250,'past the box'],[{},0,'an object'],[[2],0,'a list'],[true,0,'true']]){
    r=await call('/api/guild/banner',{banner:{shape:5,emblem:6,color:4,ox,oy}},L.token); await delay(150);
    ok(r.status===400&&/bad banner|bad_banner/i.test(JSON.stringify(r.data))&&JSON.stringify(ban())===keep,'a move that is '+why+' is refused (400) and the banner is untouched',{status:r.status,data:r.data}); }
  r=await call('/api/guild/banner',{banner:{shape:5,emblem:6,color:4,ox:6,oy:4}},S2.token);
  ok(r.status===403&&JSON.stringify(ban())===keep,'a plain member cannot move the emblem (banner_edit permission)',r.status);
  const png='data:image/png;base64,'+Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,13,0x49,0x48,0x44,0x52,0,0,0,1,0,0,0,1,8,2,0,0,0]).toString('base64');
  r=await call('/api/guild/banner',{banner:{shape:5,emblem:6,color:4,ox:6,oy:4,img:png}},L.token); await delay(300);
  ok(r.status===200&&ban().img&&!('ox' in ban())&&!('oy' in ban()),'a picture banner has no emblem, so no move is stored',Object.assign({},ban(),{img:!!ban().img}));
  /* the World Map castle row (built from the guild's stored banner) and the row fingerprint that rebuilds rows when a banner changes:
     the server's own functions, lifted out of server.js (the row only reaches /api/world/cities for castles in view; the screen test
     shows a moved guild's castle labels drawing the move end to end) */
  { const grab=name=>{ const a=srv.indexOf('function '+name+'('); assert(a>=0,name); let d=0,k=srv.indexOf('{',a); for(;k<srv.length;k++){ if(srv[k]==='{') d++; else if(srv[k]==='}'&&--d===0) break; } return srv.slice(a,k+1); };
    const f=new Function('crypto','_gbImgV',grab('wmGuildBannerImgV')+'\n'+grab('wmGuildBannerRow')+'\n'+grab('_cityGuildFp')+'\nfunction kingGuildTitle(){ return null; }\nreturn {wmGuildBannerRow,_cityGuildFp};')(require('crypto'),new Map());
    const row=f.wmGuildBannerRow({id:'g',banner:{shape:5,emblem:6,color:4,img:null,ox:-4,oy:2}}), row0=f.wmGuildBannerRow({id:'g',banner:{shape:5,emblem:6,color:4,img:null}});
    ok(JSON.stringify(row)==='{"shape":5,"emblem":6,"color":4,"ox":-4,"oy":2}'&&JSON.stringify(row0)==='{"shape":5,"emblem":6,"color":4}','the World Map castle row carries a move, and nothing when centred',{row,row0});
    const fp=b=>f._cityGuildFp({id:'g',banner:b},0);
    ok(fp({shape:5,emblem:6,color:4})!==fp({shape:5,emblem:6,color:4,oy:2})&&fp({shape:5,emblem:6,color:4,ox:2})!==fp({shape:5,emblem:6,color:4,oy:2}),'moving the emblem changes the castle-row fingerprint, so every castle of that guild is rebuilt'); }
  console.log('\nPASS '+pass+' checks');
}catch(e){ console.error(e&&e.stack||e); process.exitCode=1; }
finally{ await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
