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
      const checkBar = async () => {
        for (const id of ['bin-live-price','btn-bin-quote','btn-bin-download']) {
          const visible = await page.locator('#'+id).evaluate(el => {
            const r = el.getBoundingClientRect();
            const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight+1 && el.contains(hit);
          });
          assert.ok(visible, id+' blocked at '+width+'×'+height);
        }
      };
      await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
      await checkBar();
      const stageBox = await page.locator('#bin-stage').boundingBox();
      const barBox = await page.locator('.bin-purchase').boundingBox();
      assert.ok(stageBox.y+stageBox.height <= barBox.y+1, 'Bar covers preview at '+width);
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
        await checkBar();
        console.log(width, selector, pos);
        assert.ok(Math.abs(pos[0]) <= 1 && pos[1] <= pos[2] && pos[2] < height && pos[3] === 'bin-canvas');
      }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
