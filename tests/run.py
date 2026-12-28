"""Rebuild and run every CJS test against local dist, without a deployed server."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import sys
from threading import Thread

root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, 'build.py'], cwd=root, check=True)


class StaticFiles(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if len(args) > 1 and str(args[0]).startswith('GET') and str(args[1]) == '200':
            return
        super().log_message(fmt, *args)


handler = partial(StaticFiles, directory=str(root / 'dist'))
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
    port = str(server.server_port)
    env = dict(os.environ, PORT=port, TEST_URL=f'http://127.0.0.1:{port}/')
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        for test in sorted((root / 'tests').glob('*.cjs')):
            print(test.name, flush=True)
            subprocess.run(['node', str(test)], cwd=root, env=env, check=True)
    finally:
        server.shutdown()
