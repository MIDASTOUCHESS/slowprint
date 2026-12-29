const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const presets = {
  pencils: [210, 90, 75, 3, 1],
  jewels: [150, 90, 30, 3, 2],
  desk: [210, 110, 55, 3, 1],
  beauty: [180, 100, 75, 3, 1]
};

async function checkCollection(page, tab) {
  const section = page.locator('#tab-' + tab + '.active');
  await section.waitFor();
  const images = section.locator('img');
  assert.ok(await images.count() >= 3, tab + ': collection images');
  await images.evaluateAll(nodes => Promise.all(nodes.map(img => {
    img.loading = 'eager';
    return img.decode();
  })));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    tab + ': horizontal overflow');
  for (const id of Object.keys(presets)) {
    assert.ok(await section.locator('[data-preset="' + id + '"][data-tab="generator"]:visible').count(),
      tab + ': missing ' + id);
  }
}

async function checkPage(browser, mobile) {
  const page = await browser.newPage({ isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 360, height: 640 } : { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', async dialog => { errors.push(dialog.message()); await dialog.dismiss(); });
  const press = selector => page.locator(selector).first()[mobile ? 'tap' : 'click']();
  await page.route('**/assets/app.*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({response,body:await response.text() + `
      window.checkReady = key => {
        const params = getBinParams();
        return [projectEncode(params) === projectEncode(readyParams(key,collectionPresets[key].color)),
                Math.abs(binVolumeForPrice(params)-readyVolumes[key]) < 0.001];
      };`});
  });
  await page.goto(process.env.TEST_URL || 'http://127.0.0.1:' + (process.env.PORT || 8000) + '/');
  await checkCollection(page, 'start');
  assert.equal(await page.locator('#tab-generator').isVisible(), false);
  for (const [id, expected] of Object.entries(presets)) {
    await press('#tab-start [data-preset="' + id + '"]:visible');
    await page.locator('#tab-generator.active').waitFor();
    assert.equal(new URL(page.url()).hash, '#generator');
    await page.waitForFunction(width => document.querySelector('#bin-w').valueAsNumber === width &&
      document.querySelector('#bin-fit-info').textContent.includes('✓') &&
      !document.querySelector('#tab-generator .calc-grid').inert, expected[0]);
    const actual = await page.evaluate(() => ['w','d','h','cols','rows'].map(
      key => document.getElementById('bin-' + key).valueAsNumber));
    assert.deepEqual(actual, expected, id);
    assert.deepEqual(await page.evaluate(key=>window.checkReady(key),id),[true,true],id+' ready design');
    assert.ok(await page.locator('#div-mode-row [data-div-mode="grid"].active').count());
    assert.ok(await page.locator('#btn-bin-quote').isEnabled());
    assert.ok(await page.locator('#btn-bin-download').isEnabled());
    await press('.navbar .brand');
    await page.locator('#tab-start.active').waitFor();
    assert.equal(new URL(page.url()).hash, '#start');
  }
  await press('.navbar [data-tab="sklep"]');
  await checkCollection(page, 'sklep');
  // The gold concept is not for sale. Only the printable white variant may reach the cart.
  await press('#tab-sklep [data-preset="jewels"]');
  await press('#btn-bin-quote');
  await page.locator('#cart-modal.open .cart-item').waitFor();
  const [item] = await page.evaluate(() => JSON.parse(localStorage.sp_cart_v2));
  assert.equal(item.materialId, 'pla');
  assert.match(item.productCode, /^SP1\./);
  const spec = JSON.parse(Buffer.from(item.productCode.slice(4), 'base64url').toString());
  assert.deepEqual(spec.slice(2, 5), presets.jewels.slice(0, 3));
  assert.deepEqual(spec.at(-1), ['white', 'white', 'white']);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('PASS: storefront navigation and presets', mobile ? 'mobile' : 'desktop');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'] });
  try {
    await checkPage(browser, true);
    await checkPage(browser, false);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
