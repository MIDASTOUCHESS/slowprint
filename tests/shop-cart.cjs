const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage();
    const alerts = [];
    page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.dismiss(); });
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/#sklep');
    const buy = page.locator('[data-buy]').first();
    const label = await buy.innerText();
    for (let i=0;i<2;i++) {
      await buy.click();
      await page.locator('#cart-modal.open').waitFor();
      await page.locator('#close-cart').click();
    }
    await page.waitForFunction(text => document.querySelector('[data-buy]').innerText === text, label);
    const qty = () => page.evaluate(() => JSON.parse(localStorage.sp_cart_v2)[0].qty);
    assert.equal(await qty(), 2);
    await page.locator('[data-wish]').first().click();
    await page.evaluate(() => {
      const items = JSON.parse(localStorage.sp_cart_v2);
      items[0].qty = 5000;
      localStorage.sp_cart_v2 = JSON.stringify(items);
    });
    await page.reload();
    await buy.click();
    assert.equal(await buy.innerText(), label);
    await page.locator('#open-wishlist').click();
    const favorite = page.locator('[data-wish-buy]').first();
    const original = await favorite.innerText();
    await favorite.click();
    assert.equal(await favorite.innerText(), original);
    assert.equal(alerts.length, 2);
    for (const msg of alerts) assert.match(msg, /5000/);
    assert.equal(await qty(), 5000);
    console.log('PASS: shop and wishlist cart feedback');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
