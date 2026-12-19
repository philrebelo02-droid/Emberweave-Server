'use strict';
/* Voice chain remakes (Phil 17 Dec 2026: guild_02 Vex too fast -> a slower take; 11:12 he passed the Sylthaine remakes and Grok filed the finals in
   "Voice-overs approved by Phil"). The chain always plays the NEWEST approved take of a remade clip:
   - the newest of: the highest <topic>_<nn>_<who>_v<N>.m4a in the remake folder, and the approved final video <who>_<topic>_<nn>_approved.mp4
     (whichever was filed last - a final filed after the remake is the final word);
   - its sound is compared with the game's assets/audio/voice/chain/<who>_<topic>_<nn>.m4a (decoded sound, so a re-wrapped file with the same sound
     counts as the same); if it differs, the game takes it (a final's audio is copied out of the video, nothing re-encoded) and VC_CLIP_V in
     emberweave-heroes.html gets a new version (the ?v= phones fetch).
   No clip length is stored anywhere: the game waits for the sound to end, the test reads each length from the file.
   usage: node tools/voice_chain_sync.js [remake folder] [--approved=<folder>] [--check]   (--check: report only, exit 1 if the game is behind) */
const fs=require('fs'), path=require('path'), os=require('os'), cp=require('child_process'), crypto=require('crypto');
const ROOT=path.join(__dirname,'..');
const args=process.argv.slice(2), check=args.includes('--check');
const DIR=args.find(a=>!a.startsWith('--'))||path.join(ROOT,'..','..','..','..','5 Crew','Claude','vo-remakes-1216');
const APPROVED=(args.find(a=>a.startsWith('--approved='))||'').slice(11)||path.join(ROOT,'..','..','..','3 Art and Audio','Voice-overs approved by Phil');
const REMAKES=['guild_02_vex','wish_04_sylthaine','forge_03_sylthaine'];   /* Phil-approved remakes used by the chain */
/* Phil 17 Dec 15:00 ("Grok finished last voice over" / "Push them in the game"): every chain clip that has an approved final in his folder is checked too */
const CHAIN=path.join(ROOT,'assets','audio','voice','chain');
const _ap=fs.existsSync(APPROVED)?fs.readdirSync(APPROVED):[];
/* an approved retake (<clip>_retake_<MMDD>_approved.mp4) replaces the older <clip>_approved.mp4 that stays in the folder beside it (19 Dec 2026) */
const finalOf=clip=>{ const all=_ap.filter(f=>f===clip+'_approved.mp4'||(f.startsWith(clip+'_retake_')&&f.endsWith('_approved.mp4')));
  const re=all.filter(f=>f.includes('_retake_')); return (re.length?re:all).sort((a,b)=>fs.statSync(path.join(APPROVED,b)).mtimeMs-fs.statSync(path.join(APPROVED,a)).mtimeMs)[0]||clip+'_approved.mp4'; };
for(const f of fs.readdirSync(CHAIN)){ const c=f.replace(/[.]m4a$/,''); if(!_ap.includes(finalOf(c))) continue; const [who,topic,nn]=c.split('_'); const r=topic+'_'+nn+'_'+who; if(!REMAKES.includes(r)) REMAKES.push(r); }
const HTML=path.join(ROOT,'emberweave-heroes.html');
let html=fs.readFileSync(HTML,'utf8'); const m=/const VC_CLIP_V=(\{[^}]*\});/.exec(html); if(!m) throw new Error('VC_CLIP_V not found');
const V=Function('return '+m[1])(); let behind=0, changed=0;
const FF=cp.spawnSync('ffmpeg',['-version'],{encoding:'utf8'}).status===0;
/* the decoded sound (16 kHz mono) of a file, hashed; without ffmpeg: the file bytes */
const sound=f=>{ if(!FF) return crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');
  const r=cp.spawnSync('ffmpeg',['-v','error','-i',f,'-vn','-f','s16le','-ac','1','-ar','16000','-'],{maxBuffer:1<<28}); return crypto.createHash('md5').update(r.stdout||'').digest('hex'); };
const files=fs.existsSync(DIR)?fs.readdirSync(DIR):[];
for(const r of REMAKES){
  const [topic,nn,who]=r.split('_'), clip=who+'_'+topic+'_'+nn;
  const best=files.map(f=>{ const x=new RegExp('^'+r+'_v([0-9]+)[.]m4a$').exec(f); return x?{f:path.join(DIR,f),n:+x[1],name:f}:null; }).filter(Boolean).sort((a,b)=>b.n-a.n)[0];
  const finName=finalOf(clip), fin=path.join(APPROVED,finName);
  let src=best?{file:best.f,name:best.name,t:fs.statSync(best.f).mtimeMs}:null;
  if(FF&&fs.existsSync(fin)&&(!src||fs.statSync(fin).mtimeMs>src.t)) src={file:fin,name:finName+' (approved final)',t:fs.statSync(fin).mtimeMs,video:true};
  if(!src){ console.log(clip+': no remake or approved final found'); continue; }
  const dst=path.join(ROOT,'assets','audio','voice','chain',clip+'.m4a');
  const same=fs.existsSync(dst)&&sound(dst)===sound(src.file);
  console.log(clip+': newest '+src.name+(same?' - same sound as the game (v'+(V[clip]||1)+')':(check?' - the game has another take (BEHIND)':' -> updated')));
  if(same) continue; behind++; if(check) continue;
  if(src.video){ const tmp=path.join(os.tmpdir(),'vcsync_'+clip+'.m4a');
    const r=cp.spawnSync('ffmpeg',['-y','-v','error','-i',src.file,'-vn','-c:a','copy','-movflags','+faststart',tmp]); if(r.status!==0) throw new Error('ffmpeg could not copy the sound out of '+src.file);
    fs.copyFileSync(tmp,dst); fs.rmSync(tmp,{force:true}); }
  else fs.copyFileSync(src.file,dst);
  V[clip]=Math.max((V[clip]||1)+1,best?best.n:0); changed++; }
if(changed){ html=html.replace(m[0],'const VC_CLIP_V='+JSON.stringify(V).replace(/"/g,'')+';'); fs.writeFileSync(HTML,html); }
if(!FF) console.log('(ffmpeg not found: approved final videos not checked, remake files compared byte for byte)');
process.exitCode=check&&behind?1:0;
