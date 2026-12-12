// The shop sells one thing: a saved week (PART2-SPEC 5.7). Seven days in a
// row on which the streak waits and skipped days cost no rank points, one a
// calendar month, paid on Stripe's own checkout page, so HAVOC never sees a
// card. What is for sale, what is booked and which days are free come from
// shop_state() in SQL; buying, coming back from Stripe and cancelling go
// through the checkout edge function (supabase/functions/checkout). Nothing
// is kept in browser storage: every payment lives on the server.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const LANGS = ['en', 'es', 'fr', 'de'];
    const DAY_MS = 864e5;
    const WEEK_DAYS = 7;                        // when shop_state does not say
    const SUPPORT = 'contact@brotein.net';
    const STRIPE_HOST = 'checkout.stripe.com';
    const CONFIRM_AT_S = [0, 2, 5, 10, 20, 40]; // back from Stripe: ask at these seconds,
    const STILL_CONFIRMING_MS = 60e3;           // then say "Still confirming"
    const OPENING_MS = 8e3;                     // a tap that opened nothing gives the card back
    const RECHECK_MS = 3e3;                     // coming back to the page asks at most this often
    const FINAL = ['paid', 'refund_due', 'refunded', 'disputed', 'expired', 'none'];
    const OFFLINE = "Couldn't reach HAVOC. Check your connection and try again.";
    const ERROR = 'Something went wrong. Try again.';

    let state = null;          // shop_state()
    let problem = null;        // the first shop_state failed: 'migrate' or 'failed'
    let problemText = ERROR;
    let refusedAs = null;      // the function said no for the visit: 'soon', 'save_account', 'paused', 'cancel_limit'
    let limitFrom = '';        // ... and for 'cancel_limit', the day booking opens again
    let pick = '';             // the start day in the date control (YYYY-MM-DD)
    let busy = false;          // a start, release or cancel on its way
    let opening = false;       // Stripe's page is opening
    let openTimer = 0;
    let openedFrom = null;     // the button that opened it (focus goes back there if the page stays)
    let startedHold = false;   // this page opened a payment that shop_state may not show yet
    let confirming = null;     // back from Stripe: { slow, timers }
    let checking = false;      // a confirm on its way
    let wantLoud = false;      // ... and a tap asked for it, so a failure is reported
    let checkRun = null;       // that confirm's whole run, for a tap that joins it
    let lastCheck = 0;
    let listKey = '';          // what the booked list was last drawn from
    let status = null;         // what just happened: { text() in the app's language, kind }

    // ---- words, numbers and dates -----------------------------------------
    // Text this script composes goes through i18n.js; a template is
    // translated whole, then filled (i18n.js matches whole strings).
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    function lang() {
        const chosen = window.BroteinI18n ? window.BroteinI18n.getLanguage()
            : (window.BroteinAppearance ? window.BroteinAppearance.get().resolvedLanguage : document.documentElement.lang);
        return LANGS.includes(chosen) ? chosen : 'en';
    }
    const pad = (n) => String(n).padStart(2, '0');
    const dayKey = (date) => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    const parseDay = (key) => new Date(key + 'T00:00:00');
    const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dayKey(parseDay(value)) === value;
    function addDays(key, n) {
        const date = parseDay(key);
        date.setDate(date.getDate() + n);
        return dayKey(date);
    }
    // Dates read day/month everywhere: 24/11; the date control reads "Tue 24/11".
    function dayMonth(key) {
        const date = parseDay(key);
        return pad(date.getDate()) + '/' + pad(date.getMonth() + 1);
    }
    const weekdayDate = (key) => parseDay(key).toLocaleDateString(lang(), { weekday: 'short' }) + ' ' + dayMonth(key);
    const monthName = (key) => parseDay(key).toLocaleDateString(lang(), { month: 'long' });
    const daysBetween = (from, to) => Math.round((parseDay(to) - parseDay(from)) / DAY_MS);
    // "$3.99", "3,99 US$", "3,99 $US", "3,99 $": the app's language, the charge's currency.
    function money(cents, currency) {
        const amount = (Number(cents) || 0) / 100;
        const code = String(currency || 'usd').toUpperCase();
        try {
            return new Intl.NumberFormat(lang(), { style: 'currency', currency: code }).format(amount);
        } catch (error) {
            return amount.toFixed(2) + ' ' + code;
        }
    }

    // ---- what shop_state says ---------------------------------------------
    const offer = () => (state && state.saved_week) || null;
    const weekDays = () => Number(offer() && offer().days) || WEEK_DAYS;
    const price = () => money(offer().price_cents, offer().currency);
    // HAVOC's icons (js/havoc-icons.js through HavocUI); nothing when the kit is missing.
    const icon = (name) => (window.HavocUI ? window.HavocUI.icon(name) : '');
    const startsToday = (day) => day === offer().earliest || day === dayKey(new Date());
    const span = (row) => row && isDay(row.starts_on) && isDay(row.ends_on);

    // shop_state as this page can use it: a saved_week it can't read is not
    // for sale, and rows without real dates are left out.
    function sane(data) {
        const sw = data.saved_week;
        const holidays = (Array.isArray(data.holidays) ? data.holidays : []).filter(span);
        const readable = sw && typeof sw === 'object' && isDay(sw.earliest) && isDay(sw.latest)
            && Number(sw.price_cents) > 0 && /^[a-z]{3}$/i.test(String(sw.currency || ''));
        if (!readable) return Object.assign({}, data, { holidays, saved_week: null });
        return Object.assign({}, data, {
            holidays,
            saved_week: Object.assign({}, sw, {
                pending: span(sw.pending) ? sw.pending : null,
                weeks: (Array.isArray(sw.weeks) ? sw.weeks : []).filter(span),
                taken: (Array.isArray(sw.taken) ? sw.taken : []).filter((x) => x && isDay(x.from) && isDay(x.to)),
                months_used: Array.isArray(sw.months_used) ? sw.months_used : [],
            }),
        });
    }

    // Why a start day can't be had (the line under the date control), or '' when it can.
    function refusal(day) {
        const sw = offer();
        if (!isDay(day) || day < sw.earliest || day > sw.latest) {
            return fill('Pick a day between {from} and {to}.', { from: dayMonth(sw.earliest), to: dayMonth(sw.latest) });
        }
        if (sw.months_used.includes(day.slice(0, 8) + '01')) {
            return fill('You have a saved week in {month}. Pick a day in another month.', { month: monthName(day) });
        }
        const end = addDays(day, weekDays() - 1);
        const hit = sw.taken.find((x) => x.from <= end && day <= x.to);
        return hit ? overlapText(hit.kind, hit.from, hit.to) : '';
    }
    function overlapText(kind, from, to) {
        const values = { from: dayMonth(from), to: dayMonth(to) };
        return kind === 'holiday' ? fill('That overlaps your holiday from {from} to {to}.', values)
            : fill('That overlaps your saved week from {from} to {to}.', values);
    }

    // ---- the card ---------------------------------------------------------
    // Which state the card is in (PART2-SPEC 5.7's table).
    function cardMode() {
        if (confirming) return confirming.slow ? 'slow' : 'confirming';
        if (!state) return problem || 'loading';
        const sw = offer();
        const why = refusedAs || (sw && sw.why_not);
        if (!sw || why === 'soon' || why === 'coming_soon') return 'soon';
        if (why === 'save_account') return 'save';
        if (why === 'paused') return 'paused';
        if (why === 'cancel_limit') return 'limit';
        return sw.pending ? 'pending' : 'pick';
    }

    // What the card shows: the line, and which of the date control, the
    // buttons and the notes are there.
    function view() {
        switch (cardMode()) {
            case 'loading': return { line: t('Loading') };
            case 'failed': return { line: t(problemText), retry: true };
            case 'migrate': return { line: t('The shop opens once the database update has been run.') };
            case 'confirming': return { line: t('Confirming your payment'), spin: true };
            case 'slow': return { line: t('Still confirming. You can leave this page: your week is added as soon as the payment goes through.'), check: true };
            case 'soon': return { line: t('Saved weeks are coming soon.') };
            case 'save': return { line: t('Save your account first, so a week you pay for stays with you.'), save: true };
            case 'paused': return { line: t('Payments are paused on your account. Write to contact@brotein.net.'), mail: true };
            case 'limit': return { line: limitText() };
            case 'pending': return opened(pendingView());
            default: return opened(pickView());
        }
    }
    // Three weeks cancelled within 30 days: no booking until the day
    // shop_state (or the function's answer) names (PART2-SPEC D50).
    function limitText() {
        const from = isDay(offer() && offer().book_from) ? offer().book_from : limitFrom;
        return isDay(from) ? fill('You cancelled 3 saved weeks in the last 30 days. You can book again from {date}.', { date: dayMonth(from) })
            : t('You cancelled 3 saved weeks in the last 30 days.');
    }
    function pickView() {
        const sw = offer();
        const why = refusal(pick);
        if (why && !sw.suggested) {
            return { line: fill('No free week in the next {n} days.', { n: daysBetween(sw.earliest, sw.latest).toLocaleString(lang()) }) };
        }
        const v = { date: true, buy: fill('Save a week for {price}', { price: price() }), buyOn: !why, line: why, tone: 'warn', notes: true };
        if (!why) {
            v.line = fill('{from} to {to}', { from: dayMonth(pick), to: dayMonth(addDays(pick, weekDays() - 1)) });
            v.tone = 'strong';
            v.rule = pick;
        }
        return v;
    }
    function pendingView() {
        const hold = offer().pending;
        return {
            line: fill("Your payment for {from} to {to} isn't finished.", { from: dayMonth(hold.starts_on), to: dayMonth(hold.ends_on) }),
            tone: 'strong', buy: t('Continue to payment'), buyOn: !checking, release: true, rule: hold.starts_on, notes: true, week: hold.starts_on,
        };
    }
    // After the tap, until Stripe's page opens.
    function opened(v) {
        return opening ? Object.assign({}, v, { line: t('Opening the payment page'), tone: '', spin: true, buyOn: false }) : v;
    }

    function paint() {
        const v = view();
        const sw = offer();
        const loading = cardMode() === 'loading';
        $('weekCard').setAttribute('aria-busy', String(loading));
        paintFrame(loading);
        const kicker = sw ? fill('{price}, one a month', { price: price() }) : t('One a month');
        if ($('weekPrice').textContent !== kicker) $('weekPrice').textContent = kicker;
        const week = v.date ? pick : (v.week || '');
        $('weekPick').hidden = !week;
        $('weekStartField').hidden = !v.date;
        if (v.date) paintDate();
        paintStrip(week, Boolean(v.date && v.tone === 'warn'));
        paintLine(v.line || '', v.tone || '', Boolean(v.spin), Boolean(v.mail), Boolean(v.retry));
        paintButton($('weekBuy'), v.buy, v.buyOn);
        // A refused day: the button goes quiet, so the warm line and the day picker lead.
        $('weekBuy').className = v.date && v.tone === 'warn' ? 'k-btn is-block shop-buy-off' : 'k-cta';
        $('weekSave').hidden = !v.save;
        paintButton($('weekRelease'), v.release ? t('Pick another day') : '', true);
        // Off only while a check it asked for is on its way: a tap that comes
        // while a quiet check runs (one started by coming back to the page) joins it.
        paintButton($('weekCheck'), v.check ? t('Check again') : '', !(checking && wantLoud));
        paintButton($('weekRetry'), v.retry ? t('Try again') : '', true);
        paintRule(v.rule);
        paintStatus();
        $('weekStripe').hidden = !v.notes;
        $('weekTest').hidden = !(v.notes && sw && sw.test === true);
        $('weekNotes').hidden = !v.notes;
        paintBookings();
        paintSavers();
    }
    // Loading: the skeleton in the page's shapes; after that, the page itself.
    function paintFrame(loading) {
        const shown = $('shopSkel').hidden;
        $('shopSkel').hidden = !loading;
        if (!loading && !shown && window.HavocUI) setTimeout(() => window.HavocUI.paintScenes(document.querySelector('.shop-hero')), 0);
        document.querySelectorAll('[data-shop-main]').forEach((el) => {
            if (el.id === 'weekCard') el.hidden = loading;
        });
        $('bookedSection').hidden = loading || !state;
        const top = document.querySelector('.shop-page .k-top');
        if (top) top.classList.toggle('is-over', !loading);
    }
    // The seven days the week covers, lit (or quiet when that day can't be had).
    function paintStrip(start, off) {
        const strip = $('weekStrip');
        const key = isDay(start) ? [start, weekDays(), off, lang(), dayKey(new Date())].join('|') : '';
        if (strip.dataset.key === key) return;
        strip.dataset.key = key;
        strip.classList.toggle('is-off', off);
        if (!key) {
            strip.replaceChildren();
            return;
        }
        const today = dayKey(new Date());
        const cells = [];
        for (let i = 0; i < weekDays(); i += 1) {
            const day = addDays(start, i);
            const cell = document.createElement('li');
            if (day === today) cell.className = 'is-today';
            const name = document.createElement('span');
            name.textContent = parseDay(day).toLocaleDateString(lang(), { weekday: 'narrow' });
            const date = document.createElement('b');
            date.textContent = String(parseDay(day).getDate());
            cell.append(name, date);
            cells.push(cell);
        }
        strip.replaceChildren(...cells);
    }
    function paintButton(button, label, on) {
        button.hidden = !label;
        if (!label) return;
        if (button.textContent !== label) button.textContent = label;
        button.disabled = busy || !on;
    }
    function paintDate() {
        const sw = offer();
        const input = $('weekStart');
        input.min = sw.earliest;
        input.max = sw.latest;
        if (input.value !== pick) input.value = pick;
        input.disabled = busy || opening;
        $('weekStartText').textContent = isDay(pick) ? weekdayDate(pick) : '';
    }
    // The line under the date control (strong: the dates; warn: why that day
    // can't be had); the support address in it is a link.
    function paintLine(text, tone, spin, mail, banner) {
        $('weekLine').className = 'shop-say' + (tone ? ' is-' + tone : '') + (banner ? ' is-banner' : '');
        $('weekSpin').hidden = !spin;
        const mark = $('weekLineIcon');
        mark.hidden = !banner;
        if (banner && !mark.firstChild) mark.innerHTML = icon('warning');
        const words = $('weekLineText');
        if (words.textContent === text) return;
        const at = mail ? text.indexOf(SUPPORT) : -1;
        if (at < 0) {
            words.textContent = text;
            return;
        }
        const link = document.createElement('a');
        link.href = 'mailto:' + SUPPORT;
        link.textContent = SUPPORT;
        words.replaceChildren(text.slice(0, at), link, text.slice(at + SUPPORT.length));
    }
    // Under the button: the cancel rule, or for a week that starts today, that it can't be undone.
    function paintRule(day) {
        const note = $('weekRule');
        note.hidden = !day;
        if (!day) return;
        const today = startsToday(day);
        const glyph = $('weekRuleIcon');
        const mark = today ? 'warning' : 'info';
        if (glyph.dataset.shopIcon !== mark) {
            glyph.dataset.shopIcon = mark;
            glyph.innerHTML = icon(mark);
        }
        note.classList.toggle('is-warn', today);
        const words = today ? t("It starts today, so it can't be cancelled in the shop.") : t('Cancel for a full refund until it starts.');
        if ($('weekRuleText').textContent !== words) $('weekRuleText').textContent = words;
    }

    // What just happened (paid, cancelled, a tap that failed): ok, bad or
    // plain, at the top of the card, where the eye is when Stripe sends the
    // member back; a failure ('bad') shows right under the buttons instead
    // (shop.html orders it there), where the finger is. Kept as a function
    // and written on every paint, so it is in the right language even when it
    // came in before i18n.js had loaded.
    function setStatus(text, kind) {
        status = text ? { text, kind: kind || '' } : null;
        paintStatus();
    }
    function paintStatus() {
        const text = status ? status.text() : '';
        const bad = Boolean(text) && status.kind === 'bad';
        writeStatus($('weekStatus'), bad ? '' : text, bad ? '' : (status && status.kind) || '', status && status.kind === 'ok' ? 'check' : 'info');
        writeStatus($('weekFail'), bad ? text : '', '', 'warning');
    }
    function writeStatus(line, text, kind, mark) {
        line.className = (line.id === 'weekFail' ? 'shop-fail' : 'shop-status') + (kind ? ' ' + kind : '');
        if (line.textContent === text && (line.dataset.mark || '') === (text ? mark : '')) return;
        line.dataset.mark = text ? mark : '';
        if (!text) {
            line.replaceChildren();
            return;
        }
        const words = document.createElement('span');
        words.textContent = text;
        line.innerHTML = icon(mark);
        line.appendChild(words);
    }
    // A cancel is tapped at the foot of the card: its answer is scrolled into view.
    function reveal() {
        const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const line = $('weekStatus').textContent ? $('weekStatus') : $('weekFail');
        line.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
    }

    // Keyboard focus: a request turns its button off (Chrome then drops the
    // focus to the page) or draws it again (a week's row). Once it has
    // answered, focus it took away goes back to that button, to the same
    // week's new Cancel, or else to the card's title. Focus the member has
    // moved somewhere else in the meantime stays there.
    function focused() {
        const el = document.activeElement;
        return el && el !== document.body && $('weekCard').contains(el) ? el : null;
    }
    const usable = (el) => Boolean(el) && el.isConnected && !el.hidden && !el.disabled && el.getClientRects().length > 0;
    function giveFocusBack(control) {
        if (!control) return;
        const now = document.activeElement;
        if (now && now !== document.body && usable(now)) return;
        const same = control.isConnected ? control
            : (control.dataset.cancel ? $('bookings').querySelector('[data-cancel="' + control.dataset.cancel + '"]') : null);
        (usable(same) ? same : $('weekTitle')).focus({ preventScroll: true });
    }

    // ---- what is booked, and the savers -----------------------------------
    // Paid weeks (Cancel until they start) and holidays bought with XP, by start day.
    function paintBookings() {
        const list = $('bookings');
        const sw = offer();
        const weeks = (sw && sw.weeks) || [];
        const holidays = ((state && state.holidays) || []).filter((h) => h.status === 'upcoming' || h.status === 'active');
        const key = JSON.stringify([weeks, holidays, busy, lang(), Boolean(window.BroteinI18n)]);
        if (key === listKey) return;
        listKey = key;
        const rows = weeks.map((w) => ({ day: w.starts_on, draw: () => weekRow(w) }))
            .concat(holidays.map((h) => ({ day: h.starts_on, draw: () => holidayRow(h) })))
            .sort((a, b) => (a.day < b.day ? -1 : (a.day > b.day ? 1 : 0)));
        if (rows.length) {
            list.replaceChildren(...rows.map((row) => row.draw()));
        } else {
            const none = document.createElement('li');
            none.className = 'shop-none';
            const words = document.createElement('p');
            words.className = 'k-small';
            words.textContent = t('Nothing booked. A saved week you buy shows here, with its dates.');
            none.appendChild(words);
            list.replaceChildren(none);
        }
        $('bookedCount').textContent = rows.length ? rows.length.toLocaleString(lang()) : '';
    }
    function weekRow(week) {
        const id = 'week-' + Number(week.id);
        const cancel = week.status === 'upcoming' && week.can_cancel === true;
        const note = week.test === true ? sentences(weekNote(week.status, cancel), t('Test payment.')) : weekNote(week.status, cancel);
        const title = fill('Saved week, {from} to {to}', { from: dayMonth(week.starts_on), to: dayMonth(week.ends_on) });
        const row = bookingRow(id, title, note, ['refunding', 'refunded', 'disputed'].includes(week.status), 'calendarStar');
        if (cancel) {
            const end = document.createElement('span');
            end.className = 'k-row-end';
            end.appendChild(cancelButton(id, week.id));
            row.firstChild.appendChild(end);
        }
        return row;
    }
    function weekNote(rowStatus, cancel) {
        switch (rowStatus) {
            case 'upcoming': return cancel ? t('Booked. Cancel for a full refund until it starts.') : t('Booked');
            case 'active': return t('On now');
            case 'refunding': return t('Refund on its way');
            case 'refunded': return t('Refunded');
            case 'disputed': return t('Payment reversed');
            default: return '';
        }
    }
    const sentences = (first, second) => (first ? first + (/[.!?]$/.test(first) ? ' ' : '. ') + second : second);
    function holidayRow(holiday) {
        const title = fill('Holiday, {n} days, {from} to {to}', {
            n: (Number(holiday.days) || 0).toLocaleString(lang()), from: dayMonth(holiday.starts_on), to: dayMonth(holiday.ends_on),
        });
        return bookingRow('holiday-' + Number(holiday.id), title, holiday.status === 'active' ? t('On holiday now') : t('Booked'), false, 'calendar');
    }
    function bookingRow(id, title, note, over, mark) {
        const row = document.createElement('li');
        const inner = document.createElement('div');
        inner.className = 'k-row' + (over ? ' is-over' : '');
        const glyph = document.createElement('span');
        glyph.className = 'k-row-icon';
        glyph.setAttribute('aria-hidden', 'true');
        glyph.innerHTML = icon(mark);
        const words = document.createElement('span');
        words.className = 'k-row-text';
        const name = document.createElement('b');
        name.id = id;
        name.tabIndex = -1;
        name.textContent = title;
        const sub = document.createElement('span');
        sub.textContent = note;
        words.append(name, sub);
        inner.append(glyph, words);
        row.appendChild(inner);
        return row;
    }
    function cancelButton(labelId, weekId) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'k-btn shop-cancel';
        // The dialog's own words: "Stornieren" in German, never "Abbrechen" (dismiss).
        button.textContent = t('Cancel week');
        button.dataset.cancel = String(Number(weekId));
        button.setAttribute('aria-describedby', labelId);
        button.disabled = busy;
        return button;
    }
    // Under the card: the savers, free for ten sessions in a row (none are sold any more).
    function paintSavers() {
        $('savers').hidden = !state;
        if (!state) return;
        const n = (Number(state.earned_savers) || 0) + (Number(state.bought_savers) || 0);
        let text = t('Ten sessions in a row earn a streak saver.');
        if (n === 1) text = t('You have 1 streak saver.') + ' ' + t('Ten sessions in a row earn one.');
        if (n > 1) text = fill('You have {n} streak savers.', { n: n.toLocaleString(lang()) }) + ' ' + t('Ten sessions in a row earn one.');
        if ($('saversText').textContent !== text) $('saversText').textContent = text;
        $('saversCount').textContent = n.toLocaleString(lang());
        $('saversCount').classList.toggle('is-lit', n > 0);
    }

    // ---- shop_state -------------------------------------------------------
    // keep: hold on to the day picked (after a refusal); otherwise the first free day.
    async function load(keep) {
        let answer;
        try {
            answer = await db.rpc('shop_state', { p_today: dayKey(new Date()) });
        } catch (error) {
            answer = { data: null, error };
        }
        const { data, error } = answer || {};
        if (error || !data || typeof data !== 'object') {
            loadFailed(error);
            return false;
        }
        state = sane(data);
        problem = null;
        startedHold = false;
        const sw = offer();
        if (sw && !(keep && isDay(pick))) pick = isDay(sw.suggested) ? sw.suggested : '';
        paint();
        return true;
    }
    function loadFailed(error) {
        const message = (error && error.message) || '';
        const missing = error && (error.code === 'PGRST202' || /does not exist|Could not find the function/i.test(message));
        const offline = /Failed to fetch|NetworkError|Load failed/i.test(message);
        // Not migrated yet and offline are states the card shows; anything else is worth a line.
        if (!missing && !offline) console.warn('Could not load the shop:', message || error);
        if (state) {
            setStatus(() => t(offline ? OFFLINE : ERROR), 'bad');
        } else {
            problem = missing ? 'migrate' : 'failed';
            problemText = offline ? OFFLINE : ERROR;
        }
        paint();
    }

    // ---- the checkout function --------------------------------------------
    // One call: {ok: true, data} or {ok: false, status, code, body, offline}.
    // A 401 refreshes the session once and tries again.
    async function checkout(body, retried) {
        let answer;
        try {
            answer = await db.functions.invoke('checkout', { body: Object.assign({ today: dayKey(new Date()) }, body) });
        } catch (error) {
            console.warn('The checkout call failed:', error && error.message);
            return { ok: false, offline: true };
        }
        const { data, error } = answer || {};
        if (!error) return { ok: true, data: data && typeof data === 'object' ? data : {} };
        if (error.name === 'FunctionsFetchError') return { ok: false, offline: true };
        const status = Number(error.context && error.context.status) || 0;
        let reply = {};
        try {
            reply = (await error.context.json()) || {};
        } catch (readError) {
            reply = {};
        }
        if (status === 401 && !retried) {
            const refreshed = await db.auth.refreshSession().catch((refreshError) => ({ error: refreshError }));
            if (refreshed && !refreshed.error) return checkout(body, true);
        }
        const code = typeof reply.code === 'string' ? reply.code : '';
        if (status >= 500 && code !== 'coming_soon') console.warn('The checkout function answered', status, code);
        return { ok: false, status, code, body: reply };
    }
    function failureText(result) {
        if (result.offline) return t(OFFLINE);
        if (result.code === 'too_many') return t('Too many tries. Try again in a few minutes.');
        // Another tab or device is still opening its payment page (SQL waits a minute for it, DP2).
        if (result.code === 'busy') return t('The payment page is still opening. Try again in a minute.');
        return t(ERROR);
    }

    // ---- buying -----------------------------------------------------------
    // One tap opens Stripe's page: no dialog first (D26). The card shows the
    // dates, the price and the cancel rule, and Stripe's page repeats them.
    async function buy() {
        const sw = offer();
        if (busy || !sw) return;
        const day = sw.pending ? sw.pending.starts_on : pick;
        if (!sw.pending && refusal(day)) return paint();
        const control = focused();
        busy = true;
        opening = true;
        setStatus(null);
        paint();
        const result = await checkout({ action: 'start', starts_on: day, lang: lang() });
        busy = false;
        const url = result.ok ? stripeUrl(result.data.url) : null;
        if (url) {
            openedFrom = control;
            return leaveFor(url);
        }
        opening = false;
        if (result.ok) {
            setStatus(() => t(ERROR), 'bad');
            paint();
        } else {
            await refused(result);
        }
        giveFocusBack(control);
    }
    // Stripe's checkout page and nothing else: https on checkout.stripe.com.
    function stripeUrl(value) {
        try {
            const url = new URL(String(value || ''));
            return url.protocol === 'https:' && url.hostname === STRIPE_HOST ? url.href : null;
        } catch (error) {
            return null;
        }
    }
    function leaveFor(url) {
        startedHold = true;
        paint();
        clearTimeout(openTimer);
        openTimer = setTimeout(giveBackCard, OPENING_MS);
        location.assign(url);
    }
    // Still here after the tap: Stripe's page did not open. The card comes
    // back, now with the payment that isn't finished.
    function giveBackCard() {
        openTimer = 0;
        if (!opening || document.visibilityState !== 'visible') return;
        opening = false;
        const control = openedFrom;
        openedFrom = null;
        load(false).then(() => giveFocusBack(control));
    }
    // What the function said no to: the card's state, or its status line.
    async function refused(result) {
        const code = result.code;
        if (code === 'coming_soon') refusedAs = 'soon';
        if (code === 'save_account' || code === 'paused' || code === 'cancel_limit') refusedAs = code;
        if (code === 'cancel_limit') limitFrom = isDay(result.body && result.body.book_from) ? result.body.book_from : '';
        if (code === 'paid') return checkOnce(true);
        if (['coming_soon', 'save_account', 'paused', 'cancel_limit'].includes(code)) return paint();
        if (!['month_used', 'overlap', 'bad_date'].includes(code)) {
            setStatus(() => failureText(result), 'bad');
            return paint();
        }
        // shop_state knows why now, and the line says it; if it still
        // doesn't, the function's own answer says it here.
        await load(true);
        if (!(cardMode() === 'pick' && refusal(pick))) setStatus(() => dayRefusal(result), 'bad');
    }
    function dayRefusal(result) {
        const sw = offer();
        const body = result.body || {};
        if (result.code === 'month_used' && isDay(body.month)) {
            return fill('You have a saved week in {month}. Pick a day in another month.', { month: monthName(body.month) });
        }
        if (result.code === 'overlap' && isDay(body.from) && isDay(body.to)) return overlapText(body.kind, body.from, body.to);
        return fill('Pick a day between {from} and {to}.', { from: dayMonth(sw.earliest), to: dayMonth(sw.latest) });
    }
    // "Pick another day": the payment left on Stripe's page goes, and its month is free again.
    async function release() {
        if (busy) return;
        const control = focused();
        busy = true;
        setStatus(null);
        paint();
        const result = await checkout({ action: 'release' });
        busy = false;
        if (result.ok && result.data.status === 'paid') {
            await checkOnce(true);
        } else {
            if (!result.ok) setStatus(() => failureText(result), 'bad');
            await load(false);
        }
        giveFocusBack(control);
    }

    // ---- back from Stripe -------------------------------------------------
    // One confirm: what became of the newest payment. A final answer ends
    // the wait; 'open' means it is still on Stripe's page. Asked again while
    // one is on its way, it joins that one (loud: its failure is reported)
    // and resolves when that one is done.
    function checkOnce(loud) {
        if (!db) return Promise.resolve();
        if (checking) {
            if (loud && !wantLoud) {
                wantLoud = true;
                paint();
            }
            return checkRun;
        }
        wantLoud = Boolean(loud);
        checkRun = runCheck();
        return checkRun;
    }
    async function runCheck() {
        checking = true;
        lastCheck = Date.now();
        paint();
        const result = await checkout({ action: 'confirm' });
        checking = false;
        const report = wantLoud;
        wantLoud = false;
        if (!result.ok) {
            if (report) setStatus(() => failureText(result), 'bad');
            return paint();
        }
        if (FINAL.includes(result.data.status)) return settled(result.data);
        const sw = offer();
        if (!confirming && sw && !sw.pending) return load(true);
        return paint();
    }
    async function settled(answer) {
        stopConfirming();
        opening = false;
        if (outcome(answer)) setStatus(() => outcome(answer), answer.status === 'paid' ? 'ok' : '');
        await load(false);
    }
    function outcome(answer) {
        if (answer.status === 'paid' && isDay(answer.starts_on) && isDay(answer.ends_on)) {
            return fill('Paid. Your week from {from} to {to} is saved.', { from: dayMonth(answer.starts_on), to: dayMonth(answer.ends_on) });
        }
        if ((answer.status !== 'refund_due' && answer.status !== 'refunded') || answer.reason === 'cancelled') return '';
        let why = t("This payment couldn't be used, so it was refunded.");
        if (answer.reason === 'month_used') why = t('You already have a saved week that month, so this payment was refunded.');
        if (answer.reason === 'overlap') why = t('Those days were already covered, so this payment was refunded.');
        return why + ' ' + t('Refunds can take 5 to 10 working days to show.');
    }
    // ?checkout=done: confirm at 0, 2, 5, 10, 20 and 40 s; "Still confirming" after a minute.
    function beginConfirming() {
        stopConfirming();
        confirming = { slow: false, timers: CONFIRM_AT_S.map((s) => setTimeout(() => checkOnce(false), s * 1000)) };
        confirming.timers.push(setTimeout(() => {
            if (!confirming) return;
            confirming.slow = true;
            paint();
        }, STILL_CONFIRMING_MS));
    }
    function stopConfirming() {
        if (!confirming) return;
        confirming.timers.forEach(clearTimeout);
        confirming = null;
    }
    // ?checkout=back: the payment left on Stripe's page is let go. Only a
    // payment really let go says "Nothing was charged" (PART2-SPEC D52):
    // paid after all, checkOnce says so; nothing pending ('none': a second
    // tab, or Back to a finished Stripe page), one quiet confirm shows what
    // became of the newest payment; a call that failed says so.
    async function cameBack() {
        busy = true;
        paint();
        const result = await checkout({ action: 'release' });
        busy = false;
        if (!result.ok) return setStatus(() => failureText(result), 'bad');
        if (result.data.status === 'paid') return checkOnce(true);
        if (result.data.status !== 'released') return checkOnce(false);
        return setStatus(() => t('Payment cancelled. Nothing was charged.'), '');
    }
    // Back on the page (from Stripe in another browser, the app switcher,
    // the Back button): one confirm while a payment is open or being
    // confirmed. This finishes the iPhone home-screen app's case.
    function comeBack() {
        if (document.visibilityState !== 'visible') return;
        if (opening && !busy) {
            opening = false;
            clearTimeout(openTimer);
            paint();
        }
        const sw = offer();
        if (!(confirming || startedHold || (sw && sw.pending))) return;
        if (Date.now() - lastCheck < RECHECK_MS) return;
        checkOnce(false);
    }

    // ---- cancelling a booked week -----------------------------------------
    async function cancelWeek(button) {
        const week = ((offer() && offer().weeks) || []).find((w) => String(Number(w.id)) === button.dataset.cancel);
        if (busy || !week) return;
        const control = focused();
        const back = money(week.amount_cents, week.currency);
        const sure = await ask(fill('Cancel your saved week from {from} to {to}? You get {price} back to your card.', {
            from: dayMonth(week.starts_on), to: dayMonth(week.ends_on), price: back,
        }));
        if (!sure || busy) return;
        busy = true;
        setStatus(null);
        paint();
        const result = await checkout({ action: 'cancel', payment_id: Number(week.id) });
        busy = false;
        setStatus(() => cancelText(result, week), result.ok ? 'ok' : 'bad');
        await load(true);
        reveal();
        giveFocusBack(control);
    }
    function ask(message) {
        const options = { title: t('Cancel saved week'), confirmLabel: t('Cancel week'), cancelLabel: t('Keep it'), danger: true };
        return window.BroteinUI ? window.BroteinUI.confirm(message, options) : Promise.resolve(window.confirm(message));
    }
    function cancelText(result, week) {
        if (result.ok) {
            const cents = Number(result.data.refunded_cents) > 0 ? result.data.refunded_cents : week.amount_cents;
            return fill('Cancelled. {price} is on its way back to your card. It can take 5 to 10 working days to show.', { price: money(cents, week.currency) });
        }
        if (result.code === 'started') return t("This week has already started, so it can't be cancelled.");
        if (result.offline) return t(OFFLINE);
        return t("We couldn't cancel it right now. Try again in a minute.");
    }

    // ---- start ------------------------------------------------------------
    // Stripe sends the member back with ?checkout=done or ?checkout=back
    // (through payment.html); it is read once and taken out of the address.
    function takeReturn() {
        const params = new URLSearchParams(location.search);
        const back = params.get('checkout');
        if (back === null) return null;
        params.delete('checkout');
        const query = params.toString();
        history.replaceState(history.state, '', location.pathname + (query ? '?' + query : '') + location.hash);
        return back === 'done' || back === 'back' ? back : null;
    }
    async function start() {
        const back = takeReturn();
        if (back === 'done' && db) beginConfirming();
        if (!db) {
            problem = 'failed';
            problemText = OFFLINE;
        }
        paint();   // "Confirming your payment" before anything else
        if (!db) return;
        const { data } = await db.auth.getSession().catch(() => ({ data: null }));
        if (!data || !data.session) return;   // gate.js sends signed-out visitors away
        if (back === 'back') await cameBack();
        if (!state && !(await load(false))) return;
        const sw = offer();
        if (!confirming && sw && sw.pending) checkOnce(false);
    }
    function pickDay() {
        pick = $('weekStart').value;
        paint();
    }
    // Focus that came from the keyboard, or a key pressed in the field, shows
    // the date field itself, so the part being typed can be seen (shop.html,
    // .is-typing); a tap or a click opens the calendar and keeps the
    // "Tue 24/11" face. A date input matches :focus-visible after a click
    // too, so the way focus came is read here.
    let byKeyboard = false;
    function typing(event) {
        const shown = event.type === 'keydown' || (event.type === 'focus' && byKeyboard);
        event.currentTarget.closest('.shop-start').classList.toggle('is-typing', shown);
    }
    // A mouse click on the date control opens the calendar (a tap already does).
    function openPicker(event) {
        const input = event.currentTarget;
        if (input.disabled || typeof input.showPicker !== 'function' || !matchMedia('(pointer: fine)').matches) return;
        try {
            input.showPicker();
        } catch (error) {
            // No picker from here (an old browser): typing the date still works.
        }
    }
    function retry() {
        if (!db) {
            location.reload();
            return;
        }
        problem = null;
        paint();
        load(false);
    }

    // The kit's icons in the static markup (the back arrow, the notes, the date face).
    function paintIcons() {
        $('shopBack').innerHTML = icon('caretLeft');
        document.querySelectorAll('[data-shop-icon]').forEach((el) => {
            if (!el.firstChild) el.innerHTML = icon(el.dataset.shopIcon);
        });
    }
    paintIcons();
    $('weekStart').addEventListener('input', pickDay);
    $('weekStart').addEventListener('change', pickDay);
    $('weekStart').addEventListener('click', openPicker);
    $('weekStart').addEventListener('focus', typing);
    $('weekStart').addEventListener('blur', typing);
    $('weekStart').addEventListener('keydown', typing);
    document.addEventListener('keydown', () => { byKeyboard = true; }, true);
    document.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
    $('weekBuy').addEventListener('click', buy);
    $('weekRelease').addEventListener('click', release);
    $('weekCheck').addEventListener('click', () => {
        const control = focused();
        checkOnce(true).then(() => giveFocusBack(control));
    });
    $('weekRetry').addEventListener('click', retry);
    $('bookings').addEventListener('click', (event) => {
        const button = event.target.closest('[data-cancel]');
        if (button) cancelWeek(button);
    });
    document.addEventListener('visibilitychange', comeBack);
    window.addEventListener('focus', comeBack);
    window.addEventListener('pageshow', (event) => { if (event.persisted) comeBack(); });
    // i18n.js swaps its words first, then the card is drawn again in the new
    // language; it loads deferred, so the card is drawn once more when it has.
    document.addEventListener('languagechange', () => setTimeout(paint, 0));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint, { once: true });
    start();
})();
