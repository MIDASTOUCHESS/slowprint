"""Build the Cloudflare static site with content-addressed assets."""
from pathlib import Path
import hashlib
import json
from html import escape
import re

root = Path(__file__).resolve().parent
dist = root / 'dist'
assets = dist / 'assets'
assets.mkdir(parents=True, exist_ok=True)
urls = {}

def emit(name, data):
    stem, suffix = name.rsplit('.', 1)
    digest = hashlib.sha256(data).hexdigest()[:12]
    path = assets / f'{stem}.{digest}.{suffix}'
    path.write_bytes(data)
    urls[name] = '/assets/' + path.name
    return urls[name]

for path in sorted((root / 'engine/static').iterdir()):
    if path.is_file() and not path.name.startswith('.'):
        emit(path.name, path.read_bytes())

def read(name):
    return (root / name).read_text(encoding='utf-8')

for icon in ("favicon.ico", "slowprints-192.png"):
    (dist / icon).write_bytes((root / "core" / icon).read_bytes())

def add_icons(page):
    return page.replace("</head>", '<link rel="icon" type="image/png" sizes="192x192" href="/slowprints-192.png">\n<link rel="apple-touch-icon" href="/slowprints-192.png">\n</head>')

html = re.sub(r'\{\{FILE:([^}]+)\}\}', lambda m: read(m[1]), read('index.template.html'))
html = re.sub(r'\{\{ASSET:([^}]+)\}\}', lambda m: urls[m[1]], html)
styles = re.findall(r'<style>(.*?)</style>', html, re.S)
# Keep the layout available even when separate asset requests fail.
html = re.sub(r'<style>.*?</style>', '', html, flags=re.S)
html = html.replace('</head>', '<style>' + '\n'.join(styles) + '</style></head>')
module = re.search(r'<script type="module">(.*?)</script>', html, re.S)
js = emit('app.js', module[1].encode())
html = html.replace(module[0], f'<script type="module" src="{js}"></script>')
(dist / '_headers').write_bytes((root / 'core/_headers').read_bytes())
(dist / 'index.html').write_bytes(add_icons(html).encode())
# Publish only the linked pages and their public media.
pages = ['o-slowprint', 'generator-pudelek-3d', 'organizer-do-szuflady', 'organizer-na-srubki']
# Keep the public, script-free collection in sync with the shop's model data.
base = 'https://slowprint.pl/'
def render_collection(template):
    source = read('config/catalog.js').split('const collectionModels =', 1)[1].lstrip()
    models, _ = json.JSONDecoder().raw_decode(source)
    cards, items = [], []
    for pos, model in enumerate(models, 1):
        anchor = 'sp-' + model['id']
        photo = re.sub(r'\{\{ASSET:([^}]+)\}\}', lambda m: urls[m[1]], model['photo'])
        dimensions = ' × '.join(f'{v:g}' for v in model['size']).replace('.', ',') + ' mm'
        name = escape(model['name'])
        cards.append(f'''<article id="{escape(anchor)}">
<img loading="lazy" src="{escape(photo)}" alt="Organizer {name} w przykładowej aranżacji">
<small>{escape(model['category'])} · {dimensions}</small>
<h2><a href="#{escape(anchor)}">{name}</a></h2>
<p>{escape(model['desc'])}</p></article>''')
        items.append({'@type':'ListItem', 'position':pos, 'item':{
            '@type':'Product', 'name':model['name'], 'brand':{'@type':'Brand','name':'slowprints'},
            'url':base+'katalog/#'+anchor, 'image':base+photo.lstrip('/'),
            'category':model['category'], 'description':model['desc'],
            'size':dimensions, 'material':'PLA Matte'}})
    schema = {'@context':'https://schema.org','@type':'CollectionPage',
              'url':base+'katalog/', 'name':'Organizery drukowane w 3D', 'inLanguage':'pl',
              'mainEntity':{'@type':'ItemList','itemListElement':items}}
    data = json.dumps(schema, ensure_ascii=False).replace('<', r'\u003c')
    return template.replace('{{CATALOG_CARDS}}', '\n'.join(cards)).replace('{{CATALOG_JSON}}', data)

pages.append('katalog')
# Public IndexNow domain verification file.
indexnow_key = 'b634810445d4a210fd561925689239c8'
(dist / (indexnow_key + '.txt')).write_bytes(indexnow_key.encode())
(dist / 'robots.txt').write_bytes((root / 'core/robots.txt').read_bytes())
links = [base] + [base + page + '/' for page in pages]
sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
sitemap.extend(f'  <url><loc>{link}</loc></url>' for link in links)
(dist / 'sitemap.xml').write_bytes(('\n'.join(sitemap + ['</urlset>', ''])).encode())
(dist / 'llms.txt').write_bytes(f'''# slowprints

> Polska marka organizerów drukowanych w 3D. Wydruki fizyczne są płatne. Zapytanie można wysłać bez konta, a zakup potwierdzić e-mailem po ustaleniu ceny i terminu.

## Oferta

- [Katalog organizerów]({base}katalog/): zdjęcia, opisy i wymiary modeli z PLA Matte.
- [Sklep]({base}#sklep): wybór koloru, orientacyjne ceny i koszyk. Wymaga JavaScriptu.
- [Generator pudełek 3D]({base}generator-pudelek-3d/): własne wymiary i bezpłatne pobranie projektu STL.
- [Organizer do szuflady]({base}organizer-do-szuflady/)
- [Organizer na śrubki]({base}organizer-na-srubki/)
- [O slowprints]({base}o-slowprint/)
'''.encode())

for source in [root / 'logo.png', *(root / page / 'index.html' for page in pages),
               *(root / 'o-slowprint/projekty').glob('*.webp')]:
    target = dist / source.relative_to(root)
    target.parent.mkdir(parents=True, exist_ok=True)
    if source.suffix == '.html':
        page_html = source.read_text(encoding='utf-8')
        if source.parent.name == 'katalog':
            page_html = render_collection(page_html)
        theme = read('core/styles/fonts.css') + read('core/styles/editorial.css')
        page_html = page_html.replace('</head>', '<style>' + theme + '</style></head>')
        page_html = re.sub(r'\{\{ASSET:([^}]+)\}\}', lambda m: urls[m[1]], page_html)
        target.write_bytes(add_icons(page_html).encode('utf-8'))
    else:
        target.write_bytes(source.read_bytes())
print('Built', dist)

# Serve the exact Search Console URL without Cloudflare's clean-URL redirect.
google_file = 'google4eab60f293797a80.html'
(dist / google_file).write_bytes(f'google-site-verification: {google_file}'.encode())
(dist / '_redirects').write_bytes(f'/{google_file} /google-verification.txt 200\n'.encode())
(dist / 'google-verification.txt').write_bytes((dist / google_file).read_bytes())
