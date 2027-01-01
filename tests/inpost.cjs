const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function checkout(browser, width, courier) {
  const page = await browser.newPage({ viewport: {width, height: width < 500 ? 640 : 900}, isMobile:width<500 });
  const errors = [], messages = [], orders = [], checks = [];
  page.on('pageerror', e => errors.push(e.message));
  // No real forms, analytics or order requests during checkout checks.
  const base = process.env.TEST_URL || 'http://127.0.0.1:' + (process.env.PORT || 8000) + '/';
  await page.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === new URL(base).origin || url.protocol === 'blob:') return route.continue();
    if (req.method() === 'OPTIONS') return route.fulfill({status:204});
    if (url.hostname === 'api.web3forms.com') {
      messages.push(req.postDataJSON().message);
      return route.fulfill({json:{success:true}});
    }
    if (url.pathname === '/rest/v1/rpc/validate_order_quote') {
      checks.push(req.postDataJSON());
      return route.fulfill({json:true});
    }
    if (url.pathname === '/rest/v1/orders') {
      orders.push(req.postDataJSON()[0]);
      return route.fulfill({status:201, json:[]});
    }
    return route.abort();
  });
  await page.goto(base + '#sklep');
  await page.locator('[data-buy^="sp-06-"]').first().click();
  await page.locator('#cart-modal.open').waitFor();
  const field = id => page.locator('#' + id);
  const send = () => page.locator('#order-form button[type=submit]').click();
  assert.ok(await field('guest-checkout').isVisible());
  assert.ok(await field('inpost-locker').isChecked());
  assert.ok(await field('ord-locker').isVisible());
  assert.ok(await field('ord-city').isDisabled());
  assert.ok(await field('ord-link').isDisabled());
  const expected = await page.evaluate(() => JSON.parse(localStorage.sp_cart_v2)[0].unitPriceGross);
  assert.match(await field('inpost-cost').innerText(),/potwierdzenia/i);
  await field('ord-name').fill('Jan Testowy');
  await field('ord-email').fill('jan@example.test');
  await field('ord-phone').fill('invalid');
  await field('ord-locker').fill('x');
  await send();
  assert.ok(await field('ord-phone').evaluate(el => el.validity.customError));
  await field('ord-phone').fill('500 000 000');
  await send();
  assert.ok(await field('ord-locker').evaluate(el => el.validity.customError));
  if (courier) {
    await field('inpost-courier').check();
    assert.ok(await field('ord-locker').isDisabled());
    await field('ord-street').fill('Ulica Próbna 100');
    await field('ord-postcode').fill('101');
    await field('ord-city').fill('Toruń');
    await send();
    assert.ok(await field('ord-postcode').evaluate(el => el.validity.customError));
    await field('ord-postcode').fill('87-100');
  } else {
    await field('ord-locker').fill('waw01m');
  }
  assert.ok(await page.locator('#cart-modal .modal-card').evaluate(el => el.scrollWidth <= el.clientWidth),
    'Unexpected horizontal scroll in basket');
  assert.equal(messages.length + orders.length + checks.length, 0);
  await send();
  await field('order-done').waitFor({timeout:8000});
  assert.equal(messages.length,1);
  assert.equal(orders.length,1);
  assert.equal(orders[0].user_id,null);
  assert.match(messages[0],/Gość \(bez logowania\)/);
  assert.equal(checks.length,1);
  assert.equal(checks[0].p_total, Number(expected.toFixed(2)));
  for (const payload of [messages[0], orders[0].notes]) {
    assert.match(payload, courier ? /Kurier InPost · Ulica Próbna 100, 87-100 Toruń/ : /Paczkomat InPost · WAW01M/);
  }
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  assert.doesNotMatch(storage,/Jan Testowy|jan@example.test|500 000 000|WAW01M|Ulica Próbna/);
  assert.deepEqual(errors,[]);
  await page.close();
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-swiftshader']});
  try {
    await checkout(browser, 320, false);
    await checkout(browser, 1440, true);
    console.log('PASS basket, InPost locker/courier, invalid delivery/contact, private data, mock order and mail');
  } finally { await browser.close(); }
})().catch(err => {console.error(err); process.exitCode = 1;});
