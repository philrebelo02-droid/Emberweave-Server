// v1509 smoothness FLOW-05 (ChatGPT scan 7 Dec): the Quests menu dot shows how many rewards are ready (1..9, then 9+), like Mail.
const fs=require('fs'), path=require('path'), assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','emberweave-heroes.html'),'utf8');
const m=src.match(/if\(qd\)\{ const n=questsAvailable\(\); (qd\.textContent=[^;]+;) (qd\.style\.display=[^;]+;) \}/);
assert(m,'quest dot line found');
const show=n=>{ const qd={style:{}}; Function('qd','n',m[1]+m[2])(qd,n); return [qd.textContent,qd.style.display]; };
assert.deepEqual(show(0),['','none'],'nothing ready: no dot');
assert.deepEqual(show(1),['1','inline-flex']);
assert.deepEqual(show(3),['3','inline-flex'],'3 ready reads 3, not !');
assert.deepEqual(show(12),['9+','inline-flex']);
console.log('test_quest_dot_count_1509: 4 checks passed');
