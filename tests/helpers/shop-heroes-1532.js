// v1532 (Phil 14 Dec 2026): Oakmir became a Swarm Spire shop hero and every campaign stage that paid / fought him now pays / fights Mirelle
// (tests/test_shop_heroes_1532.js proves that swap and that nothing else moved). Before v1532 no stage named Mirelle at all, so tests that pin
// the stage tables to an older commit read the current tables through undoShop1532 - the exact pre-v1532 names - and keep pinning everything else.
'use strict';
function undoShop1532(stages){ return JSON.parse(JSON.stringify(stages).replace(/"mirelle"/g,'"oakmir"')); }
module.exports={ undoShop1532 };
