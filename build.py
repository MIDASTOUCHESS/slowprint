from pathlib import Path
import re
root=Path(__file__).resolve().parent
s=(root/'index.template.html').read_bytes().decode('utf-8')
s=re.sub(r'\{\{FILE:([^}]+)\}\}',lambda m:(root/m[1]).read_bytes().decode('utf-8'),s)
out=root/'dist'/'index.html'; out.parent.mkdir(exist_ok=True); out.write_bytes(s.encode('utf-8'))
print(out)
