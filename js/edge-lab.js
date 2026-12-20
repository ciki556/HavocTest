// Blur test (html/edge-lab.html): a temporary page so Andrija can tell us, on the real iPhone app,
// which top edge stops iOS 26's scroll-edge blur. Chrome cannot draw that blur, so this page only
// sets a version up and shows what the phone reports; the answer is read off a screenshot.
// Nothing is sent anywhere: the version and the answers live in localStorage on the phone.
// Loaded in <head> (not deferred) so the version's class is on <html> before the first paint.
(function () {
    var STORE_KEY = 'havoc-edge-lab';
    var ROW_COUNT = 60;
    var BUTTON_ROW_EVERY = 6;
    var VARIANTS = [
        { id: 'A', note: 'A: the current fix. Strip = top inset + 12px, then the app\'s solid black bar.' },
        { id: 'B', note: 'B: strip = top inset only.' },
        { id: 'C', note: 'C: strip = top inset + 40px.' },
        { id: 'D', note: 'D: no strip at all.' },
        { id: 'E', note: 'E: strip = top inset + 12px, then a solid 56px header that never moves.' },
        { id: 'F', note: 'F: strip = top inset + 12px, but a box scrolls instead of the page (known bad, the control).' },
        { id: 'G', note: 'G: strip = top inset + 12px, page painted black.' },
        { id: 'H', note: 'H: strip = top inset + 12px, page painted dark grey.' }
    ];
    var DEFAULT_STATE = { variant: 'A', foot: false, answers: {} };

    function isKnownVariant(id) {
        return VARIANTS.some(function (v) { return v.id === id; });
    }

    // Anything odd in storage (old format, hand edits) falls back to the defaults.
    function readState() {
        var raw = null;
        try { raw = window.localStorage.getItem(STORE_KEY); } catch (error) { return DEFAULT_STATE; }
        if (!raw) return DEFAULT_STATE;
        var parsed;
        try { parsed = JSON.parse(raw); } catch (error) { return DEFAULT_STATE; }
        if (!parsed || typeof parsed !== 'object') return DEFAULT_STATE;
        var answers = {};
        var given = parsed.answers && typeof parsed.answers === 'object' ? parsed.answers : {};
        Object.keys(given).forEach(function (key) {
            if (isKnownVariant(key) && (given[key] === 'yes' || given[key] === 'no')) answers[key] = given[key];
        });
        return {
            variant: isKnownVariant(parsed.variant) ? parsed.variant : DEFAULT_STATE.variant,
            foot: parsed.foot === true,
            answers: answers
        };
    }

    function writeState(state) {
        try {
            window.localStorage.setItem(STORE_KEY, JSON.stringify(state));
            return true;
        } catch (error) {
            console.warn('Blur test: could not save on this phone:', error.message);
            return false;
        }
    }

    function withChange(state, change) {
        return Object.assign({}, state, change);
    }

    var state = readState();
    var root = document.documentElement;
    root.classList.add('el-v-' + state.variant);
    if (state.foot) root.classList.add('el-foot-on');

    function px(value) {
        var n = parseFloat(value);
        return isNaN(n) ? 0 : Math.round(n);
    }

    function measure() {
        var probe = document.getElementById('elProbe');
        var style = probe ? window.getComputedStyle(probe) : null;
        var scroller = document.getElementById('elScroller');
        var innerScroll = state.variant === 'F' && scroller;
        return {
            top: style ? px(style.paddingTop) : 0,
            bottom: style ? px(style.paddingBottom) : 0,
            width: window.innerWidth,
            height: window.innerHeight,
            standalone: window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true,
            scrollY: Math.round(innerScroll ? scroller.scrollTop : window.scrollY)
        };
    }

    function answersText(answers) {
        var done = VARIANTS.filter(function (v) { return answers[v.id]; });
        if (!done.length) return 'none yet';
        return done.map(function (v) { return v.id + ' ' + (answers[v.id] === 'yes' ? 'BLURRY' : 'sharp'); }).join(', ');
    }

    function summaryText(m) {
        return 'Blur test | now ' + state.variant + (state.foot ? ' + bottom base' : '') +
            ' | answers: ' + answersText(state.answers) +
            ' | insets ' + m.top + '/' + m.bottom +
            ' | ' + m.width + 'x' + m.height +
            ' | app ' + (m.standalone ? 'yes' : 'NO (open it from the home screen)');
    }

    function readoutRows(m) {
        return [
            ['Version', state.variant],
            ['Top inset', m.top + ' px'],
            ['Bottom inset', m.bottom + ' px'],
            ['Screen', m.width + ' x ' + m.height],
            ['Home-screen app', m.standalone ? 'yes' : 'no'],
            ['Scrolled', m.scrollY + ' px'],
            ['Bottom base', state.foot ? 'on' : 'off']
        ];
    }

    function renderReadout() {
        var list = document.getElementById('elReadout');
        if (!list) return;
        var m = measure();
        var fragment = document.createDocumentFragment();
        readoutRows(m).forEach(function (row) {
            var dt = document.createElement('dt');
            var dd = document.createElement('dd');
            dt.textContent = row[0];
            dd.textContent = row[1];
            fragment.appendChild(dt);
            fragment.appendChild(dd);
        });
        list.replaceChildren(fragment);
        var summary = document.getElementById('elSummary');
        if (summary) summary.textContent = summaryText(m);
    }

    function renderVariants() {
        var host = document.getElementById('elVariants');
        if (!host) return;
        VARIANTS.forEach(function (v) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'el-btn';
            button.textContent = v.id;
            button.setAttribute('aria-pressed', String(v.id === state.variant));
            button.setAttribute('aria-label', 'Version ' + v.id);
            button.dataset.variant = v.id;
            host.appendChild(button);
        });
        var current = VARIANTS.filter(function (v) { return v.id === state.variant; })[0];
        var note = document.getElementById('elVariantNote');
        if (note && current) note.textContent = current.note;
    }

    function makeRow(index) {
        var li = document.createElement('li');
        var n = index + 1;
        if (n % BUTTON_ROW_EVERY === 0) {
            li.className = 'el-row is-buttons';
            ['Button ' + n, 'Button', 'Button'].forEach(function (label) {
                var button = document.createElement('button');
                button.type = 'button';
                button.className = 'el-btn';
                button.textContent = label;
                li.appendChild(button);
            });
            return li;
        }
        li.className = 'el-row ' + (n % 2 ? 'is-white' : 'is-stripes');
        var num = document.createElement('span');
        num.className = 'el-num';
        num.textContent = String(n);
        var tag = document.createElement('small');
        tag.textContent = 'Row ' + n + ' / ' + ROW_COUNT;
        li.appendChild(num);
        li.appendChild(tag);
        return li;
    }

    function renderRows() {
        var list = document.getElementById('elRows');
        if (!list) return;
        var fragment = document.createDocumentFragment();
        for (var i = 0; i < ROW_COUNT; i += 1) fragment.appendChild(makeRow(i));
        list.replaceChildren(fragment);
    }

    function renderFootToggle() {
        var toggle = document.getElementById('elFootToggle');
        if (!toggle) return;
        toggle.setAttribute('aria-pressed', String(state.foot));
        toggle.textContent = 'Bottom base: ' + (state.foot ? 'on' : 'off');
    }

    function save(change, reload) {
        state = withChange(state, change);
        var saved = writeState(state);
        if (reload && saved) window.location.reload();
        else renderReadout();
    }

    function onClick(event) {
        var target = event.target.closest('button');
        if (!target) return;
        if (target.dataset.variant) {
            save({ variant: target.dataset.variant }, true);
        } else if (target.dataset.answer) {
            var answers = Object.assign({}, state.answers);
            answers[state.variant] = target.dataset.answer;
            save({ answers: answers }, false);
        } else if (target.id === 'elClear') {
            save({ answers: {} }, false);
        } else if (target.id === 'elFootToggle') {
            save({ foot: !state.foot }, true);
        }
    }

    // One readout update per frame while scrolling, at most.
    var pending = false;
    function onScroll() {
        if (pending) return;
        pending = true;
        window.requestAnimationFrame(function () {
            pending = false;
            renderReadout();
        });
    }

    function start() {
        renderVariants();
        renderFootToggle();
        renderRows();
        renderReadout();
        document.addEventListener('click', onClick);
        window.addEventListener('scroll', onScroll, { passive: true });
        var scroller = document.getElementById('elScroller');
        if (scroller) scroller.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', renderReadout);
    }

    document.addEventListener('DOMContentLoaded', start);

    // The same offline helper registration as js/ui.js, so the page behaves like every other
    // page inside the home-screen app.
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('/sw.js').catch(function (error) {
                console.warn('Offline support is not available:', error.message);
            });
        });
    }
})();
