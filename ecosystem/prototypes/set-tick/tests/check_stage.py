"""Headless check of the set-tick test stage (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/set-tick/tests/check_stage.py [--design 0] [--shots DIR] [--all-sizes] [--rest 10]

For 390x844 and 1440x900: 0 console errors, the design loads, a tick settles within 700 ms and
starts the rest, the rest clock holds 500 ms after the tick then counts, +15 s and Skip work, Rest done fires restEnd, the last set ticks with no rest,
reduced motion is instant (no animation on the row) and the ring steps, the next tap is never
blocked, Slow-mo x4 slows the tick, the 10-set auto run passes and leaves nothing behind, and
the page has no sideways overflow. Exit 0 when all pass.
"""
import argparse
import json
import sys

sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser, clean  # noqa: E402

BASE = 'http://127.0.0.1:8123/ecosystem/prototypes/set-tick/index.html'
SIZES = [(390, 844), (1440, 900)]
ALL_SIZES = [(375, 812), (390, 844), (320, 568), (1440, 900)]
TICK_BUDGET_MS = 700
END_BUDGET_MS = 900
REDUCED_MS = 100
REST_HOLD_MS = 500        # the rest clock waits this long after the tick's moment (600 ms), or after the tap when reduced
TICK_MOTION_MS = 600


def last(page):
    return page.eval('window.__setTick.last')


def tick_and_wait(page, i, wait_ms=900):
    page.eval('window.__setTick.history.length = 0; window.__setTick.tick(%d); true' % i)
    page.wait_ms(wait_ms)
    return page.eval("window.__setTick.history.find(r => r.kind === 'tick') || null")


def check_basics(page, problems, shots, tag):
    r = tick_and_wait(page, 0)
    if shots:
        page.screenshot('%s/%s-rest.png' % (shots, tag))
    if not r or r.get('error') or r['ms'] > TICK_BUDGET_MS:
        problems.append('tick 1: %s' % json.dumps(r))
    snap = page.eval('window.__setTick.snapshot()')
    if not snap['resting'] or not snap['rows'][0]['done']:
        problems.append('tick 1 did not start the rest: %s' % json.dumps(snap))
    total = snap['total']
    page.eval('window.__setTick.plus15(); true')
    if page.eval('window.__setTick.snapshot().total') != total + 15:
        problems.append('+15 s did not add 15 s')
    page.eval('window.__setTick.history.length = 0; window.__setTick.skip(); true')
    page.wait_ms(300)
    end = page.eval("window.__setTick.history.find(r => r.kind === 'end') || null")
    if page.eval('window.__setTick.snapshot().resting') or not end or end.get('reason') != 'skip':
        problems.append('Skip: %s' % json.dumps(end))
    tick_and_wait(page, 1, 300)
    page.eval('window.__setTick.history.length = 0; window.__setTick.endSoon(200); true')
    page.wait_ms(1300)
    end = page.eval("window.__setTick.history.find(r => r.kind === 'end') || null")
    if not end or end.get('reason') != 'done' or end.get('error') or end['ms'] > END_BUDGET_MS:
        problems.append('Rest done: %s' % json.dumps(end))
    r = tick_and_wait(page, 2)
    snap = page.eval('window.__setTick.snapshot()')
    if snap['resting'] or not page.eval("!!document.querySelector('#woBar [data-finish]')"):
        problems.append('last set started a rest or no Finish: %s' % json.dumps(snap))
    print('  basics      tick %s ms, rest done %s ms' % ((r or {}).get('ms'), (end or {}).get('ms')))


def check_reduced(page, problems):
    page.eval('window.__setTick.reset(); window.__setTick.setReduced(true); true')
    page.wait_ms(200)
    r = tick_and_wait(page, 0, 400)
    moving = page.eval("document.querySelector('.wo-set[data-s=\"0\"]').getAnimations({ subtree: true }).length")
    if not r or r['ms'] > REDUCED_MS or moving:
        problems.append('reduced tick: %s, %s animations on the row' % (json.dumps(r), moving))
    a = page.eval("getComputedStyle(document.querySelector('#woBar .m-set-tick-sweep, #woBar [data-ring]') || document.body).strokeDashoffset")
    page.wait_ms(1100 + REST_HOLD_MS)   # the ring holds full for the first 500 ms, then steps
    b = page.eval("getComputedStyle(document.querySelector('#woBar .m-set-tick-sweep, #woBar [data-ring]') || document.body).strokeDashoffset")
    if page.eval('window.__setTick.leaks().running'):
        problems.append('reduced: animations running during the rest')
    if a == b:
        problems.append('reduced: the ring did not step (%s)' % a)
    print('  reduced     tick %s ms, ring %s -> %s' % ((r or {}).get('ms'), a, b))
    page.eval('window.__setTick.reset(); window.__setTick.setReduced(false); true')


def check_hold(page, problems):
    """The rest clock stands still at the full rest until 500 ms after the tick's moment, then counts."""
    page.eval('window.__setTick.reset(); true')
    page.wait_ms(300)
    page.eval('window.__setTick.tick(0); true')
    clock = "(document.querySelector('#woBar .wo-clock') || {}).textContent"
    total = page.eval('window.__setTick.snapshot().total')
    full = '%d:%02d' % (total // 60, total % 60)
    page.wait_ms(TICK_MOTION_MS + REST_HOLD_MS - 250)
    held = page.eval('[%s, window.__setTick.snapshot().left, window.__setTick.snapshot().hold]' % clock)
    page.wait_ms(1250)
    counted = page.eval('[%s, window.__setTick.snapshot().left]' % clock)
    if held[0] != full or held[1] != total or not held[2] > 0:
        problems.append('hold: the clock moved during the pause %s' % json.dumps(held))
    # about 1 s after the pause (plus the test's own lag): counting, and not shortened by the pause
    if not (total - 2.5 <= counted[1] < total - 0.5):
        problems.append('hold: the clock did not count from the full rest after the pause %s' % json.dumps(counted))
    print('  hold        at %d ms %s, at %d ms %s' % (TICK_MOTION_MS + REST_HOLD_MS - 250, held[0], TICK_MOTION_MS + REST_HOLD_MS + 1000, counted[0]))
    page.eval('window.__setTick.reset(); true')


def check_slowmo(page, problems):
    page.eval('window.__setTick.reset(); window.__setTick.setSlow(true); true')
    r = tick_and_wait(page, 0, 3200)
    if not r or r['ms'] < TICK_BUDGET_MS * 1.5:
        problems.append('slow-mo did not slow the tick: %s' % json.dumps(r))
    page.eval('window.__setTick.setSlow(false); window.__setTick.reset(); true')
    print('  slow-mo     tick %s ms' % (r or {}).get('ms'))


def run_checks(page, design, shots, tag, rest=None):
    problems = []
    page.goto(BASE + '?d=%d&seed=7' % design + ('&rest=%d' % rest if rest else ''))
    page.wait_for('window.__setTick && window.__setTick.ready', timeout=20)
    if shots:
        page.screenshot('%s/%s-start.png' % (shots, tag))
    check_basics(page, problems, shots, tag)
    check_hold(page, problems)
    check_reduced(page, problems)
    r = page.eval('window.__setTick.nextTapTest()', timeout=20)
    if not r or not r.get('ok'):
        problems.append('next-tap test: %s' % json.dumps(r))
    print('  next tap    %s' % json.dumps(r))
    check_slowmo(page, problems)
    s = page.eval('window.__setTick.auto(10)', timeout=90)
    if not s or not s.get('ok'):
        problems.append('auto 10 sets: %s' % json.dumps(s))
    print('  auto 10     %s' % json.dumps({k: (s or {}).get(k) for k in ['ok', 'tickMs', 'endMs', 'fps', 'worstMs', 'longFrames', 'left']}))
    wide = page.eval('document.documentElement.scrollWidth > innerWidth')
    if wide:
        problems.append('sideways overflow')
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--design', type=int, default=0)
    ap.add_argument('--shots', default=None)
    ap.add_argument('--all-sizes', action='store_true', help='375x812, 390x844, 320x568 and 1440x900')
    ap.add_argument('--rest', type=int, default=None, help='rest length in seconds (10 or 90)')
    args = ap.parse_args()
    failed = []
    with Browser() as browser:
        for w, h in (ALL_SIZES if args.all_sizes else SIZES):
            tag = '%dx%d' % (w, h)
            print(tag)
            page = browser.new_page(width=w, height=h, scale=2 if w < 1000 else 1)
            problems = run_checks(page, args.design, args.shots, tag, args.rest)
            problems += ['console: %s' % c for c in clean(page.report())]
            for p in problems:
                print('  FAIL', p)
            failed += problems
            page.close()
    print('PASS' if not failed else 'FAIL %d' % len(failed))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
