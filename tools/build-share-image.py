#!/usr/bin/env python3
"""Builds photos/havoc-share-orange.png, the 1200x630 link-preview picture (og:image / twitter:image).

Renders tools/share-image.html in headless Chrome at exactly 1200x630 and saves the PNG.
The page uses the self-hosted General Sans and the orange-legs photo, so it needs no network.

    python3 tools/build-share-image.py
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'tools' / 'share-image.html'
TARGET = ROOT / 'photos' / 'havoc-share-orange.png'
WIDTH, HEIGHT = 1200, 630
FONT_WAIT_MS = 8000
CHROME = os.environ.get('CHROME') or '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'


def main():
    if not Path(CHROME).exists():
        sys.exit(f'Chrome not found at {CHROME}; set CHROME=/path/to/chrome')
    with tempfile.TemporaryDirectory() as profile:
        result = subprocess.run([
            CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars',
            '--force-device-scale-factor=1', f'--user-data-dir={profile}',
            '--allow-file-access-from-files', f'--window-size={WIDTH},{HEIGHT}',
            f'--virtual-time-budget={FONT_WAIT_MS}', f'--screenshot={TARGET}', SOURCE.as_uri(),
        ], capture_output=True, text=True, timeout=120)
    if result.returncode != 0 or not TARGET.exists():
        sys.exit(f'Chrome failed ({result.returncode}):\n{result.stderr}')
    print(f'{TARGET.relative_to(ROOT)}: {TARGET.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
