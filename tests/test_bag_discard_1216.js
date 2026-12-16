// Bag discard (Phil 16 Dec 2026: the Bag reworked - tap an item, a pop-up with Use / Discard; ChatGPT builds the look, this is the server).
// POST /api/bag/discard {item, count, requestId} on a real server:
//   (1) each group: the four XP potion tiers (xp_potion_minor/greater/major/superior), the Ember Roast (ember_roast), glyph fragment stacks
//       (glyph_fragment:<key>, two kinds) - the reply carries the new count and the ledger / glyph state agree with it;
//   (2) refusals that take nothing: over the owned count, 0 / negative / 1.5 / text counts, an unknown item (400 + errCode bag_unknown_item),
//       a fragment kind the player has none of, no requestId, signed out;
//   (3) a replayed requestId returns the same reply and takes nothing more (even with a different count);
//   (4) the counts persist: the save file on disk and a restarted server show them; each discard is in the ledger log as bag:discard;
//   (5) every discard reply came back well under 1 s; the three new codes are in all 16 language files.
// CONTROL: AUD_SERVER=<a server.js without the route> must FAIL (no route).
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-bag1216-'));
const dbFile=path.join(dir,'db.json');
let port,base,child,token,id,pass=0,missed=[];
const ok=(c,m)=>{ if(process.env.AUD_SERVER&&!c){ missed.push(m); console.log('  x '+m); return; } assert(c,m); pass++; console.log('  ok '+m); };
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile,RL_MUL:'1000'},stdio:'ignore',windowsHide:true});
  for(const _t0=Date.now();Date.now()-_t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100);} throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
let ip=0, slowest=0;
async function call(route,data,tok){ const t0=Date.now();
  const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':tok===undefined?token:tok,'x-forwarded-for':'10.7.'+((ip>>8)&255)+'.'+(ip++&255)},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} const ms=Date.now()-t0; if(route==='/api/bag/discard') slowest=Math.max(slowest,ms); return {status:r.status,data:j,ms}; }
const disk=()=>JSON.parse(fs.readFileSync(dbFile,'utf8'));
async function editDB(fn){ await delay(400); await stop(); const db=disk(); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
const frags=async()=>{ const s=(await call('/api/glyphs/state')).data; return (s&&s.fragments)||{}; };
let rq=0; const R=()=>'bag'+(rq++)+'-'+Date.now();
const STAM=120;   // what eating one roast gives
const discard=(item,count,requestId)=>call('/api/bag/discard',{item,count,requestId:requestId===undefined?R():requestId});
const FA='Grey Stoneheart', FB='Grey Ironwall';   // two real fragment kinds (server/glyph-source.json R01-01, R01-02)
(async()=>{ try{
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'bag1216-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger'); await call('/api/glyphs/state');
  await editDB(u=>{ u.led.xpPotions={minor:10,greater:8,major:6,superior:4}; u.led.stamItems=5;
    u.glyphs=u.glyphs||{revision:1,fragments:{},subGlyphs:{},finished:{},boards:{},audit:[],seq:1}; u.glyphs.fragments=Object.assign({},u.glyphs.fragments,{[FA]:12,[FB]:3}); });
  let L=await led(), F=await frags();
  ok(JSON.stringify(L.xpPotions)===JSON.stringify({minor:10,greater:8,major:6,superior:4})&&(L.stamItems|0)===5&&F[FA]===12&&F[FB]===3,
    'fixture: potions 10/8/6/4, 5 Ember Roasts, '+FA+' x12, '+FB+' x3 ('+JSON.stringify({xp:L.xpPotions,roast:L.stamItems,a:F[FA],b:F[FB]})+')');

  // ---- (1) every group ----
  const tiers={minor:[3,7],greater:[1,7],major:[6,0],superior:[2,2]};
  for(const [tier,[n,left]] of Object.entries(tiers)){ const r=await discard('xp_potion_'+tier,n); L=await led();
    ok(r.status===200&&r.data.ok===true&&r.data.item==='xp_potion_'+tier&&r.data.count===left&&r.data.discarded===n&&(L.xpPotions[tier]|0)===left&&r.data.ledger&&(r.data.ledger.xpPotions[tier]|0)===left,
      tier+' XP potion: discard '+n+' -> '+left+' left, reply count + reply ledger + /api/ledger agree ('+r.status+' '+JSON.stringify({count:r.data.count,err:r.data.error})+', '+r.ms+' ms)'); }
  ok(JSON.stringify(L.xpPotions)===JSON.stringify({minor:7,greater:7,major:0,superior:2}),'each tier only touched its own stack ('+JSON.stringify(L.xpPotions)+')');
  { const r=await discard('ember_roast',2); L=await led();
    ok(r.status===200&&r.data.ok===true&&r.data.count===3&&(L.stamItems|0)===3,'Ember Roast: discard 2 of 5 -> 3 ('+JSON.stringify({count:r.data.count,err:r.data.error})+', ledger '+L.stamItems+')');
 }
  { const st0=(await led()).stamina.v, r=await discard('ember_roast',1); const st1=(await led()).stamina.v;
    ok(r.data.ok===true&&r.data.count===2&&st1<st0+STAM,'Ember Roast: another 1 -> 2 and no roast stamina came with it ('+st0+' -> '+st1+')'); }
  { const r=await discard('glyph_fragment:'+FA,5); F=await frags();
    ok(r.status===200&&r.data.ok===true&&r.data.count===7&&F[FA]===7&&F[FB]===3,'glyph fragments '+FA+': discard 5 of 12 -> 7, '+FB+' untouched ('+JSON.stringify({count:r.data.count,a:F[FA],b:F[FB],err:r.data.error})+')');
    const r2=await discard('glyph_fragment:'+FB,3); F=await frags();
    ok(r2.status===200&&r2.data.ok===true&&r2.data.count===0&&!(F[FB]>0),'glyph fragments '+FB+': discard the whole stack of 3 -> 0, the stack is gone ('+JSON.stringify({count:r2.data.count,b:F[FB]})+')'); }

  // ---- (2) refusals take nothing ----
  const snap=async()=>{ const l=await led(), f=await frags(); return JSON.stringify({xp:l.xpPotions,roast:l.stamItems|0,a:f[FA]|0,b:f[FB]|0}); };
  const before=await snap();
  const over=[['xp_potion_minor',8],['xp_potion_major',1],['ember_roast',3],['glyph_fragment:'+FA,8],['glyph_fragment:'+FB,1]];
  for(const [item,n] of over){ const r=await discard(item,n);
    ok(r.status===400&&r.data.ok===false&&r.data.errCode==='bag_discard_too_many','over the owned count is refused: '+item+' x'+n+' ('+r.status+' '+r.data.errCode+' "'+r.data.error+'")'); }
  for(const bad of [0,-1,1.5,'abc',null,'2x','']){ const r=await discard('xp_potion_minor',bad);
    ok(r.status===400&&r.data.ok===false&&r.data.errCode==='bag_discard_bad_count','a count of '+JSON.stringify(bad)+' is refused ('+r.status+' '+r.data.errCode+')'); }
  for(const item of ['xp_potion_mega','potion','gold','gems','glyph_fragment:','glyph_fragment:Not A Real Kind','hero_fragment:vex','',null]){ const r=await discard(item,1);
    ok(r.status===400&&r.data.ok===false&&r.data.errCode==='bag_unknown_item'&&r.data.error==='Unknown Bag item.','unknown item '+JSON.stringify(item)+' -> 400 bag_unknown_item ('+r.status+' '+r.data.errCode+')'); }
  { const r=await call('/api/bag/discard',{item:'ember_roast',count:1}); ok(r.status===400,'no requestId is refused ('+r.status+')'); }
  { const r=await call('/api/bag/discard',{item:'ember_roast',count:1,requestId:R()},''); ok(r.status===401,'signed out is refused ('+r.status+')'); }
  ok(await snap()===before,'none of the refusals took anything ('+before+')');

  // ---- (3) a replayed requestId pays once ----
  { const rid=R(), a=await discard('xp_potion_superior',1,rid), b=await discard('xp_potion_superior',1,rid), c=await discard('xp_potion_superior',2,rid); L=await led();
    const noLed=r=>{ const o=Object.assign({},r); delete o.ledger; return JSON.stringify(o); };
    ok(a.data.ok===true&&a.data.count===1&&noLed(b.data)===noLed(a.data)&&noLed(c.data)===noLed(a.data)&&(L.xpPotions.superior|0)===1,
      'the same requestId sent 3 times (once with count 2) takes 1 superior potion once and replies the same ('+noLed(a.data)+' / '+noLed(c.data)+', left '+L.xpPotions.superior+')'); }
  { const rid=R(), a=await discard('glyph_fragment:'+FA,2,rid), b=await discard('glyph_fragment:'+FA,2,rid); F=await frags();
    ok(a.data.count===5&&b.data.count===5&&F[FA]===5,'a replayed fragment discard takes 2 once ('+F[FA]+' left)'); }

  // ---- (4) the counts persist ----
  await delay(400);
  { const u=disk().users[id];
    ok(JSON.stringify(u.led.xpPotions)===JSON.stringify({minor:7,greater:7,major:0,superior:1})&&(u.led.stamItems|0)===2&&u.glyphs.fragments[FA]===5&&!(u.glyphs.fragments[FB]>0),
      'the save file holds the new counts ('+JSON.stringify({xp:u.led.xpPotions,roast:u.led.stamItems,a:u.glyphs.fragments[FA],b:u.glyphs.fragments[FB]})+')');
    const tx=(u.led.txs||[]).filter(t=>t.src==='bag:discard');
    ok(tx.length===10&&tx.some(t=>t.d&&t.d.item==='glyph_fragment:'+FA&&t.d.discarded===5&&t.d.left===7),'each discard is one bag:discard row in the ledger log, replays and refusals none ('+tx.length+' rows)'); }
  await stop(); await start(); L=await led(); F=await frags();
  ok(JSON.stringify(L.xpPotions)===JSON.stringify({minor:7,greater:7,major:0,superior:1})&&(L.stamItems|0)===2&&F[FA]===5&&!(F[FB]>0),'after a restart the server shows the same counts');
  { const r=await discard('xp_potion_greater',7); L=await led(); ok(r.data.ok===true&&r.data.count===0&&(L.xpPotions.greater|0)===0,'after the restart a discard still works (greater 7 -> 0)'); }

  // ---- (5) speed + languages ----
  ok(slowest<1000,'every discard reply came back under 1 s (slowest '+slowest+' ms)');
  const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  const miss=[]; for(const c of CODES){ const pk=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    for(const k of ['bag_unknown_item','bag_discard_bad_count','bag_discard_too_many']) if(typeof pk['err.'+k]!=='string'||!pk['err.'+k].trim()) miss.push(c+':'+k); }
  ok(miss.length===0,'the three refusal codes are in all 16 language files ('+miss.join(', ')+')');

  if(missed.length){ missed.forEach(m=>console.error('FAIL',m)); process.exitCode=1; }
  console.log('test_bag_discard_1216.js: '+pass+' checks passed, '+missed.length+' failed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e&&e.message||e); process.exitCode=1; } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
