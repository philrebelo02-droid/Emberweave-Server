'use strict';
// v1575 hero anchoring (Phil 18 Dec 2026: "all heroes properly anchored in battle"): 40 battle clips got new anchor numbers (stale or
// sign-flipped per-frame `ax` tables removed / negated, Tick's idle cx, Vulmar's action-clip feet, Nerisse's idle cx) - every change with its
// before / after is in tests/fixtures/anchor_1575.json. undoAnchor1575(run) puts the v1574 numbers back in a loaded page, so the older
// "clip data byte-for-byte BASE" checks keep testing what they were written for; tests/test_anchor_1575.js checks the fix itself.
// Safe on any page: a field is only put back when it still holds the v1575 value.
const fs = require('fs'), path = require('path');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'anchor_1575.json'), 'utf8'));
const CODE = `(()=>{ const C=${JSON.stringify(FIX.changes)}; let n=0;
  const same=(a,b)=>JSON.stringify(a===undefined?null:a)===JSON.stringify(b);
  for(const c of C){ const A=BATTLE_ANIM[c.key]&&BATTLE_ANIM[c.key][c.state]; if(!A) continue;
    for(const f in c.fields){ const x=c.fields[f]; if(!same(A[f],x.after)) continue;
      if(x.before===null) delete A[f];
      else A[f]=JSON.parse(JSON.stringify(x.before));
      n++; }
    /* v1574's field order (a removed ax goes back to its old place, not last) */
    const o={}; for(const f of c.order) if(f in A) o[f]=A[f]; for(const f in A) if(!(f in o)) o[f]=A[f]; for(const f of Object.keys(A)) delete A[f]; Object.assign(A,o); }
  return n; })()`;
module.exports = { undoAnchor1575: run => run(CODE), ANCHOR_1575: FIX };
