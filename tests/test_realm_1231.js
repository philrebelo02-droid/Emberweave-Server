// v1231: (1) Grok's detail2x tiles are a sparse z0 level: every listed z0 tile exists and matches realm.json, every one lies inside Grok's
// detail tiles, z1 stays drawn under it and a view outside the detail gets no z0 tile; (2) 16 cities (+ Ochreth, Hallowrime, Lanternmere,
// Skarrow), every city square blocked; (3) Phil: the lake / stilt city "seems this city is able to be teleported on" - Groll's squares over
// its lake are city squares now and the server refuses a teleport there. Fails on 6d5648b3 (live v1229: Groll's lake squares were open).
// Asserts, exits non-zero.
'use strict';
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'),R=require('../world-realm.js'),L=require('../server/world-location.js'),M=require('../server/world-mines.js');
let pass=0;const ok=(c,m)=>{assert(c,m);pass++;};
(async()=>{
  // ---- 1. the detail level
  const D=R.META.detail,man=JSON.parse(fs.readFileSync(path.join(root,'assets','img','world-map','realm-v25','realm.json'),'utf8')).files;
  ok(D&&D.z===0&&D.scale===2*R.META.levels[0].scale&&Array.isArray(D.tiles)&&D.tiles.length>0,'a z0 detail level at twice z1');
  const X0=R.META.levels[0].width?(34640-R.META.levels[0].width/R.META.levels[0].scale):0;   // the crop's left edge in master px
  let missing=0,badHash=0,outside=0;
  for(const t of D.tiles){const [r,c]=t.split(',').map(Number),rel='tiles/z0/r'+String(r).padStart(2,'0')+'c'+String(c).padStart(2,'0')+'.webp',f=path.join(root,'assets','img','world-map','realm-v25',rel);
    if(!fs.existsSync(f)){missing++;continue;}
    if(crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')!==man[rel])badHash++;
    const mx0=X0+c*512/D.scale,my0=r*512/D.scale,mx1=mx0+512/D.scale,my1=my0+512/D.scale;
    if(!D.sources.some(s=>mx0>=s.x0-1&&my0>=s.y0-1)||![[mx0,my0],[mx1-1,my0],[mx0,my1-1],[mx1-1,my1-1]].every(([x,y])=>D.sources.some(s=>x>=s.x0&&x<s.x0+4096&&y>=s.y0&&y<s.y0+4096)))outside++;}
  ok(missing===0,'every z0 tile exists ('+missing+' missing of '+D.tiles.length+')');ok(badHash===0,'every z0 tile matches realm.json ('+badHash+' differ)');
  ok(outside===0,'every z0 tile lies inside Grok\'s detail tiles ('+outside+' outside)');
  const offLevel=D.tiles.filter(t=>{const [r,c]=t.split(',').map(Number);return !(r>=0&&c>=0&&r<D.rows&&c<D.cols);});ok(offLevel.length===0,'every z0 tile is on the level, no negative row or column (v1238: the west-edge r1c0 made c=-1 tiles; '+offLevel.length+' off: '+offLevel.slice(0,3).join(' ')+')');
  const DETAIL_SOURCES=29;   // v1293 (6 Nov 2026, Phil: the v1269 map was "a 1 week regression" - cities and the floating World Tree lost): the map is the v1249 build again (29 sources). Was 42 in v1269 (4 Nov 2026): every detail2x tile Grok has posted, latest round each (9 new: r0c3 r0c4 r1c4 r2c0 r2c5 r2c6 r2c8 r3c4 r4c0); v1247: + r2c3 r3c2 r3c3 r4c3, r4c4-r4c7 round1b (v1246: 25); + r4c4 r4c5 r4c6 r4c7 (v1239: 21); every tile Grok has posted in detail2x NE, the latest round each (v1238: 17, v1232: 8)
  ok(D.sources.length===DETAIL_SOURCES&&new Set(D.sources.map(s=>s.r+','+s.c)).size===D.sources.length&&D.sources.every(s=>/^[0-9a-f]{64}$/.test(s.sha256)),'the '+D.sources.length+' detail sources (want '+DETAIL_SOURCES+') are recorded with their sha256, one file per tile position, the latest round each');
  // a view outside the detail gets no z0 tile: the client filters by the same tile set. v1238: the probe is the inside of a 4096 cell
  // no detail tile covers (r4c1 now covers the old fixed south-west probe)
  const set=new Set(D.tiles);let hits=0,probe=null;for(let gr=0;gr<5&&!probe;gr++)for(let gc=0;gc<9&&!probe;gc++)if(!D.sources.some(s=>s.r===gr&&s.c===gc))probe=[gr,gc];
  if(probe){const k=512/D.scale,r0=Math.ceil(probe[0]*4096/k),r1=Math.floor((probe[0]+1)*4096/k)-1,c0=Math.ceil((probe[1]*4096-X0)/k),c1=Math.floor(((probe[1]+1)*4096-X0)/k)-1;
    for(let r=r0;r<r1;r++)for(let c=Math.max(0,c0);c<c1;c++)if(set.has(r+','+c))hits++;}
  ok(probe&&hits===0,'no z0 tile outside the detail (probe 4096 cell '+(probe?'r'+probe[0]+'c'+probe[1]:'none')+')');
  const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  ok(/paintRealmTiles\(inner\.querySelector\('#realmTiles'\),z0\.length\?base\.concat\(z0\):base\)/.test(html),'z1 stays drawn under the z0 tiles (no gap while a z0 tile loads, none outside)');
  ok(/filter\(t=>_wmDetailSet\.has\(t\.row\+','\+t\.col\)\)/.test(html)&&/const WM_DETAIL_FROM=0\.6;/.test(html),'z0 only where a tile exists, near max zoom');
  // ---- 2. 16 cities, every square blocked
  const names=R.META.cities.map(c=>c.name);ok(names.length===16,'16 cities: '+names.join(', '));
  for(const n of ['Ochreth','Hallowrime','Lanternmere','Skarrow'])ok(names.includes(n),n);
  ok(!R.META.cities.some(c=>/PROVISIONAL/i.test(c.name)),'no provisional city');
  const mines=new Set();for(let e=M.epochAt(Date.now());e<M.epochAt(Date.now())+3;e++)for(const n of M.field(e))for(const k of L.GEO.mineKeys(n.x,n.y))mines.add(k);
  let bad=0;for(const c of R.META.cities){ok(c.kind==='city'&&c.garrison===true,c.name+' is a garrison site');
    for(const [x,y] of c.cells){if(!R.isCity(x,y)||R.isOpen(x,y)||mines.has(x+','+y)||L.REGION_KEYS.some(h=>L.targetAllowed(h,L.cornerX(x),L.cornerY(y))))bad++;}}
  ok(bad===0,'every city square is a city square: no castle, teleport or mine ('+bad+' not)');
  // ---- 3. the lake city: Groll's squares over its lake (land in the zone mask) were open on live v1229
  const LAKE=[[118,290],[119,290],[118,291],[119,291],[127,289]];   // v1510: the same lake squares on the 600 grid (800-grid 157,387 159,387 158,388 159,388 170,386)
  for(const [x,y] of LAKE)ok(R.cityAt(x,y)==='Groll'&&!R.isOpen(x,y),'Groll lake square '+x+','+y+' is the city');
  // the server refuses a teleport onto it
  const free=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'realm-1231-')),db=path.join(dir,'db.json'),port=await free(),base='http://127.0.0.1:'+port;let child=null;
  const req=async(m,r,d,t)=>(await fetch(base+r,{method:m,headers:{...(t?{'x-token':t}:{}),...(d?{'content-type':'application/json'}:{})},body:d?JSON.stringify(d):undefined})).json();
  const start=async admin=>{child=spawn(process.execPath,['server.js'],{cwd:root,windowsHide:true,stdio:'ignore',env:{...process.env,PORT:String(port),DB_FILE:db,ADMIN_IDS:admin||'',NODE_ENV:'test',SIM_WORKERS:'0',DATABASE_URL:'',REG_PER_MIN:'50',REG_ACCOUNTS_PER_IP:'50'}});
    for (const _t0 = Date.now(); Date.now() - _t0 < 60000 && !(child && child.exitCode !== null); ){try{if((await fetch(base+'/health')).ok)return;}catch(e){}await new Promise(r=>setTimeout(r,100));}throw Error('no server');};   /* 11 Nov: a 60 s deadline, not an iteration count (was 300 tries) */
  const stop=async()=>{if(child){const c=child;child=null;c.kill();await new Promise(r=>setTimeout(r,700));}};
  try{
    await start();const a=await req('POST','/api/register',{name:'lakeTest',pass:'password1'});await stop();await start(a.profile.id);
    await req('POST','/api/admin/led-grant',{userId:a.profile.id,unlock:['vael'],heroKeys:['vael'],px:900000,gems:500},a.token);
    const st=await req('GET','/api/world/state',null,a.token);ok(st&&st.ok&&!st.locked,'the test castle is placed');
    const [x,y]=LAKE[0],r=await req('POST','/api/world/relocate',{kind:'targeted',x:L.cornerX(x),y:L.cornerY(y),requestId:'lake-1'},a.token);
    ok(r&&r.ok===false&&/city/.test(r.error||''),'the server refuses a teleport onto the lake city: '+JSON.stringify(r).slice(0,120));
  }finally{await stop();}
  console.log('test_realm_1231.js: '+pass+' checks passed');
})().catch(e=>{console.error('FAIL',e.message);process.exitCode=1;});
