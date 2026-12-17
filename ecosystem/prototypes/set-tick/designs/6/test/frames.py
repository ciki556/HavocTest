"""Frames of design 6 (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/set-tick/designs/6/test/frames.py

Saves docs/frames-6-*.png at 390x844, each with every animation paused on the frame:
tick-x1, tick-x2, rest, rest-end, tick-x3 (the full combo stamp) and done-burst (the ring of
sparks and the heat sweep when every set of the exercise is done).
The full checks: python3 ecosystem/prototypes/set-tick/tests/check_stage.py --design 6
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STAGE = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser, clean  # noqa: E402

ORIGIN = 'http://127.0.0.1:8123/ecosystem/prototypes/set-tick/'
DOCS = os.path.join(STAGE, 'docs')
FREEZE = 'document.getAnimations().forEach(a => a.pause()); true'
THAW = 'document.getAnimations().forEach(a => { if (a.playState === "paused") a.play(); }); true'
T = 'window.__setTick'


def shot(page, name, at_ms=None):
    if at_ms is not None:
        page.wait_ms(at_ms)
    page.eval(FREEZE)
    page.screenshot(os.path.join(DOCS, 'frames-6-%s.png' % name))
    page.eval(THAW)


def main():
    with Browser() as browser:
        page = browser.new_page(width=390, height=844, scale=2)
        page.goto(ORIGIN + 'index.html?d=6&seed=7&rest=10')
        page.wait_for(T + ' && ' + T + '.ready', timeout=20)
        page.eval(T + '.tick(0); true')             # set 1: x1
        shot(page, 'tick-x1', 150)
        page.wait_ms(1000)
        page.eval(T + '.skip(); true')
        page.wait_ms(700)
        page.eval(T + '.tick(1); true')             # set 2: x2, hotter
        shot(page, 'tick-x2', 150)
        page.wait_ms(4200)                          # the 10 s rest, about half way
        shot(page, 'rest')
        page.wait_for('!' + T + '.snapshot().resting', timeout=12)
        shot(page, 'rest-end', 170)
        page.wait_ms(1000)
        page.eval(T + '.tick(2); true')             # set 3: x3, FULL COMBO
        shot(page, 'tick-x3', 150)
        page.wait_ms(1000)
        page.eval(T + '.tick(2); true')             # untick set 3 (no motion) ...
        page.wait_ms(300)
        page.eval(T + '.tick(2); true')             # ... and tick it again, for the later frame
        shot(page, 'done-burst', 250)
        problems = clean(page.report())
        page.close()
    for p in problems:
        print('console:', p)
    print('saved docs/frames-6-*.png' if not problems else 'FAIL %d' % len(problems))
    return 0 if not problems else 1


if __name__ == '__main__':
    sys.exit(main())
