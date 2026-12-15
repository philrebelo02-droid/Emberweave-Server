'use strict';
// v1533 SHOP SCREENS in the real page (Phil's rule: test UI on every path - every view size - before a UI change is done).
// A real server on a free port + temp DB; three test accounts at commander level 5, 35 and 75 (led.px, the same seeding as
// test_shops_1533). Each account opens, in headless Chromium, at phone portrait 390x844 (the game turns itself), phone landscape
// 844x390, tablet 768x1024 and desktop 1920x1080: Market, Shady Market, Arena Shop, Swarm Spire Shop (Items tab), Spire Run
// Upgrades tab and the Diamond shop (Diamonds + Packs tabs). The four shops are full screens and the Diamond shop is a window over
// the town - the game opens none of them as a pop-out, so the full screen / window is the only path. Level 75 also runs in German
// (the long words). For each screen: a screenshot, and asserts -
//   every card's text inside its card (no overflow, no clipped / cut text), no sideways scroll, no two tap targets overlapping, every
//   tap target in view not covered, every slot shows its icon (no broken image), every price visible on its button, SOLD after a real
//   buy (stamp + disabled "Sold" in every size), the restock timer text, the re-roll button where the shop has one (never Shady),
//   the MAX badge + "Max rank" on a maxed Run Upgrade, locked shops show their level note.
// Screenshots + one contact sheet per shop (all sizes side by side, a row per level) go to SHOP_SHOTS_DIR (default: a folder
// under /var/tmp on Linux so the cluster's slot wipe leaves it; the last lines say the host and folder).
const fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const {chromium}=require('playwright');
const ROOT=path.join(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-shopscr1533-')), dbFile=path.join(temp,'db.json');
const STAMP=new Date().toISOString().replace(/[-:]/g,'').replace(/\..*/,'').replace('T','-');
let OUT=process.env.SHOP_SHOTS_DIR||path.join(process.platform==='linux'?'/var/tmp/ew-shopscreens-1533':path.join(os.tmpdir(),'ew-shopscreens-1533'),STAMP);
try{ fs.mkdirSync(OUT,{recursive:true}); fs.chmodSync(OUT,0o777); }catch(e){ OUT=path.join(temp,'shots'); fs.mkdirSync(OUT,{recursive:true}); }
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((res,rej)=>{const s=net.createServer();s.once('error',rej);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
let child,browser,fails=0,checks=0,base;
const ok=(c,msg)=>{ checks++; if(c) console.log('  ok   '+msg); else { fails++; console.log('  FAIL '+msg); } };
const env=port=>({...process.env,DATABASE_URL:'',DB_STORE:'',PORT:String(port),DB_FILE:dbFile,ALLOW_NEW_GUESTS:'1',REG_PER_MIN:'500',REG_ACCOUNTS_PER_IP:'500',RL_MUL:'1000',SIM_WORKERS:'0'});
async function up(){ for(const t0=Date.now();Date.now()-t0<60000;){ try{ if((await fetch(base+'/health')).ok) return; }catch(_){} await delay(150); } throw new Error('server did not start'); }
async function start(port){ child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:env(port),stdio:'ignore',windowsHide:true}); await up(); }
async function stop(){ if(!child) return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; await delay(300); }
const J=async(p,b,tok)=>(await fetch(base+p,{method:b?'POST':'GET',headers:Object.assign({'content-type':'application/json'},tok?{'x-token':tok}:{}),body:b?JSON.stringify(b):undefined})).json();
const srv=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
const INC=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]);
const TOS=(fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8').match(/const TOS_UPDATED='([^']+)'/)||[])[1]||'9999';   // the Terms this build asks for (accepted on this device)
const pxFor=L=>{ let c=0; for(let i=2;i<=L;i++) c+=INC[i-2]; return c; };

const LEVELS=[5,35,75];
const FRAMES={};   // frame thickness by screen|row, then size (v1533 'borders are really stretched')
const SIZES=[['phoneP',390,844,true],['phoneL',844,390,true],['tablet',768,1024,true],['desktop',1920,1080,false]];
/* key, how the game opens it, the element that is the screen, the daily-shop name (null = the Diamond shop) */
const SCREENS=[
  ['market',   "show('market')",                                            '#market',      'market'],
  ['shady',    "show('shadymarket')",                                       '#shadymarket', 'shady'],
  ['arena',    "show('arenaShop')",                                         '#arenaShop',   'arena'],
  ['spire',    "SPIRE_TAB='items'; openSpireShop()",                        '#spireShop',   'spire'],
  ['spireups', "SPIRE_TAB='items'; openSpireShop()",                        '#spireShop',   'spire'],   // then a real tap on the Run Upgrades tab
  ['diamond',  "openHudShop('gem')",                                        '#hudShop',     null],
  ['diamondpacks', "openHudShop('gem')",                                    '#hudShop',     null],      // then a real tap on the Packs tab
];

/* in the page: everything the asserts need about one open shop screen */
function audit([rootSel,shop,key]){
  const root=document.querySelector(rootSel); if(!root) return {missing:true};
  const R=e=>e.getBoundingClientRect();
  const vis=e=>{ if(!e||!e.isConnected) return false; for(let p=e;p&&p.nodeType===1;p=p.parentElement){ const cs=getComputedStyle(p); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; } const r=R(e); return r.width>0.5&&r.height>0.5; };
  const nm=(e)=>(e.id?'#'+e.id:'')+(e.className&&typeof e.className==='string'?'.'+e.className.trim().split(/\s+/).join('.'):'')+(e.dataset&&e.dataset.slot?'[slot='+e.dataset.slot+']':'')+(e.dataset&&e.dataset.up?'[up='+e.dataset.up+']':'');
  const txt=e=>(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim();
  const out={issues:[],cards:0,sold:[],max:[],restock:null,reroll:null,locked:null,tabs:[]};
  const bad=(m)=>{ if(out.issues.length<40) out.issues.push(m); };
  const view={left:0,top:0,right:innerWidth,bottom:innerHeight};
  /* the part of an element no scroll box / the window cuts away */
  const clipRect=e=>{ let r=R(e), c={left:r.left,top:r.top,right:r.right,bottom:r.bottom};
    for(let p=e.parentElement;p&&p!==document.documentElement;p=p.parentElement){ const cs=getComputedStyle(p); if(cs.overflowX!=='visible'||cs.overflowY!=='visible'){ const q=R(p);
        if(cs.overflowX!=='visible'){ c.left=Math.max(c.left,q.left); c.right=Math.min(c.right,q.right); } if(cs.overflowY!=='visible'){ c.top=Math.max(c.top,q.top); c.bottom=Math.min(c.bottom,q.bottom); } } }
    c.left=Math.max(c.left,view.left); c.top=Math.max(c.top,view.top); c.right=Math.min(c.right,view.right); c.bottom=Math.min(c.bottom,view.bottom);
    return c; };
  const area=c=>Math.max(0,c.right-c.left)*Math.max(0,c.bottom-c.top);
  /* sideways scroll: the screen (or its body) wider than the view */
  for(const e of [root,root.querySelector('[id$="Body"]')].filter(Boolean)) if(vis(e)&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflowX!=='hidden') bad('sideways scroll in '+nm(e)+' ('+e.scrollWidth+' > '+e.clientWidth+')');
  /* cards */
  const cards=[...root.querySelectorAll('.merc-offer, .dshop-fx, .dshop-up, .st2-card')].filter(vis); out.cards=cards.length;
  cards.forEach((card,ci)=>{ const cr=R(card), id=nm(card)+'#'+ci;
    // text inside the card, nothing cut
    const tw=document.createTreeWalker(card,NodeFilter.SHOW_TEXT); let n;
    while((n=tw.nextNode())){ if(!n.nodeValue.trim()||!vis(n.parentElement)) continue; const rg=document.createRange(); rg.selectNodeContents(n);
      for(const r of rg.getClientRects()){ if(r.width<1) continue; if(r.left<cr.left-1.5||r.right>cr.right+1.5||r.top<cr.top-1.5||r.bottom>cr.bottom+1.5){ bad(id+': text "'+n.nodeValue.trim().slice(0,40)+'" runs outside its card'); break; } }
      // a word broken across two lines ("Lifebl / oom"): its pieces differ in both line position and start (also on the turned phone view)
      const re=/[^\s\-·]{4,}/g; let m; while((m=re.exec(n.nodeValue))){ const wr=document.createRange(); wr.setStart(n,m.index); wr.setEnd(n,m.index+m[0].length);
        const rs=[...wr.getClientRects()].filter(r=>r.width>0.5&&r.height>0.5); if(rs.length<2) continue;
        const tops=rs.map(r=>r.top), lefts=rs.map(r=>r.left);
        if(Math.max(...tops)-Math.min(...tops)>2&&Math.max(...lefts)-Math.min(...lefts)>2){ bad(id+': the word "'+m[0].slice(0,24)+'" is broken across lines'); break; } } }
    card.querySelectorAll('*').forEach(e=>{ if(!vis(e)||!txt(e)||e.tagName==='IMG') return; const cs=getComputedStyle(e);
      if(cs.overflowX!=='visible'&&e.scrollWidth>e.clientWidth+1) bad(id+': text cut sideways in '+nm(e)+' "'+txt(e).slice(0,40)+'" ('+e.scrollWidth+'>'+e.clientWidth+')');
      if(cs.overflowY!=='visible'&&cs.overflowY!=='auto'&&cs.overflowY!=='scroll'&&e.scrollHeight>e.clientHeight+2) bad(id+': text cut at the bottom in '+nm(e)+' "'+txt(e).slice(0,40)+'"');
      if(e.tagName==='BUTTON'){ const br=R(e); if(br.left<cr.left-1.5||br.right>cr.right+1.5||br.bottom>cr.bottom+1.5||br.top<cr.top-1.5) bad(id+': its button sticks out of the card'); } });
    // the icon
    const well=card.querySelector('.dshop-well,.dshop-fxart,.dshop-upic,.st2-pic');
    if(!well) bad(id+': no icon well');
    else { const pics=[...well.querySelectorAll('img,svg,canvas')].filter(vis); const good=pics.filter(p=>p.tagName!=='IMG'||(p.complete&&p.naturalWidth>0));
      if(!good.length&&!(getComputedStyle(well).backgroundImage||'none').includes('url')) bad(id+': the slot shows no icon'); }
    card.querySelectorAll('img').forEach(im=>{ if(vis(im)&&!(im.complete&&im.naturalWidth>0)) bad(id+': broken image '+(im.getAttribute('src')||'').slice(0,80)); });
    // the price
    const sold=card.classList.contains('sold'), locked=card.classList.contains('locked'), max=card.classList.contains('max');
    if(sold) out.sold.push({slot:card.dataset.slot,stamp:!!card.querySelector('img.dshop-stamp')&&card.querySelector('img.dshop-stamp').naturalWidth>0,btn:txt(card.querySelector('button')||card),dis:!!(card.querySelector('button')||{}).disabled});
    if(max) out.max.push({up:card.dataset.up,badge:(()=>{ const r=card.querySelector('.dshop-maxrib'), sp=r&&r.querySelector('span'); return !!(sp&&sp.textContent.trim()&&sp.scrollWidth<=sp.clientWidth+1&&getComputedStyle(r).backgroundImage.includes('up-max-ribbon')&&card.querySelectorAll('.dshop-pip').length>0); })(),btn:txt(card.querySelector('button')||card),dis:!!(card.querySelector('button')||{}).disabled});
    if(card.classList.contains('st2-card')){ const p=card.querySelector('.st2-price'); if(!p||!vis(p)||!txt(p)) bad(id+': no price'); }
    else if(!sold&&!locked&&!max){ const b=card.querySelector('button'); const t=b?txt(b):'';
      if(!b||!vis(b)) bad(id+': no buy button');
      else if(!/\d/.test(t)) bad(id+': the buy button shows no price ("'+t.slice(0,30)+'")');
      else { const pi=b.querySelector('img'); if(card.classList.contains('dshop-up')?false:(!pi||!(pi.complete&&pi.naturalWidth>0))) bad(id+': the price has no currency icon'); } }
  });
  /* tap targets: none overlapping another, none covered */
  const taps=[...root.querySelectorAll('button,[role="button"],[role="tab"]')].filter(vis).map(e=>({e,c:clipRect(e)})).filter(x=>area(x.c)>16);
  for(let i=0;i<taps.length;i++) for(let j=i+1;j<taps.length;j++){ const a=taps[i], b=taps[j]; if(a.e.contains(b.e)||b.e.contains(a.e)) continue;
    const o={left:Math.max(a.c.left,b.c.left),top:Math.max(a.c.top,b.c.top),right:Math.min(a.c.right,b.c.right),bottom:Math.min(a.c.bottom,b.c.bottom)};
    if(area(o)>6) bad('tap targets overlap: '+nm(a.e)+' "'+txt(a.e).slice(0,24)+'" and '+nm(b.e)+' "'+txt(b.e).slice(0,24)+'" ('+Math.round(area(o))+' px²)'); }
  for(const {e,c} of taps){ const r=R(e); if(c.right-c.left<r.width-1||c.bottom-c.top<r.height-1) continue;   // only the ones fully in view
    const x=(c.left+c.right)/2, y=(c.top+c.bottom)/2, h=document.elementFromPoint(x,y); if(h&&h!==e&&!e.contains(h)&&!(h.contains&&h.contains(e))) bad('tap target covered: '+nm(e)+' "'+txt(e).slice(0,24)+'" under '+nm(h)); }
  /* the shop's own parts */
  if(shop){ const v=(typeof dshopGet==='function')?dshopGet(shop):null; out.locked=v&&v.locked?v.locked:null; out.rerollMax=v?v.rerollMax|0:null;
    const rs=document.getElementById('dshopRestock_'+shop); out.restock=rs&&vis(rs)?txt(rs):null;
    const rr=root.querySelector('.dshop-reroll'); out.reroll=rr&&vis(rr)?txt(rr):null;
    const msg=root.querySelector('.dshop-msg'); out.msg=msg&&vis(msg)?txt(msg):null;
    out.tabs=[...root.querySelectorAll('.dshop-tab')].filter(vis).map(e=>e.dataset.stab+(e.classList.contains('on')?'*':''));
    out.day=v&&v.day; }
  { const GR=e=>(typeof e.ewGameRect==='function')?e.ewGameRect():R(e); const gc=[...root.querySelectorAll('.dshop-grid>.merc-offer')].filter(vis).map(GR);
    const uniq=a=>a.sort((x,y)=>x-y).filter((x,i,arr)=>!i||x-arr[i-1]>4).length; out.grid={cols:uniq(gc.map(r=>r.left)),rows:uniq(gc.map(r=>r.top))}; const gv=(typeof ewGameView==='function'?ewGameView():{width:innerWidth,height:innerHeight}); out.gameW=Math.round(gv.width); out.gameH=Math.round(gv.height);
    /* how much of the view the shop's panel covers (game px) */
    const pe=shop?document.getElementById({market:'marketBody',shady:'shadyBody',arena:'arenaShopBody',spire:'spireShopBody'}[shop]):root.querySelector('.st2-win');
    /* frame thickness as drawn (game px): the Arena / Spire panel line, the Market / Shady holder frame, a slot card's frame - times the big-screen scale */
    if(shop&&pe){ const z=+(pe.dataset.z||1), px=v=>{ const n=parseFloat(v); return isFinite(n)?+(n*z).toFixed(2):null; }, card=root.querySelector('.merc-offer.dshop-card,.dshop-fx');
      const pn=(shop==='arena'||shop==='spire')?root.querySelector('.dshop-panel'):null;
      const bw=cs=>cs.borderImageSource&&cs.borderImageSource!=='none'?cs.borderImageWidth:cs.borderTopWidth;
      out.frame={panel:pn?px(bw(getComputedStyle(pn))):px(getComputedStyle(pe,'::before').borderImageWidth),card:card?px(getComputedStyle(card).borderImageWidth):null,z}; }
    if(pe&&vis(pe)){ const pr=GR(pe); out.cover={w:+(pr.width/gv.width).toFixed(3),h:+(Math.min(pr.bottom,gv.height)-Math.max(pr.top,0))/gv.height}; out.cover.h=+out.cover.h.toFixed(3); }
    if(pe){ const sc=root, cs=getComputedStyle(sc), chain=[]; for(let p=pe;p&&p.nodeType===1&&chain.length<4;p=p.parentElement){ const r=p.getBoundingClientRect(), c=getComputedStyle(p); chain.push((p.id||p.className.toString().split(' ')[0])+':'+Math.round(r.left)+'+'+Math.round(r.width)+' pad '+c.paddingLeft+'/'+c.paddingRight+' maxw '+c.maxWidth); } out.diag=chain.join(' < ')+' | view '+gv.width+' | client '+sc.clientWidth; }
    /* Phil 14 Dec: no foot notes; the currency line as big as the price buttons */
    if(shop){ out.feet=root.querySelectorAll('.dshop-foot,.dshop-note').length; const wl=root.querySelector('.dshop-wallet,.dshop-bal b'); if(wl&&vis(wl)){ const r=GR(wl), cs=getComputedStyle(wl), z=+(pe&&pe.dataset.z||1); out.wallet={px:+(parseFloat(cs.fontSize)*z).toFixed(1),h:+r.height.toFixed(1)}; } }
    /* the smallest price text as drawn (CSS px): its glyph box against the same font drawn unscaled at 100 px */
    let minPx=null, minWhat='';
    const prices=[...root.querySelectorAll('button[data-dslot],button[data-sup],.st2-price')].filter(vis);
    for(const b of prices){ const tw2=document.createTreeWalker(b,NodeFilter.SHOW_TEXT); let tn; while((tn=tw2.nextNode())){ if(!/\d/.test(tn.nodeValue)) continue;
        const rg=document.createRange(); rg.selectNodeContents(tn); const rr=[...rg.getClientRects()].filter(q=>q.height>0); if(!rr.length) continue;
        const cs=getComputedStyle(tn.parentElement), ref=document.createElement('span'); ref.textContent=tn.nodeValue.trim();
        ref.style.cssText='position:fixed;left:0;top:0;visibility:hidden;white-space:nowrap;line-height:normal;font-family:'+cs.fontFamily+';font-weight:'+cs.fontWeight+';font-size:100px';
        document.body.appendChild(ref); const r2=document.createRange(); r2.selectNodeContents(ref.firstChild); const refH=r2.getClientRects()[0].height; ref.remove();
        const drawn=Math.min(...rr.map(q=>q.height)), px=drawn/(refH/100);
        if(minPx==null||px<minPx){ minPx=px; minWhat=tn.nodeValue.trim().slice(0,20); } } }
    out.minPrice=minPx==null?null:{px:+minPx.toFixed(1),what:minWhat}; }
  /* Phil 15 Dec ("Minerva crown and neried why do they look the same"): every glyph card (completed glyph or fragments, any shop) draws ITS
     glyph's art - the quality folder + the slot of its family (as the glyph board does), so two glyphs of different families never look alike */
  { const v=shop?dshopGet(shop):null, sf=(typeof RUNE2!=='undefined'&&RUNE2.cat&&RUNE2.cat.slotFamilies)||null, slotOf=f=>{ if(sf) for(const k in sf) if((sf[k]||[]).includes(f)) return k; return null; };
    out.gart=[]; if(v&&Array.isArray(v.slots)) v.slots.forEach(it=>{ if(it.k!=='glyph'&&it.k!=='fullglyph') return; const c=root.querySelector('[data-slot="'+it.s+'"]'), i=c&&c.querySelector('.dshop-well img');
      const want=(it.k==='glyph'?'fragment-':'finished-')+(slotOf(it.fam)||it.art), src=i?decodeURIComponent(i.src):'';
      out.gart.push({s:it.s,k:it.k,fam:it.fam,name:it.name||it.key,src:src.replace(/^.*\/glyphs-v3\//,''),ok:!!i&&src.includes('/glyphs-v3/'+String(it.q).replace(' +','')+'/'+want+'.webp')&&i.complete&&i.naturalWidth>0}); }); }
  out.gdone=[...root.querySelectorAll('.merc-offer[data-slot="fg"],.merc-offer[data-slot="fn"]')].map(c=>{ const i=c.querySelector('.dshop-well img'); return i?(/\/glyphs-v3\/[A-Za-z0-9]+\/finished-[a-z]+\.webp/.test(i.src)&&i.complete&&i.naturalWidth>0?'ok':'bad '+i.src.slice(-50)):'none'; });
  out.scroll={h:root.scrollHeight,c:root.clientHeight};
  return out; }

/* NO SCROLL sizes: Phil's phone, the other phones (landscape + upright - the game turns itself), the tablet both ways, the small pop-out,
   desktop and full screen */
const NS_SIZES=[['phil-857x396',857,396,true],['phone-844x390',844,390,true],['phone-780x360',780,360,true],['upright-390x844',390,844,true],['upright-360x780',360,780,true],
  ['tablet-1024x768',1024,768,true],['tablet-768x1024',768,1024,true],['popout-960x540',960,540,false],['desktop-1280x720',1280,720,false],['full-1920x1080',1920,1080,false]];
const NS_OUT=process.env.SHOP_NOSCROLL_DIR||path.join(OUT,'noscroll');
function nsAudit(rootSel){
  const root=document.querySelector(rootSel); if(!root) return {missing:true};
  const V=(typeof ewGameView==='function')?ewGameView():{width:innerWidth,height:innerHeight}, rot=!!(window.EWViewport&&EWViewport.state&&EWViewport.state.rotated);
  const GR=e=>(typeof e.ewGameRect==='function')?e.ewGameRect():e.getBoundingClientRect();
  const vis=e=>{ if(!e||!e.isConnected) return false; for(let p=e;p&&p.nodeType===1;p=p.parentElement){ const cs=getComputedStyle(p); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; } const r=e.getBoundingClientRect(); return r.width>0.5&&r.height>0.5; };
  const nm=e=>(e.id?'#'+e.id:e.tagName.toLowerCase())+(e.className&&typeof e.className==='string'&&e.className.trim()?'.'+e.className.trim().split(/\s+/).slice(0,2).join('.'):'');
  const txt=e=>(e.innerText||e.textContent||'').replace(/\s+/g,' ').trim();
  const out={scroll:[],clip:[],n:0};
  /* 1. no scroll box: the screen, anything in it, the page */
  const boxes=[root,...root.querySelectorAll('*'),document.scrollingElement,document.body].filter(Boolean);
  for(const e of boxes){ if(e!==document.scrollingElement&&e!==document.body&&!vis(e)) continue; const cs=getComputedStyle(e), pg=e===document.scrollingElement||e===document.body;
    const canY=pg?!/hidden|clip/.test(cs.overflowY):/auto|scroll|overlay/.test(cs.overflowY), canX=pg?!/hidden|clip/.test(cs.overflowX):/auto|scroll|overlay/.test(cs.overflowX);
    if(canY&&e.scrollHeight>e.clientHeight+1) out.scroll.push(nm(e)+' scrolls down ('+e.scrollHeight+' > '+e.clientHeight+')');
    if(canX&&e.scrollWidth>e.clientWidth+1) out.scroll.push(nm(e)+' scrolls sideways ('+e.scrollWidth+' > '+e.clientWidth+')'); }
  /* 2. nothing clipped: the parts a player needs, each whole inside the view and inside every box that cuts it */
  const parts=[...root.querySelectorAll('h1,.dshop-wallet,.dshop-bal,.dshop-restock,.dshop-reroll,.dshop-rrleft,.dshop-tab,.dshop-sec,.merc-offer,.dshop-fx,.dshop-up,.st2-card,.st2-tab,.st2-close,button,.dshop-soldout')].filter(vis);
  out.n=parts.length;
  for(const e of parts){ const r=GR(e); if(r.left<-1||r.top<-1||r.right>V.width+1||r.bottom>V.height+1){ out.clip.push(nm(e)+' "'+txt(e).slice(0,24)+'" past the view ('+[r.left,r.top,r.right,r.bottom].map(Math.round).join(',')+' of '+Math.round(V.width)+'x'+Math.round(V.height)+')'); continue; }
    const nr=e.getBoundingClientRect();
    for(let p=e.parentElement;p&&p!==document.documentElement;p=p.parentElement){ const cs=getComputedStyle(p); if(cs.overflowX==='visible'&&cs.overflowY==='visible') continue; const q=p.getBoundingClientRect();
      const cx=cs.overflowX!=='visible'&&(nr.left<q.left-1||nr.right>q.right+1), cy=cs.overflowY!=='visible'&&(nr.top<q.top-1||nr.bottom>q.bottom+1);
      if(cx||cy){ out.clip.push(nm(e)+' "'+txt(e).slice(0,24)+'" cut by '+nm(p)); break; } } }
  /* 3. the text size: the median visible line (game px; a turned game reads the line's width) */
  const hs=[]; const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  for(let n=tw.nextNode();n;n=tw.nextNode()){ if(!n.nodeValue.trim()||!n.parentElement||!vis(n.parentElement)) continue; const rg=document.createRange(); rg.selectNodeContents(n);
    const rs=[...rg.getClientRects()].filter(q=>q.width>0&&q.height>0); if(!rs.length) continue; hs.push(Math.min(...rs.map(q=>rot?q.width:q.height))); }
  hs.sort((a,b)=>a-b); out.lineMed=+(hs[hs.length>>1]||0).toFixed(1); out.lineMin=+(hs[0]||0).toFixed(1); out.lines=hs.length;
  out.view=Math.round(V.width)+'x'+Math.round(V.height); out.z=(root.querySelector('[data-z]')||{dataset:{}}).dataset.z||null;
  out.mode=[...root.classList].filter(c=>/^dshop-/.test(c)).join(' ');
  if(V.width===857&&V.height===396&&!rot){
    out.stockFrames=[...root.querySelectorAll('.dshop-stock>.dshop-card,.dshop-stock>.dshop-fx')].filter(vis).map(card=>{
      const r=GR(card), bounds=[];
      const items=[...card.querySelectorAll('img,button')].filter(vis);
      for(const item of items) bounds.push(GR(item));
      const w=document.createTreeWalker(card,NodeFilter.SHOW_TEXT);
      for(let n=w.nextNode();n;n=w.nextNode()){
        if(!n.nodeValue.trim()||!vis(n.parentElement)) continue;
        const range=document.createRange(); range.selectNodeContents(n);
        bounds.push(...Array.from(range.getClientRects()).filter(q=>q.width>1));
      }
      const inset=Math.min(...bounds.map(q=>Math.min(q.left-r.left,q.top-r.top,r.right-q.right,r.bottom-q.bottom)));
      return {slot:card.dataset.slot||'fixed',ratio:+(r.width/r.height).toFixed(2),inset:+inset.toFixed(1)};
    });
  }
  return out; }
async function templeBar(page){ await page.evaluate(()=>{ try{ show('temple'); }catch(e){} }); await delay(1800); await clean(page);
  return page.evaluate(()=>{ const body=document.getElementById('templeBody'), V=(typeof ewGameView==='function')?ewGameView():{width:innerWidth,height:innerHeight}, rot=!!(window.EWViewport&&EWViewport.state&&EWViewport.state.rotated), hs=[];
    if(!body) return 0; const vis=e=>{ for(let p=e;p&&p.nodeType===1;p=p.parentElement){ const cs=getComputedStyle(p); if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0) return false; } return true; };
    const tw=document.createTreeWalker(body,NodeFilter.SHOW_TEXT); for(let n=tw.nextNode();n;n=tw.nextNode()){ if(!n.nodeValue.trim()||!n.parentElement||!vis(n.parentElement)) continue;
      const rg=document.createRange(); rg.selectNodeContents(n); const rs=[...rg.getClientRects()].filter(q=>q.width>0&&q.height>0).map(q=>({h:rot?q.width:q.height,r:q.ewGameRect?q:q})); if(!rs.length) continue;
      hs.push(Math.min(...rs.map(q=>q.h))); }
    hs.sort((a,b)=>a-b); return +(hs[hs.length>>1]||0).toFixed(1); }); }
async function nsShot(page,file){ try{ fs.mkdirSync(NS_OUT,{recursive:true}); const buf=await page.screenshot({type:'jpeg',quality:62,scale:'css',timeout:30000}); fs.writeFileSync(path.join(NS_OUT,file),buf); console.log('SHOT64 noscroll/'+file+' '+buf.toString('base64')); }catch(e){ console.log('  (screenshot failed: '+String(e.message||e).slice(0,120)+')'); } }
async function noScrollPass(ACC){
  /* (iteration only: the flag file may hold {"runs":[[75,"en"]],"sizes":["phil-857x396"],"screens":["market"]} to run a slice) */
  let F={}; try{ F=JSON.parse(fs.readFileSync(path.join(__dirname,'.shop_noscroll_only'),'utf8')); }catch(e){}
  const viewportMatrix=[[75,'en'],[75,'de'],[5,'en'],[35,'en']];
  // The complete viewport matrix covers English and long German labels. Stress
  // each other production language on the narrowest supported landscape phone.
  const locales=fs.readdirSync(path.join(ROOT,'lang')).filter(file=>/^[a-z]{2}(?:-[A-Za-z]{2,4})?\.json$/.test(file))
    .map(file=>file.slice(0,-5)).filter(lang=>lang!=='en'&&lang!=='de');
  const runs=[...viewportMatrix,...locales.map(lang=>[75,lang,true])].filter(r=>!F.runs||F.runs.some(x=>x[0]===r[0]&&x[1]===r[1]));
  for(const [L,lang,localeOnly] of runs){ const A=ACC[L];
    for(const [tag,w,h,touch] of NS_SIZES.filter(z=>(!localeOnly||z[0]==='phone-780x360')&&(!F.sizes||F.sizes.includes(z[0])))){ const where='NOSCROLL L'+L+' '+lang+' '+tag;
      const ctx=await browser.newContext(Object.assign({viewport:{width:w,height:h},serviceWorkers:'block'},touch?{hasTouch:true,isMobile:true}:{}));
      await ctx.addInitScript(([tok,id,name,lang,tos])=>{ try{ window.AudioContext=undefined; window.webkitAudioContext=undefined; }catch(e){}
        try{ localStorage.setItem('ew_acc',JSON.stringify({token:tok,id,name})); localStorage.setItem('ew_tos_accepted',tos); localStorage.setItem('ew_lang',lang); }catch(e){} },[A.token,A.id,A.name,lang,TOS]);
      const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(String(e.message||e).slice(0,160)));
      try{
        await page.goto(base+'/play?lang='+lang,{waitUntil:'load',timeout:120000});
        await page.waitForFunction(()=>typeof show==='function'&&typeof dshopRender==='function'&&typeof ACC!=='undefined'&&ACC.token&&typeof _cloudReady!=='undefined'&&_cloudReady,null,{timeout:120000});
        await page.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p) p.click(); }); await delay(1200);
        await page.evaluate(async()=>{ G.tutStarted=true; G.tutDone=true; G.tutSkipped=true; G.ftutOff=true; try{_whatsNewDone=true;}catch(e){} document.body.classList.remove('gated');
          document.querySelectorAll('.gmodal-ov').forEach(e=>e.remove()); try{ document.querySelectorAll('#rotateGate').forEach(e=>e.style.display='none'); }catch(e){} try{ await ledgerSync(); }catch(e){} show('home'); });
        await delay(1200);
        await page.evaluate(async lang=>{ try{ if(LANG.cur!==lang) await langSet(lang,{save:true}); }catch(e){} },lang); await delay(300);
        ok(await page.evaluate(lang=>LANG.cur===lang,lang),where+': requested language is active');
        const bar=await templeBar(page); await home(page);
        for(const [key,open,sel,shop] of SCREENS.filter(x=>(!localeOnly||x[3])&&(!F.screens||F.screens.includes(x[0])))){ const what=where+' '+key;
          if(L<75&&(key==='diamond'||key==='diamondpacks'||key==='spireups')) continue;   // the same at every level
          await home(page); await page.evaluate(o=>(0,eval)(o),open); await settle(page,sel,shop); await clean(page);
          if(key==='spireups'){ const has=await page.evaluate(()=>!!document.querySelector('#spireShop .dshop-tab[data-stab="ups"]')); if(has){ await tap(page,'#spireShop .dshop-tab[data-stab="ups"]',touch); await delay(500); await settle(page,sel,shop); } }
          if(key==='diamondpacks'){ await tap(page,'#hudShop .st2-tab[data-tab="packs"]',touch); await delay(500); await settle(page,sel,null); }
          await delay(450);   // dshopFit's second pass (300 ms)
          const a=await page.evaluate(nsAudit,sel);
          const file=('L'+L+'-'+lang+'_'+key+'_'+tag).toLowerCase()+'.jpg';
          if(lang==='en'&&(L===75||key==='market')||a.scroll.length||a.clip.length) await nsShot(page,file);
          if(a.missing){ ok(false,what+': the screen exists'); continue; }
          if(a.stockFrames?.length){
            const off=a.stockFrames.filter(c=>c.ratio>0.83||c.inset<13);
            ok(!off.length,what+': portrait cards keep art, text and controls inside their frames'+(off.length?' - '+JSON.stringify(off):''));
          }
          ok(!a.scroll.length,what+': no scroll anywhere'+(a.scroll.length?' - '+a.scroll.slice(0,4).join('; '):'')+' ['+a.view+(a.z?' z '+a.z:'')+(a.mode?' '+a.mode:'')+']');
          ok(!a.clip.length,what+': all '+a.n+' parts whole in view, nothing clipped'+(a.clip.length?' - '+a.clip.slice(0,4).join('; '):''));
          if(localeOnly){ const labels=await page.evaluate(sel=>{
            const root=document.querySelector(sel);
            return [...root.querySelectorAll('.dshop-card b,.dshop-fxinfo>b,.dshop-up>.dshop-nm')].filter(e=>
              e.getClientRects().length&&e.scrollWidth>e.clientWidth+2).map(e=>e.textContent.trim().slice(0,48));
          },sel); ok(!labels.length,what+': translated card titles fit'+(labels.length?' - '+labels.slice(0,4).join('; '):'')); }
          if(key==='shady'&&['de','fr'].includes(lang)){
            const chest=await page.locator(sel+' .dshop-chest-name').evaluate(e=>{
              const css=getComputedStyle(e), line=parseFloat(css.lineHeight)||parseFloat(css.fontSize)*1.25;
              return {lines:e.offsetHeight/line,fits:e.scrollWidth<=e.clientWidth+2};
            });
            ok(chest.fits&&chest.lines<=2.1,what+': War Chest title fits in two lines ('+chest.lines.toFixed(1)+')');
          }
          const landscape=w>h;   // (the upright phones turn the game: the same game view as a landscape phone, its text measured the same way)
          { const msg=what+': text as readable as the Temple of Ash here - typical line '+a.lineMed+' px (Temple '+bar+', smallest '+a.lineMin+', '+a.lines+' lines)'+(landscape?'':' (turned)'), good=!(bar>0)||a.lineMed>=bar-0.5;
            /* the bar is required on the phones and the small pop-out (as screen_hut_tabs_1536, coordinator 15 Dec); tablet / desktop print a WATCH line */
            if(/^(phil|phone|upright|popout)/.test(tag)) ok(good,msg); else console.log('  '+(good?'ok   ':'WATCH ')+msg); }
          await home(page); }
        ok(errs.length===0,where+': no page errors ('+errs.slice(0,3).join(' | ')+')');
      }catch(e){ ok(false,where+': the run finished ('+String(e.message||e).slice(0,200)+')'); }
      await ctx.close(); } }
  console.log('noscroll shots: host='+os.hostname()+' dir='+NS_OUT); }

async function clean(page){ await page.evaluate(()=>{ document.querySelectorAll('.gmodal-ov,#tutOffer').forEach(e=>e.remove()); try{ G.tutDone=true; }catch(e){} }); }
async function settle(page,rootSel,shop){
  await page.waitForFunction(([rootSel,shop])=>{ const root=document.querySelector(rootSel); if(!root) return false;
    if(shop){ const v=dshopGet(shop), busy=_dshopReq[shop]; if(!v||busy) return false; if(/Loading/i.test(root.innerText||'')) return false; }
    return [...root.querySelectorAll('img')].every(i=>i.complete); },[rootSel,shop],{timeout:30000,polling:200}).catch(()=>{});
  await delay(400); }
async function home(page){ await page.evaluate(()=>{ try{ closeHudShop(); }catch(e){} try{ closePopout(); }catch(e){} show('home'); }); await delay(250); }
async function tap(page,sel,touch){ const l=page.locator(sel).first(); await l.scrollIntoViewIfNeeded({timeout:5000}).catch(()=>{});
  try{ if(touch) await l.tap({timeout:8000}); else await l.click({timeout:8000}); return true; }
  catch(e){ const L=String(e.message||e).split(String.fromCharCode(10)), m=L.filter(x=>/intercepts/.test(x)).pop()||L[0]; ok(false,'a real tap on '+sel+' lands ('+m.trim().slice(0,160)+')'); return false; } }

(async()=>{ const t0=Date.now(); try{
  const port=await freePort(); base='http://127.0.0.1:'+port;
  await start(port);
  const ACC={};
  for(const L of LEVELS){ const name='ShopScr'+L; const r=await J('/api/register',{name,pass:'password1'}); if(!r.token) throw new Error('register '+JSON.stringify(r).slice(0,200)); await J('/api/ledger',null,r.token); ACC[L]={name,id:r.profile.id}; }
  await delay(600); await stop();
  { const db=JSON.parse(fs.readFileSync(dbFile,'utf8'));
    for(const L of LEVELS){ const u=db.users[ACC[L].id]; if(!u||!u.led) throw new Error('no user '+ACC[L].name);
      u.led.px=pxFor(L); u.led.gold=50000000; u.led.gems=100000; u.coins=50000; u.led.spireCoins=20000;
      if(L===75) u.led.spireUps={vitality:5,might:2,magnet:1,secondwind:1}; }   // Vitality + Second Wind at their top rank (MAX), two part-way
    fs.writeFileSync(dbFile,JSON.stringify(db)); }
  await start(port);
  for(const L of LEVELS){ const r=await J('/api/login',{name:ACC[L].name,pass:'password1'}); if(!r.token) throw new Error('login '+JSON.stringify(r).slice(0,200)); ACC[L].token=r.token; ACC[L].id=r.profile.id; }
  browser=await chromium.launch({args:['--disable-audio-output','--use-gl=swiftshader','--enable-unsafe-swiftshader'],ignoreDefaultArgs:['--mute-audio']});
  console.log('shop screens 1533: levels '+LEVELS.join('/')+', sizes '+SIZES.map(s=>s[0]+' '+s[1]+'x'+s[2]).join(', ')+', out '+OUT);
  /* ===== NO SCROLL (Phil 15 Dec, the Market on his phone: "I dont want to scroll") =====
     Every shop at every size shows the whole screen at once: no scroll box anywhere in it (down or sideways, the page itself included),
     nothing clipped (every card, button, tab, the currency line, the restock / re-roll row inside the view and inside every box that cuts),
     and the text no smaller than the Temple of Ash at the same size (the UI bar: the median height of the visible text lines, game px).
     A JPEG of every screen prints as a SHOT64 line (the cluster slot is wiped after the run). */
  /* (after the full sweep below: its first pass checks the new-stock dots before any shop is opened today) */
  if(fs.existsSync(path.join(__dirname,'.shop_noscroll_only'))){ await noScrollPass(ACC); console.log('(noscroll-only iteration flag: the full sweep skipped)'); console.log(`shop screens 1533: ${checks-fails}/${checks} checks passed, ${fails} failed`); if(fails) process.exitCode=1; return; }
  const shots={};   // screen key -> row label -> size tag -> [files]
  const bought={};  // level -> shop -> slot id (a real buy on the first pass)
  const runs=[]; for(const L of LEVELS) runs.push([L,'en']); runs.push([75,'de']);
  for(const [L,lang] of runs){ const A=ACC[L], row='L'+L+(lang==='en'?'':' '+lang);
    for(const [tag,w,h,touch] of SIZES){ const where=row+' '+tag;
      const ctx=await browser.newContext(Object.assign({viewport:{width:w,height:h},serviceWorkers:'block'},touch?{hasTouch:true,isMobile:true}:{}));
      await ctx.addInitScript(([tok,id,name,lang,tos])=>{ try{ window.AudioContext=undefined; window.webkitAudioContext=undefined; }catch(e){}
        try{ localStorage.setItem('ew_acc',JSON.stringify({token:tok,id,name})); localStorage.setItem('ew_tos_accepted',tos); localStorage.setItem('ew_lang',lang); }catch(e){} },[A.token,A.id,A.name,lang,TOS]);
      const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(String(e.message||e).slice(0,160)));
      await page.goto(base+'/play?lang='+lang,{waitUntil:'load',timeout:120000});
      await page.waitForFunction(()=>typeof show==='function'&&typeof dshopRender==='function'&&typeof ACC!=='undefined'&&ACC.token&&typeof _cloudReady!=='undefined'&&_cloudReady,null,{timeout:120000});
      await page.evaluate(()=>{ const p=document.querySelector('.splashPlay'); if(p) p.click(); }); await delay(1200);
      await page.evaluate(async()=>{ G.tutStarted=true; G.tutDone=true; G.tutSkipped=true; G.ftutOff=true; try{_whatsNewDone=true;}catch(e){} document.body.classList.remove('gated');
        document.querySelectorAll('.gmodal-ov').forEach(e=>e.remove()); try{ document.querySelectorAll('#rotateGate').forEach(e=>e.style.display='none'); }catch(e){} try{ await ledgerSync(); }catch(e){} show('home'); });
      await delay(1500);
      { const cur=await page.evaluate(async lang=>{ try{ if(LANG.cur!==lang) await langSet(lang,{save:true}); }catch(e){} return LANG.cur; },lang); await delay(300);   // the account's saved language wins over the device's - set the run's language on the account
        ok(cur===lang,where+': the page runs in '+lang+' ('+cur+')'); }
      const lv=await page.evaluate(()=>{ try{ return playerLevel(); }catch(e){ return (typeof G!=='undefined'&&G.px)||null; } });
      if(tag===SIZES[0][0]) console.log('== '+row+' (the page says commander level '+lv+') ==');
      /* the first pass of each account: one real buy in every open shop (a one-time slot), so every size then shows a SOLD card */
      const dots=async()=>page.evaluate(()=>{ const o={}; for(const n of ['market','shadymarket','arena']){ const l=document.querySelector('#townHots .townlbl[data-nav="'+n+'"]'); const d=l&&l.querySelector('.dshop-newdot'); o[n]=l?(d?(d.complete&&d.naturalWidth>0?'dot':'broken'):'none'):'nolabel'; } return o; });
      const lobby=async(file)=>{ await page.evaluate(()=>{ show('home'); openSurvivors(); }); let fr=null;
        for(let i=0;i<100&&!fr;i++){ fr=page.frames().find(f=>/\/survivors/.test(f.url())); if(!fr) await delay(200); }
        if(!fr) return {missing:true};
        await fr.waitForFunction(()=>{ const l=document.getElementById('lobby'), b=document.getElementById('lbShop'); return l&&!l.hidden&&!l.classList.contains('wait')&&b&&!b.hidden&&[...document.images].every(i=>i.complete); },null,{timeout:30000}).catch(()=>{});
        await delay(500); await page.screenshot({path:path.join(OUT,file)});
        const r=await fr.evaluate(()=>{ const b=document.getElementById('lbShop'), R=e=>e.getBoundingClientRect(), br=R(b), ic=b.querySelector('.lbShopIc'), d=b.querySelector('.lbDot');
          const lab=(b.textContent||'').trim(), over=[...document.querySelectorAll('button')].filter(x=>x!==b&&x.offsetParent).filter(x=>{ const q=R(x); return q.left<br.right-1&&q.right>br.left+1&&q.top<br.bottom-1&&q.bottom>br.top+1; }).map(x=>x.id||x.className);
          return {lab, ic:!!ic&&ic.complete&&ic.naturalWidth>0, dot:d?(d.complete&&d.naturalWidth>0?'dot':'broken'):'none', plate:getComputedStyle(b).backgroundImage.includes('entry-plate'), inView:br.left>=0&&br.top>=0&&br.right<=innerWidth+1&&br.bottom<=innerHeight+1, h:Math.round(br.height), over, cut:[...b.childNodes].filter(n=>n.nodeType===3&&n.nodeValue.trim()).some(n=>{ const rg=document.createRange(); rg.selectNodeContents(n); return [...rg.getClientRects()].some(q=>q.left<br.left-1||q.right>br.right+1||q.top<br.top-1||q.bottom>br.bottom+1); })}; });   // the label inside its plate (the dot sits on the corner on purpose)
        await page.evaluate(()=>{ const f=document.getElementById('survFrame'); if(f) f.remove(); }); await home(page); return r; };
      if(lang==='en'&&!bought[L]){
        await home(page); await clean(page); await delay(400); const d0=await dots(page); await page.screenshot({path:path.join(OUT,'town-dots_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png')});
        ((shots['town-dots']=shots['town-dots']||{})[row]=shots['town-dots'][row]||{})[tag]=['town-dots_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png'];
        ok(d0.market==='dot'&&d0.shadymarket==='dot'&&d0.arena===(L>=10?'dot':'none'),where+': before any shop is opened today the town shows the new-stock dot on Market + Shady'+(L>=10?' + Arena':' (Arena not open at L'+L+')')+' ('+JSON.stringify(d0)+')');
        if(L>=40){ const lb=await lobby('lobby-before_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png');
          ok(!lb.missing&&lb.ic&&lb.plate&&lb.lab.length>2&&lb.inView&&!lb.over.length&&!lb.cut&&lb.h>=28,where+': the Swarm Spire lobby Spire Shop entry - icon, plate, live label "'+lb.lab+'", in view, '+lb.h+' px tall, overlaps '+JSON.stringify(lb.over)+' '+JSON.stringify({ic:lb.ic,plate:lb.plate,inView:lb.inView,cut:lb.cut}));
          ok(lb.dot==='dot',where+': the lobby entry shows the new-stock dot before the Spire Shop is opened today ('+lb.dot+')'); }
      }
      if(lang==='en'&&!bought[L]){ bought[L]={};
        for(const shop of ['market','shady','arena','spire']){ const scr=SCREENS.find(s=>s[3]===shop);
          await page.evaluate(o=>(0,eval)(o),scr[1]); await settle(page,scr[2],shop); await clean(page);
          const pick=await page.evaluate(shop=>{ const v=dshopGet(shop); if(!v||v.locked||!v.slots) return null; const i=v.slots.findIndex(s=>!s.fixed&&s.left===1&&s.limit===1&&dshopBal(shop,s.pay)>=s.price&&!dshopCap(s)); return i<0?null:{i,s:v.slots[i].s}; },shop);
          if(!pick){ console.log('  (no one-time slot to buy in '+shop+' at L'+L+')'); await home(page); continue; }
          if(!await tap(page,scr[2]+' button[data-dslot="'+pick.i+'"]',touch)){ await home(page); continue; }
          await page.waitForFunction(([sel,slot])=>{ const c=document.querySelector(sel+' [data-slot="'+slot+'"]'); return !!(c&&c.classList.contains('sold')); },[scr[2],pick.s],{timeout:15000}).catch(()=>{});
          bought[L][shop]=pick.s; await home(page); } }
      if(lang==='en'){ await home(page); await delay(400); const d1=await dots(page);
        ok(d1.market==='none'&&d1.shadymarket==='none'&&d1.arena==='none',where+': no new-stock dot on a shop already opened today'+(tag===SIZES[0][0]?'':' (a new browser: the seen day is on the account)')+' ('+JSON.stringify(d1)+')');
        if(L>=40){ const lb=await lobby('lobby_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png'); ((shots['lobby']=shots['lobby']||{})[row]=shots['lobby'][row]||{})[tag]=['lobby_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png'];
          ok(!lb.missing&&lb.ic&&lb.plate&&lb.inView&&!lb.over.length&&!lb.cut&&lb.dot==='none',where+': lobby Spire Shop entry in view, no overlap, no dot once the shop was opened ('+lb.dot+', '+lb.h+' px, overlaps '+JSON.stringify(lb.over)+')'); } }
      for(const [key,open,sel,shop] of SCREENS){ const what=where+' '+key; await home(page);
        await page.evaluate(o=>(0,eval)(o),open); await settle(page,sel,shop); await clean(page);
        if(key==='spireups'){ const has=await page.evaluate(()=>!!document.querySelector('#spireShop .dshop-tab[data-stab="ups"]')); if(has){ await tap(page,'#spireShop .dshop-tab[data-stab="ups"]',touch); await delay(500); await settle(page,sel,shop); } }
        if(key==='diamondpacks'){ await tap(page,'#hudShop .st2-tab[data-tab="packs"]',touch); await delay(500); await settle(page,sel,null); }
        await page.evaluate(sel=>{ const r=document.querySelector(sel); if(r) r.scrollTop=0; const b=r&&r.querySelector('.st2-body'); if(b) b.scrollLeft=0; },sel); await delay(200);
        const a=await page.evaluate(audit,[sel,shop,key]);
        const file=(key+'_'+row.replace(/\s+/g,'-')+'_'+tag).toLowerCase(), files=[file+'.png'];
        await page.screenshot({path:path.join(OUT,file+'.png')});
        if(a.scroll&&a.scroll.h>a.scroll.c+40){ await page.evaluate(sel=>{ const r=document.querySelector(sel); r.scrollTop=r.scrollHeight; },sel); await delay(300); await page.screenshot({path:path.join(OUT,file+'_end.png')}); files.push(file+'_end.png');
          const b=await page.evaluate(audit,[sel,shop,key]); for(const m of b.issues) if(!a.issues.includes(m)) a.issues.push('(scrolled down) '+m); }
        ((shots[key]=shots[key]||{})[row]=shots[key][row]||{})[tag]=files;
        if(a.missing){ ok(false,what+': the screen exists'); continue; }
        ok(a.issues.length===0,what+': '+a.cards+' cards, text inside, nothing cut, icons + prices shown, no overlapping / covered tap targets'+(a.issues.length?'\n         - '+a.issues.slice(0,12).join('\n         - '):''));
        if(a.frame){ (FRAMES[key+'|'+row]=FRAMES[key+'|'+row]||{})[tag]=a.frame;
          const ph=FRAMES[key+'|'+row].phoneL; if(tag==='desktop'&&ph){ const r=(x,y)=>x==null||y==null||!y?null:+(x/y).toFixed(2), rp=r(a.frame.panel,ph.panel), rc=r(a.frame.card,ph.card);
            ok((rp==null||rp<=1.5)&&(rc==null||rc<=1.5)&&(a.frame.panel!=null||a.frame.card!=null),what+': the frames are no thicker than 1.5x the phone ones (panel '+a.frame.panel+' vs '+ph.panel+' px = '+rp+'x, card '+a.frame.card+' vs '+ph.card+' px = '+rc+'x, scale '+a.frame.z+')'); } }
        if(shop&&!a.locked&&key!=='diamond'&&key!=='diamondpacks'){ const cw=a.gameW>=1000&&a.gameH>=600?0.8:0.9;
          ok(!!a.cover&&a.cover.w>=cw,what+': the shop panel nearly fills the view ('+(a.cover?Math.round(a.cover.w*100):'-')+'% wide, at least '+Math.round(cw*100)+'%)'+(a.cover&&a.cover.w<cw?' ['+a.diag+']':''));
          ok(a.feet===0,what+': no foot notes ('+a.feet+')');
          ok(!!a.wallet&&a.wallet.px>=20,what+': the currency line is big ('+(a.wallet?a.wallet.px+' px':'missing')+', at least 20)'); }
        if(tag==='desktop'||tag==='tablet'){ const locked=shop&&a.locked;
          if(!locked) ok(!!a.cover&&a.cover.w>=0.6,what+': the shop panel covers at least 60% of the view width ('+(a.cover?Math.round(a.cover.w*100)+'% wide, '+Math.round(a.cover.h*100)+'% of the height':'no panel')+')');
          if(tag==='desktop'&&!locked) ok(!!a.minPrice&&a.minPrice.px>=14,what+': the smallest price text is at least 14 px ('+(a.minPrice?a.minPrice.px+' px "'+a.minPrice.what+'"':'no price')+')'); }
        if(shop){ const lockAt=key==='arena'?10:(key==='spire'||key==='spireups')?40:0;
          if(lockAt&&L<lockAt){ ok(a.locked===lockAt&&!!a.msg&&/\d/.test(a.msg),what+': closed below level '+lockAt+' and says so ("'+(a.msg||'').slice(0,60)+'")'); continue; }
          ok(!a.locked,what+': open at level '+L);
          if(key==='spireups'){
            ok(a.tabs.join()==='items,ups*',what+': the Items / Run Upgrades tabs, Run Upgrades on ('+a.tabs.join()+')');
            ok(a.cards===8,what+': 8 upgrade cards ('+a.cards+')');
            if(L===75){ const m=a.max.map(x=>x.up).sort().join(); ok(m==='secondwind,vitality'&&a.max.every(x=>x.badge&&x.dis&&x.btn.length>0),what+': Vitality + Second Wind show the MAX badge and a disabled "'+((a.max[0]||{}).btn||'')+'" button ('+m+')'); }
            continue; }
          ok(!!a.restock&&/\d{1,2}:\d{2}/.test(a.restock),what+': the restock timer ("'+(a.restock||'').slice(0,60)+'")');
          if(a.gart&&a.gart.length){ ok(a.gart.every(x=>x.ok),what+': every glyph card draws the art of its own glyph (quality + the slot of its family): '+a.gart.map(x=>x.s+' '+x.fam+' -> '+x.src+(x.ok?'':' WRONG')).join('; '));
            const fams={}; a.gart.filter(x=>x.k==='fullglyph').forEach(x=>{ (fams[x.src]=fams[x.src]||new Set()).add(x.fam); });
            const fg=a.gart.filter(x=>x.k==='fullglyph'); if(fg.length===2&&fg[0].fam!==fg[1].fam) console.log('  INFO '+what+': completed glyphs '+fg.map(x=>x.name+' ('+x.fam+') '+x.src).join(' / ')); }
          if(shop==='shady') ok(a.reroll==null,what+': no re-roll button (Shady never re-rolls)');
          else ok(!!a.reroll&&a.rerollMax>0,what+': the re-roll button ("'+(a.reroll||'').slice(0,50)+'")');
          { const big=a.gameW>=1000&&a.gameH>=600; if(key==='market') ok(a.gdone.length===2&&a.gdone.every(x=>x==='ok'),what+': both completed-glyph slots show a finished-glyph picture ('+a.gdone.join(', ')+')');
            if(key==='market'&&(tag==='desktop'||tag==='phoneL')&&L===75){   /* v1533 JOB 17: the all-sold Market (client render of today's stock with every slot bought) */
              const so=await page.evaluate(async()=>{ const v=dshopGet('market'); if(!v||!v.slots) return {none:true}; const keep=v.slots.map(s=>s.left); v.slots.forEach(s=>s.left=0); dshopRender('market');
                await new Promise(r=>setTimeout(r,600)); const img=document.querySelector('#market .dshop-soldart'), pl=document.getElementById('dshopRestockPlate_market'), R=e=>e.getBoundingClientRect();
                const ok2=!!(img&&img.complete&&img.naturalWidth>0), txt=pl?pl.textContent:'', plR=pl&&R(pl.parentElement), imR=img&&R(img);
                const out={img:ok2,txt,inView:!!(plR&&plR.width>0&&plR.bottom<=innerHeight+1&&plR.right<=innerWidth+1&&plR.left>=-1&&imR.width>100),grid:!!document.querySelector('#market .dshop-grid'),fits:!!(pl&&pl.scrollWidth<=pl.clientWidth+1)};
                v.slots.forEach((s,i)=>s.left=keep[i]); return out; });
              await page.screenshot({path:path.join(OUT,'market-soldout_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png')}); ((shots['market-soldout']=shots['market-soldout']||{})[row]=shots['market-soldout'][row]||{})[tag]=['market-soldout_'+row.replace(/\s+/g,'-').toLowerCase()+'_'+tag+'.png'];
              ok(!so.none&&so.img&&/^\d{2}:\d{2}$/.test(so.txt)&&so.fits&&!so.grid,what+': all sold - the shuttered stall and the restock plate with the live time "'+so.txt+'" instead of the cards ('+JSON.stringify(so)+')');
              await page.evaluate(()=>dshopRender('market')); await delay(400); }
            const portraitRow=a.gameW>=660; if(key==='market') ok(portraitRow?(a.grid.cols===6&&a.grid.rows===1):(a.grid.cols===3&&a.grid.rows===2),what+': the six portrait offers are '+(portraitRow?'6 x 1':'3 x 2')+' at game '+a.gameW+' x '+a.gameH+' ('+a.grid.cols+' x '+a.grid.rows+')'); }
          if(key==='spire') ok(a.tabs.join()==='items*,ups',what+': the Items / Run Upgrades tabs, Items on ('+a.tabs.join()+')');
          const slot=(bought[L]||{})[shop];
          if(slot){ const s=a.sold.find(x=>x.slot===slot); ok(!!s&&s.stamp&&s.dis&&s.btn.length>0,what+': the slot bought earlier shows SOLD (stamp, disabled "'+(s?s.btn:'?')+'")'); }
        } else { ok(a.cards>0,what+': '+a.cards+' offer cards'); }
        await home(page); }
      ok(errs.length===0,where+': no page errors ('+errs.slice(0,3).join(' | ')+')');
      await ctx.close(); } }
  await noScrollPass(ACC);
  /* one contact sheet per shop: a row per level, the four sizes side by side (top of the screen; the scrolled-down end under it) */
  const sheetCtx=await browser.newContext({viewport:{width:2400,height:1200}}); const sp=await sheetCtx.newPage();
  const uri=f=>'data:image/png;base64,'+fs.readFileSync(path.join(OUT,f)).toString('base64');
  const TITLES={'town-dots':'Town - new-stock dots (first open of the day)',lobby:'Swarm Spire lobby - Spire Shop entry',market:'Market',shady:'Shady Market',arena:'Arena Shop',spire:'Swarm Spire Shop - Items',spireups:'Swarm Spire Shop - Run Upgrades',diamond:'Diamond Shop - Diamonds',diamondpacks:'Diamond Shop - Packs'};
  for(const key of Object.keys(shots)){ const rows=shots[key];
    const H=300, cell=(tag,files)=>{ const s=SIZES.find(x=>x[0]===tag); return `<td><div class="lab">${tag} ${s[1]}x${s[2]}</div>${files.map(f=>`<img src="${uri(f)}" style="height:${H}px">`).join('<br>')}</td>`; };
    const html=`<html><body style="margin:0;background:#15171c;color:#eee;font:16px sans-serif"><h2 style="margin:10px 14px">${TITLES[key]||key} - v1533 shops (${STAMP})</h2>
      <table style="border-spacing:10px">${Object.keys(rows).map(r=>`<tr><th style="writing-mode:vertical-rl;transform:rotate(180deg);font-size:20px">${r}</th>${SIZES.map(s=>rows[r][s[0]]?cell(s[0],rows[r][s[0]]):'<td></td>').join('')}</tr>`).join('')}</table>
      <style>td{vertical-align:top;background:#0c0d10;padding:6px}.lab{font-size:13px;color:#9ab;margin-bottom:4px}img{display:block;border:1px solid #333;margin-bottom:4px}</style></body></html>`;
    await sp.setContent(html,{waitUntil:'load'}); await sp.screenshot({path:path.join(OUT,'SHEET_'+key+'.png'),fullPage:true}); }
  await sheetCtx.close();
  console.log('shots: host='+os.hostname()+' dir='+OUT+' files='+fs.readdirSync(OUT).length+' in '+Math.round((Date.now()-t0)/1000)+' s');
  console.log(`shop screens 1533: ${checks-fails}/${checks} checks passed, ${fails} failed`);
  if(fails) process.exitCode=1;
}catch(e){ console.error('FAIL',e); process.exitCode=1; } finally{ if(browser) await browser.close().catch(()=>{}); await stop().catch(()=>{}); try{ fs.rmSync(temp,{recursive:true,force:true}); }catch(e){} } })();
