// v1528 small-fix batch (no game-rule change):
//  (1) the chat box is built once, often before the language pack is in - its title, 'Say something…' and Send stayed English. They now carry
//      data-i18n / data-i18n-ph, so langApply() (run by langRefresh on every pack load) re-translates them. Checked by running the page's own
//      langApply() on a fake chat box in every language. CONTROL: the old markup (no data-i18n) stays English.
//  (2) names: every box where a NEW name is typed takes 10 letters (CHAR_NAME_MAX); the Account screen box is also the sign-in box (older
//      names up to 16 still sign in, v1510), so it keeps 16 and Register refuses 11+ at once with err.names_max_chars. The server text
//      'Names are 10 characters at most.' now has that code (pattern, {n}).
//  (3) four refusals that had no code have one, translated in all 16 language files.
//  (4) the Auto Pray route comment matches the code (opens at TEMPLE.CONFIG.AUTO_PRAY_TEMPLE, not 'Temple 12').
//  (5) patchnotes-sources: every 1.9.72 item names its SHIPPED note.
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');
let pass=0,fail=0; const ok=(c,m,d)=>{ if(c){ pass++; console.log('  ok   '+m); } else { fail++; console.log('  FAIL '+m+(d?' - '+String(d).slice(0,300):'')); } };
const html=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8'), server=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
const EC=require(path.join(ROOT,'server','error-codes.js'));
const CODES=['en','es','pt-BR','fr','de','it','nl','ru','tr','ja','ko','zh-Hans','zh-Hant','th','id','hi'];
const packs={}; for(const c of CODES) packs[c]=JSON.parse(fs.readFileSync(path.join(ROOT,'lang',c+'.json'),'utf8'));
const EN=JSON.parse(html.match(/const EW_LANG_EN=(\{.*?\});\r?\n/)[1]);

/* (1) chat box */
const cw=html.slice(html.indexOf('function ensureChatWidget(){'),html.indexOf('function openWhisper('));
ok(/<span data-i18n="chat\.title">\$\{t\('chat\.title'\)\}<\/span>/.test(cw),'chat title carries data-i18n="chat.title"');
ok(/<input id="cwInput"[^>]*data-i18n-ph="chat\.say_something"/.test(cw),'chat input carries data-i18n-ph="chat.say_something"');
ok(/<button class="btn sm" id="cwSend" data-i18n="common\.send">/.test(cw),'Send button carries data-i18n="common.send"');
const applySrc=html.match(/\nfunction langApply\(root\)\{[\s\S]*?\n  root\.querySelectorAll\('\[data-i18n-fit\]'\)\.forEach\(langFit\); \}/);
ok(!!applySrc,'found the page\'s langApply()');
function fakeBox(markup){ // the three chat elements as the markup builds them (English first), with the attributes the markup gives them
  const els=[]; const re=/<(span|input|button)\b([^>]*)>([^<]*)/g; let m;
  while((m=re.exec(markup))){ const attrs={}; m[2].replace(/([\w-]+)="([^"]*)"/g,(_,k,v)=>{ attrs[k]=v; });
    if(!(attrs.id==='cwInput'||attrs.id==='cwSend'||/chat\.title/.test(m[0]))) continue;
    els.push({id:attrs.id||'title',textContent:m[1]==='input'?'':m[3],attrs,hasAttribute(k){ return k in this.attrs; },getAttribute(k){ return this.attrs[k]; },setAttribute(k,v){ this.attrs[k]=v; },style:{}}); }
  return {els,querySelectorAll(sel){ const k=sel.replace(/^\[|\]$/g,''); return els.filter(e=>k in e.attrs); }}; }
function translatedBox(markup,code){
  const en=markup.replace(/\$\{t\('([\w.]+)'(?:,[^)]*)?\)\}/g,(_,k)=>EN[k]);
  const root=fakeBox(en); const ctx=vm.createContext({LANG:{cur:code},t:k=>packs[code][k]||EN[k],langFit:()=>{}});
  vm.runInContext(applySrc[0],ctx); ctx.langApply(root);
  const g=id=>root.els.find(e=>e.id===id)||{attrs:{}};
  return {title:g('title').textContent,ph:g('cwInput').attrs.placeholder,send:g('cwSend').textContent}; }
if(applySrc){ const bad=[];
  for(const c of CODES.slice(1)){ const r=translatedBox(cw,c);
    if(r.title!==packs[c]['chat.title']||r.ph!==packs[c]['chat.say_something']||r.send!==packs[c]['common.send']) bad.push(c+':'+JSON.stringify(r)); }
  ok(bad.length===0,'after a pack loads, the chat title, placeholder and Send are in that language (15 languages)',bad.slice(0,3).join(' | '));
  const old=cw.replace('<span data-i18n="chat.title">${t(\'chat.title\')}</span>','<span>${t(\'chat.title\')}</span>').replace(' data-i18n-ph="chat.say_something"','').replace(' data-i18n="common.send"','');
  const r=translatedBox(old,'de');
  ok(r.ph===EN['chat.say_something']&&r.send===EN['common.send'],'CONTROL: the old markup (no data-i18n) stays English after the German pack loads ('+r.ph+' / '+r.send+')'); }
ok(CODES.slice(1).every(c=>packs[c]['chat.say_something']&&packs[c]['chat.say_something']!==EN['chat.say_something']&&packs[c]['common.send']),'chat.say_something and common.send are translated in all 15 packs');

/* (2) names */
ok(/const CHAR_NAME_MAX=10;/.test(server),'the server takes new names of 10 letters at most');
{ const i=EC.errorInfo('Names are 10 characters at most.'); ok(i&&i.code==='names_max_chars'&&i.vars&&i.vars.n==='10','the server text "Names are 10 characters at most." has code names_max_chars {n:10}',JSON.stringify(i)); }
ok(CODES.every(c=>typeof packs[c]['err.names_max_chars']==='string'&&packs[c]['err.names_max_chars'].includes('{n}')),'err.names_max_chars is in all 16 language files with {n}');
{ const boxes=[...html.matchAll(/inp\('agName','text',t\('set\.username'\),'off',' maxlength="(\d+)"'\)/g)].map(m=>m[1]);
  ok(boxes.length===2&&boxes.every(v=>v==='10'),'the two sign-up boxes (agName: create, guest keep-progress) take 10 letters ('+boxes+')');
  ok(/inp\('agName','text',t\('set\.username'\),'username',' maxlength="16"'/.test(html),'the sign-in box (agName, autocomplete username) keeps 16 - older names still sign in');
  ok(/<input id="acgName"[^>]*maxlength="10"/.test(html),'guest -> account box (acgName) takes 10 letters');
  ok(/<input id="pfNameInput" maxlength="10"/.test(html),'rename box (pfNameInput) takes 10 letters'); }
{ const acc=html.slice(html.indexOf('function renderAccount(){'),html.indexOf('// shown when an account was flagged for password recovery'));
  ok(/<input id="acName"[^>]*maxlength="16"/.test(acc),'Account screen box (acName) keeps 16 - it is also the sign-in box for older names');
  ok(/if\(isReg&&name\.length>10\)\{ const m=b\.querySelector\('#acMsg'\); if\(m\) m\.textContent=t\('err\.names_max_chars',\{n:10\}\); return; \}/.test(acc)&&
     acc.indexOf('if(isReg&&name.length>10)')<acc.indexOf("api(path,'POST'"),'Register on that box refuses an 11+ letter name at once, in the player\'s language, before any server call');
  ok(!/if\(name\.length>10\)|if\(!isReg&&name\.length>10\)/.test(acc),'Log in on that box is not limited to 10 (older names still sign in)'); }

/* (3) refusal codes */
const four={'An earlier save failed - settled again in order.':'save_failed_settled_again','Group Attack has no leader account.':'group_attack_no_leader','Unknown arrival.':'unknown_arrival','No picture.':'no_picture'};
for(const [t,code] of Object.entries(four)){ const i=EC.errorInfo(t);
  ok(i&&i.code===code&&server.includes("error:'"+t+"'")&&CODES.every(c=>typeof packs[c]['err.'+code]==='string'&&packs[c]['err.'+code].trim())&&EN['err.'+code]===t,
    '"'+t+'" -> '+code+', translated in all 16 language files and in the page\'s English',JSON.stringify(i)); }

/* (3b) the page's copies match the files (what test_lang_step1 checks, without its browser part) */
{ const crypto=require('crypto'); const V=JSON.parse(html.match(/const EW_LANG_V=(\{[^}]*\});/)[1]), CV=JSON.parse(html.match(/\nconst EW_LANG_CV=(\{[^}]*\});/)[1]);
  const h=f=>crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT,'lang',f),'utf8')).digest('hex').slice(0,8);
  ok(JSON.stringify(EN)===JSON.stringify(packs.en),'the page\'s inline English equals lang/en.json');
  const badV=CODES.filter(c=>V[c]!==h(c+'.json')); ok(badV.length===0,'EW_LANG_V is the hash of every lang/<code>.json',badV.join(','));
  const badCV=Object.keys(CV).filter(c=>CV[c]!==h((c==='qps'?'en-XA':c)+'.content.json')); ok(Object.keys(CV).length===16&&badCV.length===0,'EW_LANG_CV is the hash of every content pack (+ en-XA as qps)',badCV.join(',')); }

/* (3c) the feedback box stops at the 2,000 characters the server keeps (it was cut silently) */
ok(/<textarea id="rpText" maxlength="2000"/.test(html)&&/const text=\(b\.text\|\|''\)\.toString\(\)\.slice\(0,2000\); if\(!text\.trim\(\)\) return send\(res,400,\{error:'Report is empty'\}\);/.test(server),'the feedback box (rpText) takes 2,000 characters - what /api/report keeps');

/* (4) Auto Pray comment */
const TEMPLE=require(path.join(ROOT,'server','temple-of-ash.js'));
const cfg=TEMPLE.CONFIG||{};
ok(!/AUTO PRAY at Temple 12/.test(server),'the stale "AUTO PRAY at Temple 12" comment is gone');
{ const line=server.slice(server.indexOf("if(p==='/api/temple/auto'){"),server.indexOf("const key=String(b.heroKey||''),tier=String(b.tier||''),count=Math.floor(+b.count||0);"));
  ok(/AUTO_PRAY_TEMPLE \(1 since v1306/.test(line)&&cfg.AUTO_PRAY_TEMPLE===1&&/AUTO_PRAY_MAX \(10\)/.test(line)&&cfg.AUTO_PRAY_MAX===10,'the Auto Pray comment names what the code uses (opens at Temple level '+cfg.AUTO_PRAY_TEMPLE+', up to '+cfg.AUTO_PRAY_MAX+' prayers)'); }

/* (5) patch note sources */
{ const s=JSON.parse(fs.readFileSync(path.join(ROOT,'patchnotes-sources.json'),'utf8')); const e=s.patches.find(p=>p.ver==='1.9.72');
  ok(e&&e.items.length>0&&e.items.every(x=>x.shipped==='SHIPPED-v1527-guild-duel-servers-notifications-13-12-2026.md'),'patchnotes-sources 1.9.72: every item names SHIPPED-v1527-guild-duel-servers-notifications-13-12-2026.md');
  /* v1529: later notes sit above it now - the note must EXIST in the feed with its sources entry, not be first */
  const n=JSON.parse(fs.readFileSync(path.join(ROOT,'patchnotes.json'),'utf8')).patches.find(p=>p.ver==='1.9.73');
  ok(!!n&&!!s.patches.find(p=>p.ver==='1.9.73'),'patch note 1.9.73 is in the feed and has its sources entry'); }
console.log('\n'+pass+' passed, '+fail+' failed'); process.exit(fail?1:0);
