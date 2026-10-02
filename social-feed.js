// The feed of what your friends have been up to, and your messages beside
// it. Used by social.html (feed and messages as two views) and by the hub
// (both at once, in two cards). Everything goes through security definer functions,
// because RLS keeps one person out of another's rows:
//   friend_feed()          what friends did lately
//   post_feed()            what people wrote, for your friends or everyone
//   my_friend_requests()   requests to and from you
//   my_friends()           friends, with the last message and unread count
//   conversation()         one thread, which also marks it read
//   send_message()         refuses anyone who is not a friend
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const POLL_MS = 5000;
    let friends = [];
    let me = null;          // your own profile row: name, username, avatar
    let scope = 'friends';  // whose posts the feed shows: 'friends' or 'all'
    const SCOPE_KEY = 'brotein-feed-scope';
    let openWith = '';
    let lastMessageId = 0;
    let polling = null;
    let searchTimer = null;

    // social.html switches between a feed view and a messages view; the hub
    // shows both at once and has none of the view furniture.
    const onSocialPage = Boolean($('viewFeed'));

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
        // data-avatar: avatars.js draws this person's face in; the initials
        // show until it has, or if it never loads.
        return '<a class="av" data-avatar="' + escapeHtml(person.username) + '" href="profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(initials(person.name, person.username)) + '</a>';
    }

    function profileLink(person) {
        return '<a class="who-link" href="profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(person.name || person.username) + '</a>';
    }

    function ago(value) {
        const seconds = Math.round((Date.now() - new Date(value)) / 1000);
        if (seconds < 60) return 'just now';
        const minutes = Math.round(seconds / 60);
        if (minutes < 60) return minutes + ' minute' + (minutes === 1 ? '' : 's') + ' ago';
        const hours = Math.round(minutes / 60);
        if (hours < 24) return hours + ' hour' + (hours === 1 ? '' : 's') + ' ago';
        const days = Math.round(hours / 24);
        if (days === 1) return 'yesterday';
        if (days < 7) return days + ' days ago';
        return new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    }

    const GOALS = { loss: 'fat loss', maintain: 'maintenance', gain: 'weight gain', muscle: 'muscle gain' };

    // One line of the feed, in words.
    function describe(event) {
        switch (event.kind) {
            case 'workout': {
                const day = new Date(event.detail + 'T12:00:00');
                const now = new Date();
                // Local date, not UTC, or "today" slips a day either side of midnight.
                const todayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
                const isToday = event.detail === todayKey;
                return isToday ? 'ticked off today&rsquo;s workout'
                    : 'ticked off ' + day.toLocaleDateString(undefined, { weekday: 'long' }) + '&rsquo;s workout';
            }
            case 'achievement': {
                const list = (window.BroteinXP && window.BroteinXP.ACHIEVEMENTS) || [];
                const found = list.find((a) => a.key === event.detail);
                return 'earned <b>' + escapeHtml(found ? found.title : event.detail.replace(/_/g, ' ')) + '</b>';
            }
            case 'workout_plan': return 'built a workout plan for ' + escapeHtml(GOALS[event.detail] || event.detail);
            case 'food_plan': return 'built a food plan for ' + escapeHtml(GOALS[event.detail] || event.detail);
            case 'rating': {
                const n = Number(event.detail) || 0;
                return 'rated a gym ' + n + ' star' + (n === 1 ? '' : 's');
            }
            default: return 'did something';
        }
    }

    // ---- the two views --------------------------------------------------
    function show(view, username) {
        if (!onSocialPage) {
            if (view === 'messages') openThread(username || openWith || (friends[0] && friends[0].username) || '');
            return;
        }
        document.querySelectorAll('[data-view]').forEach((b) => {
            const on = b.dataset.view === view;
            b.classList.toggle('on', on);
            b.setAttribute('aria-current', on ? 'page' : 'false');
        });
        $('viewFeed').hidden = view !== 'feed';
        $('viewMessages').hidden = view !== 'messages';

        clearInterval(polling);
        if (view === 'messages') {
            const pick = username || openWith || (friends[0] && friends[0].username) || '';
            openThread(pick);
        }
        history.replaceState(null, '', view === 'messages' && openWith ? '#messages/' + encodeURIComponent(openWith) : '#' + view);
    }

    $('socialRail')?.addEventListener('click', (event) => {
        const b = event.target.closest('[data-view]');
        if (b) show(b.dataset.view);
    });

    // ---- feed -----------------------------------------------------------
    function setScope(value, remember) {
        scope = value === 'all' ? 'all' : 'friends';
        document.querySelectorAll('#feedScope [data-scope]').forEach((b) => b.classList.toggle('on', b.dataset.scope === scope));
        if (remember) { try { localStorage.setItem(SCOPE_KEY, scope); } catch (e) {} }
    }

    $('feedScope')?.addEventListener('click', (event) => {
        const b = event.target.closest('[data-scope]');
        if (!b) return;
        setScope(b.dataset.scope, true);
        loadFeed();
    });

    function postHtml(post) {
        const u = escapeHtml(post.username);
        const isFriend = friends.some((f) => f.username === post.username);
        const action = post.mine
            ? '<button type="button" class="del" data-del="' + post.id + '">Delete</button>'
            : (isFriend ? '<button type="button" class="btn quiet xs post-msg" data-message="' + u + '">Message</button>' : '');
        return '<article class="post" data-post="' + post.id + '">' + avatar(post) +
            '<div><div class="who">' + profileLink(post) + ' <span class="handle">@' + u + '</span></div>' +
            '<p class="body">' + escapeHtml(post.body) + '</p>' +
            '<div class="post-foot"><span class="when">' + escapeHtml(ago(post.created_at)) + '</span>' + action + '</div></div></article>';
    }

    function eventHtml(event) {
        return '<article class="post">' + avatar(event) +
            '<div><p>' + profileLink(event) + ' ' + describe(event) + '</p>' +
            '<div class="post-foot"><span class="when">' + escapeHtml(ago(event.happened_at)) + '</span>' +
            '<button type="button" class="btn quiet xs post-msg" data-message="' + escapeHtml(event.username) + '">Message</button></div></div></article>';
    }

    // Posts people wrote and the things friends did, newest first.
    async function loadFeed() {
        const [events, posts] = await Promise.all([
            db.rpc('friend_feed', { p_limit: 40 }),
            db.rpc('post_feed', { p_scope: scope, p_limit: 40 })
        ]);
        if (events.error) console.error('friend_feed failed:', events.error.message);
        if (posts.error) console.error('post_feed failed:', posts.error.message);
        if (events.error && posts.error) {
            $('feedList').innerHTML = '<div class="empty-card"><b>The feed is not set up yet.</b>' +
                '<p>It needs the latest database update. Requests, search and messages still work.</p></div>';
            return;
        }

        const rows = (posts.data || []).map((p) => ({ post: p, at: p.created_at }))
            .concat((events.data || []).map((e) => ({ event: e, at: e.happened_at })))
            .sort((a, b) => new Date(b.at) - new Date(a.at));

        if (!rows.length) {
            $('feedList').innerHTML = scope === 'all'
                ? '<div class="empty-card"><b>Nobody has posted yet.</b><p>Be the first. Write something above.</p></div>'
                : (friends.length
                    ? '<div class="empty-card"><b>Quiet for now.</b><p>Write something above, or switch to Everyone to see what the rest of Brotein is saying.</p></div>'
                    : '<div class="empty-card"><b>No friends yet.</b><p>Find people by their username, or switch to Everyone to see what the rest of Brotein is saying.</p></div>');
            return;
        }

        $('feedList').innerHTML = rows.map((row) => row.post ? postHtml(row.post) : eventHtml(row.event)).join('');
    }

    // ---- writing a post -------------------------------------------------
    const postForm = $('postForm');
    const postText = $('postText');

    function grow() {
        postText.style.height = 'auto';
        postText.style.height = Math.max(48, postText.scrollHeight) + 'px';
    }

    function countDown() {
        const left = 500 - postText.value.length;
        $('postCount').textContent = left;
        $('postBtn').disabled = postText.value.trim().length === 0;
    }

    function postStatus(message, kind) {
        $('postStatus').textContent = message || '';
        $('postStatus').className = 'status' + (kind ? ' ' + kind : '');
    }

    if (postForm) {
        postText.addEventListener('input', () => { grow(); countDown(); });
        // Enter posts; Shift+Enter makes a new line.
        postText.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                postForm.requestSubmit();
            }
        });
        postForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const body = postText.value.trim();
            if (!body) return;
            $('postBtn').disabled = true;
            postStatus('');
            const { error } = await db.from('posts').insert({ body });
            if (error) {
                $('postBtn').disabled = false;
                postStatus(error.code === '42P01' || error.code === 'PGRST205'
                    ? 'Posting needs the latest database update (supabase/schema.sql).'
                    : error.message, 'bad');
                return;
            }
            postText.value = '';
            grow();
            countDown();
            loadFeed();
        });
        countDown();
    }

    // Your own posts can be taken down.
    document.addEventListener('click', async (event) => {
        const b = event.target.closest('[data-del]');
        if (!b) return;
        if (!window.confirm('Delete this post?')) return;
        b.disabled = true;
        const { error } = await db.from('posts').delete().eq('id', b.dataset.del);
        if (error) {
            b.disabled = false;
            window.alert('Could not delete it: ' + error.message);
            return;
        }
        loadFeed();
    });

    // ---- requests -------------------------------------------------------
    async function loadRequests() {
        const { data, error } = await db.rpc('my_friend_requests');
        if (error) return;
        const incoming = (data || []).filter((r) => r.direction === 'incoming');
        $('requestsCard').hidden = !incoming.length;
        $('requestsTitle').textContent = incoming.length === 1 ? 'Friend request' : incoming.length + ' friend requests';
        $('requests').innerHTML = incoming.map((person) => {
            const u = escapeHtml(person.username);
            return '<div class="req">' + avatar(person) +
                '<div class="req-who">' + profileLink(person) + '<span>@' + u + '</span></div>' +
                '<div class="row" style="gap:6px"><button class="btn accent xs" data-act="accept" data-u="' + u + '">Accept</button>' +
                '<button class="btn quiet xs" data-act="decline" data-u="' + u + '">Decline</button></div></div>';
        }).join('');
    }

    // ---- search ---------------------------------------------------------
    async function runSearch(term) {
        if (!$('results')) return;
        if (!term.trim()) {
            $('results').innerHTML = '';
            return;
        }
        const { data, error } = await db.rpc('search_profiles', { p_query: term.trim() });
        if (error) {
            $('results').innerHTML = '<p class="sub" style="margin:10px 0 0">Search isn&rsquo;t working: ' + escapeHtml(error.message) + '</p>';
            return;
        }
        const people = (data || []).slice(0, 6);
        const action = {
            none: (u) => '<button class="btn quiet xs" data-act="add" data-u="' + u + '">Add</button>',
            sent: () => '<span class="tag">Sent</span>',
            incoming: (u) => '<button class="btn accent xs" data-act="accept" data-u="' + u + '">Accept</button>',
            friend: (u) => '<button class="btn quiet xs" data-message="' + u + '">Message</button>'
        };
        $('results').innerHTML = people.length
            ? people.map((p) => {
                const u = escapeHtml(p.username);
                return '<div class="req">' + avatar(p) + '<div class="req-who">' + profileLink(p) + '<span>@' + u + '</span></div>' +
                    (action[p.relation] || action.none)(u) + '</div>';
            }).join('')
            : '<p class="sub" style="margin:10px 0 0">Nobody found for &ldquo;' + escapeHtml(term.trim()) + '&rdquo;.</p>';
    }

    $('search')?.addEventListener('input', function () {
        clearTimeout(searchTimer);
        const term = this.value;
        searchTimer = setTimeout(() => runSearch(term), 250);
    });

    // Accept, decline, add: only dismiss requests after the server confirms.
    document.addEventListener('click', async (event) => {
        const msg = event.target.closest('[data-message]');
        if (msg) {
            show('messages', msg.dataset.message);
            return;
        }
        const b = event.target.closest('[data-act]');
        if (!b) return;
        const u = b.dataset.u;
        const action = b.dataset.act;
        if (action === 'decline' && !window.confirm('Decline the friend request from @' + u + '?')) return;

        b.disabled = true;
        let result;
        try {
            if (action === 'add') result = await db.rpc('send_friend_request', { p_username: u });
            if (action === 'accept') result = await db.rpc('respond_friend_request', { p_username: u, p_accept: true });
            if (action === 'decline') result = await db.rpc('respond_friend_request', { p_username: u, p_accept: false });
        } catch (error) {
            b.disabled = false;
            window.alert('Could not update the friend request: ' + error.message);
            return;
        }
        if (result?.error) {
            b.disabled = false;
            window.alert('Could not update the friend request: ' + result.error.message);
            return;
        }

        if (action === 'accept' || action === 'decline') {
            const requestRow = b.closest('.req');
            requestRow?.classList.add('is-closing');
            const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            await new Promise((resolve) => setTimeout(resolve, reducedMotion ? 0 : 240));
        }

        const [, refreshedFriends] = await Promise.all([loadRequests(), loadFriends()]);
        if (action === 'accept' && (!refreshedFriends || !refreshedFriends.some((friend) => friend.username.toLowerCase() === u.toLowerCase()))) {
            window.alert('The request was accepted, but Brotein could not confirm the friendship in your friends list. Refresh the page and check again.');
        }
        if ($('search') && $('search').value.trim()) await runSearch($('search').value);
        if (action === 'accept') loadFeed();
    });

    // ---- messages -------------------------------------------------------
    async function loadFriends() {
        const { data, error } = await db.rpc('my_friends');
        if (error) return null;
        friends = data || [];

        const unread = friends.reduce((sum, f) => sum + (Number(f.unread) || 0), 0);
        $('unreadBadge').textContent = unread;
        $('unreadBadge').hidden = !unread;

        // The home page's row of faces: tap one to open the chat.
        if ($('friendsRow')) {
            $('friendsRow').innerHTML = friends.map((f) => {
                const u = escapeHtml(f.username);
                return '<button type="button" class="fr' + (Number(f.unread) > 0 ? ' has-new' : '') + '" data-open="' + u + '" title="Message ' + u + '">' +
                    '<span class="av" data-avatar="' + u + '">' + escapeHtml(initials(f.name, f.username)) + '</span>' +
                    '<b>' + escapeHtml((f.name || f.username).split(' ')[0]) + '</b></button>';
            }).join('') + '<a class="fr add" href="friends.html" title="Find people"><span class="av">+</span><b>Add</b></a>';
        }

        $('threadList').innerHTML = friends.length
            ? friends.map((f) => {
                const u = escapeHtml(f.username);
                return '<button type="button" class="ci ' + (f.username === openWith ? 'on' : '') + '" data-open="' + u + '">' +
                    '<span class="av" data-avatar="' + u + '">' + escapeHtml(initials(f.name, f.username)) + '</span>' +
                    '<div><b>' + escapeHtml(f.name || f.username) + '</b><span>' +
                    (f.last_message ? escapeHtml(f.last_message).slice(0, 60) : '@' + u) + '</span></div>' +
                    (Number(f.unread) > 0 ? '<i>' + Number(f.unread) + '</i>' : '') + '</button>';
            }).join('')
            : '<p class="sub" style="padding:10px">No friends yet. Find people on the Feed.</p>';
            return friends;
    }

    [$('threadList'), $('friendsRow')].forEach((list) => list?.addEventListener('click', (event) => {
        const b = event.target.closest('[data-open]');
        if (b) openThread(b.dataset.open);
    }));

    function dayLabel(value) {
        const date = new Date(value);
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        if (date.toDateString() === today.toDateString()) return 'Today';
        if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
        return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    }

    async function loadThread() {
        if (!openWith) return;
        const { data, error } = await db.rpc('conversation', { p_username: openWith, p_limit: 200 });
        if (error) {
            $('chatStatus').textContent = error.message;
            return;
        }
        const rows = data || [];
        if (rows.length && rows[rows.length - 1].id === lastMessageId) return;

        const box = $('messageList');
        const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
        let lastDay = '';
        box.innerHTML = rows.map((row) => {
            const day = dayLabel(row.created_at);
            const divider = day === lastDay ? '' : '<span class="day-line">' + day + '</span>';
            lastDay = day;
            return divider + '<div class="b ' + (row.mine ? 'me' : 'them') + '">' + escapeHtml(row.body) +
                '<span class="t">' + new Date(row.created_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) + '</span></div>';
        }).join('') || '<p class="sub" style="margin:auto">No messages yet. Say something.</p>';

        lastMessageId = rows.length ? rows[rows.length - 1].id : 0;
        if (atBottom || rows.length <= 1) box.scrollTop = box.scrollHeight;
    }

    async function openThread(username) {
        clearInterval(polling);
        const person = friends.find((f) => f.username.toLowerCase() === String(username).toLowerCase());
        openWith = person ? person.username : '';
        lastMessageId = 0;
        $('chatStatus').textContent = '';

        if (!person) {
            $('head').innerHTML = '';
            $('messageList').innerHTML = '<p class="sub" style="margin:auto">' +
                (friends.length ? 'Pick someone on the left.' : 'Add a friend to start a conversation.') + '</p>';
            $('composer').hidden = true;
            return;
        }

        $('composer').hidden = false;
        $('head').innerHTML = avatar(person) + '<div>' + profileLink(person) +
            '<span class="sub" style="display:block;margin:2px 0 0">@' + escapeHtml(person.username) +
            (person.level ? ', level ' + Number(person.level) : '') + '</span></div>';
        if (onSocialPage) history.replaceState(null, '', '#messages/' + encodeURIComponent(openWith));

        await loadThread();
        // Opening it marks it read, so the badges follow.
        await loadFriends();
        polling = setInterval(loadThread, POLL_MS);
    }

    $('composer').addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = $('text');
        const body = input.value.trim();
        if (!body || !openWith) return;
        input.value = '';
        $('chatStatus').textContent = '';
        const { error } = await db.rpc('send_message', { p_username: openWith, p_body: body });
        if (error) {
            $('chatStatus').textContent = error.message;
            input.value = body;
            return;
        }
        await loadThread();
        loadFriends();
    });

    document.addEventListener('visibilitychange', () => {
        clearInterval(polling);
        if (!document.hidden && (!onSocialPage || !$('viewMessages').hidden) && openWith) {
            loadThread();
            polling = setInterval(loadThread, POLL_MS);
        }
    });

    // ---- start ----------------------------------------------------------
    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) {
            if ($('guestCard')) $('guestCard').hidden = false;
            if ($('socialBody')) $('socialBody').hidden = true;
            return;
        }

        const mine = await db.from('profiles').select('name, username').eq('id', session.user.id).maybeSingle();
        me = mine.data || {};
        if ($('composeAvatar')) {
            $('composeAvatar').textContent = initials(me.name, me.username);
            $('composeAvatar').dataset.avatar = me.username || session.user.id;
        }

        await Promise.all([loadFriends(), loadRequests()]);
        // Your friends' posts when you have friends, everyone's when you don't,
        // unless you picked one yourself.
        let saved = '';
        try { saved = localStorage.getItem(SCOPE_KEY) || ''; } catch (e) {}
        setScope(saved || (friends.length ? 'friends' : 'all'), false);
        loadFeed();

        if (!onSocialPage) {
            // The hub: open the chat with something waiting in it, else the first one.
            const waiting = friends.find((f) => Number(f.unread) > 0) || friends[0];
            openThread(waiting ? waiting.username : '');
            return;
        }

        const hash = decodeURIComponent(location.hash.slice(1));
        if (hash.startsWith('messages')) show('messages', hash.split('/')[1] || '');
        else show('feed');
    }

    start();
})();
