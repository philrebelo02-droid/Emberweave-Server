// v1526f SIGN-IN HASHES KEPT (tools/cluster/helper_phase.sh). Launch step 3 runs `helper_phase.sh apply`, which rewrites every
// helper's /etc/emberweave-helper.json. Before v1526f the helper-only configs it wrote had no "hash", so running it switched off the
// sign-in hashing set by hand on 5 Dec 2026 (PC 2 "hash": 8, node helpers .226-.228 "hash": 2) and the server that opens second
// hashed every sign-up alone. This test runs the script's `print` mode (no ssh, no key, nothing written) and checks:
//  - every helper-only config parses as JSON; PC 2 has "hash": 8, each node helper "hash": 2 (the counts sim-helper.js reads);
//  - the battle settings are unchanged (PC 2 workers 8 / majorWorkers 12 serve any; nodes serve ["1","2"]; dedicated, busyCpu 1.01);
//  - the game-server CT helpers are unchanged (no "hash");
//  - PC2_HASH / NODE_HASH override the counts; 0 = no "hash" key (the old configs exactly); a bad value is refused;
//  - --copies writes no helper-only machines; print never calls ssh;
//  - apply writes the same helper_only_cfg the print shows (no second copy of the config text in the script).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const SCRIPT = path.join(__dirname, '..', 'tools', 'cluster', 'helper_phase.sh');
let pass = 0;
function ok(c, m) { if (!c) throw new Error('not ok: ' + m); pass++; console.log('ok ' + m); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hp1526-'));
const mark = path.join(tmp, 'ssh-called');
fs.writeFileSync(path.join(tmp, 'ssh'), '#!/bin/sh\necho called >> "' + mark.replace(/\\/g, '/') + '"\nexit 1\n', { mode: 0o755 });
function run(args, env) {
  const r = spawnSync('bash', [SCRIPT].concat(args), { encoding: 'utf8',
    env: Object.assign({}, process.env, { PATH: tmp + path.delimiter + process.env.PATH, EW_KEY: path.join(tmp, 'no-key') }, env || {}) });
  return { code: r.status, out: (r.stdout || '').replace(/\r/g, ''), err: r.stderr || '' };
}
function onlyCfgs(out) { const m = {}; for (const l of out.split('\n')) { const x = /^helper-only (\S+): (.*)$/.exec(l); if (x) m[x[1]] = JSON.parse(x[2]); } return m; }
function serverCfgs(out) { const m = {}; for (const l of out.split('\n')) { const x = /^server (\d) helper \S+: (.*)$/.exec(l); if (x) m[x[1]] = JSON.parse(x[2]); } return m; }
const slots = (cfg, cpus) => cfg.hash === true ? Math.max(1, cpus - 1) : Math.max(0, Math.min(cpus, Math.floor(+cfg.hash || 0)));   // sim-helper.js

try {
  const live = run(['print']);
  ok(live.code === 0, 'print exits 0 (' + live.err.trim() + ')');
  ok(!fs.existsSync(mark), 'print never calls ssh');
  ok(/print only - nothing written/.test(live.out), 'print says nothing is written');
  const h = onlyCfgs(live.out);
  ok(Object.keys(h).sort().join(',') === '192.168.1.226,192.168.1.227,192.168.1.228,192.168.1.238', 'the four helper-only machines: ' + Object.keys(h).join(' '));
  const pc2 = h['192.168.1.238'];
  ok(pc2.hash === 8 && slots(pc2, 16) === 8, 'PC 2 "hash": 8 -> 8 sign-in hashes at once on its 16 threads');
  ok(pc2.workers === 8 && pc2.majorWorkers === 12 && pc2.serve === 'any' && pc2.role === 'dedicated' && pc2.busyCpu === 1.01, 'PC 2 battle settings unchanged');
  for (const ip of ['192.168.1.226', '192.168.1.227', '192.168.1.228']) {
    const c = h[ip];
    ok(c.hash === 2 && slots(c, 4) === 2, ip + ' "hash": 2 -> 2 at once');
    ok(JSON.stringify(c.serve) === '["1","2"]' && c.role === 'dedicated' && c.busyCpu === 1.01 && c.workers === undefined, ip + ' battle settings unchanged');
  }
  const s = serverCfgs(live.out);
  ok(Object.keys(s).length === 5 && Object.values(s).every(c => c.hash === undefined), 'game-server CT helpers 1-5: no "hash" (unchanged)');
  ok(s['1'].role === 'shared' && s['2'].openUrl && s['2'].whenOpen.role === 'shared', 'server helper roles unchanged (S1 shared, S2-5 dedicated until open)');

  /* 13 Dec 2026 Phil (the live lists): every entry carries a role - PC 2 + PC 1 live tier 1, the other servers live tier 2,
     node helpers async tier 2, the S10 async tier 3 */
  const lists = {}; for (const l of live.out.split('\n')) { const x = /^server (\d) list: (.*)$/.exec(l); if (x) lists[x[1]] = JSON.parse(x[2]); }
  ok(Object.keys(lists).length === 5, 'print shows the list of all 5 servers');
  const SRV = { 1: '192.168.1.220', 2: '192.168.1.222', 3: '192.168.1.223', 4: '192.168.1.224', 5: '192.168.1.225' };
  for (const n of Object.keys(lists)) {
    const L = lists[n], by = {}; for (const e of L) by[e.url.replace(/^http:\/\//, '').replace(/:8890$/, '')] = e;
    ok(L.every(e => e.role === 'live' || e.role === 'async'), 'server ' + n + ': every list entry carries role live or async');
    ok(by['192.168.1.238'].role === 'live' && by['192.168.1.238'].tier === 1 && by['192.168.1.166'].role === 'live' && by['192.168.1.166'].tier === 1, 'server ' + n + ': PC 2 + PC 1 live tier 1');
    ok(Object.keys(SRV).every(m => m === n ? !by[SRV[m]] : (by[SRV[m]].role === 'live' && by[SRV[m]].tier === 2)), 'server ' + n + ': every other server live tier 2, never itself');
    const nodes = ['192.168.1.226', '192.168.1.227', '192.168.1.228'].map(ip => by[ip]);
    if (n === '1' || n === '2') ok(nodes.every(e => e && e.role === 'async' && e.tier === 2) && by['192.168.1.168'].role === 'async' && by['192.168.1.168'].tier === 3, 'server ' + n + ': node helpers async tier 2, S10 async tier 3');
    else ok(nodes.every(e => !e) && !by['192.168.1.168'], 'server ' + n + ': no node helpers / S10 (they serve Servers 1 and 2)');
  }

  const tuned = onlyCfgs(run(['print'], { PC2_HASH: '4', NODE_HASH: '3' }).out);
  ok(tuned['192.168.1.238'].hash === 4 && tuned['192.168.1.226'].hash === 3, 'PC2_HASH=4 NODE_HASH=3 override the counts');
  const off = run(['print'], { PC2_HASH: '0', NODE_HASH: '0' }), offc = onlyCfgs(off.out);
  ok(Object.values(offc).every(c => !('hash' in c)), 'PC2_HASH=0 NODE_HASH=0: no "hash" key (the pre-v1526f configs)');
  ok(off.out.split('\n').filter(l => l.startsWith('helper-only 192.168.1.238')).every(l => l.endsWith('"workers":8,"majorWorkers":12}')), 'off: PC 2 config text = the old one');
  ok(run(['print'], { PC2_HASH: 'lots' }).code === 2, 'a non-number PC2_HASH is refused');

  const cop = run(['print', '--copies']);
  ok(cop.code === 0 && Object.keys(onlyCfgs(cop.out)).length === 0 && /load-test copies/.test(cop.out), '--copies: no helper-only machines written');
  ok(run(['nope']).code === 2, 'an unknown mode prints usage');
  ok(!fs.existsSync(mark), 'no ssh in any print run');

  const src = fs.readFileSync(SCRIPT, 'utf8');
  ok(/HCFG=\$\(helper_only_cfg "\$h"\)/.test(src), 'apply writes helper_only_cfg (the config print shows)');
  ok((src.match(/"serve":\["1","2"\]/g) || []).length === 1 && (src.match(/"majorWorkers":12/g) || []).length === 1, 'one copy of each helper-only config in the script');
  console.log('PASS test_helper_phase_hash_1526 (' + pass + ' checks)');
} catch (e) { console.error('FAIL', e && e.stack || e); process.exitCode = 1; }
finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {} }
