// Friends: the people you've added, a way to message each of them, and a
// small search for finding new ones. Requests waiting for you are handled on
// the Social page, beside the feed.
//
// Every read and write goes through a security definer function, because RLS
// keeps one profile from reading another.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    let searchTimer = null;
    let presenceByUsername = Object.create(null);

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function initials(name, username) {
        const source = String(name || username || '').trim();
        if (!source) return '?';
        const parts = source.split(/\s+/);
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    // The flame beside a name; streak.js fills the slot in.
    function tierBadge(username) {
        return window.BroteinStreak ? window.BroteinStreak.badge(username) : '';
    }

    function avatar(person) {
        const online = presenceByUsername[String(person.username).toLowerCase()];
        return '<a class="av' + (online ? ' online' : '') + '" data-avatar="' + escapeHtml(person.username) + '" data-presence="' + escapeHtml(person.username) + '" href="profile.html?u=' + encodeURIComponent(person.username) + '" tabindex="-1">' +
            escapeHtml(initials(person.name, person.username)) + '</a>';
    }

    async function refreshPresence() {
        const { data, error } = await db.rpc('friend_presence');
        if (error) return;
        presenceByUsername = Object.create(null);
        (data || []).forEach((person) => {
            presenceByUsername[String(person.username).toLowerCase()] = Boolean(person.online);
        });
        document.querySelectorAll('[data-presence]').forEach((element) => {
            element.classList.toggle('online', Boolean(presenceByUsername[element.dataset.presence.toLowerCase()]));
        });
    }

    // The chat lives on the Social page now; this opens it on this person.
    function chatHref(username) {
        return 'social.html#messages/' + encodeURIComponent(username);
    }

    // ---- your friends ---------------------------------------------------
    async function loadFriends() {
        const { data, error } = await db.rpc('my_friends');
        if (error) {
            $('friends').hidden = false;
            $('friends').innerHTML = '<p class="sub" style="padding:18px">Could not load your friends: ' + escapeHtml(error.message) + '</p>';
            return;
        }

        const list = data || [];
        $('friendCount').textContent = list.length ? list.length + ' friend' + (list.length === 1 ? '' : 's') : '';
        $('friendsEmpty').hidden = list.length > 0;
        $('friends').hidden = list.length === 0;

        $('friends').innerHTML = list.map((person) => {
            const u = escapeHtml(person.username);
            const unread = Number(person.unread) > 0 ? '<i class="unread" title="Unread messages">' + Number(person.unread) + '</i>' : '';
            const sub = '@' + u + (person.level ? ' &middot; Level ' + Number(person.level) : '');
            return '<div class="fr">' + avatar(person) +
                '<div class="fr-who"><a href="profile.html?u=' + encodeURIComponent(person.username) + '"><b>' +
                escapeHtml(person.name || person.username) + tierBadge(person.username) + '</b></a><span>' + sub + '</span></div>' +
                '<div class="fr-acts">' + unread +
                '<a class="btn accent sm" href="' + chatHref(person.username) + '">Message</a>' +
                '<button type="button" class="quiet" data-remove="' + u + '" data-name="' + escapeHtml(person.name || person.username) + '">Remove</button>' +
                '</div></div>';
        }).join('');
    }

    $('friends').addEventListener('click', async (event) => {
        const b = event.target.closest('[data-remove]');
        if (!b) return;
        if (!await window.BroteinUI.confirm('Remove ' + b.dataset.name + ' from your friends?', {
            title: 'Remove friend', confirmLabel: 'Remove', danger: true
        })) return;
        b.disabled = true;
        const { error } = await db.rpc('remove_friend', { p_username: b.dataset.remove });
        if (error) {
            b.disabled = false;
            window.alert('Could not remove them: ' + error.message);
            return;
        }
        loadFriends();
    });

    // ---- finding new people ----------------------------------------------
    const ACTIONS = {
        none: (u) => '<button type="button" class="btn quiet sm" data-add="' + u + '">Add</button>',
        sent: () => '<span class="tag">Sent</span>',
        incoming: (u) => '<button type="button" class="btn accent sm" data-accept="' + u + '">Accept</button>',
        friend: (u) => '<a class="btn quiet sm" href="' + chatHref(u) + '">Message</a>'
    };

    function closeResults() {
        $('results').hidden = true;
    }

    async function runSearch(term) {
        const query = term.trim();
        if (!query) return closeResults();

        const { data, error } = await db.rpc('search_profiles', { p_query: query });
        $('results').hidden = false;
        if (error) {
            $('results').innerHTML = '<p class="sub">Search isn&rsquo;t working: ' + escapeHtml(error.message) + '</p>';
            return;
        }

        const people = (data || []).slice(0, 6);
        $('results').innerHTML = people.length
            ? people.map((p) => {
                const u = escapeHtml(p.username);
                return '<div class="res">' + avatar(p) +
                    '<div class="fr-who"><a href="profile.html?u=' + encodeURIComponent(p.username) + '"><b>' +
                    escapeHtml(p.name || p.username) + tierBadge(p.username) + '</b></a><span>@' + u + '</span></div>' +
                    (ACTIONS[p.relation] || ACTIONS.none)(u) + '</div>';
            }).join('')
            : '<p class="sub">Nobody goes by &ldquo;' + escapeHtml(query) + '&rdquo;.</p>';
    }

    $('search').addEventListener('input', function () {
        clearTimeout(searchTimer);
        const term = this.value;
        searchTimer = setTimeout(() => runSearch(term), 250);
    });

    $('search').addEventListener('focus', function () {
        if (this.value.trim()) runSearch(this.value);
    });

    $('search').addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            event.target.value = '';
            closeResults();
        }
    });

    document.addEventListener('click', (event) => {
        if (!event.target.closest('.finder')) closeResults();
    });

    $('results').addEventListener('click', async (event) => {
        const add = event.target.closest('[data-add]');
        const accept = event.target.closest('[data-accept]');
        if (!add && !accept) return;
        const b = add || accept;
        b.disabled = true;
        if (add) await db.rpc('send_friend_request', { p_username: add.dataset.add });
        if (accept) await db.rpc('respond_friend_request', { p_username: accept.dataset.accept, p_accept: true });
        await runSearch($('search').value);
        if (accept) loadFriends();
    });

    // ---- start ----------------------------------------------------------
    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) {
            $('guestCard').hidden = false;
            $('body').hidden = true;
            $('finder').hidden = true;
            return;
        }

        const { data } = await db.from('profiles').select('username').eq('id', session.user.id).maybeSingle();
        $('yourHandle').innerHTML = data && data.username
            ? 'People find you as <b>@' + escapeHtml(data.username) + '</b>'
            : 'You have no username yet, so nobody can find you.';

        await loadFriends();
        await refreshPresence();
        setInterval(refreshPresence, 10000);
    }

    start();
})();
