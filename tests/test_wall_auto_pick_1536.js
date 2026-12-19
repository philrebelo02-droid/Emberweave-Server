'use strict';
/* v1536 (Phil 14 Dec 2026): "The game should auto choose the lines on my wall in order 1 2 3 when sending attacks. If i have nothing on my wall
   then it send the top 5 most powerful heroes". wallAutoPick(ok) runs here in a sandbox with the page's own source; the four send panels
   (openAttackPrep, openMarchSelect attack kinds, openMineSelect) are checked to open with it. */
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const page=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8').replace(/\r\n/g,'\n');
const i=page.indexOf('function wallAutoPick(ok){'), j=page.indexOf('\nfunction wallOrderedSquad(',i);
assert(i>0&&j>i,'wallAutoPick is in the page');
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const POW={a:100,b:900,c:300,d:800,e:50,f:700,g:600,h:200,x:999};
const ctx={WALL_CTXS:['wall','wall2','wall3'],HERO_KEYS:Object.keys(POW),myHeroPower:k=>POW[k],G:{unlocked:{}},lines:{wall:[],wall2:[],wall3:[]}};
Object.keys(POW).forEach(k=>ctx.G.unlocked[k]=true); ctx.G.unlocked.x=false;   // x is not unlocked: never picked
vm.createContext(ctx); vm.runInContext(page.slice(i,j)+'\nfunction wallArr(c){ return lines[c]; }\nthis.wallAutoPick=wallAutoPick;',ctx);
const pick=(L,ok)=>{ ctx.lines.wall=L[0]||[]; ctx.lines.wall2=L[1]||[]; ctx.lines.wall3=L[2]||[]; return [...ctx.wallAutoPick(ok||(()=>true))]; };
ok(JSON.stringify(pick([['a','c','e'],['b','d']]))==='["a","c","e"]','Line 1 filled -> Line 1\'s heroes, in wall order (not topped up from Line 2)');
ok(JSON.stringify(pick([['a','c'],['b','d']],k=>!['a','c'].includes(k)))==='["b","d"]','Line 1 all on a march / 0 HP -> Line 2');
ok(JSON.stringify(pick([['a','c'],['b']],k=>!['a','b'].includes(k)))==='["c"]','Line 1 partly away -> the rest of Line 1 that can go');
ok(JSON.stringify(pick([[],[],['g','h']]))==='["g","h"]','Lines 1 and 2 empty -> Line 3');
ok(JSON.stringify(pick([[],[],[]]))==='["b","d","f","g","c"]','an empty wall -> the 5 strongest heroes (unlocked only)');
ok(JSON.stringify(pick([['a'],[],[]],k=>k!=='a'&&k!=='b'))==='["d","f","g","c","h"]','wall heroes that cannot go -> the 5 strongest that CAN go');
// the panels use it
const fn=name=>{ const a=page.indexOf('function '+name+'('); return page.slice(a,page.indexOf('\nfunction ',a+10)); };
ok(/const sel=new Set\(wallAutoPick\(k=>!busy\.has\(k\)\)\)/.test(fn('openAttackPrep'))&&/sel\.clear\(\); wallAutoPick\(k=>!blocked\(k\)\)/.test(fn('openAttackPrep')),'the attack picker opens with the wall pick (and re-picks after the HP read)');
ok(/const sel=new Set\(wallAutoPick\(k=>!busy\.has\(k\)\)\)/.test(fn('openMineSelect'))&&/sel\.clear\(\); wallAutoPick\(k=>!blocked\(k\)\)/.test(fn('openMineSelect')),'the mine send panel opens with the wall pick');
ok(/const wallPick=!\/\^\(defend\|garrison\|embassy\)\$\/\.test\(ctype\)/.test(fn('openMarchSelect')),'rally / siege sends use the wall pick; Defend / Garrison / Embassy guard keep the team');
// picking a hero keeps the mine panel's scroll (Phil 14 Dec: "When i select a hero it bounces me to the top of the screen")
{ const a=page.indexOf('function openMineSelect('), b=page.indexOf('// send a squad to mine:',a), keys=['a','b','c','d','e','f']; assert(a>0&&b>a); let ov;
  const mk=()=>{ const o={style:{},isConnected:true,q:{},remove(){},querySelector(k){ return this.q[k]||(this.q[k]={}); },querySelectorAll(k){ return k==='.mc-hero'?keys.map(x=>this.q['h'+x]||(this.q['h'+x]={dataset:{k:x}})):[]; }};
    Object.defineProperty(o,'innerHTML',{set(){ o.firstElementChild={scrollTop:0}; }}); return o; };   // a redraw makes a new panel box at scroll 0, as the browser does
  const c=vm.createContext({document:{createElement:mk,body:{appendChild:x=>{ ov=x; }}},G:{unlocked:Object.fromEntries(keys.map(k=>[k,true]))},HERO_KEYS:keys,committedHeroes:()=>new Set(),wallAutoPick:()=>['a','b'],
    mineReqPower:()=>1,mineOddsHint:()=>'even',mineOddsText:()=>'',marchGatePower:()=>1,myHeroPower:()=>1,worldHeroHp:()=>new Promise(()=>{}),uiIcon:()=>'',statusIcon:()=>'',ewT:k=>k,escapeHTML:s=>s,mineLabel:()=>'',
    mnResColor:()=>'',resIconHtml:()=>'',mineYieldShown:()=>1,mnResName:()=>'',pickerHpLine:()=>'',rsPickerHTML:()=>'',rsPickerWire:()=>{},startMine:()=>{}});
  vm.runInContext(page.slice(a,b),c); c.openMineSelect({id:'m',level:1,res:'silver'});
  ok(ov.firstElementChild.scrollTop===0,'the mine send panel opens at its top');
  ov.firstElementChild.scrollTop=140; const before=ov.firstElementChild; ov.q.hc.onclick();
  ok(ov.firstElementChild!==before&&ov.firstElementChild.scrollTop===140,'picking a hero redraws the panel and keeps its scroll');
  ov.q.hc.onclick(); ok(ov.firstElementChild.scrollTop===140,'and so does dropping the hero again'); }
console.log('test_wall_auto_pick_1536.js: '+pass+' checks passed');
