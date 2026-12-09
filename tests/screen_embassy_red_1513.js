'use strict';
/* v1513 Embassy attacks (Phil 9 Dec 2026: "The temporary damage is displayed as red. Red health on the building bar is built back 3x as fast" /
   "we also need to make art for each embassy on fire. While its damaged"): Guild Hall > Embassy tab of an Embassy Lv3 with red damage - the build
   bar has its red part, the red line says how fast the guards repair it, the Upgrade waits ("Repair the red damage first"), the picture is the
   burning level-3 art with its fire strip; then the Embassy card (bar with red; no Attack - v1513 Phil 12:3x). Full screen + phone.
   Prints SHOT64 lines (the Embassy tab one also as PNG: embassy-red-damage-1513.png). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_embassy_red_1513.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const GID='g-screens-1513-red', GNAME='Emberguard';
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-6;dy<=6&&all;dy++) for(let dx=-6;dx<=6&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), now=Date.now(), H1=3600000, RED=120000;
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID];
    const g={id:GID,name:GNAME,tag:'EMB',leader:H.UID,members:[H.UID],level:6,xp:0,created:now-86400000,ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[],credentials:4200,exp:0};
    const p=HB.at(0,0); GB.place(g,'embassy',p.x,p.y,H.UID,now-9*86400000);
    Object.assign(g.buildings.embassy,{level:3,build:455000,red:RED,upAt:now-20*86400000});
    me.guildId=GID; me.worldLocation=HB.at(0,-5);
    me.worldCityMarches=[{id:'gmme',kind:'embassy',gid:GID,heroIds:[],depart:now-2*H1,arriveAt:now-H1,homeAt:now+1e12,resolved:false,target:{x:p.x,y:p.y}}];
    g.embassyGarrison=[{marchId:'gmme',uid:H.UID,name:me.name,heroIds:[],power:214300,arriveAt:now-H1,lastAt:now}];
    db.guilds={[GID]:g}; fs.writeFileSync(file,JSON.stringify(db));
    C.ok(true,'setup: '+GNAME+' guild Lv6, Embassy Lv3 with '+RED+' red damage, 1 guard team'); }
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); guildTab='embassy'; show('guild'); });
      await pg.waitForFunction(()=>!!document.querySelector('#gTabBody .gbRed'),null,{timeout:30000}).catch(()=>{});
      await pg.waitForFunction(()=>[...document.querySelectorAll('#gTabBody img')].every(i=>i.complete),null,{timeout:20000}).catch(()=>{});
      await H.wait(1500);
      const v=await pg.evaluate(()=>{ const b=document.getElementById('gTabBody'), tx=b?b.innerText:'', red=b.querySelector('.gbRed'), bar=b.querySelector('.gbRedBar');
        const img=[...b.querySelectorAll('img')].find(i=>/embassy_lv3/.test(i.getAttribute('src')||''));
        const strip=b.querySelector('.gbFireStrip'), cs=strip?getComputedStyle(strip):null;
        return {tx, redW:red&&bar?red.getBoundingClientRect().width/bar.getBoundingClientRect().width:0, redCol:red?getComputedStyle(red).backgroundImage:'',
          img:img?{src:img.getAttribute('src'),nw:img.naturalWidth,fb:!!img.dataset.fb}:null, strip:cs?{bg:cs.backgroundImage,anim:cs.animationName}:null,
          up:((document.getElementById('gbUpgrade')||{}).title||'')+' '+((document.getElementById('gbUpgrade')||{}).disabled?'disabled':'') }; });
      C.ok(v.redW>0.1&&v.redW<0.25&&/255, 75, 75|ff4b4b/i.test(v.redCol),S.tag+' the build bar has a red part (120k of the 700k bar from its top end)',{w:v.redW,col:v.redCol});
      C.ok(/Red damage 120k/.test(v.tx)&&/3x build speed/.test(v.tx),S.tag+' the red line says the damage and how fast the guards repair it',v.tx.slice(0,400));
      C.ok(/Repair the red damage first/.test(v.tx)&&/disabled/.test(v.up),S.tag+' the Upgrade waits for the repair',v.up);
      C.ok(v.img&&/embassy_lv3_burning\.png$/.test(v.img.src)&&v.img.nw===256&&!v.img.fb,S.tag+' the picture is the burning level-3 Embassy art',v.img);
      C.ok(v.strip&&/embassy_fire_overlay_12f_lv1-3\.png/.test(v.strip.bg)&&v.strip.anim==='gbFireStep',S.tag+' the fire strip (lv1-3) plays over it',v.strip);
      const head=await pg.evaluate(()=>{ const b=document.getElementById('gTabBody'); const r=b.getBoundingClientRect(); return {x:Math.max(0,r.left),y:Math.max(0,r.top),width:Math.min(r.width,innerWidth),height:Math.min(r.height,innerHeight-Math.max(0,r.top))}; });
      const png=await pg.screenshot({type:'png',clip:head,scale:'device',timeout:30000});
      console.log('SHOT64 '+TEST.replace(/\.js$/,'')+'/'+S.tag+'-embassy-red-damage-1513.png '+png.toString('base64'));
      await shot(pg,S.tag+' Embassy tab with red damage',{quality:92,scale:'device'});
      // the World Map card of an enemy Embassy
      await pg.evaluate(()=>openEmbassyCard({gid:'g-enemy',guild:'Ashfang',kind:'embassy',x:50,y:50,level:5,build:300000,bar:2460000,red:400000,guards:3,cap:12})); await H.wait(1200);
      const c=await pg.evaluate(()=>{ const o=document.getElementById('wmEmbCard'); if(!o) return null; const red=o.querySelector('.gbRed'), bar=o.querySelector('.gbRedBar');
        return {tx:o.innerText, redW:red&&bar?red.getBoundingClientRect().width/bar.getBoundingClientRect().width:0, attack:!!o.querySelector('#ecAttack'), img:(o.querySelector('img[src*="embassy_lv"]')||{}).getAttribute?.('src')}; });
      C.ok(c&&/Ashfang/.test(c.tx)&&/Guards 3\/12/.test(c.tx)&&c.redW>0.1&&/Red damage 400k/.test(c.tx)&&!c.attack&&/embassy_lv5_burning/.test(c.img||''),S.tag+' the Embassy card: guild, guards, the bar with its red, the burning art - no Attack (v1513 Phil 12:3x: attacks start from the map choice)',c);
      await shot(pg,S.tag+' World Map Embassy card',{quality:92,scale:'device'});
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
