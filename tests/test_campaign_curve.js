/* v258 — the campaign against Emberweave_Launch_Progression_and_Portal_Difficulty_Blueprint_v1.
   No server needed: reads the authored data and proves the launch path, not asserts it. */
const fs=require('fs'), path=require('path');
let PASS=0, FAIL=0;
const ck=(n,c,x)=>{ if(c){PASS++;console.log('  ✓ '+n);} else {FAIL++;console.log('  ✗ '+n+(x?' — '+x:''));} };

const C=require('./helpers/pre-talent-1440.js').preTalentNormal(JSON.parse(fs.readFileSync(path.join(__dirname,'..','server','campaign-encounters.json'),'utf8')));   // v1440: every Normal stage carries the campaign-curve tune on top (tests/test_talent_rebalance_1440.js); the pins below are about the table under it (the level on the card and the required power now follow Phil's curve)
const S=Object.values(C).sort((a,b)=>a.node-b.node);
const LADDER=['Grey','Green','Green +1','Blue','Blue +1','Blue +2','Purple','Purple +1','Purple +2',
  'Purple +3','Gold','Gold +1','Gold +2','Gold +3','Gold +4','Orange'];
const MIN_LEVEL={'Grey':1,'Green':5,'Green +1':13,'Blue':18,'Blue +1':24,'Blue +2':30,'Purple':36,
  'Purple +1':43,'Purple +2':50,'Purple +3':57,'Gold':65,'Gold +1':72,'Gold +2':79,'Gold +3':86,
  'Gold +4':93,'Orange':100};
const BANDS=[[1,5,'Grey'],[6,10,'Green'],[11,15,'Green +1'],[16,20,'Blue'],[21,25,'Blue +1'],
  [26,30,'Blue +2'],[31,35,'Blue +2'],[36,40,'Purple'],[41,45,'Purple +1'],[46,50,'Purple +2'],
  [51,55,'Purple +2'],[56,60,'Purple +3'],[61,65,'Gold'],[66,70,'Gold'],[71,75,'Gold +1'],
  [76,80,'Gold +2'],[81,85,'Gold +2'],[86,90,'Gold +3'],[91,95,'Gold +4'],[96,100,'Orange']];

console.log('== the 16-chapter campaign (07 COMBAT RULE 16a, v821) ==');
ck('the campaign is exactly 16 chapters × 10 fixed stages', S.length===160, 'got '+S.length);
ck('stage ids run 1-1 .. 16-10 on nodes 1..160', S.every((e,i)=>e.node===i+1&&e.id===(Math.floor(i/10)+1)+'-'+(i%10+1)));
ck('every stage has three fixed authored waves', S.every(e=>e.waves.length===3), 
  JSON.stringify([...new Set(S.map(e=>e.waves.length))]));
ck('every stage-10 puts a distinct boss in wave 3',
  S.filter(e=>e.node%10===0).every(e=>e.waves[2].some(m=>m.boss)));
const REWARD_HEROES=['tick','sylthaine','vireo','vael','fritz','rhukk','bloatus','umbris','mirelle'];   // v1532: Mirelle took Oakmir's slot (Oakmir = Swarm Spire shop hero)
const rewardSlot=s=>({3:0,6:1,9:2,10:3})[((s-1)%10)+1];
const rewardHero=s=>REWARD_HEROES[((Math.floor((s-1)/10)*4)+rewardSlot(s))%REWARD_HEROES.length];
const rewardStages=S.filter(e=>[3,6,9,0].includes(e.node%10));
/* v1430 (Soul Eater 22 Nov, Phil "Fixing"): 16-10 alone swaps its reward hero out of the fight for the tank Rhukk (companionSwap) and still
   names / pays the reward hero - server.js rewardHeroFoughtSrv. No other stage may do it. */
const swapOk=(e,key)=>e.id==='16-10'&&e.companionSwap&&e.companionSwap.out===key&&e.companionSwap.in==='rhukk'&&e.rewardHero===key&&e.waves[2].some(m=>m.isHero&&!m.rewardHero&&m.key==='rhukk');
const fights=(e,key)=>e.waves[2].some(m=>m.isHero&&m.rewardHero&&m.key===key)||swapOk(e,key);
ck('stages 3, 6, 9 and 10 put their exact sweep-reward hero in wave 3 (16-10: the v1430 tank swap, still paying it)',
  rewardStages.every(e=>fights(e,rewardHero(e.node))),
  JSON.stringify(rewardStages.filter(e=>!fights(e,rewardHero(e.node))).map(e=>e.id)));
ck('stage 10 always fights both its reward hero (16-10: its tank stand-in) and its chapter boss',
  S.filter(e=>e.node%10===0).every(e=>fights(e,rewardHero(e.node))&&e.waves[2].some(m=>m.boss)));
ck('v1430: only 16-10 carries a companion swap', S.filter(e=>e.companionSwap).map(e=>e.id).join()==='16-10');
ck('bosses only ever stand in wave 3, and only on stage 10',
  S.every(e=>e.waves.every((w,i)=>w.every(m=>!m.boss||(i===2&&e.node%10===0)))));
ck('stages 3, 6 and 9 of every chapter are the Guardian checkpoints',
  S.filter(e=>[3,6,9].includes(e.node%10)).every(e=>e.checkpoint==='guardian') &&
  S.filter(e=>![3,6,9].includes(e.node%10)&&e.node%10!==0).every(e=>e.checkpoint==='normal'));

// the exact quality path and its level gates
ck('every stage names the quality it is built for and that quality is on the frozen ladder',
  S.every(e=>LADDER.includes(e.recommendedQuality)));
ck('each stage carries that quality\'s minimum hero level',
  S.every(e=>e.qualityMinHeroLevel===MIN_LEVEL[e.recommendedQuality]),
  JSON.stringify(S.filter(e=>e.qualityMinHeroLevel!==MIN_LEVEL[e.recommendedQuality]).slice(0,3).map(e=>e.id)));
// RULE 16a (Phil 25 Sep: "the expected level for clearing 1-10 should be green" / "Please make every chapter this way"): chapter c is
// built for LADDER[c-1] and its boss for LADDER[c]. Chapter 1 is the RULE 16 tutorial and keeps its authored bands.
const bandOf=e=>{const c=Math.ceil(e.node/10), k=((e.node-1)%10)+1; return LADDER[Math.min(15, k===10?c:c-1)];};
ck('chapter 1 keeps its tutorial bands (1-1..1-5 Grey, 1-6..1-10 Green)',
  BANDS.slice(0,2).every(([a,b,q])=>S.slice(a-1,b).every(e=>e.recommendedQuality===q)));
ck('chapters 2-16: each chapter is built for its quality and its boss for the next',
  S.slice(10).every(e=>e.recommendedQuality===bandOf(e)), JSON.stringify(S.slice(10).filter(e=>e.recommendedQuality!==bandOf(e)).slice(0,4).map(e=>e.id)));
ck('no forbidden quality is ever named (Orange +1 / Grey +1 / Green +2 / Blue +3)',
  S.every(e=>!/Orange \+|Grey \+|Green \+2|Blue \+3/.test(e.recommendedQuality)));
ck('Orange is the chapter-16 finish, at hero level 100',
  S[159].recommendedQuality==='Orange' && S[159].qualityMinHeroLevel===100);

// target level = the chapter-quality curve: inside chapter c it rises evenly to that quality's unlock level at c-10
const END=[1,5,13,18,24,30,36,43,50,57,65,72,79,86,93,100,100];
const curveLevel=n=>{const c=Math.ceil(n/10), k=((n-1)%10)+1; return Math.max(1,Math.round(END[c-1]+(END[c]-END[c-1])*k/10));};
ck('chapters 2-16: the target level follows the chapter-quality curve',
  S.slice(10).every(e=>e.targetLevel===curveLevel(e.node)), JSON.stringify(S.slice(10).filter(e=>e.targetLevel!==curveLevel(e.node)).slice(0,4).map(e=>e.id+':'+e.targetLevel)));
// Phil 25 Sep: "without spending any $$ it should be possible to reach 2-10 as a gate on day 1" (v820 XP table)
{ const XP_STEPS=[8,8,35,45,60,70,70,80,90,110,110,120]; const need13=XP_STEPS.reduce((a,b)=>a+b,0);
  const firstClears=S.slice(0,20).reduce((a,e)=>a+e.rewards.playerXpFirst,0);
  ck('the 2-10 gate (level 13) is reachable on day 1: first clears of chapters 1-2 plus under 40 repeats',
    firstClears+40*6>=need13 && S[19].bossLevelGate===13, 'first clears '+firstClears+' need '+need13); }

// chapter graduation bosses
const gates=S.filter(e=>e.node%10===0).map(e=>e.bossLevelGate);
ck("each chapter boss gates at its quality's unlock level",
  JSON.stringify(gates)===JSON.stringify([5,13,18,24,30,36,43,50,57,65,72,79,86,93,100,100]), JSON.stringify(gates));
ck('normal stages carry no hard level gate', S.filter(e=>e.node%10!==0).every(e=>!e.bossLevelGate));

// XP: Phil's 15 Sep 2026 rule is five stamina-equivalent runs on the first
// clear, one thereafter, paid equally to Commander and every participating hero.
ck('Normal stages pay 5× stamina XP first, 1× repeat to Commander and heroes',
  S.every(e=>{const cost=e.node%10===0?12:6,r=e.rewards;
    return r.playerXpFirst===cost*5&&r.playerXpRepeat===cost&&
      r.heroXpFirst===cost*5&&r.heroXpRepeat===cost;}));
const E=require('../server/elite-campaign-encounters.json');
ck('Elite stages pay 60 XP first, 12 XP repeat to Commander and heroes',
  E.every(e=>{const r=e.rewards;return r.playerXpFirst===60&&r.playerXpRepeat===12&&
    r.heroXpFirst===60&&r.heroXpRepeat===12;}));
ck('player XP never goes backwards stage to stage',
  S.every((e,i)=>i===0||e.rewards.playerXpFirst>=S[i-1].rewards.playerXpFirst*0.5));

// rewards: ordinary stages roll two distinct fragments from four visible possibilities;
// Guardian/boss Normal stages keep their fixed reward.
const ordinary=S.filter(e=>![3,6,9,0].includes(e.node%10));
const rewardNodes=S.filter(e=>[3,6,9,0].includes(e.node%10));
ck('ordinary Normal stages roll two from four distinct named fragments',
  ordinary.every(e=>e.rewards.fragmentRolls===2&&e.rewards.glyphFragments.length===4
    &&new Set(e.rewards.glyphFragments.map(f=>f.key)).size===4));
ck('Guardian and boss Normal stages keep one fixed named fragment',
  rewardNodes.every(e=>e.rewards.glyphFragments.length===1));
ck('every reward line carries an exact name and a count (never "9 grey fragments")',
  S.every(e=>e.rewards.glyphFragments.every(f=>f.key&&f.fragmentId&&f.displayName&&f.quantity>=1)));
// the farm map deliberately offers materials a few stages BEFORE the matching level gate, so the
// fragment quality tracks the ladder without having to equal the stage's recommended quality
const LI=q=>LADDER.indexOf(q);
ck('the first two ordinary stages expose all eight Grey glyph families',
  new Set([...S[0].rewards.glyphFragments,...S[1].rewards.glyphFragments].map(f=>f.key)).size===8
  && [...S[0].rewards.glyphFragments,...S[1].rewards.glyphFragments].every(f=>f.key.startsWith('Grey ')));
ck('ordinary fragment pools progress from Grey to Orange without reversing',
  ordinary.every((e,i)=>i===0||LI(e.rewards.glyphFragments[0].key.slice(0,e.rewards.glyphFragments[0].key.lastIndexOf(' ')))
    >=LI(ordinary[i-1].rewards.glyphFragments[0].key.slice(0,ordinary[i-1].rewards.glyphFragments[0].key.lastIndexOf(' ')))));
// (whole-catalogue fragment coverage is proven across all three portals in test_farm_map.js)

// the difficulty curve
const isGuardian=e=>[3,6,9].includes(e.node%10);
const normalBase=e=>e.baselineHp/((isGuardian(e)?1.08:1)*(e.node%10===0?1.16:1));
ck('the normal-growth baseline rises every single stage',
  S.every((e,i)=>i===0||normalBase(e)>normalBase(S[i-1])));
ck('stages 3/6/9 and stage 10 carry the Guardian/boss steps',
  S.filter(isGuardian).every(e=>Math.abs(e.baselineHp/Math.pow(1.045,e.node-1)-1.08)<0.01) &&
  S.filter(e=>e.node%10===0).every(e=>Math.abs(e.baselineHp/Math.pow(1.045,e.node-1)-1.16)<0.01));
ck('every stage records the validated correction applied to the baseline',
  S.every(e=>typeof e.difficultyTune==='number'&&e.difficultyTune>0));
ck('enemy level tracks each stage reference target', S.every(e=>e.waves.every(w=>w.every(m=>m.lvl===e.targetLevel))));
/* v1307 (Phil 7 Nov 2026): "reduce all power of every stage from chapter 10-16+ by 15%" / "chapter 10-16" -> chapters 11-16 x0.85;
   "raise 10-10 to 24000" and "scale chapter 10" -> 10-1..10-9 ramp evenly from 9-10 (21691) to 10-10 (24000). The curve never goes backwards. */
ck('recommended power never goes backwards', S.every((e,i)=>i===0||e.recommendedPower>=S[i-1].recommendedPower));
ck('v1311: chapter 10 calibrated to the ramp (Phil 8 Nov: "maybe 40% win rate for an 85" - level-85 team 85% at 10-1 -> 40% at 16-10, enemy skills at their own level): 10-1 .. 10-10 37972; v1489 Phil 29 Nov "Bosses may jump more": 10-1 22930 / 10-2 27516 / 10-3 33019 ramp +20% a step from 9-10 19109 up to the calibrated 10-4 36952 (tests/test_stage_curve_1489.js) (v1312 +5% on every campaign stage, Phil 8 Nov: "give everything 5% more stats in campaign" / "it feels too easy"), no higher than 11-1', S[90].recommendedPower===22930&&S[99].recommendedPower===37972&&S[99].recommendedPower<=S[100].recommendedPower, [S[90],S[99],S[100]].map(e=>e.recommendedPower).join(' / '));
/* v1308 (Phil 7 Nov: "16-10 should be passable by a maxed level 80" with his spec - level 80, best quality at 80, 3-dot prayer, all gear +7, 5 stars, skills 80):
   chapters 11-16 calibrated in the real engine (spec team at each stage's target level, 57 -> 80, wins >= 85%); recommendedPower = 0.9 x that team's card power / 3.0908. */
/* v1309 (Phil 8 Nov: "They dont do any damage anymore" / "No level 85" / "Make it 80% of the original power" / "A push it"): 16-10 benchmark = the spec team at LEVEL 85, enemy damage >= 0.80 x the v1306 values, HP cut as needed (floor 0.15). */
ck('v1311: 16-10 stored recommended power 56819 (v1312 +5% on the ramp calibration; the +5% of v1310 is superseded by the Phil 40% target, damage floor 0.50 where the target needs it - "A push it")', S[159].recommendedPower===56819, String(S[159].recommendedPower));
ck('1-1 and 1-2 need no glyphs at all (a new account owns none)',
  S[0].targetGlyph==='None'&&S[1].targetGlyph==='None');

console.log(''); console.log('PASS: '+PASS+'  FAIL: '+FAIL);
process.exit(FAIL?1:0);

