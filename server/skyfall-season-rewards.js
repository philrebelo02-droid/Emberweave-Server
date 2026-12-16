'use strict';

const TERM_MS=14*86400000, TRACKS=Object.freeze(['atk','hp','ap','heal','armor','mr','crit','critres']);
/* v1546 (Phil 16 Dec 2026 ~13:00: "Good, remove the guild exp and arena coins"): the guild experience column (2100 / 1400 / 840 / 560 / 280
   guild points by place) is gone; every other column is unchanged. */
const PLACES=Object.freeze(Object.fromEntries(Object.entries({
  champion:[1050,7,7,34,3500,1,2,20],
  finalist:[700,5,5,25,2450,1,1,17],
  semi:[490,4,4,17,1750,0,1,14],
  quarter:[280,2,2,8,1050,0,0,10],
  round16:[140,1,1,4,560,0,0,7]
}).map(([place,[diamonds,resources,gold,scrolls,guildCoins,teleport,shields,academy]])=>
  [place,Object.freeze({diamonds,resources,gold,scrolls,guildCoins,teleport,shields,academy})])));

function rank(lines){
  const power=new Map();
  for(const l of lines){
    if(!l?.uid||!l.sent||!Number.isFinite(l.power)||l.power<0)continue;
    power.set(l.uid,(power.get(l.uid)||0)+l.power);
  }
  const sorted=[...power].map(([uid,power])=>({uid,power})).sort((a,b)=>b.power-a.power||(a.uid<b.uid?-1:a.uid>b.uid?1:0));
  const n=sorted.length, second=Math.floor(n*.10), third=Math.floor(n*.75);
  return sorted.map((x,i)=>({...x,rank:i+1,share:i===0?100:i<=second?90:i+1<=third?75:50}));
}
function reward(place,share){
  const b=Object.hasOwn(PLACES,place)?PLACES[place]:null;
  if(!b||![100,90,75,50].includes(share))return null;
  const nearest=n=>Math.floor((n*share+50)/100),up=n=>Math.ceil(n*share/100);
  return {diamonds:nearest(b.diamonds),resources:up(b.resources),gold:up(b.gold),scrolls:up(b.scrolls),
    guildCoins:nearest(b.guildCoins),teleport:nearest(b.teleport),shields:nearest(b.shields),academy:nearest(b.academy),title:place==='champion'};
}
function boost(season,bonus,at){return {season,bonus,at,expiresAt:at+TERM_MS};}
function active(row,now){
  return row&&Number.isFinite(row.at)&&Number.isFinite(row.expiresAt)&&row.at<=now&&now<row.expiresAt?
    Math.max(0,Math.min(20,row.bonus|0)):0;
}
function level(base,k,row,now){
  return Math.max(0,base|0)+(TRACKS.includes(k)?active(row,now):0);
}


function sentRows(side){
  const rows=new Map();
  for(const tile of side?.citadels||[]) for(const l of tile?.defenders||[]){
    if(typeof l?.memberId!=='string'||!Array.isArray(l.lineSnapshot)||!l.lineSnapshot.length||
      !Number.isFinite(l.power)||l.power<0)continue;
    rows.set(l.memberId+':'+(l.line|0),{uid:l.memberId,line:l.line|0,power:l.power,sent:1});
  }
  return [...rows.values()];
}
function sentFor(t,gid){
  const rows=new Map();
  for(const round of t.rounds||[]) for(const id of round.matchIds||[]){
    const m=t.matches?.[id];
    for(const l of m?.seasonSent?.[gid]||[])rows.set(l.uid+':'+l.line,l);
  }
  return [...rows.values()];
}
function placements(t){
  const out=[];
  for(const round of t?.rounds||[]) for(const id of round.matchIds||[]){
    const m=t.matches?.[id],winner=m?.winnerGuildId;
    if(m?.state!=='finished'||!m.aGuildId||!m.bGuildId||![m.aGuildId,m.bGuildId].includes(winner))continue;
    const endedAt=+m.seasonEndedAt||0;
    if(!endedAt)continue;
    const loser=winner===m.aGuildId?m.bGuildId:m.aGuildId;
    switch(round.name){
      case 'F': out.push({gid:winner,place:'champion',endedAt},{gid:loser,place:'finalist',endedAt}); break;
      case 'SF':out.push({gid:loser,place:'semi',endedAt});break;
      case 'QF':out.push({gid:loser,place:'quarter',endedAt});break;
      case 'R16':out.push({gid:loser,place:'round16',endedAt});break;
    }
  }
  return out;
}

module.exports={TERM_MS,TRACKS,PLACES,rank,reward,boost,active,level,sentRows,sentFor,placements};
