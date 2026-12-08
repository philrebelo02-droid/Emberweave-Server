'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const server=read('server.js'),page=read('emberweave-heroes.html'),SG=require('../assets/ui/world-siege.js');
const H=3600000, start=1e12;
const pick=(text,a,b)=>{const i=text.indexOf(a),j=text.indexOf(b,i);assert(i>=0&&j>i,a);return text.slice(i,j)};
let now=start;
const ctx=vm.createContext({WAR_SHRINE:require(require('path').join(__dirname,'..','server','war-shrine.js')),shrineOf:u=>{const l=(u.led=u.led||u.ledger||{});return l.shrine=l.shrine||{r:{},dimUntil:0,day:''};},nyDayKey:t=>new Date(t||1e12).toISOString().slice(0,10),Date:{now:()=>now},ensureLedger:u=>u.ledger,ledgerView:u=>({gems:u.ledger.gems}),
  ensureAcad:()=>({lv:{academy:0}}),patronLevels:()=>({prestiged:false}),WORLD_LOCATION:{REGIONS:{}}});
vm.runInContext(pick(server,'const WALL_DUR=','const PATRON_COSTS='),ctx);
const account=pct=>({id:'p1',wallDur:{pct,t:start},ledger:{gems:240}});
const zero=account(0);
assert.equal(ctx.wallView(zero,start).fullInMs,30*H);
assert.equal(ctx.wallView(zero,start+15*H).pct,50);
assert(ctx.wallDur(zero,start+30*H).pct>=100-1e-9);
const neverClaimed=account(30), snapshot=JSON.stringify(neverClaimed);
assert(ctx.wallView(neverClaimed,start+3*H).pct>30);
assert.equal(JSON.stringify(neverClaimed),snapshot,'reading natural recovery never claims a repair');
const strong=account(100);
assert.equal(ctx.wallFreeRepair(strong,start).code,'full');
assert.equal(strong.wallFreeAt,undefined,'full wall does not spend a free repair');
const u=account(50);
assert.equal(ctx.wallFreeRepair(u,start).wall.pct,55);
assert.equal(u.wallFreeAt,start+H);
assert.equal(u.ledger.gems,240);
const blocked=ctx.wallFreeRepair(u,start+H-1);
assert.equal(blocked.code,'cooldown');
assert.equal(blocked.nextAt,start+H);
assert.equal(u.wallDur.pct,55,'a rejected claim does not alter stored durability');
assert.equal(ctx.wallFreeRepair(u,start+H).ok,true);
assert.equal(u.wallFreeAt,start+2*H,'exact hour boundary unlocks one charge');
assert.equal(ctx.wallFreeRepair(account(98),start).wall.pct,100);
assert.equal(ctx.wallFreeRepair(account(20),start+8*H).wall.pct,51.7,'missed hours do not stack extra charges');

let player=account(40), persisted=false, idem=new Map();
ctx.body=async req=>req.body;
ctx.send=(_,status,data)=>({status,data});
ctx.durableCommit=(user,key,fn)=>{
  if(idem.has(key)) return idem.get(key);
  const staged=structuredClone(user), result=fn(staged,{});
  if(result.ok){persisted=true;Object.assign(user,staged);idem.set(key,result);}
  return result;
};
vm.runInContext('async function runRoute(p,req,res,me){'+pick(server,"  if(p==='/api/wall/free-repair'","  /* v1092 EGP / EDP routes")+'}',ctx);

const city=SG.byId('city-ashford'),oasis=SG.byId('oasis-nw');
assert.equal(SG.protectionMs(city),12*H);
assert.equal(SG.protectionMs(oasis),H);
const holder={type:'guild',id:'holders',name:'Holder',protectedUntil:start+12*H};
const outsider={id:'p',guildId:'outsiders'}, check={site:city,castle:{x:city.x,y:city.y},holder,me:outsider};
assert.deepEqual(SG.protectionClock(12*H),{h:12,m:'00'});
assert.match(SG.refusal({...check,now:start}),/12h 00m/);
assert.match(SG.refusal({...check,now:start+12*H-1}),/0h 01m/);
assert.equal(SG.refusal({...check,now:start+12*H}),null,'enemy can attack at expiry');
assert.equal(SG.garrisonRefusal({...check,me:{id:'holder',guildId:'holders'}}),null,'holder can still defend during bubble');
assert.match(server,/protectedUntil:now\+WORLD_SIEGE\.protectionMs\(site\)/,'new city captures persist the shared protection duration');
ctx.siegeApi=()=>SG;
ctx.wmSyncOwnCastleDome=()=>false;
ctx.ewT=(k,{h,m})=>k+' '+h+':'+m;
const caption={textContent:''};let removed=false;
const bubble={parentElement:{dataset:{siteId:city.id}},querySelector:()=>caption,remove(){removed=true}};
const panelTimes=[];
ctx._siegeState={sites:{[city.id]:holder}};
ctx.document={getElementById:id=>id==='wzoneInner'?{querySelectorAll:()=>removed?[]:[bubble]}:id==='siegePanel'?{_tickCityProtection:n=>panelTimes.push(n)}:null};
vm.runInContext(pick(page,'function wmCityShieldUntil(','function drawSiegeHolders(')+pick(page,'function wallFreeClock(','function renderWallDur('),ctx);
assert.equal(ctx.wallFreeClock(H),'60:00');
assert.equal(ctx.wallFreeClock(59001),'01:00');
ctx.wmTickCityProtection();assert.equal(caption.textContent,'siege.city_bubble 12:00');
now=start+12*H;ctx.wmTickCityProtection();assert(removed);assert.equal(panelTimes.at(-1),now);
assert.match(page,/id="spCityBubble"/);
assert.match(page,/free\.onclick=async\(\)=>\{[\s\S]+?api\('\/api\/wall\/free-repair'/);
const versions=JSON.parse(page.match(/const EW_LANG_V=(\{[^\n]+\});/)[1]);
const inline=JSON.parse(page.match(/const EW_LANG_EN=(\{[^\n]+\});/)[1]), keys={'wall.free_repair':['pct'],'wall.free_repair_wait':['t'],'siege.city_bubble':['h','m'],'siege.target_protected_hm':['h','m','name']};
assert.equal(Object.keys(versions).length,16);
for(const [code,version] of Object.entries(versions)){
  const raw=read('lang/'+code+'.json'),d=JSON.parse(raw);
  assert.equal(crypto.createHash('sha1').update(raw).digest('hex').slice(0,8),version,'locale cache version '+code);
  for(const [key,vars] of Object.entries(keys)){
    assert(d[key],code+' missing '+key);
    assert.deepEqual([...d[key].matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort(),vars);
    if(code==='en') assert.equal(d[key],inline[key]);
  }
}
assert.match(page,/LANG\.cur==='qps'\?'\\u27e6'\+s\+'\\u27e7'/,'pseudo-locale wraps the same UI text');
for(const s of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(s[1]);
(async()=>{
  now=start;
  const post=(requestId,user=player)=>ctx.runRoute('/api/wall/free-repair',{method:'POST',body:{requestId}},null,user);
  assert.equal((await post('a',null)).status,401);
  assert.equal((await post('')).status,400);
  const one=await post('a'); assert.equal(one.status,200);assert(persisted);
  assert.equal(player.wallDur.pct,45);assert.equal(player.wallFreeAt,start+H);
  assert.equal((await post('a')).data.wall.pct,45,'retrying the same request returns the same receipt');
  const tooSoon=await post('b');assert.equal(tooSoon.status,429);assert.equal(tooSoon.data.nextAt,start+H);
  assert.equal(player.wallDur.pct,45);assert.equal(player.ledger.gems,240);
  console.log('City protection and hourly wall repair: boundaries, durable route, UI and 16 locale dictionaries passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
