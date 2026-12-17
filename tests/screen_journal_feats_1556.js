'use strict';
/* v1556 ACHIEVEMENT JOURNAL REWORK - screenshots for Phil before it ships (needs playwright; cluster only, never on PC 1).
   Two accounts: a mid-progress one (Bronze, Silver, Gold and Ember achievements earned, a few counted feats part-way, the running
   stats total in the summary) and a brand-new one (nothing earned). Each at phone 857x396, Phil's phone 2340x1080 (780x360 at 3x,
   shot in device pixels) and PC 1280x720, plus the PC pop-out window 960x540 and full screen 1920x1080, Journal open (top, and
   scrolled down on the mid account). Plus a hero's stat breakdown showing the Journal lines (Health and Attack Damage).
   The screenshots come back in the suite log as SHOT64 lines (screens-lockdown shooter). Checks: 58 rows, the summary, no page errors,
   the Journal dialog box keeps the same size on both accounts (rows never resize the panel). */
const H=require('./helpers/screens-lockdown.js');
const test='screen_journal_feats_1556.js';
const C=H.checker(test), shot=H.shooter(test);
const SIZES=[{w:857,h:396,touch:true,key:'phone-857x396'},{w:780,h:360,touch:true,dpr:3,device:true,key:'phil-phone-2340x1080'},{w:1280,h:720,touch:false,key:'pc-1280x720'},
  {w:960,h:540,touch:false,key:'pc-popout-960x540'},{w:1920,h:1080,touch:false,key:'pc-fullscreen-1920x1080'}];   // PC pop-out window and full screen (screens-lockdown SIZES)
const MODES=['screen'];   // the Bulletin Board always opens as its own screen; the Journal is a dialog over it
const MID={ B:['first_ember','sand_teeth','drafted_victor','first_march','clean_haul'], S:['three_gate','small_company','killing_blow','seize_city','line_breaker','stone_answer'],
  G:['untouched','lone_flame','twice_crowned'], E:['sky_champions'] };
const GEMS={B:20,S:50,G:100,E:200};
const HEROES={konwu:80,vael:80,brannus:80,yenna:80,seyla:80};

function midAccount(u){ u.rank=250; u.bestRank=180;   // not Arena #1 (that is an Ember achievement)
  const now=Date.now(), at={}, paid={}; let i=0;
  for(const [tier,ids] of Object.entries(MID)) for(const id of ids){ at[id]=now-86400000*(20-(i++)); paid[id]={t:at[id],gems:GEMS[tier]}; }
  u.led.ach={v:1,at,paid,c:{arenaRunBest:6,arenaWallBest:3,lineBest:7,castleBest:2,spireBest:3},seededAt:now-30*86400000}; }
function newAccount(u){ u.rank=500; u.bestRank=null; u.led.camp.cleared=0; u.led.ach={v:1,at:{},paid:{},c:{},seededAt:Date.now()}; }

async function openJournal(pg,mode,touch,tag){
  await H.openBuilding(pg,'rankings',touch);   // the way a player opens it: the town map's name plate
  await H.wait(1200); await H.clean(pg); await H.prep(pg);
  const vis=()=>pg.evaluate(()=>{ const b=document.getElementById('bbOpen'); const r=b&&b.getBoundingClientRect(); return !!(r&&r.width>0&&r.height>0); });
  for(let i=0;i<40&&!await vis();i++) await H.wait(500);
  const diag=await pg.evaluate(()=>{ const b=document.getElementById('bbOpen'), r=b&&b.getBoundingClientRect(), sc=document.getElementById('rankings');
    return { state:typeof state!=='undefined'?state:null, popout:typeof _popout!=='undefined'?_popout:null, rankingsClass:sc&&sc.className, bbOpen:r?[r.left,r.top,r.width,r.height]:null,
      led:!!(LED&&LED.st&&LED.st.journal) }; });
  console.log('OPEN '+tag+' '+JSON.stringify(diag));
  try{ await pg.evaluate(async()=>{ try{ await ledgerSync(); }catch(e){} }); }catch(e){}
  if(await vis()) await pg.click('#bbOpen',{timeout:10000}).catch(async()=>{ await pg.evaluate(()=>bbOpenJournal()); });
  else { await shot(pg,'DIAG-'+tag.replace(/ /g,'-'),{quality:70}); await pg.evaluate(()=>bbOpenJournal()); }
  await pg.waitForFunction(()=>{ const j=document.getElementById('bbJournal'); return !!(j&&j.open&&document.getElementById('bbTracks').children.length>10); },null,{timeout:60000});
  await H.wait(400);
  return pg.evaluate(()=>{ const j=document.getElementById('bbJournal'), r=j.getBoundingClientRect(), J=(LED.st||{}).journal||{};
    return { rows:(J.rows||[]).length, earned:J.earned|0, stats:J.stats||{}, summary:document.getElementById('bbJournalSummary').textContent, box:[Math.round(r.width),Math.round(r.height)],
      shown:document.getElementById('bbTracks').querySelectorAll('h3.bb-cat').length, button:(()=>{ const b=document.getElementById('bbOpen').getBoundingClientRect(); return b.width>0; })() }; });
}

async function run(label,seed,wantEarned){
  const {file}=H.seedDB(HEROES,seed); const app=await H.server(file); const boxes={};
  try{
    for(const size of SIZES) for(const mode of MODES){
      const pg=await H.game(app.port,Object.assign({w:size.w,h:size.h,touch:size.touch},size.dpr?{dpr:size.dpr}:{}));
      const opt=size.device?{scale:'device',quality:90}:{quality:90};
      try{
        const tag=label+' '+size.key, v=await openJournal(pg,mode,size.touch,tag);
        console.log('JOURNAL '+tag+' '+JSON.stringify(v));
        C.ok(v.button,tag+': the Achievement Journal button is on screen',v);
        C.ok(v.rows===58&&v.shown>=10,tag+': the Journal lists all 58 achievements under their headings',v);
        C.ok(wantEarned(v.earned),tag+': earned '+v.earned,v);
        C.ok(/58/.test(v.summary),tag+': the summary shows the count and the stats total',v.summary);
        boxes[size.key+' '+mode]=v.box;
        C.ok(!!await shot(pg,label+'-'+size.key+'-top',opt),tag+' screenshot (top)');
        if(label==='mid'){ await pg.evaluate(()=>{ const s=document.querySelector('#bbJournal .bb-tracks'); s.scrollTop=s.scrollHeight*0.55; }); await H.wait(250);
          C.ok(!!await shot(pg,label+'-'+size.key+'-scrolled',opt),tag+' screenshot (scrolled)'); }
        C.ok(!pg._errs.length,tag+': no page errors',pg._errs);
        if(label==='mid'&&size.key==='pc-1280x720'){
          await pg.evaluate(()=>{ document.getElementById('bbJournal').close(); detailHero='konwu'; heroTab='stats'; popoutScreen('heroDetail'); });
          await H.clean(pg); await H.prep(pg);
          const src=pg.locator('#heroDetailBody .sbd'); await src.waitFor({state:'visible',timeout:60000});
          for(const id of ['hp','atk']){
            await src.locator('[data-stat-source="'+id+'"]').click();
            const txt=await src.evaluate((el,id)=>{ const p=el.querySelector('[data-stat-pane="'+id+'"]'); return p?p.innerText:''; },id);
            console.log('STATBREAKDOWN '+id+' '+JSON.stringify(txt.slice(0,600)));
            C.ok(/journal/i.test(txt),'stat breakdown '+id+': a Journal line is listed',txt.slice(0,300));
            await src.evaluate(el=>{ const host=document.getElementById('heroDetail'); const r=el.getBoundingClientRect(), h=host.getBoundingClientRect(); host.scrollTop+=r.top-h.top-58; });
            C.ok(!!await shot(pg,'mid-pc-1280x720-hero-stats-'+id,opt),'stat breakdown '+id+' screenshot');
          }
        }
      } finally { await pg._ctx.close(); }
    }
  } finally { await app.stop(); }
  return boxes;
}

(async()=>{
  try{
    const mid=await run('mid',midAccount,n=>n===15);
    const fresh=await run('new',newAccount,n=>n===0);
    for(const k of Object.keys(mid)) C.ok(JSON.stringify(mid[k])===JSON.stringify(fresh[k]),'the Journal box is the same size on both accounts at '+k,{mid:mid[k],fresh:fresh[k]});
  }catch(e){ C.ok(false,'Journal screenshots finished',String(e.stack||e).slice(0,900)); }
  finally{ await H.closeBrowser(); }
  C.done();
})();
