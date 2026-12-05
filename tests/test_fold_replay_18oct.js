'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),cp=require('child_process'),assert=require('assert'),crypto=require('crypto');
const root=path.resolve(__dirname,'..'),temp=path.join(root,'.fold-replay-baseline-'+process.pid+'.html');
const load=f=>{const h=require('../server/sim-host.js').load(f);return s=>vm.runInContext(s,h.ctx)},now=load(require('./helpers/global-1254-1260.js').page(path.join(root,'emberweave-heroes.html')));
// 4 Nov 2026: the 2 Nov global engine changes (v1254 enemy nerf, v1258 resize, v1260 wave hold) undone above and v1263 Hero 61 taken back out, so BASE (v1206) still compares - test_size_1258 checks the resize
require('./helpers/hero61-1263.js').undoHero61_1263(now); require('./helpers/swing-cancel-1473.js').undoSwingCancel1473(now); require('./helpers/growth-1489.js').undoGrowth1489(now);   // v1473: the swing cancel off - BASE (v1206) predates it
require('./helpers/grosk-fritz-fx-1217.js').undoGroskFritzFx1217(now);
now("HERO_TYPES.tick.dmg=28; KITS.tick.blue.mul=0.28; for(const k in HERO_TYPES) delete HERO_TYPES[k].element; for(const k in MONSTER_TYPES) delete MONSTER_TYPES[k].element; KITS.dandra.purple.desc='when a stung foe dies, her bees move to the nearest enemies and sting them too'; KITS.vaelora.green.desc='Throws the ice-feather chakram through two enemies.';");   // v1495 (01388b8c8, Phil's hero-records check): Featherfang's tooltip now says it hits every enemy in its path - text only, the throw itself is unchanged   // v1376 (a30bad2a, tester Soul Eater / Phil 12 Nov): The Swarm Moves On text gained its heal cut - a later kit text, not part of this layout check   // v1367: Tick buff (Phil "yes buff tick") and the element attribute are later balance / data changes, not part of this layout check   // v1217 Grosk / Fritz / Hobb FX display tags (a later, display-only release) go back to v1216's; test_grosk_fritz_fx_1217 checks them
// v1391 (ee8edab85, Phil 14 Nov: 'the internal effect code shouldnt be the same either'): Veyr's ult ability field renamed eventhorizon -> abyssalundertow and gained
// its own ULT_DEF row / BATTLE_ANIM entry (same drag and damage, a slow instead of the silence - tests/test_veyr_undertow_1136.js checks it). The rename is undone for this layout check.
now("HERO_TYPES.veyr.ability='eventhorizon'; delete ULT_DEF.abyssalundertow; delete BATTLE_ANIM.abyssalundertow;");
const BASE='d0e944c0a87cfa335c46b2efa47cb97dd771cc9a'; // v1206 before this layout-only integration; remote main can advance during cluster QA.
fs.writeFileSync(temp,cp.execFileSync('git',['show',BASE+':emberweave-heroes.html'],{cwd:root,maxBuffer:64<<20}));
try{const old=load(temp),digest=s=>crypto.createHash('sha256').update(s).digest('hex');
 // v1229: enemyCd (Phil 30 Oct: 'nerf vael as an enemy') and v1232 enemyHeal / enemyHpMul / enemyDmgMul (Phil 31 Oct: 'make it 10% heal but make him slightly weaker') are later balance fields, not part of this layout check
// v1391: Vulmar's Unstepped apPct / apPerLv (497a29af3) and Veyr's own effect code abyssalundertow (ee8edab85, = Absalie's eventhorizon row before) are later changes, not part of this layout check
const _noEnemyCd = "JSON.stringify([HERO_TYPES,KITS,ULT_DEF,BATTLE_ANIM],(k,v)=>(k==='enemyCd'||k==='enemyHeal'||k==='enemyHpMul'||k==='enemyDmgMul'||k==='apPct'||k==='apPerLv'||k==='abyssalundertow')?undefined:(v==='abyssalundertow'?'eventhorizon':v))";
assert.equal(now(_noEnemyCd),old(_noEnemyCd),'layout must not change combat or animation data');
 console.log('ok gameplay and animation tables unchanged');
 const fight=(run,seed)=>digest(run(`(()=>{window._p2guard=true;autoUlt=true;ended=false;state='battle';CUR={mode:'replay',seed:${seed}};battleTime=0;gameSpeed=1;groundHazards=[];seedBattle(${seed});units=[];['vael','fritz','hobb','sylthaine','vireo'].forEach((k,i)=>units.push(makeUnit(k,'ally',300+i*20,600+i*40,30,{owned:false,rank:3})));['grosk','tick','joss','iver','ambrel'].forEach((k,i)=>units.push(makeUnit(k,'enemy',800+i*20,600+i*40,30,{owned:false,rank:3})));units.forEach(u=>buildFigure(u));const trace=[];for(let i=0;i<Math.round(35/SIM_STEP)&&!ended;i++){updateBattle(SIM_STEP);trace.push(units.map(u=>[u.key,u.hp,u.x,u.y,u.alive,u.energy,u.stunned].join(':')).join('|'));}window._p2guard=false;return trace.join('#');})()`));
 for(const seed of [17,222,777]){assert.equal(fight(now,seed),fight(old,seed),'server replay changed at seed '+seed);console.log('ok full fight remains tick-identical seed '+seed)}
 console.log('PASS 4 checks');
}finally{fs.unlinkSync(temp)}
