#!/usr/bin/env python3
"""edge-check.py: tries to break the Stat Builder screens in headless Chrome.

    python3 ecosystem/stat-builder/tools/edge-check.py

At 390 and 320 wide: bad numbers (letters, too big, empty, 4.5), the minus button from empty,
a double tap on Next, every way-out answer taken ("Not possible for me" and the like), the
skip on the reveal, no NaN or undefined on the sheet or in "How this was worked out", and the
result checked against the assessment-result contract. Then damaged saved data on the phone
(history, Setup choices, a paused run) must still open and start. Exit code 0 when all pass.
Writes nothing into the repo.
"""
import json, sys, re, subprocess, tempfile
from pathlib import Path
REPO = Path('/Users/andrijacolovic/Documents/BroteinSite')
sys.path.insert(0, str(REPO / 'zz-part3-tools'))
from chrome import Browser
URL = 'http://127.0.0.1:8123/ecosystem/stat-builder/'
F = []
def check(c, m):
    if not c: F.append(m); print('FAIL', m)
def scr(p): return p.eval("document.body.getAttribute('data-screen')")
def cur(p): return p.eval("HavocSBApp.state() && HavocStatRun.currentId(HavocSBApp.state())")
def idx(p): return p.eval("HavocSBApp.state() && HavocSBApp.state().index")
def start(p, trials=False):
    p.wait_for("document.body.getAttribute('data-screen') === 'start'")
    p.wait_ms(300)
    if trials:
        p.eval("Array.from(document.querySelectorAll('.sb-start .k-seg button')).filter(b=>b.textContent==='Trials first')[0].click()")
    p.eval("document.querySelector('.sb-start .k-cta').click()")
    p.wait_for("document.body.getAttribute('data-screen') === 'setup'")
    p.wait_ms(200)
    p.eval("document.querySelector('.sb-setup .k-cta').click()")

def to_question(p):
    p.wait_for("['question','trials','gate'].indexOf(document.body.getAttribute('data-screen')) !== -1")
    if scr(p) == 'trials':
        p.wait_ms(200); p.eval("document.querySelector('.sb-trials .sb-next').click()")
        p.wait_for("document.body.getAttribute('data-screen') === 'question'")
    p.wait_ms(120)

def answer_exit_or_low(p):
    it = p.eval("""(function(){var id=HavocStatRun.currentId(HavocSBApp.state());var it=HavocStatBank.items.filter(i=>i.id===id)[0];
      return {id:id,type:it.answerType,exits:(it.exits||[]).map(x=>x.id), inp: it.input||null};})()""")
    if it['exits']:
        p.eval("document.querySelector('.sb-opt.is-exit input').click()")
    elif it['type'] == 'number':
        p.type_text('#sb-num', '0')
    else:
        p.eval("document.querySelectorAll('.sb-opts-main .sb-opt')[0].click()")
    return it

with Browser() as b:
    for w, h in [(390, 844), (320, 568)]:
        p = b.new_page(width=w, height=h)
        p.goto(URL)
        # Number field abuse on first trial
        start(p, trials=True)
        num_ids = []
        for n in range(60):
            to_question(p)
            if scr(p) == 'gate': break
            it = p.eval("(function(){var id=HavocStatRun.currentId(HavocSBApp.state());var it=HavocStatBank.items.filter(i=>i.id===id)[0];return {id:id,type:it.answerType};})()")
            if it['type'] == 'number':
                num_ids.append(it['id'])
                for bad in ['abc', '99999', '']:
                    p.eval("var f=document.querySelector('#sb-num'); f.value=''; f.dispatchEvent(new Event('input'))")
                    if bad: p.type_text('#sb-num', bad)
                    before = cur(p)
                    p.eval("document.querySelector('.sb-next').click()"); p.wait_ms(150)
                    err = p.eval("(document.querySelector('#sb-q-error')||{}).textContent||''")
                    check(scr(p) == 'question' and cur(p) == before, '%d %s: %r moved on' % (w, it['id'], bad))
                    check(bool(err.strip()), '%d %s: %r no message' % (w, it['id'], bad))
                    check('NaN' not in err and 'undefined' not in err, '%d %s: bad msg %r' % (w, it['id'], err))
                p.eval("var f=document.querySelector('#sb-num'); f.value=''; f.dispatchEvent(new Event('input'))")
                p.type_text('#sb-num', '4.5')
                val = p.eval("document.querySelector('#sb-num').value")
                check(val == '4.5', '%d %s: typed 4.5 became %r' % (w, it['id'], val)); p.eval("document.querySelector('.sb-next').click()"); p.wait_ms(150); m = p.eval("document.querySelector('#sb-q-error').textContent"); check('Whole numbers' in m and scr(p) == 'question', 'decimal not refused: %r' % m)
                # minus at 0 stays >= min
                p.eval("var f=document.querySelector('#sb-num'); f.value=''; f.dispatchEvent(new Event('input'))")
                for _ in range(3): p.eval("document.querySelector('.sb-num-row button').click()")
                v = p.eval("document.querySelector('#sb-num').value")
                check(v != '' and int(v) >= 0, '%d %s: minus from empty gave %r' % (w, it['id'], v))
                p.eval("var f=document.querySelector('#sb-num'); f.value=''; f.dispatchEvent(new Event('input'))")
                p.type_text('#sb-num', '3')
            else:
                answer_exit_or_low(p)
            # double Next
            i0 = idx(p)
            p.eval("var n=document.querySelector('.sb-next'); n.click(); n.click();")
            p.wait_ms(400)
            if scr(p) == 'question':
                check(idx(p) <= i0 + 1, '%d: double Next skipped from %s to %s' % (w, i0, idx(p)))
        check(scr(p) == 'gate', '%d: did not reach gate, at %s' % (w, scr(p)))
        check(len(num_ids) == 5, '%d: saw %d number items' % (w, len(num_ids)))
        p.eval("document.querySelector('.sb-gate .k-cta').click()")
        p.wait_for("document.body.getAttribute('data-screen') === 'reveal'")
        p.wait_ms(300)
        p.eval("document.querySelector('.sb-forge').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))")
        p.wait_for("document.querySelector('[data-crack-done]')", timeout=20)
        p.wait_ms(1500)
        p.eval("document.querySelector('[data-crack-done]').click()")
        p.wait_for("document.body.getAttribute('data-screen') === 'sheet'")
        p.wait_ms(1800)
        txt = p.eval("document.body.innerText")
        for bad in ['NaN', 'undefined', 'null', '[object']:
            check(bad not in txt, '%d all-exits sheet shows %r' % (w, bad))
        payload = json.loads(p.eval("JSON.stringify(HavocSBApp.lastPayload())"))
        out = Path(tempfile.mkdtemp()) / ('result-%d.json' % w); out.write_text(json.dumps(payload['result']))
        v = subprocess.run(['node', str(REPO / 'ecosystem/contracts/tools/validate.mjs'), str(REPO / 'ecosystem/contracts/assessment-result.schema.json'), str(out)], capture_output=True, text=True)
        check(v.returncode == 0, '%d result fails the contract: %s' % (w, v.stdout + v.stderr))
        print(w, 'all exits: body', payload['result']['body'], 'life', payload['result']['life'], payload['result']['class']['name'])
        # how it was worked out
        p.eval("Array.from(document.querySelectorAll('.sb-action-grid .k-btn'))[0].click()")
        p.wait_for("!document.getElementById('sb-how').hidden"); p.wait_ms(600)
        ht = p.eval("document.getElementById('sb-how').innerText")
        for bad in ['NaN', 'undefined', '[object']:
            check(bad not in ht, '%d how text shows %r' % (w, bad))
        p.eval("HavocUI.closeSheet('sb-how')"); p.wait_ms(600)
        # every button on the sheet
        labels = p.eval("Array.from(document.querySelectorAll('.sb-action-grid .k-btn')).map(b=>b.textContent.trim())")
        print('actions', labels)
        rep = p.report()
        check(not rep['console_errors'] and not rep['page_errors'], '%d errors: %s %s' % (w, rep['console_errors'], rep['page_errors']))
        p.close()

    # Damaged saved data must never stop the page opening or starting.
    damaged = [{'havoc.statbuilder.history': '{bad'}, {'havoc.statbuilder.context': 'null'},
               {'havoc.statbuilder.run.v' + '%s': '{"x":1}'}, {'havoc.statbuilder.history': '[{"stats":5},null,"x"]'},
               {'havoc.statbuilder.context': '{"ageBand":"zzz","bodyScale":7}'}]
    for ls in damaged:
        ls = {k.replace('%s', 'BANK'): v for k, v in ls.items()}
        p = b.new_page(width=390, height=844)
        p.goto(URL); p.wait_ms(300)
        bank = p.eval("HavocStatBank.version")
        ls = {k.replace('BANK', bank): v for k, v in ls.items()}
        p.eval("localStorage.clear();" + ''.join("localStorage.setItem(%s,%s);" % (json.dumps(k), json.dumps(v)) for k, v in ls.items()) + "location.reload()")
        p.wait_ms(900)
        label = 'damaged %s' % json.dumps(ls)
        check(scr(p) == 'start', label + ': screen %s' % scr(p))
        try:
            start(p); to_question(p)
            check(scr(p) == 'question', label + ': could not start')
        except Exception as e:
            check(False, label + ': %s' % e)
        rep = p.report()
        check(not rep['console_errors'] and not rep['page_errors'], label + ': %s %s' % (rep['console_errors'], rep['page_errors']))
        p.close()
print('FAILURES', len(F))
sys.exit(1 if F else 0)
