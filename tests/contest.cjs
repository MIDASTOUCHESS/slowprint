const assert = require('node:assert/strict');
const fs = require('node:fs');
const {DatabaseSync} = require('node:sqlite');
const {chromium} = require('playwright');

(async()=>{
  const {default:worker,month} = await import('../worker/contest.mjs');
  const {projectDecode,projectEncode} = await import('../config/settings.js');
  const base = process.env.TEST_URL || 'http://127.0.0.1:8000/';
  assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(__dirname+'/../database/03-contest.sql','utf8'));
  const env = {
    CONTEST_EDITION:month(new Date()),CONTEST_RULES:'/rules.pdf',
    CONTEST_LIMIT:{limit:async()=>({success:true})},
    CONTEST_DB:{prepare:sql=>({bind:(...args)=>({run:()=>({success:true,meta:db.prepare(sql).run(...args)})})})}
  };
  const make = (data, origin=new URL(base).origin)=>new Request(base+'api/contest',{
    method:data?'POST':'GET',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)
  });
  assert.equal(month(new Date('2026-03-31T22:30:00Z')),'2026-04');
  assert.deepEqual(await (await worker.fetch(make(),{})).json(),{active:false});
  assert.equal((await worker.fetch(make({}),{})).status,403);
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
    page.setDefaultTimeout(90000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/api/contest',async route=>{
      const r=route.request();
      const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:r.headers(),body:r.postData()}),env);
      await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
    });
    await page.goto(base+'#generator');
    await page.tap('#contest-open:enabled');
    await page.fill('#contest-title','Mój organizer');
    await page.fill('#contest-email','local@example.invalid');
    await page.check('#contest-accept');
    if(process.env.CONTEST_PREVIEW) await page.screenshot({path:process.env.CONTEST_PREVIEW});
    await page.tap('#contest-submit');
    await page.waitForFunction(()=>document.querySelector('#contest-status').textContent.startsWith('Zgłoszenie przyjęte'));
    const entry=db.prepare('SELECT * FROM contest_entries').get();
    const data={...entry,accepted:true};
    const p=projectDecode(entry.code);
    assert.equal(p.w,120);
    const send=async (patch,origin)=>(await worker.fetch(make({...data,...patch},origin),env)).status;
    assert.equal(await send({}),409);
    assert.equal(await send({},'https://example.invalid'),403);
    for(const patch of [{accepted:false},{edition:'2000-01'},{title:'a'},{email:'x'},{code:'bad'},
      {code:projectEncode({...p,w:241})},{code:projectEncode({...p,materialId:'abs'})}])
      assert.equal(await send(patch),400);
    assert.equal(db.prepare('SELECT count(*) n FROM contest_entries').get().n,1);
    console.log('PASS local entry, duplicate, origin, consent, edition, limits and materials');
    await page.tap('#contest-close');
    await page.tap('#contest-tools summary');
    await page.fill('#contest-code',projectEncode({...p,w:145}));
    await page.tap('#contest-restore');
    assert.equal(await page.inputValue('#bin-w'),'145');
    await page.fill('#contest-code',entry.code);
    await page.tap('#contest-restore');
    assert.equal(await page.inputValue('#bin-w'),'120');
    assert.match(await page.textContent('#contest-result'),/Odtworzono/);
    const [download]=await Promise.all([page.waitForEvent('download'),page.tap('#btn-bin-download')]);
    const file=fs.readFileSync(await download.path());
    assert.equal(file.length,84+50*file.readUInt32LE(80));
    assert.ok(file.length>84);
    assert.deepEqual(errors,[]);
    console.log('PASS restored design and STL export',file.length);
  } finally {await browser.close(); db.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
