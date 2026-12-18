'use strict';
// v1155 animation slim (tests/fixtures/anim_slim_1155.json): the per-hero animation tests of earlier releases check their own hero's clips
// byte-for-byte against the release they shipped in. undoSlim1155(run) puts the v1153 entries back in a loaded page (BATTLE_ANIM states,
// FX2_DEF keys, HERO_SKILL_CLIPS slots) so those checks keep testing what they were written for; tests/test_anim_slim_1155.js checks the
// slim itself (every entry, pixel-exact cells, and whole fights tick-identical to v1153).
const fs = require('fs'), path = require('path');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'anim_slim_1155.json'), 'utf8'));
const CODE = `(()=>{ const F=${JSON.stringify({ c: FIX.changes, s: FIX.skillClips || [], o: FIX.order || {}, so: FIX.scOrder || {} })};
  for(const c of F.c){ const T=c.kind==='anim'?BATTLE_ANIM:FX2_DEF;
    if(c.kind==='anim'){ if(!T[c.key]) T[c.key]={}; if(c.before) T[c.key][c.state]=JSON.parse(JSON.stringify(c.before)); else delete T[c.key][c.state]; }
    else { if(c.before) T[c.key]=JSON.parse(JSON.stringify(c.before)); else delete T[c.key]; } }
  for(const s of F.s){ if(!HERO_SKILL_CLIPS[s.key]) HERO_SKILL_CLIPS[s.key]={}; if(s.before) HERO_SKILL_CLIPS[s.key][s.slot]=JSON.parse(JSON.stringify(s.before)); else delete HERO_SKILL_CLIPS[s.key][s.slot]; }
  const re=(T,k,ord)=>{ const o=T[k]; if(!o) return; const n={}; for(const x of ord) if(x in o) n[x]=o[x]; for(const x in o) if(!(x in n)) n[x]=o[x];
    for(const x of Object.keys(o)) delete o[x]; Object.assign(o,n); };
  for(const k in F.o) re(BATTLE_ANIM,k,F.o[k]); for(const k in F.so) re(HERO_SKILL_CLIPS,k,F.so[k]);
  return F.c.length; })()`;
/* v1160: Veyr's and Deepcleft's entries were replaced after the slim - their v1158 entries (the slim's own "after") go back first (tests/helpers/anim-1160.js) */
/* v1162: Korvux's entries were replaced after the slim too - his v1159 entries go back first (tests/helpers/anim-korvux-1162.js) */
/* v1171: Vael's and Deepcleft's three spell FX entries were replaced after the slim - their live entries go back first (tests/helpers/vael-fx-1171.js) */
const U1160 = require('./anim-1160.js'), UK1162 = require('./anim-korvux-1162.js'), UNG1166 = require('./anim-noxgrim-1166.js'), UV1171 = require('./vael-fx-1171.js');   /* v1166: Nox's and Grimsby's entries replaced after the slim too */
module.exports = { undoSlim1155: run => { require('./anchor-1575.js').undoAnchor1575(run);   /* v1575: the hero anchoring numbers (23 clips) go back to v1574's - tests/test_anchor_1575.js checks them */ require('./tolley-fx-1197.js').undoTolleyFx1197(run);   /* v1197: Tolley's FX entries (and Nerisse's fxMul) were replaced after the slim too */ UV1171.undoVaelFx1171(run); UNG1166.undoNoxGrim1166(run); UK1162.undoKorvux1162(run); U1160.undo1160(run); return run(CODE); }, SLIM_1155: FIX };
