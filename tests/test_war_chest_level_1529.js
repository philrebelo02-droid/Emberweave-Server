// v1529 (Phil 13 Dec 16:54 ET: "Vaels one about 250 diamonds for 80k gold needs to change, the amount of gold from those chests should
// change per level like gold purchase"). Real server on a free port + temp DB:
//  1. at levels 1, 50 and 100 the ledger's shop.warchestGold = round(goldAmount x 250/20) (12.5 first Market gold buys) = 14,750 / 96,913 / 688,750;
//  2. a War Chest bought at that level pays exactly that gold for 250 diamonds (not a flat 80,000);
//  3. the client's Shady Market War Chest (name + description) shows that same number - from the server's shop state, and offline from
//     its own goldPerBuy() sum at the same level;
//  4. the EGP Shady discount only touches the diamond price (patronShadyPrice), never the gold.
const assert=require('assert'),fs=require('fs'),os=require('os'),path=require('path'),net=require('net'),vm=require('vm'),{spawn}=require('child_process');
const root=path.join(__dirname,'..'), srvFile=process.env.AUD_SERVER||'server.js', dir=fs.mkdtempSync(path.join(os.tmpdir(),'ew-wchest-'));
const dbFile=path.join(dir,'db.json');
let port,base,child,token,id,pass=0; const ok=(c,m)=>{ assert(c,m); pass++; }, delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
async function start(){ child=spawn(process.execPath,[srvFile],{cwd:root,env:{...process.env,ALLOW_NEW_GUESTS:'1',DATABASE_URL:'',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
  for(const t0=Date.now();Date.now()-t0<60000&&!(child&&child.exitCode!==null);){ try{ if((await fetch(base+'/health')).ok)return; }catch(_){} await delay(100);} throw Error('no start'); }
async function stop(){ if(!child)return; child.kill(); for(let i=0;i<400&&child.exitCode===null&&child.signalCode===null;i++){ if(i===200) try{ child.kill('SIGKILL'); }catch(_){} await delay(50); } child=null; }
async function call(route,data){ const r=await fetch(base+route,{method:data?'POST':'GET',headers:{'Content-Type':'application/json','x-token':token},body:data?JSON.stringify(data):undefined});
  let j={}; try{ j=await r.json(); }catch(_){} return {status:r.status,data:j}; }
const led=async()=>{ const l=(await call('/api/ledger')).data; return l.ledger||l; };
async function editDB(fn){ await delay(300); await stop(); const db=JSON.parse(fs.readFileSync(dbFile,'utf8')); fn(db.users[id]); fs.writeFileSync(dbFile,JSON.stringify(db)); await start(); }

const srv=fs.readFileSync(path.join(root,srvFile),'utf8'), html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
// the server's player-level XP table (px needed to reach level L)
const inc=JSON.parse(srv.match(/const D_TROOP_INC=(\[[^\]]*\])/)[1]), maxL=+srv.match(/const D_MAX_LEVEL=(\d+)/)[1];
const cum=[0,0]; for(let L=2;L<=maxL;L++) cum[L]=cum[L-1]+inc[L-2];
const EXPECT={1:14750,50:96913,100:688750};

// the client's War Chest row + its helpers, run in a sandbox
function clientChest(shop,level){
  const grab=re=>{ const m=html.match(re); assert(m,'client source has '+re); return m[0]; };
  const src=['const '+grab(/SKILL_UP_BASE=\[[^\]]*\];/),   /* the client declares it as 'const SKILL_MAX=100, SKILL_UP_BASE=[...]' */ grab(/const SKILL_COST_R=[\d.]+;/), grab(/function skillUpCost\(idx,lv\)\{[^\n]*\}/),
    grab(/const GOLD_COSTS=\[[^\]]*\];/), grab(/function goldPerBuy\(\)\{[\s\S]*?\n\}/), grab(/function warChestGold\(\)\{[^\n]*\}/),
    'var ROW='+grab(/\{id:'gold',\s+get name\(\)\{[^\n]*?\}\},/).replace(/,$/,'')+';'].join('\n');
  const ctx={shopSrv:()=>shop, playerLevel:()=>level, t:(k,o)=>k+'|'+o.n, marketNumber:n=>n.toLocaleString('en'), uiIcon:()=>''};
  vm.runInNewContext(src,ctx); return {n:ctx.warChestGold(), name:ctx.ROW.name, desc:ctx.ROW.desc, cost:ctx.ROW.cost};
}

(async()=>{ try{
  ok(!/what==='warchest'\)\{[^\n]*g=80000/.test(srv),'the server no longer pays a flat 80,000 per War Chest');
  ok(/function warChestGold\(level\)\{ return Math\.round\(goldShopAmount\(level\)\*WAR_CHEST_DIAMONDS\/SHOP_GOLD_COSTS\[0\]\); \}/.test(srv),'one server helper: warChestGold(level) = goldShopAmount x 250/20');
  ok(/patronShadyPrice\(me,led,'warchest',WAR_CHEST_DIAMONDS\), g=warChestGold\(ledPlayerLevel\(led\)\)/.test(srv),'the EGP discount sets only the diamond price; the gold is warChestGold(level)');
  ok(!/marketNumber\(80000\)/.test(html),'the client no longer shows a flat 80,000');
  port=await freePort(); base='http://127.0.0.1:'+port; await start();
  const g=await call('/api/guest',{deviceId:'wchest-'+Date.now()}); token=g.data.token; id=g.data.profile.id; await call('/api/ledger');
  for(const L of [1,50,100]){
    await editDB(u=>{ u.led.px=cum[L]; u.led.gems=1000; u.led.gold=0; u.led.shop=Object.assign(u.led.shop||{},{warchest:0}); });
    const l0=await led(), sh=l0.shop;
    ok(sh&&sh.warchestGold===EXPECT[L]&&sh.warchestGold===Math.round(sh.goldAmount*250/20),'level '+L+': shop.warchestGold = 12.5 Market gold buys = '+EXPECT[L]+' (got '+(sh&&sh.warchestGold)+', gold buy '+(sh&&sh.goldAmount)+')');
    const r=await call('/api/shop/buy',{what:'warchest',requestId:'wc-L'+L}), l1=await led();
    ok(r.data.ok===true&&r.data.gold===EXPECT[L]&&l1.gold===EXPECT[L]&&l1.gems===1000-250,'level '+L+': a War Chest costs 250 diamonds and pays '+EXPECT[L]+' gold ('+(r.data.error||'paid '+r.data.gold+', gold '+l1.gold+', gems '+l1.gems)+')');
    const on=clientChest(l1.shop,L), off=clientChest(null,L), want=EXPECT[L].toLocaleString('en');
    ok(on.n===EXPECT[L]&&on.name==='shady.war_chest|'+want&&on.desc==='shady.war_chest_desc|'+want&&on.cost===250,'level '+L+': the client War Chest shows the server amount ('+on.name+' / '+on.desc+')');
    ok(off.n===EXPECT[L],'level '+L+': offline, the client sums the same amount from goldPerBuy() ('+off.n+')');
  }
  console.log('test_war_chest_level_1529.js: '+pass+' checks passed (server '+srvFile+')');
} catch(e){ console.error('FAIL',e&&e.message||e); process.exitCode=1; } finally { await stop(); try{ fs.rmSync(dir,{recursive:true,force:true}); }catch(_){} } })();
