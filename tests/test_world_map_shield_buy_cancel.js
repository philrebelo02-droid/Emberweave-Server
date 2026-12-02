'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i);assert(i>=0&&j>i);return html.slice(i,j);}
const calls=[],messages=[]; let current, returned=0, adopted=0, renders=0;
function node(){const els=new Map();return {children:[],isConnected:true,dataset:{},disabled:false,
  setAttribute(){},addEventListener(){},focus(){},appendChild(e){this.children.push(e);},querySelector(k){if(!els.has(k))els.set(k,node());return els.get(k);},querySelectorAll(){return [this.querySelector('buy')];}};}
const c=vm.createContext({state:'world',ACC:{id:'one',token:'token-one'},G:{guild:{},guildCoins:1000},
  modalShell(){const body=node(),ov=node(); const close=()=>{body.isConnected=ov.isConnected=false;body.children.forEach(e=>e.isConnected=false);}; return current={body,ov,close};},
  statusIcon:()=>'',ewT:k=>k,escapeHTML:x=>x,renderGuildShopInto:()=>renders++,openShield:()=>returned++,document:{createElement:node},
  GUILD_SHOP:[{name:'shield',cost:800,server:'gshop:0',give(){}}],GUILD_SHOP_TXT:[],guildShopSlots:()=>1,guildLevel:()=>1,gshopLeftTag:()=>'',
  gshopLeftN:()=>1,gshopCdMs:()=>0,uiIcon:()=>'',shopRid:k=>k,shopRidDone(){},adoptLedger(){adopted++;},langMsg:s=>s,
  api:(...r)=>new Promise(resolve=>calls.push({r,resolve})),saveG(){},updateHubChrome(){},ledgerSync(){},bannerMsg:s=>messages.push(s)});
vm.runInContext(cut('function openGuildShop(', '/* ---------------------------- Guild chat')+cut(html.includes('const guildShopPurchases=')?'const guildShopPurchases=':'function renderGuildShopInto(', '// ---- EMBASSY:'),c);
(async()=>{
  c.openGuildShop({returnToShield:true});
  const shop=current;
  assert.match(shop.body.innerHTML,/common.back/,'map shield shop exposes a Back action');
  shop.body.querySelector('#wmShieldShopBack').onclick();
  assert.equal(returned,1);assert.equal(calls.length,0,'cancel navigation never purchases anything');
  c.openGuildShop({returnToShield:true});
  const host=current.body.children[0],btn=host.querySelector('buy');btn.dataset.buy='0';
  const before=btn.onclick();
  c.ACC.id='two'; c.ACC.token='token-two';
  calls[0].resolve({ok:true,ledger:{}});await before;
  assert.equal(adopted,0,'pending purchase response cannot overwrite a different account');
  c.openGuildShop({returnToShield:true});
  const host2=current.body.children[0],btn2=host2.querySelector('buy');btn2.dataset.buy='0';
  const purchase=btn2.onclick();
  assert.notEqual(calls[0].r[2].requestId,calls[1].r[2].requestId,'pending receipt book is scoped per buyer');
  current.body.querySelector('#wmShieldShopBack').onclick();
  calls[1].resolve({ok:true,ledger:{}});await purchase;
  assert.equal(adopted,1,'a real purchase is credited after Back for the same account');
  console.log('Shield Buy can return without mutation, and replies and receipts stay with the buyer');
})().catch(e=>{console.error(e);process.exitCode=1;});
