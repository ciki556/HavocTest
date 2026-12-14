#!/usr/bin/env python3
"""click-through.py: walks the Stat Builder screens in headless Chrome with 3 test users.

Uses the repo's own headless Chrome helper (zz-part3-tools/chrome.py). Standard library only.
It never touches the app, Supabase or Stripe; the page runs from http://127.0.0.1:8123.

    python3 ecosystem/stat-builder/tools/click-through.py            # 390 and 1440, screenshots
    python3 ecosystem/stat-builder/tools/click-through.py --widths 320 --no-shots

Exit code 0 when every check passed and no page logged an error.
"""
import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / 'zz-part3-tools'))
from chrome import Browser, clean  # noqa: E402

URL = 'http://127.0.0.1:8123/ecosystem/stat-builder/'
SHOTS = REPO / 'ecosystem/stat-builder/docs/shots'
HEIGHTS = {320: 568, 375: 667, 390: 844, 1440: 900}
# Anything that would tell the person how far along they are.
PROGRESS = re.compile(r'(\b\d+\s*(of|/)\s*50\b|\d+\s*%|\bremaining\b|\bleft to go\b|\bquestion \d+|\bstep \d+|\bnearly done\b|\balmost done\b)', re.I)
BANNED = re.compile(r'handicap|\bverified\b|\bmeasured\b|\baccurate\b|\bvalidated\b|\bscientific\b|\bIQ\b|percentile|body age|fitness age|@[a-z0-9-]+\.[a-z]', re.I)

AUDIO_DEVICE = re.compile(r'^\[other\] The AudioContext encountered an error from the audio device')

# Each user: setup choices and how they answer. pick: 'low' | 'mid' | 'high'.
PERSONAS = {
    'beginner': {'trials_first': False, 'age': 'none', 'body': 'none', 'pick': 'low', 'puzzle': 'dontknow',
                 'numbers': {'agi.balance': 4, 'str.chair': 9, 'str.pushups': 2, 'end.plank': 25, 'cre.burst': 4}, 'na': []},
    'athlete': {'trials_first': True, 'age': '30-39', 'body': 'men', 'pick': 'high', 'puzzle': 'right',
                'numbers': {'agi.balance': 30, 'str.chair': 24, 'str.pushups': 45, 'end.plank': 200, 'cre.burst': 11}, 'na': []},
    'older': {'trials_first': False, 'age': '60-69', 'body': 'women', 'pick': 'mid', 'puzzle': 'mixed',
              'numbers': {'agi.balance': 6, 'str.chair': 11, 'str.pushups': 6, 'end.plank': 40, 'cre.burst': 7},
              'na': ['str.pullups', 'end.run', 'mob.squat', 'agi.floor', 'str.lift', 'agi.sport']},
}

failures = []


def check(cond, words):
    if not cond:
        failures.append(words)
        print('  FAIL', words)


def screen(page):
    return page.eval("document.body.getAttribute('data-screen')")


def wait_screen(page, name, timeout=20):
    page.wait_for("document.body.getAttribute('data-screen') === %s" % json.dumps(name), timeout=timeout)
    page.wait_ms(450)


def shot(page, args, name, full=False):
    if args.no_shots:
        return
    page.screenshot(str(SHOTS / ('%s.png' % name)), full_page=full)


def no_progress_hint(page, where):
    text = page.eval("document.body.innerText + ' ' + document.title + ' ' + location.href + ' ' + "
                     "Array.from(document.querySelectorAll('[aria-label]')).map(function (n) { return n.getAttribute('aria-label'); }).join(' ')")
    m = PROGRESS.search(text)
    check(m is None, '%s: progress hint %r' % (where, m.group(0) if m else ''))
    b = BANNED.search(text)
    check(b is None, '%s: banned word %r' % (where, b.group(0) if b else ''))


def overflow(page, where, width):
    sw = page.eval('document.documentElement.scrollWidth')
    check(sw <= width, '%s: page is %spx wide at %s' % (where, sw, width))


def answer_current(page, p):
    """Answers the screen on show the way the user would. Returns the item id."""
    item = page.eval("""(function () {
      var id = HavocSBApp.state() && HavocStatRun.currentId(HavocSBApp.state());
      var it = HavocStatBank.items.filter(function (i) { return i.id === id; })[0];
      return { id: id, type: it.answerType, kind: it.kind, n: document.querySelectorAll('.sb-opts-main .sb-opt').length,
               exits: (it.exits || []).map(function (x) { return x.id; }),
               right: it.kind === 'puzzle' ? Array.from(document.querySelectorAll('.sb-opts-main .sb-opt-input')).findIndex(function (n) {
                 return it.options.filter(function (o) { return o.id === n.value; })[0].correct; }) : -1 };
    })()""")
    iid = item['id']
    if iid in p['na'] and 'na' in item['exits']:
        page.eval("document.querySelector('.sb-opt.is-exit input[value=\"na\"]').click()")
    elif item['type'] == 'number':
        value = p['numbers'][iid]
        page.type_text('#sb-num', str(value))
    elif item['kind'] == 'puzzle':
        mode = p['puzzle']
        if mode == 'dontknow':
            page.eval("document.querySelector('.sb-opt.is-exit input[value=\"dontknow\"]').click()")
        else:
            idx = item['right'] if (mode == 'right' or sum(map(ord, iid)) % 2 == 0) else (item['right'] + 1) % item['n']
            page.eval("document.querySelectorAll('.sb-opts-main .sb-opt')[%d].click()" % idx)
    else:
        n = item['n']
        idx = {'low': min(1, n - 1), 'mid': n // 2, 'high': n - 1}[p['pick']]
        page.eval("document.querySelectorAll('.sb-opts-main .sb-opt')[%d].click()" % idx)
    return item


def run_persona(page, name, p, args, width, first):
    tag = '%s-%s' % (width, name)
    print('persona', tag)
    page.wait_for("document.body.getAttribute('data-screen') === 'start'")
    page.wait_ms(400)
    no_progress_hint(page, tag + ' start')
    if first:
        shot(page, args, '%s-01-start' % width)
    if p['trials_first']:
        page.eval("Array.from(document.querySelectorAll('.sb-start .k-seg button')).filter(function (b) { return b.textContent === 'Trials first'; })[0].click()")
    page.eval("document.querySelector('.sb-start .k-cta').click()")
    wait_screen(page, 'setup')
    page.eval("Array.from(document.querySelectorAll('.k-chip')).filter(function (b) { return b.textContent === %s; })[0].click()" % json.dumps(p['age'] if p['age'] != 'none' else "Don't scale"))
    body_word = {'none': "Don't scale", 'women': "Women's scale", 'men': "Men's scale"}[p['body']]
    page.eval("Array.from(document.querySelectorAll('.k-chip')).filter(function (b) { return b.textContent === %s; }).pop().click()" % json.dumps(body_word))
    if first:
        shot(page, args, '%s-02-setup' % width)
    page.eval("document.querySelector('.sb-setup .k-cta').click()")

    seen = 0
    went_back = False
    reloaded = False
    shot_kinds = set()
    while True:
        page.wait_for("['question','trials','gate'].indexOf(document.body.getAttribute('data-screen')) !== -1", timeout=15)
        s = screen(page)
        if s == 'trials':
            page.wait_ms(300)
            no_progress_hint(page, tag + ' trials note')
            if first:
                shot(page, args, '%s-04-trials-note' % width)
            page.eval("document.querySelector('.sb-trials .sb-next').click()")
            page.wait_for("document.body.getAttribute('data-screen') === 'question'")
            continue
        if s == 'gate':
            break
        page.wait_ms(120)
        if seen == 0:
            # Next with no answer: it must refuse and say why.
            page.eval("document.querySelector('.sb-next').click()")
            page.wait_ms(100)
            msg = page.eval("(document.querySelector('#sb-q-error') || {}).textContent || ''")
            check(bool(msg), tag + ': Next with no answer showed no message')
            check(screen(page) == 'question', tag + ': Next with no answer moved on')
        if page.eval("HavocStatRun.currentId(HavocSBApp.state())") != 'log.pct':   # the puzzle itself is about percent
            no_progress_hint(page, tag + ' question %s' % seen)
        if width < 1000:
            overflow(page, tag + ' question', width)
        item = answer_current(page, p)
        kind = item['type'] if item['type'] == 'number' else item['kind']
        if item['id'] == 'str.lift' and first:
            page.eval("document.querySelector('.sb-lift').open = true")
            page.type_text('#sb-lift-body', '80')
            page.type_text('#sb-lift-lift', '100')
            page.eval("Array.from(document.querySelectorAll('.sb-lift .k-btn')).pop().click()")
            page.wait_ms(150)
            picked = page.eval("(document.querySelector('.sb-opt.is-on input') || {}).value")
            check(picked == 'bw1_1_5', tag + ': kg helper picked %r, wanted bw1_1_5' % picked)
            shot(page, args, '%s-05-question-lift-helper' % width, full=True)
            answer_current(page, p)
        if first and kind not in shot_kinds:
            shot_kinds.add(kind)
            page.wait_ms(250)
            shot(page, args, '%s-03-question-%s' % (width, kind))
        if item['id'] == 'end.plank' and first:
            page.eval("document.querySelector('.sb-timer-btn').click()")
            page.wait_ms(1300)
            shot(page, args, '%s-06-question-plank-timer' % width)
            page.eval("document.querySelector('.sb-timer-btn').click()")
            page.type_text('#sb-num', '')
            page.eval("var f=document.querySelector('#sb-num'); f.value=''; f.dispatchEvent(new Event('input'))")
            page.type_text('#sb-num', str(p['numbers']['end.plank']))
        page.eval("document.querySelector('.sb-next').click()")
        seen += 1
        if seen == 6 and not went_back:
            went_back = True
            page.wait_for("document.body.getAttribute('data-screen') === 'question'")
            page.wait_ms(100)
            before = page.eval("HavocStatRun.currentId(HavocSBApp.state())")
            page.eval("document.querySelector('.sb-back').click()")
            page.wait_ms(200)
            checked = page.eval("Boolean(document.querySelector('.sb-opt.is-on') || document.querySelector('#sb-num') && document.querySelector('#sb-num').value)")
            check(checked, tag + ': Back lost the answer')
            page.eval("document.querySelector('.sb-next').click()")
            page.wait_ms(200)
            check(page.eval("HavocStatRun.currentId(HavocSBApp.state())") == before, tag + ': Next after Back went somewhere else')
        if seen == 20 and not reloaded:
            reloaded = True
            page.wait_for("document.body.getAttribute('data-screen') === 'question'")
            at = page.eval("HavocStatRun.currentId(HavocSBApp.state())")
            page.eval('location.reload()')
            page.wait_for("document.body.getAttribute('data-screen') === 'start' && document.querySelector('.sb-resume')", timeout=15)
            page.wait_ms(300)
            if first:
                shot(page, args, '%s-07-resume' % width)
            page.eval("Array.from(document.querySelectorAll('.sb-resume .k-btn')).pop().click()")
            page.wait_for("document.body.getAttribute('data-screen') === 'question'")
            check(page.eval("HavocStatRun.currentId(HavocSBApp.state())") == at, tag + ': resume came back somewhere else')
    check(seen == 50, '%s: %s screens answered, wanted 50' % (tag, seen))

    wait_screen(page, 'gate')
    no_progress_hint(page, tag + ' gate')
    if first:
        shot(page, args, '%s-08-gate' % width)
        page.eval("document.querySelector('.sb-gate .k-btn-row .k-btn:last-child').click()")
        page.wait_for("!document.getElementById('sb-change').hidden")
        page.wait_ms(700)
        rows = page.eval("document.querySelectorAll('#sb-change-list li').length")
        check(rows == 50, tag + ': change list has %s rows' % rows)
        shot(page, args, '%s-09-change-an-answer' % width)
        page.eval("document.querySelectorAll('#sb-change-list .k-row')[3].click()")
        page.wait_for("document.body.getAttribute('data-screen') === 'question'")
        page.wait_ms(300)
        page.eval("document.querySelector('.sb-next').click()")
        wait_screen(page, 'gate')
    page.eval("document.querySelector('.sb-gate .k-cta').click()")
    page.wait_for("document.body.getAttribute('data-screen') === 'reveal'")
    page.wait_ms(1900)
    if first:
        shot(page, args, '%s-10-reveal' % width)
    page.wait_for("document.querySelector('[data-crack-done]')", timeout=20)
    page.wait_ms(2300)
    if first:
        shot(page, args, '%s-11-class-card' % width)
    page.eval("document.querySelector('[data-crack-done]').click()")
    wait_screen(page, 'sheet')
    page.wait_ms(1800)
    no_progress_hint(page, tag + ' sheet')
    if width < 1000:
        overflow(page, tag + ' sheet', width)
    shot(page, args, '%s-12-sheet-%s' % (width, name), full=True)
    payload = page.eval("JSON.stringify(HavocSBApp.lastPayload())")
    data = json.loads(payload)
    check(data['event'] == 'assessment.completed', tag + ': no completed event')
    check(re.search(r'"(xp|rp|rank|reward|loot|characterLevel)s?"\s*:', payload, re.I) is None, tag + ': payload has a progression field')
    check(len(data['result']['answers']) == 50, tag + ': result has %s answers' % len(data['result']['answers']))
    shown = page.eval("Array.from(document.querySelectorAll('.sb-stat-score')).map(function (n) { return n.textContent; })")
    want = [str(data['result']['stats'][k]['score']) if data['result']['stats'][k]['score'] is not None else '?' for k in ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE']]
    check(shown == want, tag + ': sheet shows %s, engine said %s' % (shown, want))
    print('  class', data['result']['class']['name'], 'body', data['result']['body'], 'life', data['result']['life'], 'level', data['result']['calibration']['level'])
    if first:
        page.eval("document.querySelector('.sb-stat').click()")
        page.wait_ms(200)
        page.eval("document.querySelector('.sb-stat').scrollIntoView({block: 'start'})")
        page.wait_ms(200)
        shot(page, args, '%s-13-stat-open' % width)
        page.eval("Array.from(document.querySelectorAll('.sb-action-grid .k-btn'))[0].click()")
        page.wait_for("!document.getElementById('sb-how').hidden")
        page.wait_ms(800)
        sums = page.eval("document.querySelectorAll('.sb-how-sum').length")
        check(sums >= 8, tag + ': only %s stats show their sum' % sums)
        shot(page, args, '%s-14-how-it-was-worked-out' % width)
        page.eval("HavocUI.closeSheet('sb-how')")
        page.wait_ms(700)
        page.eval("document.querySelector('.sb-json').open = true; document.querySelector('.sb-int').scrollIntoView({block: 'start'})")
        page.wait_ms(300)
        shot(page, args, '%s-15-integration' % width)
        # Share card: draw it and keep a copy for the docs.
        png = page.eval("""HavocSBShare.draw(HavocStatAdapter.createStandalone().listRuns()[0], HavocStatBank, '14/12/2026')
            .then(function (c) { return c.toDataURL('image/png'); })""")
        check(png.startswith('data:image/png;base64,'), tag + ': share card not drawn')
        if not args.no_shots:
            import base64
            (SHOTS / ('%s-16-share-card.png' % width)).write_bytes(base64.b64decode(png.split(',', 1)[1]))
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--widths', default='390,1440')
    ap.add_argument('--no-shots', action='store_true')
    args = ap.parse_args()
    SHOTS.mkdir(parents=True, exist_ok=True)
    problems = []
    with Browser() as browser:
        for width in [int(w) for w in args.widths.split(',')]:
            page = browser.new_page(width=width, height=HEIGHTS.get(width, 900), scale=2 if width < 1000 else 1)
            page.goto(URL)
            first = True
            for name, p in PERSONAS.items():
                run_persona(page, name, p, args, width, first)
                first = False
                # Retake: back to the start screen for the next user (keeps history for the deltas).
                page.eval("Array.from(document.querySelectorAll('.sb-action-grid .k-btn')).pop().click()")
            page.wait_for("document.body.getAttribute('data-screen') === 'start'")
            page.eval("Array.from(document.querySelectorAll('.sb-start .k-row')).pop().click()")
            wait_screen(page, 'history')
            n = page.eval("document.querySelectorAll('.sb-hist-row').length")
            check(n == 3, '%s: history has %s sheets' % (width, n))
            shot(page, args, '%s-17-history' % width, full=True)
            page.eval("document.querySelector('.sb-hist-row').click()")
            wait_screen(page, 'sheet')
            ghost = page.eval("Boolean(document.querySelector('.sb-radar-ghost'))")
            check(ghost, '%s: retake sheet has no ghost of the last run' % width)
            deltas = page.eval("document.querySelectorAll('.sb-change').length")
            check(deltas >= 8, '%s: retake sheet shows %s changes' % (width, deltas))
            shot(page, args, '%s-18-retake-with-changes' % width)
            report = page.report()
            # Headless Chrome has no sound card, so it can log this device message when a timer
            # beeps. It comes from the browser, not the page; every other console line still fails.
            report['console_errors'] = [e for e in report.get('console_errors') or [] if not AUDIO_DEVICE.search(e)]
            bad = clean(report)
            if bad:
                print(json.dumps({k: report.get(k) for k in ('console_errors', 'page_errors', 'failed_requests', 'bad_status')}, indent=1)[:3000])
            check(not bad, '%s: page not clean: %s' % (width, bad))
            page.close()
    print('FAILURES', len(failures))
    for f in failures:
        print(' -', f)
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
