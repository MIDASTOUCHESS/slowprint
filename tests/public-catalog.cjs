// Confirm a crawler without JS can follow links and see each model in full.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = file => fs.readFileSync('dist/' + file, 'utf8');
const base = 'https://slowprint.pl/';
const html = read('katalog/index.html');
assert.ok(read('index.html').includes('href="/katalog/"'));
assert.ok(read('robots.txt').includes('Sitemap: ' + base + 'sitemap.xml'));
assert.ok(read('llms.txt').includes(base + 'katalog/'));
const pages = [...read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);
assert.ok(pages.includes(base + 'katalog/'));
for (const page of pages) {
  assert.ok(page.startsWith(base) && page.endsWith('/'));
  assert.ok(read(page.slice(base.length) + 'index.html').includes('rel="canonical" href="' + page + '"'));
}
assert.ok(!html.includes('{{'));
const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const items = schema.mainEntity.itemListElement;
const body = html.split('<body>')[1];
assert.equal(items.length, 12);
assert.equal(new Set(items.map(({item})=>item.url)).size, items.length);
for (const {item} of items) {
  const url = new URL(item.url);
  assert.equal(url.pathname, '/katalog/');
  const card = body.split('<article id="' + url.hash.slice(1) + '">')[1].split('</article>')[0];
  const photo = new URL(item.image).pathname;
  assert.ok(fs.existsSync('dist' + photo));
  for (const text of [item.name, item.size, item.description, item.category, photo]) assert.ok(card.includes(text), text);
}
console.log('PASS public catalog, model links and photos, robots, sitemap and llms.txt');
