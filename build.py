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
css = emit('style.css', '\n'.join(styles).encode())
html = re.sub(r'<style>.*?</style>', f'<link rel="stylesheet" href="{css}">', html, count=1, flags=re.S)
html = re.sub(r'<style>.*?</style>', '', html, flags=re.S)
module = re.search(r'<script type="module">(.*?)</script>', html, re.S)
js = emit('app.js', module[1].encode())
html = html.replace(module[0], f'<script type="module" src="{js}"></script>')
(dist / '_headers').write_bytes((root / 'core/_headers').read_bytes())
(dist / 'index.html').write_bytes(html.encode())
print('Built', dist)
