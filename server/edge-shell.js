'use strict';
/* v1490 EDGE CACHE (Phil 4 Dec 2026: "There should be almost nothing going through my internet except for having the servers themself
   up ... Make all downloads go through either their own internet or cloudfare").

   The game page (emberweave-heroes.html, ~6 MB, ~1.9 MB brotli) was answered from the house on every open after a deploy: Cloudflare
   never stores an HTML page by default (cf-cache-status DYNAMIC). This module turns that one file into
     - a SMALL SHELL (the html minus its big inline <script>/<style> blocks, ~40 KB) that still comes from the house, and
     - CHUNKS at /b/<BUILD_ID>/<sha256-16>.js|.css. A .js/.css path is stored by Cloudflare by default; the server sends them
       "public, max-age=31536000, immutable", so the edge (and the phone) keep them and the house sends each one once per deploy.
   Nothing on disk changes: emberweave-heroes.html stays the single source (the stamp, mirror_base, archive_gate, sim-host's
   replay from the <script> text and every test still read the same file). The split is made in memory from the file's bytes.

   SAME BEHAVIOUR. Each moved block becomes, in the same place, an external classic script (parser-blocking, run in document order,
   same global scope) or a <link rel=stylesheet> (same cascade position). The small head scripts (server switch, request timeout)
   stay inline and still run first. inlineBack() puts the blocks back, and the tests prove it rebuilds the file byte for byte.

   NO STALE OR MIXED BUILD. A chunk URL carries the page's BUILD_ID and the sha256 of its own bytes, so (a) every deploy (a new
   BUILD_ID) changes every chunk URL, and (b) a URL can only ever stand for one exact content: the server answers a chunk only if
   that hash is in a split it made from a real file, otherwise 404 (no-store). Other same-origin scripts in the shell get
   &eb=<BUILD_ID>-<sha256-10 of the file>; the server answers immutable only when the file on disk still has that hash, otherwise
   404 - never a newer file under an older page's URL. A 404 fires the shell's guard: reload once (gets the current shell), then
   /play?ew_full=1 (the original one-file page, served from the house as before). */
const crypto = require('crypto');

const MOVE_MIN = 8192;                 // inline blocks at least this many bytes move out; smaller ones stay inline
const IMMUTABLE = 'public, max-age=31536000, immutable';
const GUARD_KEY = 'ew_edge_retry';
/* Cloudflare's default cached extensions include these (checked live 4 Dec 2026: .js/.css/.bin MISS -> HIT; .json/.glb/.m4a/.html DYNAMIC). */
const EDGE_EXT = new Set(['js', 'css', 'bin', 'webp', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'mp3', 'mp4', 'webm', 'ogg', 'woff', 'woff2', 'ttf', 'otf', 'ico', 'avif', 'flac']);
/* Files whose extension Cloudflare does NOT store by default are also served at <path>.bin (same bytes, same type). */
const ALIAS_EXT = new Set(['json', 'glb', 'gltf', 'm4a', 'wav']);

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
function buildIdOf(text) { const m = /const\s+BUILD_ID\s*=\s*['"]([^'"]+)['"]/.exec(String(text)); return m && /^[A-Za-z0-9._-]{1,40}$/.test(m[1]) ? m[1] : null; }

function guardHtml(build) {
  /* __ewChunkFail(el, probe): a /b/ chunk that did not load -> the game cannot run, recover now. An eb-tagged script (probe=1) recovers
     only when the server says 404 (the page is older than the files); a dropped request keeps the old tolerance (fold-viewport's own
     fallback etc.). Recovery: reload once (the current shell), then the one-file page (?ew_full=1). */
  return '<script>/* v1490 edge shell guard */window.__ewChunkFail=function(el,probe){' +
    'function go(){if(window.__ewChunkFailing)return;window.__ewChunkFailing=1;' +
    'try{var k="' + GUARD_KEY + '";if(sessionStorage.getItem(k)!=="' + build + '"){sessionStorage.setItem(k,"' + build + '");location.reload();return;}}catch(e){}' +
    'try{var u=new URL(location.href);if(u.searchParams.get("ew_full")!=="1"){u.searchParams.set("ew_full","1");location.replace(u.href);}}catch(e){}}' +
    'if(!probe)return go();try{fetch(el.src,{cache:"no-store"}).then(function(r){if(r.status===404)go();},function(){});}catch(e){}};</script>';
}

/* split(htmlBuffer, {build, fileTag}) -> {build, shell:Buffer, chunks:Map(name -> {buf, type}), moved:[{name, kind, bytes}], tagged:[{src, eb}]}
   fileTag(pathname) -> sha256-10 of the file the server would answer for that same-origin script, or null (left as it is). */
function split(html, opts) {
  opts = opts || {};
  const text = Buffer.isBuffer(html) ? html.toString('utf8') : String(html);
  const build = opts.build || buildIdOf(text) || ('dev-' + sha256(text).slice(0, 12));
  const fileTag = typeof opts.fileTag === 'function' ? opts.fileTag : () => null;
  const chunks = new Map(), moved = [], tagged = [];
  const re = /<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi;
  let out = '', last = 0, m;
  while ((m = re.exec(text))) {
    if (!m[1]) continue;                                   // an HTML comment: left exactly as it is
    const tag = m[1].toLowerCase(), attrs = m[2] || '', body = m[3];
    let rep = null;
    if (tag === 'script' && /\ssrc\s*=/i.test(attrs)) {
      const sm = /(\ssrc=)(["'])(\/(?!\/)[^"'?#]*)(\?[^"'#]*)?\2/i.exec(attrs);
      const t = sm ? fileTag(sm[3]) : null;
      if (sm && t) {
        const eb = build + '-' + t;
        const src = sm[3] + (sm[4] ? sm[4] + '&amp;' : '?') + 'eb=' + eb;
        const a2 = attrs.slice(0, sm.index) + sm[1] + sm[2] + src + sm[2] + ' onerror="__ewChunkFail(this,1)"' + attrs.slice(sm.index + sm[0].length);
        rep = '<' + m[0].slice(1, 1 + m[1].length) + a2 + '>' + body + m[0].slice(m[0].lastIndexOf('</'));
        tagged.push({ src: sm[3] + (sm[4] || ''), eb });
      }
    } else if (Buffer.byteLength(body) >= MOVE_MIN) {
      const plain = tag === 'style' ? attrs.trim() === '' : (attrs.trim() === '' || /^type=(["'])text\/javascript\1$/i.test(attrs.trim()));
      if (plain) {
        const ext = tag === 'script' ? 'js' : 'css', buf = Buffer.from(body, 'utf8'), name = sha256(buf).slice(0, 16) + '.' + ext;
        chunks.set(name, { buf, type: ext === 'js' ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
        moved.push({ name, kind: tag, bytes: buf.length });
        const url = '/b/' + build + '/' + name;
        rep = ext === 'js' ? '<script src="' + url + '" onerror="__ewChunkFail(this)"></script>'
                           : '<link rel="stylesheet" href="' + url + '" onerror="__ewChunkFail(this)">';
      }
    }
    if (rep !== null) { out += text.slice(last, m.index) + rep; last = m.index + m[0].length; }
  }
  out += text.slice(last);
  /* the guard goes first in <head> (right after <meta charset>) so it exists before any tag that may call it */
  const g = guardHtml(build);
  const cm = /<meta\s+charset=[^>]*>/i.exec(out) || /<head[^>]*>/i.exec(out);
  out = cm ? out.slice(0, cm.index + cm[0].length) + g + out.slice(cm.index + cm[0].length) : g + out;
  return { build, shell: Buffer.from(out, 'utf8'), chunks, moved, tagged };
}

/* inlineBack(shell, chunks) -> the original html text (the proof that nothing but the transport changed) */
function inlineBack(shell, chunks) {
  let s = Buffer.isBuffer(shell) ? shell.toString('utf8') : String(shell);
  s = s.replace(/<script>\/\* v1490 edge shell guard \*\/[\s\S]*?<\/script>/, '');
  s = s.replace(/<script src="\/b\/[^/"]+\/([0-9a-f]{16}\.js)" onerror="__ewChunkFail\(this\)"><\/script>/g, (_, n) => '<script>' + chunks.get(n).buf.toString('utf8') + '</script>');
  s = s.replace(/<link rel="stylesheet" href="\/b\/[^/"]+\/([0-9a-f]{16}\.css)" onerror="__ewChunkFail\(this\)">/g, (_, n) => '<style>' + chunks.get(n).buf.toString('utf8') + '</style>');
  s = s.replace(/(\ssrc=["'][^"']*?)(?:&amp;|\?)eb=[A-Za-z0-9._-]+-[0-9a-f]{10}(["']) onerror="__ewChunkFail\(this,1\)"/g, '$1$2');
  return s;
}

/* eb=<build>-<sha256-10>: true when the file's bytes still have that hash (the URL can only ever mean these bytes) */
function ebMatches(eb, buf) { const m = /^[A-Za-z0-9._-]{1,40}-([0-9a-f]{10})$/.exec(String(eb || '')); return !!m && sha256(buf).slice(0, 10) === m[1]; }

/* /assets/x.glb.bin -> assets/x.glb (only for ALIAS_EXT; anything else -> null) */
function aliasTarget(rel) { const m = /^(.+\.([a-z0-9]+))\.bin$/i.exec(String(rel)); return m && ALIAS_EXT.has(m[2].toLowerCase()) ? m[1] : null; }

module.exports = { split, inlineBack, ebMatches, aliasTarget, buildIdOf, MOVE_MIN, IMMUTABLE, EDGE_EXT, ALIAS_EXT, GUARD_KEY };
