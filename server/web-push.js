'use strict';
/* vNEXT NOTIFICATIONS (Phil 12 Dec 2026: "we need to add a notification system that can be toggled on and off, and put it in settings").
   Standard Web Push, no extra package: a VAPID-signed request (RFC 8292) carrying an aes128gcm-encrypted body (RFC 8291 / RFC 8188).
   The phone's browser (Chrome in the Android app) hands us a subscription {endpoint, keys:{p256dh, auth}}; we encrypt the message so only
   that browser can read it and POST it to the endpoint (Google's / Mozilla's / Apple's push service). No Firebase project is needed.
   Keys come from the environment only (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY, base64url; VAPID_SUBJECT mailto: or https:). Never commit them.
   `node tools/vapid_keys.js` prints a fresh pair for the server's env file. */
const crypto=require('crypto');

const b64u=b=>Buffer.from(b).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64u=s=>Buffer.from(String(s||'').replace(/-/g,'+').replace(/_/g,'/'),'base64');
const hmac=(key,data)=>crypto.createHmac('sha256',key).update(data).digest();

/* a key pair for the server's env (tools/vapid_keys.js); public = 65-byte uncompressed P-256 point, private = 32-byte scalar */
function generateVapidKeys(){ const e=crypto.createECDH('prime256v1'); e.generateKeys(); return {publicKey:b64u(e.getPublicKey()),privateKey:b64u(e.getPrivateKey())}; }

/* null when the env is missing or wrong (push is then simply off; the in-game toasts still work) */
function vapidFromEnv(env){ env=env||process.env;
  const pub=String(env.VAPID_PUBLIC_KEY||'').trim(), prv=String(env.VAPID_PRIVATE_KEY||'').trim();
  const subject=String(env.VAPID_SUBJECT||'').trim()||'mailto:support@emberweaveheroes.com';
  if(!pub||!prv) return null;
  try{ const P=unb64u(pub), d=unb64u(prv); if(P.length!==65||P[0]!==4||d.length!==32) return null;
    const key=crypto.createPrivateKey({key:{kty:'EC',crv:'P-256',x:b64u(P.subarray(1,33)),y:b64u(P.subarray(33,65)),d:b64u(d)},format:'jwk'});
    // the pair must match: sign + verify once
    const pk=crypto.createPublicKey({key:{kty:'EC',crv:'P-256',x:b64u(P.subarray(1,33)),y:b64u(P.subarray(33,65))},format:'jwk'});
    const sig=crypto.sign('sha256',Buffer.from('vapid-check'),{key,dsaEncoding:'ieee-p1363'});
    if(!crypto.verify('sha256',Buffer.from('vapid-check'),{key:pk,dsaEncoding:'ieee-p1363'},sig)) return null;
    if(!/^(mailto:|https:\/\/)/.test(subject)) return null;
    return {publicKey:pub,key,subject}; }catch(e){ return null; } }

/* RFC 8292: Authorization: vapid t=<ES256 JWT>, k=<public key> - the audience is the push service's origin */
function vapidHeader(vapid,endpoint,nowMs){ const aud=new URL(endpoint).origin, exp=Math.floor((nowMs||Date.now())/1000)+12*3600;
  const h=b64u(JSON.stringify({typ:'JWT',alg:'ES256'})), p=b64u(JSON.stringify({aud,exp,sub:vapid.subject}));
  const sig=crypto.sign('sha256',Buffer.from(h+'.'+p),{key:vapid.key,dsaEncoding:'ieee-p1363'});
  return 'vapid t='+h+'.'+p+'.'+b64u(sig)+', k='+vapid.publicKey; }

/* RFC 8291 (aes128gcm). `opts.salt` / `opts.asKeys` only for tests. One record (our payloads are < 3 KB). */
function encrypt(payload,sub,opts){ opts=opts||{};
  const uaPublic=unb64u(sub&&sub.keys&&sub.keys.p256dh), authSecret=unb64u(sub&&sub.keys&&sub.keys.auth);
  if(uaPublic.length!==65||uaPublic[0]!==4||authSecret.length<16) throw new Error('bad subscription keys');
  const as=crypto.createECDH('prime256v1'); if(opts.asPrivate) as.setPrivateKey(opts.asPrivate); else as.generateKeys();
  const asPublic=as.getPublicKey(), ecdhSecret=as.computeSecret(uaPublic);
  const prkKey=hmac(authSecret,ecdhSecret);
  const ikm=hmac(prkKey,Buffer.concat([Buffer.from('WebPush: info\0'),uaPublic,asPublic,Buffer.from([1])]));
  const salt=opts.salt||crypto.randomBytes(16), prk=hmac(salt,ikm);
  const cek=hmac(prk,Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'),Buffer.from([1])])).subarray(0,16);
  const nonce=hmac(prk,Buffer.concat([Buffer.from('Content-Encoding: nonce\0'),Buffer.from([1])])).subarray(0,12);
  const c=crypto.createCipheriv('aes-128-gcm',cek,nonce);
  const body=Buffer.concat([c.update(Buffer.concat([Buffer.from(payload),Buffer.from([2])])),c.final(),c.getAuthTag()]);
  const head=Buffer.alloc(21); salt.copy(head,0); head.writeUInt32BE(4096,16); head[20]=asPublic.length;
  return Buffer.concat([head,asPublic,body]); }

/* the receiving side (what the phone's browser does) - used by the tests to prove the message decrypts and holds only what it should */
function decrypt(buf,uaPrivate,authSecret){ const salt=buf.subarray(0,16), idlen=buf[20], asPublic=buf.subarray(21,21+idlen), ct=buf.subarray(21+idlen);
  const ua=crypto.createECDH('prime256v1'); ua.setPrivateKey(uaPrivate); const uaPublic=ua.getPublicKey(), ecdhSecret=ua.computeSecret(asPublic);
  const prkKey=hmac(authSecret,ecdhSecret);
  const ikm=hmac(prkKey,Buffer.concat([Buffer.from('WebPush: info\0'),uaPublic,asPublic,Buffer.from([1])]));
  const prk=hmac(salt,ikm);
  const cek=hmac(prk,Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'),Buffer.from([1])])).subarray(0,16);
  const nonce=hmac(prk,Buffer.concat([Buffer.from('Content-Encoding: nonce\0'),Buffer.from([1])])).subarray(0,12);
  const d=crypto.createDecipheriv('aes-128-gcm',cek,nonce); d.setAuthTag(ct.subarray(ct.length-16));
  const pt=Buffer.concat([d.update(ct.subarray(0,ct.length-16)),d.final()]);
  let end=pt.length-1; while(end>=0&&pt[end]===0) end--; if(pt[end]!==2) throw new Error('bad padding'); return pt.subarray(0,end).toString('utf8'); }

/* Only real push services are ever called (an endpoint is player-supplied: no request to any other host - no SSRF). The test adds its own
   local host through NOTIFY_PUSH_HOSTS. */
const PUSH_HOSTS=[/^fcm\.googleapis\.com$/,/^android\.googleapis\.com$/,/^updates\.push\.services\.mozilla\.com$/,/^[a-z0-9-]+\.push\.apple\.com$/,/^web\.push\.apple\.com$/,/^[a-z0-9.-]+\.notify\.windows\.com$/];
function endpointOk(endpoint,extraHosts){ let u; try{ u=new URL(String(endpoint||'')); }catch(e){ return false; }
  if(String(endpoint).length>1024) return false;
  const extra=String(extraHosts||'').split(',').map(s=>s.trim()).filter(Boolean);
  if(extra.includes(u.host)&&(u.protocol==='http:'||u.protocol==='https:')) return true;
  if(u.protocol!=='https:'||u.port||u.username||u.password) return false;
  return PUSH_HOSTS.some(re=>re.test(u.hostname)); }

/* POST one message. Resolves {status, gone} - gone = the subscription is dead (404/410) and should be dropped. Never throws. */
async function send(sub,payload,vapid,o){ o=o||{};
  try{ const body=encrypt(payload,sub);
    const headers={'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream','TTL':String(o.ttl==null?3600:o.ttl|0),
      'Urgency':o.urgency||'normal','Authorization':vapidHeader(vapid,sub.endpoint)};
    if(o.topic&&/^[A-Za-z0-9_-]{1,32}$/.test(o.topic)) headers.Topic=o.topic;   // a newer message with the same topic replaces an undelivered one
    const r=await fetch(sub.endpoint,{method:'POST',headers,body,signal:AbortSignal.timeout(o.timeoutMs||10000),redirect:'error'});
    try{ await r.arrayBuffer(); }catch(e){}
    return {status:r.status,gone:r.status===404||r.status===410}; }
  catch(e){ return {status:0,gone:false,error:String(e&&e.message||e).slice(0,120)}; } }

module.exports={generateVapidKeys,vapidFromEnv,vapidHeader,encrypt,decrypt,endpointOk,send,b64u,unb64u};
