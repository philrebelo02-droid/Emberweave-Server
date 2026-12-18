'use strict';
// v1556 ACHIEVEMENT JOURNAL REWORK: the Journal shows the rows the server sends (LED.st.journal) - each achievement's name, what to do,
// tier, the stat it gives every hero, its diamonds, earned or not, and progress where it counts up; the summary shows the stats total.
// (Before v1556 this test read bbProgress(), the old count tracks.)
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('const ACH_CATS='),b=html.indexOf('\nfunction bbDraw(',a);   /* v1564: bbDraw(keep) since the v1562 real-time board */
assert(a>=0&&b>a,'the Journal renderer is found');
assert(html.indexOf('const BB_TRACKS=')<0&&html.indexOf('function bbProgress(')<0,'the old count tracks are gone');
const en=JSON.parse(fs.readFileSync('lang/en.json','utf8'));
const t=(k,v)=>{ let s=en[k]; assert(typeof s==='string','key '+k+' exists'); for(const [n,x] of Object.entries(v||{})) s=s.split('{'+n+'}').join(String(x)); return s; };
const els={}; const el=id=>els[id]||(els[id]={id,innerHTML:'',textContent:'',open:false,showModal(){ this.open=true; },querySelector(){ return {scrollTop:5}; }});
const c=vm.createContext({LANG:{cur:'en'},Intl,t,escapeHTML:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;'),journalPowerFlat:()=>140,
  document:{getElementById:el},LED:{st:{journal:{earned:2,total:58,units:5,unitsTotal:179,stats:{hp:60,armor:0,mr:0,atk:0,apow:24},rows:[
    {id:'first_ember',cat:'campaign',tier:'B',stat:'hp',amt:60,gems:20,done:true,at:1,goal:10,p:10},
    {id:'swift_verdict',cat:'campaign',tier:'G',stat:'apow',amt:24,gems:100,done:true,at:2},
    {id:'unbroken_run',cat:'arena',tier:'G',stat:'atk',amt:24,gems:100,done:false,goal:10,p:4},
    {id:'line_breaker3',cat:'world',tier:'E',stat:'apow',amt:36,gems:200,done:false,goal:15,p:6}]}}}});
vm.runInContext(html.slice(a,b),c);
c.bbOpenJournal();
const box=els.bbTracks.innerHTML, sum=els.bbJournalSummary.textContent;
assert(els.bbJournal.open,'the Journal opens');
assert(box.includes(en['ach.cat_campaign']+' · 2 / 2')&&box.includes(en['ach.cat_arena']+' · 0 / 1')&&!box.includes(en['ach.cat_vault']),'one heading per category with rows, with its earned count');
assert(box.includes(en['ach.first_ember']+' ✓')&&box.includes(en['ach.first_ember_how']),'an earned row: name with a tick and what to do');
assert(box.includes(t('ach.gives',{tier:en['ach.tier_bronze'],amount:'60',stat:en['hero.stat_health'],gems:'20'})),'each row says exactly what it gives: tier, stat to every hero, diamonds');
assert(box.includes(t('ach.gives',{tier:en['ach.tier_ember'],amount:'36',stat:en['hero.stat_apow'],gems:'200'})),'an Ember row gives +36 Ability Power and 200 diamonds');
assert(box.includes(t('ach.progress',{value:'4',goal:'10'}))&&box.includes('value="4" max="10"'),'a counted feat shows its progress');
assert(!box.includes(t('ach.progress',{value:'10',goal:'10'})),'an earned row shows no progress bar');
assert(sum.includes(t('ach.summary',{earned:'2',total:'58',power:'140'})),'summary: achievements earned and the card term');
assert(sum.includes(t('ach.stats_total',{hp:'60',armor:'0',mr:'0',ad:'0',ap:'24'})),'summary: the total stats every hero fights with');
c.LED.st={}; els.bbJournal.open=false; c.bbOpenJournal();
assert(els.bbTracks.innerHTML.includes(en['ach.connect']),'no ledger journal: the page says to connect instead of guessing');
console.log('Bulletin Board journal shows the server\'s achievement rows, what each gives and the stats total');
