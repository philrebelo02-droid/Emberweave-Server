// Loads server.js with the HTTP listener neutered so internals can be unit-probed.
module.exports=function(dbFile){
  const fs=require('fs'), path=require('path'), os=require('os');
  // v1183: each probe world in its OWN fresh folder - a world file beside another world's backups/ is not a fresh install (load guard)
  process.env.DB_FILE=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'ember-probe-')), path.basename(dbFile||'probe-db.json')); process.env.PORT='8899';
  // v229 (audit P0-6): resolve server.js whether this loader sits NEXT TO it (flat bundle) or in
  // scripts/ under a repo checkout — and generate the probe module BESIDE the real server.js so
  // its __dirname-relative data files (server/glyph-source.json etc.) still resolve.
  const srvDir=fs.existsSync(path.join(__dirname,'server.js'))?__dirname:path.join(__dirname,'..');
  let src=fs.readFileSync(path.join(srvDir,'server.js'),'utf8');
  src=src.replace(/(\n\s*)server\.listen\(/, '$1(function(){})(');   // v1526c+: server.listen(...(LISTEN_BACKLOG?...))
  src+='\nmodule.exports={snapshotHeroFromServer,vaultWinPlausible,buildDungeonWaves,vaultSpecToCombatUnit,vaultTeamScore,vaultFloorScore,SIM,DB,warAdvance,getTournament,warNow,gearHeroFlats,glyphFlatStats,ensureGlyphs,glyphFlowMigrate,glyphMigrate,GLYPHS,GLYPH_LADDER,campFragFor,vaultGlyphFragsFor,makeStandardDungeonFloorReward,bossRuleForFloor,dungeonQualityForFloor,glyphPreChoice,campStageOf,glyphTreeFinished,g2BuildCost,glyphSupplyOK,GLYPH_FAMS,portalStageOf,PORTALS,FRAG_SOURCES,portalSourcesFor};';
  const p=path.join(srvDir,'_server_probe_gen.js');
  fs.writeFileSync(p,src);
  const m=require(p); try{fs.unlinkSync(p);}catch(e){}
  return m;
};
