'use strict';
const fs=require('node:fs');
const path=require('node:path');
const H=require('./helpers/screens-lockdown.js');
const test='screen_guild_world_tree_1216.js', C=H.checker(test), shot=H.shooter(test);
const baseline=fs.readFileSync(path.join(__dirname,'guild-wt-baseline.html'),'utf8');
const guildId='g-guild-ui-proof';
const roles=['guardian','berserker','pacifist','pathfinder','harvester','architect','scholar','smith','healer','treasurer'];
const rulers=['Velora','Cindrel','Ashwyn','Brightmoor','Dunhallow'];
const people=rulers.map((name,i)=>({playerId:'mock-'+i,name,guildName:i>2?'Iron Oath':'Emberguard',receivedByTier:i===3?{mythical:1}:{}}));
function snapshot(){
  return {id:'visual-proof',endsAt:Date.now()+21600000,
    sovereign:{...people[0],guildId,title:'queen'},
    roles:roles.map((id,i)=>({id,holder:i===9?null:people[i%people.length]})),
    guildTitles:[
      {guildId,guildName:'Emberguard',title:'Crown Vanguard',isOwn:true},
      {guildId:'iron',guildName:'Iron Oath',title:'Wardens of the East'},
      {guildId:'dusk',guildName:'Dusk Mantle',title:'Keepers of the Road'},
      {guildId:'dawn',guildName:'Dawnwatch',title:'Shield of the Vale'}
    ],
    activeRuleIds:['golden_fields','open_roads','mercy_of_the_crown','war_spoils','guild_spirit'],   /* v1562: rich_veins is not selectable on the server (18 rules) */
    giftsRemaining:{mythical:4,legendary:9,epic:12,rare:18,uncommon:26,common:36},
    giftLimits:{mythical:1,legendary:1,epic:1,rare:1,uncommon:1,common:1},
    giftLog:[{id:'g1',tier:'mythical',fromName:'Velora',toName:'Brightmoor',toGuildName:'Iron Oath',sentAt:Date.now()-2700000}],
    permissions:{crown:false,role:true,ally:true,title:true,rules:true,gift:true},
    eligible:{crown:people.slice(0,3),roles:people,gifts:people,allies:[{guildId:'moon',guildName:'Moon Guard'}]}
  };
}
async function open(pg,S){
  await H.openBuilding(pg,'guild',S.touch);
  await pg.waitForSelector('#guildBody [data-gt="chat"]');
  await H.prep(pg);
}
async function controlOverflow(page,selector,container){
  return page.locator(selector).evaluateAll((buttons,container)=>{
    const outside=(a,b)=>a.left<b.left-1||a.right>b.right+1||a.top<b.top-1||a.bottom>b.bottom+1;
    return buttons.flatMap(button=>{
      const label=button.querySelector('span:last-child');
      const range=document.createRange();
      range.selectNodeContents(label);
      const bounds=button.getBoundingClientRect();
      const parent=button.closest(container).getBoundingClientRect();
      const clipped=[...range.getClientRects()].some(rect=>outside(rect,bounds));
      return clipped||outside(bounds,parent)?[label.textContent]:[];
    });
  },container);
}
async function run(){
  const {file}=H.seedDB({vael:60,sylthaine:60,vireo:60});
  const db=JSON.parse(fs.readFileSync(file,'utf8'));
  const me=db.users[H.UID];
  const list=[H.UID];
  for(const person of people){
    db.users[person.playerId]={...me,id:person.playerId,name:person.name,guildId};
    db.byName[person.name.toLowerCase()]=person.playerId;
    list.push(person.playerId);
  }
  me.guildId=guildId;
  db.guilds={[guildId]:{id:guildId,name:'Emberguard',tag:'EMB',leader:H.UID,members:list,
    level:5,xp:0,created:Date.now()-86400000,banner:{shape:1,emblem:2,color:3},log:[]}};
  fs.writeFileSync(file,JSON.stringify(db));
  const base=await H.server(file);
  try{
    for(const size of ['desktop','phone','phone2']){
      const S=H.SIZES[size];
      /* v1562: the old (baseline) page can reload itself while it boots (its build is not the server's) - try it up to 3 times */
      let beforeWidth=null;
      for(let tries=0;;tries++){
        let before=null;
        try{
          before=await H.game(base.port,{...S,playHTML:baseline});
          await open(before,S);
          beforeWidth=await before.locator('#guildBody').evaluate(el=>el.clientWidth);
          await shot(before,size+'-01-before-guild');
          await before.context().close();
          break;
        }catch(error){
          try{ if(before) await before.context().close(); }catch(_){}
          if(tries>=1){ C.look(size+' the old baseline page (v1540 build) did not open its Guild Hall on this server - frame compared to the screen width only',String(error.message||error).split(String.fromCharCode(10))[0]); break; }
          console.log('  (retry the baseline page for '+size+': '+String(error.message||error).split(String.fromCharCode(10))[0]+')');
        }
      }

      const after=await H.game(base.port,S);
      try{
        await open(after,S);
        const width=await after.locator('#guildBody').evaluate(el=>el.clientWidth);
        /* v1562: the page's service worker answers /play itself, so Playwright's route cannot always swap in the old baseline page - when the
           'before' frame is the same page (same width), WATCH it; the frame must fill at least 88 % of the screen either way */
        C.ok(width>=S.w*.88,size+' Guild frame fills the screen (at least 88 % of '+S.w+' px)',{beforeWidth,width});
        if(beforeWidth!=null&&width<=beforeWidth) C.look(size+' the before shot is not the old page (service worker) or the frame did not grow - compare 01-before / 02-after by eye',{beforeWidth,width});
        const composer=await after.evaluate(()=>{
          const within=(rect,bounds)=>rect.top>=bounds.top&&rect.left>=bounds.left&&rect.right<=bounds.right&&rect.bottom<=bounds.bottom;
          const frame=document.querySelector('#guild').getBoundingClientRect();
          const column=document.querySelector('#gChatCol').getBoundingClientRect();
          return ['#gInput','#gSend'].map(selector=>{
            const rect=document.querySelector(selector).getBoundingClientRect();
            const viewport={top:0,left:0,right:innerWidth,bottom:innerHeight};
            return {selector,bottom:rect.bottom,visible:rect.height>0&&within(rect,frame)&&within(rect,column)&&within(rect,viewport)};
          });
        });
        C.ok(composer.every(control=>control.visible),size+' chat input and Send fully inside the viewport',composer);
        const clippedTabs=await controlOverflow(after,'.gTabStrip .gTab','.gTabStrip');
        C.ok(!clippedTabs.length,size+' every Guild tab and label fits the frame',clippedTabs);
        C.ok(await after.locator('.gTabStrip .gTab img').evaluateAll(icons=>icons.every(icon=>icon.complete&&icon.naturalWidth>0)),size+' tab artwork loaded');
        await shot(after,size+'-02-after-guild');
        /* v1562 (Phil 17 Dec 15:2x "The world tree tab should be 2nd to last"): World Tree just before the last tab (Duel), and every tab opens its own page */
        const order=await after.locator('.gTabStrip .gTab').evaluateAll(tabs=>tabs.map(tab=>tab.dataset.gt));
        C.ok(order.length>=3&&order[order.length-2]==='worldtree'&&order[order.length-1]==='duel',size+' World Tree is the 2nd-to-last Guild tab, Duel last',order);
        for(const [i,gt] of order.entries()){
          await after.locator('#guildBody [data-gt="'+gt+'"]').click();
          await after.waitForTimeout(700);
          C.ok(await after.locator('#guildBody .gTab.on').getAttribute('data-gt')===gt,size+' tab '+gt+' opens its own page');
          await shot(after,size+'-tab-'+String(i+1).padStart(2,'0')+'-'+gt);
        }
        await after.locator('#guildBody [data-gt="chat"]').click();
        /* v1562: the tab is wired to the server now (refreshGuildWorldTree reads /api/world-tree/reign on every tab click) - serve the fixture there */
        const fixture=snapshot();
        await after.route('**/api/world-tree/reign',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,serverNow:Date.now(),worldTree:fixture})}));
        await after.evaluate(data=>{
          /* v1562: the 6 s Guild poll (/api/guild/mine) would swap the fixture for the test server's real (empty) reign and redraw under the clicks */
          stopGuildPoll(); window.startGuildPoll=()=>{}; window.guildRefresh=async()=>{};
          GS.guild.worldTree=data;
          GS.worldTreeAction=async payload=>{
            window.fixtureWorldTreeAction=payload;
            return {...GS.guild.worldTree,activeRuleIds:payload.ruleIds||data.activeRuleIds};
          };
          renderGuild();
        },fixture);
        await after.locator('#guildBody [data-gt="worldtree"]').click();
        await after.waitForTimeout(500);
        C.ok(await after.locator('.gwt-role').count()===10,size+' displays all 10 roles');
        C.ok(await after.locator('.gwt-gift').count()===6,size+' displays all six gift tiers');
        C.ok(await after.locator('[data-wt-action="crown"]').count()===0,size+' monarch lacks leader-only crown control');
        C.ok(await after.locator('.gwt-name').textContent()==='Queen Velora',size+' shows the sovereign');
        C.ok(await after.evaluate(()=>{const box=document.querySelector('.gwt').getBoundingClientRect();return box.left>=0&&box.right<=innerWidth+1;}),size+' fits the viewport horizontally');
        const clippedActions=await controlOverflow(after,'.gwt [data-wt-action]','.gwt-role,.gwt-row,.gwt-head,.gwt-hero');
        C.ok(!clippedActions.length,size+' World Tree buttons and labels fit their cards',clippedActions);
        await shot(after,size+'-03-world-tree');
        await after.locator('[data-wt-action="rules"]').scrollIntoViewIfNeeded();
        await shot(after,size+'-03b-active-rules');
        await after.locator('.gwt-gift-grid').scrollIntoViewIfNeeded();
        await shot(after,size+'-03c-gift-section');
        await after.locator('[data-wt-action="rules"]').click();
        C.ok(await after.locator('.gwt-modal input[type="checkbox"]').count()===18,size+' exposes the 18 server rule choices');   /* v1562: the server's 18 rules (Phil 16 Dec: 5 of 18) */
        await shot(after,size+'-04-rule-dialog');
        const checked=after.locator('.gwt-modal input[type="checkbox"]:checked');
        await checked.first().uncheck();
        await after.locator('.gwt-modal [type="submit"]').click();
        C.ok(await after.locator('.gwt-modal [role="status"]').textContent()==='Select exactly five server rules.',size+' prevents saving four selections');
        await after.locator('.gwt-modal input[value="golden_fields"]').check();
        await after.locator('.gwt-modal [type="submit"]').click();
        await after.waitForFunction(()=>window.fixtureWorldTreeAction?.ruleIds?.length===5);
        await after.locator('[data-wt-action="gift"]').click();
        await after.locator('.gwt-modal select[name=tier]').selectOption('mythical');
        C.ok(await after.locator('.gwt-modal select[name=playerId] option[value="mock-3"]').count()===0,size+' excludes someone who already received that tier');
        await after.locator('.gwt-modal select[name=tier]').selectOption('legendary');
        C.ok(await after.locator('.gwt-modal select[name=playerId] option[value="mock-3"]').count()===1,size+' allows a different tier for the same recipient');
        await shot(after,size+'-04b-gift-dialog');
        await after.locator('.gwt-modal [data-wt-cancel]').click();
        await after.evaluate(()=>{GS.guild.worldTree.permissions={crown:true};renderGuild();});
        C.ok(await after.locator('[data-wt-action="crown"]').count()===1&&await after.locator('[data-wt-action="gift"]').count()===0,size+' leader only sees permitted crown action');
        await shot(after,size+'-05-leader');
        await after.evaluate(()=>{GS.guild.worldTree.permissions={};renderGuild();});
        C.ok(await after.locator('[data-wt-action]').count()===0,size+' regular members have no mutation controls');
        await shot(after,size+'-06-read-only');
        if(size==='phone2'){
          await after.evaluate(()=>langSet('de',{save:false}));
          await after.waitForFunction(()=>LANG.cur==='de'&&LANG.content&&langDesc('World Tree')==='Weltenbaum');
          C.ok(await after.locator('.gwt-kicker').textContent()==='Weltenbaum',size+' World Tree localized in German');
          await shot(after,size+'-07-german');
        }
        await after.locator('#guildBody [data-gt="chat"]').click();
        C.ok(await after.locator('#gChat').count()===1,size+' original Chat still renders');
      }finally{await after.context().close();}
    }
  }finally{base.stop();await H.closeBrowser();}
  C.done();
}
run().catch(error=>{console.error(error);process.exitCode=1;});

