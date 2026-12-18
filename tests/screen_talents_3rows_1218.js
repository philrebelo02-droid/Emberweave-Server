'use strict';

const fs = require('node:fs');
const path = require('node:path');
const H = require('./helpers/screens-1450.js');
const { heroes } = require('../talents-data.js');

const test = 'screen_talents_3rows_1218.js';
const checks = H.checker(test);
const modes = [
  { tag: 'phone-portrait', w: 396, h: 857, touch: true, dpr: 1, popout: true, proof: true },
  { tag: 'pc-popout', w: 960, h: 540, popout: true },
  { tag: 'pc-full', w: 1280, h: 720, popout: false, proof: true },
];

async function openTalents(page, hero, popout) {
  await page.evaluate(({ hero, popout }) => {
    talentCardHide();
    detailHero = hero;
    heroTab = 'talents';
    TAL.tree[hero] = 0;
    if (popout) popoutScreen('heroDetail');
    else { closePopout(); show('heroDetail'); }
    renderHeroDetail();
  }, { hero, popout });
  await page.locator('#tlScroll').waitFor({ state: 'visible' });
}

function checkTree(page, tree) {
  return page.evaluate(tree => {
    const next = document.querySelector('[data-tl-tree="' + tree + '"]');
    if (!next.classList.contains('on')) next.click();
    const scroll = document.querySelector('#tlScroll');
    scroll.scrollTop = 0;
    talentsFit();
    const frame = document.querySelector('#tlPw').getBoundingClientRect();
    const box = scroll.getBoundingClientRect();
    const expectedRows = [1, 2, 3];
    const rowCells = expectedRows.map(row => [...scroll.querySelectorAll('.tl-cell[data-row="' + row + '"]')]);
    const left = Math.max(frame.left, box.left, 0), top = Math.max(frame.top, box.top, 0);
    const right = Math.min(frame.right, box.right, innerWidth), bottom = Math.min(frame.bottom, box.bottom, innerHeight);
    const labels = [...document.querySelectorAll('#tlPnl .tl-bn')];
    const offscreen = rowCells.flat().filter(cell => {
      const r = cell.getBoundingClientRect();
      return r.left < left - 1 || r.top < top - 1 || r.right > right + 1 ||
        r.bottom > bottom + 1 || !r.width || !r.height;
    }).map(cell => cell.id);
    const badgeClips = rowCells.flat().some(cell => {
      const r = cell.querySelector('.tl-rk').getBoundingClientRect();
      return r.left < left - 1 || r.top < top - 1 || r.right > right + 1 || r.bottom > bottom + 1;
    });
    return {
      count: rowCells.map(row => row.length), offscreen, badgeClips,
      headerFits: labels.every(label => label.scrollHeight <= label.clientHeight + 1 && label.scrollWidth <= label.clientWidth + 1),
      height: Math.round(box.height), width: Math.round(box.width),
    };
  }, tree);
}

async function capture(page, mode, hero) {
  await page.evaluate(async () => {
    const art = [...document.querySelectorAll('#tlPw img')].filter(i => {
      const r = i.getBoundingClientRect(), p = document.getElementById('tlPw').getBoundingClientRect();
      return r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top;
    });
    await Promise.race([Promise.allSettled(art.map(i => i.decode())), new Promise(resolve => setTimeout(resolve, 1200))]);
  });
  const shot = await page.locator('#tlPw').screenshot({ type: 'jpeg', quality: 78 });
  console.log('SHOT64 screen_talents_3rows_1218/' + mode.tag + '-' + hero + '.jpg ' + shot.toString('base64'));
}

(async () => {
  if (process.env.SUITE_SIDE !== 'cluster') throw new Error('Use the cluster for the Talent panel browser check.');
  const roster = Object.keys(heroes).filter(key => heroes[key].trees?.length);
  if (!roster.length) throw new Error('The talent roster is empty.');
  const seed = H.seedDB(Object.fromEntries(roster.map(key => [key, key === 'vael' ? 5 : 30])));
  const server = await H.server(seed.file);
  try {
    for (const mode of modes) {
      const page = await H.game(server.port, mode);
      try {
        await H.clean(page);
        for (const hero of roster) {
          await openTalents(page, hero, mode.popout);
          for (let tree = 0; tree < heroes[hero].trees.length; tree++) {
            const m = await checkTree(page, tree);
            checks.ok(m.count.every(Boolean) && !m.offscreen.length && !m.badgeClips && m.headerFits,
              mode.tag + ' ' + hero + ' tree ' + (tree + 1) + ': rows 1–3 and their badges fit', m);
          }
          if (mode.proof) {
            await checkTree(page, 0);
            await capture(page, mode, hero);
          }
        }
        checks.ok(!page._errs.length, mode.tag + ': no page errors', page._errs.slice(0, 3));
      } finally {
        await page._ctx.close();
      }
    }
  } finally {
    await H.closeBrowser();
    await server.stop();
    fs.rmSync(seed.dir, { recursive: true, force: true });
  }
  checks.done();
})().catch(error => { console.error(error); process.exitCode = 1; });

