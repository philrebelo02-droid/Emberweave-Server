// v1533 server/daily-shops.js on its own (no server): the pitch's numbers, the deterministic roll, the caps. Asserts (non-zero exit).
'use strict';
const assert=require('assert'), path=require('path');
const D=require(path.join(__dirname,'..','server','daily-shops.js'));
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
// slot counts (v3 Market: always 6 - Phil 14 Dec 09:50; v2 #2 for Arena / Spire)
ok([1,29,30,59,60,100].every(L=>D.marketSlotIds(L).join()==='g1,g2,fg,fn,h1,h3')&&D.lockedSlots('market',1).length===0,'Market: the same 6 slots at every level (2 glyph-fragment, 2 completed-glyph, 2 hero), no level locks');
ok(D.rotatingCount(9)===0&&D.rotatingCount(10)===2&&D.rotatingCount(39)===2&&D.rotatingCount(40)===3&&D.rotatingCount(69)===3&&D.rotatingCount(70)===4,'Arena / Spire rotating slots 2 at L10, 3 at L40, 4 at L70');
ok(D.slotIds('shady',50).join()==='r1,r2,r3','Shady: 3 rotating offers (War Chest stays fixed beside them)');
// fixed heroes
ok(D.FIXED_HEROES.arena.join()==='grosk,zahri'&&D.FIXED_HEROES.spire.join()==='meridian,oakmir'&&D.FIXED_QTY===5&&D.FIXED_PRICE===500&&D.FIXED_DAY===10,'Grosk/Zahri (Arena), Meridian/Oakmir (Spire): 5 for 500, 10 a day');
// re-roll costs (v2 #1)
{ const sl=D.marketSlotGold(70,16988), f=D.marketGoldFloor(10); ok([0,1,2,3,4].map(i=>D.rerollCost('market',i,16988,70)).join()===[1,2,3,4,5].map(n=>D.nice(Math.max(n*0.5*sl,D.marketGoldFloor(70)))).join()&&D.rerollCost('market',0,55100,100)===D.nice(Math.max(8000,D.marketGoldFloor(100)))&&D.rerollCost('market',0,1615,10)===f&&f>=1050,
  'Market re-roll n = n x 0.5 x the gold slot ('+[0,1,2,3,4].map(i=>D.rerollCost('market',i,16988,70)).join('/')+' at L70; '+D.rerollCost('market',0,55100,100)+' first at L100 (slot 16,000); never under the 0.03-day floor - '+f+' at L10)'); }
ok([0,1,2,3,4].map(i=>D.rerollCost('arena',i,0)).join()==='50,100,150,200,250'&&D.rerollCost('spire',2,0)===150&&D.rerollCost('shady',0,0)===null&&D.REROLL_MAX===5,'Arena / Spire re-roll 50..250 coins, Shady none, max 5');
// Spire pay
ok(D.spireStagePay(1)===25&&D.spireStagePay(10)===70&&D.SPIRE_FIRST_MUL===5&&D.SPIRE_DAY_CAP===1000&&D.SPIRE_SURVIVE_PER_MIN===10,'Spire: 20 + 5 x stage, first clear x5, Survive 10 a minute, 1,000 a day');
ok(D.SPIRE_STORY_MIN_MS>=29*60000&&D.SPIRE_STORY_MIN_MS<30*60000,'a Story clear needs ~30:00 after its token ('+D.SPIRE_STORY_MIN_MS+' ms)');
// pools
const sh=Object.fromEntries(D.SHADY_POOL.map(d=>[d.id,d]));
ok(sh.shields3.price===550&&sh.teleport5.price===1500&&sh.arenacoins.price===600&&sh.spirecoins.price===600&&sh.reschest.price===120&&sh.reschest.day===1&&sh.acadscrolls.price===120&&sh.xpcrate.price===200&&sh.feast.price===250,'Shady pool prices = the pitch');
const cp=Object.fromEntries(D.COIN_POOL.map(d=>[d.id,d]));
ok(cp.diamonds.price===300&&cp.diamonds.day===1&&cp.diamonds.arenaOnly===true,'Arena diamonds 40 for 300 coins, 1 a day, never in the Spire shop');
// a synthetic player
const heroes=[{k:'a1',stars:1,owned:true},{k:'a2',stars:1,owned:false,frags:0,cost:30},{k:'b1',stars:2,owned:true},{k:'b2',stars:2,owned:false,frags:20,cost:50},{k:'c1',stars:3,owned:true},{k:'c2',stars:3,owned:false,frags:0,cost:80}];
const cx=L=>({L,gsa:1000*L,res:100*L,stamMax:59+L,shieldGems:70,minLevels:[1,5,13,18,24,30,36,43,50,57,65,72,79,86,93,100],tierName:qi=>'T'+qi,heroes,
  glyphPairs:()=>[{fam:'Ember',slot:'vitality'},{fam:'Frost',slot:'spirit'},{fam:'Gale',slot:'tempo'}],fullGlyph:()=>({hero:'a1',slot:0,name:'Test',fam:'Ember',art:'vitality',list:[{key:'T1 Ember',quantity:4}]})});
const seed=s=>id=>{ let h=2166136261; for(const ch of s+id) h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0; return h; };
for(const L of [1,30,70,100]){ const a=D.rollSlots('market',cx(L),D.marketSlotIds(L),[],seed('p1d1')), b=D.rollSlots('market',cx(L),D.marketSlotIds(L),[],seed('p1d1'));
  ok(JSON.stringify(a)===JSON.stringify(b)&&a.length===D.marketSlotIds(L).length,'L'+L+': the same seed rolls the same Market ('+a.map(x=>x.s+':'+(x.hero||x.key||x.k)).join(' ')+')');
  const by=Object.fromEntries(a.map(x=>[x.s,Object.assign({},x,{price:x.off>0?x.full:x.price})])), half=D.amt(D.bracketOf(L).market.g1.price,cx(L)), top=a.find(x=>x.s==='fg').qi, fq=D.bracketOf(L).market.g1.qtyByTier[top];
  ok(['g1','g2'].every(s=>by[s].k==='glyph'&&by[s].qi===top&&by[s].qty===fq&&fq>=1&&fq<=30&&by[s].pay==='gold'&&by[s].price===half)&&by.g1.key!==by.g2.key,'L'+L+': slots 1-2 = '+fq+' fragments of your tier ('+top+'), two different families, '+half+' gold each');
  ok(by.fg.k==='fullglyph'&&by.fg.pay==='gems'&&by.fg.price===500&&by.fn.k==='fullglyph'&&by.fn.qi===Math.min(15,top+1)&&by.fn.pay==='gems'&&by.fn.price===900,'L'+L+': completed glyph of your tier 500 diamonds, of the next tier ('+by.fn.qi+') 900 diamonds');
  ok(by.h1.k==='hero'&&[1,2].includes(by.h1.stars)&&by.h1.qty>=1&&by.h1.qty<=3&&by.h1.pay==='gems'&&by.h1.price===by.h1.qty*({1:20,2:30})[by.h1.stars],'L'+L+': slot 5 = '+by.h1.qty+' fragments of a '+by.h1.stars+'-star hero, '+({1:20,2:30})[by.h1.stars]+' diamonds each');
  ok(by.h3.k==='hero'&&by.h3.stars===3&&by.h3.qty>=1&&by.h3.qty<=2&&by.h3.pay==='gems'&&by.h3.price===50*by.h3.qty,'L'+L+': slot 6 = '+by.h3.qty+' fragments of a 3-star hero, 50 diamonds each');
  const heroIds=a.filter(x=>x.k==='hero'&&x.s[0]==='h').map(x=>x.hero); ok(new Set(heroIds).size===heroIds.length,'L'+L+': no hero twice on one Market'); }
ok(JSON.stringify(D.rollSlots('market',cx(30),D.marketSlotIds(30),[],seed('p1d1')))!==JSON.stringify(D.rollSlots('market',cx(30),D.marketSlotIds(30),[],seed('p2d1'))),'another seed (player / day) rolls another Market');
ok(D.nice(0.5*3533)===1800&&D.nice(0.5*17000)===8500,'v3 prices: half a gold buy = 1,800 at L30 / 8,500 at L70 (the pitch table)');
{ const qs=new Set(), q6=new Set(); for(let i=0;i<300;i++){ const m=D.rollSlots('market',cx(50),D.marketSlotIds(50),[],seed('s'+i)); qs.add(m.find(x=>x.s==='h1').qty); q6.add(m.find(x=>x.s==='h3').qty); qs.add('g'+m.find(x=>x.s==='g1').qty); }
  const gq=[...qs].filter(v=>String(v)[0]==='g'), fq='g'+D.bracketOf(50).market.g1.qtyByTier[D.glyphTopTier(50,cx(50).minLevels)];
  ok([1,2,3].every(v=>qs.has(v))&&gq.length===1&&gq[0]===fq&&q6.has(1)&&q6.has(2)&&q6.size===2,'300 rolls: 1-3 hero fragments, always '+fq.slice(1)+' glyph fragments at L50 (within 3x of the Diamond Pool), 1-2 three-star fragments all occur'); }
{ const useful=D.usefulHeroes(cx(30)).map(h=>h.k); ok(useful.join()==='a1,b1,b2,c1','useful heroes = owned or a third of the way to summoning ('+useful.join()+')'); }
// rotating, caps, re-roll keeps
{ const a=D.rollSlots('arena',cx(70),D.slotIds('arena',70),[],seed('x')); ok(a.length===6&&a[0].hero==='grosk'&&a[1].hero==='zahri'&&new Set(a.slice(2).map(x=>x.id)).size===4,'L70 Arena: Grosk, Zahri + 4 different rotating items');
  const st={n:{f1:10,r1:1},ic:{[a[2].id]:a[2].day}};
  ok(D.slotLeft('arena',st,a[0])===0&&D.slotLeft('arena',st,a[1])===10&&D.slotLeft('arena',st,a[2])===0,'fixed slot 10 a day; a rotating item its own day cap');
  const sp=D.rollSlots('spire',cx(70),D.slotIds('spire',70),[],seed('x')); ok(!sp.some(x=>x.k==='gems'),'the Spire shop never sells diamonds');
  const kept=a.filter(x=>x.s!=='r3'&&x.s!=='r4'), rr=D.rollSlots('arena',cx(70),['r3','r4'],kept,seed('x-r1'));
  ok(rr.slice(0,4).every((x,i)=>JSON.stringify(x)===JSON.stringify(a[i]))&&new Set(rr.slice(2).map(x=>x.id)).size===4,'a re-roll of r3/r4 keeps every other slot and never doubles an item'); }
{ const st={n:{h1:1}}, it={s:'h1',k:'hero'}; ok(D.slotLeft('market',st,it)===0&&D.slotLeft('market',{n:{}},it)===1,'Market: one-time buys'); }
{ const s1=D.sig({s:'r1',k:'gold',id:'goldpouch',amount:3000,pay:'coins',price:150}), s2=D.sig({s:'r1',k:'gold',id:'goldpouch',amount:3100,pay:'coins',price:150}); ok(s1!==s2,'the slot signature changes with the amount'); }
ok(D.xpTier(1)==='minor'&&D.xpTier(30)==='greater'&&D.xpTier(60)==='major','XP potion tier by level');
console.log('test_daily_shops_unit_1533.js: '+pass+' checks passed');
