"""Full sweep of the shatter stage (needs the repo served on 127.0.0.1:8123).

    python3 ecosystem/prototypes/shatter/tests/sweep.py [--designs 0,1,2,3,4,5] [--gl] [--out FILE.json]

At 375x812, 390x844, 320x568 and 1440x900, for every design: each kind (pb, rank, duel) x seeds
3, 7, 21 plays and closes with Done. For each run it records the frame meter, the stage's cleanup
check (nodes, canvases, bags), live event listeners on window, document and connected nodes before
and after, and the widest the page got (sideways overflow). Then the system reduced-motion setting
(card fade, no break) and the tap-to-skip test. 0 console or page errors per page.
--gl lets Chrome use SwiftShader so WebGL designs run their WebGL path (software, so its fps say
nothing about a phone). Exit 0 when all pass.
"""
import argparse
import json
import sys

sys.path.insert(0, '/Users/andrijacolovic/Documents/BroteinSite/zz-part3-tools')
from chrome import Browser, clean  # noqa: E402

BASE = 'http://127.0.0.1:8123/ecosystem/prototypes/shatter/index.html'
SIZES = [(375, 812), (390, 844), (320, 568), (1440, 900)]
KINDS = ['pb', 'rank', 'duel']
SEEDS = [3, 7, 21]
BUDGET_MS = 2500
REDUCED_MAX_MS = 600
GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']

# Counts listeners that are still attached to something that lives on (window, document, nodes in the page).
LISTENERS = r'''(() => {
  const add = EventTarget.prototype.addEventListener;
  const rem = EventTarget.prototype.removeEventListener;
  const ids = new WeakMap(); let next = 0;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++next); return ids.get(o); };
  const live = new Map();
  const capture = (o) => (typeof o === 'boolean' ? o : !!(o && o.capture));
  const keyOf = (t, type, fn, o) => idOf(t) + '|' + type + '|' + idOf(fn) + '|' + capture(o);
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (fn && (typeof fn === 'function' || typeof fn === 'object')) {
      const k = keyOf(this, type, fn, o);
      live.set(k, { t: new WeakRef(this), type, once: !!(o && o.once) });
      if (o && o.signal) add.call(o.signal, 'abort', () => live.delete(k));
      if (o && o.once) add.call(this, type, () => live.delete(k), { once: true });
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    if (fn) live.delete(keyOf(this, type, fn, o));
    return rem.call(this, type, fn, o);
  };
  window.__listeners = () => {
    const out = {};
    for (const v of live.values()) {
      const t = v.t.deref();
      if (!t) continue;
      const kept = t === window || t === document || (t instanceof Node ? t.isConnected : true);
      if (!kept) continue;
      const name = t === window ? 'window' : t === document ? 'document' : (t.nodeName || t.constructor.name);
      const k = name + ':' + v.type;
      out[k] = (out[k] || 0) + 1;
    }
    return out;
  };
})();'''

WATCH_ON = '''(() => { window.__wide = 0; clearInterval(window.__wideT);
  window.__wideT = setInterval(() => { const d = document.documentElement;
    window.__wide = Math.max(window.__wide, d.scrollWidth - innerWidth, scrollX); }, 40); return true; })()'''
WATCH_OFF = '(() => { clearInterval(window.__wideT); return window.__wide; })()'


def diff(before, after):
    keys = set(before) | set(after)
    return {k: after.get(k, 0) - before.get(k, 0) for k in keys if after.get(k, 0) != before.get(k, 0)}


def one_run(page, js):
    before = page.eval('window.__listeners()')
    page.eval(WATCH_ON)
    r = page.eval(js, timeout=40) or {}
    wide = page.eval(WATCH_OFF)
    page.wait_ms(100)
    left = diff(before, page.eval('window.__listeners()'))
    return r, wide, left


def problems_of(r, wide, left, label, budget=BUDGET_MS):
    out = []
    if not r:
        return [label + ': no result']
    if r.get('error'):
        out.append('%s: %s' % (label, r['error']))
    total = (r.get('stats') or {}).get('totalMs', 0)
    if total > budget:
        out.append('%s: settled in %s ms' % (label, total))
    if not (r.get('cleanup') or {}).get('ok'):
        out.append('%s: %s' % (label, (r.get('cleanup') or {}).get('text')))
    if wide and wide > 0:
        out.append('%s: %d px sideways overflow' % (label, wide))
    if left:
        out.append('%s: listeners left %s' % (label, left))
    return out


def sweep_design(browser, design, w, h, rows):
    tag = '%dx%d d%d' % (w, h, design)
    problems = []
    page = browser.new_page(width=w, height=h, scale=2 if w < 1000 else 1, init_scripts=[LISTENERS])
    page.goto(BASE + '?d=%d&seed=7' % design)
    page.wait_for('window.__shatter && window.__shatter.ready', timeout=20)
    gl = page.eval("(() => { const c = document.createElement('canvas'); return !!c.getContext('webgl'); })()")
    for kind in KINDS:
        for seed in SEEDS:
            page.eval('window.__shatter.state.seed = %d; true' % seed)
            r, wide, left = one_run(page, "window.__shatter.play('%s', { autoClose: true })" % kind)
            label = '%s %s/%d' % (tag, kind, seed)
            problems += problems_of(r, wide, left, label)
            rows.append({'size': '%dx%d' % (w, h), 'design': design, 'kind': kind, 'seed': seed, 'webgl': gl,
                         'stats': r.get('stats'), 'cleanup': (r.get('cleanup') or {}).get('text'), 'wide': wide})
    page.eval('window.__shatter.state.seed = 7; true')
    r, wide, left = one_run(page, 'window.__shatter.skipTest({ autoClose: true })')
    problems += problems_of(r, wide, left, tag + ' skip')
    if not (r.get('skip') or {}).get('ok'):
        problems.append('%s skip: %s' % (tag, (r.get('skip') or {}).get('text')))
    rows.append({'size': '%dx%d' % (w, h), 'design': design, 'kind': 'skip', 'skip': (r.get('skip') or {}).get('text')})
    problems += ['%s console: %s' % (tag, c) for c in clean(page.report())]
    page.close()

    page = browser.new_page(width=w, height=h, scale=2 if w < 1000 else 1, init_scripts=[LISTENERS], reduced_motion=True)
    page.goto(BASE + '?d=%d&seed=7' % design)
    page.wait_for('window.__shatter && window.__shatter.ready', timeout=20)
    for kind in KINDS:
        r, wide, left = one_run(page, "window.__shatter.play('%s', { autoClose: true })" % kind)
        problems += problems_of(r, wide, left, '%s reduced %s' % (tag, kind), REDUCED_MAX_MS)
        if r and not r.get('reduced'):
            problems.append('%s reduced %s: the stage did not see the setting' % (tag, kind))
        rows.append({'size': '%dx%d' % (w, h), 'design': design, 'kind': 'reduced-' + kind,
                     'stats': r.get('stats')})
    problems += ['%s reduced console: %s' % (tag, c) for c in clean(page.report())]
    page.close()
    status = 'ok' if not problems else 'FAIL %d' % len(problems)
    print('%-18s webgl=%s %s' % (tag, gl, status), flush=True)
    for p in problems:
        print('   ', p, flush=True)
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--designs', default='0,1,2,3,4,5')
    ap.add_argument('--gl', action='store_true')
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    designs = [int(d) for d in args.designs.split(',')]
    rows, failed = [], []
    with Browser(extra_args=GL_ARGS if args.gl else ()) as browser:
        for w, h in SIZES:
            for d in designs:
                failed += sweep_design(browser, d, w, h, rows)
    if args.out:
        with open(args.out, 'w') as f:
            json.dump(rows, f, indent=1)
    print('PASS' if not failed else 'FAIL %d' % len(failed))
    return 0 if not failed else 1


if __name__ == '__main__':
    sys.exit(main())
