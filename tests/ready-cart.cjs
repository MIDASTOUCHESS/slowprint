const assert = require('node:assert/strict');
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']});
  try {
    const p = await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors = [];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto((process.env.TEST_URL || 'http://127.0.0.1:8242/')+'#zamowienia');
    await p.waitForSelector('#tab-zamowienia.active');
    await p.click('.nav-btn[data-tab=sklep]');
    const cart = ()=>p.evaluate(()=>JSON.parse(localStorage.sp_cart_v2||'[]'));
    for (const card of await p.locator('[data-ready]').all()) {
      for (const swatch of await card.locator('[data-swatch]').all()) {
        const color = await swatch.getAttribute('data-swatch');
        await swatch.tap();
        await card.locator('img').evaluate(i=>i.decode());
        const buy = card.locator('[data-ready-buy]');
        if (!['white','black'].includes(color)) {
          assert.ok(await buy.isDisabled() && !await buy.isVisible());
          continue;
        }
        await buy.tap();
        await p.waitForSelector('#cart-modal.open');
        const i = (await cart()).at(-1);
        assert.equal(i.materialId,'pla');
        assert.equal(i.qty,1);
        assert.deepEqual(JSON.parse(Buffer.from(i.productCode.slice(4),'base64url')).at(-1),[color,color,color]);
        assert.equal(i.unitPriceGross,Number((await card.locator('[data-ready-price]').innerText()).replace(/[^0-9,]/g,'').replace(',','.')));
        await p.click('#close-cart');
      }
    }
    assert.equal((await cart()).length,8);
    assert.deepEqual(errors,[]);
    console.log('PASS orders view, 8 organizer options and preview-only colors without WebGL');
  } finally {await b.close()}
})().catch(e=>{ console.error(e);process.exitCode=1; });
