// The shop: streak savers and holidays, paid for in XP. Everything that
// matters happens in the database (shop_state, buy_streak_saver, buy_holiday,
// cancel_holiday in schema.sql): the balance is checked there and the
// streak reads the purchases from there, so this page only shows and asks.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    // The violet look (prototype) writes dates as DD/MM, as Home and Workout do.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    let state = null;
    let length = 7;

    function dayKey(date) {
        return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function parseDay(key) {
        return new Date(key + 'T00:00:00');
    }

    function addDays(key, n) {
        const date = parseDay(key);
        date.setDate(date.getDate() + n);
        return dayKey(date);
    }

    // "26/10".
    function dayMonth(key) {
        const date = parseDay(key);
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    function niceDay(key) {
        if (VIOLET) return dayMonth(key);
        return parseDay(key).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    }

    // "6 Oct to 12 Oct", in the reader's own date order.
    function range(from, to) {
        if (VIOLET) return dayMonth(from) + ' to ' + dayMonth(to);
        const short = (key) => parseDay(key).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
        return short(from) + ' to ' + short(to);
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function status(id, message, kind) {
        $(id).textContent = message || '';
        $(id).className = 'status' + (kind ? ' ' + kind : '');
    }

    // The database's own words when it refuses ("Not enough XP yet..."),
    // and a plain one when the shop is not set up at all yet.
    function problem(error) {
        if (error && (error.code === 'PGRST202' || /function .* does not exist|Could not find the function/i.test(error.message || ''))) {
            return 'The shop opens once the database update has been run.';
        }
        return (error && error.message) || 'Something went wrong. Try again.';
    }

    function call(name, args) {
        return db.rpc(name, Object.assign({ p_today: dayKey(new Date()) }, args || {}));
    }

    // ---- drawing ------------------------------------------------------------
    function render() {
        if (!state) return;
        const prices = state.prices || {};
        const balance = Number(state.balance) || 0;
        $('balance').textContent = balance.toLocaleString();

        // Savers
        const saverPrice = Number(prices.saver) || 0;
        const most = Number(prices.saver_max) || 2;
        const earned = Number(state.earned_savers) || 0;
        const bought = Number(state.bought_savers) || 0;
        const total = earned + bought;
        $('saverHeld').textContent = total
            ? `You have ${total} saver${total === 1 ? '' : 's'}` + (earned && bought ? `: ${earned} earned, ${bought} bought.` : '.') +
              (bought >= most ? ` That is as many as you can buy ahead.` : '')
            : 'You have no savers. Ten sessions in a row earn one for free.';
        if (bought < most && balance < saverPrice) $('saverHeld').textContent += ` You need ${saverPrice - balance} more XP.`;
        const saverBtn = $('buySaver');
        saverBtn.textContent = `Buy for ${saverPrice} XP`;
        saverBtn.disabled = bought >= most || balance < saverPrice;
        saverBtn.title = bought >= most ? `You can hold ${most} bought savers at a time`
            : balance < saverPrice ? `You need ${saverPrice - balance} more XP` : '';

        // Holiday
        document.querySelectorAll('[data-price]').forEach((el) => {
            el.textContent = `${Number((prices.holiday || {})[el.dataset.price]) || 0} XP`;
        });
        document.querySelectorAll('#holidayLength [data-days]').forEach((button) => {
            const on = Number(button.dataset.days) === length;
            button.classList.toggle('on', on);
            button.setAttribute('aria-checked', String(on));
        });
        const input = $('holidayStart');
        input.min = state.today;
        input.max = addDays(state.today, 60);
        if (!input.value || input.value < input.min || input.value > input.max) input.value = state.today;
        paintHoliday();

        // What is booked
        const bookings = (state.holidays || []).filter((h) => h.status !== 'past');
        $('bookings').innerHTML = bookings.map((h) => `
            <div class="booking">
                <div><b>${h.days} days, ${escapeHtml(range(h.starts_on, h.ends_on))}</b>
                    <p class="sub">${h.status === 'active' ? 'On holiday now' : 'Booked'}</p></div>
                ${h.status === 'upcoming' ? `<button type="button" class="btn quiet sm" data-cancel="${Number(h.id)}">Cancel</button>` : ''}
            </div>`).join('');
    }

    function paintHoliday() {
        if (!state) return;
        const price = Number((state.prices.holiday || {})[length]) || 0;
        const input = $('holidayStart');
        const start = input.value || state.today;
        $('holidayStartDisplay').textContent = VIOLET
            ? parseDay(start).toLocaleDateString(undefined, { weekday: 'long' }) + ' ' + dayMonth(start)
            : parseDay(start).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
        const end = addDays(start, length - 1);
        const balance = Number(state.balance) || 0;
        // A typed date can be outside what the picker allows.
        const outside = start < input.min || start > input.max;
        $('holidayRange').textContent = outside
            ? `Pick a day between ${niceDay(input.min)} and ${niceDay(input.max)}.`
            : `${length} days, ${range(start, end)}` + (balance < price ? `. You need ${price - balance} more XP.` : '');
        const btn = $('buyHoliday');
        btn.textContent = `Book for ${price} XP`;
        btn.disabled = balance < price || outside;
        btn.title = balance < price ? `You need ${price - balance} more XP` : '';
    }

    // ---- loading ------------------------------------------------------------
    async function load() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;
        const { data, error } = await call('shop_state');
        if (error || !data) {
            $('saverHeld').textContent = problem(error);
            $('holidayRange').textContent = '';
            return;
        }
        state = data;
        render();
    }

    // ---- buying -------------------------------------------------------------
    $('buySaver').addEventListener('click', async function () {
        const price = Number(state.prices.saver) || 0;
        const ok = await window.BroteinUI.confirm(`Spend ${price} XP on a streak saver? It covers the next missed training day, or yesterday's if you missed it.`, {
            title: 'Buy a streak saver', confirmLabel: `Buy for ${price} XP`
        });
        if (!ok) return;
        this.disabled = true;
        status('saverStatus', '');
        const { data, error } = await call('buy_streak_saver');
        if (error) {
            status('saverStatus', problem(error), 'bad');
            render();
            return;
        }
        state = data;
        render();
        status('saverStatus', 'Saver added. Your streak is covered for one missed day.', 'ok');
    });

    $('holidayLength').addEventListener('click', (event) => {
        const button = event.target.closest('[data-days]');
        if (!button) return;
        length = Number(button.dataset.days);
        render();
    });

    $('holidayStart').addEventListener('change', paintHoliday);

    $('buyHoliday').addEventListener('click', async function () {
        const price = Number(state.prices.holiday[length]) || 0;
        const start = $('holidayStart').value || state.today;
        if (start < $('holidayStart').min || start > $('holidayStart').max) { paintHoliday(); return; }
        // One that starts today has already started, so it cannot be undone.
        const undo = start === state.today ? 'It starts today, so it cannot be cancelled.' : 'You can cancel for the full price until it starts.';
        const ok = await window.BroteinUI.confirm(`Spend ${price} XP on ${length} days off, ${range(start, addDays(start, length - 1))}? ${undo}`, {
            title: 'Book a holiday', confirmLabel: `Book for ${price} XP`
        });
        if (!ok) return;
        this.disabled = true;
        status('holidayStatus', '');
        const { data, error } = await call('buy_holiday', { p_days: length, p_start: start });
        if (error) {
            status('holidayStatus', problem(error), 'bad');
            render();
            return;
        }
        state = data;
        render();
        status('holidayStatus', `Booked. Your streak waits for you from ${niceDay(start)}.`, 'ok');
    });

    $('bookings').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-cancel]');
        if (!button) return;
        const ok = await window.BroteinUI.confirm('Cancel this holiday? The XP goes back to you.', {
            title: 'Cancel holiday', confirmLabel: 'Cancel holiday', cancelLabel: 'Keep it', danger: true
        });
        if (!ok) return;
        button.disabled = true;
        const { data, error } = await call('cancel_holiday', { p_id: Number(button.dataset.cancel) });
        if (error) {
            // Most likely it started in the meantime; show the bookings as they are now.
            status('holidayStatus', problem(error), 'bad');
            button.disabled = false;
            load();
            return;
        }
        state = data;
        render();
        status('holidayStatus', 'Cancelled. The XP is back.', 'ok');
    });

    load();
})();
