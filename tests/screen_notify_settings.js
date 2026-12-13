'use strict';
/* vNEXT NOTIFICATIONS (Phil 12 Dec 2026: "we need to add a notification system that can be toggled on and off, and put it in settings").
   On the phone (844x390, touch), full screen (1920x1080) and the phone in German:
   - Settings has a Notifications tab: the master switch + 5 switches (castle attacked, Arena rank drop, Group Attack, whispers, new day),
     all ON for a new account, every label on screen, not cut, not covered; tapping one saves it on the account (read back from the
     server's disk) and the others grey out when the master switch is off; the phone row says this device's state;
   - the in-game toast: the server's new-day line arrives over the game's own socket and shows at the top, on screen, in front of
     everything; tapping it opens Daily Sign-in. An attack toast taps through to the castle reports (Mail > War), a rank toast to the
     Arena, a whisper toast to that whisper chat;
   - a switch turned off: that toast never shows.
   Prints PNG shots (SHOTPNG <name> <base64>). */
const fs=require('fs');
const H=require('./helpers/screens-lockdown.js');
const WP=require('../server/web-push.js');
const TEST='screen_notify_settings.js', C=H.checker(TEST);
const HEROES={vael:30,aureth:30,sylthaine:30,vireo:30,brannus:30};
const SIZES=[{w:844,h:390,touch:true,tag:'phone 844x390',lang:'en',shot:'phone'},{w:1920,h:1080,touch:false,tag:'full screen 1920x1080',lang:'en',shot:'full'},
  {w:844,h:390,touch:true,tag:'German phone 844x390',lang:'de',shot:'phone-de'}];
const EXPECT={en:{tab:'Notifications',newday:'A new day has begun - your daily rewards are ready.',attack:'Ashwyn attacked your castle',opts:['A player attacks my castle','I drop in Arena rank','My guild starts a Group Attack','A player whispers me','A new day begins']},
  de:{tab:'Benachrichtigungen',newday:'Ein neuer Tag hat begonnen - deine täglichen Belohnungen warten.',attack:'Ashwyn hat deine Burg angegriffen',opts:['Ein Spieler greift meine Burg an','Ich falle im Arena-Rang','Meine Gilde startet einen Gruppenangriff','Ein Spieler flüstert mir','Ein neuer Tag beginnt']}};
async function png(pg,name){ try{ const buf=await pg.screenshot({type:'png',scale:'css',timeout:30000}); console.log('SHOTPNG '+name+' '+buf.toString('base64')); }
  catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,160)+')'); } }
const tap=async(pg,S,sel)=>{ if(S.touch) await pg.tap(sel); else await pg.click(sel); await H.wait(450); };
async function openNotifyTab(pg,S){
  await pg.evaluate(()=>{ show('settings'); });
  await H.wait(600); await H.prep(pg);
  await tap(pg,S,'[data-settab="notify"]');
  await pg.waitForFunction(()=>document.querySelectorAll('#settings-pane-notify [data-ntf]').length===6,null,{timeout:20000}).catch(()=>{});
  await H.wait(300); }
async function toastNow(pg){ await pg.waitForFunction(()=>{ const e=document.querySelector('#ewNotify.show .ewn-card'); return !!e; },null,{timeout:12000}).catch(()=>{}); await H.wait(450);
  return pg.evaluate(()=>{ const c=document.querySelector('#ewNotify.show .ewn-card'); if(!c) return null; const r=c.getBoundingClientRect();
    return {tx:SL.txt(c.querySelector('.ewn-tx'))||SL.txt(c).replace(/\s*›$/,''),kind:c.dataset.kind,front:SL.front(c),inView:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,top:Math.round(r.top),h:Math.round(r.height),w:Math.round(r.width),cut:c.querySelector('.ewn-tx').scrollWidth>c.querySelector('.ewn-tx').clientWidth+1}; }); }
const diskWait=async(s,pred)=>{ for(let i=0;i<25;i++){ const n=s.disk().notify||{}; if(pred(n)) return n; await H.wait(200); } return s.disk().notify||{}; };
const hideToast=pg=>pg.evaluate(()=>{ const e=document.getElementById('ewNotify'); if(e) e.classList.remove('show'); });
(async()=>{
  const K=WP.generateVapidKeys();
  const {file}=H.seedDB(HEROES,u=>{ u.led.px=2000000000; });
  const s=await H.server(file,{NOTIFY:'1',NOTIFY_TEST:'1',NOTIFY_DEFER_MS:'0',VAPID_PUBLIC_KEY:K.publicKey,VAPID_PRIVATE_KEY:K.privateKey,VAPID_SUBJECT:'mailto:test@example.com'});
  let pg=null;
  try{
    for(const S of SIZES){ const E=EXPECT[S.lang], tag=S.tag;
      pg=await H.game(s.port,{w:S.w,h:S.h,touch:S.touch,lang:S.lang});
      await H.clean(pg);
      await pg.evaluate(()=>ntfLoad(true));
      // ---- Settings > Notifications ----
      await openNotifyTab(pg,S);
      const st=await pg.evaluate(()=>{ const tabB=document.querySelector('[data-settab="notify"]'), pane=document.getElementById('settings-pane-notify');
        const rows=[...pane.querySelectorAll('[data-ntf]')].map(cb=>{ const l=cb.closest('label'), r=l.getBoundingClientRect(); return {k:cb.dataset.ntf,on:cb.checked,dis:cb.disabled,tx:SL.txt(l),inView:r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1,front:SL.front(cb)||SL.front(l),cut:l.scrollWidth>l.clientWidth+2}; });
        return {tab:SL.txt(tabB),tabOn:tabB.classList.contains('on'),tabFront:SL.front(tabB),rows,phone:SL.txt('#ntfPhoneSt'),head:SL.txt(pane.querySelector('.set-h'))}; });
      C.ok(st.tab===E.tab&&st.tabOn&&st.tabFront,tag+': Settings has a "'+E.tab+'" tab, open, nothing over it',{tab:st.tab,front:st.tabFront});
      C.ok(st.rows.length===6&&st.rows.every(r=>r.on&&!r.dis),tag+': master switch + 5 switches, all ON for a new account',st.rows.map(r=>r.k+':'+r.on));
      C.ok(E.opts.every((o,i)=>st.rows[i+1]&&st.rows[i+1].tx===o),tag+': the 5 switches read in this language',st.rows.slice(1).map(r=>r.tx));
      // scroll each row into view before judging (the pane scrolls on a short phone)
      const reach=await pg.evaluate(()=>[...document.querySelectorAll('#settings-pane-notify [data-ntf]')].map(cb=>{ const l=cb.closest('label'); l.scrollIntoView({block:'center'}); const r=l.getBoundingClientRect();
        return {k:cb.dataset.ntf,inView:r.top>=0&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1,front:SL.front(cb)||SL.front(l),cut:l.scrollWidth>l.clientWidth+2}; }));
      C.ok(reach.every(r=>r.inView&&r.front&&!r.cut),tag+': every switch can be reached on screen, is not cut and nothing covers it',reach);
      const art=await pg.evaluate(async()=>{ const on=document.querySelector('#settings-pane-notify [data-ntf="rank"]'); const r=on.getBoundingClientRect(); return {imgs:await SL.bgLoaded(on),w:Math.round(r.width),h:Math.round(r.height)}; });
      C.ok(art.imgs.length===1&&art.imgs[0].ok&&/ctl-toggle-on-v1/.test(art.imgs[0].url)&&art.w===50&&art.h===26,tag+': the switch is the game art (on-switch picture loads, 50x26)',art);
      C.ok(st.phone.length>2,tag+': the phone row says this device\'s state',st.phone);
      await pg.evaluate(()=>document.querySelector('#settings-pane-notify .set-h').scrollIntoView({block:'start'}));
      await H.wait(250); await png(pg,'settings-notifications-'+S.shot+'.png');
      // tap "attack" off -> saved on the account
      await pg.evaluate(()=>document.querySelector('#settings-pane-notify [data-ntf="attack"]').scrollIntoView({block:'center'}));
      await tap(pg,S,'#settings-pane-notify [data-ntf="attack"]'); await H.wait(700);
      const saved=await diskWait(s,n=>n.attack===false);
      C.ok(saved.attack===false&&saved.rank!==false,tag+': tapping a switch saves it on the account (server disk: attack off, rank still on)',saved);
      // master off greys the rest
      await pg.evaluate(()=>document.querySelector('#settings-pane-notify [data-ntf="on"]').scrollIntoView({block:'center'}));
      await tap(pg,S,'#settings-pane-notify [data-ntf="on"]'); await H.wait(700);
      const grey=await pg.evaluate(()=>[...document.querySelectorAll('#settings-pane-notify [data-ntf]')].filter(cb=>cb.dataset.ntf!=='on').every(cb=>cb.disabled));
      await diskWait(s,n=>n.on===false);
      C.ok(grey&&s.disk().notify.on===false,tag+': master switch off - saved, and the 5 switches grey out',{grey,on:s.disk().notify.on,page:await pg.evaluate(()=>({loaded:NTF.loaded,on:NTF.on,prefs:NTF.prefs,rev:NTF.rev,state,pane:SL.txt('#settings-pane-notify').slice(0,160),boxes:[...document.querySelectorAll('#settings-pane-notify [data-ntf]')].map(c=>c.dataset.ntf+':'+c.checked+(c.disabled?':dis':''))}))});
      if(S.shot==='phone') await png(pg,'settings-notifications-master-off-phone.png');
      // the attack switch is off: the attack toast must not show (master back on first)
      await tap(pg,S,'#settings-pane-notify [data-ntf="on"]'); await H.wait(700);
      await pg.evaluate(()=>{ show('home'); }); await H.wait(600); await hideToast(pg);
      await pg.evaluate(()=>onChatNet({t:'notify',kind:'attack',key:'attack',vars:{name:'Ashwyn'},data:{}})); await H.wait(800);
      { const shown=await pg.evaluate(()=>{ const c=document.querySelector('#ewNotify.show .ewn-card'); return c?{kind:c.dataset.kind,tx:SL.txt(c)}:null; });
        C.ok(!shown||shown.kind!=='attack',tag+': attacks switched off - the attack toast does not show',shown); }
      await openNotifyTab(pg,S);
      await pg.evaluate(()=>document.querySelector('#settings-pane-notify [data-ntf="attack"]').scrollIntoView({block:'center'}));
      await pg.waitForFunction(()=>{ const c=document.querySelector('#settings-pane-notify [data-ntf="attack"]'); return c&&!c.checked&&!c.disabled; },null,{timeout:8000}).catch(()=>{});
      await H.wait(400);
      await tap(pg,S,'#settings-pane-notify [data-ntf="attack"]'); await H.wait(700);
      { const ui=await pg.evaluate(()=>{ const c=document.querySelector('#settings-pane-notify [data-ntf="attack"]'); return c?{on:c.checked,dis:c.disabled}:null; });
        const n=await diskWait(s,x=>x.attack===true); C.ok(n.attack===true,tag+': switched back on (saved)',{disk:n,ui}); }
      await pg.evaluate(()=>{ show('home'); }); await H.wait(800); await H.prep(pg);
      // ---- the real server line: the daily reset over the game's socket ----
      await pg.waitForFunction(()=>CHATNET.ws&&CHATNET.ws.readyState===1,null,{timeout:20000}).catch(()=>{});
      await pg.evaluate(()=>chatNetSend({t:'vis',v:1})); await H.wait(300);
      const nd=await s.api('/api/notify/debug','POST',{action:'newday'});
      const t1=await toastNow(pg);
      C.ok(nd.body&&nd.body.ok&&t1&&t1.tx===E.newday&&t1.kind==='newday',tag+': the server\'s new-day line arrives over the socket as a toast: "'+E.newday+'"',{t1,nd:nd.body});
      C.ok(t1&&t1.inView&&t1.front&&!t1.cut&&t1.top<S.h*0.25,tag+': the toast sits at the top, on screen, in front, not cut',t1);
      await png(pg,'toast-newday-'+S.shot+'.png');
      await tap(pg,S,'#ewNotify .ewn-card'); await H.wait(900);
      C.ok(await pg.evaluate(()=>state==='signin'),tag+': tapping it opens Daily Sign-in',await pg.evaluate(()=>state));
      // ---- tap-throughs for the other kinds (the server's message shape, fed to the page's socket handler) ----
      for(const [kind,key,vars,data,want,check] of [
        ['attack','attack',{name:'Ashwyn'},{},E.attack,()=>state==='mail'&&mailTab==='war'],
        ['rank','rank',{rank:37},{},null,()=>state==='arena'],
        ['whisper','whisper',{name:'Ashwyn'},{name:'Ashwyn'},null,()=>chatTab==='w:Ashwyn'],
        ['rally','rally',{},{},null,()=>state==='world'],
        ['rally','raid',{boss:'Gravemaw'},{sub:'raid'},null,()=>state==='guild'&&typeof guildTab!=='undefined'&&guildTab==='raid'],
      ]){
        await pg.evaluate(()=>{ show('home'); }); await H.wait(600); await hideToast(pg);
        await pg.evaluate(m=>onChatNet(m),{t:'notify',kind,key,vars,data});
        const tt=await toastNow(pg);
        C.ok(tt&&tt.kind===kind&&tt.front&&tt.inView&&(!want||tt.tx===want),tag+': '+key+' toast shows'+(want?' "'+want+'"':'')+' in front',tt);
        if(kind==='attack'&&S.shot!=='full') await png(pg,'toast-attack-'+S.shot+'.png');
        if(key==='raid') await png(pg,'toast-raid-'+S.shot+'.png');
        await tap(pg,S,'#ewNotify .ewn-card');
        const trace=[]; for(let i=0;i<8;i++){ await H.wait(250); trace.push(await pg.evaluate(()=>state+(typeof guildTab!=='undefined'?'/'+guildTab:''))); }
        if(!(await pg.evaluate(check))) console.log('  (state after the '+key+' tap, every 250 ms: '+trace.join(' > ')+')');
        C.ok(await pg.evaluate(check),tag+': tapping the '+key+' toast goes there',await pg.evaluate(()=>({state,guildTab:typeof guildTab!=='undefined'?guildTab:null,mailTab:typeof mailTab!=='undefined'?mailTab:null,chatTab:typeof chatTab!=='undefined'?chatTab:null})));
      }
      C.ok(pg._errs.length===0,tag+': no page errors',pg._errs.slice(0,3));
      try{ await pg._ctx.close(); }catch(_){} pg=null;
    }
  } catch(e){ C.ok(false,'the run threw: '+String(e&&e.stack||e).slice(0,600)); }
  finally { if(pg) try{ await pg._ctx.close(); }catch(_){} await H.closeBrowser(); await s.stop(); try{ fs.rmSync(require('path').dirname(file),{recursive:true,force:true}); }catch(_){} }
  C.done();
})();
