// Requires Playwright, Chromium and dist served by python -m http.server 8000 --directory dist.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Validate the downloaded bytes independently of the generator's mesh audit.
function verifySTL(data, dimensions) {
  const edges = new Map();
  const min = [Infinity, Infinity, Infinity], max = min.map(() => -Infinity);
  assert.ok(data.length > 84);
  assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
  for (let offset = 84; offset < data.length; offset += 50) {
    const values = Array.from({length: 12}, (_, i) => data.readFloatLE(offset + i * 4));
    assert.ok(values.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...values.slice(0, 3)) - 1) < 1e-5);
    const points = [3,6,9].map(start => {
      const v = values.slice(start, start + 3);
      v.forEach((n, i) => { min[i] = Math.min(min[i], n); max[i] = Math.max(max[i], n); });
      return v.join(',');
    });
    assert.equal(new Set(points).size, 3);
    points.forEach((a, i) => {
      const b = points[(i + 1) % 3];
      const key = [a,b].sort().join('|');
      const edge = edges.get(key) || { count: 0, balance: 0 };
      edge.count++;
      edge.balance += a < b ? 1 : -1;
      edges.set(key, edge);
    });
  }
  for (const edge of edges.values()) assert.deepEqual(edge, { count: 2, balance: 0 });
  dimensions.forEach((size, i) => assert.ok(Math.abs(max[i] - min[i] - size) < 0.001));
}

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
        window.checkBlockedActions = () => {
          const original = currentBinExportGeo;
          const bad = original.clone();
          const messages = [];
          const alert = window.alert;
          try {
            window.alert = message => messages.push(message);
            currentBinExportGeo = bad;
            bad.scale(1.1, 1, 1);
            document.querySelector('#btn-bin-download').click();
            document.querySelector('#btn-bin-quote').click();
            return [messages, cart.length];
          } finally {
            window.alert = alert;
            currentBinExportGeo = original;
            bad.dispose();
          }
        };
        window.checkInvalidParts = () => {
          const original = currentBinExportGeo;
          const bad = original.clone();
          try {
            currentBinExportGeo = bad;
            bad.attributes.position.setX(0, NaN);
            const invalid = getOversizePart(getBinParams());
            currentBinExportGeo = null;
            return [invalid, getOversizePart(getBinParams())];
          } finally {
            currentBinExportGeo = original;
            bad.dispose();
          }
        };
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
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/#generator');
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const [width, generator, quote] of [[390,325,370], [768,430,430], [1280,414,530]]) {
      await page.setViewportSize({ width, height: 844 });
      const heights = await page.evaluate(() => ['bin-stage', 'stage'].map(id =>
        Math.round(parseFloat(getComputedStyle(document.getElementById(id)).height))));
      assert.deepEqual(heights, [generator, quote], 'Viewport ' + width);
    }
    const limits = await page.evaluate(() => ['w','d','h'].map(k => Number(document.getElementById('bin-' + k).max)));
    assert.deepEqual(limits, [240,240,260]);
    await page.locator('#bin-w').evaluate(range => {
      range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 7 }));
      range.value = '121';
      range.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // The full rebuild must stay blocked even after the debounce interval while dragging.
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#val-bin-w').textContent(), '121 mm');
    for (const id of ['btn-bin-download', 'btn-bin-save', 'btn-bin-quote']) {
      assert.equal(await page.locator('#' + id).isDisabled(), true);
    }
    await page.locator('#bin-w').evaluate(range => {
      range.value = '120';
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerId: 7 }));
    });
    await page.locator('#btn-bin-download:enabled').waitFor();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-bin-download').click()
    ]);
    const data = fs.readFileSync(await download.path());
    assert.match(download.suggestedFilename(), /\.stl$/i);
    verifySTL(data, [120,90,35]);
    for (const key of ['w','d','h']) {
      const field = page.locator('#bin-' + key + '-number');
      await field.fill('999');
      await field.press('Enter');
    }
    const [maxFile] = await Promise.all([
      page.waitForEvent('download'), page.locator('#btn-bin-download').click()
    ]);
    verifySTL(fs.readFileSync(await maxFile.path()), [240,240,260]);
    const [warnings, count] = await page.evaluate(() => window.checkBlockedActions());
    assert.equal(warnings.length, 2);
    for (const warning of warnings) assert.match(warning, /przekracza/);
    assert.equal(count, 0);
    const [invalid, missing] = await page.evaluate(() => window.checkInvalidParts());
    assert.match(invalid, /nieprawidłowe/);
    assert.match(missing, /brak geometrii/);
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
