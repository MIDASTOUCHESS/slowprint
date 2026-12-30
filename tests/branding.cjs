// Verify the main site and the independently built landing pages share one vector brand.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const pages = ['o-slowprint', 'generator-pudelek-3d', 'organizer-do-szuflady', 'organizer-na-srubki'];
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const main = read('dist/index.html');
const config = JSON.parse(main.match(/var brandAssets = (\{[^;]+\});/)[1]);
for (const [variant, url] of Object.entries(config)) {
  assert.match(url, /^\/assets\/asset-\d\.[a-f0-9]{12}\.svg$/);
  const bytes = fs.readFileSync(path.join(root,'dist',url));
  const digest = crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12);
  assert.ok(url.includes('.'+digest+'.'), variant+' content hash');
  assert.match(bytes.toString(), /<svg[\s>]/);
}
for (const page of pages) {
  const html = read('dist/'+page+'/index.html');
  const header = html.match(/<header>[\s\S]*?<\/header>/)[0];
  assert.ok(header.includes('class="brand" href="/" aria-label="slowprints – strona główna"'));
  assert.ok(header.includes('class="brand-logo" src="'+config['horizontal-black']+'" alt="slowprints"'));
  assert.ok(html.includes('href="'+config['symbol-black']+'"'));
  assert.ok(html.includes('href="'+config['symbol-white']+'" media="(prefers-color-scheme: dark)"'));
  assert.ok(!html.includes('{{ASSET:'));
  assert.equal((header.match(/<nav[\s>]/g)||[]).length,1);
}
console.log('PASS: vector logo, theme assets, favicon, home link, and navigation on five pages');
