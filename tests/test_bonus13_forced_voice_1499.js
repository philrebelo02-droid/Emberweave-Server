'use strict';
// v1499 (Phil 6 Dec 2026): two changes to the first-run tutorial, headless (the page's own script in a Node VM via server/sim-host.js, no browser).
//  1. "the game must force Bonus 1-3": after the Stage 1-5 wishes the guided tutorial carries on into Bonus 1-3 (G.tutB13Guided) and is not finished
//     (tutDone false, first-run guides held, only the Bonus talk may play) until Bonus 1-3 is cleared and claimed. Saves whose earlier lessons were
//     all done before v1499 (no mark), skipped saves and finished saves are never forced. Soft-lock cases: server says cleared, a lost run,
//     signed out, Skip, Resume, the won result's Continue goes back to Start Here.
//  2. The Bonus guide talk is voiced in English: the 14 keys each map to an existing AAC file; a line's clip plays when the line shows and stops
//     when the player moves on or the bar closes; Voices off, volume 0, the master mute or another language = no audio.
// CONTROL: node tests/test_bonus13_forced_voice_1499.js <older emberweave-heroes.html> must FAIL (no tutB13Forced / FTUT_VOICE).
(async function main() {
const path = require('path'), vm = require('vm'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const HTML = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'emberweave-heroes.html');
let pass = 0, fail = 0;
const ck = (name, ok, detail) => { if (ok) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (detail !== undefined ? ' - ' + JSON.stringify(detail).slice(0, 400) : '')); } };
try {
  const host = require(path.join(ROOT, 'server/sim-host.js')).load(HTML);
  const SB = host.sandbox;
  const run = src => vm.runInContext(src, host.ctx);
  const src = fs.readFileSync(HTML, 'utf8');
  ck('the page defines the forced Bonus 1-3 step and the guide voices', run(`typeof tutB13Forced==='function'&&typeof tutB13Phase==='function'&&typeof tutB13AfterWin==='function'&&typeof ftutVoicePlay==='function'&&typeof FTUT_VOICE==='object'`));

  // a small fake DOM: no screen is covered, nothing is gated; the guide bar is a plain object tree
  const el = () => { const e = { textContent: '', innerHTML: '', dataset: {}, style: {}, src: '', onclick: null, onerror: null, _cls: new Set(),
    classList: { add: c => e._cls.add(c), remove: c => e._cls.delete(c), contains: c => e._cls.has(c), toggle: (c, on) => { if (on) e._cls.add(c); else e._cls.delete(c); } },
    _q: {}, querySelector(sel) { return this._q[sel] || (this._q[sel] = Object.assign(el(), { parentElement: this })); },   /* v1564: the guide still reads its frame as the picture's parentElement (78f0bee46) */ querySelectorAll() { return []; }, remove() { DOC._bar = null; }, getClientRects() { return []; }, appendChild() {}, setAttribute() {}, getAttribute() { return null; } }; return e; };
  const DOC = { _bar: null, body: { classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, appendChild(b) { DOC._bar = b; } },
    getElementById: id => (id === 'ftutBar' ? DOC._bar : null), querySelector: () => null, querySelectorAll: () => [], createElement: () => el(), documentElement: { lang: 'en' } };
  const keepDoc = SB.document; SB.document = DOC; SB._p2guard = false;
  // the Audio element: every one made is logged
  const auds = []; SB.Audio = function (u) { this.src = String(u); this.url = String(u); this.paused = true; this.muted = false; this.volume = 1; this.played = 0; this.stopped = 0;
    this.play = () => { this.paused = false; this.played++; return Promise.resolve(); }; this.pause = () => { this.paused = true; this.stopped++; }; this.removeAttribute = () => { this.src = ''; }; this.load = () => {}; auds.push(this); };
  // the parts of the game around the tutorial that draw or talk to the server
  run(`window.__shown=[]; show=function(n){ window.__shown.push(n); state=n; }; renderTutorial=function(){}; bannerMsg=function(){}; saveG=function(){}; saveGLocalOnly=function(){}; updateHubChrome=function(){}; updateMailBadges=function(){};
    ledgerSync=function(){}; ewFunnel=function(){}; pushSave=function(){ return Promise.resolve({ok:true}); }; window.__claims=[]; grantTutReward=function(r,id){ window.__claims.push(id); return Promise.resolve('ok'); };
    window.__api=[]; window.__bonusDone=false; api=function(p){ window.__api.push(p); return Promise.resolve(p==='/api/bonus/state'?{ok:true,done:window.__bonusDone?{'1-3':1}:{}}:{ok:true}); };
    ftutPlace=function(){}; _cloudReady=true;`);
  const IDS = run(`JSON.stringify(TUTORIAL_STEPS.map(s=>s.id))`); const STEPS = JSON.parse(IDS);
  ck('the list still has 15 steps, Bonus 1-3 last', STEPS.length === 15 && STEPS[14] === 'bonusclear', STEPS);
  const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
  const setSave = o => run(`(()=>{ const o=${JSON.stringify(o)}; for(const k of ['tutStarted','tutDone','tutSkipped','tutFocusStep','tutB13Guided','bonus13Clear']) delete G[k]; Object.assign(G,o);
    G.tutRewarded=o.tutRewarded||{}; G.campaignCleared=5; G.questChainStep=4; G.goldWishClicks=1; G.wishGemFirstDone=true; G.ftutSeen={}; G.ftutOff=false; checkTutorial._asked=1; state='home'; window.__shown.length=0; return true; })()`);
  const all = (but) => Object.fromEntries(STEPS.filter(id => !but.includes(id)).map(id => [id, true]));
  const S = () => JSON.parse(run(`JSON.stringify({done:!!G.tutDone,skipped:!!G.tutSkipped,started:!!G.tutStarted,guided:G.tutB13Guided||0,forced:tutB13Forced(),first:ftutFirstRun(),clear:G.bonus13Clear||0,b13:!!G.tutRewarded.bonusclear,shown:window.__shown.slice()})`));
  const allowed = (st, focus) => run(`(()=>{ state=${JSON.stringify(st)}; G.tutFocusStep=${JSON.stringify(focus)}; return ftutAllowed(); })()`);
  run(`ACC.token='tok'; ACC.id='u1';`);

  /* ---- 1. a new first-run player is guided into Bonus 1-3 ---- */
  setSave({ tutStarted: true, tutDone: false, tutSkipped: false, tutRewarded: all(['gemwish', 'bonusclear']) });
  let s = S(); ck('before the last Stage 1-5 lesson is claimed: the first-run tutorial runs, nothing is marked yet', s.first && !s.forced && !s.guided, s);
  await run(`claimTutorialStep('gemwish')`); await flush();
  s = S(); ck('claiming the free Diamond Wish lesson with the guide on carries the tutorial on into Bonus 1-3 (G.tutB13Guided)', s.guided === 1 && s.forced && s.first && !s.done, s);
  run(`checkTutorial()`); s = S(); ck('tutDone stays false while Bonus 1-3 is not cleared (checkTutorial)', !s.done && s.forced && !s.skipped && s.started, s);
  ck('the next lesson pointed at is Bonus 1-3 (town glow -> Campaign, Go on the list)', run(`(()=>{ G.tutFocusStep=null; const n=tutNextStep(); return n&&n.id==='bonusclear'&&!n.ready; })()`));
  ck('other feature guides stay held (as during every earlier lesson): ftutFirstRun() stays true, so ftutCheck offers only the Bonus talk', run(`ftutFirstRun()`) === true);
  ck('the Bonus talk may play on the map without a Go (walked in from town), and with the Go', allowed('campaign', null) === true && allowed('campaign', 'bonusclear') === true);
  ck('on the map only the Bonus guide is offered (ftutCheck: first-run = Bonus talk only)', /const only=ftutFirstRun\(\);[^\n]*\n[^\n]*\(!only\|\|x\.k==='bonus'\)/.test(src));
  ck('a claim before the clear pays nothing and keeps the step open', await run(`(async()=>{ window.__claims.length=0; await claimTutorialStep('bonusclear'); return window.__claims.length===0&&!G.tutRewarded.bonusclear&&!G.tutDone; })()`));
  /* a lost run: nothing changes, Continue does not leave the map; they retry */
  run(`state='campaign'; window.__shown.length=0;`);
  run(`tutB13AfterWin();`); s = S();
  ck('a lost Bonus 1-3 run (not cleared): still forced, nothing pulls the player off the map - they retry from the glowing plate', s.forced && !s.clear && s.shown.length === 0, s);
  ck('the won result\'s Continue is the only call back to Start Here (wired to a WON Bonus 1-3 only)', /close\.onclick=\(\)=>\{ overlay\.remove\(\); if\(won&&stage==='1-3'\) tutB13AfterWin\(\); \};/.test(src));
  /* a win */
  run(`G.bonus13Clear=1; state='campaign'; window.__shown.length=0; tutB13AfterWin();`); s = S();
  ck('after the win, Continue goes back to Start Here to claim (like the Stage 1-1..1-5 first wins)', s.shown.join() === 'tutorial' && !s.done, s);
  ck('the step is ready to claim', run(`(()=>{ const n=tutNextStep(); return !!(n&&n.id==='bonusclear'&&n.ready); })()`));
  await run(`claimTutorialStep('bonusclear')`); await flush(); s = S();
  ck('the claim finishes the tutorial: 15 / 15, tutDone, nothing forced any more, guides free', s.done && s.b13 && !s.forced && !s.first && allowed('market', null) === true, s);
  ck('the reward is still the server\'s step (no new reward, no number changed: TUT_BONUS13_GEMS 30)', run(`TUT_BONUS13_GEMS===30&&JSON.stringify(TUTORIAL_STEPS.find(s=>s.id==='bonusclear').reward)==='{"gems":30}'`) && /bonusclear:\{gems:TUT_BONUS13_GEMS\}/.test(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8')));

  /* ---- 2. old saves are not forced ---- */
  setSave({ tutStarted: true, tutDone: false, tutSkipped: false, tutRewarded: all(['bonusclear']) });
  run(`checkTutorial()`); s = S();
  ck('a v1442-v1498 save with the 14 earlier lessons done (no mark): NOT forced, guides play as before, the step stays an optional list item', !s.forced && !s.first && !s.guided && !s.done && !s.skipped && allowed('market', null) === true, s);
  run(`G.bonus13Clear=1; state='campaign'; tutB13AfterWin();`); s = S();
  ck('... and its Bonus 1-3 win does not pull it to Start Here', s.shown.length === 0, s);
  setSave({ tutStarted: true, tutDone: true, tutSkipped: false, tutRewarded: all(['bonusclear']) });
  run(`checkTutorial()`); s = S();
  ck('a save that finished the tutorial before v1442 (tutDone, 14 steps): the step comes back in own-pace mode as before, NOT forced', !s.forced && !s.first && s.skipped && !s.started && !s.guided, s);
  setSave({ tutStarted: false, tutDone: false, tutSkipped: true, tutRewarded: all(['gemwish', 'bonusclear']) });
  await run(`claimTutorialStep('gemwish')`); await flush(); s = S();
  ck('a player who skipped the tutorial and claims the last lesson at their own pace: NOT forced', !s.forced && !s.guided && !s.first, s);
  setSave({ tutStarted: true, tutDone: true, tutSkipped: false, tutRewarded: all([]) });
  run(`checkTutorial()`); s = S(); ck('a finished save (15 / 15): nothing forced', s.done && !s.forced && !s.first, s);

  /* ---- 3. no soft-lock ---- */
  setSave({ tutStarted: true, tutDone: false, tutSkipped: false, tutB13Guided: 1, tutRewarded: all(['bonusclear']) });
  run(`checkTutorial._asked=0; window.__bonusDone=true; checkTutorial();`); await flush(); s = S();
  ck('the server already has Bonus 1-3 cleared (/api/bonus/state): the step turns claimable at once', s.clear === 1 && run(`TUTORIAL_STEPS.find(s=>s.id==='bonusclear').done()`), s);
  run(`window.__bonusDone=false;`);
  setSave({ tutStarted: true, tutDone: false, tutSkipped: false, tutB13Guided: 1, tutRewarded: all(['bonusclear']) });
  run(`ACC.token=null;`);
  ck('signed out: no guide talk is started (nothing waits on the server), the game stays free to play', allowed('campaign', 'bonusclear') === false && S().forced);
  run(`ACC.token='tok';`);
  await run(`setTutorialGuideMode(true)`); s = S();
  ck('Skip on Start Here still works in the Bonus 1-3 step: own pace, nothing forced, guides free', s.skipped && !s.forced && !s.first && allowed('market', null) === true, s);
  await run(`setTutorialGuideMode(false)`); s = S();
  ck('Resume at the Bonus 1-3 step brings the guided step back (like resuming at any earlier lesson)', !s.skipped && s.started && s.forced && s.guided === 1, s);
  setSave({ tutStarted: true, tutDone: false, tutSkipped: true, tutRewarded: all(['bonusclear']) });
  await run(`setTutorialGuideMode(false)`); s = S();
  ck('an old own-pace save that taps Resume itself is guided into Bonus 1-3 (its own choice; never automatic)', s.forced && s.guided === 1, s);
  ck('Bonus 1-3 is open whenever the forced step is reached: its plate needs Normal 1-3, an earlier lesson (win13) of the same tutorial',
    /const bonusLocked=portalCleared\('normal'\)<\(\(ch-1\)\*STAGES_PER_CH\+slot\);/.test(src) && STEPS.indexOf('win13') < STEPS.indexOf('bonusclear') && run(`TUTORIAL_STEPS.find(s=>s.id==='win13').done.toString().includes('>=3')`));

  /* ---- 4. the Bonus talk voices ---- */
  const V = JSON.parse(run(`JSON.stringify(FTUT_VOICE)`));
  const want = ['bonus.1', 'bonus.2', 'bonus.3', 'bonus.4', 'bonus.5', 'bonus13a.1', 'bonus13b.1', 'bonus13b.2', 'bonus13c.1', 'bonus13cg.1', 'bonus13d.1', 'bonus13e.1', 'bonus13f.1', 'bonus13f.2'];
  ck('FTUT_VOICE has exactly the 14 Bonus talk lines', JSON.stringify(Object.keys(V).sort()) === JSON.stringify(want.slice().sort()), Object.keys(V));
  const EN = JSON.parse(src.match(/const EW_LANG_EN=(.*?);\r?\n/)[1]);
  const bad = want.filter(k => { const f = V[k] || ''; const p = path.join(ROOT, 'assets/audio', f.split('?')[0]);
    if (!/^voice\/guide\/[a-z0-9_]+\.m4a\?v=\d+$/.test(f) || !fs.existsSync(p) || !EN['ftut.' + k]) return true;
    const b = fs.readFileSync(p); return !(b.slice(4, 8).toString() === 'ftyp' && /^M4A/.test(b.slice(8, 12).toString()) && b.length > 8000 && b.length < 200 * 1024); });
  ck('each of the 14 keys has an English line and maps to an existing AAC .m4a under assets/audio/voice/guide/ with a ?v=', bad.length === 0, bad);
  // Phil 6 Dec: the on-screen English is the recorded script word for word (ChatGPT's manifest "text", 25 Nov)
  const SAID = ["A little detour? Clear a Normal stage like 1-3 and its Bonus stage opens beside it on the map.", "No stamina spent. No daily limit. Split your force across three roads and hold at least two.",
    "Beat a Bonus stage and it pays glyph fragments every hour. It can hold 36 hours' worth.", "See the bowl at the bottom left of the map? Tap it to collect your fragments.",
    "Bonus 1-3 is open. Tap its building on the map. Let's see how you hold three roads.", "Choose your squad. Bring up to fifteen heroes. We'll divide them among three roads.",
    "Top, Middle, Bottom. Drag a hero over, or tap the hero, then the road. All three fight at once.", "Five waves. Hold two roads at least.",
    "Need a closer look? Tap Zoom, pinch, or use the mouse wheel. Now you can see who's where.", "Need a closer look? Pinch or use the mouse wheel to bring the fight closer.",
    "A firebreak. Give each road still fighting one boon, then confirm.", "A road in trouble? Drag a hero across, or tap the hero, then the road. The boon goes with them.",
    "Hold all three for three stars. Two is a win. Lose a second road and it's over.", "Now for the good part: glyph fragments every hour. Claim them here or at the bowl at the map's bottom left."];
  const enPack = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang/en.json'), 'utf8'));
  ck('the 14 English lines (page and lang/en.json) are exactly what the voices say', want.every((k, i) => EN['ftut.' + k] === SAID[i] && enPack['ftut.' + k] === SAID[i]), want.filter((k, i) => EN['ftut.' + k] !== SAID[i]));
  ck('every language has its own text for the 14 lines (none left as the old English or the new English)', ['es', 'pt-BR', 'fr', 'de', 'it', 'nl', 'ru', 'tr', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'th', 'id', 'hi'].every(c => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'lang', c + '.json'), 'utf8')); return want.every((k, i) => d['ftut.' + k] && d['ftut.' + k] !== SAID[i]); }));
  ck('each clip is spoken by the line\'s own speaker (file name = FTUT_LINES speaker)', want.every(k => { const [g, n] = k.split('.'); return V[k].includes('_' + run(`FTUT_LINES[${JSON.stringify(g)}]`).split(',')[n - 1] + '.m4a'); }));
  ck('no guide clip is in the startup download (never preloaded, not in the service worker shell)', !/voice\/guide/.test((fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/const SHELL = \[[^\]]*\]/) || [''])[0]) && !/<link[^>]+voice\/guide/.test(src));
  run(`SND.cfg.voice.on=true; SND.cfg.voice.vol=0.9; SND_MUTE.on=false; LANG.cur='en';`);
  const play = k => { auds.length = 0; const r = run(`ftutVoicePlay(${JSON.stringify(k)})`); return { r, n: auds.length, a: auds[0] }; };
  let p = play('bonus.1');
  ck('English, Voices on: the line\'s clip plays at the Voices volume', p.r === true && p.n === 1 && p.a.src === '/assets/audio/' + V['bonus.1'] && p.a.played === 1 && Math.abs(p.a.volume - 0.9) < 1e-9 && p.a.muted === false, p.a && { src: p.a.src, vol: p.a.volume });
  ck('a line with no clip plays nothing (other guides stay text only)', play('market.1').n === 0);
  run(`SND_MUTE.on=true;`); p = play('bonus.2'); ck('master mute on: no audio is made', p.r === false && p.n === 0);
  run(`SND_MUTE.on=false; SND.cfg.voice.on=false;`); p = play('bonus.2'); ck('Voices off: no audio', p.r === false && p.n === 0);
  run(`SND.cfg.voice.on=true; SND.cfg.voice.vol=0;`); p = play('bonus.2'); ck('Voices volume 0: no audio', p.r === false && p.n === 0);
  run(`SND.cfg.voice.vol=0.9; LANG.cur='de';`); p = play('bonus.2'); ck('another language (German): text only, no audio', p.r === false && p.n === 0);
  run(`LANG.cur='qps';`); p = play('bonus.2'); ck('the dev pseudo-language: no audio', p.r === false && p.n === 0);
  run(`LANG.cur='en'; window._p2guard=true;`); p = play('bonus.2'); ck('a headless replay (_p2guard): no audio', p.r === false && p.n === 0);
  run(`window._p2guard=false;`);
  /* the real bar: start the Bonus talk, read it, and close it */
  auds.length = 0;
  run(`(()=>{ state='campaign'; FTUT.cur=null; ftutStart({k:'bonus',at:'campaign'}); })()`);
  const first = auds.slice();
  ck('the Bonus talk opens on line 1 and plays line 1\'s clip', first.length === 1 && first[0].src.endsWith(V['bonus.1']) && first[0].played === 1, first.map(a => a.src));
  run(`ftutAdvance()`);
  ck('Next: line 1 stops, line 2 plays', auds.length === 2 && auds[0].paused && auds[0].stopped >= 1 && auds[1].src.endsWith(V['bonus.2']) && !auds[1].paused, auds.map(a => [a.src, a.paused]));
  run(`SND_MUTE.on=true; sndMuteApply();`);
  ck('the master mute pressed mid-line mutes the playing clip', auds[1].muted === true);
  run(`SND_MUTE.on=false; sndMuteApply(); sndSet('voice',{on:false});`);
  ck('Voices turned off mid-line stops the clip', auds[1].paused && run(`_ftutVo.a===null`));
  run(`sndSet('voice',{on:true,vol:0.9}); ftutAdvance();`);
  const third = auds[2];
  run(`ftutEnd(true)`);
  ck('closing the bar (Skip / Got it) stops the clip', third && third.url.endsWith(V['bonus.3']) && third.paused && run(`_ftutVo.a===null&&FTUT.cur===null`), third && third.src);
  run(`SND_MUTE.on=true;`); auds.length = 0; run(`(()=>{ FTUT.cur=null; ftutStart({k:'bonus',at:'campaign'}); ftutAdvance(); ftutEnd(true); })()`);
  ck('muted: a whole Bonus talk shows its lines with no audio at all', auds.length === 0);
  run(`SND_MUTE.on=false; LANG.cur='en'; FTUT.cur=null;`);
  SB.document = keepDoc;
} catch (e) { fail++; console.log('  FAIL crashed: ' + String(e && e.stack || e).slice(0, 800)); }
console.log('test_bonus13_forced_voice_1499: ' + pass + ' checks passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
})();
