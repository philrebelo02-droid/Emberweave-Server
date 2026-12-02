'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('let resShopOrder=null;'),b=html.indexOf('/* v1230 (Phil 30 Oct',a);
assert(a>=0&&b>a,'resource shop flow exists');
assert.match(html,/id='openResourceShopFromAcademy'[^]*?buy\.onclick=openResourceShop/);
assert.match(html,/id='openResourceShopFromGold'[^]*?open\.onclick=openResourceShop/);
const visit=JSON.parse(html.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]);
const langKeys=['shop.buy_resources','shop.resource_each','shop.resource_daily_cap','shop.resource_buys_left','shop.resource_quote_changed'];
for(const [code,hash] of Object.entries(visit)){
  const bytes=fs.readFileSync('lang/'+code+'.json'), d=JSON.parse(bytes);
  assert.equal(crypto.createHash('sha1').update(bytes).digest('hex').slice(0,8),hash,code);
  for(const k of langKeys)assert(d[k],code+' '+k);
  assert.match(d['shop.resource_each'],/\{n\}/);assert.match(d['shop.resource_buys_left'],/\{n\}/);
}
const calls=[],renders=[],n={hudShop:{dataset:{kind:'res'},classList:{contains:()=>true}},hudShopTitle:{},hudShopBody:{},resourceBuyBtn:{}};
let ids=0,adopts=0,syncs=0;
const q={day:'today',used:3,max:4,cost:30,each:1170};
const c=vm.createContext({ACC:{id:1,token:'a'},G:{gems:500,res:{iron:1000}},LED:{st:{rev:8,shop:{res:{...q}}}},
  state:'tech',acadReadSeq:2,shopSrv(){return c.LED.st.shop;},academySync:async()=>{syncs++;},
  api:(...args)=>new Promise(resolve=>calls.push({args,resolve})),uid8:()=>String(++ids),
  LANG:{cur:'qps'},RES:[['iron','','Emberite'],['crystal','','Voidglass'],['silver','','Starsilver'],['coal','','Cinderwood']],
  document:{getElementById:id=>n[id]},t:(k,v)=>k+(v?.n?' '+v.n:''),escapeHTML:x=>x,
  hudIcon:()=>'',resIconHtml:()=>'',shopResetLabel:()=>'',bannerMsg(){},saveGLocalOnly(){},updateHubChrome(){},
  adoptLedger(l){adopts++;c.LED.st=l;},renderTech(){renders.push('tech');},ledgerSync:async()=>{},
  openHudShop(){renders.push('open');}});
vm.runInContext(html.slice(a,b),c);
const ga=html.indexOf('function goldPerBuy('), gb=html.indexOf('\n}',ga);
assert(ga>=0&&gb>ga);
vm.runInContext(html.slice(ga,gb+2),c);
c.LED.st.shop.goldAmount=5239;
assert.equal(c.goldPerBuy(),5239,'Gold panel prefers the server quote');
delete c.LED.st.shop.goldAmount;
c.playerLevel=()=>40;c.SKILL_UP_BASE=[300,220,260,400];c.skillUpCost=(i,lv)=>Math.round(c.SKILL_UP_BASE[i]*1.04**(lv-1));
assert.equal(c.goldPerBuy(),5239,'Gold preview matches the level formula before a quote arrives');

(async()=>{
  const old=c.buyResources();
  const double=c.buyResources();assert.equal(calls.length,1,'rapid taps send only once');
  const c1=calls.shift();c1.resolve(null);await old;await double;
  c.LED.st.shop.res={...q,used:4,cost:null};
  c.renderResourceShop();assert.match(n.hudShopBody.innerHTML,/common.retry/);
  const lost=c.buyResources();const c2=calls.shift();assert.equal(c2.args[2].requestId,c1.args[2].requestId);
  assert.deepEqual(c2.args[2],c1.args[2]);
  c2.resolve({ok:true,ledger:{rev:7,shop:{res:q}},res:{iron:1}});await lost;
  assert.equal(c.G.res.iron,1000,'an older receipt may not overwrite newer Academy stock');
  assert.equal(syncs,1);assert.equal(adopts,0);
  c.LED.st.shop.res=q;
  const oldOwner=c.buyResources();const c3=calls.shift();
  c.ACC={id:2,token:'b'};c.G={gems:1000,res:{iron:42}};
  c3.resolve({ok:true,ledger:{rev:9},res:{iron:9000}});await oldOwner;
  assert.equal(c.G.res.iron,42);assert.equal(adopts,0);
  const normal=c.buyResources();calls.shift().resolve({ok:true,ledger:{rev:10,shop:{res:q}},res:{iron:1212}});await normal;
  assert.equal(c.G.res.iron,1212);assert.equal(adopts,1);assert(renders.includes('tech'));
  console.log('Resource shop entries, 16 locale dictionaries, last-purchase retry, stale receipts and account switch pass');
})().catch(e=>{console.error(e);process.exitCode=1;});
