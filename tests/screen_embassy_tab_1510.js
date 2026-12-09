'use strict';
/* v1510 (Phil 8 Dec 2026: "fix ingame embassy tab to show everything we put in" / "Make it so the officers have to upgrade it in guild tabs
   embassy"): Guild Hall > Embassy tab with an Embassy at level 3, 3 guard teams (one yours, one on the way), build points and credentials part
   way to level 4, the 6 guild buildings and the Quarry. The leader sees the Upgrade button; full screen + phone, sharp shots (SHOT64). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const LOC=require('../server/world-location.js'), GB=require('../server/guild-buildings.js');
const TEST='screen_embassy_tab_1510.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const GID='g-screens-1510-embtab', GNAME='Emberguard';
const BLD={embassy:[0,0],technology:[-4,0],bloodbanner:[-2,0],infirmary:[2,0],quarry:[4,0],storehouse:[0,3]};
function hub(){ const cells=LOC.REALM.zoneCells('crystor');
  const at=(cx,cy)=>({x:LOC.GEO.xOf(cx),y:LOC.GEO.yOf(cy)}), good=(cx,cy)=>{ const p=at(cx,cy); return LOC.targetAllowed('crystor',p.x,p.y); };
  for(let i=Math.floor(cells.length/4);i<cells.length;i+=41){ const [cx,cy]=cells[i]; let all=true;
    for(let dy=-8;dy<=8&&all;dy++) for(let dx=-8;dx<=8&&all;dx++) if(!good(cx+dx,cy+dy)) all=false;
    if(all) return {cx,cy,at:(dx,dy)=>({...at(cx+dx,cy+dy),region:'crystor'})}; }
  throw Error('no open hub'); }

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  const HB=hub(), now=Date.now(), H1=3600000;
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], members=[H.UID];
    const g={id:GID,name:GNAME,tag:'EMB',leader:H.UID,members,level:6,xp:0,created:now-86400000,ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{},log:[],credentials:4200,exp:120000,
      research:{technology:{lv:{academy:1},help:{},run:{line:'march',to:1,startAt:now-3*H1,endsAt:now+5*H1+12*60000}},bloodbanner:{lv:{hp:1,armor:1},help:{}}}};   /* v1510 guild research */
    for(const [k,[dx,dy]] of Object.entries(BLD)){ const p=HB.at(dx,dy); GB.place(g,k,p.x,p.y,H.UID,now-9*86400000); }
    Object.assign(g.buildings.embassy,{level:3,build:455000,upAt:now-20*86400000});
    g.embassyGarrison=[];
    const guard=(u,id,power,arrived)=>{ u.worldCityMarches=(u.worldCityMarches||[]).concat([{id,kind:'embassy',gid:GID,heroIds:[],depart:now-2*H1,arriveAt:arrived?now-H1:now+40*60000,homeAt:now+1e12,resolved:false,
        target:{x:g.buildings.embassy.x,y:g.buildings.embassy.y}}]);
      g.embassyGarrison.push({marchId:id,uid:u.id,name:u.name,heroIds:[],power,arriveAt:arrived?now-H1:now+40*60000,lastAt:now-H1}); };
    [['Ironbloods',186000,true],['Moonhunter',142500,false]].forEach(([nm,pw,arr],i)=>{ const id='screens-1510-e'+i, u=JSON.parse(JSON.stringify(me));
      Object.assign(u,{id,name:nm,created:now-5000,guildId:GID,worldLocation:HB.at(3+i,-4),worldCityMarches:[]}); db.users[id]=u; db.byName[nm.toLowerCase()]=id; members.push(id); guard(u,'gm'+i,pw,arr); });
    me.guildId=GID; me.worldLocation=HB.at(0,-5); guard(me,'gmme',214300,true);
    { /* v1510: a guard team on the Infirmary + build points on two small buildings (each small building levels up like the Embassy) */
      const iu=db.users['screens-1510-e0'], inf=g.buildings.infirmary; g.buildings.infirmary.build=42000; g.buildings.storehouse.build=8500;
      iu.worldCityMarches.push({id:'gminf',kind:'embassy',bkind:'infirmary',gid:GID,heroIds:[],depart:now-3*H1,arriveAt:now-2*H1,homeAt:now+1e12,resolved:false,target:{x:inf.x,y:inf.y}});
      g.bldGarrison={infirmary:[{marchId:'gminf',uid:iu.id,name:iu.name,heroIds:[],power:158000,arriveAt:now-2*H1,lastAt:now-2*H1}]}; }
    db.guilds={[GID]:g}; fs.writeFileSync(file,JSON.stringify(db));
    C.ok(g.embassyGarrison.length===3,'setup: '+GNAME+' guild Lv6, Embassy Lv3 with 3 guard teams, 5 small buildings'); }
  const s=await H.server(file); let pg=null;
  try{
    for(const k of ['full','phone']){ const S=H.SIZES[k];
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,dpr:2});
      await H.prep(pg);
      await pg.evaluate(async()=>{ if(typeof guildFetch==='function') await guildFetch(); guildTab='embassy'; show('guild'); });
      await pg.waitForFunction(()=>!!document.getElementById('gbGuard'),null,{timeout:30000}).catch(()=>{});
      await pg.waitForFunction(()=>[...document.querySelectorAll('#gTabBody img')].every(i=>i.complete),null,{timeout:20000}).catch(()=>{});
      await H.wait(1200);
      const v=await pg.evaluate(()=>{ const b=document.getElementById('gTabBody'), tx=b?b.innerText:'';
        return {tx, guard:!!document.getElementById('gbGuard'), up:((document.getElementById('gbUpgrade')||{}).title||'')+' '+((document.getElementById('gbUpgrade')||{}).textContent||''), recall:document.querySelectorAll('[data-gbrecall]').length,
          art:[...b.querySelectorAll('img')].map(i=>(i.getAttribute('src')||'').replace(/^.*\//,'')),
          btnMax:Math.max(0,...[...b.querySelectorAll('button')].map(x=>x.getBoundingClientRect().width/b.getBoundingClientRect().width)) }; });
      C.ok(/Embassy · Lv 3/.test(v.tx)&&/Guild area 20 squares/.test(v.tx)&&/3\/10/.test(v.tx),S.tag+' the tab shows Embassy Lv 3, guild area 20 squares, guards 3/10',v.tx.slice(0,300));
      C.ok(v.art.includes('embassy_lv3.png'),S.tag+' the Embassy picture is its level-3 look',v.art);
      C.ok(/Ironbloods/.test(v.tx)&&/on the way/.test(v.tx)&&v.recall===1,S.tag+' the guard teams are listed (power, +/h, on the way); you can recall your own',{recall:v.recall});
      C.ok(/Build points/.test(v.tx)&&/700k/.test(v.tx)&&/Credentials/.test(v.tx)&&/1,600/.test(v.tx),S.tag+' build points and credentials toward level 4 (700k / 1,600)');
      C.ok(/Needs more build points/.test(v.up)&&v.btnMax<=0.6,S.tag+' the leader sees the Upgrade button, saying why it is not ready; no button is stretched across the tab (Phil 8 Dec)',{up:v.up,btnMax:v.btnMax});
      C.ok(['Technology','Bloodbanner','Infirmary','Quarry','Storehouse'].every(n=>v.tx.includes(n))&&/Quarry · mining \+4%/.test(v.tx)&&!/Guild level perks|Miner’s Charter|War Spoils/.test(v.tx),S.tag+' the 6 guild buildings, the Quarry block are there; the old guild level perks are gone (Phil 8 Dec)');
      await shot(pg,S.tag+' Embassy tab top',{quality:92,scale:'device'});
      await pg.evaluate(()=>{ const h=[...document.querySelectorAll('#gTabBody .panel')].find(p=>/Guild buildings/.test(p.innerText)); if(h) h.scrollIntoView({block:'start'}); });
      await H.wait(800);
      await shot(pg,S.tag+' Embassy tab buildings',{quality:92,scale:'device'});
      // v1510 (Phil 8 Dec: "Under embassy make sure to have tabs for each of the small buildings")
      const subs=await pg.evaluate(()=>[...document.querySelectorAll('[data-gbsub]')].map(b=>b.dataset.gbsub));
      C.ok(['embassy','technology','bloodbanner','infirmary','quarry','storehouse'].every(k=>subs.includes(k)),S.tag+' Embassy has a tab for each small building',subs);
      for(const k of ['technology','bloodbanner','infirmary','quarry','storehouse']){
        await pg.evaluate(k=>{ document.querySelector('[data-gbsub="'+k+'"]').click(); },k); await H.wait(600);
        await pg.evaluate(()=>{ const b=document.getElementById('gTabBody'); if(b) b.scrollTop=0; const t=document.querySelector('[data-gbsub]'); if(t) t.scrollIntoView({block:'start'}); });
        const pv=await pg.evaluate(()=>{ const b=document.getElementById('gTabBody'); return {tx:b.innerText, btnMax:Math.max(0,...[...b.querySelectorAll('button:not([data-gbsub])')].map(x=>x.getBoundingClientRect().width/b.getBoundingClientRect().width))}; });
        const guards=/Guards \d+\/\d+/.test(pv.tx)&&/Next: Lv 2/.test(pv.tx)&&/levels up once the Embassy reaches level 2|Levels up by itself when the bar is full/.test(pv.tx)&&!/Upgrade/.test(pv.tx)&&/Send a team/.test(pv.tx);   /* v1510: every small building has guards + its upgrade */
        C.ok(guards&&(k==='quarry'?/Quarry · Lv 1/.test(pv.tx)&&/mining \+4%/.test(pv.tx)&&/mine 4% faster/.test(pv.tx)
          :k==='infirmary'?/Infirmary · Lv 1/.test(pv.tx)&&/heal 3% of their max HP an hour/.test(pv.tx)&&/Only teams at full health/.test(pv.tx)&&/Ironbloods/.test(pv.tx)&&/Guards 1\/8/.test(pv.tx)
          :k==='storehouse'?/Storehouse · Lv 1/.test(pv.tx)&&/3% of each mineral and 1.5% of Tears of Blood are safe from plunder/.test(pv.tx)&&/Guards 0\/8/.test(pv.tx)
          :k==='technology'?/Technology · Lv 1/.test(pv.tx)&&/Researching: March Speed Lv 1/.test(pv.tx)&&/Academy Speed -2%/.test(pv.tx)&&/Guild points: \d+k/.test(pv.tx)&&/Help/.test(pv.tx)
          :/Bloodbanner · Lv 1/.test(pv.tx)&&/Health \+1\.5%/.test(pv.tx)&&/Attack Damage \+0%/.test(pv.tx)&&/No research running/.test(pv.tx)&&/Start/.test(pv.tx))
          &&!/coming update/.test(pv.tx)&&pv.btnMax<=0.6,S.tag+' the '+k+' tab shows that building, what it does and its button',pv.tx.slice(0,240));
        await shot(pg,S.tag+' Embassy tab - '+k,{quality:92,scale:'device'}); }
      await pg.evaluate(()=>{ document.querySelector('[data-gbsub="embassy"]').click(); });
      // World Map "Embassy" button (Phil 8 Dec: "it only appears for officers. They click this and it gives them a pop out if they wanna move a building")
      await H.openBuilding(pg,'wall',S.touch); await H.wait(500);
      await (S.touch?pg.tap('#wall>[data-nav="world"]',{timeout:10000}):pg.click('#wall>[data-nav="world"]',{timeout:10000}));
      await pg.waitForFunction(()=>state==='world'&&document.getElementById('mapEmbassy'),null,{timeout:60000}); await H.wait(1500);
      const btn=await pg.evaluate(()=>{ const b=document.getElementById('mapEmbassy'), r=b.getBoundingClientRect(); return {hidden:b.hidden, w:Math.round(r.width), h:Math.round(r.height)}; });
      C.ok(!btn.hidden&&btn.w>0&&btn.h>0,S.tag+' the leader sees the Embassy button on the World Map',btn);
      await pg.evaluate(()=>document.getElementById('mapEmbassy').click()); await H.wait(900);
      const pop=await pg.evaluate(()=>{ const o=document.getElementById('wmEmbassy'); return o?{rows:o.querySelectorAll('[data-gbmk]').length, tx:o.innerText}:null; });
      C.ok(pop&&pop.rows===6&&/Embassy · Lv 3/.test(pop.tx)&&/Move/.test(pop.tx),S.tag+' it pops out the 6 guild buildings with Move',pop);
      await shot(pg,S.tag+' World Map Embassy pop-out',{quality:92,scale:'device'});
      await pg.evaluate(()=>{ const o=document.querySelector('#wmEmbassy [data-gbmk="quarry"]'); o.click(); }); await H.wait(600);
      C.ok(await pg.evaluate(()=>_gbPlaceKind==='quarry'&&!document.getElementById('wmEmbassy')),S.tag+' Move starts placing that building on the map');
      await pg.evaluate(()=>{ _gbPlaceKind=null; GS.guild=Object.assign({},GS.guild,{youLeader:false,myRankId:'member'}); renderWorldMap(true); }); await H.wait(1200);
      C.ok(await pg.evaluate(()=>{ const b=document.getElementById('mapEmbassy'); return !b||b.hidden&&b.getBoundingClientRect().width===0; }),S.tag+' a plain member does not see the Embassy button');
      C.ok(pg._errs.length===0,S.tag+' no page errors',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'the test ran to the end',String(e&&e.stack||e).slice(0,600)); try{ if(pg) await shot(pg,'error'); }catch(_){} }
  finally{ if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); }
  C.done();
})();
