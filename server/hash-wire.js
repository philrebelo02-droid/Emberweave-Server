'use strict';
/* v1491 SIGN-IN HASHES ON THE HELPERS (Phil 4 Dec 2026: "Increase the amount of players we can do if possible ... Less lag for players
   also"). A password hash (PBKDF2-HMAC-SHA256, the server's own salt and iteration count - nothing about the hash changes) may be worked
   out by a battle helper that offers it (its config `hash`) when the server's own hash slots are full. This file is the wire between
   them, used on both ends:
   - the job and the answer travel SEALED: AES-256-GCM under a key derived (HKDF-SHA256) from that helper's x-helper-key, a fresh
     12-byte IV each way, the direction in the associated data. Nothing on the LAN sees a password or a hash; a sealed answer only opens
     for the job it answers (its random job id `n` is inside both).
   - pbkdf2Job() is the one PBKDF2 call both ends make: the same arguments the server always used (32 bytes, sha256), so a helper's
     answer is the same bytes the server would have made.
   - SELF_TEST is a fixed vector; a helper whose Node gives another answer never offers hashing. */
const crypto = require('crypto');
const INFO = 'ew-signin-hash-v1491';
const keyOf = k => Buffer.from(crypto.hkdfSync('sha256', Buffer.from(String(k || '')), Buffer.from('ew-hash-wire'), Buffer.from(INFO), 32));
function seal(key, dir, obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyOf(key), iv); c.setAAD(Buffer.from(INFO + '|' + dir));
  const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(obj), 'utf8')), c.final()]);
  return { v: 1, iv: iv.toString('base64'), ct: ct.toString('base64'), tag: c.getAuthTag().toString('base64') };
}
function open(key, dir, msg) {   // throws on any tampering, a wrong key or the wrong direction
  if (!msg || msg.v !== 1 || typeof msg.iv !== 'string' || typeof msg.ct !== 'string' || typeof msg.tag !== 'string') throw new Error('sealed: bad shape');
  const d = crypto.createDecipheriv('aes-256-gcm', keyOf(key), Buffer.from(msg.iv, 'base64')); d.setAAD(Buffer.from(INFO + '|' + dir));
  d.setAuthTag(Buffer.from(msg.tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(msg.ct, 'base64')), d.final()]).toString('utf8'));
}
const ITERS_MIN = 1000, ITERS_MAX = 2000000;
/* a job the wire carries: the password (a string, as the server always hashes it), the salt (hex string) and the iteration count */
function jobOk(j) { return !!j && typeof j.pass === 'string' && j.pass.length <= 4096 && typeof j.salt === 'string' && j.salt.length <= 256
  && Number.isInteger(j.iters) && j.iters >= ITERS_MIN && j.iters <= ITERS_MAX && typeof j.n === 'string' && j.n.length <= 64; }
function pbkdf2Job(pass, salt, iters, cb) { crypto.pbkdf2(pass, salt, iters, 32, 'sha256', cb); }
/* RFC 7914 section 11, PBKDF2-HMAC-SHA256 P="passwd" S="salt" c=1, first 32 bytes: a helper whose Node gives another answer never offers hashing */
const SELF_TEST = { pass: 'passwd', salt: 'salt', iters: 1 };
const SELF_TEST_HASH = '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc';
function selfTest() { try { return crypto.pbkdf2Sync(SELF_TEST.pass, SELF_TEST.salt, SELF_TEST.iters, 32, 'sha256').toString('hex') === SELF_TEST_HASH; } catch (e) { return false; } }
module.exports = { seal, open, jobOk, pbkdf2Job, selfTest, SELF_TEST, SELF_TEST_HASH, ITERS_MIN, ITERS_MAX };
