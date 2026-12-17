'use strict';
const H=require('./helpers/screens-lockdown.js');
const test='screen_stat_source_tabs_1216.js';
const C=H.checker(test),shot=H.shooter(test);
const sizes=[H.SIZES.desktop,H.SIZES.popout,{w:857,h:396,touch:true},H.SIZES.phone2];
const tabs=['hp','armor','mr','atk','apow','crit','aps','other'];

async function existingBoxes(pg){
  return pg.evaluate(()=>{
    const host=document.getElementById('heroDetail');
    return [host,...host.querySelectorAll('.ew-pinned-exits,.hd-tab,.hd-tabcontent>.panel:not(.sbd),[data-xp-potion],[data-xp-qty]')]
      .filter(SL.vis).map(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return [el.id||el.className||el.tagName,x,y,width,height];
      });
  });
}

async function review(pg,size){
  await pg.evaluate(()=>{detailHero='konwu';heroTab='stats';popoutScreen('heroDetail');});
  await H.clean(pg);
  await H.prep(pg);
  const source=pg.locator('#heroDetailBody .sbd');
  await source.waitFor({state:'visible'});
  await pg.waitForFunction(()=>document.querySelector('#heroDetail .sbd [aria-pressed="true"]')?.dataset.statSource==='hp');
  const sizeKey=size.w+'x'+size.h;
  await source.evaluate(el=>{el.hidden=true;document.getElementById('heroDetail').scrollTop=0;});
  const before=await existingBoxes(pg);
  await shot(pg,sizeKey+'-locked-before',{quality:92});
  await source.evaluate(el=>{el.hidden=false;document.getElementById('heroDetail').scrollTop=0;});
  const after=await existingBoxes(pg);
  await shot(pg,sizeKey+'-locked-after',{quality:92});
  console.log('STATLOCK '+sizeKey+' '+JSON.stringify({before,after}));
  C.ok(before.length>=9&&JSON.stringify(before)===JSON.stringify(after),sizeKey+' all existing hero panels, tabs and potion controls retain their exact coordinates',after.length);
  const visible=async()=>source.evaluate(el=>[...el.querySelectorAll('[data-stat-pane]:not([hidden])')].map(p=>p.dataset.statPane));
  C.ok(JSON.stringify(await visible())==='["hp"]',sizeKey+' defaults to Health only');
  for(const id of tabs){
    const button=source.locator('[data-stat-source="'+id+'"]');
    await button.click();
    C.ok(JSON.stringify(await visible())===JSON.stringify([id]),sizeKey+' '+id+' shows only its source pane');
    C.ok(await button.evaluate(el=>getComputedStyle(el).webkitTextFillColor==='rgb(37, 20, 7)'),sizeKey+' '+id+' retains dark ink while focused');
    if(id==='other'){
      const extra=source.locator('[data-stat-extra]');
      if((await extra.locator('option').count())>1){
        await extra.selectOption('1');
        C.ok(await source.locator('[data-stat-extra-panel]:not([hidden])').getAttribute('data-stat-extra-panel')==='1',
          sizeKey+' Other switches one sub-stat at a time');
        await extra.selectOption('0');
      }
    }
    if(['hp','atk','other'].includes(id)){
      await source.evaluate(el=>{const host=document.getElementById('heroDetail');const r=el.getBoundingClientRect(), h=host.getBoundingClientRect();
        host.scrollTop+=r.top-h.top-58;
      });
      C.ok(!!await shot(pg,sizeKey+'-'+id,{quality:93}),sizeKey+' '+id+' comparison screenshot');
    }
  }
  C.ok(!pg._errs.length,sizeKey+' no uncaught page errors',pg._errs);
}

(async()=>{
  const {file}=H.seedDB({konwu:80},u=>{
    u.glyphs={revision:1,fragments:{},finished:{},audit:[],seq:1,migratedAt:Date.now(),flow2At:Date.now(),
      boards:{konwu:{slots:Array(6).fill(null),ascensionIndex:6,ascended:{},personalPathVersion:1}}};
  });
  const app=await H.server(file);
  try{
    for(const size of sizes){
      const pg=await H.game(app.port,size);
      try{await pg.evaluate(async()=>{await glyphV2Sync();});await review(pg,size);}
      finally{await pg._ctx.close();}
    }
  }catch(e){C.ok(false,'Stats source tab fixture finished',String(e.stack||e).slice(0,900));}
  finally{await H.closeBrowser();await app.stop();}
  C.done();
})();
