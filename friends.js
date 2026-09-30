// Friends: search by username, requests both ways, and the list you can message.
// Every read and write goes through a security definer function, because RLS
// keeps one profile from reading another.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    let me = null;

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

    function avatar(person) {
        return person.avatar_url
            ? `<img class="avatar-sm" src="${escapeHtml(person.avatar_url)}" alt="" />`
            : `<span class="avatar-sm">${escapeHtml(initials(person.name, person.username))}</span>`;
    }

    function whenLabel(value) {
        if (!value) return '';
        const date = new Date(value);
        const today = new Date();
        const sameDay = date.toDateString() === today.toDateString();
        return sameDay
            ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
            : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }

    function row(person, actions, subtitle) {
        // The picture and the name both open that person's profile.
        const link = `profile.html?u=${encodeURIComponent(person.username)}`;
        return `<div class="person" data-username="${escapeHtml(person.username)}">
            <a class="p-avatar" href="${link}">${avatar(person)}</a>
            <a class="who" href="${link}">
                <b>${escapeHtml(person.name || person.username)}${person.level ? `<span class="level-chip">Level ${person.level}</span>` : ''}</b>
                <span>${subtitle || '@' + escapeHtml(person.username)}</span>
            </a>
            <span class="acts">${actions}</span>
        </div>`;
    }

    async function rpc(name, args) {
        const { data, error } = await db.rpc(name, args);
        if (error) {
            console.error(`${name} failed:`, error.message);
            return { error };
        }
        return { data };
    }

    // ---- search -----------------------------------------------------------
    const RELATION_ACTIONS = {
        none: (u) => `<button class="s-btn solid" data-act="add" data-u="${u}">Add friend</button>`,
        sent: () => `<button class="s-btn" disabled>Request sent</button>`,
        incoming: (u) => `<button class="s-btn solid" data-act="accept" data-u="${u}">Accept</button>`,
        friend: (u) => `<a class="s-btn" href="chat.html?u=${encodeURIComponent(u)}">Message</a>`
    };

    let searchTimer = null;

    async function runSearch(term) {
        if (!term.trim()) {
            $('results').innerHTML = '';
            $('searchNote').style.display = 'none';
            return;
        }

        const { data, error } = await rpc('search_profiles', { p_query: term.trim() });
        if (error) {
            // Say so rather than going quiet: a missing function or a blocked
            // call looks exactly like "nobody found" otherwise.
            $('results').innerHTML = '';
            $('searchNote').style.display = '';
            $('searchNote').textContent = `Search is not working: ${error.message}`;
            return;
        }

        const people = data || [];
        $('results').innerHTML = people
            .map((p) => row(p, RELATION_ACTIONS[p.relation](escapeHtml(p.username))))
            .join('');

        $('searchNote').style.display = people.length ? 'none' : '';
        $('searchNote').textContent = `Nobody found for "${term.trim()}".`;
    }

    $('q').addEventListener('input', function () {
        clearTimeout(searchTimer);
        const term = this.value;
        searchTimer = setTimeout(() => runSearch(term), 250);
    });

    // ---- requests and friends --------------------------------------------
    async function loadRequests() {
        const { data, error } = await rpc('my_friend_requests');
        if (error) return;

        const list = data || [];
        $('requestsCard').style.display = list.length ? '' : 'none';
        $('requests').innerHTML = list.map((p) => {
            const u = escapeHtml(p.username);
            const actions = p.direction === 'incoming'
                ? `<button class="s-btn solid" data-act="accept" data-u="${u}">Accept</button>
                   <button class="s-btn quiet" data-act="decline" data-u="${u}">Decline</button>`
                : `<button class="s-btn quiet" data-act="cancel" data-u="${u}">Cancel</button>`;
            const subtitle = p.direction === 'incoming' ? 'wants to be friends' : 'request sent';
            return row(p, actions, subtitle);
        }).join('');
    }

    async function loadFriends() {
        const { data, error } = await rpc('my_friends');
        if (error) return;

        const list = data || [];
        $('friendsEmpty').style.display = list.length ? 'none' : '';
        $('friends').innerHTML = list.map((p) => {
            const u = escapeHtml(p.username);
            const unread = p.unread > 0 ? `<span class="unread">${p.unread}</span>` : '';
            const actions = `${unread}
                <a class="s-btn solid" href="chat.html?u=${encodeURIComponent(p.username)}">Message</a>
                <button class="s-btn quiet" data-act="remove" data-u="${u}">Remove</button>`;
            const subtitle = p.last_message
                ? `${escapeHtml(p.last_message).slice(0, 60)} · ${whenLabel(p.last_at)}`
                : '@' + escapeHtml(p.username);
            return row(p, actions, subtitle);
        }).join('');
    }

    async function refresh() {
        await Promise.all([loadRequests(), loadFriends()]);
    }

    // ---- actions ----------------------------------------------------------
    document.addEventListener('click', async function (event) {
        const button = event.target.closest('[data-act]');
        if (!button) return;

        const username = button.dataset.u;
        button.disabled = true;

        if (button.dataset.act === 'add') await rpc('send_friend_request', { p_username: username });
        if (button.dataset.act === 'accept') await rpc('respond_friend_request', { p_username: username, p_accept: true });
        if (button.dataset.act === 'decline') await rpc('respond_friend_request', { p_username: username, p_accept: false });
        if (button.dataset.act === 'cancel' || button.dataset.act === 'remove') {
            await rpc('remove_friend', { p_username: username });
        }

        button.disabled = false;
        await refresh();
        if ($('q').value.trim()) await runSearch($('q').value);
    });

    // ---- start ------------------------------------------------------------
    async function start() {
        if (!db) return ($('guestCard').style.display = '');

        const { data: { session } } = await db.auth.getSession();
        if (!session) return ($('guestCard').style.display = '');
        me = session.user;

        const { data } = await db.from('profiles').select('username').eq('id', me.id).maybeSingle();
        $('yourHandle').textContent = data && data.username
            ? `People find you as @${data.username}.`
            : 'You have no username yet, so nobody can find you. Usernames are set when you register.';

        $('guestCard').style.display = 'none';
        $('body').style.display = '';
        await refresh();
    }

    start();
})();
