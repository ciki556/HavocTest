// One conversation. conversation() returns the thread and marks their side
// read in the same call, and send_message() refuses anyone who is not a friend,
// so neither is decided in the browser.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const POLL_MS = 5000;

    const other = new URLSearchParams(location.search).get('u') || '';
    let lastId = 0;
    let polling = null;

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function initials(name) {
        const parts = String(name || '?').trim().split(/\s+/);
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    function timeLabel(value) {
        return new Date(value).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }

    function dayLabel(value) {
        const date = new Date(value);
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        if (date.toDateString() === today.toDateString()) return 'Today';
        if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
        return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    }

    function guest(message) {
        $('guestCard').style.display = '';
        $('body').style.display = 'none';
        if (message) $('guestCard').querySelector('p').textContent = message;
    }

    function renderHead(person) {
        const shown = escapeHtml(person.name || person.username);
        const handle = escapeHtml(person.username);
        // The header is also the way back to their profile.
        const link = `profile.html?u=${encodeURIComponent(person.username)}`;
        const face = person.avatar_url
            ? `<img class="avatar-sm" src="${escapeHtml(person.avatar_url)}" alt="" />`
            : `<span class="avatar-sm">${escapeHtml(initials(person.name || person.username))}</span>`;

        $('title').textContent = person.name || '@' + person.username;
        $('head').innerHTML =
            `<a class="p-avatar" href="${link}">${face}</a>
             <a class="who" href="${link}"><b>${shown}</b><span>@${handle}</span></a>`;
    }

    function renderThread(rows) {
        const atBottom = $('thread').scrollHeight - $('thread').scrollTop - $('thread').clientHeight < 60;

        let lastDay = '';
        $('thread').innerHTML = rows.map((row) => {
            const day = dayLabel(row.created_at);
            const divider = day === lastDay ? '' : `<span class="day-line">${day}</span>`;
            lastDay = day;
            return `${divider}<div class="bubble ${row.mine ? 'mine' : 'theirs'}">
                ${escapeHtml(row.body)}<span class="at">${timeLabel(row.created_at)}</span>
            </div>`;
        }).join('') || '<p class="muted small">No messages yet. Say something.</p>';

        if (rows.length) lastId = rows[rows.length - 1].id;
        if (atBottom) $('thread').scrollTop = $('thread').scrollHeight;
    }

    async function load() {
        const { data, error } = await db.rpc('conversation', { p_username: other, p_limit: 200 });
        if (error) {
            $('status').textContent = error.message;
            return;
        }
        const rows = data || [];
        // Only redraw when something actually arrived, so the view doesn't jump
        // under someone who has scrolled up to read.
        if (!rows.length || rows[rows.length - 1].id !== lastId) renderThread(rows);
    }

    $('composer').addEventListener('submit', async function (event) {
        event.preventDefault();
        const input = $('message');
        const body = input.value.trim();
        if (!body) return;

        input.value = '';
        $('status').textContent = '';
        const { error } = await db.rpc('send_message', { p_username: other, p_body: body });
        if (error) {
            $('status').textContent = error.message;
            input.value = body;
            return;
        }
        await load();
        $('thread').scrollTop = $('thread').scrollHeight;
    });

    async function start() {
        if (!db) return guest();
        if (!other) return guest('No one to talk to. Pick a friend first.');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return guest();

        // my_friends() is the only list that can confirm they are a friend, and
        // it gives us their name and picture at the same time.
        const { data: friends, error } = await db.rpc('my_friends');
        if (error) return guest(error.message);

        const person = (friends || []).find((f) => f.username.toLowerCase() === other.toLowerCase());
        if (!person) return guest('You can only message people you are friends with.');

        $('guestCard').style.display = 'none';
        $('body').style.display = '';
        renderHead(person);
        await load();
        $('thread').scrollTop = $('thread').scrollHeight;

        polling = setInterval(load, POLL_MS);
        document.addEventListener('visibilitychange', () => {
            clearInterval(polling);
            if (!document.hidden) {
                load();
                polling = setInterval(load, POLL_MS);
            }
        });
    }

    start();
})();
