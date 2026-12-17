"""Sheet of design 6 (needs the repo served on 127.0.0.1:8123 and docs/frames-6-*.png from frames.py).

    python3 ecosystem/prototypes/set-tick/designs/6/test/sheet.py

Saves docs/sheet-6.png: one row with the six frames, the same idea as a row of docs/sheet.png.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STAGE = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser  # noqa: E402

ORIGIN = 'http://127.0.0.1:8123/ecosystem/prototypes/set-tick/'
FRAMES = [('tick-x1', 'Tick x1'), ('tick-x2', 'Tick x2'), ('tick-x3', 'Tick x3, full combo'),
          ('done-burst', 'All sets done'), ('rest', 'Rest, cooling ingot'), ('rest-end', 'Rest end, LIFT')]
WIDTH, HEIGHT = 1320, 560

BUILD = """(() => {
  const frames = %s;
  document.head.innerHTML = '<style>body{margin:0;background:#0b0b0d;color:#eee;font:600 15px system-ui}'
    + 'h1{font-size:20px;margin:16px 20px 10px}.row{display:flex;gap:12px;padding:0 20px}'
    + 'figure{margin:0;width:200px}img{width:200px;display:block;border-radius:10px}'
    + 'figcaption{margin-top:6px;color:#bbb;font-weight:500}</style>';
  document.body.innerHTML = '<h1>6 Forge combo</h1><div class="row">' + frames.map(([f, label]) =>
    '<figure><img src="docs/frames-6-' + f + '.png"><figcaption>' + label + '</figcaption></figure>').join('') + '</div>';
  return Promise.all([...document.images].map(i => i.decode())).then(() => true);
})()"""


def main():
    with Browser() as browser:
        page = browser.new_page(width=WIDTH, height=HEIGHT, scale=2)
        page.goto(ORIGIN + 'README.md')
        page.eval(BUILD % json.dumps(FRAMES))
        page.screenshot(os.path.join(STAGE, 'docs', 'sheet-6.png'))
    print('saved docs/sheet-6.png')


if __name__ == '__main__':
    main()
