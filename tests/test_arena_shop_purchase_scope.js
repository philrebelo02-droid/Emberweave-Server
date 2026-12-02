'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('function renderArenaShop('),b=html.indexOf("let WALL_TAB='wall';",a),g=html.lastIndexOf('const arenaShopPending=',a);assert(a>=0&&b>a);
const calls=[],notices=[],receipts=new Map();let adopted=0,saved=0,draws=0,id=0;
const list={rows:[],appendChild(row){this.rows.push(row);}},root={querySelector:()=>list,set innerHTML(_){draws++;list.rows=[];}};
const c=vm.createContext({ACC:{id:'one',token:'token-one'},G:{arenaCoins:100},state:'arenaShop',
  document:{getElementById:k=>k==='arenaShopBody'?root:null,createElement(){const btn={disabled:false,isConnected:true};return {querySelector:()=>btn};}},
  ARENA_SHOP:[{id:'gold',cost:10,name:'Gold'}],uiIcon:()=>'',t:k=>k,api:(...r)=>new Promise(resolve=>calls.push({r,resolve})),
  shopRid(k){if(!receipts.has(k))receipts.set(k,++id);return receipts.get(k);},shopRidDone:k=>receipts.delete(k),resultReplyLost:r=>!r||r.error==='offline',
  bannerMsg:s=>notices.push(s),langMsg:x=>x,adoptLedger(){adopted++;},saveG(){saved++;},updateHubChrome(){}});
vm.runInContext(html.slice(g>=0?g:a,b),c);
const button=()=>list.rows.at(-1).querySelector();
(async()=>{
  c.renderArenaShop();const first=button().onclick();
  c.ACC.id='two';c.ACC.token='token-two';calls[0].resolve({ok:true,ledger:{}});await first;
  assert.equal(adopted,0,'old account receipt cannot change the new wallet');
  c.renderArenaShop();const lost=button().onclick();calls[1].resolve({error:'offline'});await lost;
  c.renderArenaShop();const retry=button().onclick();
  assert.equal(calls[2].r[2].requestId,calls[1].r[2].requestId,'same-account retry reuses the receipt');
  assert.notEqual(calls[0].r[2].requestId,calls[1].r[2].requestId,'different accounts do not share a pending receipt');
  c.renderArenaShop();await button().onclick();assert.equal(calls.length,3,'reopening cannot duplicate a pending buy');
  c.state='arena';const before=draws;calls[2].resolve({ok:true,ledger:{}});await retry;
  assert.equal(adopted,1,'same-account purchase still settles after leaving');assert.equal(saved,1);assert.equal(draws,before);
  console.log('Arena shop retries and results stay with the buyer without repainting a closed shop');
})().catch(e=>{console.error(e);process.exitCode=1;});
