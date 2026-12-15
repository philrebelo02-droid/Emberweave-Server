'use strict';

const H=require('./helpers/screens-lockdown.js');
const {pickHub}=require('./helpers/world-hub.js');
const TEST='screen_mine_foes_preview_1215.js', C=H.checker(TEST), shot=H.shooter(TEST);
const sizes=[{w:857,h:396,tag:'857x396'},H.SIZES.phone2];

(async()=>{
  const hub=pickHub({from:1/3,step:53,box:[-5,5,-5,5],clear:[[0,0]]});
  const {file}=H.seedDB({vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60},u=>{u.worldLocation=hub.at(0,0);});
  const server=await H.server(file);
  try{
    const {body}=await server.api('/api/world/mines');
    const nodes=body?.nodes||[];
    const mines=[nodes.find(n=>n.level===1),nodes.find(n=>n.level===7),nodes.find(n=>n.level>=8)];
    if(mines.some(n=>!n)) throw new Error('Missing level 1, 7, or higher wild mine in served field');
    for(const size of sizes){
      const page=await H.game(server.port,{w:size.w,h:size.h,touch:true});
      try{
        await H.openBuilding(page,'wall',true);
        await page.tap('#wall>[data-nav="world"]');
        await page.waitForFunction(()=>state==='world'&&document.getElementById('wzoneInner'),null,{timeout:60000});
        await H.prep(page);
        await page.evaluate(async()=>{await worldMineFieldCache().sync(true);});
        for(const mine of mines){
          await page.evaluate(({x,y})=>{
            mapZoomCloseAt(x,y);
            const zone=document.getElementById('wzone'), bounds=worldZoomBounds(zone);
            worldZoom=Math.min(bounds.max,worldZoom*1.35);
            applyWorldZoom();
            zone.scrollLeft=x/100*WORLD_W*worldZoom-zone.clientWidth/2+_wmPadX;
            wzSetTop(zone,y/100*WORLD_H-zone.clientHeight/2/worldZoom);
            applyMapLOD();
            refreshWorldMineField();
          },mine);
          const marker=page.locator('.wnode.mine[data-mine-id='+JSON.stringify(mine.id)+']');
          await marker.waitFor({state:'visible',timeout:20000});
          await marker.evaluate(el=>el.click());
          await page.waitForFunction(()=>[...document.querySelectorAll('.mineMenu .smEnemy img')].every(i=>i.complete));
          const checks=await page.evaluate(mine=>{
            const card=document.querySelector('.mineMenu');
            if(!card) return null;
            const expected=mineGarrison(mine);
            const units=[...card.querySelectorAll('[data-mine-foe]')];
            const groups=[...card.querySelectorAll('.mineFoes>.smEnemies')];
            const send=card.querySelector('[data-a="mine"]'), power=card.querySelector('.mineRecPower');
            return {match:units.length===5&&units.every((unit,i)=>unit.dataset.mineFoe===expected[i].key&&unit.querySelector('b').textContent===ewT('stage.lv',{n:expected[i].level})),
              groups:groups.map(g=>g.children.length), art:units.every(u=>u.querySelector('img')?.naturalWidth>0),
              fit:SL.inView(card,1)&&SL.inView(send,1)&&SL.inView(power,1)&&SL.front(card.querySelector('.cm-t'))&&SL.front(send), bounds:SL.R(card)};
          },mine);
          const label=size.tag+' mine '+mine.level+(mine.level>=8?' wild':'');
          C.ok(checks?.match&&checks?.art&&checks.groups.join(',')==='1,2,1,1',label+' displays the exact five battle opponents and levels in formation',checks);
          C.ok(checks?.fit,label+' keeps the panel, recommended power and Send visible',checks);
          await shot(page,label,{quality:87});
        }
        C.ok(page._errs.length===0,size.tag+' no page errors',page._errs);
      }finally{await page._ctx.close();}
    }
  }catch(error){C.ok(false,'the test ran to the end',String(error.stack||error).slice(0,700));}
  finally{await H.closeBrowser();await server.stop();C.done();}
})();
