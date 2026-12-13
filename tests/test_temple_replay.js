// Isolated real-browser campaign replay with server-owned Temple progress.
const assert=require('assert');
const fs=require('fs');
const os=require('os');
const path=require('path');
const net=require('net');
const {spawn}=require('child_process');
const root=path.join(__dirname,'..');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ew-temple-replay-'));
const dbFile=path.join(temp,'db.json');
let server=null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const freePort=()=>new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
async function run(){
  const port=await freePort(),base='http://127.0.0.1:'+port;
  const start=async()=>{
    /* 3 Dec 2026 (suite 1203-121531, digestMatch=null / server: undefined): this test starts its OWN server, which never got the suite's v1462
       SIM_RESOLVE_WAIT_MS=10000, so on a loaded suite host the campaign replay missed the live 1.2 s window and the answer came back deferred
       (no digest yet) - 14 of the last 25 suite runs, before and after v1489. SIM_RESOLVE_WAIT_MS=1 reproduces it exactly; the replay itself matches. */
    server=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,SIM_RESOLVE_WAIT_MS:process.env.SIM_RESOLVE_WAIT_MS||'10000',CAMP_RESOLVE_WAIT_MS:process.env.CAMP_RESOLVE_WAIT_MS||'10000',PORT:String(port),DB_FILE:dbFile},stdio:'ignore',windowsHide:true});
    for(const _t0=Date.now();Date.now()-_t0<60000&&!(server&&server.exitCode!==null);){try{if((await fetch(base+'/health')).ok)return;}catch(_){}await delay(100);}   /* 11 Nov: a 60 s deadline, not an iteration count */
    throw new Error('throwaway server did not start');
  };
  try{
    await start();
    const name='tmpl'+Date.now().toString(36).slice(-6);
    const reg=await (await fetch(base+'/api/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,pass:'password1'})})).json();
    assert(reg.token,'test account registration');
    await fetch(base+'/api/ledger',{headers:{'x-token':reg.token}});
    server.kill(); await (async(c)=>{ for(let i=0;i<400&&c.exitCode===null&&c.signalCode===null;i++){ if(i===200) try{ c.kill('SIGKILL'); }catch(_){} await new Promise(r=>setTimeout(r,50)); } if(c.exitCode===null&&c.signalCode===null) throw new Error('server pid '+c.pid+' did not exit within 20 s (SIGKILL sent at 10 s) - stopping the test here, no DB edit or restart'); })(server);   /* 11 Nov: until it has exited (the port is free); 12 Nov: throws if it never does */
    const db=JSON.parse(fs.readFileSync(dbFile,'utf8')),u=db.users[reg.profile.id];
    const T=require('../server/temple-of-ash.js');
    u.led.px=99000000;u.led.temple=T.newState();u.led.temple.playerLevel=100;u.led.temple.keeperPoints=100000;
    for(const [i,key] of ['vael','sylthaine','vireo'].entries()){
      u.led.unlocked[key]=true;
      u.led.temple.heroes[key]=i<2?{steps:{health:60+i,attack:50+i,armorMr:40+i,pen:30+i},boonsUnlocked:[true,true,true,false,false]}   /* v1094: Temple v2 steps */
        :{cinders:{bar1:60+i,bar2:50+i,bar3:40+i,bar4:30+i},boonsUnlocked:[true,true,true,false,false]};   /* and one legacy hero the server migrates on load */
    }
    fs.writeFileSync(dbFile,JSON.stringify(db));await start();
    const test=spawn(process.execPath,['tests/test_live_campaign.js'],{
      cwd:root,env:{...process.env,PORT:String(port),TEMPLE_TEST_NAME:name},stdio:'inherit',windowsHide:true});
    const code=await new Promise(resolve=>test.on('exit',resolve));
    assert.strictEqual(code,0,'Temple-progress campaign replay');
    console.log('temple replay: pass');
  }finally{
    /* 3 Dec 2026 (suite 1203-141042: the test PASSED 9/9, then ENOTEMPTY on rmdir): wait for the throwaway server to exit (it may still be
       writing its save into temp), and let rmSync retry - cleanup only, never fails the test */
    if(server&&server.exitCode===null){ const gone=new Promise(r=>server.once('exit',r)); server.kill(); await Promise.race([gone,delay(10000)]); }
    try{ fs.rmSync(temp,{recursive:true,force:true,maxRetries:10,retryDelay:200}); }catch(e){ console.log('temple replay: temp cleanup left '+temp+' ('+e.code+')'); }
  }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
