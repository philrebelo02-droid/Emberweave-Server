'use strict';
// v1565 (Phil 17 Dec 2026): per-second mining must not change what a mine pays. For every mine level 1-10, a squad that holds the mine for
// its full gather time is paid EXACTLY that level's haul in server/mine-haul.js (Phil 17 Dec table: levels 2-10 cut), counted second by
// second with the server's own code (sliced from server.js) and the page's own per-second copy; three full holds empty the mine exactly.
// The resolve's own payout line (granted=...) is run on the full hold: haul x 1 (no bonus) = the table, haul x a bonus = round(haul x bonus)
// as before per-second mining; a retreat pays the floor of what was mined so far.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
const SRC=fs.readFileSync(path.join(ROOT,'server.js'),'utf8'), HTML=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8');
const M=require('../server/mine-haul.js'), WORLD_MINES=require('../server/world-mines.js');
let pass=0; const ok=(c,m)=>{ assert.ok(c,m); pass++; console.log('  ok '+m); };
const between=(s,a,b)=>{ const i=s.indexOf(a); assert.ok(i>=0,'missing '+a.slice(0,60)); const j=s.indexOf(b,i); assert.ok(j>i,'missing '+b.slice(0,60)); return s.slice(i,j); };

const PHIL_17DEC=[600,960,1540,2460,3930,6290,10070,15120,22180,29860];
console.log('== the haul table ==');
ok(JSON.stringify(M.HAUL)===JSON.stringify(PHIL_17DEC),'server/mine-haul.js HAUL = Phil 17 Dec table '+PHIL_17DEC.join(' / '));
ok(JSON.stringify(JSON.parse((HTML.match(/const MINE_HAUL_TABLE=(\[[^\]]+\]);/)||[0,'null'])[1]))===JSON.stringify(PHIL_17DEC),'the page MINE_HAUL_TABLE is the same table');
ok(PHIL_17DEC.slice(0,7).every((h,i)=>h===Math.round(600*Math.pow(1.6,i)/10)*10),'levels 1-7 = 600 x 1.6 per level, rounded to 10');

// the server's stock + per-second code, sliced from server.js
const ctx={DB:{users:{}},WORLD_MINES,MINE_HAUL:M,WORLD_LOCATION:require('../server/world-location.js'),console,Math,Object,Number,String,Array,JSON,Set,Map,Infinity,
  marchListTrim:l=>l,_dp:()=>{},GUILD_BLD:{blockedKeys:()=>[],guildMineKeys:()=>[]},FOOT:0};
vm.createContext(ctx);
vm.runInContext(between(SRC,'const MINE_HAULS=3;','function worldView(u,now){')+between(SRC,'let _mineUndo=null;','function worldMineMarches(')
  +';this.mineHaulBase=mineHaulBase;this.mineTotal=mineTotal;this.mineLeft=mineLeft;this.mineMinedAt=mineMinedAt;this.mineMarchMined=mineMarchMined;this.mineStockState=mineStockState;this.mineMiningOf=mineMiningOf;this.mineShared=mineShared;this.mineSharedDel=mineSharedDel;',ctx);
// the page's per-second copy
const pctx={}; vm.createContext(pctx); vm.runInContext((HTML.match(/\nfunction mineMinedAtC\(d,now\)\{[^\n]+\}/)||[''])[0]+';this.f=mineMinedAtC;',pctx);
ok(typeof pctx.f==='function','the page has its per-second copy (mineMinedAtC)');
// the resolve's payout line, as written in server.js
const gLine=(SRC.match(/\n\s*granted=partial\?[^\n]+/)||[''])[0].trim();
ok(/^granted=partial\?Math\.floor\(take\*minerMul\):\(take>=mineHaulBase\(mineLv\)\)\?Math\.round\(mineHaulBase\(mineLv\)\*minerMul\):Math\.round\(take\*minerMul\);/.test(gLine),'the resolve pays a full hold round(mineHaulBase x bonus), a retreat floor(mined x bonus)');
const payout=(partial,take,mineLv,minerMul)=>Function('mineHaulBase','partial','take','mineLv','minerMul','let granted=0; '+gLine.replace(/\/\*[\s\S]*$/,'')+' return granted;')(ctx.mineHaulBase,partial,take,mineLv,minerMul);

console.log('== a full hold pays exactly the haul, every level ==');
console.log('   mine | haul   | gather (min) | mined at the end | paid (x1) | paid (x1.24)');
const ep=WORLD_MINES.epochAt(Date.now()), field=WORLD_MINES.field(ep);
for(let L=1;L<=10;L++){
  const node=field.find(n=>n.level===L); assert.ok(node,'no level '+L+' mine in the field');
  const haul=ctx.mineHaulBase(L), total=ctx.mineTotal(node);
  ok(haul===PHIL_17DEC[L-1]&&total===3*haul,'L'+L+': one haul '+haul+', the mine holds 3 hauls ('+total+')');
  ctx.DB.mineStock=null; const st=ctx.mineStockState(ep), mining=ctx.mineMiningOf(st);
  let t0=1797600000000;
  for(let squad=0;squad<3;squad++){
    // the live gather time of this level (20 + 18 x level minutes), plus a War-Shrine-shortened and an odd one
    for(const G of squad===0?[(20+L*18)*60000]:squad===1?[Math.round((20+L*18)*60000*0.85)]:[(20+L*18)*60000+777]){
      const id='m'+L+'_'+squad, r={n:node.id,at:t0,g:G,haul,take:haul};
      ctx.mineShared(mining,id,r);
      let prev=0, mono=true, cap=true, same=true, steps=0;
      for(let t=t0;t<=t0+G+1000;t+=1000){ const v=ctx.mineMinedAt(r,t); if(v<prev) mono=false; if(v>haul) cap=false; if(pctx.f([r.at,r.g,r.haul,r.take],t)!==v) same=false; prev=v; steps++; }
      const end=ctx.mineMinedAt(r,t0+G), march={node,reachAt:t0,gatherFullMs:G,haul,take:haul};
      ok(mono&&cap&&same&&end===haul&&ctx.mineMarchMined(march,t0+G)===haul,
        'L'+L+' squad '+(squad+1)+': mined second by second ('+steps+' s), never down, never past the haul, page = server, '+haul+' at the end of the gather');
      const half=ctx.mineMarchMined(march,t0+Math.floor(G/2));
      ok(payout(true,half,L,1)===Math.floor(half)&&half<haul&&half>=Math.floor(haul/2)-1,'L'+L+' squad '+(squad+1)+': a retreat half way pays what was mined so far ('+half+')');
      // the trip home settles: what was mined goes to used, the reservation goes
      ctx.mineShared(st.used,node.id,(st.used[node.id]|0)+end); ctx.mineSharedDel(mining,id);
      ok(payout(false,end,L,1)===PHIL_17DEC[L-1]&&payout(false,end,L,1.24)===Math.round(PHIL_17DEC[L-1]*1.24),'L'+L+' squad '+(squad+1)+': the full hold pays '+PHIL_17DEC[L-1]+' (x1) / '+Math.round(PHIL_17DEC[L-1]*1.24)+' (x1.24 bonus) - the table, unchanged by per-second mining');
      if(squad===0) console.log('   '+String(L).padStart(4)+' | '+String(haul).padStart(6)+' | '+String(G/60000).padStart(12)+' | '+String(end).padStart(16)+' | '+String(payout(false,end,L,1)).padStart(9)+' | '+String(payout(false,end,L,1.24)).padStart(12));
      t0+=G+5000;
    }
  }
  ok(ctx.mineLeft(node,ep,t0)===0&&(st.used[node.id]|0)===total,'L'+L+': three full holds take exactly the stock ('+total+'), nothing left, nothing over');
}
console.log('\ntest_mine_haul_total_1565: '+pass+' checks passed');
