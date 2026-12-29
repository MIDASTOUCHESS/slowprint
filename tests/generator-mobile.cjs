// Run with the same Playwright and local server as generator-limits.cjs.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 320, height: 800 }, isMobile: true, hasTouch: true
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // Read the actual projected geometry in memory without shipping test hooks.
    await page.route('**/assets/app.*.js', async route => {
      const response = await route.fetch();
      const body = await response.text() + `
        window.projectParts = () => {
          binCamera.updateMatrixWorld();
          const point = new THREE.Vector3();
          let x = 0, y = 0;
          for (const group of [binBoxGroup, binLidGroup, binKnobGroup]) {
            if (!group?.visible) continue;
            group.updateMatrixWorld(true);
            group.traverseVisible(mesh => {
              if (!mesh.isMesh) return;
              const vertices = mesh.geometry.attributes.position;
              for (let i = 0; i < vertices.count; i++) {
                point.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).project(binCamera);
                x = Math.max(x, Math.abs(point.x));
                y = Math.max(y, Math.abs(point.y));
              }
            });
          }
          return { x, y };
        };
      `;
      await route.fulfill({ response, body });
    });
    async function checkFrame() {
      const { x, y } = await page.evaluate(() => window.projectParts());
      assert.ok(x > 0 && x < 0.96 && y > 0 && y < 0.65, 'Projected bounds ' + [x, y]);
    }
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/#generator');
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await checkFrame();
      const issues = await page.evaluate(() => {
        const problems = [];
        const dims = document.querySelector('#bin-hud-dims');
        const rect = dims.getBoundingClientRect();
        const stage = document.querySelector('#bin-stage').getBoundingClientRect();
        const tools = document.querySelector('#bin-tools').getBoundingClientRect();
        if (Math.abs(stage.right - rect.right) > 12 || Math.abs(stage.bottom - rect.bottom) > 10 ||
            rect.top < tools.bottom || dims.closest('.hud-pill')) problems.push('dimensions');
        const note = document.querySelector('#tab-generator > .sp-free:last-child');
        if (!note || note.scrollWidth > note.clientWidth || note.scrollHeight > note.clientHeight) problems.push('STL note');
        const buttons = [...document.querySelectorAll('#bin-tools button')];
        if (new Set(buttons.map(b => b.offsetTop)).size !== 1) problems.push('wrapped tools');
        const fab = document.querySelector('#wa-fab').getBoundingClientRect();
        for (const b of buttons) {
          const r = b.getBoundingClientRect();
          if (r.height < 44 || (r.right > fab.left && r.top < fab.bottom && r.bottom > fab.top)) problems.push(b.id);
        }
        for (const el of document.querySelectorAll('#bin-settings summary, #bin-tools')) {
          if (el.scrollWidth > el.clientWidth + 1) problems.push(el.outerHTML.slice(0, 80));
        }
        if (document.documentElement.scrollWidth > innerWidth) problems.push('page overflow');
        return problems;
      });
      assert.deepEqual(issues, [], 'Layout at ' + width + 'px: ' + issues);
    }
    await page.setViewportSize({ width: 320, height: 800 });
    const canvas = page.locator('#bin-canvas');
    await canvas.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const bounds = await canvas.boundingBox();
    const x = Math.round(bounds.x + bounds.width / 2);
    const y = Math.round(bounds.y + bounds.height / 2);
    const palette = page.locator('#bin-color-popover');
    const session = await page.context().newCDPSession(page);
    const touch = (type, ...offsets) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: offsets.map((dx, id) => ({ x: x + dx, y, id }))
    });
    await touch('touchStart', -12, 12);
    await touch('touchMove', -28, 12);
    await touch('touchEnd');
    assert.equal(await palette.isVisible(), false, 'pinch');
    await touch('touchStart', 0);
    await touch('touchMove', 32);
    await touch('touchMove', 0);
    await touch('touchEnd');
    assert.equal(await palette.isVisible(), false, 'drag back to start');
    await page.touchscreen.tap(x, y);
    await palette.waitFor({ state: 'visible', timeout: 5000 });
    const pop = await palette.boundingBox();
    assert.ok(pop.x >= bounds.x && pop.x + pop.width <= bounds.x + bounds.width);
    assert.ok(pop.y >= bounds.y && pop.y + pop.height <= bounds.y + bounds.height);
    await page.locator('#bin-pop-swatches button:not(.active)').first().tap();
    await page.locator('#bin-pop-close').tap();
    assert.equal(await palette.isVisible(), false);
    await page.locator('#bin-w-number').fill('240');
    await page.locator('#bin-w-number').press('Enter');
    assert.equal(await page.locator('#bin-w').inputValue(), '240');
    await checkFrame();
    assert.match(await page.locator('#bin-hud-dims').innerText(), /^240 ×/);
    await page.locator('#acc-lid summary').tap();
    assert.equal(await page.locator('#acc-sum-dims').isVisible(), false);
    await page.locator('[data-lid-opt="knob"]').tap();
    await checkFrame();
    await page.locator('#btn-lid-side').tap();
    await checkFrame();
    const hint = page.locator('#wallDone');
    await page.locator('#acc-divs summary').tap();
    await page.locator('[data-div-mode="custom"]').tap();
    await hint.waitFor({ state: 'visible', timeout: 5000 });
    const badge = await hint.boundingBox();
    const tools = await page.locator('#bin-tools').boundingBox();
    assert.ok(badge.y + badge.height < tools.y && badge.x + badge.width <= 320);
    await page.locator('#btn-auto-rotate-bin').tap();
    assert.equal(await page.locator('#btn-auto-rotate-bin').getAttribute('aria-pressed'), 'true');
    await page.locator('#btn-auto-rotate-bin').tap();
    await page.locator('#acc-dims summary').tap();
    await hint.waitFor({ state: 'hidden', timeout: 5000 });
    await page.locator('#acc-divs summary').tap();
    await hint.waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('[data-div-mode="grid"]').tap();
    assert.equal(await hint.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS: mobile generator');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
