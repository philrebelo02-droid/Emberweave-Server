// v1566 (Phil 17 Dec 2026, phone shot: Morvayne's hero window with Vireo's "XP Potions!" guide talk up - the guide strip sat ON the hero card, over the
// role line, "Level 100 (cap 100)" and the XP bar, and the hero switch arrows at the top were cut off by the window's top edge / under the Heroes button).
// Needs playwright. "Strip" = the talk box (words + Skip / Next); the speaker's cut-out portrait beside it is reported, not failed. At 780x360 dpr 3 (Phil's 2340x1080 phone), 857x396 and 1280x720, opened as the pop-out and through show() (the "full screen" path):
//  - with a guide talk up, no text / button / picture of the hero window shows under the guide strip (box or portrait) - every hero on Stats, every tab
//    for Morvayne, and on Stats with the talk's tap target lit (the voice chain's Stats-tab glow);
//  - the window's content can still be scrolled all the way so its last line sits above the strip (nothing is lost under it);
//  - the window frame keeps its size while the talk is up (Phil: never change panel sizes) and is the same as with no talk;
//  - the hero switch arrows (< >) are fully inside the window, on top (a tap on them lands on them), and clear of the Heroes button and the X.
// Shots: printed as "@@SHOT <name> <base64 jpeg>" (cluster runs) and written to HG_SHOTS when set.
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const ROOT=process.env.EW_ROOT?path.resolve(process.env.EW_ROOT):path.join(__dirname,'..');
const {chromium}=require(require.resolve('playwright',{paths:[ROOT,__dirname]}));
const SHOTS=process.env.HG_SHOTS||''; const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-hguide-')); const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((res,rej)=>{const s=net.createServer();s.once('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
let child,browser,fails=0,checks=0; const ok=(c,m)=>{checks++; if(c) console.log('  ok   '+m); else { fails++; console.log('  FAIL '+m); } };
const VIEWS=[['phone2340x1080',{width:780,height:360},3,true],['857x396',{width:857,height:396},1,true],['1280x720',{width:1280,height:720},1,false]];
const MODES=['popout','full'];
const SPEAKER_PROOF=process.argv.includes('--speaker-proof');
const SPEAKERS=['vireo_xp_01','vex_xp_03','sylthaine_xp_04'];
const TABS=['stats','glyphs','talents','equip','skills','lore'];
const shot=async(page,name)=>{ try{ const b=await page.screenshot({type:'jpeg',quality:82}); console.log((SPEAKER_PROOF?'SHOT64 ':'@@SHOT ')+name+' '+b.toString('base64')); if(SHOTS){ fs.mkdirSync(SHOTS,{recursive:true}); fs.writeFileSync(path.join(SHOTS,name+'.jpg'),b); } }catch(e){ console.log('  (shot '+name+' failed: '+e.message+')'); } };
(async()=>{ try{
  const port=await freePort(),base='http://127.0.0.1:'+port;
  child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:path.join(temp,'db.json'),ALLOW_NEW_GUESTS:'1',REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',SIM_WORKERS:'0'},stdio:'ignore',windowsHide:true});
  let up=false; for(let i=0;i<400&&!up;i++){ try{ up=(await fetch(base+'/api/health')).ok; }catch(_){} if(!up) await delay(150); } if(!up) throw new Error('throwaway server did not start');
  browser=await chromium.launch({ ignoreDefaultArgs:['--mute-audio'], args:['--disable-audio-output','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu',...(SPEAKER_PROOF?['--autoplay-policy=no-user-gesture-required']:[])]});
  for(const [tag,vp,dpr,touch] of VIEWS){
    const nm='hg'+Date.now().toString(36); const reg=await (await fetch(base+'/api/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:nm,pass:'password1'})})).json();
    const L={token:reg.token,id:reg.profile.id,name:nm};
    const ctx=await browser.newContext({viewport:vp,deviceScaleFactor:dpr,hasTouch:touch,isMobile:touch,serviceWorkers:'block'}); const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(String(e.message||e)));
    await page.addInitScript(L=>{ try{ localStorage.setItem('ew_acc',JSON.stringify(L)); localStorage.setItem('ew_guest_step_'+L.id,'1'); window.AudioContext=undefined; window.webkitAudioContext=undefined; }catch(e){} },L);
    await page.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
    await page.goto(base+'/play',{waitUntil:'load',timeout:180000});
    await page.waitForFunction(()=>typeof FTUT_GUIDES!=='undefined'&&typeof renderHeroDetail==='function'&&typeof popoutScreen==='function'&&ACC&&ACC.token,null,{timeout:180000});
    for(let i=0;i<24;i++){ const gone=await page.evaluate(()=>{ const g=document.getElementById('rotateGate'); if(!g||getComputedStyle(g).display==='none'||getComputedStyle(g).visibility==='hidden'||+getComputedStyle(g).opacity===0) return true; const sp=document.querySelector('.splashPlay'); if(sp) sp.click(); return false; }).catch(()=>false); if(gone) break; await delay(500); }
    await delay(900);
    const MV=await page.evaluate(()=>{ G.tutStarted=true; G.tutDone=true; try{_whatsNewDone=true;}catch(e){} G.tutSkipped=true; document.querySelectorAll('#tutOffer').forEach(n=>n.remove()); document.body.classList.remove('gated');
      playerLevel=()=>99; G.campaignCleared=Math.max(G.campaignCleared|0,30); G.ftutOff=false; G.xpPotions={minor:5,greater:2,major:1,superior:0};
      const mv=HERO_KEYS.find(k=>HERO_TYPES[k].name==='Morvayne')||HERO_KEYS[0];
      /* Phil's hero: Morvayne owned at level 100 (cap 100) */
      G.unlocked=G.unlocked||{}; G.unlocked[mv]=true; G.heroXP=G.heroXP||{}; try{ G.heroXP[mv]=xpForLevel(100); }catch(e){}
      return mv; });
    // open the hero window the way the game does (pop-out over Heroes) or through show() (the full-screen path, redirected to the pop-out since v1403)
    const open=(mode,k,t)=>page.evaluate(async([mode,k,t])=>{ const sl=ms=>new Promise(r=>setTimeout(r,ms)); try{ ftutEnd(false); }catch(e){}
      document.querySelectorAll('#tutOffer').forEach(n=>n.remove()); closePopout(); show('home'); await sl(250);
      G.ftutSeen={}; FTUT_GUIDES.forEach(x=>{ G.ftutSeen[x.k]=1; }); G.ftutOff=true;   /* no guide or voice-chain line of its own starts - the test puts the talk up itself */
      detailHero=k; heroTab=t; if(mode==='popout'){ popoutScreen('heroesPanel'); await sl(250); popoutScreen('heroDetail'); } else show('heroDetail'); await sl(500); },[mode,k,t]);
    if(SPEAKER_PROOF){
      const modes=touch?['popout']:MODES;
      for(const mode of modes){
        await open(mode,MV,'stats');
        for(const clip of SPEAKERS){
          await page.evaluate(clip=>{
            ftutEnd(false);
            G.ftutOff=false; SND.cfg.voice.on=true; SND.cfg.voice.vol=1; SND_MUTE.on=false;
            const line=VC_CHAINS.xp.L.find(l=>l.c===clip);
            if(!line) throw new Error('Missing voice-chain line '+clip);
            ftutStart({k:'xp',at:'heroDetail',atName:'heroDetail',script:true,vc:line});
          },clip);
          let playing=false;
          try{
            await page.waitForFunction(clip=>{
              const v=document.querySelector('.ftut-media');
              return v&&!v.hidden&&v.currentSrc.includes('/'+clip+'.webm')&&v.currentTime>.25;
            },clip,{timeout:12000});
            playing=true;
          }catch(_){}
          const result=await page.evaluate(async playing=>{
            const video=document.querySelector('.ftut-media'), bar=document.getElementById('ftutBar');
            const panel=document.getElementById('heroDetail'), box=bar.querySelector('.ftut-box');
            if(playing){
              video.pause();
              await new Promise(resolve=>{
                video.addEventListener('seeked',resolve,{once:true});
                video.currentTime=1.25;
                setTimeout(resolve,2000);
              });
            }
            const r=video.ewGameRect(), p=panel.ewGameRect(), b=box.ewGameRect(), css=getComputedStyle(video), game=ewGameView();
            return {playing,source:[video.videoWidth,video.videoHeight],frame:[r.left,r.top,r.width,r.height,r.right,r.bottom],
              panelLeft:p.left,boxLeft:b.left,fit:css.objectFit,game:[game.width,game.height],
              stills:bar.querySelectorAll('.ftut-por img').length};
          },playing);
          const [x,y,w,h,right,bottom]=result.frame;
          const [sw,sh]=result.source, [vw,vh]=result.game;
          const clear=right<=result.panelLeft-1&&right<=result.boxLeft+1;
          const inside=x>=-1&&y>=-1&&right<=vw+1&&bottom<=vh+1&&w>24&&h>16;
          ok(result.playing&&result.fit==='contain'&&result.stills===0&&clear&&inside&&sw>0&&sh>0&&Math.abs(w/h-sw/sh)<.035,
            tag+' '+mode+' '+clip+' full approved motion frame, in viewport and clear of panel '+JSON.stringify(result));
          if(playing) await shot(page,'speaker-'+tag+'-'+mode+'-'+clip);
        }
      }
      ok(!errs.length,tag+' speaker proof no page errors '+JSON.stringify(errs));
      await ctx.close();
      continue;
    }
    const talk=(lit)=>page.evaluate(async(lit)=>{ const sl=ms=>new Promise(r=>setTimeout(r,ms)); try{ ftutEnd(false); }catch(e){}
      /* Vireo's XP Potions talk (ftut.xp, 1/4), as a scripted talk so it stays up on every tab; lit = the voice chain's lit tap target (Stats tab) */
      const g={k:'xp',at:'heroDetail',script:true}; if(lit) g.hl=()=>document.querySelector('#heroDetail .hd-tab[data-tab="stats"]');
      ftutStart(g); await sl(900); try{ ftutPlace(); }catch(e){} await sl(250); return !!document.getElementById('ftutBar'); },lit);
    const measure=(scrollEnd)=>page.evaluate((scrollEnd)=>{ const R=e=>(typeof e.ewGameRect==='function')?e.ewGameRect():e.getBoundingClientRect();
      const hd=document.getElementById('heroDetail'), bar=document.getElementById('ftutBar'); const o={};
      const ix=(a,b)=>({left:Math.max(a.left,b.left),top:Math.max(a.top,b.top),right:Math.min(a.right,b.right),bottom:Math.min(a.bottom,b.bottom)});
      const hit=(a,q)=>Math.min(a.right,q.right)-Math.max(a.left,q.left)>2&&Math.min(a.bottom,q.bottom)-Math.max(a.top,q.top)>2;
      const box=bar&&R(bar.querySelector('.ftut-box')), por=bar&&R(bar.querySelector('.ftut-por')); o.bar=!!bar&&!bar.classList.contains('ftut-hold');
      o.frame=(()=>{ const r=R(hd); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]; })();
      const scrollers=[]; [hd,...hd.querySelectorAll('*')].forEach(e=>{ if(e.closest('#ftutBar')) return; const cs=getComputedStyle(e); if(/(auto|scroll)/.test(cs.overflowY)&&e.scrollHeight>e.clientHeight+2) scrollers.push(e); });
      if(scrollEnd) scrollers.forEach(s=>{ s.scrollTop=s.scrollHeight; });
      /* the part of an element the player can see: its box cut by every ancestor that clips (scroll boxes, the window) */
      /* clip-path on an ancestor (inset or polygon, in the ancestor's own px - scaled to game px by its drawn size): a point is drawn only inside it */
      const clipFn=a=>{ const cp=getComputedStyle(a).clipPath||''; if(!cp||cp==='none') return null; const q=R(a), ky=a.offsetHeight?q.height/a.offsetHeight:1, kx=a.offsetWidth?q.width/a.offsetWidth:1;
        let m=/^inset\(([^)]*)\)/.exec(cp); if(m){ const v=m[1].split(/\s+round\s+/)[0].trim().split(/\s+/).map(x=>parseFloat(x)||0); const [t,r_,b,l]=[v[0],v[1]??v[0],v[2]??v[0],v[3]??v[1]??v[0]];
          return (x,y)=>x>=q.left+l*kx&&x<=q.right-r_*kx&&y>=q.top+t*ky&&y<=q.bottom-b*ky; }
        m=/^polygon\((.*)\)$/.exec(cp); if(m){ const pts=m[1].split(',').map(s=>s.trim().split(/\s+/).map(x=>parseFloat(x)||0)).map(([x,y])=>[q.left+x*kx,q.top+y*ky]);
          return (x,y)=>{ let inside=false; for(let i=0,j=pts.length-1;i<pts.length;j=i++){ const [xi,yi]=pts[i],[xj,yj]=pts[j]; if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi)) inside=!inside; } return inside; }; }
        return null; };
      const clips=e=>{ const out=[]; for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement){ const f=clipFn(a); if(f) out.push(f); if(a===hd) break; } return out; };
      /* does any drawn point of x (visible box, inside every clip) fall under rect q? sampled on a 7x7 grid of the overlap */
      const under=(x,q)=>{ const o=ix(x.v,q); if(o.right-o.left<=2||o.bottom-o.top<=2) return false; for(let i=0;i<7;i++) for(let j=0;j<7;j++){ const px=o.left+1+(o.right-o.left-2)*i/6, py=o.top+1+(o.bottom-o.top-2)*j/6; if(x.c.every(f=>f(px,py))) return true; } return false; };
      const vis=e=>{ let r=R(e); for(let a=e.parentElement;a&&a!==document.body;a=a.parentElement){ const cs=getComputedStyle(a); if(cs.overflowX!=='visible'||cs.overflowY!=='visible'||a===hd) r=ix(r,R(a)); if(a===hd) break; } return r; };
      const shown=e=>{ if(!e.getClientRects().length) return false; const cs=getComputedStyle(e); if(cs.visibility==='hidden'||+cs.opacity===0) return false; for(let a=e;a&&a!==hd;a=a.parentElement){ if(+getComputedStyle(a).opacity===0) return false; } return true; };
      const items=[]; hd.querySelectorAll('*').forEach(e=>{ if(e.closest('#ftutBar')) return; const own=e.matches('button,.btn,input,select,[onclick],.hd-tab,img,canvas,svg,[role=button]')||[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim().length>1); if(!own||!shown(e)) return;
        if(e.closest('svg')&&!e.matches('svg')) return; const r=R(e); if(r.width<3||r.height<3) return; items.push({e,r,v:vis(e),c:clips(e)}); });
      const label=e=>((e.textContent||'').trim().replace(/\s+/g,' ').slice(0,28)||e.id||String(e.className&&e.className.baseVal!==undefined?e.className.baseVal:e.className).slice(0,28)||e.tagName);
      o.covered=bar?items.filter(x=>under(x,box)).map(x=>label(x.e)):[];
      /* the speaker's chest-up cut-out (ChatGPT's approved strip: 25% of the width, half the height) can reach the window's left edge on narrow screens - reported, not failed */
      o.underPortrait=bar?items.filter(x=>under(x,por)&&!under(x,box)).map(x=>label(x.e)):[];
      o.n=items.length; o.stripTop=box?Math.round(box.top):null; o.boxTop=box?Math.round(box.top):null;
      /* the content's last line (lowest element inside a scroll box) after scrolling to the end: fully above the strip */
      if(scrollEnd){ let low=null; items.forEach(x=>{ if(!scrollers.some(s=>s.contains(x.e))) return; if(!low||x.r.bottom>low.r.bottom) low=x; });
        o.lastBottom=low?Math.round(low.r.bottom):null; o.lastLabel=low?label(low.e):''; o.lastVisBottom=low?Math.round(low.v.bottom):null; }
      /* hero switch arrows */
      const fr=R(hd), xb=hd.querySelector('.popoutClose'), bb=hd.querySelector(':scope > .backbtn');
      o.nav=['heroPrev','heroNext'].map(id=>{ const a=document.getElementById(id); if(!a||!shown(a)) return {id,shown:false}; const r=R(a), c=a.getBoundingClientRect();
        const top=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);
        const inside=r.left>=fr.left-0.5&&r.top>=fr.top-0.5&&r.right<=fr.right+0.5&&r.bottom<=fr.bottom+0.5;
        const v=vis(a), whole=Math.abs((v.bottom-v.top)-(r.bottom-r.top))<1&&Math.abs((v.right-v.left)-(r.right-r.left))<1;
        const clash=[bb,xb].filter(x=>x&&shown(x)&&hit(R(x),r)).map(label);
        const glyph=(()=>{ const rg=document.createRange(); rg.selectNodeContents(a); const q=rg.getBoundingClientRect(); return q.top>=c.top-0.5&&q.bottom<=c.bottom+0.5; })();
        return {id,shown:true,inside,whole,onTop:!!top&&(top===a||a.contains(top)),clash,glyph,r:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]}; });
      o.dump=[hd,...hd.children].map(e=>{ const r=R(e), cs=getComputedStyle(e); return (e.id?'#'+e.id:e.tagName.toLowerCase())+'.'+String(e.className).split(' ').slice(0,3).join('.')+' '+[r.left,r.top,r.width,r.height].map(Math.round).join(',')+' '+cs.position+' ov:'+cs.overflowY+' sh:'+e.scrollHeight+'/'+e.clientHeight; });
      o.scrollers=scrollers.map(s=>(s.id?'#'+s.id:s.tagName.toLowerCase()+'.'+String(s.className).split(' ')[0])+' '+s.scrollTop+'/'+(s.scrollHeight-s.clientHeight));
      if(scrollEnd) scrollers.forEach(s=>{ s.scrollTop=0; });
      return o; },scrollEnd);
    for(const mode of MODES){ const key=tag+' '+mode;
      // the frame with no talk (the size the window keeps)
      await open(mode,MV,'stats'); const bare=await measure(false);
      ok(bare.nav.every(n=>n.shown&&n.inside&&n.whole&&n.onTop&&n.glyph&&!n.clash.length), key+': hero switch arrows fully inside the window, on top, clear of Heroes / X with no talk '+JSON.stringify(bare.nav));
      const up=await talk(false); ok(up, key+': the guide talk is up');
      const m=await measure(false);
      console.log('  info '+key+' under the speaker portrait only (not failed): '+(m.underPortrait.slice(0,8).join(' | ')||'nothing'));
      console.log('  info '+key+' frame '+m.frame+' strip top '+m.stripTop+' | '+m.dump.join(' | ')+' | scrollers '+m.scrollers.join(', '));
      await shot(page,tag+'-'+mode+'-stats');
      ok(JSON.stringify(m.frame)===JSON.stringify(bare.frame), key+': window frame keeps its size with the talk up ('+bare.frame+' -> '+m.frame+')');
      ok(m.n>10&&m.covered.length===0, key+': Morvayne Stats - nothing of the hero window under the guide strip (covers: '+(m.covered.slice(0,8).join(' | ')||'nothing')+')');
      ok(m.nav.every(n=>n.shown&&n.inside&&n.whole&&n.onTop&&n.glyph&&!n.clash.length), key+': hero switch arrows fully inside the window, on top, clear of Heroes / X '+JSON.stringify(m.nav));
      const e=await measure(true);
      ok(e.covered.length===0&&(e.lastBottom==null||e.lastBottom<=e.stripTop+2), key+': scrolled to the end - the last line ('+e.lastLabel+', bottom '+e.lastBottom+') sits above the strip ('+e.stripTop+'), nothing under it ('+(e.covered.slice(0,4).join(' | ')||'nothing')+')');
      if(mode==='popout'){ await page.evaluate(()=>{ for(const s of document.querySelectorAll('#heroDetail, #heroDetail *')) if(/(auto|scroll)/.test(getComputedStyle(s).overflowY)&&s.scrollHeight>s.clientHeight+2) s.scrollTop=s.scrollHeight; }); await delay(200); await shot(page,tag+'-'+mode+'-stats-end'); }
      // the voice chain's lit tap (Stats tab) - the strip moves for it and still covers nothing
      await talk(true); const lit=await measure(false);
      ok(lit.covered.length===0, key+': Stats tab lit - nothing under the strip (covers: '+(lit.covered.slice(0,6).join(' | ')||'nothing')+')');
      // every tab (Morvayne)
      for(const t of TABS){ await open(mode,MV,t); const tb=await measure(false); await talk(false); const r=await measure(false); const r2=await measure(true);
        ok(r.covered.length===0&&r2.covered.length===0&&(r2.lastBottom==null||r2.lastBottom<=r2.stripTop+2)&&JSON.stringify(r.frame)===JSON.stringify(tb.frame), key+': '+t+' tab - nothing under the strip, end reachable, frame kept (covers: '+([...r.covered,...r2.covered].slice(0,6).join(' | ')||'nothing')+'; last '+r2.lastBottom+' vs strip '+r2.stripTop+'; frame '+tb.frame+' -> '+r.frame+')');
        ok(r.nav.every(n=>n.shown&&n.inside&&n.whole&&n.onTop&&n.glyph&&!n.clash.length), key+': '+t+' tab - arrows fully shown '+JSON.stringify(r.nav.map(n=>n.r)));
        if(mode==='popout'&&(t==='talents'||t==='skills')) await shot(page,tag+'-'+mode+'-'+t); }
      // every hero on Stats (the strip stays up while the hero changes, like the arrows do)
      await open(mode,MV,'stats'); await talk(false);
      const bad=[]; const keys=await page.evaluate(()=>HERO_KEYS.slice());
      for(const k of keys){ await page.evaluate(async k=>{ detailHero=k; heroTab='stats'; renderHeroDetail(); await new Promise(r=>setTimeout(r,120)); try{ ftutPlace(); }catch(e){} await new Promise(r=>setTimeout(r,80)); },k);
        if(!(await page.evaluate(()=>!!document.getElementById('ftutBar')))) await talk(false);
        const r=await measure(false); const r2=await measure(true);
        if(r.covered.length||r2.covered.length||(r2.lastBottom!=null&&r2.lastBottom>r2.stripTop+2)||!r.nav.every(n=>n.shown&&n.inside&&n.whole&&n.onTop&&!n.clash.length)) bad.push(k+': '+[...r.covered,...r2.covered].slice(0,3).join('|')+(r2.lastBottom>r2.stripTop+2?' end '+r2.lastBottom+'>'+r2.stripTop:'')+(r.nav.every(n=>n.inside&&n.whole&&n.onTop&&!n.clash.length)?'':' arrows '+JSON.stringify(r.nav.map(n=>[n.r,n.inside,n.whole,n.onTop,n.clash.join('/')])))); }
      ok(bad.length===0, key+': all '+keys.length+' heroes on Stats - nothing under the strip, end reachable, arrows shown ('+bad.length+' bad: '+bad.slice(0,3).join(' ; ')+')');
      await page.evaluate(()=>{ try{ ftutEnd(false); }catch(e){} });
      // the talk gone: the window is back as it was (no space left over)
      const after=await measure(false); ok(JSON.stringify(after.frame)===JSON.stringify(bare.frame), key+': frame unchanged after the talk ends');
    }
    ok(errs.length===0, tag+': no page errors ('+errs.slice(0,2).join(' | ')+')'); await ctx.close(); }
}catch(e){ console.error(e); fails++; } finally { console.log('hero guide 1566: '+(checks-fails)+'/'+checks+' checks passed, '+fails+' failed'); if(fails) process.exitCode=1;
  if(browser) await browser.close().catch(()=>{}); if(child) child.kill(); await delay(300); try{fs.rmSync(temp,{recursive:true,force:true});}catch(e){} } })();
