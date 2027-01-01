const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader']
  });
  const url = process.env.TEST_URL || 'http://127.0.0.1:8000/';
  try {
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(url);
      await page.getByRole('button', { name: 'Szuflady', exact: true }).click();
      assert.equal(new URL(page.url()).hash, '#szuflady');
      const field = name => page.locator('#drawer-' + name);
      await field('price').filter({ hasText: /zł/ }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

      if (width === 1280) {
        const canvas = field('model').locator('canvas');
        await canvas.waitFor();
        const bounds = await canvas.boundingBox();
        await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await page.mouse.down();
        await page.mouse.move(bounds.x + bounds.width * 0.62, bounds.y + bounds.height * 0.54, { steps: 4 });
        await page.mouse.up();
        assert.equal(await canvas.isVisible(), true);
      }
      await field('view').selectOption('top');
      assert.equal(await field('plan').locator('.drawer-cell').count(), 7);

      await field('layout').fill('2');
      assert.equal(await field('plan').locator('.drawer-cell').count(), 4);
      await field('plan').getByRole('button', { name: /Kolumna 2, komora 2/ }).click();
      assert.match(await field('selected').textContent(), /Kolumna 2, komora 2/);
      await field('split-cell').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 5);
      await field('merge-cell').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 4);
      await field('undo').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 5);
      await field('undo').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 4);
      await field('split-column').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 6);
      await field('merge-column').click();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 4);
      await field('plan').getByRole('button', { name: /Kolumna 1, komora 1/ }).click();
      await page.getByText('Edytuj przegrody ręcznie').click();
      await field('rows').fill('3');
      await field('rows').blur();
      assert.equal(await field('plan').locator('.drawer-cell').count(), 5);
      const oldWidth = await field('plan').locator('.drawer-cell').first().evaluate(el => el.style.width);
      await field('column-size').fill('10');
      const newWidth = await field('plan').locator('.drawer-cell').first().evaluate(el => el.style.width);
      assert.notEqual(newWidth, oldWidth);
      await field('random').click();
      assert.equal(await field('variant').textContent(), 'Wylosowany układ');

      async function download() {
        const [result] = await Promise.all([
          page.waitForEvent('download', { timeout: 5000 }),
          field('download').click()
        ]).catch(async error => {
          throw Error(await field('status').textContent() || error.message);
        });
        assert.match(result.suggestedFilename(), /\.stl$/);
        const chunks = [];
        for await (const chunk of await result.createReadStream()) chunks.push(chunk);
        const buffer = Buffer.concat(chunks);
        const count = buffer.readUInt32LE(80);
        assert.ok(count > 12);
        assert.equal(buffer.length, 84 + 50 * count);
        const sizes = [[], [], []];
        for (let triangle = 0; triangle < count; triangle++) {
          const offset = 84 + triangle * 50 + 12;
          for (let i = 0; i < 9; i++) sizes[i % 3].push(buffer.readFloatLE(offset + i * 4));
        }
        assert.deepEqual(sizes.map(values => Math.max(...values) - Math.min(...values)), [220, 180, 35]);
      }
      if (width === 1280) {
        await download();
        await field('radius').fill('0');
        await field('layout').fill('2');
        await download();
      }

      await field('material').selectOption('petg');
      await field('color').selectOption('white');
      await field('add').click();
      const items = await page.evaluate(() => JSON.parse(localStorage.getItem('sp_cart_v2')));
      assert.equal(items.length, 1);
      assert.match(items[0].productCode, /^SPD1\./);
      assert.equal(items[0].materialId, 'petg');
      assert.equal(items[0].colorId, 'white');
      assert.equal(items[0].quotePriceVersion, 2);
      assert.ok(items[0].unitPriceGross > 30);

      for (const [name, invalid, valid] of [['width', '240.1', '240'], ['depth', '241', '240'], ['height', '261', '260']]) {
        await field(name).fill(invalid);
        assert.equal(await field('download').isDisabled(), true);
        assert.equal(await field('add').isDisabled(), true);
        await field(name).fill(valid);
        assert.equal(await field('download').isEnabled(), true);
      }
      const code = items[0].productCode;
      await page.getByText('Wczytaj układ z kodu').click();
      await field('code').fill(code);
      await field('load').click();
      assert.equal(await field('status').textContent(), 'Wczytano projekt.');
      assert.equal(await field('width').inputValue(), '220');
      await page.reload();
      assert.equal(await page.locator('#tab-szuflady').isVisible(), true);
      console.log('PASS drawer editor, checkout and print limits at width', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
