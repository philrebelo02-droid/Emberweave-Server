/* Talents: shared rules for learning talents (client page and server use this same file, like hero61.js). No rendering, no RNG.
   Phil 14 Nov 2026: "they are only activated when someone clicks learn talent" - a talent does nothing until a point is spent on it.
   Data: talents-data.js (compiled from the approved design files by tools/build_talents.py).
   A hero's build is { r: { talentId: rank } }. One talent point per hero level from 10 to 100 (91 in all). A tier opens for every 5
   points spent above it in the same tree; an arrow needs its upper talent at max rank; a pick-one fork locks its other half. */
(function(root,factory){const v=factory(typeof module==='object'&&module.exports?require('./talents-data.js'):(root&&root.TALENT_DATA));
  if(typeof module==='object'&&module.exports)module.exports=v;if(root)root.TALENTS=v;})(typeof globalThis!=='undefined'?globalThis:this,function(DATA){
  'use strict';
  const FIRST_LEVEL=10, MAX_POINTS=91, POINTS_PER_TIER=5, TIERS=13, COLS=4;
  const HEROES=(DATA&&DATA.heroes)||{};
  const IDX={};                                   // heroKey -> { byId: {id: {t, tree, treeIdx}}, trees }
  function index(hero){
    if(IDX[hero]) return IDX[hero];
    const h=HEROES[hero]; if(!h) return null;
    const byId={};
    h.trees.forEach((tr,ti)=>{ for(const t of tr.talents) byId[t[0]]={id:t[0],tier:t[1],col:t[2],name:t[3],ranks:t[4],text:t[5],prereq:t[6]||null,lock:t[7]||null,tree:tr.id,treeIdx:ti}; });
    return (IDX[hero]={byId,trees:h.trees});
  }
  const has=hero=>!!HEROES[hero];
  const pointsTotal=level=>Math.max(0,Math.min(MAX_POINTS,(level|0)-(FIRST_LEVEL-1)));
  const rankOf=(build,id)=>{ const r=build&&build.r&&build.r[id]; return (r|0)>0?(r|0):0; };
  /* points spent: { total, tree: {treeId: n}, tier: {treeId: [n per tier, index 1..13]} } */
  function spent(hero,build){
    const ix=index(hero), out={total:0,tree:{},tier:{}};
    if(!ix) return out;
    for(const tr of ix.trees){ out.tree[tr.id]=0; out.tier[tr.id]=new Array(TIERS+1).fill(0); }
    for(const id of Object.keys((build&&build.r)||{})){ const t=ix.byId[id], n=rankOf(build,id); if(!t||!n) continue;
      out.total+=n; out.tree[t.tree]+=n; out.tier[t.tree][t.tier]+=n; }
    return out;
  }
  const tierOpenAt=tier=>POINTS_PER_TIER*(tier-1);            // points needed in the tree, in the tiers above this one
  /* the rule itself, for one talent t against points already counted (sp): '' when it can take one more rank */
  function why1(ix,sp,build,t,level,message){
    if(rankOf(build,t.id)>=t.ranks) return message('max_rank','Already at max rank.');
    if(sp.total>=pointsTotal(level)) return pointsTotal(level)?message('no_points','No talent points left.'):message('open_at','Talents open at hero level '+FIRST_LEVEL+'.',{n:FIRST_LEVEL});
    let above=0; for(let k=1;k<t.tier;k++) above+=sp.tier[t.tree][k];
    const need=tierOpenAt(t.tier)-above;
    if(need>0) return message(need===1?'spend_one':'spend_more','Spend '+need+' more point'+(need===1?'':'s')+' in this tree to open this tier.',{n:need});
    if(t.prereq){ const p=ix.byId[t.prereq]; if(p&&rankOf(build,p.id)<p.ranks) return message('prerequisite','Needs '+p.name+' at max rank.',{name:p.name},p.id); }
    if(t.lock&&rankOf(build,t.lock)>0) return message('choice_locked','Locked: '+ix.byId[t.lock].name+' was chosen.',{name:ix.byId[t.lock].name},t.lock);
    return '';
  }
  const englishReason=(_code,text)=>text;
  /* Why a talent cannot take one more rank right now, or '' when it can. */
  function whyNot(hero,build,id,level,message=englishReason){
    const ix=index(hero); if(!ix) return message('unavailable','This hero has no talents yet.');
    const t=ix.byId[id]; if(!t) return message('unknown','Unknown talent.');
    return why1(ix,spent(hero,build),build,t,level,message);
  }
  const canLearn=(hero,build,id,level)=>whyNot(hero,build,id,level)==='';
  /* Can at least one talent of this hero take a point right now (the Talents tab's red dot)? The same rule as canLearn for every talent,
     with the points counted once: no unspent point answers at once, otherwise the first learnable talent ends the search. */
  function anyLearnable(hero,build,level){
    const ix=index(hero); if(!ix) return false;
    const sp=spent(hero,build); if(sp.total>=pointsTotal(level)) return false;
    for(const id in ix.byId) if(why1(ix,sp,build,ix.byId[id],level,englishReason)==='') return true;
    return false;
  }
  /* One point into one talent. Returns { ok, build } (a new build object) or { ok:false, error }. */
  function learn(hero,build,id,level,onBlocked){
    const why=whyNot(hero,build,id,level,onBlocked); if(why) return {ok:false,error:why};
    const r=Object.assign({},(build&&build.r)||{}); r[id]=rankOf(build,id)+1;
    return {ok:true,build:{r}};
  }
  /* Is a whole build legal for this hero at this level (some order of spending reaches it)? Used by the server on every stored or
     received build, so a build that a data correction made illegal is caught. Returns '' or the first reason. */
  function invalid(hero,build,level){
    const ix=index(hero); if(!ix) return (build&&build.r&&Object.keys(build.r).length)?'This hero has no talents yet.':'';
    const r=(build&&build.r)||{};
    for(const id of Object.keys(r)){ const t=ix.byId[id], n=r[id];
      if(!t) return 'Unknown talent '+id+'.';
      if(!Number.isInteger(n)||n<1||n>t.ranks) return 'Bad rank on '+t.name+'.';
      if(t.prereq&&rankOf(build,t.prereq)<ix.byId[t.prereq].ranks) return t.name+' needs '+ix.byId[t.prereq].name+' at max rank.';
      if(t.lock&&rankOf(build,t.lock)>0) return t.name+' and '+ix.byId[t.lock].name+' cannot both be learned.'; }
    const sp=spent(hero,build);
    if(sp.total>pointsTotal(level)) return 'More points spent than this hero has.';
    for(const tr of ix.trees){ let above=0; for(let k=1;k<=TIERS;k++){ if(sp.tier[tr.id][k]>0&&above<tierOpenAt(k)) return 'Tier '+k+' of '+tr.name+' is not open.'; above+=sp.tier[tr.id][k]; } }
    return '';
  }
  /* The learned talents of a build as a compact, order-stable list for fight snapshots: [[id, rank], ...] sorted by id.
     An empty list means the hero fights exactly as a hero with no talents. */
  function learned(hero,build){
    const ix=index(hero); if(!ix) return [];
    return Object.keys((build&&build.r)||{}).filter(id=>ix.byId[id]&&rankOf(build,id)>0).sort().map(id=>[id,rankOf(build,id)]);
  }
  const talent=(hero,id)=>{ const ix=index(hero); return (ix&&ix.byId[id])||null; };
  const trees=hero=>{ const ix=index(hero); return ix?ix.trees:[]; };
  /* v1557 RANK TOTALS (Phil 17 Dec 2026, Close the Ranks at 3/3: "Talents when you click a rank should show the compounding amount, it is meant to be
     1.5 meters at the end of the 3/3 so it should show that"). The amounts a talent's card gives "per rank", read from its English card in order:
     [{n, u}] with u '%', 'm', 's', '' (a count) or '/3' (thirds). Ranks never compound in a fight: talents-fx.js adds them in a straight line
     (a stat talent's fraction x rank; a mechanic value base + per-rank x rank; a by-rank list moves by the same step each rank; named numbers are
     sums of those), so the total at rank k is k x the per-rank amount. tests/test_talent_rank_totals_1557.js checks every amount of every
     talent against the numbers the fight uses. The rule: the per-rank amount is the last number in front of "per rank" in its clause (two
     when the clause is "N more X and M less Y per rank"); PR_FIX holds the few cards where that reading would pick the wrong number. */
  const PR_FIX={'mellan:rm_8_3':[{n:2,u:''}],                          // "can grow 2 past 100 per rank": the 2, not the 100
    'sorrel:sd_n2':[{n:10,u:'%'}]};                                    // the second "per rank" is a worked example, not another amount
  const PR_WORDS=[[/\bonce\b|\bone\b/i,1,''],[/\ba third\b/i,1,'/3'],[/\bhalf\b/i,50,'%']];
  function numsIn(seg){ const out=[]; const re=/\d+(?:\.\d+)?/g; let m;
    while((m=re.exec(seg))){ const a=m.index, z=a+m[0].length, pre=seg[a-1]||'', nxt=seg.slice(z);
      if(/[\w\/.]/.test(pre)||/^[\/]/.test(nxt)) continue;                        // 5/5, 1/3, part of a word
      let u=''; if(nxt[0]==='%'||/^ percentage points?\b/.test(nxt)) u='%'; else { const w=/^ (m|s)\b/.exec(nxt); if(w) u=w[1]; else if(/^[A-Za-z]/.test(nxt)) continue; }   // 3rd
      out.push({n:+m[0],u,at:a,end:z}); }
    return out; }
  function perRankText(text){ const s=String(text||''), out=[]; const re=/per rank/g; let m;
    while((m=re.exec(s))){ let lo=m.index, got=null, seg='';
      for(let tries=0;tries<2&&!got;tries++){ const pre=s.slice(0,lo);
        const cut=Math.max(pre.lastIndexOf('. '),pre.lastIndexOf('; '),pre.lastIndexOf(': '),pre.lastIndexOf('('),pre.lastIndexOf(')'),pre.lastIndexOf(', '),pre.lastIndexOf(' - '));
        seg=s.slice(cut+1,m.index); const ns=numsIn(seg);
        if(ns.length){ const last=ns[ns.length-1]; got=[last];
          const prev=ns[ns.length-2]; if(prev&&/^(%| m| s)? (more|less) .* and $/.test(seg.slice(prev.end,last.at))) got.unshift(prev); }
        else lo=cut;                                                     // "0.4 s after ..., per rank": the clause before
        if(lo<=0) break; }
      if(!got){ for(const [w,n,u] of PR_WORDS) if(w.test(seg)){ got=[{n,u}]; break; } }
      if(got) for(const g of got) out.push({n:g.n,u:g.u}); }
    return out; }
  /* the per-rank amounts of one talent ([] when its card gives none) */
  function perRank(hero,id){ const t=talent(hero,id); if(!t) return []; const fx=PR_FIX[hero+':'+id]; return fx?fx.map(x=>({n:x.n,u:x.u})):perRankText(t.text); }
  /* the total of each amount at rank k (0..max): k x per rank, rounded to 4 decimals so 0.1 x 3 reads 0.3 */
  const rankTotals=(hero,id,k)=>perRank(hero,id).map(p=>({n:Math.round(p.n*Math.max(0,k|0)*1e4)/1e4,u:p.u}));
  return Object.freeze({FIRST_LEVEL,MAX_POINTS,POINTS_PER_TIER,TIERS,COLS,has,pointsTotal,rankOf,spent,tierOpenAt,whyNot,canLearn,anyLearnable,learn,invalid,learned,talent,trees,perRankText,perRank,rankTotals});
});
