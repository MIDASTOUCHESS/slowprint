const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ isMobile: true, hasTouch: true });
    await page.goto(new URL('#generator', process.env.TEST_URL || 'http://127.0.0.1:8000/').href);
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const [width, height] of [[390,844],[320,568],[768,1024],[844,390]]) {
      await page.setViewportSize({ width, height });
      for (const selector of ['#acc-dims', '#acc-divs', '#acc-lid']) {
        const pos = await page.evaluate(async selector => {
          const stage = document.querySelector('#bin-stage');
          const summary = document.querySelector(selector + ' summary');
          summary.parentNode.open = true;
          window.scrollBy({top: summary.getBoundingClientRect().top - stage.offsetHeight - 12, behavior:'instant'});
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          const rect = stage.getBoundingClientRect();
          return [rect.top, rect.bottom, summary.getBoundingClientRect().top,
            document.elementFromPoint(innerWidth / 2, rect.height / 2)?.id];
        }, selector);
        console.log(width, selector, pos);
        assert.ok(Math.abs(pos[0]) <= 1 && pos[1] <= pos[2] && pos[2] < height && pos[3] === 'bin-canvas');
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
