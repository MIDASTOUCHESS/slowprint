const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../commerce/orders.js'), 'utf8');
async function run({fileLink = '', emailSent = true, dbSaved = true, validQuote = true, available = true, editCart = false} = {}) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: ({'ord-link':fileLink,'ord-name':'Tester','ord-email':'qa@example.test'})[id] || '',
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
  let sends = 0, inserts = 0;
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
    trackLead() {}, saveLocalOrder() {}, saveCart() {},
    cartContentEl: element('cart-content'),
    orderDoneEl: element('order-done'),
    supabase: {
      rpc: () => ({ abortSignal: async () => ({ data: validQuote }) }),
      from: () => ({ insert: records => {
        inserts++;
        [dbRecord] = records;
        return { abortSignal: async () => ({error: dbSaved ? null : new Error('test')}) };
      } }),
    },
    sendViaWeb3Forms: async () => {
      sends++;
      if (editCart) context.cart[0].qty = 2;
      return {ok: emailSent, message:'test failure'};
    },
  };
  vm.runInNewContext(source, context);
  const event = { preventDefault() {}, target: form };
  const pending = form.cb(event);
  await form.cb(event);
  await pending;
  return { sends, inserts, element, context, dbRecord };
}
(async () => {
  const normal = await run();
  assert.equal(normal.sends, 1);
  assert.equal(normal.inserts, 1);
  assert.equal(normal.context.cart.length, 0);
  assert.match(normal.element('done-mailto-btn').href, /^mailto:.*TEST-1/);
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
