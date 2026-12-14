#!/usr/bin/env python3
"""Serve the BroteinSite folder over HTTPS so a phone on the same Wi-Fi can test motion and GPS.

Standard library only. It never makes the certificate itself: the first time it prints the
openssl line to run. Stop it with Ctrl+C.

    python3 ecosystem/prototypes/running/tools/serve-https.py [--port 8443] [--bind 0.0.0.0]

--bind 0.0.0.0 makes it reachable from other devices on your network while it runs.
Use --bind 127.0.0.1 to keep it on this computer only.

Only the ecosystem/prototypes/ folder is served. Everything else in the repo (git history,
the app, any local settings) answers 404, so nothing else leaks onto the Wi-Fi.
"""
import argparse
import functools
import http.server
import socket
import ssl
import sys
import urllib.parse
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]          # the BroteinSite folder
CERT = HERE / 'cert' / 'cert.pem'
KEY = HERE / 'cert' / 'key.pem'
ALLOWED = '/ecosystem/prototypes/'


class PrototypesOnly(http.server.SimpleHTTPRequestHandler):
    """Serves files under ALLOWED only. No dot files, no folder listings, no cert folder."""

    def _blocked(self):
        path = urllib.parse.unquote(self.path.split('?', 1)[0].split('#', 1)[0])
        parts = [p for p in path.split('/') if p]
        return (not path.startswith(ALLOWED) or '..' in parts or any(p.startswith('.') for p in parts)
                or 'cert' in parts or path.endswith('/') and not (ROOT / path.lstrip('/') / 'index.html').exists())

    def send_head(self):
        if self._blocked():
            self.send_error(404, 'Not here')
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, 'Not here')
        return None


def local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))   # no packet is sent; this only picks the network card
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--port', type=int, default=8443)
    parser.add_argument('--bind', default='0.0.0.0')
    args = parser.parse_args()
    if not CERT.exists() or not KEY.exists():
        print('No certificate yet. Make a self-signed one (valid 30 days), then run this again:\n')
        print(f'  mkdir -p "{CERT.parent}" && openssl req -x509 -newkey rsa:2048 -nodes -days 30 '
              f'-subj "/CN=havoc-run-mock" -keyout "{KEY}" -out "{CERT}"\n')
        return 1
    handler = functools.partial(PrototypesOnly, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer((args.bind, args.port), handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(certfile=str(CERT), keyfile=str(KEY))
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    host = local_ip() if args.bind == '0.0.0.0' else args.bind
    print(f'Open on the phone: https://{host}:{args.port}/ecosystem/prototypes/running/')
    print('Accept the certificate warning once. Ctrl+C stops the server.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
