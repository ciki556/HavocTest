"""Frames and the contact sheet for the shatter designs (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/shatter/tools/make_sheet.py capture DIR      every 50 ms, 0 to 2200, per design
    python3 ecosystem/prototypes/shatter/tools/make_sheet.py sheet DIR OUT.png  4 key frames a design (KEYS below)

Frames are taken on a slowed clock (the stage's slow-mo at RATE), so a screenshot lands within a few
ms of its time. Chrome gets software WebGL (SwiftShader), so design 4 shows the path a phone runs.
One kind and seed for all (KIND, SEED) at 390x844, so the rows compare.
"""
import base64
import html
import sys
from pathlib import Path

sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser  # noqa: E402

BASE = 'http://127.0.0.1:8123/ecosystem/prototypes/shatter/index.html'
SLOWMO = '/ecosystem/prototypes/shatter/stage/slowmo.js'
RATE = 0.08
GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']   # so design 4 shows its WebGL path
STEP_MS = 50
END_MS = 2200
KIND, SEED = 'pb', 7
W, H = 390, 844

# The four key frames (ms after the call) for each design: build-up, hit, break, card.
KEYS = {
    0: (200, 450, 1100, 2200),
    1: (200, 400, 800, 2200),
    2: (250, 300, 500, 2200),
    3: (500, 700, 900, 2200),
    4: (200, 300, 500, 2200),
    5: (500, 900, 1100, 2200),
}
NAMES = {0: 'Current', 1: 'Obsidian punch', 2: 'Lightning split', 3: 'Forge burst',
         4: 'Floodlight glass', 5: 'Implosion'}
STAGES = ('build-up', 'hit', 'break', 'card')

START = '''(async () => {
  const sm = await import('%s');
  const hide = document.createElement('style');   // the stage's own controls are not part of the app
  hide.textContent = '.st-panel, .st-meter { visibility: hidden !important; }';
  document.head.append(hide);
  sm.setSlowmo(%s);
  window.__shatter.state.seed = %d;
  window.__t0 = performance.now();
  window.__shatter.play('%s');
  return true;
})()''' % (SLOWMO, RATE, SEED, KIND)

WAIT = '''new Promise((r) => { const i = setInterval(() => {
  if (performance.now() - window.__t0 >= %d) { clearInterval(i); r(true); } }, 3); })'''


def capture(out):
    out = Path(out)
    with Browser(extra_args=GL_ARGS) as browser:
        for d in sorted(NAMES):
            folder = out / ('d%d' % d)
            folder.mkdir(parents=True, exist_ok=True)
            page = browser.new_page(width=W, height=H, scale=1)
            page.goto(BASE + '?d=%d&seed=%d' % (d, SEED))
            page.wait_for('window.__shatter && window.__shatter.ready', timeout=20)
            page.eval(START)
            for t in range(0, END_MS + 1, STEP_MS):
                page.eval(WAIT % t, timeout=60)
                page.screenshot(str(folder / ('%04d.png' % t)))
            page.wait_for("document.querySelector('[data-shatter-root] [data-shatter-done], [data-shatter-root] [data-crack-done]')", timeout=60)
            page.eval("document.querySelector('[data-shatter-root] [data-shatter-done], [data-shatter-root] [data-crack-done]').click(); true")
            page.wait_for('!window.__shatter.state.running', timeout=60)
            page.close()
            print('d%d captured' % d, flush=True)


def data_url(path):
    return 'data:image/png;base64,' + base64.b64encode(Path(path).read_bytes()).decode()


def sheet(frames, out):
    frames = Path(frames)
    rows = []
    for d in (1, 2, 3, 4, 5, 0):
        cells = ''.join(
            '<figure><img src="%s"><figcaption>%s, %d ms</figcaption></figure>'
            % (data_url(frames / ('d%d' % d) / ('%04d.png' % t)), stage, t)
            for stage, t in zip(STAGES, KEYS[d]))
        label = '%d' % d if d else '0'
        rows.append('<section><h2><b>%s</b>%s</h2>%s</section>' % (label, html.escape(NAMES[d]), cells))
    page_html = '''<!doctype html><meta charset="utf-8"><style>
body { margin: 0; padding: 28px; background: #0b0b0d; color: #f4efe6; font: 14px/1.3 "Hanken Grotesk", system-ui, sans-serif; width: max-content; }
h1 { font: 700 26px/1 system-ui; letter-spacing: .02em; margin: 0 0 6px; }
p { margin: 0 0 22px; color: #a8a39a; }
section { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 22px; }
h2 { width: 150px; margin: 0; font: 700 18px/1.2 system-ui; }
h2 b { display: block; color: #FFB547; font-size: 34px; }
figure { margin: 0; }
img { display: block; width: 234px; height: 506px; border-radius: 10px; border: 1px solid #2a2a30; }
figcaption { margin-top: 6px; color: #a8a39a; font-size: 12px; }
</style><h1>HAVOC shatter: the five new designs and the current one</h1>
<p>New personal best, seed 7, 390 x 844. Four key frames each: build-up, hit, break, settled card.</p>
''' + ''.join(rows)
    tmp = frames / 'sheet.html'
    tmp.write_text(page_html)
    with Browser() as browser:
        page = browser.new_page(width=1260, height=900, scale=1, mobile=False)
        page.goto(tmp.resolve().as_uri())
        page.screenshot(str(out), full_page=True)
        page.close()
    print('wrote', out)


if __name__ == '__main__':
    if sys.argv[1] == 'capture':
        capture(sys.argv[2])
    else:
        sheet(sys.argv[2], sys.argv[3])
