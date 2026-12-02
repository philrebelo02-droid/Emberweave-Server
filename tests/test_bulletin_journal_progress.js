'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('function bbProgress()'),b=html.indexOf('function bbJournalAmount(',a);
assert(a>=0&&b>a);
const c=vm.createContext({HERO_KEYS:[],G:{campaignCleared:40,dungeonBest:20},
  LED:{st:{portals:{elite:{cleared:49},veteran:{cleared:82}},journalAdventure:{bonus:3,wellNormal:0,wellHard:1}}},
  playerLevel:()=>32});
vm.runInContext(html.slice(a,b),c);
const got=c.bbProgress();
assert.equal(got['Elite Campaign'],4);
assert.equal(got['Veteran Campaign'],8);
assert.equal(got['Campaign Bonus Stages'],3);
assert.equal(got['Starless Well Normal'],0,'confirmed zero is progress, not missing history');
assert.equal(got['Starless Well Hard'],1);
assert.equal(got['Training and Drill'],undefined);
c.LED.st={};
assert.equal(c.bbProgress()['Starless Well Normal'],undefined,'an older ledger does not prove a zero');
console.log('Bulletin Board journal shows five verified adventure histories and leaves untracked history unavailable');
