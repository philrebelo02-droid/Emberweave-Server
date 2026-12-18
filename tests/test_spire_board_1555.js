// v1555 SPIRE BOARD (Phil 17 Dec 2026 11:2x, screenshot of Bulletin Board > Spire showing "Floor 32 / Floor 26": "Bulletin board seem wrong,
// since when does spire go by floors"). The Spire board (GET /api/rankings?board=spire, bbRankEntry) read led.tower.floor - the old tower
// climb (/api/tower/*) - not the Swarm Spire. It now ranks the highest Swarm Spire Story stage first-cleared (led.spire.first, written by
// /api/spire/run/end, stages 1..DSHOP.SPIRE_STAGES) and the page shows it as "Stage {n}" (bb.v_spire_stage, 16 packs).
// Checks: 1. the server's board entry (the real bbSpireStage + bbRankEntry from server.js, run in a sandbox): tower floor no longer feeds it,
// stage order, unranked with no stage, junk keys ignored; 2. the page's value cell + 16 packs + EW_LANG_EN / EW_LANG_V; 3. patch note 1.9.99 (v1562 release; was 1.9.94 on the branch)
// in 15 languages + en-XA, EW_LANG_CV. CONTROL: the live v1553 spire line (led.tower.floor) is fed to the same checks and must fail them.
// The full-server ranking (bots / banned absent, 100 rows, sorted) is tests/test_hunt_bulletin_rankings.js.
'use strict';
const assert=require('assert'),fs=require('fs'),path=require('path'),crypto=require('crypto'),vm=require('vm');
const root=path.join(__dirname,'..');
let pass=0; const ok=(c,m,x)=>{ assert(c,m+(x!==undefined?' :: '+(typeof x==='string'?x:JSON.stringify(x)).slice(0,400):'')); pass++; console.log('  ok   '+m); };
const rd=f=>fs.readFileSync(path.join(root,f),'utf8');
const srv=rd('server.js'), html=rd('emberweave-heroes.html'), DSHOP=require(path.join(root,'server','daily-shops.js'));
const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];

console.log('== 1. the server board entry ==');
const a=srv.indexOf('function bbSpireStage('), b=srv.indexOf('function bbRankEntry('), e=srv.indexOf('\nfunction gCapOf(',b);
ok(a>0&&b>a&&e>b,'server.js has bbSpireStage and bbRankEntry');
const OLD_LINE="  if(board==='spire'){ const tw=x.led.tower, f=(tw&&typeof tw==='object')?(tw.floor|0):0; return f>0?{ s:f, value:f }:null; }";   // live v1553 6052c7f2b
ok(!srv.includes(OLD_LINE)&&!/board==='spire'[^\n]*tower/.test(srv),'the Spire board line no longer reads led.tower');
ok(/spire\s+highest led\.spire\.first Story stage/.test(srv),'the rankings comment names the Swarm Spire source');
const SPIRE_STAGES=DSHOP.SPIRE_STAGES; ok(SPIRE_STAGES>=2,'Swarm Spire has '+SPIRE_STAGES+' Story stages');
const load=src=>{ const box={DSHOP,DB:{},bbJournalEarned:()=>0,BB_JOURNAL_TOTAL:0,bbOwnedKeys:()=>[],bbCardPower:()=>0,bbSkyfallTally:()=>({}),gCapOf:()=>30};
  vm.createContext(box); vm.runInContext(src+'\nthis.bbRankEntry=bbRankEntry;',box); return box.bbRankEntry; };
const NEW=load(srv.slice(a,e));
const OLDF=load(srv.slice(a,b)+srv.slice(b,e).replace(/^  if\(board==='spire'\)[^\n]*$/m,OLD_LINE));
const P=(led)=>({id:'u',name:'n',led});
function boardChecks(entry,tag){ const out=[];
  const e1=entry('spire',P({tower:{floor:40,trib:'',mig:0,srv:0}}));
  out.push(['tower floor 40 with no Swarm Spire clear is not on the board',e1===null]);
  const e2=entry('spire',P({tower:{floor:40},spire:{first:{2:1}}}));
  out.push(['tower floor 40 + Story stage 2 ranks as stage 2',!!e2&&e2.value===2&&e2.s===2]);
  const hi=entry('spire',P({spire:{first:{1:1,2:1,9:1}}})), lo=entry('spire',P({tower:{floor:99},spire:{first:{1:1,3:1}}}));
  out.push(['stage 9 sorts above stage 3 (whatever the tower floor)',!!hi&&!!lo&&hi.value===9&&lo.value===3&&hi.s>lo.s]);
  out.push(['no Story stage cleared = unranked (no spire, empty first, all-falsy first)',[{},{spire:{}},{spire:{first:{}}},{spire:{first:{4:0,5:false}}},{spire:{day:{k:'x',n:5}}}].every(l=>entry('spire',P(l))===null)]);
  const j=entry('spire',P({spire:{first:{0:1,'x':1,[SPIRE_STAGES+1]:1,'2.5':1,'-3':1,3:1}}}));
  out.push(['only real stages 1..'+SPIRE_STAGES+' count (junk keys ignored)',!!j&&j.value===3]);
  const top=entry('spire',P({spire:{first:{[SPIRE_STAGES]:1}}}));
  out.push(['the last stage ('+SPIRE_STAGES+') ranks',!!top&&top.value===SPIRE_STAGES]);
  return out; }
for(const [m,c] of boardChecks(NEW)) ok(c,'spire board: '+m);
{ const bad=boardChecks(OLDF).filter(([m,c])=>!c).map(([m])=>m);
  ok(bad.length>=3&&bad.some(m=>/tower floor 40 with no/.test(m)),'CONTROL: the live v1553 line (led.tower.floor) fails the board checks ('+bad.length+' of 6)',bad); }
ok(NEW('vault',{id:'nobody',led:{}})===null&&NEW('campaign',P({camp:{cleared:12}})).value===12,'other boards unchanged (vault / campaign)');
ok(/if\(first&&paid>=due\) S\.first\[run\.stage\]=1;/.test(srv),'led.spire.first is the Story first-clear record written by /api/spire/run/end');

console.log('== 2. the page shows "Stage {n}" ==');
const bv=html.slice(html.indexOf('function bbValue('),html.indexOf('async function bbFetch('));
ok(/if\(id==='spire'\) return t\('bb\.v_spire_stage',\{n:f\(n\)\}\);/.test(bv),'bbValue: the Spire board shows bb.v_spire_stage');
ok(/if\(id==='vault'\) return t\('bb\.v_floor',\{n:f\(n\)\}\);/.test(bv)&&!/'spire'[^\n]*v_floor/.test(bv),'bbValue: only the Vault still shows floors');
{ const pin=html.slice(html.indexOf("document.getElementById('bbPin')"),html.indexOf("document.getElementById('bbPin')")+300);
  ok(/rank>=1&&rank<=100\?'#'\+rank:t\('bb\.unranked'\)/.test(pin),'Your rank line shows the server rank (#n / Unranked), no floor value'); }
const EN=JSON.parse(rd('lang/en.json'));
ok(EN['bb.v_spire_stage']==='Stage {n}','en: bb.v_spire_stage = "Stage {n}"');
for(const c of CODES){ const L=JSON.parse(rd('lang/'+c+'.json')), v=L['bb.v_spire_stage'];
  ok(typeof v==='string'&&v.includes('{n}')&&(v.match(/\{[^}]*\}/g)||[]).length===1&&v!==L['bb.v_floor']&&(c==='en'||c==='nl'||v!==EN['bb.v_spire_stage']),c+': bb.v_spire_stage translated ('+v+')');
  if(c!=='en') ok(JSON.parse(rd('tools/lang/tr/'+c+'/V1555_spire_board.json'))['bb.v_spire_stage']===v,c+': lang source matches the pack'); }
ok(JSON.parse(rd('tools/lang/specs/V1555_spire_board.json')).keys['bb.v_spire_stage']===EN['bb.v_spire_stage'],'English spec matches');
ok(html.includes('const EW_LANG_EN='+rd('lang/en.json')+';'),'EW_LANG_EN = lang/en.json');
const h8=f=>crypto.createHash('sha1').update(fs.readFileSync(path.join(root,f))).digest('hex').slice(0,8);
{ const V=JSON.parse(html.match(/\nconst EW_LANG_V=(\{[^}]*\});/)[1]); ok(CODES.every(c=>V[c]===h8('lang/'+c+'.json')),'EW_LANG_V = the 16 pack hashes'); }

console.log('== 3. patch note 1.9.99 ==');
const feed=JSON.parse(rd('patchnotes.json')).patches, pn=feed.find(p=>p.ver==='1.9.99')||{};   /* v1562: shipped with the combined release, not the newest note any more */
ok(pn.title==='Spire rankings fixed'&&feed.findIndex(p=>p.ver==='1.9.99')>=0,'1.9.99 is the Spire note, still in the feed');   /* v1563: six newer notes (1.9.104-1.9.109) pushed it out of the latest 10 */
ok(pn.title==='Spire rankings fixed'&&pn.items.length===1&&/Swarm Spire Story stage/.test(pn.items[0]),'the note says the Spire board ranks by Swarm Spire Story stage',pn);
const lines=[pn.title,...pn.items];
ok(lines.every(s=>!/\d/.test(s)),'no digits in the English (keys stay exact)');
for(const c of CODES.slice(1).concat('en-XA')){ const C=JSON.parse(rd('lang/'+c+'.content.json'));
  ok(lines.every(s=>typeof C[s]==='string'&&C[s].trim()&&(c==='en-XA'||C[s]!==s)),c+': the note is translated'); }
{ const CV=JSON.parse(html.match(/\nconst EW_LANG_CV=(\{[^}]*\});/)[1]); ok(Object.keys(CV).length===16&&Object.keys(CV).every(c=>CV[c]===h8('lang/'+(c==='qps'?'en-XA':c)+'.content.json')),'EW_LANG_CV = the content pack hashes'); }
{ const S=JSON.parse(rd('patchnotes-sources.json')).patches.find(p=>p.ver==='1.9.99'); ok(S&&S.releases==='v1562'&&S.items.length===1&&/spire-board-1555/.test(S.items[0].text),'patchnotes-sources has 1.9.99 -> v1562 (the Spire board)'); }

console.log('\n'+pass+' passed');
