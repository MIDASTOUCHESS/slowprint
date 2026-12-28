// Requires Playwright, Chromium and dist served by python -m http.server 8000 --directory dist.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    // Instrument only the browser response. Simulate oversized geometry after slider validation.
    await page.route('**/assets/app.*.js', async route => {
      const response = await route.fetch();
      const body = await response.text() + `
        window.checkOversize = (axis) => {
          const original = currentBinExportGeo;
          const oversized = original.clone();
          oversized.scale(...['x','y','z'].map(a => a === axis ? 20 : 1));
          try {
            currentBinExportGeo = oversized;
            return [ensureExportModel(), binFitInfo.textContent];
          } finally {
            currentBinExportGeo = original;
            oversized.dispose();
          }
        };
      `;
      await route.fulfill({ response, body });
    });
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/');
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const [width, generator, quote] of [[390,325,370], [768,430,430], [1280,414,530]]) {
      await page.setViewportSize({ width, height: 844 });
      const heights = await page.evaluate(() => ['bin-stage', 'stage'].map(id =>
        Math.round(parseFloat(getComputedStyle(document.getElementById(id)).height))));
      assert.deepEqual(heights, [generator, quote], 'Viewport ' + width);
    }
    const limits = await page.evaluate(() => ['w','d','h'].map(k => Number(document.getElementById('bin-' + k).max)));
    assert.deepEqual(limits, [240,240,260]);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-bin-download').click()
    ]);
    const data = fs.readFileSync(await download.path());
    assert.match(download.suggestedFilename(), /\.stl$/i);
    assert.ok(data.length > 84);
    assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
    for (const axis of ['x','y','z']) {
      const [allowed, message] = await page.evaluate(a => window.checkOversize(a), axis);
      assert.equal(allowed, false);
      assert.match(message, axis === 'y' ? /wysokość 260 mm/ : /240 × 240 mm/);
    }
    console.log('PASS: generator limits, stage heights, binary STL and oversized parts');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
