/* v1216 talent-era rebalance (Phil 16 Dec 2026: "Need a seriously rebalance of the campaign and vault since we added talents";
   spec: Archive Open Projects/TALENT ERA BALANCE 24NOV2026/02 - PHILS CAMPAIGN CURVE (the spec), approved 24 Nov; report:
   Open Projects/TALENT ERA REBALANCE 16DEC2026/). The 160 NORMAL campaign stages and the 100 Vault floors only.
   Every stage / floor keeps its v1539 (bc1f4172d) enemies and is scaled by its own measured d with the v1414 rule:
   hpMul x d, dmgMul x d^e (e 0.7 unless the fixture gives its own), 4 decimals (campaign difficultyTune x d too).
   d is MEASURED (tests/fixtures/talent_era_1216.json): ten line-ups each field a team at 85% of the card power of a fully
   built account of the stage's REQUIRED LEVEL (5 stars, every talent point, every glyph tier, the items the level can own at
   Temper 30, Temple and Academy as far as the level goes), and d is where they win about 30% of their fights on average.
   Campaign required level = the approved boss table (1-10 = 9 ... 16-10 = 86) and the in-chapter shape; chapter 1 measures a
   NEW account (native stars, no gear, no talents) on the two line-ups it fields. Vault required level = floor 1 = 10 ... floor
   100 = 86 (Kimi's P1b table, the boss floor a step up).
   Campaign: recommendedPower (the stage card, stored / CAMP_POWER_SCALE) = the fixture's card number (85% power, with the v1489
   rule: no Normal card rises more than 20% over the one before it, bosses excepted); targetLevel = the required level.
   Every stage records talentTune {v:'v1216', d, e, level, recBefore, levelBefore, tuneBefore, pre} - pre = the v1539 multipliers of
   every enemy ("hp:dmg" a unit, one string a wave), so the teaching Bonus 1-3 (server/bonus-stages.js preTalentWaves)
   and the older pins (tests/helpers/pre-talent-1440.js) keep reading the table under the tune exactly.
   Vault: recommendedPower = the median line-up's card power of a fully built account of the floor's level (the unit it had),
   recommendedPowerGate = the same squad priced talent-less (the under-power review's unit), tunedFor = the new measurement.
   Elite follows the new Normal (Phil's standing rule, BP 01: "elite should be roughly 1.5x harder than normal and veteran 2.0 times";
   re-derive both after any Normal change): every Elite stage gets the SAME scale as its Normal stage (hpMul x d, dmgMul x d^e) and
   recommendedPower = round(1.5 x the new Normal recommendedPower); it records talentTune {v, d, e, recBefore, pre} like Normal so the
   older pins read its table back. Its line-ups, levels, bosses and rewards stay. Veteran the same way, recommendedPower = 2 x the new Normal (exactly 2x,
   the author_veteran_1148.js rule). A plain re-run of author_veteran_1148.js would also drop the later v1457 fragmentKinds and the
   v1489 1-1 intro hero slot, so its numbers are applied to the live Veteran table here instead (same result for hpMul/dmgMul/power).
   The Bonus stages follow the new Normal in server/bonus-stages.js (card = new x-10 x 1.35, lanes from the new table).
   Not touched: Province, rewards, monsters, monster levels, boss rules.
   Idempotent: always starts from git show <fixture base>. Usage: node tools/authoring/talent_era_1216.js [--check] */
'use strict';
const fs=require('fs'), path=require('path'), cp=require('child_process');
const ROOT=path.join(__dirname,'..','..');
const EFILE=path.join(ROOT,'server','elite-campaign-encounters.json'), VTFILE=path.join(ROOT,'server','veteran-campaign-encounters.json');
const CFILE=path.join(ROOT,'server','campaign-encounters.json'), VFILE=path.join(ROOT,'server','vault-encounters.json');
const FX=JSON.parse(fs.readFileSync(path.join(ROOT,'tests','fixtures','talent_era_1216.json'),'utf8'));
const CAMP_POWER_SCALE=3.0908*1.096;   // = server.js /api/campaign/stage
const expOf=t=>(t.e!=null?t.e:FX.dmgExp);
const r4=x=>+x.toFixed(4);
function scaleWaves(waves,d,e){ return d===1?waves:waves.map(w=>w.map(m=>Object.assign({},m,{hpMul:r4(m.hpMul*d), dmgMul:r4(m.dmgMul*Math.pow(d,e))}))); }
function buildCampaign(base){
  return base.map(st=>{ const t=FX.campaign[st.id]; if(!t) throw new Error('talent_era_1216: no tune for '+st.id); const d=t.d, e=expOf(t), o={};
    for(const k of Object.keys(st)){
      if(k==='waves') o.waves=scaleWaves(st.waves,d,e);
      else if(k==='recommendedPower') o.recommendedPower=Math.round(t.card/CAMP_POWER_SCALE);
      else if(k==='difficultyTune') o.difficultyTune=d===1?st.difficultyTune:r4(st.difficultyTune*d);
      else if(k==='targetLevel') o.targetLevel=Math.max(1,Math.round(t.level));
      else o[k]=st[k]; }
    o.talentTune={v:'v1216', d, e, level:t.level, recBefore:st.recommendedPower, levelBefore:st.targetLevel};
    if(d!==1){ if('difficultyTune' in st) o.talentTune.tuneBefore=st.difficultyTune; o.talentTune.pre=st.waves.map(w=>w.map(m=>m.hpMul+':'+m.dmgMul).join(' ')); }
    return o; });
}
function buildElite(baseE,newN,mul){ mul=mul||1.5;
  const byId=Object.fromEntries(newN.map(n=>[n.id,n]));
  return baseE.map(st=>{ const t=FX.campaign[st.id], n=byId[st.id]; if(!t||!n) throw new Error('talent_era_1216: no Normal tune for Elite '+st.id); const d=t.d, e=expOf(t);
    if(d===1) return st; const o={};
    for(const k of Object.keys(st)){
      if(k==='waves') o.waves=scaleWaves(st.waves,d,e);
      else if(k==='recommendedPower') o.recommendedPower=Math.round(mul*n.recommendedPower);
      else o[k]=st[k]; }
    o.talentTune={v:'v1216', d, e, recBefore:st.recommendedPower, pre:st.waves.map(w=>w.map(m=>m.hpMul+':'+m.dmgMul).join(' '))};
    return o; });
}
function buildVault(base){
  const floors=base.floors.map(fl=>{ const t=FX.vault[fl.floor]; if(!t) throw new Error('talent_era_1216: no tune for Vault floor '+fl.floor); const d=t.d, e=expOf(t), o={};
    for(const k of Object.keys(fl)){
      if(k==='waves') o.waves=scaleWaves(fl.waves,d,e);
      else if(k==='recommendedPower') o.recommendedPower=t.recommendedPower;
      else if(k==='recommendedPowerGate') o.recommendedPowerGate=t.gate;
      else if(k==='tunedFor') o.tunedFor={level:t.level,target:FX.target,model:'talent-era-1216',wr85:t.win85,wr100:t.win100,avgSec:t.seconds,d,e,before:fl.tunedFor};
      else o[k]=fl[k]; }
    if(!('recommendedPowerGate' in o)) o.recommendedPowerGate=t.gate;
    return o; });
  return Object.assign({},base,{floors});
}
const fmtC=x=>JSON.stringify(x,null,2).replace(/\n/g,'\r\n');   // campaign: 2 spaces, CRLF, no final newline
const fmtV=x=>JSON.stringify(x,null,1).replace(/\n/g,'\r\n');   // vault: 1 space, CRLF, no final newline
module.exports={buildCampaign, buildElite, buildVault, FX, CAMP_POWER_SCALE, scaleWaves};
if(require.main===module){
  const show=f=>JSON.parse(cp.execSync('git show '+FX.base+':server/'+f,{cwd:ROOT,maxBuffer:64<<20}).toString());
  const camp=buildCampaign(show('campaign-encounters.json')), c=fmtC(camp), v=fmtV(buildVault(show('vault-encounters.json'))), el=fmtV(buildElite(show('elite-campaign-encounters.json'),camp)), vt=fmtV(buildElite(show('veteran-campaign-encounters.json'),camp,2));
  if(process.argv.includes('--check')){ const n=s=>s.replace(/\r\n/g,'\n'); const a=n(fs.readFileSync(CFILE,'utf8'))===n(c), b=n(fs.readFileSync(VFILE,'utf8'))===n(v)&&n(fs.readFileSync(EFILE,'utf8'))===n(el)&&n(fs.readFileSync(VTFILE,'utf8'))===n(vt);
    console.log('campaign-encounters.json '+(a?'matches':'DIFFERS from')+' the fixture; vault + elite + veteran '+(b?'match':'DIFFER from')+' the fixture'); process.exit(a&&b?0:1); }
  fs.writeFileSync(CFILE,c); fs.writeFileSync(VFILE,v); fs.writeFileSync(EFILE,el); fs.writeFileSync(VTFILE,vt);
  console.log('campaign: '+Object.values(FX.campaign).filter(t=>t.d!==1).length+' of 160 Normal stages scaled; Vault: '+Object.values(FX.vault).filter(t=>t.d!==1).length+' of 100 floors scaled; Elite (x1.5) and Veteran (x2) follow Normal');
}
