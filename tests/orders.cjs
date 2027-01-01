const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../commerce/orders.js'), 'utf8');
async function run({fileLink = '', fields = {}, courier = false, manual = '', emailSent = true, dbSaved = true, validQuote = true, available = true, editCart = false} = {}) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: ({'ord-link':fileLink,'ord-name':'Tester','ord-email':'qa@example.test','ord-phone':'+48 500 000 000','ord-locker':'waw01m','ord-street':'Długa 12/4','ord-postcode':'00001','ord-city':'Warszawa',...fields})[id] || '',
      checked: id==='inpost-locker' ? !courier : id==='inpost-courier' && courier,
      setCustomValidity(message) { this.error = message; },
      reportValidity() { return !this.error; }, focus() {},
      disabled: false, textContent: '', hidden:true,
      classList: { add() {}, remove() {} },
      addEventListener(type, cb) { this.cb = cb; },
    });
    return elements.get(id);
  };
  const submit = element('submit');
  const form = element('order-form');
  form.querySelector = () => submit;
  form.reportValidity = () => true;
  form.reset = () => {};
  let sends = 0, inserts = 0, checks = 0, local = 0, leads = 0, message;
  let dbRecord;
  const context = {
    document: { getElementById: element },
    cart: [{ name:'Druk 3D: test.stl', qty: 1, unitPriceGross: 12, isExternalStl:true, stlBasis:{} }],
    generateOrderId: () => 'TEST-1',
    CONTACT_EMAIL: 'owner@example.test',
    FREE_SHIPPING_MIN_GROSS: 250,
    validCartQty: () => true,
    cartItemAvailable: () => available,
    setCartQty: () => true,
    alert: () => {},
    AbortSignal, URL,
    currentUser: null,
    trackLead() {leads++}, saveLocalOrder() {local++}, saveCart() {}, cartDrawerItem: () => false,
    cartContentEl: element('cart-content'),
    orderDoneEl: element('order-done'),
    supabase: {
      rpc: () => { checks++; return { abortSignal: async () => ({ data: validQuote }) }; },
      from: () => ({ insert: records => {
        inserts++;
        [dbRecord] = records;
        return { abortSignal: async () => ({error: dbSaved ? null : new Error('test')}) };
      } }),
    },
    sendViaWeb3Forms: async payload => {
      message = payload.message;
      sends++;
      if (editCart) context.cart[0].qty = 2;
      return {ok: emailSent, message:'test failure'};
    },
  };
  if (manual) {
    if (manual === 'only') context.cart = [];
    context.cart.push({name:'Stojak', qty:2, unitPriceGross:null, manualQuote:true});
  }
  vm.runInNewContext(source, context);
  const event = { preventDefault() {}, target: form };
  const pending = form.cb(event);
  await form.cb(event);
  await pending;
  return { sends, inserts, element, context, dbRecord, message, checks, local, leads };
}
(async () => {
  const normal = await run();
  assert.equal(normal.sends, 1);
  assert.equal(normal.inserts, 1);
  assert.equal(normal.context.cart.length, 0);
  assert.match(normal.element('done-mailto-btn').href, /^mailto:.*TEST-1/);
  assert.match(normal.dbRecord.notes, /Paczkomat InPost · WAW01M/);
  assert.match(normal.message, /Paczkomat InPost · WAW01M/);
  assert.equal(normal.checks, 1);
  assert.equal(normal.local, 1);
  assert.equal(normal.leads, 1);
  const courier = await run({courier:true, fields:{'ord-notes':'Pilne'}});
  for (const text of [courier.dbRecord.notes, courier.message]) {
    assert.match(text, /Kurier InPost · Długa 12\/4, 00-001 Warszawa/);
    assert.match(text, /Pilne/);
    assert.doesNotMatch(text, /WAW01M/);
  }
  for (const field of ['ord-phone','ord-locker','ord-postcode','ord-city','ord-street']) {
    const bad = await run({courier:field!=='ord-locker', fields:{[field]:'??'}});
    assert.equal(bad.sends + bad.inserts + bad.checks, 0);
    assert.ok(bad.element(field).error);
    assert.equal(bad.context.cart.length, 1);
  }
  for (const manual of ['only','mixed']) {
    const request = await run({manual});
    assert.equal(request.sends, 1);
    assert.equal(request.inserts + request.checks + request.local + request.leads, 0);
    assert.match(request.message, /Stojak .*wycena indywidualna/);
    assert.match(request.message, /Paczkomat InPost · WAW01M/);
    assert.doesNotMatch(request.message, /0\.00 zł brutto/);
    if (manual==='mixed') assert.match(request.message, /12\.00 zł brutto \+ wycena indywidualna/);
    assert.equal(request.context.cart.length, 0);
    const undelivered = await run({manual,emailSent:false});
    assert.equal(undelivered.context.cart.length, manual==='only' ? 1 : 2);
    assert.equal(undelivered.inserts + undelivered.checks + undelivered.local, 0);
  }
  const invalid = await run({fileLink:'javascript:alert(1)'});
  assert.equal(invalid.sends, 0);
  assert.equal(invalid.inserts, 0);
  assert.match(invalid.element('order-status').textContent, /link/);
  for (const blocked of [{validQuote:false}, {available:false}]) {
    const rejected = await run(blocked);
    assert.equal(rejected.sends, 0);
    assert.equal(rejected.inserts, 0);
  }
  const saved = await run({emailSent:false, editCart:true, fileLink:'https://example.test/test.stl'});
  assert.equal(saved.dbRecord.items[0].qty, 1);
  assert.equal(saved.context.cart[0].qty, 2);
  assert.match(saved.element('done-stl-hint').textContent, /Zgłoszenie zapisano/);
  const failed = await run({emailSent:false, dbSaved:false});
  assert.equal(failed.context.cart.length, 1);
  assert.match(failed.element('order-status').textContent, /TEST-1/);
  console.log('PASS order submission, duplicate guard, unsafe link, unavailable cart item, rejected server price, partial/no delivery, concurrent cart');
})().catch(err => { console.error(err); process.exitCode = 1; });
