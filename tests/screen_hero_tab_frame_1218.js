'use strict';

const fs = require('node:fs');
const H = require('./helpers/screens-1450.js');
const { heroes } = require('../talents-data.js');

const name = 'screen_hero_tab_frame_1218';
const check = H.checker(name);
const expectedTabs = ['stats', 'glyphs', 'talents', 'equip', 'skills', 'lore'];
const treeSize = ({ trees }) => Math.max(...trees.map(tree => tree.talents.length));
const [largest, next] = Object.entries(heroes).filter(([, hero]) => hero.trees?.length)
  .sort((a, b) => treeSize(b[1]) - treeSize(a[1])).map(([key]) => key);
const roster = [...new Set([largest, next, 'vael', 'meridian', 'ceraline', 'sylthaine', 'nerisse'])].slice(0, 5);
const modes = [
  { tag: 'phone', w: 396, h: 857, touch: true, dpr: 1, popout: true },
  { tag: 'pc-window', w: 960, h: 540, popout: true },
  { tag: 'pc-full', w: 1280, h: 720, popout: false }
];
const selectors = {
  frame: '#heroDetail', body: '#heroDetailBody', panel: '.hd-wrap', tabs: '.hd-tabbar',
};

async function rectangles(page) {
  return page.evaluate(selectors => Object.fromEntries(Object.entries(selectors).map(([name, selector]) => {
    const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect();
    return [name, [x, y, width, height]];
  })), selectors);
}

async function visit(page, tab) {
  // The production click handler redraws the panel. Use a DOM click so portrait
  // rotation cannot add incidental scrolling from the browser test runner.
  await page.locator('.hd-tab[data-tab="' + tab + '"]').evaluate(button => button.click());
  await page.waitForFunction(tab => document.querySelector('.hd-tab.on')?.dataset.tab === tab, tab);
  const early = await rectangles(page);
  await H.wait(450);
  return { early, settled: await rectangles(page) };
}

function equalGeometry(reference, actual) {
  return Object.keys(reference).every(key =>
    reference[key].every((value, index) => Math.abs(value - actual[key][index]) <= 1));
}

(async () => {
  if (process.env.SUITE_SIDE !== 'cluster') throw new Error('Use the cluster for the hero detail browser check.');
  const seed = H.seedDB(Object.fromEntries(roster.map(hero => [hero, 30])));
  const server = await H.server(seed.file);
  try {
    for (const mode of modes) {
      const page = await H.game(server.port, mode);
      try {
        await H.clean(page);
        for (const hero of roster) {
          await page.evaluate(({ hero, popout }) => {
            detailHero = hero;
            heroTab = 'stats';
            if (popout) popoutScreen('heroDetail');
            else { closePopout(); show('heroDetail'); }
            renderHeroDetail();
          }, { hero, popout: mode.popout });
          const tabs = await page.locator('.hd-tab').evaluateAll(buttons => buttons.map(button => button.dataset.tab));
          check.ok(JSON.stringify(tabs) === JSON.stringify(expectedTabs), mode.tag + ' ' + hero + ' has all six tabs', tabs);
          const anchor = (await visit(page, 'talents')).settled;
          for (const tab of [...expectedTabs, 'stats']) {
            const result = await visit(page, tab);
            check.ok(equalGeometry(anchor, result.early) && equalGeometry(anchor, result.settled),
              mode.tag + ' ' + hero + ' ' + tab + ': frame and tab geometry stay within 1px', result);
            if (tab !== 'talents') {
              const showsContent = await page.locator('.hd-tabcontent').evaluate(scroller => {
                const first = scroller.firstElementChild;
                if (!first || first.classList.contains('hd-profile')) return false;
                const view = scroller.getBoundingClientRect(), item = first.getBoundingClientRect();
                const visibleWidth = Math.min(view.right, item.right) - Math.max(view.left, item.left);
                const visibleHeight = Math.min(view.bottom, item.bottom) - Math.max(view.top, item.top);
                return visibleWidth > 20 && visibleHeight > 20;
              });
              check.ok(showsContent, mode.tag + ' ' + hero + ' ' + tab + ': tab content is visible on open');
            }
            if (hero === roster[0] && (tab !== 'stats' || !page._statsCaptured)) {
              const photo = await page.screenshot({ type: 'jpeg', quality: 84 });
              console.log('SHOT64 ' + name + '/' + mode.tag + '-' + tab + '.jpg ' + photo.toString('base64'));
              if (tab === 'stats') page._statsCaptured = true;
            }
          }
        }
        check.ok(!page._errs.length, mode.tag + ': no page errors', page._errs);
      } finally {
        await page._ctx.close();
      }
    }
  } finally {
    await H.closeBrowser();
    await server.stop();
    fs.rmSync(seed.dir, { recursive: true, force: true });
  }
  check.done();
})().catch(error => { console.error(error); process.exitCode = 1; });
