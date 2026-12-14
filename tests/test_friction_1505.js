// v1505 smoothness batch (Phil 7 Dec: "even more smooth"; Kimi SMOOTHNESS FRICTION F1/F2, Ember SMOOTHNESS TAPS R10).
// 1) Wish history names WHICH glyph (server writes it after '|', the label shows it; older rows still read as before).
// 2) Wishing Pool: while the pool state is missing it says Loading / could not reach + Try again, instead of six grey buttons.
// 4) Market: an owned hero's fragment offer shows the fragments held and the next star step's cost (was a bare 'Owned').
// 5) Shady Market: War Chest greys at the 25-a-day cap (count now in the ledger), 3 shields grey at 99 held - each with its reason.
// 3) Forge Temper: too little Forge Dust greys x1 / x10 and says why before the tap; a greyed button does not queue a temper.
const fs=require('fs'), path=require('path'), vm=require('vm');
const ROOT=path.join(__dirname,'..'), src=fs.readFileSync(path.join(ROOT,'emberweave-heroes.html'),'utf8'), srv=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
let P=0,F=0; const ck=(n,c,x)=>{ if(c){P++;console.log('  ok   '+n);} else {F++;console.log('  FAIL '+n+(x?' - '+x:''));} };
const a=src.indexOf('function wishResultLabel('), b=src.indexOf('\nasync function wishShowHistory(',a);
const ctx={ String, ewT:(k,o)=>k+(o?JSON.stringify(o):''), escapeHTML:s=>String(s), langDesc:s=>'L('+s+')', HERO_TYPES:{vael:{name:'Vael'}}, STAM_ITEM_NAME:'x' };
vm.runInNewContext(src.slice(a,b)+'\nthis.L=wishResultLabel;',ctx);
const fr=ctx.L('glyphFrag|Blue Ember Fragment'), fu=ctx.L('glyphFull:vael|Purple|Storm Sigil');
ck('a glyph-fragment row names the fragment', fr.includes('wish.glyph_fragments')&&fr.includes('L(Blue Ember Fragment)'), fr);
ck('a full-glyph row names the tier and the glyph', fu.includes('wish.full_glyph')&&fu.includes('Purple')&&fu.includes('L(Storm Sigil)'), fu);
ck('older rows without a name still read as before', ctx.L('glyphFrag')==='wish.glyph_fragments'&&ctx.L('glyphFull')==='hero.glyph'&&ctx.L('hero:vael').includes('Vael'));
ck('the server writes the glyph after | in the history', /r\.type==='glyphFull'\?'\|'\+\(r\.tier\|\|''\)\+'\|'\+\(r\.name\|\|''\):r\.type==='glyphFrag'\?'\|'\+\(r\.displayName\|\|r\.key\|\|''\)/.test(srv));
ck('a failed pool read is remembered (_poolFailAt) and cleared on success', /_poolFailAt=Date\.now\(\); return null; \}/.test(src)&&/_poolAt=Date\.now\(\); _poolFailAt=0;/.test(src));
{ /* v1531: the pill also stays away while the pool is drawn from its kept state (its buttons are off until the server answers) */
  const w=Math.max(src.indexOf("${poolReady?'':`<div class=\"wpsWait\""),src.indexOf("${(poolReady||(POOLSRV&&POOLSRV._kept&&!_poolFailAt))?'':`<div class=\"wpsWait\"")), seg=w<0?'':src.slice(w,w+700);
  ck('the pool shows Loading or could-not-reach + Try again while its state is missing', w>0&&seg.includes("_poolFailAt?escapeHTML(t('auth2.err_no_server_retry'))")&&seg.includes('id="wpsRetry"')&&seg.includes("escapeHTML(t('common.loading'))"), seg.slice(0,120)); }
ck('Try again clears the wait and asks again', /#wpsRetry'\); if\(wr\) wr\.onclick=\(\)=>\{ _poolFailAt=0; renderWishing\(\); \}/.test(src));
ck('Temper buttons grey with the Forge Dust reason when dust is short', /short=\(FORGE\.st\.dust\|\|0\)<cost/.test(src)&&/data-tu="1"\$\{short\?' disabled':''\}/.test(src)&&/data-tu="10"\$\{short\?' disabled':''\}/.test(src)&&/short\?`[^`]*err\.gear_dust_cost',\{dust:cost\}/.test(src));
ck('a greyed Temper button does not queue a temper', /closest\('\[data-tu\]'\); if\(!b\|\|b\.disabled\) return;/.test(src));
ck('an owned hero Market offer shows fragments held + next star cost', /t\('market\.owned'\)\+' · '\+\(heroStars\(it\.hero\)<MAX_STARS\?t\('hero\.frag_next_pip'/.test(src));   /* v1533: the daily shop card (it = the slot) */
ck('the ledger reports War Chests bought today and the cap', /shop:\(function\(\)\{ try\{ const sh=shopState\(u\); return \{ food:sh\.food\|0, gold:sh\.gold\|0, warchest:sh\.warchest\|0, warchestMax:25,/.test(srv));
ck('the client keeps the War Chest count from the ledger', src.includes("if(st.shop.warchest!=null){ G.warchestBuys=st.shop.warchest|0; G.warchestMax=st.shop.warchestMax|0||25; }"));
/* v1533: the War Chest is the Shady Market's fixed card (shadyWarChestCard); every daily-shop card greys at a holding cap (dshopCap: 99 shields, 9,999 fragments) */
ck('Shady Market greys War Chest at the cap and 3 shields at 99, with the reason', src.includes("(ACC.token&&G.warchestBuys!=null&&(G.warchestBuys|0)>=(G.warchestMax||25))?t('err.no_more_war_chests_today')")&&src.includes("const can=!capped&&(G.gems||0)>=cost, nm=")&&src.includes("if(it.k==='shield'&&(G.shieldItems|0)+(it.qty|0)>99) return t('err.you_can_hold_at_most_99');")&&src.includes("${sold||!afford||capped?'disabled':''}"));
console.log('test_friction_1505.js: '+P+' passed, '+F+' failed'); process.exit(F?1:0);
