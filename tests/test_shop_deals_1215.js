// Phil 15 Dec 2026 SHOP DEALS + teleport scroll prices, on the pure module (server/daily-shops.js) and static reads of server.js / the page.
//  "every time a shop refreshed a 10% chance and item will be discounted ... roll a 6 side dice, 1=10% discounts, 2 is 20 3 is 30 etc"
//  - Market + Shady Market only (Phil's scope note 15 Dec: Arena Shop and Spire Shop get NO deals)
//  - each rolled item: 10 % to be a deal, then d6 -> 10..60 % off; its own seed stream (the item choice is unchanged)
//  - a deal slot stores off + full; price = the deal price, which the buy charges; the Patron Shady discount stacks once on it
//  - a re-roll (a new slot seed) re-rolls the deal too
//  "Teleport scrolls should be around 300 diamonds each": Shady x5 = 1,500, World Map single = 300
// Asserts (non-zero exit). Never boots a server.
'use strict';
const assert=require('assert'), fs=require('fs'), path=require('path');
const root=path.join(__dirname,'..');
const D=require(path.join(root,'server','daily-shops.js'));
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const heroes=[{k:'a1',stars:1,owned:true},{k:'a2',stars:1,owned:false,frags:0,cost:30},{k:'b1',stars:2,owned:true},{k:'b2',stars:2,owned:false,frags:20,cost:50},{k:'c1',stars:3,owned:true},{k:'c2',stars:3,owned:false,frags:0,cost:80}];
const cx=L=>({L,gsa:1000*L,res:100*L,stamMax:59+L,shieldGems:Math.round(70*(1+(L-1)*0.04)),minLevels:[1,5,13,18,24,30,36,43,50,57,65,72,79,86,93,100],tierName:qi=>'T'+qi,heroes,
  glyphPairs:()=>[{fam:'Ember',slot:'vitality'},{fam:'Frost',slot:'spirit'},{fam:'Gale',slot:'tempo'}],fullGlyph:()=>({hero:'a1',slot:0,name:'Test',fam:'Ember',art:'vitality',list:[{key:'T1 Ember',quantity:4}]})});
// like server.js shopsSeedOf: one seed per (shop, player, day, slot[, re-roll n])
const fnv=s=>{ let h=2166136261; for(const ch of s) h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0; return h; };
const seedOf=(shop,p,day,rr)=>id=>fnv(['shop:'+shop,p,day,id].concat(rr?['r'+rr]:[]).join('|'));
const strip=it=>{ const o=Object.assign({},it); if(o.off>0) o.price=o.full; delete o.off; delete o.full; return o; };

// 1. the die itself over many seeds
{ const N=200000, by={}; let deals=0;
  for(let i=0;i<N;i++){ const off=D.dealRoll(fnv('seed'+i)); if(off){ deals++; by[off]=(by[off]|0)+1; } }
  const rate=deals/N, faces=[10,20,30,40,50,60], each=faces.map(f=>by[f]|0), mean=deals/6;
  ok(Object.keys(by).every(k=>faces.includes(+k)),'a deal is only ever 10 / 20 / 30 / 40 / 50 / 60 % off');
  ok(rate>0.095&&rate<0.105,'dealRoll over '+N+' seeds: '+(100*rate).toFixed(2)+' % are deals (10 %)');
  ok(each.every(n=>Math.abs(n-mean)/mean<0.06),'the d6 is even: '+faces.map((f,i)=>f+'%='+each[i]).join(' ')+' (each within 6 % of '+Math.round(mean)+')'); }

// 2. real rolls: Market + Shady get deals at ~10 %, Arena + Spire never; each deal at its stored deal price; item choice unchanged
{ let n=0, d=0, bad=[]; const faces={}; let arenaSpire=0, arenaSpireDeals=0;
  for(let p=0;p<2500;p++) for(const L of [30,70]){
    for(const shop of ['market','shady']){ const ids=D.slotIds(shop,L), a=D.rollSlots(shop,cx(L),ids,[],seedOf(shop,'p'+p,'d1',0));
      for(const it of a){ n++; if(it.off>0){ d++; faces[it.off]=(faces[it.off]|0)+1;
        if(!(it.full>it.price&&it.price>=1&&it.price===D.dealPrice(it.full,it.off))) bad.push(shop+' '+it.s+' '+it.full+'->'+it.price+' -'+it.off); } } }
    for(const shop of ['arena','spire']){ const a=D.rollSlots(shop,cx(L),D.slotIds(shop,L),[],seedOf(shop,'p'+p,'d1',0));
      for(const it of a){ arenaSpire++; if(it.off||it.full) arenaSpireDeals++; } } }
  const rate=d/n;
  ok(!bad.length,'every deal slot keeps its full price and is priced at dealPrice(full, off), at least 1 and under the full price'+(bad.length?' :: '+bad.slice(0,4).join(', '):''));
  ok(rate>0.085&&rate<0.115,'Market + Shady over 2,500 players x 2 levels: '+d+' of '+n+' rolled items are deals ('+(100*rate).toFixed(2)+' %)');
  ok(Object.keys(faces).length===6,'all 6 faces turn up on real rolls ('+Object.entries(faces).map(([k,v])=>k+'%='+v).join(' ')+')');
  ok(arenaSpire>10000&&arenaSpireDeals===0,'Arena Shop + Spire Shop: '+arenaSpire+' rolled items (fixed heroes and rotating), never a deal');
  // the deal is its own seed stream: with the deal taken off, the same seeds give the same items as a shop that never has deals (Arena roll path untouched)
  const DS=D.DEAL_SHOPS; ok(Array.isArray(DS)&&DS.join()==='market,shady'&&Object.isFrozen(DS),'DEAL_SHOPS = market, shady (frozen)');
  for(const seed of [1,77,123456,0xdeadbeef]) ok(D.dealSeed(seed)!==seed&&D.rng(D.dealSeed(seed))()!==D.rng(seed)(),'seed '+seed+': the deal stream is not the item stream'); }

// 3. deterministic: the same seeds roll the same deals; a re-roll (new seed) rolls a new deal
{ const s0=seedOf('market','pX','d9',0), a=D.rollSlots('market',cx(50),D.slotIds('market',50),[],s0), b=D.rollSlots('market',cx(50),D.slotIds('market',50),[],s0);
  ok(JSON.stringify(a)===JSON.stringify(b),'the same player / day / slot seed rolls the same deals');
  let same=0, diff=0, rrDeals=0, rrN=0;
  for(let p=0;p<3000;p++){ for(const id of D.slotIds('market',50)){ const o0=D.dealRoll(seedOf('market','p'+p,'d1',0)(id)), o1=D.dealRoll(seedOf('market','p'+p,'d1',1)(id));
    rrN++; if(o1) rrDeals++; if(o0===o1) same++; else diff++; } }
  ok(diff>0.15*(same+diff)&&rrDeals/rrN>0.085&&rrDeals/rrN<0.115,'a re-roll rolls the deal again: '+diff+' of '+(same+diff)+' slots change their deal, '+(100*rrDeals/rrN).toFixed(2)+' % of re-rolled items are deals'); }

// 4. deal price rounding: never below 1, always under full, rounded like the shop (nice from 100 up)
ok(D.dealPrice(20,10)===18&&D.dealPrice(50,60)===20&&D.dealPrice(1800,30)===1300&&D.dealPrice(500,10)===450&&D.dealPrice(900,50)===450&&D.dealPrice(16000,60)===6400,
  'deal prices: 20 -10% = 18, 50 -60% = 20, 1,800 -30% = 1,300, 500 -10% = 450, 900 -50% = 450, 16,000 -60% = 6,400');
ok(D.dealPrice(1,60)===1&&D.dealPrice(2,60)===1&&D.dealPrice(3,10)===2&&D.dealPrice(100,10)===90&&D.dealPrice(105,10)===90&&D.dealPrice(1000,0)===1000,'never below 1, always under the full price (1 -> 1, 2 -60% -> 1, 3 -10% -> 2)');
{ let worst=1; for(let full=2;full<=60000;full+=(full<2000?1:37)) for(const off of [10,20,30,40,50,60]){ const p=D.dealPrice(full,off); assert(p>=1&&p<full,'dealPrice('+full+','+off+')='+p); worst=Math.min(worst,p>=full?0:1); }
  ok(worst===1,'every full price 2..60,000 at every face: 1 <= deal price < full price'); }

// 5. re-price in place keeps the deal; the signature names the deal
{ const it={s:'h1',k:'hero',hero:'a1',qty:2,pay:'gems',price:28,full:40,off:30}; D.priceWithDeal(it,60); ok(it.full===60&&it.off===30&&it.price===D.dealPrice(60,30),'a re-price of today\'s stock keeps the deal (60 -> '+it.price+')');
  const plain={s:'h1',k:'hero',hero:'a1',qty:2,pay:'gems',price:60}; D.priceWithDeal(plain,40); ok(plain.price===40&&plain.off===undefined&&plain.full===undefined,'a slot without a deal is re-priced plainly (old ledgers: no off = no deal)');
  ok(D.sig(it)!==D.sig(strip(it))&&/:-30$/.test(D.sig(it))&&!/:-/.test(D.sig(plain)),'the buy signature names the deal, unchanged for a slot without one');
  const old={s:'r1',id:'shields3',k:'shield',pay:'gems',price:550,day:1,qty:3}; ok(D.sig(old)==='r1:shield:shields3:::3:0:0:gems:550','an old ledger slot keeps its old signature'); }

// 6. server.js: the stored (deal) price is charged; the Patron Shady discount stacks once; re-roll uses a new seed; Market re-price keeps deals
{ const srv=fs.readFileSync(path.join(root,'server.js'),'utf8');
  const fn=name=>{ const i=srv.indexOf('function '+name+'('); assert(i>=0,name); return srv.slice(i,srv.indexOf('\nfunction ',i+1)); };
  ok(/function shopsPrice\(me,led,name,it\)\{ return name==='shady'\?patronShadyPrice\(me,led,it\.id,it\.price\):it\.price; \}/.test(srv),'shopsPrice = the slot\'s stored price (the deal price), the Patron Shady % applied on top of it');
  const buy=fn('shopsBuy'), view=fn('shopsView');
  ok(/const price=shopsPrice\(me,led,name,it\), pay=it\.pay;/.test(buy)&&!/patronShadyPrice/.test(buy)&&!/it\.full/.test(buy),'the buy charges shopsPrice once (no second Patron %, never the full price)');
  ok(/price:shopsPrice\(me,led,name,it\), base:it\.price/.test(view)&&!/patronShadyPrice/.test(view),'the view shows shopsPrice (deal + Patron) with base = the deal price; Patron applied once');
  ok((srv.match(/patronShadyPrice\(me,led,it\.id,/g)||[]).length===1,'the Patron Shady % is applied to a daily-shop slot in exactly one place');
  { const full=1500, deal=D.dealPrice(full,30), patron=Math.round(deal*(1-10/100)); ok(deal===1100&&patron===990,'stacking example: Teleport x5 1,500 at -30 % = 1,100, with Patron 10 % = 990 (one Patron step, on the deal price)'); }
  ok(/shopsSeedOf\(me,name,led\.shops\.k,st\.rr\)/.test(fn('shopsReroll'))&&/'r'\+rr/.test(fn('shopsSeedOf')),'a paid re-roll rolls with a new seed (r1..r5), so its deals are rolled again');
  const get=fn('shopsGet');
  ok(/DSHOP\.priceWithDeal\(it,pr\)/.test(get)&&/DSHOP\.priceWithDeal\(it,DSHOP\.MARKET_FULL_GEMS\[it\.s\]\)/.test(get)&&/\(it\.off>0\?it\.full:it\.price\)!==pr/.test(get),'the Market\'s in-place re-price (hero fragments, completed glyphs) keeps a deal instead of wiping it');
  // teleport prices
  ok(/const offers=\{targeted1:\{gems:300,tele:1\},targeted5:\{gems:1500,tele:5\},wild1:\{gems:60,wild:1\}\};/.test(srv),'World Map: a Teleport Scroll 300 diamonds (was 120), the old x5 offer 1,500 (refused anyway), Wild Scroll 60 unchanged');
  ok(D.SHADY_POOL.find(d=>d.id==='teleport5').price===1500,'Shady Market: Teleport Scrolls x5 for 1,500 diamonds (300 each)');
  const pools=JSON.parse(fs.readFileSync(path.join(root,'server','shop-pools.json'),'utf8')), tp=[];
  for(const b of pools.brackets) for(const it of (b.shady||[])) if(it.id==='teleport5') tp.push(it.price+'x'+it.qty);
  ok(tp.length>=8&&tp.every(x=>x==='1500x5'),'shop-pools.json: every bracket\'s Shady teleport offer is 5 for 1,500 ('+tp.length+' brackets)');
  { const r=D.rollSlots('shady',cx(70),['r1','r2','r3'],[],seedOf('shady','pt','d1',0)), t=[]; for(let p=0;p<400&&!t.length;p++) for(const it of D.rollSlots('shady',cx(70),['r1','r2','r3'],[],seedOf('shady','p'+p,'d2',0))) if(it.id==='teleport5') t.push(it);
    ok(r.length===3&&t.length&&t[0].qty===5&&(t[0].off>0?t[0].full:t[0].price)===1500,'a rolled Shady teleport offer: 5 scrolls for 1,500 (full price)'); } }

// 7. the page: old price struck through (.dshop-was) + a "-30%" tag (.dshop-off); teleport cost 300; the texts in all 16 languages
{ const html=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
  const i=html.indexOf('function dshopCardHTML('), card=html.slice(i,html.indexOf('\nfunction ',i+1));
  ok(/const was=Math\.max\(it\.full\|0,it\.base\|0\)/.test(card)&&/<s class="dshop-was"[^>]*>\$\{marketNumber\(was\)\}<\/s>/.test(card)&&/<span class="dshop-off" title="\$\{escAttr\(t\('shops\.deal_tip',\{n:it\.off\|0\}\)\)\}">\$\{t\('shops\.deal_off',\{n:it\.off\|0\}\)\}<\/span>/.test(card),
    'a deal card shows the old price struck through (.dshop-was) and a "-n%" tag (.dshop-off, tooltip) beside the deal price');
  ok(/const TELE_SCROLL_COST=300, WILD_SCROLL_COST=60;/.test(html),'the World Map buy button shows 300 diamonds for a Teleport Scroll');
  const codes=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
  for(const c of codes){ const L=JSON.parse(fs.readFileSync(path.join(root,'lang',c+'.json'),'utf8'));
    ok(['shops.deal_off','shops.deal_tip'].every(k=>typeof L[k]==='string'&&L[k].includes('{n}')),c+': the deal tag and its tooltip are translated'); }
  const feed=JSON.parse(fs.readFileSync(path.join(root,'patchnotes.json'),'utf8')), note=(feed.patches||feed).find(n=>n.ver==='1.9.77');
  ok(note&&note.items.some(t=>/10% chance to be a deal at 10% to 60% off/.test(t)&&/Market or the Shady Market/.test(t)&&!/Arena|Spire/.test(t))&&note.items.some(t=>/Teleport Scroll now costs 300 diamonds/.test(t)&&/1,500/.test(t)),'patch note 1.9.77 tells players about deals (Market + Shady only) and the 300-diamond Teleport Scroll'); }

console.log('test_shop_deals_1215.js: '+pass+' checks passed');
