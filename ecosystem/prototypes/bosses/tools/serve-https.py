#!/usr/bin/env python3
"""Serve the repo folder over HTTPS on your own Wi-Fi, so a phone can use the camera.

Safari only allows the camera on HTTPS (or localhost). This is a plain file server with a
certificate you make yourself (see ../README.md). Standard library only. It sends nothing
anywhere; it only answers the phone that asks it.

    python3 ecosystem/prototypes/bosses/tools/serve-https.py --cert CERT.pem --key KEY.pem

It serves only the boss prototype folder. Stop it with Ctrl+C.
"""
import argparse
import functools
import http.server
import socket
import ssl
import sys
from pathlib import Path

# Only the prototype folder is served, not the whole repo: anyone on the Wi-Fi can reach it.
ROOT = Path(__file__).resolve().parents[1]


def local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))      # no packet is sent; this only picks the Wi-Fi address
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--cert', required=True, help='certificate file (PEM)')
    p.add_argument('--key', required=True, help='private key file (PEM)')
    p.add_argument('--port', type=int, default=8443)
    p.add_argument('--bind', default='0.0.0.0', help='0.0.0.0 = reachable on your Wi-Fi')
    a = p.parse_args()
    for f in (a.cert, a.key):
        if not Path(f).is_file():
            sys.exit(f'Not found: {f}. Make the certificate first (README.md, "Test it on a phone").')
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer((a.bind, a.port), handler)
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(a.cert, a.key)
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    print(f'Open on the phone: https://{local_ip()}:{a.port}/')
    print(f'Serving only {ROOT}')
    print('Ctrl+C stops it.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('\nStopped.')


if __name__ == '__main__':
    main()
