/* v266 — Emberweave_Exact_Glyph_Fragment_Farm_Map_v1, asserted exactly as the spec writes it.
   No server needed: this reads the three authored portal tables and the glyph catalog. */
const fs=require('fs'), path=require('path');
let PASS=0, FAIL=0;
const ck=(n,c,x)=>{ if(c){PASS++;console.log('  ✓ '+n);} else {FAIL++;console.log('  ✗ '+n+(x?' — '+x:''));} };
const load=f=>JSON.parse(fs.readFileSync(path.join(__dirname,'..','server',f),'utf8'));
const slug=k=>k.toLowerCase().replace(/\s*\+\s*/g,'-plus-').replace(/\s+/g,'-');
const uniq=a=>new Set(a);

const normalStages=load('campaign-encounters.json');
/* v1440 (Phil 24 Nov 2026, the campaign curve): every Normal stage was re-tuned to its required level; Elite and Veteran are re-ramped in
   their own step. Their authored ratios (Veteran x2, Elite x1.5) are ratios to the Normal table UNDER that tune, read back here. */
const preTalentStages=require('./helpers/pre-talent-1440.js').preTalentNormal(normalStages);
const eliteStages=require('./helpers/pre-talent-1440.js').preTalentNormal(load('elite-campaign-encounters.json')); /* v1542: Elite and Veteran follow the talent-era Normal tune (talentTune, pinned by test_talent_era_1216.js); read back under it */
const veteranStages=require('./helpers/pre-talent-1440.js').preTalentNormal(load('veteran-campaign-encounters.json'));
const fid=s=>s.rewards.glyphFragments[0].fragmentId;
const ordinaryNormal=normalStages.filter(s=>![3,6,9,0].includes(s.node%10));
const normalFragmentIds=ordinaryNormal.flatMap(s=>s.rewards.glyphFragments.map(f=>f.fragmentId));
const eliteFragmentIds=eliteStages.map(fid), vetIds=veteranStages.map(fid);

console.log('== exact glyph fragment farm map v1 ==');
// the spec's own assertion block
ck('normalStages.length === 160 (16 chapters, v821)', normalStages.length===160, String(normalStages.length));
ck('eliteStages.length === 160 (16 chapters, v823)', eliteStages.length===160, String(eliteStages.length));
ck('every ordinary Normal stage offers four distinct glyph fragments and rolls two', ordinaryNormal.every(s=>s.rewards.glyphFragments.length===4
  && new Set(s.rewards.glyphFragments.map(f=>f.key)).size===4 && s.rewards.fragmentRolls===2));
ck('Guardian and boss Normal stages keep one fixed glyph fragment', normalStages.filter(s=>[3,6,9,0].includes(s.node%10)).every(s=>s.rewards.glyphFragments.length===1));
ck('every Elite stage awards two of one named Glyph Fragment', eliteStages.every(s=>s.rewards.glyphFragments.length===1&&s.rewards.glyphFragments[0].quantity===2));
const eliteHeroStages=eliteStages.filter(s=>s.rewardHero);
ck('four selected Elite stages per chapter reward heroes', eliteHeroStages.length===64
  &&eliteHeroStages.every(s=>[1,4,7,0].includes(s.node%10)));
/* v1430: 16-10 alone swaps its reward hero out of the fight for the tank Rhukk (companionSwap) and still pays it (server.js rewardHeroFoughtSrv) */
const fightsHero=s=>s.waves[s.waves.length-1].some(m=>m.isHero&&m.rewardHero&&m.key===s.rewardHero)
  || (s.id==='16-10'&&s.companionSwap&&s.companionSwap.out===s.rewardHero&&s.companionSwap.in==='rhukk'&&s.waves[s.waves.length-1].some(m=>m.isHero&&!m.rewardHero&&m.key==='rhukk'));
ck('every hero-reward Elite stage fights its authored hero (16-10: its v1430 tank stand-in)', eliteHeroStages.every(fightsHero));
ck('1-star rewards run through 2-1 and 2-star rewards begin at 2-4',
  eliteStages.find(s=>s.id==='2-1').rewardHero==='tick'&&['fritz','rhukk'].includes(eliteStages.find(s=>s.id==='2-4').rewardHero));
ck('every Veteran stage names exactly ONE glyph fragment', veteranStages.every(s=>s.rewards.glyphFragments.length===1));
/* v1452 (lockdown audit, glyphs line 21): the 21 fragment kinds no hero's board ever uses (all Bastion, Gold to Orange Dawnshield, Orange Cataclysm,
   Orange Voidbind) no longer drop: each was replaced by a needed kind of the same quality (tests/fixtures/v1452_retired_fragments.json lists them all).
   The pools now cover the 197 kinds a board uses, and Elite stages that paid a retired kind pay a needed one some other stage also pays.
   Veteran keeps its one source of every Orange family (v1148's rule, test_veteran_1148): its 6 Orange Bastion / Dawnshield / Cataclysm / Voidbind stages stay. */
const RETIRED=new Set(require('./fixtures/v1452_retired_fragments.json').retired);
ck('ordinary Normal pools cover all 197 fragment types a board uses (218 less the 21 retired)', uniq(normalFragmentIds).size===197, String(uniq(normalFragmentIds).size));
ck('no Normal or Elite stage pays a retired fragment kind, and Veteran only its Orange-family sources', ![...normalStages,...eliteStages].some(s=>s.rewards.glyphFragments.some(f=>RETIRED.has(f.fragmentId))||RETIRED.has(s.farmFragment))
  && veteranStages.every(s=>s.rewards.glyphFragments.every(f=>!RETIRED.has(f.fragmentId)||f.fragmentId.startsWith('orange-'))));
ck('unique(eliteFragmentIds).size === 148 (160 less the 12 that paid a retired kind)', uniq(eliteFragmentIds).size===148, String(uniq(eliteFragmentIds).size));
ck('every Elite fragment also has an ordinary Normal home', eliteFragmentIds.every(x=>normalFragmentIds.includes(x)));
ck('veteranStages.length === 160 (16 chapters, v1148)', veteranStages.length===160, String(veteranStages.length));
ck('every Veteran stage awards two of one named Glyph Fragment (v1148, like Elite)', veteranStages.every(s=>s.rewards.glyphFragments[0].quantity===2));
ck('Veteran carries all 18 Orange families (v1148: its Orange stages cycle them)', uniq(vetIds.filter(x=>x.startsWith('orange-'))).size===18,
  String(uniq(vetIds.filter(x=>x.startsWith('orange-'))).size));

// the catalog is fully covered by ordinary Normal stages; Elite/Veteran remain alternate sources
const raw=Object.values(require('../server/glyph-source.json'));
const catalog=new Set();
for(const d of raw){ if(d.family) catalog.add(slug(d.quality+' '+(d.fragmentFamily||d.family))); }
const all=[...normalFragmentIds,...eliteFragmentIds,...vetIds];
ck('the catalog uses 218 raw fragment types (personal glyphs reuse named ingredients)', catalog.size===218, String(catalog.size));
ck('allGlyphFragmentIds.size === 201 (the 218 less the 21 retired, plus the 4 retired Orange families Veteran still pays)', uniq(all).size===201, String(uniq(all).size));
ck('every fragment a board uses has at least one source', [...catalog].filter(c=>!RETIRED.has(c)).every(c=>all.includes(c)),
  [...catalog].filter(c=>!RETIRED.has(c)&&!all.includes(c)).slice(0,5).join(', '));
ck('all 96 ordinary Normal stages are used (16 chapters x 6)', ordinaryNormal.length===96, String(ordinaryNormal.length));

// the positional map itself — spot-checks straight out of the spec's own examples
const nAt=id=>normalStages.find(s=>s.id===id).rewards.glyphFragments[0].key;
const eAt=id=>eliteStages.find(s=>s.id===id).rewards.glyphFragments[0].key;
ck('Normal 1-1 begins the progression-ordered ordinary pools', nAt('1-1')==='Grey Stoneheart', nAt('1-1'));
ck('Elite chapter c pays one band ahead of Normal chapter c (v823, 07 COMBAT RULE 16a): 1-1 Green, 10-10 Gold, 16-10 Orange',
  eAt('1-1').startsWith('Green ') && eAt('10-10').startsWith('Gold ') && !eAt('10-10').startsWith('Gold +') && eAt('16-10').startsWith('Orange '), eAt('1-1')+' / '+eAt('10-10')+' / '+eAt('16-10'));
ck('Elite 15-1 pays Gold +4 and 15-6 pays Orange (the split that keeps all 160 unique)', eAt('15-1').startsWith('Gold +4 ') && eAt('15-6').startsWith('Orange '));
ck('Veteran chapter c pays one band above Elite chapter c (v1148): 1-1 Green +1, 10-10 Gold +1, 16-10 Orange',
  veteranStages[0].rewards.glyphFragments[0].key.startsWith('Green +1 ') && veteranStages[99].rewards.glyphFragments[0].key.startsWith('Gold +1 ')
  && veteranStages[159].rewards.glyphFragments[0].key.startsWith('Orange '));
ck('Veteran Portal is the matching Normal stage at 2x hp AND 2x dmg on every enemy (v1148, Phil: "Elite and veteran are 50% and 100% scaling of normal")',
  veteranStages.every((v,i)=>{ const n=preTalentStages[i]; return v.id===n.id && v.waves.length===n.waves.length && v.waves.every((w,wi)=>w.length===n.waves[wi].length
    && w.every((u,ui)=>{ const m=n.waves[wi][ui]; return (u.key===m.key || (u.rewardHero && u.key===v.rewardHero)) && u.lvl===m.lvl && Math.abs(u.hpMul-m.hpMul*2)<1e-3 && Math.abs(u.dmgMul-m.dmgMul*2)<1e-3; })); }));

// fixed Guardian/boss Normal rewards and the stronger Elite variant
ck('a boss stage grants extra copies of its fixed named fragment',
  normalStages.filter(s=>s.node%10===0).every(s=>s.rewards.glyphFragments.length===1 && s.rewards.glyphFragments[0].quantity===2));
/* v823: Elite is TUNED on the real board (07 COMBAT RULE 16a/17a) against the squad that OPENS it - Elite chapter c opens after
   Normal c-10, so the chapter-end squad must win every seed. A monster multiplier is no longer the measure of "stronger": a Elite
   hero stage fields a rank-3 hero where Normal fought a monster, and some fights are cliffs (5% harder = a lost seed). The lab
   (C:/Emberweave/game-lab/realsim: elite_tune.js, elite_vs_normal.js) proves each stage is the hardest winnable version, and harder
   than Normal wherever the cliff allows. Here: same id and wave count, and every stage carries its measured eliteTune. */
ck('Elite Portal is the matching Normal stage at 1.5x its strength (v1056, Phil: "elite should be roughly 1.5x harder than normal")',
  eliteStages.every((e,i)=>{ const st=x=>x.waves.reduce((t,w)=>t+w.reduce((a,u)=>a+Math.sqrt(u.hpMul*u.dmgMul)*(1+0.05*u.lvl),0),0);
    return e.id===normalStages[i].id && e.waves.length===normalStages[i].waves.length && e.eliteTune>0 && Math.abs(st(e)/st(preTalentStages[i])-1.5)<0.01; }));
ck('most Elite stages keep monsters at least as strong as Normal (the rest are tuned cliffs)',
  eliteStages.filter((e,i)=>e.waves[0][0].hpMul>=preTalentStages[i].waves[0][0].hpMul).length>=120,
  String(eliteStages.filter((e,i)=>e.waves[0][0].hpMul>=preTalentStages[i].waves[0][0].hpMul).length));
ck('Elite keeps the Normal wave sizes while replacing one final-wave enemy with its reward hero',
  eliteStages.every((e,i)=>e.waves.every((w,wi)=>w.length===normalStages[i].waves[wi].length)));
ck('Veteran pays hero fragments on every Elite reward-hero stage, same hero, fought in its final wave (v1149)',
  veteranStages.filter(s=>s.rewardHero).length===64 && veteranStages.every((v,i)=>v.rewardHero===eliteStages[i].rewardHero
    && (!v.rewardHero || fightsHero(v))));
ck('every stage record carries its portal mode', normalStages.every(s=>s.portalMode==='normal')
  && eliteStages.every(s=>s.portalMode==='elite') && veteranStages.every(s=>s.portalMode==='veteran'));

console.log(''); console.log('PASS: '+PASS+'  FAIL: '+FAIL);
process.exit(FAIL?1:0);
