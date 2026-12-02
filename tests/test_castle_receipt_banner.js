'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync(process.argv[2]||'emberweave-heroes.html','utf8');
const a=html.indexOf('function marchReport('),b=html.indexOf('// ---- battle replay:',a);
assert(a>=0&&b>a);
const c=vm.createContext({G:{},LANG:{cur:'en'},iconize:s=>s,hudIcon:()=>'<img>',
  uiIcon:()=>'<img>',statusIcon:()=>'<img>',resIconHtml:()=>'<img>',
  RES:[['iron','','Emberite'],['crystal','','Voidglass'],['silver','','Starsilver'],['coal','','Cinderwood']],
  escapeHTML:s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),
  ewT:(k,v)=>c.dict[k]?.replace(/\{name\}/g,v?.name)||k,bannerMsg:s=>c.latest=s});
vm.runInContext(html.slice(a,b),c);
assert.equal(typeof c.castleVictoryBanner,'function','live receipt must not pass the war-mail prose to the flex banner');
const loot={gold:400,guildCoins:40,plunder:{iron:10000,crystal:7000,silver:3000,coal:80}};
const versions=JSON.parse(html.match(/const EW_LANG_V=(\{[^\r\n]+\});/)[1]);
const name='A-40-character-castle-LONG<img src=bad>';
let longest=['',0];
for(const code of Object.keys(versions)){
  c.LANG.cur=code;c.dict=JSON.parse(fs.readFileSync('lang/'+code+'.json','utf8'));
  if(c.dict['march.victory_at'].length>longest[1])longest=[code,c.dict['march.victory_at'].length];
  const notice=c.castleVictoryBanner(name,loot);
  assert.equal((notice.match(/class="castle-reward"/g)||[]).length,6,code);
  assert.equal((notice.match(/class="castle-receipt-title"/g)||[]).length,1,code);
  assert(notice.includes('&lt;img src=bad&gt;'));
  assert(!notice.includes('<img src=bad>'));
  c.marchReport('Full title','Full injuries and plunder mail stays here',notice);
  assert.equal(c.latest,notice);
  assert.equal(c.G.marchLog[0].body,'Full injuries and plunder mail stays here');
}
assert.match(html,/\.castle-receipt\{[^}]*max-width:min\(100%,540px\)/);
assert.match(html,/\.castle-receipt-title\s+span\{[^}]*text-overflow:ellipsis[^}]*white-space:nowrap/);
assert.match(html,/\.castle-receipt-rewards\{[^}]*flex-wrap:wrap/);
const dispatch=html.match(/marchReport\(title,mail\.body,r\.won\?castleVictoryBanner\(m\.tName,r\.loot\):undefined\)/);
assert(dispatch,'real castle result uses the compact banner without changing the mail');
console.log('Castle banner is one bounded card, one title, and no more than six reward chips in all 16 locales; longest title template '+longest[0]);

const bannerStart=html.indexOf('function bannerMsg('),bannerEnd=html.indexOf('// (matIcon deleted',bannerStart);
assert(bannerStart>=0&&bannerEnd>bannerStart);
const classes=new Set();
const banner={style:{},get firstElementChild(){return {classList:{contains:k=>k==='castle-receipt'&&this.innerHTML.startsWith('<div class="castle-receipt"')}};},
  classList:{contains:k=>classes.has(k),add:k=>classes.add(k),remove:k=>classes.delete(k)}};
let delay,hide;
const display=vm.createContext({window:{},document:{getElementById:()=>banner,body:{children:[]}},
  rewardLocked:()=>false,langMsg:s=>s,clearTimeout:()=>{},setTimeout:(fn,ms)=>{delay=ms;hide=fn;}});
vm.runInContext(html.slice(bannerStart,bannerEnd),display);
display.bannerMsg(c.castleVictoryBanner(name,loot));
assert.equal(delay,2800,'castle receipt needs a full readable hold');
assert(classes.has('show'));
hide();
assert(!classes.has('show'));
display.bannerMsg('Ordinary notice');
assert.equal(delay,1500,'other notifications keep their original timing');
assert.match(html,/#banner\.show:has\(> \.castle-receipt\)\{[^}]*animation:none/);
assert.match(html,/\.castle-receipt\{[^}]*border:1px solid #[a-f\d]{6}[^}]*background:linear-gradient\(180deg,#[a-f\d]{6},#[a-f\d]{6}\)/i);
console.log('Castle receipt stays opaque and readable for 2.8s; ordinary banners are unchanged.');
