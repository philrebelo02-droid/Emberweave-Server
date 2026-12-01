'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
function section(a,b){
  const start=html.indexOf(a),end=html.indexOf(b,start);
  assert(start>=0&&end>start,a);
  return html.slice(start,end);
}
const pending=[],shown=[],renders=[],cityRefresh=[],at=Date.now(),disband={};
let showWorld=true,confirm,failLeave=false,confirmed=false;
const ctx={
  ACC:{id:'me',token:'session'},GS:{guild:{id:'guild-a',name:'A',youLeader:true}},G:{guild:{id:'guild-a'}},
  REAL_CITIES:[{ally:true}],_rcMyGuild:'guild-a',_rcFetchedAt:at,_guildMembershipEpoch:0,_guildFetching:false,
  _siegeState:{sites:{old:{name:'Old'}},at:0},_siegeLoading:null,Date,
  online:()=>true,ewT:k=>k,t:k=>k,escapeHTML:v=>v,langMsg:v=>v,
  gameConfirm(_,callback){confirm=callback;},bannerMsg(){},
  state:'world',guildTab:'manage',renderGuild(){renders.push('guild');},grCan:()=>false,guildBannerSVG:()=>'',modalShell:()=>({close(){},body:{querySelector:()=>disband}}),
  drawSiegeHolders(){renders.push(Object.keys(ctx._siegeState.sites));},
  fetchRealCities(force){cityRefresh.push(force); return Promise.resolve([]);},
  document:{getElementById:id=>id==='siegePanel'?{_refreshSiege:()=>shown.push(ctx.siegeViewerGuild())}:id==='wzone'&&showWorld?{}:null},
  api(url){
    if(url==='/api/guild/leave') return Promise.resolve(failLeave?null:{ok:true});
    if(url==='/api/guild/disband') return Promise.resolve({ok:confirmed});
    return new Promise(resolve=>pending.push({url,resolve}));
  }
};
vm.createContext(ctx);
vm.runInContext(section('function siegeRefresh(){','function siegePointAt(')+
  section('function syncLocalGuild(){','async function guildRefresh(')+
  section('function guildExitConfirmed(){','function guildMemberMenu(')+
  section('function openGuildManage(){','/* v769 (Phil:'),ctx);
(async()=>{
  assert.equal(ctx.siegeViewerGuild(),'guild-a','city cache only supplies membership before siege state is loaded');
  ctx._siegeState.at=at;
  assert.equal(ctx.siegeViewerGuild(),null,'authoritative empty membership beats the old city cache');
  ctx._siegeState.myGuildId='guild-a';
  const oldSiege=ctx.siegeRefresh(), oldGuild=ctx.guildFetch();
  assert.deepEqual(pending.map(r=>r.url),['/api/world/sieges','/api/guild/mine']);
  ctx.doGuildLeave(); await confirm();
  assert.equal(ctx.GS.guild,null); assert.equal(ctx.G.guild,null);
  assert.equal(ctx._rcMyGuild,null); assert.equal(ctx._rcFetchedAt,0); assert.equal(ctx.REAL_CITIES[0].ally,false);
  assert.deepEqual(shown,[null]); assert.deepEqual(cityRefresh,[true]);
  assert.equal(pending[2].url,'/api/world/sieges','leave starts a fresh request even if old siege data is in flight');
  pending[0].resolve({ok:true,myGuildId:'guild-a',sites:{stale:{}}});
  pending[1].resolve({guild:{id:'guild-a',name:'A'}});
  await Promise.all([oldSiege,oldGuild]);
  assert.equal(ctx.GS.guild,null,'an old guild request cannot restore exited membership');
  assert.deepEqual(renders,[],'old siege snapshot cannot repaint badges');
  const fresh=ctx.siegeRefresh();
  pending[2].resolve({ok:true,myGuildId:null,sites:{remaining:{}}});
  await fresh; await Promise.resolve();
  assert.deepEqual(renders,[['remaining']]); assert.deepEqual(shown,[null,null]);
  ctx.GS.guild={id:'guild-b',name:'B',youLeader:true}; ctx._rcMyGuild='guild-b';
  failLeave=true; ctx.doGuildLeave(); await confirm();
  assert.equal(ctx.GS.guild.id,'guild-b','a missing leave acknowledgement does not change membership');
  showWorld=false; ctx.openGuildManage(); disband.onclick(); await confirm();
  assert.equal(ctx.GS.guild.id,'guild-b','uncleared disband response is not treated as a success');
  confirmed=true; disband.onclick(); await confirm();
  assert.equal(ctx.GS.guild,null); assert.equal(ctx._rcMyGuild,null);
  assert.equal(pending[3].url,'/api/world/sieges','disband uses the same refresh path even off the map');
  pending[3].resolve({ok:true,sites:{},myGuildId:null}); await ctx.siegeRefresh();
  assert.match(html,/guildId:siegeViewerGuild\(\)/,'city panel consumes authoritative membership');
  assert.match(html,/ACC\.token!==token\|\|guildEpoch!==_guildMembershipEpoch\) return REAL_CITIES/,'pre-exit castle requests cannot restore the old viewer guild');
  console.log('Guild leave and disband refresh map badges and city panel without stale membership');
})().catch(error=>{console.error(error);process.exitCode=1;});
