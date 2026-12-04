'use strict';
/* v1490 HEAP vs SERVICE MEMORY (S1 copy load test 4 Dec 2026). Server 1 ran with a 4096 MB heap (NODE_OPTIONS --max-old-space-size=4096)
   inside a service capped at MemoryHigh 3G / MemoryMax 4G: the kernel throttled the game at 3 GB long before its own garbage collector
   thought memory was short, so instead of collecting it stalled 1-10 s (memory.events "high" 4k -> 14.7k).
   The rule: the heap limit plus what lives outside the heap (buffers, the battle worker threads, code, the save io worker - a 1 GB
   allowance) must fit UNDER MemoryHigh, and MemoryMax sits above MemoryHigh. Launch
   settings (blueprint 26, 4 Dec 2026 small receipts): heap 4096 (V8 reports ~4.2 GB with the young generation), MemoryHigh 6G,
   MemoryMax 7G on the 24 GB / 16 GB servers (S1, S2).
   check() reads the service's own cgroup (v2) at boot and says in the log whether the two agree; it changes nothing. */
const fs = require('fs');
const HEADROOM_MB = 1024;   // outside-the-heap allowance between the heap limit and MemoryHigh
function readNum(p) { try { const s = fs.readFileSync(p, 'utf8').trim(); if (!s || s === 'max') return null; const n = Number(s); return Number.isFinite(n) ? n : null; } catch (e) { return null; } }
function cgroupDir() {
  try { const line = fs.readFileSync('/proc/self/cgroup', 'utf8').split('\n').find(l => l.startsWith('0::')); if (!line) return null; return '/sys/fs/cgroup' + line.slice(3).trim(); } catch (e) { return null; }
}
/* heapMb: the V8 heap limit; highB / maxB: the service's memory.high / memory.max in bytes (null = no limit) */
function judge(heapMb, highB, maxB) {
  const high = highB == null ? null : Math.round(highB / 1048576), max = maxB == null ? null : Math.round(maxB / 1048576), issues = [];
  if (high != null && heapMb + HEADROOM_MB > high) issues.push('heap ' + heapMb + ' MB + ' + HEADROOM_MB + ' MB outside the heap is over MemoryHigh ' + high + ' MB - the service is throttled before the heap is full (raise MemoryHigh to at least ' + Math.ceil((heapMb + HEADROOM_MB) / 1024) + 'G or lower --max-old-space-size to ' + Math.max(256, high - HEADROOM_MB) + ')');
  if (high == null && max != null && heapMb + HEADROOM_MB > max) issues.push('heap ' + heapMb + ' MB + ' + HEADROOM_MB + ' MB is over MemoryMax ' + max + ' MB - the game is killed before its heap is full');
  if (high != null && max != null && max <= high) issues.push('MemoryMax ' + max + ' MB is not above MemoryHigh ' + high + ' MB');
  return { ok: issues.length === 0, heapMb, highMb: high, maxMb: max, headroomMb: HEADROOM_MB, issues };
}
function check(v8) {
  const heapMb = Math.round(v8.getHeapStatistics().heap_size_limit / 1048576), dir = cgroupDir();
  if (!dir) return Object.assign(judge(heapMb, null, null), { cgroup: null });
  return Object.assign(judge(heapMb, readNum(dir + '/memory.high'), readNum(dir + '/memory.max')), { cgroup: dir });
}
function line(r) {
  const lim = 'heap limit ' + r.heapMb + ' MB, MemoryHigh ' + (r.highMb == null ? 'none' : r.highMb + ' MB') + ', MemoryMax ' + (r.maxMb == null ? 'none' : r.maxMb + ' MB');
  return r.ok ? 'memory fit (v1490): ' + lim + ' - they agree' : 'MEMORY MISMATCH (v1490): ' + lim + ' - ' + r.issues.join('; ');
}
module.exports = { judge, check, line, HEADROOM_MB };
