// v1508 audit 04 #1: the march time shown before sending counts the EDP march speed, the same as the server (patronMarchMs).
// Before: the server shortened the march by the EDP march speed, the screen did not, so the shown time was too long and
// Find mines hid mines the player could actually reach.
const fs=require('fs'), path=require('path');
const ROOT=path.join(__dirname,'..'), src=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8'), srv=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
let P=0,F=0; const ck=(n,c,x)=>{ if(c){P++;console.log('  ok   '+n);} else {F++;console.log('  FAIL '+n+(x?' - '+x:''));} };
const a=src.indexOf('function marchOutMs('), b=src.indexOf('\nfunction activeMarches(');
ck('marchOutMs found', a>0&&b>a);
const fn=src.slice(a,b);
ck('server sends rows.marchSpeed from patronMarchSpeed', srv.includes('marchSpeed:patronMarchSpeed(led)'));
ck('server march time = ms*(1-speed/100)', srv.includes("function patronMarchMs(led,ms){ return Math.round(ms*(1-patronMarchSpeed(led)/100)); }"));
const run=(speed,ctype)=>{ const f=new Function('LED','GEO','MARCH_MS_PER_SQUARE','marchZoneMul','myCastlePos','window','wtPreviewPct', fn+'\nreturn marchOutMs('+JSON.stringify(ctype)+',10,0);');
  return f(speed==null?{st:{}}:{st:{patron:{rows:{marchSpeed:speed}}}}, {marchSquares:()=>10}, 60000, ()=>1, ()=>({x:0,y:0}), {}, ()=>0); };   /* v1562: no World Tree reign here (wtPreviewPct) */
ck('no patron: unchanged (10 squares = 600000 ms)', run(null,'attack')===600000, run(null,'attack'));
ck('EDP march speed 0: unchanged', run(0,'attack')===600000);
ck('EDP march speed 10%: 540000 ms, as the server', run(10,'attack')===Math.round(600000*(1-10/100)), run(10,'attack'));
ck('EDP 20% on a defend march: 240000 ms', run(20,'defend')===240000, run(20,'defend'));
ck('scout still 10x faster after the speed', run(10,'scout')===54000, run(10,'scout'));
ck('a bad value is clamped (999 -> 90%)', run(999,'attack')===60000, run(999,'attack'));
console.log(`\ntest_march_speed_1508: ${P} passed, ${F} failed`); process.exit(F?1:0);
