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
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 8000) + '/');
    await page.waitForFunction(() => document.querySelector('#bin-fit-info').textContent.includes('✓'));
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await checkFrame();
      const issues = await page.evaluate(() => {
        const problems = [];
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
    await page.locator('#bin-w-number').fill('240');
    await page.locator('#bin-w-number').press('Enter');
    assert.equal(await page.locator('#bin-w').inputValue(), '240');
    await checkFrame();
    await page.locator('#acc-lid summary').tap();
    await page.locator('[data-lid-opt="knob"]').tap();
    await checkFrame();
    await page.locator('#btn-lid-side').tap();
    await checkFrame();
    assert.deepEqual(errors, []);
    console.log('PASS: mobile generator');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
