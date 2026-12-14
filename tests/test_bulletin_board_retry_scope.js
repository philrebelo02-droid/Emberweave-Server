'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=src.indexOf('async function bbFetch('),b=src.indexOf('async function renderRankings()',a);
assert(a>=0&&b>a);
let draws=0;const calls=[];
const c=vm.createContext({iwcGet:()=>null,iwcPut(){},   /* v1531: no rows kept on this device */
  ACC:{token:'a',id:1},state:'rankings',BB_IDS:['arena','power'],bbMode:0,bbLoad:1,bbData:{},
  api:path=>new Promise(resolve=>calls.push({path,resolve})),bbDraw(){draws++;}});
vm.runInContext(src.slice(a,b),c);
(async()=>{
  const failed=c.bbFetch(0);
  calls.shift().resolve(null);await failed;assert.equal(c.bbData.arena.error,true);
  const retry=c.bbFetch(0);assert.equal(calls.length,1,'selecting the same failed board must retry');
  const duplicate=c.bbFetch(0);assert.equal(calls.length,1);
  c.state='home';calls.shift().resolve({ok:true,rows:[{name:'A'}]});await retry;await duplicate;
  assert.equal(draws,2,'a read finishing after departure must not redraw');
  assert.equal(c.bbData.arena.rows[0].name,'A');
  c.state='rankings';c.bbMode=1;const old=c.bbFetch(1);c.ACC.id=2;
  calls.shift().resolve({ok:true,rows:[{name:'Old'}]});await old;
  assert.equal(draws,2);assert.equal(c.bbData.power,'loading');
  console.log('Bulletin Board retries failed tabs and ignores hidden or old-account redraws');
})().catch(e=>{console.error(e);process.exitCode=1;});
