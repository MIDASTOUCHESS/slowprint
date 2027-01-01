const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']});
  try {
    const page = await browser.newPage({viewport:{width:360,height:740},isMobile:true,hasTouch:true});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:' + (process.env.PORT || 8000) + '/');
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
    await page.tap('[data-step="1"]');
    assert.equal(await page.locator('.slide-controls span').textContent(),'02 / 04');
    await page.tap('[data-room="Toaletka"]');
    assert.equal(await page.locator('.form-card').count(),4);
    await page.tap('[data-cat="Wszystkie"]');
    assert.equal(await page.locator('.form-card').count(),12);
    assert.doesNotMatch(await page.innerText('#tab-sklep'),/wkrętark|wiertark|warsztat/i);
    const dialog = page.locator('#product-view');
    const ids = await page.locator('[data-form]').evaluateAll(nodes=>nodes.map(el=>el.dataset.form));
    const tones = ['ivory','orange','klein','olive','sakura','lavender'];
    for (const id of ids) {
      await page.tap('[data-form="'+id+'"]');
      await dialog.locator('img').evaluate(img=>img.decode());
      assert.equal(await dialog.locator('[data-tone]').count(),6);
      await dialog.locator('[data-mode="photo"]').tap();
      await dialog.locator('img').evaluate(img=>img.decode());
      for (const tone of tones) {
        await dialog.locator('[data-tone="'+tone+'"]').evaluate(el=>el.click());
        assert.equal(await dialog.locator('[data-buy]').getAttribute('data-buy'),'sp-'+id+'-'+tone);
        assert.equal(await dialog.locator('[data-mode="form"]').getAttribute('aria-pressed'),'true');
      }
      if (id === '06') {
        await dialog.locator('[data-buy]').tap();
        await page.locator('#cart-modal.open').waitFor();
        assert.equal(await dialog.isVisible(),false);
        await page.tap('#cart-continue');
        await page.tap('[data-form="06"]');
        await dialog.locator('[data-tone="orange"]').tap();
        await dialog.locator('[data-wish]').tap();
        await dialog.locator('[data-buy]').tap();
        await page.locator('#cart-modal.open').waitFor();
        await page.tap('#close-cart');
        continue;
      }
      await dialog.locator('[data-close]').tap();
    }
    await page.reload();
    await page.tap('#open-cart');
    const cart = await page.evaluate(()=>JSON.parse(localStorage.sp_cart_v2));
    assert.deepEqual(cart.map(i=>i.id),['sp-06-lavender','sp-06-orange']);
    assert.ok(cart.every(i=>i.qty===1 && i.materialId==='pla' && i.unitPriceGross>0));
    assert.equal(cart[0].unitPriceGross,cart[1].unitPriceGross);
    await page.tap('#close-cart');
    await page.tap('#open-wishlist');
    assert.equal(await page.locator('[data-wish-buy]').count(),1);
    assert.equal(await page.locator('[data-wish-buy]').getAttribute('data-wish-buy'),'sp-06-orange');
    await page.keyboard.press('Escape');
    await page.tap('[data-tab="wycena"].nav-btn');
    assert.equal(await page.locator('#quote-color option').count(),8);
    await page.selectOption('#quote-color','olive');
    await page.locator('input[name="material"][value="petg"]').evaluate(el=>el.click());
    assert.deepEqual(await page.locator('#quote-color option:enabled').evaluateAll(options=>options.map(o=>o.value)),['black','white']);
    assert.deepEqual(errors,[]);
    console.log('PASS: 12 models, 72 PLA variants, photos, filters, cart, wishlist, PETG restrictions');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
