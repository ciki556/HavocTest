"""Headless check of design 5 (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/set-tick/designs/5/test/check.py [--frames]

Runs every check of tests/check_stage.py on design 5 at 390x844 and 1440x900. Until 5 is in
DESIGN_NUMBERS (stage/registry.js), the page is served test/registry.js (the same file with 5
added) in place of stage/registry.js; nothing on disk outside designs/5/ is changed.
--frames also saves docs/frames-5-*.png (tick, full combo, rest mid, rest last seconds, rest end)
at 390x844, each with every animation paused on the frame.
"""
import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STAGE = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(STAGE, 'tests'))
sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
import check_stage  # noqa: E402
from chrome import Browser, clean  # noqa: E402

ORIGIN = 'http://127.0.0.1:8123/ecosystem/prototypes/set-tick/'
REWRITES = {ORIGIN + 'stage/registry.js': ORIGIN + 'designs/5/test/registry.js'}
DOCS = os.path.join(STAGE, 'docs')
FREEZE = 'document.getAnimations().forEach(a => a.pause()); true'
THAW = 'document.getAnimations().forEach(a => { if (a.playState === "paused") a.play(); }); true'


def shot(page, name, at_ms=None):
    if at_ms is not None:
        page.wait_ms(at_ms)
    page.eval(FREEZE)
    page.screenshot(os.path.join(DOCS, 'frames-5-%s.png' % name))
    page.eval(THAW)


def frames(browser):
    page = browser.new_page(width=390, height=844, scale=2, rewrites=REWRITES)
    page.goto(ORIGIN + 'index.html?d=5&seed=7&rest=10')
    page.wait_for('window.__setTick && window.__setTick.ready', timeout=20)
    t = 'window.__setTick'
    page.eval(t + '.tick(0); true')
    page.wait_ms(1200)
    page.eval(t + '.skip(); true')
    page.wait_ms(700)
    page.eval(t + '.tick(1); true')            # set 2: x2
    shot(page, 'tick', 150)
    page.wait_ms(4200)                          # the 10 s rest, about half way
    shot(page, 'rest-mid')
    page.wait_for(t + '.snapshot().left < 2.9', timeout=10)
    shot(page, 'rest-last', 60)                 # inside the 3 s pulse
    page.wait_for('!' + t + '.snapshot().resting', timeout=10)
    shot(page, 'rest-end', 170)
    page.wait_ms(1000)
    page.eval(t + '.tick(2); true')             # set 3: FULL COMBO
    shot(page, 'tick-full', 170)
    problems = ['frames console: %s' % c for c in clean(page.report())]
    page.close()
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--frames', action='store_true')
    args = ap.parse_args()
    check_stage.BASE = ORIGIN + 'index.html'
    failed = []
    with Browser() as browser:
        for w, h in check_stage.SIZES:
            tag = '%dx%d' % (w, h)
            print(tag)
            page = browser.new_page(width=w, height=h, scale=2 if w < 1000 else 1, rewrites=REWRITES)
            problems = check_stage.run_checks(page, 5, None, tag)
            name = page.eval('window.__setTick.state.design')
            if name != 5:
                problems.append('design 5 did not load (%s)' % json.dumps(name))
            print('  ends        %s' % json.dumps([r['ms'] for r in page.eval("window.__setTick.history.filter(r => r.kind === 'end')")]))
            problems += ['console: %s' % c for c in clean(page.report())]
            for p in problems:
                print('  FAIL', p)
            failed += problems
            page.close()
        if args.frames:
            failed += frames(browser)
    print('PASS' if not failed else 'FAIL %d' % len(failed))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
