'use strict';
/* v1577 DAILY FEATURES, batch 1 (Phil 18 Dec 2026: "I want free players to feel like if they don't log on every single day, they're gonna fall
   behind"; specs: 5 Crew/Claude/daily-hook-1218). Pure rules, no I/O: the Ember Hearth's fill, the Fortune Wheel's table, missed days and the
   Today rows. server.js owns the clock, the account and every payment; nothing here is ever read from the page.
   The day is the game day (09:00 New York, nyDayKey). led.daily = { since, hearth:{at,k}, wheel:{k,last}, log:{m,wheel:[days],wish:[days]} }. */
const HOUR=3600000;
const OPEN_STAGE=5;                       // Hearth and Wheel open with the free diamond wish (stage 1-5)
const CROWN_MULT=3;                       // first Arena win of the day: Arena Coins x3
const HEARTH=Object.freeze({FULL_MS:24*HOUR, MIN_MS:HOUR, START_MS:12*HOUR, STAMINA:24});
/* chances in percent, sum 100. About 3.45 diamonds a day on average. Never a mythic, never a shop hero (server.js picks heroes with heroNoFreeDrop). */
const WHEEL=Object.freeze([
  {id:'gold',    pct:24, goldBuys:0.5},
  {id:'xp',      pct:20},
  {id:'stamina', pct:18, n:30},
  {id:'gems10',  pct:12, gems:10},
  {id:'frags',   pct:12, n:3},
  {id:'roast',   pct:8,  n:1},
  {id:'gems25',  pct:5,  gems:25},
  {id:'jackpot', pct:1,  gems:100, n:10},
].map(Object.freeze));
if(WHEEL.reduce((s,x)=>s+x.pct,0)!==100) throw Error('Fortune Wheel chances do not add to 100');

const potions=level=>Math.max(3,Math.floor((level|0)/4));
const open=led=>((led.camp&&led.camp.cleared)|0)>=OPEN_STAGE;

/* creates or rolls the player's daily record; true when something changed (the caller saves) */
function ensure(led,day,now){ let ch=false;
  if(!led.daily||typeof led.daily!=='object'||Array.isArray(led.daily)){ led.daily={}; ch=true; }
  const D=led.daily;
  if(!D.log||D.log.m!==day.slice(0,7)){ D.log={m:day.slice(0,7),wheel:[],wish:[]}; ch=true; }
  if(open(led)){
    if(!D.since){ D.since=day; ch=true; }
    if(!D.hearth){ D.hearth={at:now-HEARTH.START_MS,k:''}; ch=true; }   // the first fire is half full
  }
  return ch; }

function hearthView(led,level,goldBuy,day,now){
  const H=led.daily&&led.daily.hearth; if(!H||!open(led)) return {unlocked:false};
  const age=Math.max(0,now-(+H.at||0)), fill=Math.min(age,HEARTH.FULL_MS)/HEARTH.FULL_MS, part=n=>Math.floor(n*fill+1e-9);
  const ready=age>=HEARTH.MIN_MS, used=H.k===day;
  return {unlocked:true, fill, ready, used, shine:ready&&!used, full:age>=HEARTH.FULL_MS,
    readyMs:Math.max(0,HEARTH.MIN_MS-age), fullMs:Math.max(0,HEARTH.FULL_MS-age), lostMs:Math.min(HEARTH.FULL_MS,Math.max(0,age-HEARTH.FULL_MS)),
    now:{gold:part(goldBuy),stamina:part(HEARTH.STAMINA),xp:part(potions(level))} }; }
function hearthTake(led,day,now){ led.daily.hearth={at:now,k:day}; }

/* roll = a whole number 0-99 from crypto.randomInt(100) */
function wheelPick(roll){ let a=0; for(let i=0;i<WHEEL.length;i++){ a+=WHEEL[i].pct; if(roll<a) return i; } throw Error('wheel roll '+roll); }
function wheelView(led,day){ const W=(led.daily&&led.daily.wheel)||{}, unlocked=open(led), used=W.k===day;
  return {unlocked, used, shine:unlocked&&!used, last:used?W.last||null:null, missed:missed(led,'wheel',day)}; }

function mark(led,what,day){ const L=led.daily&&led.daily.log; if(L&&L.m===day.slice(0,7)&&!L[what].includes(day)) L[what].push(day); }
/* game days of this month before today, since the player could use it, that went unused */
function missed(led,what,day){ const D=led.daily; if(!D||!D.since||!D.log||D.log.m!==day.slice(0,7)) return 0;
  const first=day.slice(0,8)+'01', from=D.since>first?D.since:first, days=(Date.parse(day)-Date.parse(from))/86400000;
  return Math.max(0,days-D.log[what].filter(x=>x>=from&&x<day).length); }

/* one Today row: left = free uses still open today (0 = done) */
const row=(id,go,left,max)=>({id,go,left:Math.max(0,left),max,done:left<=0});
module.exports={HOUR,OPEN_STAGE,CROWN_MULT,HEARTH,WHEEL,potions,open,ensure,hearthView,hearthTake,wheelPick,wheelView,mark,missed,row};
