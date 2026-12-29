const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({ isMobile: mobile, hasTouch: mobile,
        viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('dialog', async d => { errors.push(d.message()); await d.dismiss(); });
      const cart = () => page.evaluate(() => JSON.parse(localStorage.getItem('sp_cart_v2') || '[]'));
      const press = selector => page.locator(selector)[mobile ? 'tap' : 'click']({ timeout: 45000 });
      await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/#generator');
      await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
      if (!mobile) {
        const panel = await page.locator('#tab-generator .panel').boundingBox();
        const stage = await page.locator('#bin-stage').boundingBox();
        assert.ok(panel.x + panel.width <= stage.x && stage.height === 441);
        await press('[data-tab="wycena"].nav-btn');
        assert.equal(await page.locator('#stage').isVisible(), true);
        await press('[data-tab="generator"].nav-btn');
        await press('#btn-bin-cam-reset');
      }
      await press('#btn-bin-quote');
      await page.locator('#cart-modal.open .cart-item').waitFor({ timeout: 30000 });
      const [item] = await cart();
      assert.ok(item.productCode && item.quoteVolume > 0 && item.unitPriceGross > 0);
      assert.equal(item.qty, 1);
      assert.equal(item.materialId, await page.locator('#bin-material').inputValue());
      await press('[data-inc="0"]');
      assert.equal((await cart())[0].qty, 2);
      await page.reload();
      await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
      await press('#open-cart');
      assert.deepEqual(await cart(), [{ ...item, qty: 2 }]);
      await press('[data-dec="0"]');
      assert.deepEqual(await cart(), [item]);
      await press('[data-del="0"]');
      assert.deepEqual(await cart(), []);
      assert.ok(await page.locator('#cart-empty').isVisible());
      assert.deepEqual(errors, []);
      await page.close();
      console.log('PASS: generator cart', mobile ? 'mobile' : 'desktop');
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
