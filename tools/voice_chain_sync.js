'use strict';
/* Voice chain remakes (Phil 17 Dec 2026: guild_02 Vex too fast -> a slower take). The chain always plays the NEWEST remake of a clip:
   for each clip in REMAKES, the highest <topic>_<nn>_<who>_v<N>.m4a in the remake folder is copied to assets/audio/voice/chain/<who>_<topic>_<nn>.m4a
   and its version is stamped in VC_CLIP_V in emberweave-heroes.html (the ?v= phones fetch). No clip length is stored anywhere: the game waits for
   the sound to end, the test reads each length from the file.
   usage: node tools/voice_chain_sync.js [remake folder]      (--check: report only, exit 1 if the game is behind the newest remake) */
const fs=require('fs'), path=require('path');
const ROOT=path.join(__dirname,'..');
const args=process.argv.slice(2), check=args.includes('--check');
const DIR=args.find(a=>!a.startsWith('--'))||'E:/Emberweave Archive/5 Crew/Claude/vo-remakes-1216';
const REMAKES=['guild_02_vex','wish_04_sylthaine','forge_03_sylthaine'];   /* Phil-approved remakes used by the chain */
const HTML=path.join(ROOT,'emberweave-heroes.html');
let html=fs.readFileSync(HTML,'utf8'); const m=/const VC_CLIP_V=(\{[^}]*\});/.exec(html); if(!m) throw new Error('VC_CLIP_V not found');
const V=Function('return '+m[1])(); let behind=0, changed=0;
const files=fs.existsSync(DIR)?fs.readdirSync(DIR):[];
for(const r of REMAKES){
  const [topic,nn,who]=r.split('_'), clip=who+'_'+topic+'_'+nn;
  const best=files.map(f=>{ const x=new RegExp('^'+r+'_v([0-9]+)[.]m4a$').exec(f); return x?{f,n:+x[1]}:null; }).filter(Boolean).sort((a,b)=>b.n-a.n)[0];
  if(!best){ console.log(clip+': no remake file in '+DIR); continue; }
  const dst=path.join(ROOT,'assets','audio','voice','chain',clip+'.m4a'), src=fs.readFileSync(path.join(DIR,best.f));
  const same=fs.existsSync(dst)&&Buffer.compare(fs.readFileSync(dst),src)===0&&V[clip]===best.n;
  console.log(clip+': newest '+best.f+(same?' - in the game':' - game has v'+(V[clip]||'?')+(check?' (BEHIND)':' -> updated')));
  if(same) continue; behind++; if(check) continue;
  fs.writeFileSync(dst,src); V[clip]=best.n; changed++; }
if(changed){ html=html.replace(m[0],'const VC_CLIP_V='+JSON.stringify(V).replace(/"/g,'')+';'); fs.writeFileSync(HTML,html); }
process.exitCode=check&&behind?1:0;
