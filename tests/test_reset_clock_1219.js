// The 09:00 New York reset on the clock-change days (19 Dec 2026, Phil: every daily reset is at 09:00 New York time, always).
// The day key read the New York offset of (t - 9 h) instead of t, so 14 March 2027 turned at 10:00 and 7 November 2027 at 08:00.
// Every expected time below is an absolute UTC timestamp, so the key and the countdown cannot agree on a wrong hour.
//   node tests/test_reset_clock_1219.js [folder of another checkout]   (no server, no browser)
'use strict';
const fs=require('fs'), path=require('path'), vm=require('vm');
const ROOT=process.argv[2]?path.resolve(process.argv[2]):path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8').replace(/\r\n/g,'\n');
const SERVER=read('server.js'), CLIENT=read('emberweave-heroes.html'), TEMPLE=read('server/temple-of-ash.js');
let pass=0, fail=0; const ok=(c,m)=>{ if(c) pass++; else { fail++; console.log('  FAIL '+m); } };
const eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+' (got '+JSON.stringify(a)+', expected '+JSON.stringify(b)+')');
const iso=t=>new Date(t).toISOString(), M=60000, H=3600000;
function grab(src,re,what){ const m=src.match(re); if(!m) throw new Error('could not find '+what); return m[0]; }
let clock=0;
class FakeDate extends Date{ constructor(...a){ if(a.length) super(...a); else super(clock); } static now(){ return clock; } }
const context=code=>{ const c=vm.createContext({Date:FakeDate,Math,Intl,Map,Number}); vm.runInContext(code,c); return c; };

const etCode=grab(SERVER,/const _etFmt=new Intl\.DateTimeFormat\([\s\S]*?\);/,'_etFmt')+'\n'+grab(SERVER,/function etOffsetMs\(t\)\{[\s\S]*?\n[^\n]*\}/,'etOffsetMs')+'\nconst GAME_DAY_START_MS=9*3600000;\n';
const S=context(etCode+[
  grab(SERVER,/function nyDayKey\(t\)\{[^\n]*\}/,'nyDayKey'),
  grab(SERVER,/function signinCalendarDay\(now\)\{[\s\S]*?return \{y,m0,day,dow,dim\}; \}/,'signinCalendarDay'),
  grab(SERVER,/function dailyResetMs\(now\)\{[^\n]*\}/,'dailyResetMs'),
  grab(SERVER,/function dungeonNextReset\(\)\{[^\n]*\}/,'dungeonNextReset'),
  grab(SERVER,/function gshopWeekKey\(\)\{[^\n]*\}/,'gshopWeekKey'),
  grab(SERVER,/function vaultDayIndex\(\)\{[^\n]*\}/,'vaultDayIndex')].join('\n'));
const C=context([
  grab(CLIENT,/function arenaDayKey\(\)\{[^\n]*\n[^\n]*\}/,'client arenaDayKey'),
  grab(CLIENT,/function arenaNextResetMs\(\)\{[\s\S]*?\n(?=function )/,'client arenaNextResetMs'),
  grab(CLIENT,/function signinNow\(\)\{[^\n]*\}/,'client signinNow')].join('\n'));
const T=context('let '+grab(TEMPLE,/dayKey = function \(\) \{[\s\S]*?(?=\n  function setDayKey)/,'temple dayKey')+'\nfunction templeKey(){ return dayKey(); }');
const clientDay=()=>{ const d=C.signinNow(); return [d.getFullYear(),d.getMonth(),d.getDate()]; };

console.log('== 1. 08:59 and 09:00 New York around both 2027 clock changes ==');
// [New York date, 09:00 in UTC, the next 09:00 in UTC, guild-shop week before 09:00, from 09:00]
const DAYS=[
  ['2027-03-13',Date.UTC(2027,2,13,14),Date.UTC(2027,2,14,13),'2027-03-08','2027-03-08'],
  ['2027-03-14',Date.UTC(2027,2,14,13),Date.UTC(2027,2,15,13),'2027-03-08','2027-03-08'],
  ['2027-03-15',Date.UTC(2027,2,15,13),Date.UTC(2027,2,16,13),'2027-03-08','2027-03-15'],
  ['2027-11-06',Date.UTC(2027,10,6,13),Date.UTC(2027,10,7,14),'2027-11-01','2027-11-01'],
  ['2027-11-07',Date.UTC(2027,10,7,14),Date.UTC(2027,10,8,14),'2027-11-01','2027-11-01'],
  ['2027-11-08',Date.UTC(2027,10,8,14),Date.UTC(2027,10,9,14),'2027-11-01','2027-11-08'],
];
const prevDay=d=>iso(Date.parse(d+'T00:00:00Z')-24*H).slice(0,10);
for(const [day,nine,next,wkBefore,wkFrom] of DAYS) for(const [label,t,key,reset,week] of [['08:59',nine-M,prevDay(day),nine,wkBefore],['09:00',nine,day,next,wkFrom]]){
  clock=t; const at=day+' '+label, [y,m,d]=key.split('-').map(Number);
  eq(S.nyDayKey(t),key,at+' server day key'); eq(S.nyDayKey(),key,at+' server day key, no argument');
  const c=S.signinCalendarDay(t); eq([c.y,c.m0,c.day,c.dow,c.dim],[y,m-1,d,new Date(Date.UTC(y,m-1,d)).getUTCDay(),new Date(Date.UTC(y,m,0)).getUTCDate()],at+' sign-in day');
  eq(iso(t+S.dailyResetMs(t)),iso(reset),at+' countdown ends'); eq(iso(S.dungeonNextReset()),iso(reset),at+' shop / sweep reset');
  eq(S.gshopWeekKey(),week,at+' guild shop week'); eq(S.vaultDayIndex(),Date.parse(key)/(24*H),at+' vault rotation');
  eq(C.arenaDayKey(),key,at+' client day key'); eq(iso(t+C.arenaNextResetMs()),iso(reset),at+' client countdown ends');
  eq(clientDay(),[y,m-1,d],at+' client sign-in day'); eq(T.templeKey(),key,at+' Temple default day'); }

console.log('== 2. a month that starts on a clock-change day: 1 November 2026 ==');
{ const nine=Date.UTC(2026,10,1,14); for(const [t,m0,day] of [[nine-M,9,31],[nine,10,1]]){ clock=t; const c=S.signinCalendarDay(t);
    eq([c.m0,c.day],[m0,day],iso(t)+' sign-in month'); eq(clientDay().slice(1),[m0,day],iso(t)+' client sign-in month'); } }

console.log('== 3. every hour, 1 Dec 2026 - 31 Dec 2027 ==');
// The rule before this change, kept here to prove that no day key moves outside the two changed hours.
const OLD=context(etCode+`
function nyDayKey(t){ const tt=(t||Date.now())-9*3600000, off=etOffsetMs(tt); return new Date(tt-off).toISOString().slice(0,10); }
function signinCalendarDay(now){ const t=now-9*3600000, g={}; for(const pt of _etFmt.formatToParts(new Date(t))) g[pt.type]=pt.value;
  const y=+g.year, m0=+g.month-1, day=+g.day, dow=new Date(Date.UTC(y,m0,day)).getUTCDay(), dim=new Date(Date.UTC(y,m0+1,0)).getUTCDate(); return {y,m0,day,dow,dim}; }
function dailyResetMs(now){ const s=now-GAME_DAY_START_MS, off=etOffsetMs(s), next=(Math.floor((s-off)/86400000)+1)*86400000; let at=next+off; at=next+etOffsetMs(at); return Math.max(0,at+GAME_DAY_START_MS-now); }
function clientKey(){ return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(Date.now()-9*3600000)); }
function clientReset(){ const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(new Date());
  const get=t=>+(parts.find(p=>p.type===t)||{value:0}).value; let secsNow=get('hour')*3600+get('minute')*60+get('second'); let diff=9*3600-secsNow; if(diff<=0)diff+=24*3600; return diff*1000; }`);
const diff={key:[],signin:[],countdown:[],clientKey:[],clientCountdown:[]}; let hours=0, parity=0;
for(let t=Date.UTC(2026,11,1,5);t<Date.UTC(2028,0,1,5);t+=H){ clock=t; hours++;
  const key=S.nyDayKey(t), left=S.dailyResetMs(t);
  if(key!==OLD.nyDayKey(t)) diff.key.push(iso(t)); if(JSON.stringify(S.signinCalendarDay(t))!==JSON.stringify(OLD.signinCalendarDay(t))) diff.signin.push(iso(t));
  if(left!==OLD.dailyResetMs(t)) diff.countdown.push(iso(t)); if(C.arenaDayKey()!==OLD.clientKey()) diff.clientKey.push(iso(t));
  if(C.arenaNextResetMs()!==OLD.clientReset()) diff.clientCountdown.push(iso(t));
  const cd=clientDay(); if(C.arenaDayKey()!==key||T.templeKey()!==key||C.arenaNextResetMs()!==left||S.dungeonNextReset()-t!==left||cd[0]!==+key.slice(0,4)||cd[1]!==+key.slice(5,7)-1||cd[2]!==+key.slice(8)) parity++;
  if(S.nyDayKey(t+left-1)!==key||S.nyDayKey(t+left)<=key) parity++; }
for(const k in diff) console.log('  differs from the old rule, '+k+': '+(diff[k].length>3?diff[k].length+' hours, '+diff[k][0]+' .. '+diff[k][diff[k].length-1]:diff[k].join(', ')||'none'));
const SPRING='2027-03-14T13:00:00.000Z', AUTUMN='2027-11-07T13:00:00.000Z';   // 09:00-10:00 EDT, 08:00-09:00 EST
ok(hours>9400,'hours checked '+hours); eq(parity,0,'client, Temple and server agree, and the countdown ends on the change of day');
eq(diff.key,[SPRING,AUTUMN],'day key: only the two wrong hours move'); eq(diff.signin,[SPRING,AUTUMN],'sign-in day: only the two wrong hours move'); eq(diff.clientKey,[SPRING,AUTUMN],'client day key: only the two wrong hours move');
ok(diff.countdown.every(x=>/^2027-(03-1[34]|11-0[67])T/.test(x))&&diff.clientCountdown.every(x=>/^2027-(03-1[34]|11-0[67])T/.test(x)),'countdowns move only within the clock-change game days');

console.log('== 4. the hour cache gives the same key in any order ==');
{ const day=t=>S.nyDayKey(t), ts=[]; for(let t=Date.UTC(2027,2,13);t<Date.UTC(2027,2,16);t+=7*M+13) ts.push(t); for(let t=Date.UTC(2027,10,6);t<Date.UTC(2027,10,9);t+=7*M+13) ts.push(t);
  const a=ts.map(day), b=ts.slice().reverse().map(day).reverse(); S.etOffsetMs._c.clear(); eq(b,a,'backwards = forwards'); ok(ts.every((t,i)=>{ S.etOffsetMs._c.clear(); return day(t)===a[i]; }),'cold cache = warm cache'); }

console.log('== 5. the other countdowns use the one clock ==');
ok(/gemFreeNextMs=dailyResetMs\(now\);/.test(SERVER),'the free diamond wish countdown is dailyResetMs');
ok(/nextResetUTC:new Date\(_mNow\+dailyResetMs\(_mNow\)\)\.toISOString\(\)/.test(SERVER),'the manifest reset time is dailyResetMs');
for(const [n,src] of [['server.js',SERVER],['emberweave-heroes.html',CLIENT],['server/temple-of-ash.js',TEMPLE]])
  ok(!/Date\.now\(\) ?- ?9 ?\* ?3600000|now-9\*3600000|now-GAME_DAY_START_MS|_sh-nyOff/.test(src),n+' has no day that is read 9 h earlier');

console.log('test_reset_clock_1219.js: PASS: '+pass+'  FAIL: '+fail); process.exitCode=fail?1:0;
