'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),page=fs.readFileSync(path.join(root,'emberweave-heroes.html'),'utf8');
const begin=page.indexOf('const WM_CASTLE_FIRE_WIDTHS='),end=page.indexOf('function worldMapTarget(',begin);
const widths=[204,208,215,206,250], loaded=[], watchers=[];
const css={
  x:page.match(/wmCastleFireX ([\d.]+)s steps\((\d+),end\)/),
  y:page.match(/wmCastleFireY ([\d.]+)s steps\((\d+),end\)/)
};
assert(css.x&&css.y&&begin>=0&&end>begin);
assert.deepEqual(css.x.slice(1),['.5','6']);
assert.deepEqual(css.y.slice(1),['5','10']);
assert.match(page,/wmCastleFireX\{from\{background-position-x:0%\}to\{background-position-x:120%\}\}/);
assert.match(page,/wmCastleFireY\{from\{background-position-y:0%\}to\{background-position-y:111\.111111%\}\}/);
assert.match(page,/wmFireReady>\.castle-spr\{visibility:hidden/);
assert.match(page,/prefers-reduced-motion:reduce\)\{\.wnode\.wmFireReady>\.wmCastleFireClip\{animation:none/);
assert.doesNotMatch(page,/CASTLE_FIRE_HTML|class="castle-fire"/);
const make=(tier)=>{
  const classes=new Set(), img={getAttribute:()=>'/assets/img/world-map/castle-castle'+tier+'.webp'};
  const el={classes,isConnected:true,clip:null,classList:{add:k=>classes.add(k),remove:k=>classes.delete(k)},
    querySelector:s=>s==='img.castle-spr'?img:el.clip,appendChild:c=>{el.clip=c;c.owner=el;}};
  return el;
};
const zone={}, inner={closest:s=>s==='#wzone'?zone:null,querySelector:()=>own}, own=make(3);
const ctx=vm.createContext({
  LED:{st:{wall:{pct:100}}},
  Image:class {set src(url){this.url=url;loaded.push(this);}},
  IntersectionObserver:class {
    constructor(callback,opts){this.cb=callback;assert.equal(opts.root,zone);watchers.push(this);this.nodes=new Set();}
    observe(el){this.nodes.add(el);}
    unobserve(el){this.nodes.delete(el);}
    view(target,isIntersecting){this.cb([{target,isIntersecting}]);}
  },
  document:{getElementById:()=>inner,createElement:()=>{
    const clip={dataset:{},isConnected:true,attrs:{},style:{settings:{},setProperty(k,v){this.settings[k]=v;}},
      setAttribute(k,v){this.attrs[k]=v;},remove(){clip.isConnected=false;clip.owner.clip=null;}};
    return clip;
  }}
});
vm.runInContext(page.slice(begin,end),ctx);
const flush=()=>new Promise(setImmediate);
(async()=>{
  for(let i=0;i<5;i++){
    const b=fs.readFileSync(path.join(root,'assets/img/world-map/castle-castle'+(i+1)+'-fire.webp'));
    assert.equal(b.toString('ascii',8,16),'WEBPVP8L');
    assert.equal(b[20],0x2f);
    const bits=b.readUInt32LE(21);
    assert.equal(1+(bits&0x3fff),widths[i]*6);
    assert.equal(1+((bits>>>14)&0x3fff),300*10);
    assert(bits&(1<<28),'sheet has alpha');
  }
  ctx.wmTickOwnCastleFire(); assert.equal(own.clip,null);
  ctx.LED.st.wall.pct=99; ctx.wmTickOwnCastleFire();
  const remote=make(3),failed=make(5); ctx.wmSetCastleBurning(inner,remote,true); ctx.wmSetCastleBurning(inner,failed,true);
  assert.equal(watchers.length,1); assert.equal(loaded.length,0,'offscreen targets do not load artwork');
  const watch=watchers[0];
  watch.view(own,true); watch.view(remote,true);
  assert.equal(loaded.length,1,'share the one image load for all castles of a tier');
  assert.equal(own.classes.size,0,'keep the still visible while loading');
  assert.equal(own.clip.style.settings['--wm-fire-aspect'],215/300);
  loaded[0].onload(); await flush();
  assert(own.classes.has('wmFireReady')&&remote.classes.has('wmFireReady'));
  watch.view(remote,false); assert(!remote.classes.has('wmFireReady'));
  watch.view(failed,true); loaded[1].onerror(); await flush();
  assert(!failed.classes.has('wmFireReady'),'failed load does not hide the original sprite');
  watch.view(failed,false); watch.view(failed,true); assert.equal(loaded.length,3);
  ctx.wmSetCastleBurning(inner,failed,false);
  loaded[2].onload(); await flush();
  assert.equal(failed.clip,null); assert(!failed.classes.has('wmFireReady'),'late image cannot replace a repaired castle');
  ctx.LED.st.wall.pct=100; ctx.wmTickOwnCastleFire();
  assert.equal(own.clip,null); assert(!own.classes.has('wmFireReady')); assert(!watch.nodes.has(own));
  assert.match(page,/wmSetCastleBurning\(inner,el,c\.burning\)/,'public server burning flag drives remote castles');
  for(const s of page.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(s[1]);
  console.log('Castle fire: all five sheets, 12 FPS, visibility, shared loading, and repair transitions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
