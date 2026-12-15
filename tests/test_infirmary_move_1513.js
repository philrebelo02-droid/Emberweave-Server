'use strict';
// v1513 (Infirmary walk follow-up, 9 Dec 2026): the guild Infirmary heals a member's hurt heroes while the castle stands inside the
// guild area, counted lazily from witch.infAt. v1512 settled that clock on guild changes; a castle MOVE did not settle it, so a castle
// that moved INTO the area after N hours outside healed those N hours at the next settle, and one that moved OUT lost the hours it
// had served inside. Now every castle move (targeted / wild teleport, region transfer, wall-fall relocation, re-placement) settles
// first. Runs the real server.js code (Infirmary heal + settle, the relocate route, wallRelocate, worldLocation) in a vm.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const GB=require(path.join(root,'server','guild-buildings.js')), WITCH=require(path.join(root,'server','witches-hut.js'));
const src=fs.readFileSync(path.join(root,'server.js'),'utf8').replace(/\r\n/g,'\n');
let P=0; const ok=(c,n,x)=>{assert.ok(c,n+(x===undefined?'':' '+JSON.stringify(x)));P++;console.log('  ok   '+n);};
const slice=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i); assert.ok(i>=0&&j>i,'slice '+a); return src.slice(i,j);};

const H=3600000, IN={region:'r',x:50,y:50}, OUT={region:'r',x:901,y:900};
const guild={id:'g',buildings:{embassy:{level:1,x:50,y:50},infirmary:{level:1,x:50,y:50}},members:['U']};
const DB={guilds:{g:guild},users:{},idem:{}};
let nextSquare=IN;
const ctx=vm.createContext({
  DB, GUILD_BLD:GB, WITCH, Date, JSON, Object, Math, Number, String, Error, Set, kingWildCooldownMs:()=>24*3600000,   /* v1547: no World Tree reign here (Calm Seas off); v1558: the free cooldown is 24 h (v1543) */
  ensureLedger:u=>{u.led=u.led||{gems:5000}; return u.led;}, ledPlayerLevel:()=>70, ledTx(){},
  WORLD_LOCATION:{REGIONS:{r:1,s:1},snap:(x,y)=>({x,y}),isLand:()=>true,isCity:()=>false,isOasis:()=>false,targetAllowed:()=>true,
    castleKey:(x,y)=>x+','+y,footKeys:()=>[],openInRegion:r=>({...nextSquare,region:r}),nearestInRegion:r=>({...nextSquare,region:r}),
    REALM:{zoneCells:()=>[],isTree:null},valid:()=>false,footBlocked:()=>false,place:()=>({...nextSquare})},
  WORLD_TERRAIN_BLOCKED:new Set(), WORLD_MINES:{field:()=>[],epochAt:()=>0}, mineFieldLive:()=>[], worldBlockedKeys:()=>new Set(), worldSquareTaken:()=>false,
  worldTravelDay:()=>1, worldTravelState:u=>u.travel, WILD_TELE_FREE_MS:24*H, WILD_SCROLL_CD_MS:6*H,   /* v1543: the wild rule's two times */
  worldCityMarches:()=>[], worldMineMarches:()=>[], worldView:()=>({ok:true}), ledgerView:()=>({}),
  patronShadyPrice:(u,l,k,p)=>p, crypto:{randomInt:()=>0}, send:(res,code,o)=>o, _durableIdemActive:true,
});
vm.runInContext(slice('/* v1510 Storehouse: 3 % a level','/* Bloodbanner (Phil'),ctx);
vm.runInContext(slice('function wallRelocate(','function wallSettleGrace('),ctx);
vm.runInContext(slice('function worldLocation(u){','/* v1235 CITY SIEGE'),ctx);
// the relocate route as written in server.js, with the durable wrapper running the planner on the account directly
const routeSrc=slice("    const out=worldMoveDurable(me,me.id+':worldmove:'+p+':'+rid,(me)=>{","    return send(res,out.storageFailed");
const relocate=vm.runInContext('(function(me,b){ const p="/api/world/relocate", rid="t", res=null; const worldLocation=u=>u.worldLocation; const worldMoveDurable=(u,k,fn)=>fn(u); '+routeSrc+' return out; })',ctx);

const pct=GB.infirmaryPct(guild,50,50);
ok(pct===3&&GB.infirmaryPct(guild,901,900)===0,'fixture: Infirmary Lv1 heals 3 % an hour inside the area, 0 outside');
const user=(loc,sinceH)=>{ const u={id:'U',guildId:'g',worldLocation:{...loc},witch:{hp:{k1:5000},infAt:Date.now()-sinceH*H},
  travel:{teleDay:1,teleUsed:0,teleScrolls:0,wildLast:0,wildScrolls:0,lastTransfer:0}}; DB.users.U=u; return u; };
const near=(v,want,n)=>ok(v>=want-2&&v<=want+5,n,v);

// 1. moving IN after 10 h outside: those 10 h never heal
for(const [kind,b] of [['targeted teleport',{kind:'targeted',x:50,y:50}],['wild teleport',{kind:'wild'}],['region transfer',{kind:'transfer',region:'s'}]]){
  const u=user(OUT,10); nextSquare=IN;
  const r=relocate(u,b); ok(r.ok&&u.worldLocation.x===50,kind+': the castle moves into the guild area',r);
  ok(u.witch.hp.k1===5000,kind+' in after 10 h outside: no healing for the hours outside',u.witch.hp.k1);
  ctx.guildInfirmaryHeal(u,u.witch,Date.now()+H);
  near(u.witch.hp.k1,5000+pct*100,kind+' in: the next hour inside heals 3 % (about 5300), not 11 h');
}
// 2. moving OUT after 2 h inside: those 2 h heal at the move, nothing after
for(const [kind,b] of [['targeted teleport',{kind:'targeted',x:901,y:900}],['wild teleport',{kind:'wild'}],['region transfer',{kind:'transfer',region:'s'}]]){
  const u=user(IN,2); nextSquare=OUT;
  const r=relocate(u,b); ok(r.ok&&u.worldLocation.x===901,kind+': the castle moves out of the guild area',r);
  near(u.witch.hp.k1,5000+2*pct*100,kind+' out after 2 h inside: those 2 h heal on the move (about 5600)');
  const hp=u.witch.hp.k1; ctx.guildInfirmaryHeal(u,u.witch,Date.now()+5*H);
  ok(u.witch.hp.k1===hp,kind+' out: no Infirmary healing after leaving the area',u.witch.hp.k1);
}
// 3. wall-fall relocation (wallRelocate): out credits the time inside, in gives nothing for the time outside
{ const u=user(IN,2); nextSquare=OUT; const now=Date.now();
  ok(ctx.wallRelocate(u,now)&&u.worldLocation.x===901,'wall falls: the castle is relocated out of the area');
  near(u.witch.hp.k1,5000+2*pct*100,'wall-fall out after 2 h inside: those 2 h heal');
  const hp=u.witch.hp.k1; ctx.guildInfirmaryHeal(u,u.witch,now+5*H); ok(u.witch.hp.k1===hp,'wall-fall out: nothing after',u.witch.hp.k1); }
{ const u=user(OUT,10); nextSquare=IN; const now=Date.now();
  ok(ctx.wallRelocate(u,now)&&u.worldLocation.x===50,'wall falls: the castle is relocated into the area');
  ctx.guildInfirmaryHeal(u,u.witch,now+H); near(u.witch.hp.k1,5000+pct*100,'wall-fall in after 10 h outside: only the hour inside heals'); }
// a wall-fall settled at an earlier battle time never winds the clock back (no hours healed twice)
{ const u=user(IN,0); const now=Date.now(); nextSquare=IN; u.witch.infAt=now;
  ctx.guildInfirmarySettle(u,now-3*H); ok(u.witch.infAt===now,'a settle at an earlier moment leaves the clock where it is',u.witch.infAt); }
// 4. re-placement by worldLocation() (castle on a blocked square) settles too
{ const u=user(OUT,10); nextSquare=IN; DB.users.U=u;
  const at=ctx.worldLocation(u); ok(at&&u.worldLocation.x===50,'re-placement moves the castle into the area');
  ctx.guildInfirmaryHeal(u,u.witch,Date.now()+H); near(u.witch.hp.k1,5000+pct*100,'re-placement in after 10 h outside: only the hour inside heals'); }
// 5. staying inside: unchanged
{ const u=user(IN,3); ctx.guildInfirmaryHeal(u,u.witch,Date.now());
  near(u.witch.hp.k1,5000+3*pct*100,'staying inside 3 h: 3 h heal as before (about 5900)'); }
// 6. every castle move in server.js settles the Infirmary on the same line, before worldLocation changes
{ const lines=src.split('\n').filter(l=>/(^|[^.\w])(u|d|me|draft)\.worldLocation\s*=[^=]/.test(l));
  ok(lines.length>=7,'found the castle-move lines',lines.length);
  for(const l of lines){ const i=l.search(/(u|d|me|draft)\.worldLocation\s*=[^=]/), s=l.lastIndexOf('guildInfirmarySettle(',i);
    ok(s>=0,'settles before the move: '+l.trim().slice(0,70)); } }
console.log('\n'+P+' passed');
