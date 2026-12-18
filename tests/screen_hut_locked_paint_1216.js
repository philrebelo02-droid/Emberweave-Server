'use strict';
const H=require('./helpers/screens-lockdown.js');
const test='screen_hut_locked_paint_1216.js', C=H.checker(test), shot=H.shooter(test);
const sizes=[{w:857,h:396,touch:true},H.SIZES.desktop,H.SIZES.popout,H.SIZES.phone2,H.SIZES.full,
  {w:857,h:396,touch:false,tag:'phone mouse'},
  {w:1280,h:720,touch:true,tag:'desktop touch'},
  {w:1280,h:720,touch:false,dpr:2,tag:'desktop mouse dpr2'},
  {w:857,h:396,touch:true,dpr:1,tag:'phone touch dpr1'}];
const heroes={vael:60,aureth:60,sylthaine:60,vireo:60,brannus:60,calypsa:60,dandra:60,grosk:60,umbris:60,lumi:60};
const baseline={};
(async()=>{
  const {file}=H.seedDB(heroes,user=>{
    user.wall=['vael','aureth','sylthaine','vireo','brannus'];
    user.led.patron={v:1,base:3000,prestiged:false,edpBase:0};
    user.led.gems=50000;
    user.wallDur={pct:62,t:Date.now()};
    user.witch={level:20,brew:4000,tickAt:Date.now(),hp:{vael:2500,aureth:4000,sylthaine:6000,vireo:1000,brannus:7000},spent:[],surgeUntil:0,shopDay:'',shopUses:{first:0,second:0}};
  });
  const server=await H.server(file);
  let cauldronFixture;
  try{
    for(const size of sizes){
      const page=await H.game(server.port,size);
      try{
        await page.route('**/api/witch/state',async route=>{
          if(!cauldronFixture){
            const response=await route.fetch();
            cauldronFixture=await response.json();
          }
          await route.fulfill({json:cauldronFixture});
        });
        await H.openBuilding(page,'wall',true);
        await page.waitForSelector('#wallBody [data-wall-tab="wall"]');
        await page.evaluate(()=>{
          G.wall2=['calypsa','dandra','grosk'];
          G.wall3=['umbris','lumi'];
          renderWall();
        });
        for(const [tab,label] of [['wall','defense'],['cauldron','cauldron'],['dur','city-wall']]){
          await page.locator('#wallBody [data-wall-tab="'+tab+'"]').click();
          if(tab==='cauldron') await page.waitForSelector('#wallBody .whHero');
          await H.wait(1800);
          await H.clean(page);
          await H.prep(page);
          const data=await page.evaluate(()=>{
            const wall=document.getElementById('wall');
            const canvas=wall.getBoundingClientRect();
            const stage=wall.parentElement.getBoundingClientRect();
            const rotated=document.body.classList.contains('ew-rotated');
            const backdrop=getComputedStyle(rotated?wall.parentElement:document.body,'::before');
            const stageBackground=getComputedStyle(wall.parentElement).backgroundColor;
            const wallBackground=getComputedStyle(wall).backgroundImage;
            const zoom=canvas.width/857;
            /* v1566: the larger layout (Phil 17 Dec 15:3x "Make them larger", live since v1563) - the master is 857 wide and as tall as the
               stage allows at the same scale, 396-540 (hutFit: --hut-master-height = min(540, max(396, stage height / scale))) */
            const stageW=wall.parentElement.clientWidth, stageH=wall.parentElement.clientHeight, scale=Math.min(stageW/857,stageH/396);
            const masterH=Math.min(540,Math.max(396,stageH/Math.max(scale,.01)));
            const rect=el=>{
              const box=el.getBoundingClientRect();
              return [(box.x-canvas.x)/zoom,(box.y-canvas.y)/zoom,box.width/zoom,box.height/zoom];
            };
            const selector=[':scope>.backbtn',':scope>[data-nav="world"]',':scope>.titlebar',':scope>.sub',
              '#wallBody','#wallBody [data-hut-tabs]','#wallBody>.panel','#wallBody .btn',
              '#wallBody .wlLine','#wallBody .wlLine>.row>div','#wallBody .whWorkshop','#wallBody .whHero',
              '#wallBody .whWorkshop video','#wallBody .whGauge','#wallBody .wdBar'].join(',');
            const boxes=[...wall.querySelectorAll(selector)].filter(SL.vis).map(el=>[el.id||el.className,...rect(el)]);
            const edits=[...wall.querySelectorAll('.wlLine .wlHead [data-wc]')].map(button=>{
              const title=button.parentElement.querySelector('span:nth-of-type(2)');
              const t=title.getBoundingClientRect(), e=button.getBoundingClientRect();
              return {gap:(e.left-t.right)/zoom,center:((e.bottom+e.top)-(t.bottom+t.top))/(2*zoom),front:SL.front(button)};
            });
            const details=['#wallBody','.whPanel','.whWorkshop','.whBrewTxt','.whGauge','.whActions','.whHero'].map(selector=>{
              const el=wall.querySelector(selector);
              if(!el) return null;
              const style=getComputedStyle(el);
              return [selector,rect(el),el.clientHeight,el.scrollHeight,style.borderTopWidth,style.borderLeftWidth,style.fontSize,style.lineHeight];
            });
            return {view:SL.V(),canvas:[canvas.x,canvas.y,canvas.width,canvas.height],ratio:zoom,masterH,boxes,edits,
              dpr:devicePixelRatio,hutZ:wall.querySelector('#wallBody').style.getPropertyValue('--hutZ'),details,
              /* v1566: hutFit paints the viewport backdrop whenever an 857x396 master would leave a band (hutBackdrop) - the taller master of the
                 larger layout may fill a 16:9 stage, the backdrop is still the viewport's */
              backdrop:{needed:Math.max(stage.width-857*zoom,stage.height-396*zoom)>1,hutBackdrop:wall.classList.contains('hutBackdrop'),
                content:backdrop.content,image:backdrop.backgroundImage,size:backdrop.backgroundSize,
                width:parseFloat(backdrop.width),height:parseFloat(backdrop.height),rotated,stageBackground,
                stageWidth:stage.width,stageHeight:stage.height,wallBackground,position:backdrop.position,
                viewportWidth:innerWidth,viewportHeight:innerHeight}};
          });
          const key=(size.tag?.includes('dpr')||size.tag==='phone mouse'||size.tag==='desktop touch'
            ?size.tag.replaceAll(' ','-'):size.w+'x'+size.h)+'-'+label;
          const bg=data.backdrop;
          /* v1563 (Phil 17 Dec 'They jump in size', claude/defense-tabs-1563): the backdrop follows the building the screen was opened from (WALL_HOME), not the tab - opened from the City Wall plate, the Cauldron tab keeps the wall hall */
          const home=await page.evaluate(()=>typeof WALL_HOME==='string'?WALL_HOME:'');
          const expectedArt=(home?home==='hut':tab==='cauldron')?'brew-room-1215.webp':'wall-hall.webp';
          const covers=bg.rotated?Math.abs(bg.width-bg.stageWidth)<1&&Math.abs(bg.height-bg.stageHeight)<1:
            bg.position==='fixed'&&bg.width===bg.viewportWidth&&bg.height===bg.viewportHeight&&
              bg.stageBackground==='rgba(0, 0, 0, 0)';
          C.ok(bg.needed?bg.image.includes(expectedArt)&&bg.size.includes('cover')&&covers&&bg.wallBackground==='none':
            !bg.image.includes(expectedArt)&&bg.wallBackground.includes(expectedArt),
            key+' paints the selected background across the viewport',bg);
          console.log('HUTMASTER '+key+' '+JSON.stringify(data));
          /* v1566: the master is 857 x (396-540): 857x396 on Phil's phone shape, 857x482 on every 16:9 screen (pop-out, desktop, full screen) */
          const shape=Math.round(data.masterH), master='857x'+shape;
          C.ok(Math.abs(data.canvas[3]/data.ratio-data.masterH)<.05,key+' scales the entire '+master+' master uniformly',{canvas:data.canvas,ratio:data.ratio,masterH:data.masterH});
          /* the box (#wallBody) is the larger layout's: from 23.5 % (201/857), 44 from the top, to 2 % from the right edge (639 wide), down to 8 above
             the master's foot (hutBoxGeom, the wide branch) */
          const box=data.boxes.find(b=>b[0]==='wallBody'), want=[201,44,639,data.masterH-52];
          C.ok(!!box&&box.slice(1).every((v,i)=>Math.abs(v-want[i])<=1.1),key+' the box sits at 201,44 and is 639 x '+Math.round(want[3])+' in the '+master+' master',{box,want});
          /* the same box at the same pixel density = the same content: the content is zoomed to fit its box by measuring text, so a box 1 px
             taller (960x540: master 478.5, box 426 vs 427) or another density (Cauldron 0.880 at dpr 2 vs 0.889 at dpr 1) sizes it a little
             differently - those are compared within their own group */
          const bkey=(box?Math.round(box[4]):shape)+'@'+data.dpr+'-'+label;   // box = [id, x, y, width, height]
          if(!baseline[bkey]) baseline[bkey]=data.boxes;
          const errors=data.boxes.flatMap((box,index)=>{
            const expected=baseline[bkey][index];
            if(!expected||expected[0]!==box[0]) return [{box,expected}];
            return box.slice(1).flatMap((value,i)=>{
              const difference=Math.abs(value-expected[i+1]);
              return difference>1.1?[{control:box[0],dimension:i,difference,expected,value}]:[];
            });
          });
          C.ok(data.boxes.length===baseline[bkey].length&&errors.length===0,
            key+' uses the same '+master.replace('x','×')+' positions and dimensions as every other size with this box at dpr '+data.dpr,errors);
          if(tab==='wall') C.ok(data.edits.length===3&&data.edits.every(e=>Math.abs(e.gap-8)<.25&&Math.abs(e.center)<.25&&e.front),
            key+' every Edit is aligned and clickable immediately after its Line title',data.edits);
          C.ok(!!await shot(page,key,{quality:95}),key+' capture exists');
        }
        C.ok(page._errs.length===0,'no page errors',page._errs);
      }finally{await page._ctx.close();}
    }
  }catch(e){C.ok(false,'fixture reached its checks',String(e.stack||e));}
  finally{await H.closeBrowser();await server.stop();}
  C.done();
})();
