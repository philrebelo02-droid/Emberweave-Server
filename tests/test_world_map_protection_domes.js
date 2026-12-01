'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const page=read('emberweave-heroes.html'),server=read('server.js');
const cut=(source,a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i,a);return source.slice(i,j);};
let now=1e12, pending, clear=0;
const make=()=>{
  const el={children:[],dataset:{},style:{},attrs:{},isConnected:true,
    setAttribute(k,v){this.attrs[k]=v;},appendChild(c){c.parentElement=this;this.children.push(c);},
    remove(){const p=this.parentElement;if(p)p.children=p.children.filter(e=>e!==this);this.isConnected=false;},
    querySelectorAll(sel){
      assert.equal(sel,'.wmPeaceDome');
      return this.children.flatMap(c=>(c.className||'').split(' ').includes('wmPeaceDome')?[c]:c.querySelectorAll(sel));
    },
    querySelector(sel){return this.querySelectorAll(sel)[0]||null;}
  };
  el.classList={add(name){el.className+=' '+name;}};
  return el;
};
const inner=make(),own=make(),remote=make();
own.querySelector=(sel)=>sel==='.castle-spr'?{}:own.querySelectorAll(sel)[0]||null;
inner.querySelector=(sel)=>sel==='.wnode.city.me'?own:inner.querySelectorAll(sel)[0]||null;
inner.appendChild(own); inner.appendChild(remote);
const ctx=vm.createContext({
  Date:{now:()=>now},document:{createElement:make},G:{shieldUntil:0,beginnerShieldUntil:now+30000},
  GRID_CELL:0.1,REALM_MAP:{GEO:{Y0:20}},clearTimeout(){clear++;},setTimeout(fn,ms){pending={fn,ms};return 1;}
});
vm.runInContext(cut(page,'let _wmDomeExpiryTimer=0;','function siegeProtectionText('),ctx);
assert.equal(ctx.wmSyncOwnCastleDome(inner),false,'passive beginner protection is not a used shield item');
ctx.G.shieldUntil=now+200;
assert.equal(ctx.wmSyncOwnCastleDome(inner),true);
assert.equal(ctx.wmSyncOwnCastleDome(inner),false,'a current dome is reused without restarting the sheen');
assert.equal(own.children[0].attrs['aria-hidden'],'true');
assert.equal(ctx.wmSyncCastleDome(remote,now+100),true,'other player shields draw from the same visual helper');
const site={kind:'city',cells:[[12,3],[15,7],[13,4]]},holder={type:'guild',protectedUntil:now+300};
const box=ctx.wmCityDomeBox(site);
assert(Math.abs(box.x-1.4)<1e-9&&Math.abs(box.y-20.55)<1e-9);
assert(Math.abs(box.w-0.4)<1e-9&&Math.abs(box.h-0.5)<1e-9);
ctx.wmDrawCityDome(inner,site,holder,now);
const city=inner.children.at(-1);
assert.match(city.className,/wmPeaceDome-city/);
assert.match(city.style.cssText,/width:0\.4%;height:0\.5%/);
ctx.wmDrawCityDome(inner,{...site,kind:'oasis'},holder,now);
ctx.wmDrawCityDome(inner,site,{...holder,protectedUntil:now},now);
assert.equal(inner.querySelectorAll('.wmPeaceDome').length,3,'only active city guild captures get the city dome');
ctx.wmScheduleDomeExpiry(inner);
assert.equal(pending.ms,100);
now+=100;pending.fn();
assert.equal(remote.children.length,0);assert.equal(own.children.length,1);assert.equal(pending.ms,100);
now+=100;pending.fn();
assert.equal(own.children.length,0);assert.equal(pending.ms,100);
now+=100;pending.fn();assert.equal(inner.querySelectorAll('.wmPeaceDome').length,0);
assert(clear>=4);
assert.match(page,/#wzoneInner \.wmPeaceDome\{[^}]*pointer-events:none[^}]*radial-gradient/);
assert.match(page,/prefers-reduced-motion:reduce\)\{#wzoneInner \.wmPeaceDome::after\{animation:none/);
assert.match(page,/if\(cImg\) wmSyncCastleDome\(el,c.shieldUntil\)/);
assert.match(page,/shieldUntil:Number\(c.shieldUntil\)\|\|0/);
const castle={id:'one',name:'One',worldLocation:{x:44,y:55,region:'test'},shieldUntil:now+100,beginnerShieldUntil:now+10000};
const srv=vm.createContext({Date:{now:()=>now},crypto:require('node:crypto'),process:{env:{WORLD_CITIES_REFRESH_MS:'0'}},DB:{users:{one:castle}},
  WORLD_LOCATION:{valid:()=>true},ledPlayerLevel:()=>1,ensureLedger:()=>({}),serverTeamPower:()=>0,wallView:()=>({pct:100})});
vm.runInContext(cut(server,'const _cityRows=new Map()','function cityTilesParam(')+'\nthis.readRow=()=>_cityRows.get("one");',srv);
srv.worldCityRowsRefresh();assert.equal(srv.readRow().row.shieldUntil,castle.shieldUntil);
const rev=srv.readRow().rev;now+=100;srv.worldCityRowsRefresh();
assert.equal(srv.readRow().row.shieldUntil,0,'public row never uses the beginner shield as an item shield');
assert(srv.readRow().rev>rev,'expiry reaches other viewers as a map row delta');
for(const s of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(s[1]);
console.log('World Map translucent domes: exact expiry, site footprint, own and public shield coverage passed');
