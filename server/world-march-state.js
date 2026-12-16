'use strict';
const WORLD_MARCH_ROUTE=require('./world-march-route.js');
// Pure read projection: never prune records, settle battles, award resources or
// expose frozen combat snapshots. Pending results survive even after home time.
function summarize(user,now=Date.now()){
  if(!Number.isFinite(now))throw Error('Invalid server time');
  const marches=[];
  for(const [kind,records] of [['mine',user?.worldMineMarches],['city',user?.worldCityMarches]]){
    for(const m of Array.isArray(records)?records:[]){
      if(!m||typeof m.id!=='string'||!m.id||![m.depart,m.arriveAt,m.homeAt].every(Number.isFinite)
          ||m.depart>m.arriveAt||m.arriveAt>m.homeAt||m.depart>now)continue;
      if(m.resolved&&now>=m.homeAt)continue;
      const defend=kind==='city'&&(m.kind==='defend'||m.kind==='embassy');   /* v1510: an Embassy line is stationed like a Defend line */   // v1097: a Defend march has no result - it is stationed until recalled
      /* v1237 CITY GARRISON: a garrison line (kind 'garrison', or a won siege that stayed: m.station) is stationed in its site until
         recalled or sent home by a siege (both set m.recall) */
      const garrison=kind==='city'&&(m.kind==='garrison'||(m.kind==='siege'&&typeof m.station==='string'));
      const rally=kind==='city'&&m.kind==='rally';
      const resultPending=!m.resolved&&!defend&&!garrison&&!rally;
      const phase=now<m.arriveAt?(kind==='mine'?'travelling-or-gathering':'outbound'):
        defend&&!m.resolved?'stationed':garrison&&!m.recall?'stationed':resultPending?'awaiting-resolution':'returning';
      const item={id:m.id,kind,heroIds:Array.isArray(m.heroIds)?m.heroIds.filter(x=>typeof x==='string').slice(0,5):[],
        depart:m.depart,arriveAt:m.arriveAt,homeAt:m.homeAt,phase,resultPending,
        resolveReady:resultPending&&now>=m.arriveAt,homeReached:now>=m.homeAt,
        arriveInMs:Math.max(0,m.arriveAt-now),homeInMs:Math.max(0,m.homeAt-now)};
      item.route=WORLD_MARCH_ROUTE.project(m);
      if(kind==='mine'&&m.node){item.mineId=typeof m.node.id==='string'?m.node.id:null;
        item.resource=typeof m.node.res==='string'?m.node.res:null;
        item.level=Number.isInteger(m.node.level)?m.node.level:null; if(m.mineGone)item.mineGone=true; if(m.turned==='guild'||m.turned==='beaten'||m.turned==='lost')item.turned=m.turned;}   // v1536: turned back - the mine moved
      if(kind==='city')item.defId=typeof m.defId==='string'?m.defId:null;
      if(rally){item.rallyId=m.rallyId; if(!m.resolved&&item.route)item.stationed=true;}
      if(kind==='city'&&(m.kind==='siege'||m.kind==='garrison')&&typeof m.siteName==='string'&&m.siteName)item.siteName=m.siteName.slice(0,40);   // v1455 lockdown (Watch Tower "Target names"): a siege march names its site (a public map name)
      if(defend)item.defend=true;
      if(kind==='city'&&m.kind==='embassy'){item.embassy=true;item.bkind=m.bkind||'embassy';item.siteName=({technology:'Technology',bloodbanner:'Bloodbanner',infirmary:'Infirmary',quarry:'Quarry',storehouse:'Storehouse'})[m.bkind]||'Embassy';if(m.target&&Number.isFinite(m.target.x))item.target={x:m.target.x,y:m.target.y};}
      if(kind==='city'&&m.kind==='embattack'){item.embAttack=true;item.gid=typeof m.gid==='string'?m.gid:null;if(typeof m.gname==='string')item.siteName=m.gname.slice(0,40);}   /* v1513: an attack on a guild's Embassy */
      if(garrison){item.garrison=true;item.siteId=String(m.station||m.siteId||'');if(!m.recall)item.stationed=true;}
      marches.push(item);
    }
  }
  marches.sort((a,b)=>a.depart-b.depart||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
  return {serverNow:now,marches};
}
module.exports={summarize};
