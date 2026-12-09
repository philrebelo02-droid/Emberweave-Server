'use strict';
/* v1513 (Phil 9 Dec: "I think the credentials ones needs to be animated" / "So the gold dust floats aroind"): a guild mine that pays
   Diplomatic Credentials wears the special base art with a sparkle strip played on top. Node-only checks:
   - the strip config (CRED_MINE_FX) is one object, each strip on ONE line (src, frames, w, h, fps), and its art files exist at the stated size;
   - the CSS built from it plays every cell once per loop at the stated fps (12 f @ 10 fps now; a 24 f @ 12 fps take 2 is a one-line swap);
   - the server's guild mines carry a boolean cred, and the client's field check (world-mine-sync.js) now KEEPS it (it used to drop it,
     so a signed-in map never knew which mine paid credentials);
   - the map draws the special base + overlay only for credential mines; reduced motion and a hidden tab stop it;
   - every inline script of emberweave-heroes.html still parses. */
const fs=require('fs'), path=require('path'), vm=require('vm');
const ROOT=path.join(__dirname,'..');
const HTML=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
let pass=0, fail=0;
const ok=(c,msg,v)=>{ console.log((c?'  ok   ':'  FAIL ')+msg+(v!==undefined?'  ['+JSON.stringify(v)+']':'')); c?pass++:fail++; };

/* 1. the config block */
const blk=/\/\* CRED_MINE_FX:start[\s\S]*?\*\/\n?([\s\S]*?)\/\* CRED_MINE_FX:end \*\//.exec(HTML.replace(/\r\n/g,'\n'));
ok(!!blk,'the CRED_MINE_FX block is in emberweave-heroes.html');
const ctx={}; vm.createContext(ctx); vm.runInContext(blk[1]+';this.CRED_MINE_FX=CRED_MINE_FX;this.credMineFxCss=credMineFxCss;this.isCredMine=isCredMine;',ctx);
const FX=ctx.CRED_MINE_FX;
for(const k of ['map','hud']){ const s=FX[k];
  ok(s&&Number.isInteger(s.frames)&&s.frames>=2&&s.w>0&&s.h>0&&s.fps>0&&/\.(webp|png)\?v=/.test(s.src),k+' strip: frames, cell size, fps and a ?v= keyed src',s);
  const line=blk[1].split('\n').filter(l=>new RegExp('^\\s*'+k+':\\{').test(l));
  ok(line.length===1&&/src:/.test(line[0])&&/frames:\d+/.test(line[0])&&/w:\d+/.test(line[0])&&/h:\d+/.test(line[0])&&/fps:\d+/.test(line[0]),k+' strip is ONE line (swap a take = edit that line)'); }
ok(/\.(webp|png)\?v=/.test(FX.base)&&/\.(webp|png)\?v=/.test(FX.icon),'special base + HUD icon have ?v= keys',{base:FX.base,icon:FX.icon});

/* the art files exist and match the config (webp / png size read from the header) */
function imgSize(file){ const b=fs.readFileSync(file);
  if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){ const t=b.toString('ascii',12,16);
    if(t==='VP8X') return {w:1+b.readUIntLE(24,3),h:1+b.readUIntLE(27,3)};
    if(t==='VP8L'){ const v=b.readUInt32LE(21); return {w:1+(v&0x3fff),h:1+((v>>14)&0x3fff)}; }
    if(t==='VP8 ') return {w:b.readUInt16LE(26)&0x3fff,h:b.readUInt16LE(28)&0x3fff}; }
  if(b.readUInt32BE(0)===0x89504e47) return {w:b.readUInt32BE(16),h:b.readUInt32BE(20)};
  return null; }
const file=u=>path.join(ROOT,u.replace(/^\//,'').replace(/\?.*$/,''));
for(const [k,want] of [['base',{w:FX.map.w,h:FX.map.h}],['icon',{w:FX.hud.w,h:FX.hud.h}],['map',{w:FX.map.w*FX.map.frames,h:FX.map.h}],['hud',{w:FX.hud.w*FX.hud.frames,h:FX.hud.h}]]){
  const u=typeof FX[k]==='string'?FX[k]:FX[k].src, f=file(u), got=fs.existsSync(f)?imgSize(f):null;
  ok(!!got&&got.w===want.w&&got.h===want.h,k+' art exists at '+want.w+'x'+want.h,{file:path.relative(ROOT,f),got}); }

/* 2. the CSS built from the config */
const near=(a,b)=>Math.abs(a-b)<1e-3;
function parse(css,cls){ const m=new RegExp(`\\.cmFx\\.${cls}\\.on\\{animation:${cls}Run ([\\d.]+)s steps\\((\\d+),end\\) infinite\\}`).exec(css),
  bs=new RegExp(`\\.cmFx\\.${cls}\\{background-image:url\\("([^"]+)"\\);background-size:(\\d+)% 100%\\}`).exec(css),
  kf=new RegExp(`@keyframes ${cls}Run\\{from\\{background-position-x:0%\\}to\\{background-position-x:([\\d.]+)%\\}\\}`).exec(css);
  return m&&bs&&kf?{dur:+m[1],steps:+m[2],src:bs[1],size:+bs[2],end:+kf[1]}:null; }
function cellsShown(p){ /* the cell index each step lands on: offset = pos% * (box - strip) = -pos/100*(N-1) boxes */
  const out=[]; for(let k=0;k<p.steps;k++){ const pos=p.end*k/p.steps; out.push(pos/100*(p.size/100-1)); } return out; }
const css=ctx.credMineFxCss(FX);
for(const [cls,s] of [['cmFxMap',FX.map],['cmFxHud',FX.hud]]){ const p=parse(css,cls);
  ok(!!p&&p.src===s.src&&p.steps===s.frames&&near(p.dur,s.frames/s.fps)&&p.size===s.frames*100,cls+': '+s.frames+' steps over '+(s.frames/s.fps)+' s ('+s.fps+' fps), strip sized '+s.frames+' cells',p);
  const cells=p?cellsShown(p):[]; ok(cells.length===s.frames&&cells.every((c,i)=>near(c,i)),cls+': each step shows the next whole cell, 0..'+(s.frames-1)+' then loops',cells.map(c=>+c.toFixed(3))); }
ok(/#wzoneInner \.wnode\.mine \.cmFx\{width:var\(--wm-pc,11px\);height:calc\(var\(--wm-pc,11px\) \* 220 \/ 234\)\}/.test(css),'the map overlay covers the sprite\'s contained 234x220 box');
ok(/@media\(prefers-reduced-motion:reduce\)\{\.cmFx\.on\{animation:none\}\}/.test(css)&&/html\.cmFxPause \.cmFx\{animation-play-state:paused\}/.test(css),'reduced motion shows a still; a hidden tab pauses it');
/* take 2 (24 frames at 12 fps) is just a different line */
const T2={...FX,map:{src:'/x/guild-mine-cred-sparkle-24f-take2.webp?v=t2',frames:24,w:234,h:220,fps:12},hud:{src:'/x/hud-take2.webp?v=t2',frames:24,w:51,h:48,fps:12}};
const p2=parse(ctx.credMineFxCss(T2),'cmFxMap'), c2=p2?cellsShown(p2):[];
ok(!!p2&&p2.steps===24&&near(p2.dur,2)&&p2.size===2400&&c2.every((c,i)=>near(c,i)),'a 24-frame / 12 fps take 2 plays all 24 cells in 2 s with no other change',p2);

/* isCredMine */
ok(ctx.isCredMine({res:'all',cred:true})&&!ctx.isCredMine({res:'all',cred:false})&&!ctx.isCredMine({res:'all'})&&!ctx.isCredMine({res:'iron',cred:true})&&!ctx.isCredMine(null),'only a guild mine with cred:true counts as a credential mine');

/* 3. the credentials flag reaches the map */
const GB=require('../server/guild-buildings.js');
{ let seed=7; const rnd=()=>{ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; };
  const LOC=require('../server/world-location.js');
  const cells=LOC.REALM.zoneCells('crystor'); let out=null;
  for(let i=Math.floor(cells.length/3);i<cells.length&&!(out&&out.ok);i+=97){ const [cx,cy]=cells[i];
    const g={id:'tcred',level:4,buildings:{embassy:{x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy),level:1},quarry:{level:1}}};
    out=GB.openMines(g,new Set(),Date.now(),()=>100,rnd); }
  ok(out&&out.ok&&out.nodes.length>0&&out.nodes.every(n=>typeof n.cred==='boolean'),'server: every guild mine carries a boolean cred',out&&{n:out.nodes.length,cred:out.nodes.filter(n=>n.cred).length});
  const S=require('../assets/ui/world-mine-sync.js'), R=require('../world-realm.js'), G=R.GEO, EP=8*3600000, now=Date.now(), epoch=Math.floor(now/EP);
  const node={id:'mn'+epoch+'_0',res:'iron',level:1,gx:10,gy:10,x:G.mineX(10),y:G.mineY(10),region:'crystor'};
  const gm=(gx,cred)=>({id:'gm_tcred_x_'+gx,res:'all',guild:'tcred',level:4,gx,gy:20,x:G.mineX(gx),y:G.mineY(20),cred,total:300,left:300,until:now+3600000});
  const v=S.validate({ok:true,epoch,serverNow:now,epochEndsAt:(epoch+1)*EP,nodes:[node],guildMines:[gm(20,true),gm(22,false),gm(24,'yes')]});
  ok(v.guildMines.length===3&&v.guildMines[0].cred===true&&v.guildMines[1].cred===false&&v.guildMines[2].cred===false,'client field check keeps cred (true only for a real true)',v.guildMines.map(n=>n.cred));
  const sync=S.create({token:()=>'t',online:()=>true,fetchState:async()=>({ok:true,epoch,serverNow:now,epochEndsAt:(epoch+1)*EP,nodes:[node],guildMines:[gm(20,true)]}),clock:()=>0});
  sync.sync(true).then(st=>ok(st.nodes.some(n=>n.id==='gm_tcred_x_20'&&n.cred===true),'the map\'s mine list (field state) has the credential mine flagged')).then(rest); }

function rest(){
  /* 4. the map draw code */
  const src=HTML.replace(/\r\n/g,'\n');
  const dm=/function drawMines\(inner\)\{[\s\S]*?\n\/\/ mine info popup/.exec(src);
  ok(!!dm&&/const cred=isCredMine\(m\)/.test(dm[0])&&/cred\?CRED_MINE_FX\.base:\(MINE_IMGS\[m\.res\]\|\|null\)/.test(dm[0])&&/cred\?'<span class="cmFx cmFxMap" aria-hidden="true"><\/span>':''/.test(dm[0])&&/if\(cred\) credMineFxWatch\(inner,el\)/.test(dm[0]),
    'drawMines: credential mines get the special base + sparkle overlay, the others keep their art');
  ok(/<script src="\/assets\/ui\/world-mine-sync\.js\?v=mi8-1513"><\/script>/.test(src),'world-mine-sync.js has a new ?v= key');
  ok(/\[m\.id,m\.res,m\.level,m\.x,m\.y,m\.left,m\.total,mineIsActive\(m\.id\)\?1:0,m\.cred\?1:0\]/.test(src),'the mine field repaints when a mine\'s cred changes');

  /* 5. every inline script parses */
  const re=/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi; let m, n=0, bad=[];
  while((m=re.exec(HTML))){ const attrs=m[1]||''; if(/\bsrc=/.test(attrs)) continue; if(/type=["'](?!text\/javascript|module)[^"']+["']/.test(attrs)) continue;
    n++; try{ new vm.Script(m[2],{filename:'inline#'+n}); }catch(e){ if(/type=["']module["']/.test(attrs)&&/import|export/.test(e.message)) continue; bad.push('#'+n+': '+e.message); } }
  ok(n>0&&bad.length===0,'all '+n+' inline scripts parse',bad.slice(0,3));
  console.log('test_cred_mine_fx_1513: PASS: '+pass+'  FAIL: '+fail); process.exitCode=fail?1:0; }
