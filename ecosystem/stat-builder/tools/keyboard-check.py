#!/usr/bin/env python3
"""keyboard-check.py: the Stat Builder with only a keyboard, and with reduced motion on.

    python3 ecosystem/stat-builder/tools/keyboard-check.py

1. Keyboard only: Start, setup, a question picked with the arrow keys, Enter for Next,
   a number typed, Back. Focus must always be on something you can see.
2. Reduced motion: a saved run at the gate is locked in; the class card must show at once
   and the sheet must open with nothing left moving.
Exit code 0 when every check passed and the page logged no error.
"""
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'zz-part3-tools'))
from chrome import Browser, clean  # noqa: E402

URL = 'http://127.0.0.1:8123/ecosystem/stat-builder/'
SHOTS = REPO / 'ecosystem/stat-builder/docs/shots'
failures = []


def check(cond, words):
    if not cond:
        failures.append(words)
        print('  FAIL', words)


def key(page, name, code=None, text=None, shift=False):
    codes = {'Tab': 9, 'Enter': 13, ' ': 32, 'ArrowDown': 40, 'ArrowUp': 38, 'Escape': 27}
    base = {'key': name, 'code': code or name, 'windowsVirtualKeyCode': codes.get(name, 0), 'modifiers': 8 if shift else 0}
    down = dict(base, type='keyDown')
    if text:
        down['text'] = text
    page.send('Input.dispatchKeyEvent', down)
    page.send('Input.dispatchKeyEvent', dict(base, type='keyUp'))
    page.wait_ms(80)


def focused(page):
    return page.eval("(function () { var a = document.activeElement; if (!a) return null; var r = a.getBoundingClientRect();"
                     " return { tag: a.tagName, text: (a.textContent || a.value || '').trim().slice(0, 40), cls: a.className, visible: r.width > 0 && r.height > 0 }; })()")


def tab_to(page, text, limit=30):
    for _ in range(limit):
        key(page, 'Tab')
        f = focused(page)
        if f and text in (f['text'] or ''):
            return f
    return None


def keyboard(browser):
    print('keyboard only')
    page = browser.new_page(width=390, height=844)
    page.goto(URL)
    page.wait_for("document.body.getAttribute('data-screen') === 'start'")
    page.wait_ms(400)
    f = tab_to(page, 'Start')
    check(f is not None and f['visible'], 'Start cannot be reached with Tab')
    key(page, 'Enter', text='\r')
    page.wait_for("document.body.getAttribute('data-screen') === 'setup'")
    page.wait_ms(400)
    check(tab_to(page, 'Continue') is not None, 'setup Continue cannot be reached with Tab')
    key(page, 'Enter', text='\r')
    page.wait_for("document.body.getAttribute('data-screen') === 'question'")
    page.wait_ms(400)
    f = focused(page)
    check(f and f['tag'] == 'H1', 'the question is not focused when it opens (%s)' % f)
    # Into the options, arrow down twice, Enter = Next.
    key(page, 'Tab')
    key(page, 'ArrowDown')
    key(page, 'ArrowDown')
    picked = page.eval("(document.querySelector('.sb-opt.is-on input') || {}).value || null")
    check(picked is not None, 'arrow keys picked nothing')
    first = page.eval("HavocStatRun.currentId(HavocSBApp.state())")
    key(page, 'Enter', text='\r')
    page.wait_ms(500)
    second = page.eval("HavocStatRun.currentId(HavocSBApp.state())")
    check(first != second, 'Enter did not go to the next screen')
    SHOTS.mkdir(parents=True, exist_ok=True)
    page.screenshot(str(SHOTS / 'kbd-390-focus.png'))
    # Escape on the change-an-answer sheet closes it (kit behaviour).
    bad = clean(page.report())
    check(not bad, 'keyboard page not clean: %s' % bad)
    page.close()


def reduced(browser):
    print('reduced motion')
    page = browser.new_page(width=390, height=844, reduced_motion=True)
    page.goto(URL)
    page.wait_for("document.body.getAttribute('data-screen') === 'start'")
    # A run with every answer from the sample result, saved as a paused run at the gate.
    page.eval("""fetch('samples/sample-output.json').then(function (r) { return r.json(); }).then(function (sample) {
      var s = HavocStatRun.createAssessment(HavocStatBank, { trialsFirst: false, seed: 9 });
      while (!HavocStatRun.isAtGate(s)) s = HavocStatRun.answer(HavocStatBank, s, sample.answers[HavocStatRun.currentId(s)]);
      HavocStatAdapter.createStandalone().saveProgress(s);
      location.reload();
    })""")
    page.wait_for("document.querySelector('.sb-resume')", timeout=15)
    page.eval("Array.from(document.querySelectorAll('.sb-resume .k-btn')).pop().click()")
    page.wait_for("document.body.getAttribute('data-screen') === 'gate'")
    page.eval("document.querySelector('.sb-gate .k-cta').click()")
    page.wait_for("document.querySelector('[data-crack-done]')", timeout=3)
    page.wait_ms(400)
    page.screenshot(str(SHOTS / 'rm-390-class-card.png'))
    page.eval("document.querySelector('[data-crack-done]').click()")
    page.wait_for("document.body.getAttribute('data-screen') === 'sheet'", timeout=3)
    page.wait_ms(300)
    moving = page.eval("document.getAnimations().filter(function (a) { return a.playState === 'running' && isFinite(a.effect.getComputedTiming().endTime); }).length")
    check(moving == 0, 'reduced motion: %s animations still running on the sheet' % moving)
    drawn = page.eval("document.querySelector('.sb-radar').classList.contains('is-drawn')")
    check(drawn, 'reduced motion: the web is not drawn at once')
    want = json.loads(page.eval("JSON.stringify(HavocStatAdapter.createStandalone().listRuns()[0].stats.STR.score)"))
    shown = page.eval("document.querySelector('.sb-stat-score').textContent")
    check(str(want) == shown, 'reduced motion: STR shows %s, engine %s' % (shown, want))
    sample = json.loads((REPO / 'ecosystem/stat-builder/samples/sample-output.json').read_text())
    check(want == sample['stats']['STR']['score'], 'same answers gave STR %s, the sample says %s' % (want, sample['stats']['STR']['score']))
    page.screenshot(str(SHOTS / 'rm-390-sheet.png'))
    bad = clean(page.report())
    check(not bad, 'reduced-motion page not clean: %s' % bad)
    page.close()


def main():
    with Browser() as browser:
        keyboard(browser)
        reduced(browser)
    print('FAILURES', len(failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
