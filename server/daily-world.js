'use strict';
/* v1578 DAILY FEATURES, batch 2 (Phil 18 Dec 2026; spec: 5 Crew/Claude/daily-hook-1218/TEN DAILY IDEAS 18DEC2026.md, sections 4, 6, 7).
   Pure rules, no I/O: the Hero Shrine, the Guild Fire and the Wandering Merchant. server.js owns the clock, the accounts and every payment.
   The day is the game day (09:00 New York, nyDayKey). */
const GEO_OLD=100/220;
const dayNo=k=>Math.round(Date.parse(k)/86400000);

/* ---- HERO SHRINE: one pledge a day to a hero the player owns. led.heroShrine = {hero,n,k,since} (led.shrine is the War Shrine). */
const SHRINE=Object.freeze({LEVEL:15, CANDLES:30, FRAGS:1, BONUS:5});
function shrineView(S,day,open){ S=S||{}; const used=S.k===day, n=S.n|0, missed=S.since?Math.max(0,dayNo(day)-dayNo(S.since)-(used?n-1:n)):0;
  return {unlocked:open, hero:S.hero||null, n, max:SHRINE.CANDLES, used, shine:open&&!used, missed:n?missed:0,
    doneIn:SHRINE.CANDLES-n-(used?0:1)}; }   // days from today to the last candle when no day is missed
/* a new target starts a new round; a target that can take no more fragments hands its candles over */
function shrinePick(S,hero,keep){ S=S||{}; return {hero, n:keep||S.hero===hero?S.n|0:0, k:S.k||'', since:keep||S.hero===hero?S.since||'':''}; }
function shrinePledge(S,day){ const n=(S.n|0)+1, full=n>=SHRINE.CANDLES;
  return {next:{hero:S.hero, n:full?0:n, k:day, since:full?'':(S.n?S.since:day)}, frags:SHRINE.FRAGS+(full?SHRINE.BONUS:0), full, candle:n}; }

/* ---- GUILD FIRE: one free log a member a day. g.fire[day] = {base, logs:{id:1}}, kept KEEP_DAYS; led.fire = {k,gid,claimed:[]} */
const FIRE=Object.freeze({LEVEL:13, FLOOR:10, KEEP_DAYS:14, TIERS:Object.freeze([
  {pct:30, coins:100},
  {pct:50, coins:150, goldBuys:0.5},
  {pct:70, coins:200, gems:5},
  {pct:90, coins:250, stamina:60},
].map(Object.freeze))});
function fireDay(g,day){ const F=g&&g.fire; return F&&typeof F==='object'&&F[day]||null; }
function fireAdd(g,day,id,members){ if(!g.fire||typeof g.fire!=='object') g.fire={};
  for(const k of Object.keys(g.fire)) if(dayNo(day)-dayNo(k)>FIRE.KEEP_DAYS) delete g.fire[k];
  const D=g.fire[day]||(g.fire[day]={base:Math.max(FIRE.FLOOR,members|0),logs:{}}); D.logs[id]=1; return D; }
function fireCount(D){ return D?Object.keys(D.logs||{}).length:0; }
function firePct(D){ return D?fireCount(D)/Math.max(FIRE.FLOOR,D.base|0)*100:0; }
function fireReached(D){ const p=firePct(D)+1e-9; return FIRE.TIERS.filter(t=>p>=t.pct).length; }
/* the tiers this player can still take for that day: only a member who added a log, each tier once */
function fireOpen(F,D,id){ if(!F||!D||!D.logs||!D.logs[id]) return []; const got=new Set(F.claimed||[]), n=fireReached(D); return FIRE.TIERS.map((_,i)=>i).filter(i=>i<n&&!got.has(i)); }

/* ---- THE WANDERING MERCHANT: one a day for the whole server, the same for everyone. His whole day is worked out from the day's seed, so
   nothing is stored: posAt(t) says where he is. Squares are the 220-grid squares every march time uses (never the drawn grid). */
const MERCHANT=Object.freeze({LEVEL:20, SQUARE_MS:3*60000, REST_MS:10*60000, SCOUT_MS:6000,   // SCOUT_MS: scouts ride 10x as fast as a march (1 square a minute); nothing makes a chase faster or slower
  LEG_MIN:4, LEG_MAX:25, DAY_MS:26*3600000});
function rng(seed){ let a=seed>>>0; return ()=>{ a=(a+0x6D2B79F5)>>>0; let t=a; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }; }
const dist=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)/GEO_OLD;
/* R = world-realm.js. He walks straight lines whose every step is the region's open land: never sea, a city, an oasis, the World Tree or a wild islet. */
function merchantRoute(R,seed,start){ const G=R.GEO, rand=rng(seed), regions=['crystor','draymon','tefron','alumron'], pick=a=>a[Math.floor(rand()*a.length)];
  const region=pick(regions), open=(cx,cy)=>R.landZone(cx,cy)===region&&!R.isSite(cx,cy)&&!R.isTree(cx,cy)&&!G.coreCell(cx,cy);
  const cells=R.zoneCells(region).filter(c=>open(c[0],c[1])); if(!cells.length) throw Error('merchant: no open land in '+region);
  const at=c=>({x:G.xOf(c[0]),y:G.yOf(c[1])}), step=G.CELL/10;   // fine enough that a diagonal never clips a closed corner
  const clear=(a,b)=>{ const d=Math.hypot(b.x-a.x,b.y-a.y), n=Math.max(1,Math.ceil(d/step)); for(let i=0;i<=n;i++){ const x=a.x+(b.x-a.x)*i/n, y=a.y+(b.y-a.y)*i/n; if(!open(G.col(x),G.row(y))) return false; } return true; };
  const next=from=>{ for(let i=0;i<400;i++){ const p=at(pick(cells)), d=dist(from,p); if(d>=(i<300?MERCHANT.LEG_MIN:1)&&d<=MERCHANT.LEG_MAX&&clear(from,p)) return p; } return null; };
  let p=null; for(let i=0;i<60&&!p;i++){ const c=at(pick(cells)); if(next(c)) p=c; } if(!p) p=at(cells[0]);
  const legs=[]; let t=start; const end=start+MERCHANT.DAY_MS;
  while(t<end){ const q=next(p); if(!q){ legs.push({t0:t,t1:end,a:p,b:p}); break; }
    const ms=Math.round(dist(p,q)*MERCHANT.SQUARE_MS); legs.push({t0:t,t1:t+ms,a:p,b:q}); t+=ms; legs.push({t0:t,t1:t+MERCHANT.REST_MS,a:q,b:q}); t+=MERCHANT.REST_MS; p=q; }
  return {region,start,legs}; }
function merchantAt(route,t){ const L=route.legs, g=L.find(l=>t<l.t1)||L[L.length-1], f=Math.max(0,Math.min(1,(t-g.t0)/Math.max(1,g.t1-g.t0)));
  return {x:g.a.x+(g.b.x-g.a.x)*f, y:g.a.y+(g.b.y-g.a.y)*f, walk:g.a!==g.b&&t>=g.t0, left:g.b.x<g.a.x, until:g.t1}; }
/* the scout follows him at a fixed speed: the moment and the place they meet. His path is known, so the trip is fixed when it starts. */
function merchantChase(route,from,now){ let T=now; for(let i=0;i<40;i++){ const p=merchantAt(route,T), n=now+Math.max(1000,Math.round(dist(from,p)*MERCHANT.SCOUT_MS)); if(Math.abs(n-T)<=1){ T=n; break; } T=n; }
  const p=merchantAt(route,T); return {arriveAt:T, travel:T-now, to:{x:p.x,y:p.y}}; }
/* each item once a player a day; prices in gold buys at the player's level. No diamonds in or out, no Teleport Scrolls, no stamina. */
function merchantStall(level,haul,hero){ return [
  {id:'gift',   kind:'xp',     n:Math.max(1,Math.floor(level/2)), buys:0},
  {id:'scroll', kind:'scroll', n:1, buys:2},
  level>=25?{id:'goods', kind:'dust', n:400, buys:1}:{id:'goods', kind:'res', n:haul, buys:1},
  {id:'frags',  kind:'frags',  n:10, buys:3, hero} ]; }
module.exports={SHRINE,shrineView,shrinePick,shrinePledge,FIRE,fireDay,fireAdd,fireCount,firePct,fireReached,fireOpen,MERCHANT,merchantRoute,merchantAt,merchantChase,merchantStall,dist};
