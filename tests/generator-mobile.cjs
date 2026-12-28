// Run with the same Playwright and local server as generator-limits.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/');
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const issues = await page.evaluate(() => {
        const problems = [];
        const buttons = [...document.querySelectorAll('#bin-tools button')];
        if (new Set(buttons.map(b => b.offsetTop)).size !== 1) problems.push('wrapped tools');
        const fab = document.querySelector('#wa-fab').getBoundingClientRect();
        for (const b of buttons) {
          const r = b.getBoundingClientRect();
          if (r.height < 44 || (r.right > fab.left && r.top < fab.bottom && r.bottom > fab.top)) problems.push(b.id);
        }
        for (const el of document.querySelectorAll('#bin-settings summary, #bin-tools')) {
          if (el.scrollWidth > el.clientWidth + 1) problems.push(el.outerHTML.slice(0, 80));
        }
        if (document.documentElement.scrollWidth > innerWidth) problems.push('page overflow');
        return problems;
      });
      assert.deepEqual(issues, [], 'Layout at ' + width + 'px: ' + issues);
    }
    assert.deepEqual(errors, []);
    console.log('PASS: mobile generator');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
