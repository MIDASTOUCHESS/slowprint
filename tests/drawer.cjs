const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(process.env.TEST_URL || 'http://127.0.0.1:8000/');
      await page.getByRole('button', { name: 'Szuflady', exact: true }).click();
      assert.equal(new URL(page.url()).hash, '#szuflady');
      await page.waitForFunction(() => document.querySelectorAll('#drawer-plan .drawer-module').length === 6);

      const field = name => page.locator('#drawer-' + name);
      await field('part').selectOption('3');
      assert.equal(await field('footprint').locator('.drawer-cell').count(), 3);
      await field('width').fill('201');
      await field('depth').fill('101');
      await field('bed-width').fill('100');
      await field('bed-depth').fill('200');
      assert.equal(await field('part').locator('option').count(), 1);
      assert.match(await field('fit').textContent(), /po obrocie o 90°/);

      await field('height').fill('261');
      assert.match(await field('summary').textContent(), /przekracza wysokość druku/);
      assert.equal(await field('print').isVisible(), false);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

      await page.reload();
      assert.equal(await page.locator('#tab-szuflady').isVisible(), true);
      console.log('PASS drawer navigation, modules and print-bed limits at width', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
