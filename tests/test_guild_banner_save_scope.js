'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const page=fs.readFileSync(process.env.GUILD_BANNER_SOURCE||path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const requests=[], notices=[];
const button={disabled:false}, initial={id:'guild-1',banner:{color:0}}, banner={color:4};
const modal={ov:{isConnected:true},body:{contains:el=>el===button,querySelector:()=>button},
  close(){modal.ov.isConnected=false;}};
let renders=0,synced=0;
const ctx=vm.createContext({
  ACC:{token:'old'},GS:{guild:initial},_guildMembershipEpoch:0,state:'guild',s:modal,cur:banner,
  api(route,method,data){
    assert.equal(route,'/api/guild/banner');assert.equal(method,'POST');
    return new Promise((resolve,reject)=>requests.push({data,resolve,reject}));
  },
  bannerMsg:s=>notices.push(s),ewT:k=>k,langMsg:s=>s,escapeHTML:s=>s,
  renderGuild(){renders++;},syncLocalGuild(){synced++;}
});
const start=page.indexOf('async function saveGuildBanner(');
if(start>=0){
  vm.runInContext(page.slice(start,page.indexOf('function openGuildBanner(',start)),ctx);
  button.onclick=()=>ctx.saveGuildBanner(modal,button,banner);
}else{
  const old=page.match(/s\.body\.querySelector\('#gbSave'\)\.onclick=async\(\)=>\{[\s\S]*?\n  \};/);
  assert(old,'old Save handler exists'); vm.runInContext(old[0],ctx);
}
(async()=>{
  const lost=button.onclick();requests[0].resolve(null);await lost;
  assert(modal.ov.isConnected,'a lost reply must not claim success or close the editor');
  assert.match(notices.at(-1),/net.connection_lost/);assert(!button.disabled);
  const next=button.onclick();await button.onclick();
  assert.equal(requests.length,2,'only one save can be in flight');
  requests[1].reject(Error('offline'));await next;assert(!button.disabled);
  const refused=button.onclick();requests[2].resolve({error:'not authorized'});await refused;
  assert.match(notices.at(-1),/not authorized/);assert(modal.ov.isConnected);
  const stale=button.onclick();ctx.ACC.token='new';requests[3].resolve({guild:{...initial,banner:{color:8}}});await stale;
  assert.equal(ctx.GS.guild,initial);assert(!button.disabled);
  const replaced=button.onclick();ctx._guildMembershipEpoch++;requests[4].resolve({guild:{...initial,banner:{color:9}}});await replaced;
  assert.equal(ctx.GS.guild,initial);assert.equal(renders,0);
  const closed=button.onclick();modal.ov.isConnected=false;requests[5].resolve({guild:{...initial,banner:{color:9}}});await closed;
  assert.equal(ctx.GS.guild,initial);assert.equal(synced,0);
  modal.ov.isConnected=true;
  const success=button.onclick();
  assert.notEqual(requests[6].data.banner,banner);
  requests[6].resolve({guild:{...initial,banner:{color:4}}});await success;
  assert.equal(ctx.GS.guild.banner.color,4);assert.equal(renders,1);assert.equal(synced,1);
  assert.match(notices.at(-1),/guild.banner_set/);assert(!modal.ov.isConnected);assert(!button.disabled);
  console.log('Guild banner save waits for a valid reply and remains retryable under failure');
})().catch(e=>{console.error(e);process.exitCode=1;});
