"""Headless check of the shatter test stage (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/shatter/tests/check_stage.py [--design 0] [--shots DIR]

For 390x844 and 1440x900: the page loads with 0 console errors, every design's meta loads,
then the design plays each kind (pb, rank, duel), settles under 2.5 s, closes with Done and
leaves nothing behind; then reduced motion and the tap-to-skip test. Exit 0 when all pass.
"""
import argparse
import json
import sys

sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser, clean  # noqa: E402

BASE = 'http://127.0.0.1:8123/ecosystem/prototypes/shatter/index.html'
SIZES = [(390, 844), (1440, 900)]
BUDGET_MS = 2500


def run_checks(page, design, shots, tag):
    problems = []
    page.goto(BASE + '?d=%d&seed=7' % design)
    page.wait_for('window.__shatter && window.__shatter.ready', timeout=20)
    metas = page.eval("Array.from(document.querySelectorAll('#picker button')).map(b => b.textContent)")
    if len(metas) != 6:
        problems.append('picker has %d buttons' % len(metas))
    for kind in ['pb', 'rank', 'duel']:
        if shots and kind == 'pb':
            page.eval("window.__shatter.play('pb'); true")
            page.wait_ms(1300)
            page.screenshot('%s/%s-d%d-mid.png' % (shots, tag, design))
            page.wait_for("document.querySelector('[data-shatter-root].is-done, [data-shatter-root] .is-done') || (document.querySelector('[data-shatter-root]') && window.__shatter.last && window.__shatter.last.stats)", timeout=10)
            page.wait_ms(300)
            page.screenshot('%s/%s-d%d-card.png' % (shots, tag, design))
            page.eval("document.querySelector('[data-shatter-root] [data-shatter-done], [data-shatter-root] [data-crack-done]').click(); true")
            page.wait_for('!window.__shatter.state.running', timeout=10)
            r = page.eval('window.__shatter.last')
        else:
            r = page.eval("window.__shatter.play('%s', { autoClose: true })" % kind, timeout=30)
        problems += judge(r, kind)
    page.eval("document.querySelector('#reduced').checked = true; true")
    r = page.eval("window.__shatter.play('rank', { autoClose: true })", timeout=30)
    problems += judge(r, 'rank reduced')
    if r and r.get('stats', {}).get('totalMs', 9999) > 600:
        problems.append('reduced motion took %s ms' % r['stats']['totalMs'])
    page.eval("document.querySelector('#reduced').checked = false; true")
    if page.eval("document.querySelector('#picker [aria-checked=true]').classList.contains('is-empty')"):
        print('  (placeholder: no skip or slow-mo check)')
        return problems
    r = page.eval("window.__shatter.skipTest({ autoClose: true })", timeout=30)
    problems += judge(r, 'skip')
    if not r or not r.get('skip', {}).get('ok'):
        problems.append('skip test: %s' % (r or {}).get('skip'))
    page.eval("document.querySelector('#slowmo').checked = true; true")
    r = page.eval("window.__shatter.play('duel', { autoClose: true })", timeout=40)
    if not r or r.get('error') or r['stats']['totalMs'] < BUDGET_MS:
        problems.append('slow-mo did not slow: %s' % json.dumps(r))
    page.eval("document.querySelector('#slowmo').checked = false; true")
    return problems


def judge(r, label):
    if not r:
        return ['%s: no result' % label]
    out = []
    if r.get('error'):
        out.append('%s: %s' % (label, r['error']))
    stats = r.get('stats') or {}
    if stats.get('totalMs', 0) > BUDGET_MS:
        out.append('%s: settled in %s ms' % (label, stats.get('totalMs')))
    if not (r.get('cleanup') or {}).get('ok'):
        out.append('%s: %s' % (label, (r.get('cleanup') or {}).get('text')))
    print('  %-12s %s' % (label, json.dumps({'stats': stats, 'cleanup': (r.get('cleanup') or {}).get('text'), 'skip': (r.get('skip') or {}).get('text')})))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--design', type=int, default=0)
    ap.add_argument('--shots', default=None)
    args = ap.parse_args()
    failed = []
    with Browser() as browser:
        for w, h in SIZES:
            tag = '%dx%d' % (w, h)
            print(tag)
            page = browser.new_page(width=w, height=h, scale=2 if w < 1000 else 1)
            problems = run_checks(page, args.design, args.shots, tag)
            report = page.report()
            problems += ['console: %s' % c for c in clean(report)]
            for p in problems:
                print('  FAIL', p)
            failed += problems
            page.close()
    print('PASS' if not failed else 'FAIL %d' % len(failed))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
