// Dependency-free regression test for the five Polish pages in this PR.
const fs = require('node:fs');
const assert = require('node:assert/strict');

function verify(files, assert) {
  const base = 'https://slowprint.pl/';
  const paths = ['index.html', 'o-slowprint/index.html', 'generator-pudelek-3d/index.html', 'organizer-do-szuflady/index.html', 'organizer-na-srubki/index.html'];
  const shared = new Map();
  for (const [i, path] of paths.entries()) {
    const html = files[path];
    const url = base + path.replace('index.html', '');
    assert.ok(html, path);
    assert.ok(/<html lang="pl"/.test(html), path);
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/g)?.length, 1, path);
    assert.ok(html.includes('rel="canonical" href="' + url + '"'), path);
    assert.ok(html.includes('property="og:url" content="' + url + '"'), path);
    assert.ok(!/<link[^>]*hreflang=/i.test(html), 'No alternate before translation');
    assert.ok(!/href="(?:https:\/\/slowprint\.pl)?\/en(?:\/|")/.test(html), 'No EN link before translation');
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, path);
    const data = JSON.parse(blocks[0][1]);
    assert.equal(data['@context'], 'https://schema.org');
    const graph = data['@graph'];
    const types = Object.fromEntries(graph.map(item => [item['@type'], item]));
    const ids = new Set(graph.map(item => item['@id']));
    assert.equal(ids.size, graph.length, path);
    const org = types.Organization, site = types.WebSite, app = types.WebApplication;
    assert.equal(org.slogan, 'Twój pomysł na wymiar');
    assert.equal(org.name, 'slowprints');
    assert.equal(org.url, base);
    assert.equal(org.logo, base + 'logo.png');
    assert.equal(site.inLanguage, 'pl');
    assert.equal(app.inLanguage, 'pl');
    assert.equal(app.offers.price, 0);
    assert.equal(app.offers.priceCurrency, 'PLN');
    assert.ok(app.offers.description.includes('Wydruk fizyczny'));
    assert.ok(!('aggregateRating' in app) && !('review' in app));
    assert.ok(!('areaServed' in org) && !('areaServed' in app));
    assert.ok(!('sameAs' in org) && !types.Product);
    if (i < 2) {
      assert.equal(types.Service.areaServed.name, 'Polska');
      assert.equal(types.Service.provider['@id'], org['@id']);
    } else assert.ok(!types.Service);
    const page = types.WebPage || types.AboutPage;
    assert.equal(page.url, url);
    assert.equal(page['@id'], url + '#webpage');
    assert.equal(page.inLanguage, 'pl');
    assert.equal(page.isPartOf['@id'], site['@id']);
    assert.equal(page.about['@id'], i < 2 ? org['@id'] : app['@id']);
    for (const entity of [org, site, app, ...(types.Service ? [types.Service] : [])]) {
      const key = entity['@id'];
      if (shared.has(key)) assert.deepEqual(entity, shared.get(key));
      else shared.set(key, entity);
    }
    function checkRefs(value) {
      if (!value || typeof value !== 'object') return;
      if (Object.keys(value).length === 1 && value['@id']) assert.ok(ids.has(value['@id']), 'Unresolved ' + value['@id']);
      for (const v of Object.values(value)) checkRefs(v);
    }
    checkRefs(graph);
    const body = html.slice(html.indexOf('<body'));
    assert.ok(body.includes(org.slogan), 'Slogan must be visible');
    assert.ok(body.includes('Obecnie interfejs jest dostępny po polsku'));
    if (i) {
      assert.ok(body.includes('aria-label="Ścieżka nawigacji"'));
      assert.equal(types.BreadcrumbList.itemListElement[0].item, base);
      assert.equal(types.BreadcrumbList.itemListElement[1].item, url);
      assert.ok(body.includes('aria-current="page">' + types.BreadcrumbList.itemListElement[1].name));
    }
    for (const p of paths.slice(1)) assert.ok(body.includes('href="/' + p.replace('index.html', '') + '"'), path);
  }
  return paths.length;
}
if (require.main === module) {
  const files = Object.fromEntries(['index.html', 'o-slowprint/index.html', 'generator-pudelek-3d/index.html', 'organizer-do-szuflady/index.html', 'organizer-na-srubki/index.html'].map(p => [p, fs.readFileSync(p, 'utf8')]));
  console.log('PASS: SEO checks across ' + verify(files, assert) + ' pages');
  const built = Object.fromEntries(Object.keys(files).map(path => [path, fs.readFileSync('dist/' + path, 'utf8')]));
  verify(built, assert);
  assert.ok(fs.existsSync('dist/logo.png'));
  for (const html of Object.values(built)) {
    assert.ok(!html.includes('{{ASSET:') && !html.includes('{{FILE:'));
    for (const [, path] of html.matchAll(/src="(\/[^"]+)"/g)) assert.ok(fs.existsSync('dist' + path), path);
  }
  console.log('PASS: R05 dist/index.html and four published pages');
}
module.exports = verify;
