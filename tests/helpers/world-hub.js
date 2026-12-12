'use strict';
/* v1526 WORLD MAP HUB FOR TESTS (12 Dec cluster: test_arrival_order_1514 "the Embassy is placed ... That square is occupied").
   The World Map mines move every 8 hours (server/world-mines.js field(epoch), EPOCH_MS); a mine holds its 4 cells and the server refuses
   a castle / guild building there. A test that picks a hub from the realm's land alone works in one 8 h field and fails in the next.
   pickHub() keeps the old choice - the same region, the same first cell and stride, open land over the same box - and also wants
   every square in `clear` (offsets from the hub) free of the mines of this 8 h field AND the next, so a run that crosses the 8 h
   boundary is safe too. No hub at the stride: every cell is tried. A whole box with no mine is not possible (~360 mines a region),
   so a test names the squares it places on.
     region  'crystor'          the home region
     from    1/3                the first cell, as a share of the region's cell list
     step    97                 the stride (the old hub() loops: 97, 53 or 41)
     box     [-8, 8, -8, 8]     dx0, dx1, dy0, dy1 - open land (LOC.targetAllowed) over all of it
     also    []                 more [dx, dy] squares that must be open land
     clear   [[0, 0]]           [dx, dy] squares that must hold no mine now or in the next 8 h
     clearBox null              [dx0, dx1, dy0, dy1] - every square in it added to `clear`
   Returns { cx, cy, at(dx, dy) -> { x, y, region }, mines (the cell keys 'cx,cy' held by those two fields) }. */
const LOC = require('../../server/world-location.js'), WM = require('../../server/world-mines.js');

function mineCells(now) {
  const ep = WM.epochAt(now == null ? Date.now() : now), out = new Set();
  for (const e of [ep, ep + 1]) for (const n of WM.field(e)) for (const k of LOC.GEO.mineKeys(n.x, n.y)) out.add(k);
  return out;
}

function pickHub(o) {
  o = o || {};
  const region = o.region || 'crystor', cells = LOC.REALM.zoneCells(region), box = o.box || [-8, 8, -8, 8], also = o.also || [];
  const clear = (o.clear || [[0, 0]]).slice(); if (o.clearBox) { const b = o.clearBox; for (let dy = b[2]; dy <= b[3]; dy++) for (let dx = b[0]; dx <= b[1]; dx++) clear.push([dx, dy]); }
  const from = Math.floor(cells.length * (o.from == null ? 1 / 3 : o.from)), step = o.step || 97, mines = mineCells(o.now);
  const at = (cx, cy) => ({ x: LOC.GEO.xOf(cx), y: LOC.GEO.yOf(cy) }), good = (cx, cy) => { const p = at(cx, cy); return LOC.targetAllowed(region, p.x, p.y); };
  const fits = (cx, cy) => {
    for (const [dx, dy] of clear) if (mines.has((cx + dx) + ',' + (cy + dy))) return false;   // cheap first
    for (let dy = box[2]; dy <= box[3]; dy++) for (let dx = box[0]; dx <= box[1]; dx++) if (!good(cx + dx, cy + dy)) return false;
    for (const [dx, dy] of also) if (!good(cx + dx, cy + dy)) return false;
    return true; };
  for (const st of step > 1 ? [step, 1] : [1]) for (let i = from; i < cells.length; i += st) { const [cx, cy] = cells[i];
    if (fits(cx, cy)) return { cx, cy, mines, at: (dx, dy) => ({ ...at(cx + dx, cy + dy), region }) }; }
  throw Error('no open hub');
}

module.exports = { pickHub, mineCells };
