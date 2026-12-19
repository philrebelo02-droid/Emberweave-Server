'use strict';
/* Phil 17 Dec 2026: "make sure the comments lead you to where to click, and that click also prompts the next voice"; "If its just a line explaining
   something it doesn't need to glow anything to click"; "Make sure they are in order though"; "The lines should come out when it makes sense. You
   won't have a trials prompt at level 8". Plan: 5 Crew/Claude/VOICE CHAIN PLAN 17DEC2026.md.
   1. Data (no browser): every chain line has its clip file (assets/audio/voice/chain/<clip>.m4a), its words, its speaker = the clip's speaker; the
      clips Phil still has to look at (NEEDS PHIL) are not in; tap lines name a target, explain lines name none; per screen: no tap line after a tip.
   2. Unlock gating (browser, the real page functions): at every level 1-80, every line the chain would play on any screen (every hero tab, City Wall
      and Witches Hut) is open at that level - never before its level; the Diamond Wish lines wait for the Diamond Wish, the guild lines for a guild,
      Elite for 10 Normal clears. Level 8: no Island of Trials / Arena / Vault line anywhere.
   3. The chain in the real game, phone 857x396 and PC 1280x720: base map -> Shady Market line (no glow, it only explains) -> Next -> "Open Shady
      Market" line -> once it has spoken, the Shady Market plate glows -> tap it -> inside, the next line plays (never "open Shady Market" inside).
      Then Bulletin Board: plate glows -> tap -> inside, explain line -> Next -> Arena tab glows -> tap -> Guilds tab glows -> tap -> last line.
      Walking into a screen on your own skips its "open X" lines; a missing target never lights and Next still moves on; Skip ends the chain.
   Each run records a video (phone + PC) and a timeline of when each clip played: printed as "@@VIDEO <name> <base64 webm>" and
   "@@TL <name> <json>" so the cluster job output carries the proof. Exit 0 = all passed. */
const fs=require('fs'), path=require('path'), os=require('os');
const ROOT=path.join(__dirname,'..');
const HTML=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
let pass=0, fail=0; const ok=(c,msg,v)=>{ console.log((c?'  ok   ':'  ✗ ')+msg+(v!==undefined?'  ['+(typeof v==='string'?v:JSON.stringify(v))+']':'')); c?pass++:fail++; return c; };

/* ---------- 1. data ---------- */
const a=HTML.indexOf('const VC_CHAINS='), b=HTML.indexOf('/* priority when several');
ok(a>0&&b>a,'the page has the voice chain table');
let CH={};
try{ const G={},VC={tapped:{}}; const _ftPots=()=>0, WALL_UNLOCK_LEVEL=20, ACADEMY_UNLOCK_LEVEL=20, _vcGem=()=>0, _vcGuild=()=>0, _vcTab=()=>()=>0, _vcWallTab=()=>0, _vcHutTab=()=>0, _vcHutHurt=()=>0;
  CH=eval('('+HTML.slice(a,b).replace('const VC_CHAINS=','').trim().replace(/;$/,'')+')'); }catch(e){ ok(false,'the chain table parses',e.message); }
const lines=[]; for(const k of Object.keys(CH)) CH[k].lines.forEach(([c,say,o],i)=>lines.push({k,c,say,o:o||{},i}));
ok(lines.length>=130,'the chains hold the approved clips',lines.length);
const dir=path.join(ROOT,'assets','audio','voice','chain');
const miss=lines.filter(L=>{ try{ return fs.statSync(path.join(dir,L.c+'.m4a')).size<8000; }catch(e){ return true; } }).map(L=>L.c);
ok(miss.length===0,'every line has its clip file (assets/audio/voice/chain/<clip>.m4a)',miss.slice(0,8));
const extra=fs.existsSync(dir)?fs.readdirSync(dir).filter(f=>!lines.some(L=>L.c+'.m4a'===f)):[];
ok(extra.length===0,'no clip file that no line uses',extra.slice(0,8));
ok(new Set(lines.map(L=>L.c)).size===lines.length,'no clip used twice');
const SPK=['vael','vireo','sylthaine','vex'];
ok(lines.every(L=>SPK.includes(L.c.split('_')[0])&&typeof L.say==='string'&&L.say.length>=12),'every line has its words and one of the four guide speakers');
const NEEDS=['vireo_market_01','vireo_shadymarket_05','vael_world_04','vex_world_04','vireo_world_04','sylthaine_world_04','vael_guild_05','vex_guild_05','vireo_guild_05','sylthaine_guild_05'];
const heldIn=lines.filter(L=>NEEDS.includes(L.c)||/_(market_01|world_04|guild_05)$/.test(L.c)).map(L=>L.c);
ok(heldIn.length===0,'the clips waiting on Phil (Market 1, World 4, Guild 5) are not in',heldIn);
const tapWord=/\b(tap|open|pick|select|choose)\b/i;
const NO_SEL=['vireo_world_03'];   /* world mines have no fixed spot to light (they move with the map): Next moves on */
const tapNoTarget=lines.filter(L=>!L.o.tap&&!NO_SEL.includes(L.c)&&/^(tap|now tap|open|select|pick)\b/i.test(L.say)).map(L=>L.c);
ok(tapNoTarget.length===0,'every line that opens with "Tap / Open / Pick" lights its target',tapNoTarget);
ok(lines.filter(L=>L.o.tap).every(L=>tapWord.test(L.say)),'a line lights something only when it tells you to tap / open / pick it',lines.filter(L=>L.o.tap&&!tapWord.test(L.say)).map(L=>L.c));
/* remade clips play their newest take: VC_CLIP_V stamps each remake's version (tools/voice_chain_sync.js); where the remake folder is reachable (crew
   PC), the game holds the newest _vN of each - a v3 dropped in without a sync fails here */
const cv=/const VC_CLIP_V=(\{[^}]*\});/.exec(HTML); let CV=null; try{ CV=Function('return '+cv[1])(); }catch(e){}
ok(CV&&['vex_guild_02','sylthaine_wish_04','sylthaine_forge_03'].every(c=>Number.isInteger(CV[c])&&CV[c]>=2)&&/VC_CLIP_V\[c\]\|\|VC_V/.test(HTML),'remade clips carry their own version in the sound address (phones fetch a new take)',CV);
{ const R=process.env.VC_REMAKES||path.join(ROOT,'..','..','..','..','5 Crew','Claude','vo-remakes-1216');   /* the crew's remake folder beside the code repos (absent on a CT: skipped) */
  if(fs.existsSync(R)){ const r=require('child_process').spawnSync(process.execPath,[path.join(ROOT,'tools','voice_chain_sync.js'),R,'--check'],{encoding:'utf8'});
    ok(r.status===0,'the game holds the newest take of every remade clip (v3 over v2)',(r.stdout||'').trim().split(/\r?\n/)); }
  else console.log('  (remake folder not on this machine: newest-take check runs on the crew PC)'); }
/* no clip length is written anywhere: the game waits for the sound to end */
ok(!/(dur|len|ms)\s*:\s*\d{3,}/i.test(HTML.slice(a,b)),'no clip length is hard-coded in the chain table');
/* the remakes Phil approved (17 Dec) are the clips in use */
const rem={vex_guild_02:'Contribute to grow your guild',sylthaine_wish_04:'fragments of a hero',sylthaine_forge_03:'temper thirty'};
ok(Object.entries(rem).every(([c,w])=>{ const L=lines.find(x=>x.c===c); return L&&L.say.includes(w); }),'the three approved remakes (Guild 2, Wish 4, Forge 3) are in with their new words');
/* the two Vex retakes Phil approved on 18 Dec 2026 are in, with the retake's words (the old takes said "Two stacks cost gold" / "Stock stays the same") */
const rt={vex_market_02:['market','Glyph fragments cost gold. Hero fragments and finished glyphs cost diamonds.'],vex_shadymarket_05:['shadymarket','The Shady Market gets new offers every day.']};
for(const [c,[k,w]] of Object.entries(rt)){ const L=lines.find(x=>x.c===c); ok(L&&L.k===k&&L.say.includes(w)&&!L.o.tap,c+': the 18 Dec retake plays in its own shop with its own words',L&&L.say);
  let sz=0; try{ sz=fs.statSync(path.join(ROOT,'assets','img','ui','guides','talk-v1',c+'.webm')).size; }catch(e){} ok(sz>100000,c+': has its talking picture',sz); }
/* player text never names another game: the words are ours only */
ok(!lines.some(L=>/\b(osrs|runescape|warcraft|clash|league of legends|afk arena|raid shadow)\b/i.test(L.say)),'no line names another game');
/* order: within a screen, the "what is this" line first; a later-unlock line never sits before an earlier one on the same screen */
const badOrder=[]; for(const k of Object.keys(CH)){ let last=0; CH[k].lines.forEach(([c,s,o])=>{ const lv=(o&&o.lv)|0; if(lv&&lv<last) badOrder.push(c); if(lv) last=Math.max(last,lv); }); }
ok(badOrder.length===0,'on each screen a later-unlock line never comes before an earlier-unlock one',badOrder);

/* each clip's length from its mp4 header (mvhd), for the stand-in player below */
const DUR={}; for(const L of lines){ try{ const f=fs.readFileSync(path.join(dir,L.c+'.m4a')); const i=f.indexOf('mvhd'); const v=f[i+4];
  const ts=v?f.readUInt32BE(i+24):f.readUInt32BE(i+16), du=v?Number(f.readBigUInt64BE(i+28)):f.readUInt32BE(i+20); DUR[L.c]=Math.round(du/ts*1000); }catch(e){} }
ok(Object.keys(DUR).length===lines.length&&Object.values(DUR).every(d=>d>1500&&d<20000),'every clip is a real spoken line (1.5-20 s)',Object.values(DUR).length);

/* ---------- 2 + 3. the real page ---------- */
if(process.argv.includes('--static')){ console.log('test_voice_chain_1554.js: PASS: '+pass+'  FAIL: '+fail); process.exitCode=fail?1:0; return; }
const H=require('./helpers/screens-1450.js');
const OUT=process.env.VC_PROOF||'';
const wait=H.wait;
const bar=pg=>pg.evaluate(()=>{ const b=document.getElementById('ftutBar'); if(!b) return null; return {guide:b.dataset.guide,clip:b.dataset.clip||'',text:(b.querySelector('.ftut-text')||{}).textContent||'',
  next:(b.querySelector('.ftut-next')||{}).textContent||'',glow:[...document.querySelectorAll('.vc-glow')].map(e=>(e.textContent||'').trim().slice(0,30)),state:state}; });
async function waitFor(pg,fn,ms,arg){ const end=Date.now()+ms; while(Date.now()<end){ const r=await pg.evaluate(fn,arg).catch(()=>null); if(r) return r; await wait(150); } return null; }
const waitClip=(pg,clip,ms)=>waitFor(pg,c=>{ const b=document.getElementById('ftutBar'); return b&&b.dataset.clip===c?{clip:c}:null; },ms||9000,clip);
const waitGlow=(pg,ms)=>waitFor(pg,()=>{ const e=document.querySelector('.vc-glow'); const L=document.getElementById('ftutGuideGlow'); return e?{txt:(e.textContent||'').trim().slice(0,40),tag:e.tagName,cls:e.className.slice(0,60),bronze:!!(L&&L.querySelector('canvas')),shown:!!(L&&L.querySelector('canvas')&&!L.querySelector('canvas').hidden)}:null; },ms||20000);
/* every chain screen marked heard except `keep` (lines already heard stay heard: a heard line never plays again) */
/* every page here signs in as the same seeded player: a page leaves that player's heard lines empty in the cloud before it closes, so the next page
   starts fresh (heard lines stay heard within a page - that is what the tests check) */
const leaveClean=async pg=>{ await pg.evaluate(()=>{ if(FTUT.cur) ftutEnd(false); G.ftutSeen={}; VC.pend={}; try{ saveG(); flushCloud(); }catch(e){} }).catch(()=>{}); await wait(1500); };
const onlyChain=(pg,keep)=>pg.evaluate(keep=>{ if(FTUT.cur) ftutEnd(false); G.ftutOff=false; G.ftutSeen=G.ftutSeen||{};
  /* the chains kept start fresh (an earlier onlyChain marked them heard to keep them quiet); lines heard from here on stay heard */
  keep.forEach(k=>{ delete G.ftutSeen[k]; (VC_CHAINS[k]?VC_CHAINS[k].L:[]).forEach(L=>{ delete G.ftutSeen['vc:'+L.c]; }); });
  Object.keys(VC_CHAINS).filter(k=>!keep.includes(k)).forEach(k=>{ G.ftutSeen[k]=1; VC_CHAINS[k].L.forEach(L=>{ G.ftutSeen['vc:'+L.c]=1; }); });
  Object.keys(FTUT_LINES).filter(k=>!keep.includes(k)).forEach(k=>{ G.ftutSeen[k]=1; }); VC.hubDone=false; VC.cont=null; VC.tapped={}; },keep);
async function tapGlow(pg){ await wait(2500);   /* hold on the glow so the proof video shows it */
  const loc=pg.locator('.vc-glow').first(); await loc.click({timeout:8000}); }
/* the glow against its target, in screen pixels, plus a close-up shot of both (taken 1.2 s into the glow, at full strength) for the phone / PC
   side-by-side: printed as "@@SHOT glow-<name>-<tag> <base64 png>" */
const GLOW={};
async function glowShot(pg,tag,name){ await wait(1200);
  const m=await pg.evaluate(()=>{ const e=document.querySelector('.vc-glow'), c=document.querySelector('#ftutGuideGlow canvas'); if(!e||!c) return null;
    const a=e.getBoundingClientRect(), b=c.getBoundingClientRect(); return {tw:a.width,th:a.height,cw:b.width,ch:b.height,x:a.left,y:a.top,hidden:c.hidden,vw:innerWidth,vh:innerHeight}; });
  if(!m) return null; m.rw=+(m.cw/m.tw).toFixed(3); m.rh=+(m.ch/m.th).toFixed(3);
  const pad=Math.max(m.tw*0.6,m.th*1.6,40), x=Math.max(0,m.x-pad), y=Math.max(0,m.y-pad), w=Math.min(m.vw-x,m.tw+2*pad), h=Math.min(m.vh-y,m.th+2*pad);
  try{ const b=await pg.screenshot({type:'png',clip:{x,y,width:w,height:h}}); console.log('@@SHOT glow-'+name+'-'+tag+' '+b.toString('base64')); }catch(e){}
  (GLOW[name]=GLOW[name]||{})[tag]=m; return m; }

/* clip play / glow timeline, page side (for the proof video's sound track and the "glow after the line ends" check) */
const HOOK=()=>{ if(window._vcTL) return; window._vcTL=[];
  const P=window.ftutVoicePlay; window.ftutVoicePlay=function(k,v,onEnd){ const r=P.apply(this,arguments); if(String(k).startsWith('vc.')) _vcTL.push({t:Date.now(),ev:'play',clip:k.slice(3),ok:r}); return r; };
  const W=window.vcGlowOn; window.vcGlowOn=function(el){ _vcTL.push({t:Date.now(),ev:'glow',clip:(FTUT.cur&&FTUT.cur.vc&&FTUT.cur.vc.c)||(VC.want&&VC.want.L.c)||'',speaking:!!(_ftutVo.a&&!_ftutVo.a.paused&&!_ftutVo.a.ended)}); return W.apply(this,arguments); }; };

async function chainRun(srv,tag,w,h,touch){
  const vdir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-vc-')); let t0=Date.now();
  const pg=await H.game(srv.port,{w,h,touch,dpr:1,ctxOpt:{recordVideo:{dir:vdir,size:{width:w,height:h}}}});   /* dpr 1: a recorded page at dpr 2 fills only a corner of the video */
  const errs=pg._errs; await H.clean(pg);
  await pg.evaluate(()=>{ SND_MUTE.on=false; try{ SND.cfg.voice.on=true; }catch(e){} G.ftutSeen={}; VC.pend={}; G.tutDone=true; G.tutSkipped=true; try{ _whatsNewDone=true; }catch(e){} document.querySelectorAll('#patchNotesOv,#tutOffer').forEach(n=>n.remove()); try{ saveG(); flushCloud(); }catch(e){} });
  await pg.evaluate(HOOK);
  /* phone proof: the page recorder films a phone-size page scaled into a corner, so the phone side of the proof is real screenshots (~3 a second) */
  const frames=[]; let rec=!!touch; const recDone=(async()=>{ while(rec&&!pg.isClosed()){ const st=Date.now(); try{ const b=await pg.screenshot({type:'jpeg',quality:62}); frames.push([st-t0,b.toString('base64')]); }catch(e){} await wait(Math.max(0,330-(Date.now()-st))); } })();
  /* the test browser (open-source Chromium) has no AAC decoder: phones and Chrome do. Then a stand-in player "speaks" each clip for its real length,
     so the glow timing is still the real one (the proof video carries the real sound, laid in at these times). */
  const aac=await pg.evaluate(()=>!!new Audio().canPlayType('audio/mp4; codecs="mp4a.40.2"'));
  /* _vcAct counts chain clips sounding at once (max must stay 1) */
  if(!aac) await pg.evaluate(D=>{ const R=window.Audio; window._vcAct={n:0,max:0}; window.Audio=function(src){ const m=/voice\/chain\/([a-z_0-9]+)\.m4a/.exec(String(src||'')); if(!m) return new R(src);
      const on=()=>{ _vcAct.n++; _vcAct.max=Math.max(_vcAct.max,_vcAct.n); }, off=()=>{ _vcAct.n--; };
      const a={src,paused:true,ended:false,muted:false,volume:1,preload:'',currentTime:0,onended:null,_t:0,
        play(){ if(a.paused) on(); a.paused=false; a.ended=false; clearTimeout(a._t); a._t=setTimeout(()=>{ if(!a.paused) off(); a.ended=true; a.paused=true; a.onended&&a.onended(); },D[m[1]]||3000); return Promise.resolve(); },
        pause(){ if(!a.paused) off(); a.paused=true; clearTimeout(a._t); }, removeAttribute(){}, load(){}, addEventListener(){}, removeEventListener(){} }; return a; }; },DUR);
  console.log('  (clip sound: '+(aac?'decoded by the browser':'stand-in player, real clip lengths')+')');
  /* v1578: the lines speak through the talking picture (talk-v1/<clip>.webm), not the sound file, so those players are counted as well: every video that
     plays a talk clip is watched (also once it has left the page), and _vcAct.max is the most that ever spoke at the same moment */
  await pg.evaluate(()=>{ const A=window._vcAct||(window._vcAct={n:0,max:0}); A.video=0; const S=new Set(), P=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){ if(/talk-v1\/[a-z_0-9]+\.webm/.test(this.src||'')){ S.add(this); A.video++; } return P.apply(this,arguments); };
    setInterval(()=>{ let n=A.n; S.forEach(v=>{ if(!v.paused&&!v.ended&&v.currentTime>0&&/talk-v1/.test(v.src||'')) n++; }); A.max=Math.max(A.max,n); },40); });
  STAGE=tag+' shady';
  /* -- Shady Market from the base map -- */
  await pg.evaluate(()=>show('arena')); await wait(300);
  await onlyChain(pg,['shadymarket']); await pg.evaluate(()=>{ closePopout&&closePopout(); show('home'); });
  const s1=await waitClip(pg,'vireo_shadymarket_01',9000); const b1=await bar(pg);
  ok(!!s1&&b1.state==='home',tag+': on the base map the Shady Market talk starts with its first line',b1);
  await wait(800); const g1=await pg.evaluate(()=>document.querySelectorAll('.vc-glow').length);
  ok(g1===0,tag+': a line that only explains lights nothing',g1);
  await wait(3500); await pg.click('#ftutBar .ftut-next');
  const s2=await waitClip(pg,'vex_shadymarket_02',4000); const b2=await bar(pg);
  ok(!!s2&&/Open Shady Market/.test(b2.text),tag+': Next plays "Open Shady Market" on the base map',b2&&b2.text);
  const gl=await waitGlow(pg,20000);
  ok(gl&&gl.txt.includes('Shady Market'),tag+': once the line has spoken, the Shady Market plate glows',gl);
  await wait(500); const gl2=await waitGlow(pg,2000);
  ok(gl2&&gl2.bronze&&gl2.shown,tag+': the glow is the approved Ember Bronze glow (guideGlow), drawn on screen',gl2);
  await glowShot(pg,tag,'shady');
  const tl1=await pg.evaluate(()=>_vcTL.slice()); const gEv=tl1.find(e=>e.ev==='glow'&&e.clip==='vex_shadymarket_02');
  const pEv=tl1.filter(e=>e.ev==='play'&&e.clip==='vex_shadymarket_02').pop();
  ok(gEv&&!gEv.speaking&&pEv&&gEv.t-pEv.t>=DUR.vex_shadymarket_02-250,tag+': the glow comes after the line ends, not during it',{after_ms:gEv&&pEv?gEv.t-pEv.t:null,clip_ms:DUR.vex_shadymarket_02});
  await tapGlow(pg);
  const s3=await waitClip(pg,'vael_shadymarket_03',9000); const b3=await bar(pg);
  ok(!!s3&&b3.state==='shadymarket',tag+': tapping the glowing plate opens the Shady Market and plays the next line there',b3);
  ok(b3&&!/Open Shady Market/i.test(b3.text),tag+': inside the Shady Market nobody says "open Shady Market"',b3&&b3.text);
  await wait(3000); await pg.click('#ftutBar .ftut-skip'); await wait(400);
  const sk=await pg.evaluate(()=>({bar:!!document.getElementById('ftutBar'),seen:['vael_shadymarket_03','sylthaine_shadymarket_04','sylthaine_market_04'].every(c=>G.ftutSeen['vc:'+c])}));
  ok(!sk.bar&&sk.seen,tag+': Skip closes the talk and the rest of the chain counts as heard',sk);
  STAGE=tag+' bulletin';
  /* -- Bulletin Board: plate -> inside -> Arena tab -> Guilds tab -- */
  /* still inside the Shady Market: straight back to the base map (walking into the Arena here would count the Board's 'open' lines as heard) */
  await onlyChain(pg,['rankings']); await pg.evaluate(()=>show('home'));
  const r1=await waitClip(pg,'vael_rankings_01',9000);
  const why=r1?null:await pg.evaluate(()=>{ let pick=null, blk=null; try{ const L=vcPick('home'); pick=L&&L.c; }catch(e){ pick='err '+e.message; } try{ const h=ftutHost('home'); blk=h?ftutBlocked(h):'no host'; }catch(e){ blk='err '+e.message; }
    const b=document.getElementById('ftutBar'); return {state,popout:typeof _popout!=='undefined'?_popout:'',bar:b?b.dataset.guide+'/'+(b.dataset.clip||''):'',cur:FTUT.cur?FTUT.cur.k:'',pick,blocked:blk,busy:vcBusy(),vo:_ftutVo.key||'',hubDone:VC.hubDone,trail:VC.trail,cont:VC.cont,
      seen:Object.keys(G.ftutSeen||{}).filter(k=>/rankings/.test(k)),off:G.ftutOff,allowed:typeof ftutAllowed==='function'?ftutAllowed():null,ovl:[...document.querySelectorAll('.modal.active,[id$=Ov],[id$=Modal].active')].map(e=>e.id||e.className).slice(0,6)}; });
  ok(!!r1,tag+': Bulletin Board talk starts on the base map',why);
  if(!r1) throw new Error('no Bulletin Board talk - state above');
  await wait(2500); await pg.click('#ftutBar .ftut-next');
  ok(!!await waitClip(pg,'vex_rankings_02',4000),tag+': "open the Bulletin Board" plays on the base map');
  const gb=await waitGlow(pg,20000); ok(gb&&gb.txt.includes('Bulletin Board'),tag+': the Bulletin Board plate glows after the line',gb);
  await tapGlow(pg);
  const r3=await waitClip(pg,'vireo_rankings_03',12000); const br3=await bar(pg);
  ok(!!r3&&br3.state==='rankings'&&br3.glow.length===0,tag+': inside, the board explains itself (nothing lit)',br3);
  await wait(3500); await pg.click('#ftutBar .ftut-next');
  ok(!!await waitClip(pg,'sylthaine_rankings_04',4000),tag+': Next plays "pick a board like Arena"');
  const ga=await waitGlow(pg,20000); ok(ga&&/Arena/.test(ga.txt),tag+': the Arena tab glows',ga);
  await glowShot(pg,tag,'arena-tab');
  await tapGlow(pg);
  ok(!!await waitClip(pg,'vex_rankings_05',6000),tag+': tapping the glowing Arena tab plays the next line');
  const gg=await waitGlow(pg,20000); ok(gg&&/Guild/.test(gg.txt),tag+': the Guilds tab glows',gg);
  await tapGlow(pg);
  const r6=await waitClip(pg,'vael_rankings_06',6000); const br6=await bar(pg);
  const doneTxt=await pg.evaluate(()=>t('ftut.done'));
  ok(!!r6&&br6.glow.length===0&&br6.next===doneTxt,tag+': tapping Guilds plays the last line (nothing lit, the end button)',br6);
  await wait(4000); await pg.click('#ftutBar .ftut-next'); await wait(500);
  const end=await pg.evaluate(()=>({bar:!!document.getElementById('ftutBar'),done:!!G.ftutSeen.rankings,all:VC_CHAINS.rankings.L.every(L=>G.ftutSeen['vc:'+L.c])}));
  ok(!end.bar&&end.done&&end.all,tag+': Done closes it; the whole Bulletin Board talk is heard',end);
  STAGE=tag+' walk-in';
  /* -- walking in on your own: the "open X" lines are skipped -- */
  await onlyChain(pg,['arena']); await pg.evaluate(()=>{ VC.hubDone=true; show('home'); }); await wait(1500);
  ok(!(await bar(pg)),tag+': one base-map talk per visit (none after the hub already talked)');
  await pg.evaluate(()=>show('arena'));
  const ar=await waitFor(pg,()=>{ const b=document.getElementById('ftutBar'); return b&&b.dataset.clip||null; },9000);
  const ars=await pg.evaluate(()=>({o1:!!G.ftutSeen['vc:vireo_arena_01'],o2:!!G.ftutSeen['vc:vael_arena_02'],o3:!!G.ftutSeen['vc:vex_arena_03']}));
  ok(ar==='vex_arena_03'&&ars.o1&&ars.o2&&ars.o3,tag+': walking into the Arena on your own skips its "open Arena" lines and starts inside; heard from the moment it starts',{clip:ar,seen:ars});
  await wait(DUR.vex_arena_03+300); await pg.click('#ftutBar .ftut-skip'); await wait(400);
  STAGE=tag+' hub-then-temple';
  /* a base-map line is talking and you walk into another building yourself: the line speaks to its end, then that building's own line starts */
  await pg.evaluate(()=>show('arena')); await wait(300);
  await onlyChain(pg,['watchtower','temple','wishing','market','dungeon']); await pg.evaluate(()=>{ VC.hubDone=false; show('home'); });
  const hs=await waitClip(pg,'vireo_watchtower_01',9000);
  await wait(600); await pg.evaluate(()=>show('temple')); await wait(700);
  const mid=await pg.evaluate(()=>({speaking:vcBusy(),clip:(document.getElementById('ftutBar')||{dataset:{}}).dataset.clip||''}));
  ok(!!hs&&mid.speaking&&mid.clip!=='vireo_temple_01',tag+': leaving the base map mid-line: that line speaks on, the Temple line waits',mid);
  const tc=await waitClip(pg,'vireo_temple_01',DUR.vireo_watchtower_01+6000);
  const tlw=await pg.evaluate(()=>_vcTL.slice()); const pw=tlw.find(e=>e.ev==='play'&&e.clip==='vireo_watchtower_01'), pt=tlw.find(e=>e.ev==='play'&&e.clip==='vireo_temple_01');
  ok(!!tc&&pw&&pt&&pt.t-pw.t>=DUR.vireo_watchtower_01-300,tag+': the Temple line starts only after the base-map line has ended',{gap_ms:pw&&pt?pt.t-pw.t:null,line_ms:DUR.vireo_watchtower_01});
  STAGE=tag+' rapid';
  /* rapid screen changes: never two lines at once, never a heard line again */
  await wait(1000);
  for(const s of ['home','wishing','market','home','dungeon','wishing','home','market']){ await pg.evaluate(s=>show(s),s); await wait(150); }
  await wait(22000);
  const tl=await pg.evaluate(()=>_vcTL.slice());
  const plays=tl.filter(e=>e.ev==='play').map(e=>e.clip), dup=plays.filter((c,i)=>plays.indexOf(c)!==i);
  const act=await pg.evaluate(()=>window._vcAct||null);
  ok(dup.length===0,tag+': no line ever plays twice in the whole run (heard lines are kept)',{plays:plays.length,dup});
  ok(!!act&&act.max===1,tag+': rapid screen changes never sound two lines at once',act);
  const ov=[]; tl.filter(e=>e.ev==='play').forEach((e,i,a)=>{ if(i&&e.t-a[i-1].t<300) ov.push(a[i-1].clip+'>'+e.clip); });
  ok(ov.length===0,tag+': lines never start on top of each other (each waits for the one before, or Next / Skip)',ov);
  await pg.evaluate(()=>{ if(FTUT.cur) ftutEnd(false); }); await wait(300);
  ok(errs.length===0,tag+': no page errors',errs.slice(0,3));
  rec=false; await recDone; for(const [ms,b64] of frames) console.log('@@FRAME '+tag+' '+ms+' '+b64);
  await leaveClean(pg); const vid=pg.video(); await pg._ctx.close(); let vp=null; try{ vp=await vid.path(); }catch(e){}
  const vb=vp&&fs.existsSync(vp)?fs.readFileSync(vp):null;
  STAGE=tag+' timeline';
  /* the timeline in ms from the start of the video */
  const TL=tl.map(e=>Object.assign({},e,{ms:e.t-t0}));
  console.log('@@TL '+tag+' '+JSON.stringify(TL));
  if(vb){ console.log('@@VIDEO '+tag+' '+vb.toString('base64')); if(OUT){ fs.mkdirSync(OUT,{recursive:true}); fs.writeFileSync(path.join(OUT,tag+'.webm'),vb); fs.writeFileSync(path.join(OUT,tag+'.tl.json'),JSON.stringify(TL)); } }
  try{ fs.rmSync(vdir,{recursive:true,force:true}); }catch(e){}
}

/* a target that is not on screen never lights and holds nothing up: Next moves on (own page, not in the proof) */
async function missingTarget(srv){
  const pg=await H.game(srv.port,{w:1280,h:720}); await H.clean(pg);
  await pg.evaluate(()=>{ G.ftutOff=false; G.tutDone=true; G.tutSkipped=true; G.ftutSeen={}; document.querySelectorAll('#patchNotesOv,#tutOffer').forEach(n=>n.remove());
    Object.keys(FTUT_LINES).forEach(k=>{ if(k!=='rankings') G.ftutSeen[k]=1; }); Object.values(VC_LINE).forEach(L=>{ if(!['sylthaine_rankings_04','vex_rankings_05','vael_rankings_06'].includes(L.c)) G.ftutSeen['vc:'+L.c]=1; });
    const L=VC_LINE.sylthaine_rankings_04; L._t=L.tap; L.tap=['#vcNoSuchThing']; show('rankings'); });
  const s=await waitClip(pg,'sylthaine_rankings_04',12000);
  await wait(9000); const none=await pg.evaluate(()=>document.querySelectorAll('.vc-glow').length);
  ok(!!s&&none===0,'a target that is missing never lights (the talk does not wait on it)',{started:!!s,lit:none});
  await pg.click('#ftutBar .ftut-next'); ok(!!await waitClip(pg,'vex_rankings_05',4000),'Next moves on past a missing target');
  await pg.evaluate(()=>{ const L=VC_LINE.sylthaine_rankings_04; L.tap=L._t; delete L._t; if(FTUT.cur) ftutEnd(false); G.ftutSeen={}; saveG(); try{ flushCloud(); }catch(e){} });
  STAGE='missingTarget hut';
  /* the Witches Hut talk on the wall's Hut tab, walked in from the base map with a base-map line still up (as tests/test_guide_clear_1377.js does) */
  await pg.evaluate(()=>{ if(FTUT.cur) ftutEnd(false); G.ftutSeen={}; show('home'); }); await wait(500);
  await pg.evaluate(()=>{ G.ftutSeen={}; FTUT_GUIDES.forEach(x=>{ if(x.k!=='hut') G.ftutSeen[x.k]=1; }); WALL_TAB='cauldron'; show('wall'); });
  const trace=[]; let hut=null;
  for(let i=0;i<20&&!hut;i++){ await wait(500); const st=await pg.evaluate(()=>{ const b=document.getElementById('ftutBar');
      return {bar:b?b.dataset.guide+'/'+(b.dataset.clip||'')+(b.classList.contains('ftut-hold')?'/hold':''):'',cur:FTUT.cur?FTUT.cur.k:'',busy:vcBusy(),vo:_ftutVo.key||'',paused:_ftutVo.a?_ftutVo.a.paused:null,state,popout:_popout||'',tab:WALL_TAB,host:!!ftutHost('wall'),allowed:ftutAllowed()}; });
    trace.push(st); if(/^hut\//.test(st.bar)&&!/hold/.test(st.bar)) hut=st; }
  ok(!!hut,'the Witches Hut talk starts on the Hut tab, walked in from the base map',hut||trace.slice(-4));
  await pg.evaluate(()=>{ if(FTUT.cur) ftutEnd(false); G.ftutSeen={}; saveG(); try{ flushCloud(); }catch(e){} });
  await wait(1500); await pg._ctx.close();
}

async function gating(srv){
  const pg=await H.game(srv.port,{w:1280,h:720}); await H.clean(pg);
  const r=await pg.evaluate(()=>{ const out={bad:[],count:{},lv8:[],never:[],gem:null,guild:null,elite:null};
    const keep={pl:window.playerLevel,sv:window.saveG,gem:window.wishGemUnlocked,pc:window.portalCleared}; const guild=G.guild, wf=G.wishGemFirstDone, tab=heroTab, wt=WALL_TAB, pots=G.xpPotions, iwc=window.iwcGet;
    window.saveG=()=>{}; G.ftutOff=false;
    const need=L=>{ const ch=VC_CHAINS[L.k]; const a=(typeof ch.lv==='function'?ch.lv():(ch.lv|0)), b=L.lv|0; return Math.max(a,b); };
    const SCR=['home','market','shadymarket','wishing','rankings','dungeon','arena','skyisland','province','emberdraft','guild','skyfall','watchtower','wall','world','tech','forge','temple','well','campaign','heroesPanel','heroDetail'];
    const heard=new Set();
    try{
      window.wishGemUnlocked=()=>true; window.portalCleared=()=>999; G.guild={id:'g1'}; G.xpPotions={minor:3}; window.iwcGet=(k,m)=>k==='hut'?{heroes:['vael']}:iwc(k,m); G.wishGemFirstDone=false; VC.tapped={vireo_wish_06:1};
      for(let lv=1;lv<=80;lv++){ window.playerLevel=()=>lv; G.ftutSeen={}; let n=0;
        for(const at of SCR) for(const ht of (at==='heroDetail'?['stats','glyphs','skills','equip']:[heroTab])) for(const wt2 of (at==='wall'||at==='home'?['wall','cauldron']:[WALL_TAB])){
          heroTab=ht; WALL_TAB=wt2; for(let i=0;i<60;i++){ VC.hubDone=false; const L=vcPick(at); if(!L) break; n++; heard.add(L.c);
            if(need(L)>lv) out.bad.push(L.c+'@'+lv+'<'+need(L)); if(lv===8) out.lv8.push(L.c); vcMarkLine(L.c); } }
        out.count[lv]=n; }
      out.never=Object.keys(VC_LINE).filter(c=>!heard.has(c)&&!VC_LINE[c].skipIf);   /* a "tap this tab" line is skipped when you are already on that tab */
      /* the conditions: no Diamond Wish yet, no guild, Elite not open */
      window.playerLevel=()=>80; G.ftutSeen={};
      window.wishGemUnlocked=()=>false; out.gem=['vireo_wish_06','vex_wish_08','vael_wish_10','sylthaine_wish_09'].filter(c=>vcLineOpen(VC_LINE[c]));
      G.guild=null; out.guild=['vex_guild_02','vael_guild_03','sylthaine_guild_04'].filter(c=>vcLineOpen(VC_LINE[c])); out.sky=!!vcHead('skyfall');
      window.portalCleared=()=>3; out.elite=!!vcHead('elite');
      VC.tapped={}; window.wishGemUnlocked=()=>true; out.w7=vcLineOpen(VC_LINE.vireo_wish_07);
      /* other languages keep the text guides */
      const lc=LANG.cur; LANG.cur='fr'; out.fr=vcOn(); out.frPick=vcPick('home'); LANG.cur=lc;
      G.ftutOff=true; out.off=vcOn(); G.ftutOff=false;
    } finally { window.playerLevel=keep.pl; window.saveG=keep.sv; window.wishGemUnlocked=keep.gem; window.portalCleared=keep.pc; G.guild=guild; G.wishGemFirstDone=wf; G.xpPotions=pots; window.iwcGet=iwc; heroTab=tab; WALL_TAB=wt; G.ftutSeen={}; VC.tapped={}; }
    return out; });
  ok(r.bad.length===0,'no line ever plays before its unlock level (levels 1-80, every screen, hero tab and wall tab)',r.bad.slice(0,10));
  ok(!r.lv8.some(c=>/_(skyisland|arena|dungeon|province|emberdraft|guild|skyfall|watchtower|wall|world|hut|tech|forge|temple|well|gear)_/.test(c)),'level 8: no Island of Trials / Arena / Vault / any later building line',r.lv8);
  ok(r.never.length===0,'every line does play once its unlock is reached (nothing stranded)',r.never);
  ok(r.count[1]<r.count[80],'more lines open as the level rises',{lv1:r.count[1],lv10:r.count[10],lv25:r.count[25],lv80:r.count[80]});
  ok(r.gem.length===0,'Diamond Wish lines wait until the Diamond Wish is open',r.gem);
  ok(r.guild.length===0,'guild lines (Contribute, Raid, Embassy) wait until you are in a guild',r.guild);
  ok(r.sky===false,'Skyfall lines wait until you are in a guild (a guild war: server.js /api/guild-war/register)');
  ok(r.elite===false,'Elite lines wait until 10 Normal stages are cleared');
  ok(r.w7===false,'"Welcome to the squad" only follows a Diamond Wish tapped from its line');
  ok(r.fr===false&&!r.frPick&&r.off===false,'other languages and "Skip all future dialogue": no voice chain',{fr:r.fr,off:r.off});
  await leaveClean(pg); await pg._ctx.close();
}

let STAGE='start'; const STAGE_T0=Date.now();
setTimeout(()=>{ console.log('  ✗ watchdog: still running after 15 min, stuck at: '+STAGE); console.log('test_voice_chain_1554.js: PASS: '+pass+'  FAIL: '+(fail+1)); process.exit(1); },15*60000).unref();
(async()=>{ let srv=null, seed=null;
  try{
    seed=H.seedDB({vael:60,vireo:60,sylthaine:60,vex:60,lumi:60},u=>{ u.led.camp.cleared=45; u.led.gems=5000; });
    srv=await H.server(seed.file);
    STAGE='gating'; await gating(srv);
    STAGE='chainRun phone'; await chainRun(srv,'phone-857x396',857,396,true);
    STAGE='chainRun pc'; await chainRun(srv,'pc-1280x720',1280,720,false);
    /* after the chain runs: this page's heard lines reach the same account's cloud save and must not leak into the chain runs */
    STAGE='missingTarget'; await missingTarget(srv);
    STAGE='glow compare';
    /* the glow is the same size against its target on phone and PC (Phil approved one look): canvas / target, both ways, within 15% */
    for(const n of Object.keys(GLOW)){ const p=GLOW[n]['phone-857x396'], c=GLOW[n]['pc-1280x720'];
      /* height is compared only when the target has the same shape on both (the Arena tab is 141x26 on a phone, 167x54 on PC - a layout
         difference, not the glow's: its ring is the same ~36 px on both); width always */
      const shape=p&&c?Math.abs((p.tw/p.th)/(c.tw/c.th)-1)<=0.25:false;
      const same=p&&c&&!p.hidden&&!c.hidden&&Math.abs(p.rw/c.rw-1)<=0.15&&(!shape||Math.abs(p.rh/c.rh-1)<=0.15);
      if(p&&c&&!shape) console.log('  note: the '+n+' target is a different shape on phone ('+Math.round(p.tw)+'x'+Math.round(p.th)+') and PC ('+Math.round(c.tw)+'x'+Math.round(c.th)+') - height not compared');
      ok(same,'the '+n+' glow is as big against its target on PC as on phone, and drawn on both',{phone:p&&{target:[Math.round(p.tw),Math.round(p.th)],glow:[Math.round(p.cw),Math.round(p.ch)],rw:p.rw,rh:p.rh},pc:c&&{target:[Math.round(c.tw),Math.round(c.th)],glow:[Math.round(c.cw),Math.round(c.ch)],rw:c.rw,rh:c.rh}}); }
  }catch(e){ console.log('  ✗ test crashed: '+(e&&e.stack||e)); fail++; }
  finally{ await H.closeBrowser(); if(srv) await srv.stop(); try{ if(seed) fs.rmSync(seed.dir,{recursive:true,force:true}); }catch(e){}
    console.log('test_voice_chain_1554.js: PASS: '+pass+'  FAIL: '+fail+'  ('+Math.round((Date.now()-STAGE_T0)/1000)+' s)'); process.exitCode=fail?1:0; setTimeout(()=>process.exit(fail?1:0),3000).unref(); }
})();
