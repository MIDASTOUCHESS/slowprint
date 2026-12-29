const {chromium} = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--disable-webgl']});
  try {
    for (const offline of [false,true]) {
      const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      if(offline) await p.route('**/assets/app.*.js',r=>r.abort());
      await p.goto((process.env.TEST_URL||'http://127.0.0.1:8000/')+'#zamowienia');
      const check=async tab=>{
        await p.waitForSelector('#tab-'+tab+'.active');
        assert.equal(await p.locator('.tab-view:visible').count(),1);
        assert.equal(new URL(p.url()).hash,'#'+tab);
      };
      await check('zamowienia');
      assert.equal(await p.isVisible('#load-error'),offline);
      for(const tab of ['sklep','kontakt','wycena','start']){
        await p.tap('.navbar [data-tab="'+tab+'"]');
        await check(tab);
      }
      await p.goBack();
      await check('wycena');
      if(!offline){
        await p.tap('#account-btn');
        await p.tap('#acc-dd-orders');
        await check('zamowienia');
        await p.tap('#btn-orders-login');
        await p.waitForSelector('#auth-modal.open');
      }
      assert.deepEqual(errors,[]);
      console.log('PASS navigation without '+(offline?'app.js':'WebGL'));
      await p.close();
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
