"""Build the Cloudflare static site with content-addressed assets."""
from pathlib import Path
import hashlib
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
(dist / 'index.html').write_bytes(html.encode())
# Publish only the linked pages and their public media.
pages = ['o-slowprint', 'generator-pudelek-3d', 'organizer-do-szuflady', 'organizer-na-srubki']
for source in [root / 'logo.png', *(root / page / 'index.html' for page in pages),
               *(root / 'o-slowprint/projekty').glob('*.webp')]:
    target = dist / source.relative_to(root)
    target.parent.mkdir(parents=True, exist_ok=True)
    if source.suffix == '.html':
        page_html = source.read_text(encoding='utf-8')
        theme = read('core/styles/fonts.css') + read('core/styles/editorial.css')
        page_html = page_html.replace('</head>', '<style>' + theme + '</style></head>')
        page_html = re.sub(r'\{\{ASSET:([^}]+)\}\}', lambda m: urls[m[1]], page_html)
        target.write_bytes(page_html.encode('utf-8'))
    else:
        target.write_bytes(source.read_bytes())
print('Built', dist)
