'use strict';
/* v1527 GUILD DUEL + roster last online + a guild tab row that fits (Phil 12 Dec 2026). In the real page on a temp server, phone 844x390
   (touch) and full screen 1920x1080, plus German on the phone (long words):
   - the tab row: Duel is the far right tab; the row never runs off the screen (it scrolls, with the arrow + fade on the side that has more),
     the open tab is always in view, every tab's words fit;
   - the roster: a last-online label right of the member type (Now / 1 hour / 1 week ...), inside the row;
   - the Duel tab: every other member with their duel-line power (no line = "No duel line yet"); a name opens their whole line with the Duel
     button on its right; your own duel line at the bottom with Set / Edit;
   - a hero of their line opens the REAL hero panel, view only: their hero, no edit control shown, taps on controls stopped, nothing saved;
     closing it puts your own state back;
   - Set duel line: the squad screen (no battle button), a pick is saved on the server;
   - Duel: pick attackers, the fight runs and ends with the friendly result (no rewards); Reports lists it.
   Shots (SHOT64 lines): tabs, roster, list, line popped out, view-only hero, your line, line builder, fight result, reports, German. */
const fs=require('fs'), crypto=require('crypto');
const ASH_TOK='screens-1527-ashwyn-token';
const H=require('./helpers/screens-lockdown.js');
const TEST='screen_guild_duel_1527.js', C=H.checker(TEST), shot=H.shooter(TEST);
const HEROES={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60};
const GID='g-screens-1527-duel', NOW=Date.now(), HOUR=3600000;
const MATES=[['Ashwyn',['vael','aureth','sylthaine','vireo','brannus'],NOW-60000],['Brightmoor',['aureth','vireo'],NOW-3*HOUR],
             ['Cindrel',null,NOW-26*HOUR],['Dunhallow-Longname',['sylthaine'],NOW-9*24*HOUR]];
const press=(pg,S,sel)=>S.touch?pg.tap(sel,{timeout:10000}):pg.click(sel,{timeout:10000});
async function openGuild(pg,S,tab){ await H.openBuilding(pg,'guild',S.touch);
  await pg.waitForFunction(()=>state==='guild'&&document.querySelector('#guildBody .gTabStrip'),null,{timeout:30000}).catch(()=>{});
  await H.wait(800); await H.prep(pg);
  if(tab){ await pg.evaluate(t=>{ const b=document.querySelector('#guildBody [data-gt="'+t+'"]'); if(b) b.scrollIntoView({inline:'center',block:'nearest'}); },tab);
    await press(pg,S,'#guildBody [data-gt="'+tab+'"]').catch(async()=>{ await pg.evaluate(t=>document.querySelector('#guildBody [data-gt="'+t+'"]').click(),tab); });
    await H.wait(1200); } }
const tabRow=pg=>pg.evaluate(()=>{ const w=document.querySelector('#guildBody .gTabWrap'), s=w&&w.querySelector('.gTabStrip'), v=SL.V(); if(!s) return null;
  const tabs=[...s.querySelectorAll('.gTab')], on=s.querySelector('.gTab.on'), r=SL.R(s), ro=on&&SL.R(on), last=tabs[tabs.length-1];
  const lbl=tabs.map(t=>{ const l=t.querySelector('.gLbl')||t; return l.scrollWidth>l.clientWidth+1?(t.dataset.gt+':'+l.scrollWidth+'>'+l.clientWidth):null; }).filter(Boolean);
  return {n:tabs.length,last:last&&last.dataset.gt,over:s.scrollWidth>s.clientWidth+1,sw:s.scrollWidth,cw:s.clientWidth,inScreen:r.x>=-1&&r.r<=v.width+1,
    onIn:!!ro&&ro.x>=r.x-1&&ro.r<=r.r+1,canL:w.classList.contains('canL'),canR:w.classList.contains('canR'),edgeR:SL.vis(w.querySelector('.gTabEdge.r')),edgeL:SL.vis(w.querySelector('.gTabEdge.l')),lbl,
    pageX:document.scrollingElement.scrollWidth<=document.scrollingElement.clientWidth+1}; });

(async()=>{
  const {file}=H.seedDB(HEROES,u=>{ u.led.gold=100000; });
  { const db=JSON.parse(fs.readFileSync(file,'utf8')), me=db.users[H.UID], mem=[H.UID];
    MATES.forEach(([nm,line,seen],i)=>{ const id='screens-1527-m'+i, u=JSON.parse(JSON.stringify(me)); Object.assign(u,{id,name:nm,created:NOW-5000,guildId:GID,lastSeen:seen});
      if(line) u.duelLine=line; else delete u.duelLine;
      if(i===0) u.gear={revision:1,fragments:{},subs:{},seq:4,active:{},items:{w1:{d:'H61E01',temper:3,prog:0,dustSpent:0,bound:true,createdAt:NOW},w2:{d:'E12',temper:1,prog:0,dustSpent:0,bound:true,createdAt:NOW},w3:{d:'E18',temper:0,prog:0,dustSpent:0,bound:true,createdAt:NOW}},equipped:{aureth:{Weapon:'w1',Helm:'w2',Boots:'w3'}}}; db.users[id]=u; db.byName[nm.toLowerCase()]=id; mem.push(id); });
    me.guildId=GID; me.duelLine=['vael','aureth','sylthaine']; db.tokens=db.tokens||{}; db.tokens[crypto.createHash('sha256').update(ASH_TOK).digest('hex')]={id:'screens-1527-m0',iat:NOW,exp:NOW+30*86400000};
    db.guilds={[GID]:{id:GID,name:'Emberguard',tag:'EMB',leader:H.UID,members:mem,level:5,xp:0,created:NOW-86400000,banner:{shape:1,emblem:2,color:3},
      ranks:[{id:'officer',name:'Officer',perms:[]},{id:'member',name:'Member',perms:[]}],memberRank:{[mem[1]]:'officer'},log:[]}};
    fs.writeFileSync(file,JSON.stringify(db)); }
  const s=await H.server(file); let pg=null;
  const ash=async(p,body)=>{ const r=await fetch(s.base+p,{method:body?'POST':'GET',headers:{'content-type':'application/json','x-token':ASH_TOK},body:body?JSON.stringify(body):undefined}); let j=null; try{ j=await r.json(); }catch(_){} return {status:r.status,body:j||{}}; };
  const until=async(fn,ms)=>{ for(const t0=Date.now();Date.now()-t0<ms;){ try{ if(fn()) return true; }catch(_){} await H.wait(200); } return false; };
  try{
    for(const [k,lang,cmpOnly] of [['phone','en'],['full','en'],['phone','de'],['popout','en',1],['desktop','en',1]]){ const S=H.SIZES[k], tag=S.tag+(lang!=='en'?' '+lang:''), nm=k+(lang!=='en'?'-'+lang:'');
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,lang,dpr:k==='phone'?2:1}); await H.prep(pg);
      if(!cmpOnly){   /* the desktop pop-out window (960x540) and desktop (1280x720): only the hero window check */
      /* ---- Ashwyn duels your line (server): no notice, only the red dot on the Duel tab + Reports ---- */
      { const ad=await ash('/api/guild/duel/fight',{id:H.UID,team:['vael','aureth','sylthaine']});
        C.ok(ad.status===200&&ad.body.ok,tag+': a guild mate duels your line',ad.body.error); }
      /* ---- roster (chat tab): last online right of the member type ---- */
      await openGuild(pg,S,'chat');
      C.ok(await pg.evaluate(()=>!!document.querySelector('#guildBody .gTab[data-gt="duel"] > .gdlDot')),tag+': the red dot shows on the Duel tab (someone dueled your line)');
      { const on=await pg.evaluate(()=>[...document.querySelectorAll('#gRoster .gmem')].map(r=>({on:!!r.querySelector('.dot.on'),seen:SL.txt(r.querySelector('.gSeen')),green:!!r.querySelector('.gSeenNow')})));
        const NOWT=await pg.evaluate(()=>t('seen.now'));
        C.ok(on.every(r=>r.on?(r.seen===NOWT&&r.green):(r.seen!==NOWT&&!r.green)),tag+': online = exactly "'+NOWT+'" (green), offline never says it',on); }
      const ro=await pg.evaluate(()=>[...document.querySelectorAll('#gRoster .gmem')].map(r=>{ const sp=r.querySelector('.gSeen'), rr=SL.R(r), sr=sp&&SL.R(sp), rk=r.querySelector('.gr-rk')||r.children[2];
        return {name:SL.txt(r.querySelector('.mn')),seen:sp?SL.txt(sp):null,inRow:!!sr&&sr.x>=rr.x-1&&sr.r<=rr.r+1,right:!!sr&&!!rk&&sr.r>=SL.R(r.querySelector('.mn')).r&&sr.y>=SL.R(rk).y-1,nameW:(()=>{ const n=r.querySelector('.mn'); return n.scrollWidth<=n.clientWidth+1; })(),whole:!!sp&&sp.scrollWidth<=sp.clientWidth+1&&(!r.parentElement||sr.r<=SL.R(r.parentElement).r+1)}; }));
      C.ok(ro.length===5&&ro.every(r=>r.seen&&r.inRow&&r.right&&r.whole),tag+': every roster row shows last online with the member type, right of the name, whole, inside the row',ro);
      C.ok(ro.filter(r=>r.name!=='Dunhallow-Longname').every(r=>r.nameW),tag+': ordinary names show in full',ro.map(r=>r.name+':'+r.nameW));
      if(lang==='en'){ const by=n=>(ro.find(r=>r.name===n)||{}).seen;
        C.ok(by('Screen Check')==='Now'&&by('Ashwyn')==='Now'&&by('Brightmoor')==='3 hours'&&by('Cindrel')==='1 day'&&by('Dunhallow-Longname')==='1 week',tag+': Now / 3 hours / 1 day / 1 week',ro.map(r=>r.seen)); }
      await shot(pg,nm+'-roster-last-online');
      /* ---- the tab row ---- */
      let tr=await tabRow(pg);
      C.ok(tr&&tr.last==='duel',tag+': Duel is the far right tab',tr&&tr.last);
      C.ok(tr&&tr.inScreen&&tr.pageX,tag+': the tab row stays inside the screen (it scrolls, the page never does)',tr);
      C.ok(tr&&(!tr.over||(tr.canR&&tr.edgeR)),tag+': more tabs to the right = the arrow + fade shows on the right',tr&&{over:tr.over,canR:tr.canR,edgeR:tr.edgeR});
      C.ok(tr&&!tr.lbl.length,tag+': every tab\'s words fit',tr&&tr.lbl);
      await shot(pg,nm+'-tab-row-start',{clip:await pg.evaluate(()=>{ const r=document.querySelector('#guildBody .gTabWrap').getBoundingClientRect(); return {x:0,y:Math.max(0,r.top-40),width:innerWidth,height:Math.min(innerHeight-Math.max(0,r.top-40),r.height+120)}; })});
      /* ---- Duel tab ---- */
      await openGuild(pg,S,'duel');
      tr=await tabRow(pg);
      C.ok(tr&&tr.onIn,tag+': the open Duel tab is scrolled into view',tr);
      C.ok(tr&&(!tr.over||(tr.canL&&tr.edgeL)),tag+': scrolled = the arrow + fade shows on the left',tr&&{over:tr.over,canL:tr.canL});
      await pg.waitForFunction(()=>document.querySelectorAll('#gTabBody .gdlRow').length>=4,null,{timeout:20000}).catch(()=>{});
      const li=await pg.evaluate(()=>{ const rows=[...document.querySelectorAll('#gTabBody .gdlRow')]; return rows.map(r=>({n:SL.txt(r.querySelector('.gdlNm')),p:SL.txt(r.querySelector('.gdlPow')),none:r.querySelector('.gdlPow').classList.contains('none'),fit:r.scrollWidth<=r.clientWidth+1})); });
      C.ok(li.length===4,tag+': every other member is listed',li.map(x=>x.n));
      C.ok(li.length&&li[0].n==='Ashwyn'&&!li[0].none&&/\d/.test(li[0].p),tag+': a member\'s duel-line power next to the name (strongest first)',li[0]);
      C.ok(li.some(x=>x.n==='Cindrel'&&x.none),tag+': a member without a line shows "no duel line yet"',li.find(x=>x.n==='Cindrel'));
      C.ok(li.every(x=>x.fit),tag+': every row fits its words');
      C.ok(await pg.evaluate(()=>!document.querySelector('#gTabBody .gSeen')),tag+': the Duel list shows no last online (that is on the roster)');
      { const dd=await pg.evaluate(()=>({tab:!!document.querySelector('#guildBody .gTab[data-gt="duel"] > .gdlDot'),rep:!!document.querySelector('#gdlRep > .gdlDot')}));
        C.ok(dd.tab&&dd.rep,tag+': the red dot shows on the Duel tab and on Reports',dd); }
      const art=await H.imgsUnder(pg,'#gTabBody'); C.ok(art.n>0&&!art.bad.length,tag+': every icon loads',art);
      await shot(pg,nm+'-duel-list');
      // pop out a line
      await press(pg,S,'#gTabBody .gdlRow[data-dm="screens-1527-m0"]'); await pg.waitForFunction(()=>document.querySelectorAll('#gTabBody .gdlPop .gdlHero').length>=5,null,{timeout:15000}).catch(()=>{});
      const po=await pg.evaluate(()=>{ const p=document.querySelector('#gTabBody .gdlPop'); if(!p) return null; const hs=[...p.querySelectorAll('.gdlHero')], f=p.querySelector('.gdlFight');
        if(f) f.scrollIntoView({block:'nearest'}); const fr=f&&SL.R(f), lh=hs.length&&SL.R(hs[hs.length-1]);
        return {heroes:hs.length,fight:!!f&&SL.vis(f)&&SL.inView(f),right:!!fr&&!!lh&&(fr.x>=lh.r-1||innerWidth<=520),front:!!f&&SL.front(f),txt:f?SL.txt(f):'',fit:!!f&&f.scrollWidth<=f.clientWidth+1}; });
      C.ok(po&&po.heroes===5,tag+': the member\'s whole line pops out (5 heroes)',po);
      C.ok(po&&po.fight&&po.right&&po.front&&po.fit,tag+': the Duel button sits on the right of the line, in view, tappable, words fit',po);
      await shot(pg,nm+'-duel-line-popped');
      /* ---- view-only hero panel ---- */
      const mine0=await pg.evaluate(()=>({u:Object.keys(G.unlocked||{}).sort().join(),x:JSON.stringify(G.heroXP),save:localStorage.getItem('emberweave_save_v08')}));
      await press(pg,S,'#gTabBody .gdlPop .gdlHero[data-dh="aureth"]');
      await pg.waitForFunction(()=>HVO.on&&document.querySelector('#heroDetail.hvo #heroDetailBody .hd-wrap'),null,{timeout:20000}).catch(()=>{});
      await H.wait(1200);
      const hv=await pg.evaluate(()=>{ const hd=document.getElementById('heroDetail'), vis=s=>[...hd.querySelectorAll(s)].filter(SL.vis).length;
        return {on:HVO.on,key:detailHero,bar:SL.txt(hd.querySelector('.hvoBar')),back:vis('.backbtn'),nav:vis('.hero-nav'),potions:vis('[data-xp-potion]'),btns:[...hd.querySelectorAll('.hd-tabcontent .btn')].filter(SL.vis).map(b=>b.id||SL.txt(b)).slice(0,6),
          tabs:vis('.hd-tab'),owned:Object.keys(G.unlocked).join()}; });
      C.ok(hv.on&&hv.key==='aureth'&&hv.owned==='aureth',tag+': the hero panel opens on their hero',hv);
      C.ok(/Ashwyn/.test(hv.bar),tag+': a "view only" banner names the owner',hv.bar);
      C.ok(hv.back===0&&hv.nav===0&&hv.potions===0&&hv.btns.length===0,tag+': no edit control is shown (back, hero arrows, potions, upgrade buttons)',hv);
      C.ok(hv.tabs>=3,tag+': every tab of the panel is there to look at',hv.tabs);
      await shot(pg,nm+'-view-only-hero');
      // walk the tabs; a control fired from code is stopped; nothing saved
      const walk=await pg.evaluate(async()=>{ const out=[]; for(const t of [...document.querySelectorAll('#heroDetail .hd-tab')]){ t.click(); await new Promise(r=>setTimeout(r,700)); out.push((t.dataset.tab||SL.txt(t)).slice(0,14)+':'+(HVO.on?'on':'off')); }
        const b=document.createElement('button'); b.className='btn'; let ran=false; b.onclick=()=>{ ran=true; }; document.querySelector('#heroDetailBody').appendChild(b); b.click(); b.remove();
        return {out,stopped:!ran,on:HVO.on}; });
      C.ok(walk.on&&walk.stopped,tag+': tabs open, any control tapped in the view-only panel is stopped',walk);
      /* Phil 12 Dec: "There should be zero options for upgrading anything, it's strictly read only." Every tab (and a talent's card, a worn
         item's card) is scanned for any visible control or upgrade / build / learn / equip text, by element and by this language's label. */
      const scan=await pg.evaluate(async()=>{
        const KEYS=['common.upgrade','gear.build_this','gear.build_tree','gear.equip','gear.quick_build','gear.raise_in_forge','gear.ready_build','gear.set_active','gear.tap_to_make','gear.tap_to_open','gear.bound_to',
          'hero.ascend_to','hero.confirm_star_up','hero.quick_build','hero.quick_slot','hero.level_with_potions','hero.ready_to_build','hero.refine_cost','hero.reach_5_stars','hero.star_up','hero.tap_stars','hero.tap_to_open','hero.glyphs_sign_in',
          'talent.hint_dbl','talent.learn','talent.pick_one','talent.reset','talent.reset_yes','talent.tap_hint','temple.auto_pray'];
        const labels=KEYS.map(k=>{ const raw=(LANG.dict&&LANG.dict[k])||(typeof EW_LANG_EN!=='undefined'&&EW_LANG_EN[k])||''; const parts=raw.split(/\{[^}]*\}/).map(x=>x.trim()).filter(Boolean).sort((a,b)=>b.length-a.length); return [k,parts[0]||'']; }).filter(([k,l])=>l.length>=3);
        const OKSEL='.hd-tab,.tl-cell,[data-tl-tree],#loreBtn,.popoutClose,[onclick^="gearSlotSelect"],.hvoBar';
        const CTL='button,a[href],input,select,textarea,[onclick],[role=button],[data-skillup],[data-xp-potion],[data-tut-glyph-build],.hupDot';
        const roots=()=>[document.getElementById('heroDetail'),document.getElementById('tlCard')].filter(r=>r&&SL.vis(r));
        const look=(where)=>{ const hits=[];
          for(const R of roots()){ for(const el of R.querySelectorAll(CTL)){ if(!SL.vis(el)||el.closest(OKSEL)) continue; hits.push(where+' control: '+el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+'.'+String(el.className||'').split(' ')[0]+' "'+SL.txt(el).slice(0,30)+'"'); }
            const tw=document.createTreeWalker(R,NodeFilter.SHOW_TEXT); let n; while((n=tw.nextNode())){ const tx=n.nodeValue.trim(); if(!tx) continue; const pe=n.parentElement; if(!pe||!SL.vis(pe)||pe.closest('.hd-tab,.hvoBar')) continue;
              if(/^[+＋]$/.test(tx)) hits.push(where+' plus sign');
              for(const [k,l] of labels){ if(l.length<6?tx===l:tx.includes(l)) hits.push(where+' text '+k+': "'+tx.slice(0,40)+'"'); } } }
          return hits; };
        const out=[]; for(const t of [...document.querySelectorAll('#heroDetail .hd-tab')]){ t.click(); await new Promise(r=>setTimeout(r,900)); const tb=t.dataset.tab; out.push(...look(tb));
          if(tb==='talents'){ const c=document.querySelector('#heroDetail .tl-cell'); if(c){ c.click(); await new Promise(r=>setTimeout(r,500)); out.push(...look('talent card')); try{ talentTipHide(); }catch(e){} } }
          if(tb==='equip'){ const c=document.querySelector('#heroDetail [onclick^="gearSlotSelect"]'); if(c){ c.click(); await new Promise(r=>setTimeout(r,700)); out.push(...look('worn item')); } } }
        const st=document.querySelector('#heroDetail .hd-tab[data-tab="stats"]'); if(st) st.click(); await new Promise(r=>setTimeout(r,500));
        return {hits:[...new Set(out)],labels:labels.length}; });
      C.ok(scan.labels>=20&&!scan.hits.length,tag+': strictly read only - no upgrade, build, learn, equip, reset or + anywhere on any tab',scan.hits.slice(0,12));
      await H.wait(500);
      const tl=await pg.evaluate(()=>{ const t=[...document.querySelectorAll('#heroDetail .hd-tab')].find(x=>x.dataset.tab==='talents'); if(t){ t.click(); } return !!t; });
      if(tl){ await H.wait(900); await shot(pg,nm+'-view-only-talents'); const tb=await pg.evaluate(()=>({learn:SL.vis('#tlLearn'),reset:SL.vis('#tlReset')})); C.ok(!tb.learn&&!tb.reset,tag+': no Learn / Reset in their talents',tb); }
      const gt=await pg.evaluate(()=>{ const t=[...document.querySelectorAll('#heroDetail .hd-tab')].find(x=>x.dataset.tab==='equip'); if(t) t.click(); return !!t; });
      if(gt){ await H.wait(1200); await shot(pg,nm+'-view-only-gear'); }
      await pg.evaluate(()=>closePopout()); await H.wait(700);
      const mine1=await pg.evaluate(()=>({u:Object.keys(G.unlocked||{}).sort().join(),x:JSON.stringify(G.heroXP),save:localStorage.getItem('emberweave_save_v08'),on:HVO.on,hvo:document.getElementById('heroDetail').classList.contains('hvo')}));
      C.ok(!mine1.on&&!mine1.hvo&&mine1.u===mine0.u&&mine1.x===mine0.x,tag+': closing puts your own heroes back',{u:mine1.u});
      C.ok(mine1.save===mine0.save,tag+': nothing was saved while it was open');
      /* ---- your duel line at the bottom + the builder ---- */
      await pg.evaluate(()=>{ const m=document.querySelector('#gTabBody .gdlMine'); if(m) m.scrollIntoView({block:'end'}); }); await H.wait(500);
      const ml=await pg.evaluate(()=>{ const m=document.querySelector('#gTabBody .gdlMine'), l=document.querySelector('#gTabBody .gdlMembers'), b=document.getElementById('gdlSet');
        return {below:!!m&&!!l&&SL.R(m).y>=SL.R(l).b-1,heroes:m?m.querySelectorAll('.gdlHero[data-dh]').length:0,empty:m?m.querySelectorAll('.gdlSlotEmpty').length:0,set:!!b&&SL.vis(b)&&SL.inView(b)&&SL.front(b),txt:b?SL.txt(b):''}; });
      const want=(s.disk().duelLine||[]).length;
      C.ok(ml.below&&ml.heroes===want&&ml.empty===5-want,tag+': your duel line sits at the bottom ('+want+' heroes + '+(5-want)+' open slots)',ml);
      C.ok(ml.set,tag+': its Set / Edit button is in view and tappable',ml.txt);
      await shot(pg,nm+'-your-duel-line');
      if(lang==='en'){ const rep0=(s.disk().duelReports||[]).length;
        await press(pg,S,'#gdlSet'); await pg.waitForFunction(()=>state==='menu'&&teamCtx==='duelDef',null,{timeout:15000}).catch(()=>{}); await H.wait(1200);
        const mb=await pg.evaluate(()=>({ctx:teamCtx,title:SL.txt('#menuTitle'),start:SL.vis('#startBtn'),picked:pruneSquadArr(squadFor('duelDef')).join()}));
        C.ok(mb.ctx==='duelDef'&&mb.title==='SET DUEL LINE'&&!mb.start,tag+': Set opens the squad screen as a defence line (no battle button)',mb);
        await shot(pg,nm+'-duel-line-builder');
        await pg.evaluate(()=>{ const sq=squadFor('duelDef'); sq.length=0; sq.push('vael','aureth','sylthaine','vireo'); duelLineSaveSoon(); }); await H.wait(1500);
        const disk=s.disk(); C.ok(JSON.stringify(disk.duelLine)==='["vael","aureth","sylthaine","vireo"]',tag+': a pick is saved on the server',disk.duelLine);
        await pg.evaluate(()=>document.getElementById('menuBack').click()); await pg.waitForFunction(()=>state==='guild'&&guildTab==='duel',null,{timeout:15000}).catch(()=>{}); await H.wait(1500);
        const back=await pg.evaluate(()=>document.querySelectorAll('#gTabBody .gdlMine .gdlHero[data-dh]').length); C.ok(back===4,tag+': back on the Duel tab with the new line',back);
        /* ---- a duel ---- */
        await pg.evaluate(()=>duelToggle('screens-1527-m1')); await pg.waitForFunction(()=>document.querySelector('#gTabBody .gdlPop .gdlFight'),null,{timeout:15000}).catch(()=>{});
        await pg.evaluate(()=>document.querySelector('#gTabBody .gdlPop .gdlFight').scrollIntoView({block:'nearest'}));
        await press(pg,S,'#gTabBody .gdlPop .gdlFight'); await pg.waitForFunction(()=>state==='menu'&&teamCtx==='duelAtk',null,{timeout:15000}).catch(()=>{}); await H.wait(1000);
        const ma=await pg.evaluate(()=>({ctx:teamCtx,title:SL.txt('#menuTitle'),sub:SL.txt('#menuSub'),start:SL.vis('#startBtn'),n:pruneSquadArr(squadFor('duelAtk')).length}));
        C.ok(ma.ctx==='duelAtk'&&ma.start&&ma.n>0&&/Brightmoor/.test(ma.sub),tag+': Duel opens the attacker pick against that member',ma);
        const g0=await pg.evaluate(()=>JSON.stringify(G.team));
        await pg.evaluate(()=>document.getElementById('startBtn').click());
        await pg.waitForFunction(()=>state==='battle'&&CUR&&CUR.duel,null,{timeout:30000}).catch(()=>{});
        const bt=await pg.evaluate(()=>({state,duel:!!(CUR&&CUR.duel),mode:CUR&&CUR.mode,opp:CUR&&CUR.oppName}));
        C.ok(bt.state==='battle'&&bt.duel&&bt.opp==='Brightmoor',tag+': the duel fight runs',bt);
        await H.wait(2500); await pg.evaluate(()=>document.getElementById('skipBtn').click());
        await pg.waitForFunction(()=>state==='result',null,{timeout:90000}).catch(()=>{}); await H.wait(1500);
        await pg.evaluate(()=>{ const g=document.querySelector('#ddPop .ddGo'); if(g) g.click(); }); await pg.waitForFunction(()=>!document.getElementById('ddPop'),null,{timeout:10000}).catch(()=>{}); await H.wait(600);   // the Damage Done panel comes first after every fight
        const rs=await pg.evaluate(()=>({state,reward:SL.txt('#resultReward'),hint:SL.txt('#resultHint')}));
        C.ok(rs.state==='result'&&/Friendly duel/.test(rs.reward)&&/Brightmoor/.test(rs.reward),tag+': the result names the friendly duel',rs);
        C.ok(/no reward/i.test(rs.hint),tag+': and says nothing is won or lost',rs.hint);
        C.ok(await pg.evaluate(()=>JSON.stringify(G.team))===g0,tag+': your saved squad is unchanged');
        await shot(pg,nm+'-duel-result');
        await pg.evaluate(()=>{ const b=document.getElementById('resultBtn'); if(b) b.click(); }); await pg.waitForFunction(()=>state==='guild'&&guildTab==='duel',null,{timeout:20000}).catch(()=>{}); await H.wait(1500);
        C.ok(await pg.evaluate(()=>state==='guild'&&guildTab==='duel'),tag+': Continue goes back to the Duel tab');
        /* ---- reports ---- */
        { const u=await pg.evaluate(async()=>{ const d=await api('/api/guild/duel/list'); return {unseen:d&&d.unseen,dot:!!document.querySelector('#gdlRep > .gdlDot')}; });
          C.ok(u.unseen===1&&u.dot,tag+': your own duel adds no red dot (still just the one from Ashwyn)',u);
          const au=await ash('/api/guild/duel/list'); C.ok(au.body.unseen===0,tag+': the attacker gets no red dot for their duel',au.body.unseen); }
        await H.wait(1500); await press(pg,S,'#gdlRep'); await pg.waitForFunction(()=>document.querySelector('#arRecPop.on .arcRow'),null,{timeout:15000}).catch(()=>{}); await H.wait(800);
        const rp=await pg.evaluate(()=>{ const rows=[...document.querySelectorAll('#arRecPop .arcRow')]; return {n:rows.length,title:SL.txt('#arRecPop .arcTitle'),txt:rows[0]?SL.txt(rows[0]):'',watch:!!document.querySelector('#arRecPop [data-drep]'),teams:rows[0]?rows[0].querySelectorAll('.arcHero').length:0}; });
        C.ok(rp.n===Math.min(5,rep0+1)&&/You dueled Brightmoor/.test(rp.txt)&&rp.watch&&rp.teams>=3,tag+': Reports lists your duel ("You dueled Brightmoor") with both lines and Watch',rp);
        const dr=await pg.evaluate(()=>{ const rows=[...document.querySelectorAll('#arRecPop .arcRow')]; const i=rows.findIndex(r=>/Ashwyn dueled you/.test(SL.txt(r)));
          return {i,watch:i>=0&&!!rows[i].querySelector('[data-drep]'),dotRep:!!document.querySelector('#gdlRep > .gdlDot'),dotTab:!!document.querySelector('#guildBody .gTab[data-gt="duel"] > .gdlDot')}; });
        C.ok(dr.i>0&&dr.watch,tag+': the duel against your line is in your record too ("Ashwyn dueled you", with Watch)',dr);
        C.ok(!dr.dotRep&&!dr.dotTab,tag+': opening Reports clears the red dot',dr);
        await shot(pg,nm+'-duel-reports-defender');
        C.ok(await until(()=>s.disk().duelUnseen===0,8000),tag+': cleared on the server (saved)',s.disk().duelUnseen);
        /* Watch the duel against your line: the same fight, your result */
        { const def=(s.disk().duelReports||[]).find(x=>x.side==='def');
          await pg.evaluate(i=>{ const b=document.querySelectorAll('#arRecPop .arcRow')[i].querySelector('[data-drep]'); b.click(); },dr.i);
          await pg.waitForFunction(()=>state==='battle'&&CUR&&CUR.mode==='replay',null,{timeout:30000}).catch(()=>{});
          const wb=await pg.evaluate(()=>({state,def:!!(CUR&&CUR.duelDef),opp:CUR&&CUR.oppName}));
          C.ok(wb.state==='battle'&&wb.def&&wb.opp==='Ashwyn',tag+': Watch plays the duel against your line',wb);
          await H.wait(2000); await pg.evaluate(()=>{ try{ gameSpeed=8; }catch(e){} });   /* a replay has no Skip (like every replay) - play it fast */
          await pg.waitForFunction(()=>state==='result'&&/dueled/.test(SL.txt('#resultReward')),null,{timeout:150000}).catch(()=>{}); await H.wait(1500);
          await pg.evaluate(()=>{ const g=document.querySelector('#ddPop .ddGo'); if(g) g.click(); }); await H.wait(800);
          const wr=await pg.evaluate(()=>({reward:SL.txt('#resultReward'),win:document.getElementById('resultTitle').classList.contains('win')}));
          C.ok(/Ashwyn dueled you/.test(wr.reward)&&(def&&typeof def.won==='boolean'?wr.win===def.won:true),tag+': the replay ends with your result as the defender',{wr,won:def&&def.won});
          await shot(pg,nm+'-duel-defender-watch');
          await pg.evaluate(()=>{ const b=document.getElementById('resultBtn'); if(b) b.click(); }); await pg.waitForFunction(()=>state==='guild',null,{timeout:20000}).catch(()=>{}); await H.wait(1500); }
        await pg.evaluate(()=>{ const o=document.getElementById('arRecPop'); if(o) o.remove(); renderGuild(); }); await H.wait(600);
        C.ok(await pg.evaluate(()=>!document.querySelector('#guildBody .gdlDot')),tag+': no red dot after Reports was opened');
        /* the attacker's own Reports (Ashwyn's record, drawn by the real Reports panel) */
        { const ar=await ash('/api/guild/duel/reports'); const L=ar.body.reports||[];
          C.ok(L.length>0&&L[0].side==='atk'&&L[0].oppId===H.UID,tag+': the attacker record starts with their duel on you',L.map(x=>x.side+':'+x.oppName));
          await pg.evaluate(l=>duelReportsPaint(l,false,5),L); await H.wait(900);
          C.ok(await pg.evaluate(()=>/You dueled/.test(SL.txt('#arRecPop .arcRow'))),tag+': the attacker sees "You dueled ..."');
          await shot(pg,nm+'-duel-reports-attacker-ashwyn');
          await pg.evaluate(()=>{ const o=document.getElementById('arRecPop'); if(o) o.remove(); }); }
        await pg.evaluate(()=>{ const o=document.getElementById('arRecPop'); if(o) o.remove(); });
        const disk2=s.disk(); C.ok(Array.isArray(disk2.duelReports)&&disk2.duelReports.length===Math.min(5,rep0+1)&&typeof disk2.duelReports[0].won==='boolean',tag+': the report is saved with its result',disk2.duelReports&&disk2.duelReports.map(x=>x.won));
      }
      } /* !cmpOnly */
      /* ---- proof for Phil (12 Dec: "The pop out should be the same size as a regular pop out, for talents to fit"; 13 Dec: "the character pop out it doesn't
         seem the same size as usual"): the view-only window = your own hero window on EVERY tab, at every size (phone, the desktop pop-out window, desktop,
         full screen). Measured with getBoundingClientRect (what is on the screen) AND the game's own rect: the window, the panel inside it, the hero card,
         the tab row, the tab's content (top / width) and the talent board - each equal within 1 px. Shots: yours / view only, every tab. ---- */
      if(lang==='en'){ const geo={}, TOL=1;
        const grab=async(kind)=>{ geo[kind]={}; const tabs=await pg.evaluate(()=>[...document.querySelectorAll('#heroDetail .hd-tab')].map(t=>t.dataset.tab));
          for(const tb of tabs){ await pg.evaluate(t=>{ const b=document.querySelector('#heroDetail .hd-tab[data-tab="'+t+'"]'); if(b) b.click(); },tb); await H.wait(1300);
            geo[kind][tb]=await pg.evaluate(()=>{ const hd=document.getElementById('heroDetail'); hd.scrollTop=0; const sc=hd.querySelector('.tl-scroll'); if(sc){ sc.scrollTop=0; sc.scrollLeft=0; }
              const el=s=>typeof s==='string'?hd.querySelector(s):s, f=v=>Math.round(v*10)/10;
              const B=s=>{ const e=el(s); if(!e||!SL.vis(e)) return null; const r=e.getBoundingClientRect(); return {x:f(r.left),y:f(r.top),w:f(r.width),h:f(r.height)}; };
              const G2=s=>{ const r=SL.R(el(s)); return r&&{x:r.x,y:r.y,w:r.w,h:r.h}; };
              const content=B('.hd-tabcontent'), pin=hd.querySelector(':scope > .ew-pinned-exits'), body=SL.R('#heroDetailBody'), tl=hd.querySelector('.tl-panel');
              return {win:B(hd),winGame:G2(hd),body:(()=>{ const r=B('#heroDetailBody'); return r&&{x:r.x,y:r.y,w:r.w}; })(),card:B('.hd-left'),tabbar:B('.hd-tabbar'),content:content&&{x:content.x,y:content.y,w:content.w},board:B('.tl-scroll'),
                short:hd.classList.contains('tl-short'),gap:pin?Math.round(body.y-SL.R(pin).b):null,tl:tl?{w:tl.scrollWidth,cw:tl.clientWidth}:null,
                clash:(()=>{ const bar=hd.querySelector(':scope > .ew-pinned-exits > .hvoBar'), nm=hd.querySelector('.hd-left'); if(!bar||!nm||!SL.vis(nm)||getComputedStyle(nm).position!=='absolute') return false; const A=bar.getBoundingClientRect(), C2=nm.getBoundingClientRect(); return A.right>C2.left+1&&C2.right>A.left+1&&A.bottom>C2.top+1&&C2.bottom>A.top+1; })(),
                edit:[...hd.querySelectorAll('.backbtn,.hero-nav,#tlLearn,#tlReset,[data-xp-potion],#hdSummon')].filter(SL.vis).length}; });
            await shot(pg,'cmp-'+nm+'-'+tb+'-'+kind); } };
        if(cmpOnly) await openGuild(pg,S,'duel'); else { await pg.evaluate(()=>{ show('guild'); guildTab='duel'; renderGuild(); }); await H.wait(1500); }
        await pg.evaluate(()=>duelToggle('screens-1527-m0')); await pg.waitForFunction(()=>document.querySelector('#gTabBody .gdlPop .gdlHero[data-dh="aureth"]'),null,{timeout:15000}).catch(()=>{});
        await pg.evaluate(()=>duelHeroOpen('screens-1527-m0','aureth')); await pg.waitForFunction(()=>HVO.on&&document.querySelector('#heroDetail.hvo .hd-wrap'),null,{timeout:20000}).catch(()=>{}); await H.wait(1200);
        await grab('viewonly');
        const pinBar=await pg.evaluate(()=>{ const b=document.querySelector('#heroDetail > .ew-pinned-exits > .hvoBar'); return b?SL.txt(b):null; });
        await pg.evaluate(()=>closePopout()); await H.wait(700);
        /* your own hero the way a player opens it: the Heroes window, then the hero */
        await pg.evaluate(()=>{ show('home'); popoutScreen('heroesPanel'); }); await H.wait(1200);
        await pg.evaluate(()=>{ detailHero='aureth'; heroTab='stats'; popoutScreen('heroDetail'); }); await H.wait(1800);
        await grab('yours');
        await pg.evaluate(()=>closePopout()); await H.wait(500);
        const V=geo.viewonly, Y=geo.yours, TABS=Object.keys(V).filter(t=>Y[t]);
        console.log('  INFO   '+tag+' hero window sizes (getBoundingClientRect x,y,w,h) yours | view only: '+TABS.map(t=>t+' '+['win','body','card','tabbar','board'].map(k=>k+' '+(Y[t][k]?[Y[t][k].x,Y[t][k].y,Y[t][k].w,Y[t][k].h].join(','):'-')+' | '+(V[t][k]?[V[t][k].x,V[t][k].y,V[t][k].w,V[t][k].h].join(','):'-')).join('; ')).join(' || '));
        const same=(a,b)=>(!a&&!b)||(!!a&&!!b&&Object.keys(a).every(k=>Math.abs(a[k]-b[k])<=TOL));
        const diff=k=>TABS.filter(t=>!same(V[t][k],Y[t][k])).map(t=>({tab:t,yours:Y[t][k],viewonly:V[t][k]}));
        C.ok(/Ashwyn/.test(pinBar||''),tag+': the view-only strip sits in the top row of the window',pinBar);
        C.ok(TABS.length>=5&&['stats','talents','equip'].every(t=>TABS.includes(t)),tag+': both windows have the same tabs to compare',{viewonly:Object.keys(V),yours:Object.keys(Y)});
        C.ok(!diff('win').length&&!diff('winGame').length&&TABS.every(t=>V[t].short===Y[t].short),tag+': the view-only window has exactly the size and place of your own hero window on every tab (within 1 px)',diff('win').concat(diff('winGame')));
        C.ok(!diff('body').length,tag+': the panel inside starts at the same place with the same width on every tab (no band added or taken away; its height follows the tab - your Stats has the potions)',diff('body'));
        C.ok(!diff('card').length,tag+': the hero card is the same size and place on every tab',diff('card'));
        C.ok(!diff('tabbar').length,tag+': the tab row is the same size and place on every tab',diff('tabbar'));
        C.ok(!diff('content').length,tag+': each tab\'s content starts at the same place with the same width',diff('content'));
        C.ok(!diff('board').length&&!!V.talents.board,tag+': the talent board is the same size and place (talents fit the same way)',diff('board'));
        C.ok(TABS.every(t=>V[t].gap===Y[t].gap),tag+': the gap under the top row is the same as yours on every tab',TABS.map(t=>t+':'+Y[t].gap+'/'+V[t].gap));
        C.ok(TABS.every(t=>!V[t].clash),tag+': the view-only strip never runs under the hero name (talents row)',TABS.map(t=>V[t].clash));
        C.ok(!V.talents.tl||!Y.talents.tl||V.talents.tl.w===Y.talents.tl.w,tag+': the talent tree fits the same way',[V.talents.tl,Y.talents.tl]);
        C.ok(TABS.every(t=>V[t].edit===0),tag+': no edit control on any view-only tab',TABS.map(t=>V[t].edit)); }
      C.ok(!pg._errs.length,tag+': no page error',pg._errs.slice(0,3));
      await pg._ctx.close(); pg=null; }
  }catch(e){ C.ok(false,'crash: '+(e&&e.stack||e)); }
  finally{ try{ if(pg) await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); C.done(); } })();
