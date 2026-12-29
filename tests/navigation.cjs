const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']});
  try {
    for (const mode of ['no-webgl','blocked-script','runtime-error']) {
      const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      if(mode==='blocked-script') await p.route('**/assets/app.*.js',r=>r.abort());
      if(mode==='runtime-error') await p.route('**/assets/app.*.js',r=>r.fulfill({
        contentType:'application/javascript',
        body:'throw new Error("Simulated app initialization failure");'
      }));
      await p.goto((process.env.TEST_URL||'http://127.0.0.1:8000/')+'#zamowienia');
      const check=async tab=>{
        await p.waitForSelector('#tab-'+tab+'.active');
        assert.equal(await p.locator('.tab-view:visible').count(),1);
        assert.equal(new URL(p.url()).hash,'#'+tab);
      };
      await check('zamowienia');
      assert.equal(await p.isVisible('#load-error'),mode!=='no-webgl');
      for(const tab of ['sklep','kontakt','wycena','start']){
        await p.tap('.navbar [data-tab="'+tab+'"]');
        await check(tab);
      }
      await p.goBack();
      await check('wycena');
      if(mode==='no-webgl'){
        await p.tap('#account-btn');
        await p.tap('#acc-dd-orders');
        await check('zamowienia');
        await p.tap('#btn-orders-login');
        await p.waitForSelector('#auth-modal.open');
      }
      assert.deepEqual(errors,mode==='runtime-error'?['Simulated app initialization failure']:[]);
      console.log('PASS navigation',mode);
      await p.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
