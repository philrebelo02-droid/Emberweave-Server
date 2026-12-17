// v1557 TALENT RANK TOTALS (Phil 17 Dec 2026, Askel's Close the Ranks at 3/3, the card said "Herd counts allies 0.5 m farther away per rank."):
// "Talents when you click a rank should show the compounding amount, it is meant to be 1.5 meters at the end of the 3/3 so it should show that".
// The talent card now shows the total at the talent's rank (and what the next rank brings it to). The totals come from TALENTS.rankTotals
// (talents.js): k x each per-rank amount on the card. This test proves, for EVERY talent of EVERY hero and every amount it gives per rank,
// that the fight uses that same amount, in a straight line with the rank (no compounding), at rank 0, a middle rank and max rank:
//   A. stat talents   - TalentFx.totals(hero, [[id, k]]) == k x amount (a fraction of %)
//   B. mechanic rows  - a value {r, b} in the talent's own rows (or any value of the hero keyed rk: id): |r| == amount (or amount %),
//                       and the engine's own rule b + r x k (TalentFx: rv) moves by k x r
//   C. by-rank lists  - [v1, v2, ...] that step by the same amount each rank (or, for "attack interval N% shorter" / "skills come back N% faster",
//                       the attack-speed equivalent of k x N%)
//   D. hand-written   - the hero's mechanics file reads this talent's rank (T.r.<id>, rk(T,'<id>'), ...) times a constant equal to the amount
//                       (or amount / 100, or amount x 100 for a pool counted in hundredths of a percent)
//   E. RELATIVE       - the few cards whose "N% more/stronger" is N% OF a base number: the fight stores base x N% per rank (listed with the base)
// CONTROL: a wrong amount (the Close the Ranks card read as 0.6 m) is caught; a talent no reading can explain is reported.
'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
const ROOT=path.join(__dirname,'..');
const T=require(path.join(ROOT,'talents.js')), FX=require(path.join(ROOT,'talents-fx.js')), DATA=require(path.join(ROOT,'talents-data.js'));
let pass=0; const ok=(c,m)=>{ assert(c,m); pass++; console.log('  ok   '+m); };
const near=(a,b)=>Math.abs(a-b)<=1e-9+1e-6*Math.abs(b);
const SRC={}; const src=h=>{ if(!(h in SRC)){ const f=path.join(ROOT,'talents-mech',h+'.js'); SRC[h]=fs.existsSync(f)?fs.readFileSync(f,'utf8'):''; } return SRC[h]; };
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

// E. RELATIVE amounts: 'hero:id' -> [index of the amount, the base it is a share of, why]. The fight's per-rank value must be base x amount%.
const RELATIVE={
  'absalie:ec_12_1':[0,4,"Unwoven cuts 4 Threads: 1 energy per Thread = 4 per Unwoven per rank"],
  'dandra:pb_6_3':[0,0.3,"Everyone a Little shares 30% of the heal: 5% stronger = 0.3 x 5% = 1.5 points per rank"],
  'hobb:rf_12_4':[0,0.02,"Shard Harvest heals 2% max HP: 50% as much = 1 point per rank"],
  'hollow:co_4_3':[0,11,"a basic attack gives 11 Energy: 3% more = 0.33 per rank"],
  'kharos:wo_4_3':[0,11,"a basic attack gives 11 Energy: 3% more = 0.33 per rank"],
  'kharos:wo_n1':[0,11,"Petal Sever gives 11 Energy: 2% more = 0.22 per rank"],
  'kharos:sh_4_3':[0,11,"a basic attack gives 11 Energy: 3% more = 0.33 per rank"],
  'mellan:gr_6_3':[0,0.4,"Runny Honey's drips heal 40%: 5% more = 2 points per rank"],
  'rafe:fs_6_3':[0,0.75,"Third Is Yours is 75%: 5% stronger = 3.75 points per rank (75% up to 86%)"],
  'sylthaine:ws_8_4':[0,0.5,"Ground Freeze's radius grows by half the ground: 0.3 m more ground = 0.15 m more radius per rank"],
  'tharl:se_10_1':[0,0.65,"Fortress Curl is 65%: 1% stronger = 0.65 points per rank (65% becomes 68.25% at 5/5)"],
  'vex:sc_2_1':[0,2,"Killer Instinct cuts half: 5% more = 0.1 per rank of the cut, x2 in its own scale (half becomes up to 65%)"],
};

function candidates(h,id){ const out=[]; const st=FX.totals(h,[[id,1]]); for(const k in st) out.push({kind:'A',v:st[k],stat:k});
  const M=FX.mech(h)||{}; const rows=M.talents&&M.talents[id];
  const walk=(o,own)=>{ if(o==null||typeof o!=='object') return; if(Array.isArray(o)){ if(own&&o.length>1&&o.every(x=>typeof x==='number')) out.push({kind:'C',arr:o}); else o.forEach(x=>walk(x,own)); return; }
    if(typeof o.r==='number'&&((own&&!o.rk)||o.rk===id)) out.push({kind:'B',v:o.r,b:o.b||0}); for(const k in o) walk(o[k],own); };
  walk(rows,true); for(const k in M) if(k!=='talents') walk(M[k],false); if(M.talents) for(const o in M.talents) if(o!==id) walk(M.talents[o],false);
  return out; }
// D: a constant multiplied with a read of this talent's rank (T.r.<id>, r.<id>, rk(T,'<id>'), r['<id>']) - or with a named number only this
//    talent adds 1 per rank to - in the hero's mechanics file; a read with no multiplier is 1 per rank
function handWritten(h,id){ const s=src(h); if(!s) return []; const M=FX.mech(h)||{}, rows=(M.talents&&M.talents[id])||[];
  const names=[id]; for(const r of rows) if(r&&r.param&&(r.add===1||(r.add&&r.add.r===1&&!r.add.b))) names.push(r.param);
  const code=s.split('\n').map(l=>l.replace(/\/\/.*$/,'')).join('\n'), out=[], N=String.raw`(\d+(?:\.\d+)?|\d+\/\d+)`;
  const num=x=>x.includes('/')?(+x.split('/')[0])/(+x.split('/')[1]):+x;
  for(const n of names){ const RD=String.raw`(?:\br\.|\br\[\s*'|\brk1?\(\s*T\s*,\s*'|\bP\.|\bP\[\s*')`+esc(n)+String.raw`\b'?\]?\)?(?:\s*\|\|\s*0)?\)?`;
    const W=String.raw`\(?\s*(?:Math\.max\(\s*[01]\s*,\s*)?(?:Math\.min\(\s*)?\(?\s*(?:T\.)?`;   // C*rank, C*Math.max(1,rank), C*Math.max(0,Math.min(rank,cap))
    const before=new RegExp(String.raw`(?<![\w.])`+N+String.raw`\s*\*\s*`+W+RD,'g'), after=new RegExp(RD+String.raw`\s*\*\s*`+N+String.raw`(?![\w.])`,'g');
    const sum=new RegExp(String.raw`(?<![\w.])`+N+String.raw`\s*\*\s*\(\s*\([^;]{0,160}?`+RD,'g'), r0=new RegExp(String.raw`\bR0\(\s*T\s*,\s*'`+esc(n)+String.raw`'\s*,\s*`+N+String.raw`\s*\)`,'g');
    for(const re of [before,after,sum,r0]) for(const m of code.matchAll(re)) out.push({kind:'D',v:num(m[1])});
    // a local name for the rank (const r=rk(T,'<id>') / r=Math.max(1,P['<name>']||0)) multiplied by a constant on the same or the next line
    const lines=code.split('\n');
    lines.forEach((l,i)=>{ for(const m of l.matchAll(new RegExp(String.raw`\b(\w+)\s*=\s*(?:Math\.max\(\s*1\s*,\s*)?`+RD,'g'))){ const v=esc(m[1]), two=l+'\n'+(lines[i+1]||'');
      for(const x of two.matchAll(new RegExp(String.raw`(?<![\w.])`+N+String.raw`\s*\*\s*`+v+String.raw`\b`,'g'))) out.push({kind:'D',v:num(x[1])});
      for(const x of two.matchAll(new RegExp(String.raw`\b`+v+String.raw`\s*\*\s*`+N+String.raw`(?![\w.])`,'g'))) out.push({kind:'D',v:num(x[1])}); } });
    if(new RegExp(RD).test(code)) out.push({kind:'D',plain:true}); }
  // a stat row {stat:{x: c}, per:{fn:F}} whose F counts this talent's ranks: c per rank
  const fnSrc=f=>{ const m=new RegExp(String.raw`\n\s*`+esc(f)+String.raw`\s*\([^)]*\)\s*\{([^\n]*)`).exec(code); return m?m[1]:''; };
  const all=[].concat(M.always||[],...Object.values(M.talents||{}));
  for(const row of all) if(row&&row.stat&&row.per&&row.per.fn&&new RegExp(String.raw`'?`+esc(id)+String.raw`\b`).test(fnSrc(row.per.fn))) for(const k in row.stat) if(typeof row.stat[k]==='number') out.push({kind:'D',v:row.stat[k]});
  return out; }
function explain(h,id,p,i,ranks){ const amt=p.u==='%'?p.n/100:p.n;
  const rel=RELATIVE[h+':'+id]; if(rel&&rel[0]===i){ const want=rel[1]*(p.u==='%'?p.n/100:p.n); for(const c of candidates(h,id).concat(handWritten(h,id))) if(c.v!=null&&near(Math.abs(c.v),want)) return {kind:'E',per:want}; return null; }
  const cs=candidates(h,id);
  for(const c of cs) if(c.kind==='A'&&p.u==='%'&&near(Math.abs(c.v),amt)) return {kind:'A',c};
  for(const c of cs) if(c.kind==='B'&&(p.u==='/3'?near(Math.abs(c.v),p.n/3):(near(Math.abs(c.v),p.n)||near(Math.abs(c.v),p.n/100)))) return {kind:'B',c,per:Math.abs(c.v)};
  for(const c of cs) if(c.kind==='C'&&c.arr.length>=Math.min(2,ranks)){ const a=c.arr, st=a[1]-a[0];
    if(a.every((x,k)=>k===0||near(x-a[k-1],st))&&(near(Math.abs(st),p.n)||near(Math.abs(st),p.n/100))) return {kind:'C',c,step:st};
    if(p.u==='%'&&a.every((x,k)=>near(x,1/(1-(k+1)*p.n/100)-1))) return {kind:'C',c,interval:true};
    if(p.u==='%'&&a.every((x,k)=>near(x,1/(1+(k+1)*p.n/100)))) return {kind:'C',c,faster:true}; }
  const hw=handWritten(h,id);
  for(const c of hw) if(c.v!=null&&(near(c.v,p.n)||near(c.v,p.n/100)||near(c.v,p.n*100))) return {kind:'D',c};
  if(p.n===1&&p.u!=='%'&&hw.some(c=>c.plain)) return {kind:'D',c:{plain:true}};
  if(p.u==='/3'&&hw.some(c=>c.plain)) return {kind:'D',c:{plain:true}};
  return null; }

const heroes=Object.keys(DATA.heroes); let talents=0, amounts=0, checks=0; const unexplained=[], noAmount=[], kinds={A:0,B:0,C:0,D:0,E:0};
for(const h of heroes) for(const tr of DATA.heroes[h].trees) for(const row of tr.talents){ const id=row[0], ranks=row[4], text=row[5];
  const pr=T.perRank(h,id); if(/per rank/.test(text)&&!pr.length) noAmount.push(h+' '+id+' | '+text);
  if(!pr.length) continue; talents++;
  pr.forEach((p,i)=>{ amounts++; const e=explain(h,id,p,i,ranks); if(!e){ unexplained.push(h+' '+id+' '+JSON.stringify(p)+' | '+text); return; } kinds[e.kind]++;
    const mid=Math.max(1,Math.ceil(ranks/2));
    for(const k of [0,mid,ranks]){ const tot=T.rankTotals(h,id,k)[i]; checks++;
      if(!near(tot.n,Math.round(p.n*k*1e4)/1e4)||tot.u!==p.u) unexplained.push(h+' '+id+' total at '+k+' = '+tot.n+' not '+k+' x '+p.n);
      // the fight's own number at rank k, in the card's terms, equals the total shown
      let fight=null;
      if(e.kind==='A'){ const v=FX.totals(h,k?[[id,k]]:[])[e.c.stat]||0; fight=Math.abs(v)*100; }
      else if(e.kind==='B'){ fight=Math.abs((e.c.b+e.c.v*k)-e.c.b)*(p.u==='/3'?3:near(e.per,p.n)?1:100); }
      else if(e.kind==='C'){ const a=e.c.arr; if(k===0) fight=0; else if(e.c&&e.interval) fight=100*(1-1/(1+a[k-1])); else if(e.faster) fight=100*(1/a[k-1]-1); else fight=Math.abs(a[k-1]-(a[0]-e.step))*(near(Math.abs(e.step),p.n)?1:100); }
      else if(e.kind==='E') fight=e.per*k/(RELATIVE[h+':'+id][1])*(p.u==='%'?100:1);
      if(fight!=null&&!near(Math.round(fight*1e4)/1e4,tot.n)) unexplained.push(h+' '+id+' rank '+k+': card total '+tot.n+', fight '+fight); } }); }
console.log('  talents with a per-rank amount: '+talents+', amounts: '+amounts+' (stat '+kinds.A+', rows '+kinds.B+', by-rank lists '+kinds.C+', hand-written '+kinds.D+', relative '+kinds.E+')');
if(noAmount.length) console.log('  NO AMOUNT READ:\n    '+noAmount.join('\n    '));
if(unexplained.length) console.log('  UNEXPLAINED ('+unexplained.length+'):\n    '+unexplained.slice(0,200).join('\n    '));
ok(noAmount.length===0,'every card that says "per rank" gives at least one per-rank amount ('+noAmount.length+' without)');
ok(unexplained.length===0,'every per-rank amount of every talent ('+amounts+' amounts, '+talents+' talents, '+heroes.length+' heroes) is the number the fight uses, in a straight line at rank 0, middle and max ('+checks+' totals)');

// Phil's own case
const cr=T.perRank('askel','fd_2_1');
ok(cr.length===1&&cr[0].n===0.5&&cr[0].u==='m','Close the Ranks: 0.5 m per rank');
ok(T.rankTotals('askel','fd_2_1',3)[0].n===1.5&&T.rankTotals('askel','fd_2_1',1)[0].n===0.5&&T.rankTotals('askel','fd_2_1',2)[0].n===1&&T.rankTotals('askel','fd_2_1',0)[0].n===0,'Close the Ranks totals: 0 / 0.5 / 1 / 1.5 m at ranks 0-3');
const herd=FX.mech('askel').talents.fd_2_1[0].add; ok(herd.r===0.5&&!herd.b,'the fight adds herd.m = 0.5 x rank (talents-mech/askel.js R(0.5))');
ok(near(T.rankTotals('vael','rh_2_3',3)[0].n,0.9),'Battle Rhythm: 0.3% per rank -> 0.9% at 3/3 (the "Each 1%" in front is not the amount)');
const risk=Object.values(DATA.heroes).flatMap(H=>H.trees.flatMap(tr=>tr.talents)).find(t=>/^RISK: .* has \d+% more .* and \d+% less .* per rank\.$/.test(t[5]));
ok(risk&&T.perRankText(risk[5]).length===2,'a RISK stat talent ("N% more X and M% less Y per rank") gives both amounts: '+(risk&&risk[5]));
ok(T.perRankText('Every 3rd basic attack deals 6% more damage per rank.').map(p=>p.n).join()==='6','"3rd" is not an amount');
ok(T.perRankText('Proofread lasts 0.4 s after an ally leaves Errata, per rank.').map(p=>p.n+p.u).join()==='0.4s','", per rank" reads the clause before');
// CONTROL
const was=explain('askel','fd_2_1',{n:0.6,u:'m'},0,3); ok(was===null,'CONTROL: a wrong amount (0.6 m) is not explained by the fight numbers');
console.log('test_talent_rank_totals_1557.js: '+pass+' checks passed');
