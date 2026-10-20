// The feed, messaging and notification features shared by social.html and
// the home hub. Everything goes through security definer functions,
// because RLS keeps one person out of another's rows:
//   friend_feed()          what friends did lately
//   post_feed()            what people wrote, for your friends or everyone
//   my_friend_requests()   requests to and from you
//   my_friends()           friends, with last-message receipts and unread count
//   conversation()         one selected thread, which also marks it read
//   send_message()         refuses anyone who is not a friend
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);

    const FEED_LIMIT = 10;
    const POST_CHARACTER_LIMIT = 500;
    const POST_LIMIT_NOTICE = 'Your post exceeds the 500-character limit.';
    const POLL_MS = 5000;
    const MESSAGE_NOTIFY_POLL_MS = 10000;
    // The hub only shows online dots and badges: one quiet tick lets the
    // phone's radio rest between checks.
    const HUB_POLL_MS = 30000;
    let messageNotificationPollInFlight = false;
    let notificationPollInFlight = false;
    let friends = [];
    let warnedMissingFriendReceipts = false;
    let me = null;          // your own profile row: name, username, avatar
    let scope = 'friends';  // whose posts the feed shows: 'friends' or 'all'
    const SCOPE_KEY = 'brotein-feed-scope';
    const DEFAULT_SCOPE_KEY = 'brotein-feed-default';  // the scope worked out last visit
    let feedSeq = 0;
    let openWith = '';
    let lastMessageId = 0;
    let lastReceiptAt = null;
    let lastTypingRendered = null;
    let presenceByUsername = Object.create(null);
    let polling = null;
    let searchTimer = null;
    let typingTimer = null;
    let typingUntil = 0;
    let lastTypingSentAt = 0;
    // Messages you sent that the thread hasn't shown back yet. Each is drawn
    // faded at the end of the chat until the server's copy takes its place.
    let pendingSends = [];
    let pendingSendCount = 0;
    // The words of a send that failed after you moved to another chat, kept
    // for their own chat instead of landing in the box of the one you're in.
    let unsentText = Object.create(null);
    // loadThread: the request on its way, one more queued behind it, and a
    // count of all of them, to tell which answers must hold a sent message.
    let threadLoad = null;
    let threadLoadNext = null;
    let threadLoadCount = 0;
    // A request the phone slept on can hang for good, and every later one
    // waits behind it, so after this long it counts as a connection failure.
    const THREAD_STALL_MS = 30000;

    // social.html is the full messages page; the hub shows the feed.
    const onSocialPage = Boolean($('viewMessages'));
    // Waiting friend requests: counted on the Chats link with the unread messages.
    let pendingRequests = 0;
    let requestsKnown = false;  // until then the count would leave out requests

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function parseChatBody(body) {
        const gifIds = [];
        const text = String(body ?? '').replace(/\[giphy:([A-Za-z0-9_-]{1,80})\]/g, (marker, id) => {
            gifIds.push(id);
            return '';
        }).trim();
        return { text, gifIds };
    }

    function giphyPreviewUrl(id) {
        return 'https://media.giphy.com/media/' + encodeURIComponent(id) + '/giphy.webp';
    }

    function chatBodyHtml(body) {
        const parsed = parseChatBody(body);
        return (parsed.text ? escapeHtml(parsed.text) : '') + parsed.gifIds.map((id) =>
            '<img class="chat-gif" src="' + giphyPreviewUrl(id) + '" alt="GIF shared in chat" loading="lazy">'
        ).join('');
    }

    function chatMessagePreview(body) {
        const parsed = parseChatBody(body);
        return parsed.text ? parsed.text.slice(0, 60) : parsed.gifIds.length ? 'GIF' : '';
    }

    function normalizedUsername(value) {
        return String(value || '').trim().toLowerCase();
    }

    function initials(name, username) {
        const source = String(name || username || '').trim();
        if (!source) return '?';
        const parts = source.split(/\s+/);
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    function avatar(person) {
        // data-avatar: avatars.js draws this person's face in (or their
        // photo, data-avatar-url); the initials show until it has, or if it
        // never loads.
        return '<span class="presence-avatar" data-presence="' + escapeHtml(person.username) + '">' +
            '<a class="av" data-avatar="' + escapeHtml(person.username) + '" data-avatar-url="' + escapeHtml(person.avatar_url || '') + '" href="profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(initials(person.name, person.username)) + '</a></span>';
    }

    function profileLink(person) {
        return '<a class="who-link" href="profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(person.name || person.username) + '</a>' + tierBadge(person.username);
    }

    // The flame beside a name: an empty slot that streak.js fills in for
    // whoever it names, the same way avatars.js fills in faces.
    function tierBadge(username) {
        return window.BroteinStreak ? window.BroteinStreak.badge(username) : '';
    }

    function ago(value) {
        const seconds = Math.max(0, Math.floor((Date.now() - new Date(value)) / 1000));
        if (seconds < 60) return 'now';
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return minutes + 'm';
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return hours + 'h';
        const days = Math.floor(hours / 24);
        if (days < 7) return days + 'd';
        const weeks = Math.floor(days / 7);
        if (weeks < 5) return weeks + 'w';
        const months = Math.floor(days / 30);
        if (months < 12) return months + 'mo';
        return Math.floor(days / 365) + 'y';
    }

    const GOALS = { loss: 'fat loss', maintain: 'maintenance', gain: 'weight gain', muscle: 'muscle gain', strength: 'strength', health: 'general fitness' };

    function goalName(detail) {
        const goal = GOALS[detail] || String(detail || '').replace(/_/g, ' ');
        return goal.charAt(0).toUpperCase() + goal.slice(1);
    }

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
                return 'Just made an Achievement: <b>' + escapeHtml(found ? found.title : event.detail.replace(/_/g, ' ')) + '</b>';
            }
            // 'custom' is a plan they picked themselves in the workout builder.
            case 'workout_plan': return event.detail === 'custom'
                ? 'Just created their own <b>custom workout plan</b>'
                : 'Just created a new workout plan for <b>' + escapeHtml(goalName(event.detail)) + '</b>';
            case 'food_plan': {
                return 'Just created a food plan for <b>' + escapeHtml(goalName(event.detail)) + '</b>';
            }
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
            if (view === 'messages') openThread(username || openWith || '');
            return;
        }
        $('viewFeed').hidden = view !== 'feed';
        $('viewMessages').hidden = view !== 'messages';
        if ($('viewPeople')) $('viewPeople').hidden = view !== 'people';
        // The big Chats title goes with the chat list.
        if ($('chatsHello')) $('chatsHello').hidden = view !== 'messages';
        if (view !== 'messages') {
            $('main').classList.remove('is-chat-open');
            $('viewMessages').classList.remove('has-thread');
        }
        if (view === 'people') renderPeople();

        clearInterval(polling);
        if (view === 'messages') {
            const pick = username || openWith || '';
            openThread(pick);
        }
        history.replaceState(null, '', view === 'messages' && openWith ? '#messages/' + encodeURIComponent(openWith) : '#' + view);
    }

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
        const id = escapeHtml(post.id);
        const rawBody = String(post.body || '');
        const gifMatch = rawBody.match(/\n*\[giphy:([A-Za-z0-9_-]{1,80})\]\s*$/);
        const bodyText = gifMatch ? rawBody.slice(0, gifMatch.index).trimEnd() : rawBody;
        // The animated WebP of the same GIF, about half the bytes of the
        // original. The feed swaps in the .gif if it fails.
        const gifHtml = gifMatch
            ? '<img class="post-gif" src="https://media.giphy.com/media/' + encodeURIComponent(gifMatch[1]) + '/giphy.webp" alt="GIF shared by ' + u + '" loading="lazy" decoding="async">'
            : '';
        const liked = Boolean(post.liked_by_me);
        const reported = Boolean(post.reported_by_me);
        const action = post.mine
            ? '<button type="button" class="post-delete" data-del="' + post.id + '" aria-label="Delete post" title="Delete post"><i class="ph ph-x" aria-hidden="true"></i></button>'
            : '';
        return '<article class="post" data-post="' + post.id + '">' + action + avatar(post) +
            '<div><div class="who">' + profileLink(post) +
            '<time class="post-time">' + escapeHtml(ago(post.created_at)) + '</time></div>' +
            (bodyText ? '<p class="body">' + escapeHtml(bodyText) + '</p>' : '') + gifHtml +
            '<div class="post-foot"><div class="post-actions">' +
            '<button type="button" class="post-action like-action' + (liked ? ' is-liked' : '') + '" data-like="' + id + '" aria-pressed="' + liked + '" aria-label="' + (liked ? 'Liked' : 'Like') + '" title="' + (liked ? 'Liked' : 'Like') + '">' +
            '<i class="ph ph-heart" aria-hidden="true"></i><span data-like-count>' + (Number(post.like_count) || 0) + '</span></button>' +
            '<button type="button" class="post-action reply-action" data-replies="' + id + '" aria-expanded="false" aria-label="Replies" title="Replies"><i class="ph ph-chat-circle" aria-hidden="true"></i><span data-reply-count>' + (Number(post.reply_count) || 0) + '</span></button>' +
            (post.mine ? '' : '<button type="button" class="post-action report-action' + (reported ? ' is-reported' : '') + '" data-report="' + id + '" aria-label="' + (reported ? 'Post reported' : 'Report post') + '" title="' + (reported ? 'Post reported' : 'Report post') + '"' + (reported ? ' disabled' : '') + '><i class="ph ph-flag" aria-hidden="true"></i></button>') +
            '</div></div>' +
            '<div class="post-replies" data-reply-panel hidden><div class="post-reply-list" data-reply-list></div>' +
            '<form class="reply-composer" data-reply-form data-post-id="' + id + '"><label class="hide" for="reply-' + id + '">Write a reply</label>' +
            '<input class="inp" id="reply-' + id + '" type="text" maxlength="500" placeholder="Write a reply" required />' +
            '<button class="btn accent" type="submit" aria-label="Send reply" title="Send reply"><i class="ph ph-paper-plane-right" aria-hidden="true"></i></button></form>' +
            '<p class="status" data-reply-status aria-live="polite"></p></div></div></article>';
    }

    function eventHtml(event) {
        const isAchievement = event.kind === 'achievement';
        const isWorkoutPlan = event.kind === 'workout_plan';
        const isFoodPlan = event.kind === 'food_plan';
        const highlighted = isAchievement || isWorkoutPlan || isFoodPlan;
        const eventBadge = highlighted
            ? '<span class="achievement-marker" role="img" aria-label="' + (isAchievement ? 'Achievement' : isWorkoutPlan ? 'Workout plan' : 'Food plan') + '"><i class="ph ' + (isAchievement ? 'ph-trophy' : isWorkoutPlan ? 'ph-barbell' : 'ph-fork-knife') + '" aria-hidden="true"></i></span>'
            : '';
        return '<article class="post' + (highlighted ? ' achievement-post' : '') + '">' + avatar(event) +
            '<div><div class="who">' + profileLink(event) +
            '<time class="post-time">' + escapeHtml(ago(event.happened_at)) + '</time></div>' +
            '<p>' + describe(event) + eventBadge + '</p></div></article>';
    }

    function replyHtml(reply) {
        // The same face as on a post, just smaller, and without the online dot.
        const face = '<a class="av" data-avatar="' + escapeHtml(reply.username) + '" data-avatar-url="' + escapeHtml(reply.avatar_url || '') + '" href="profile.html?u=' + encodeURIComponent(reply.username) + '" tabindex="-1">' +
            escapeHtml(initials(reply.name, reply.username)) + '</a>';
        return '<div class="post-reply">' + face + '<div><div class="post-reply-head">' + profileLink(reply) +
            '<span>' + escapeHtml(ago(reply.created_at)) + '</span></div><p>' + escapeHtml(reply.body) + '</p></div></div>';
    }

    async function loadReplies(postId, postElement) {
        const { data, error } = await db.rpc('post_replies', { p_post_id: Number(postId) });
        const list = postElement.querySelector('[data-reply-list]');
        const status = postElement.querySelector('[data-reply-status]');
        if (error) {
            status.textContent = error.message;
            return false;
        }

        const rows = data || [];
        status.textContent = '';
        list.innerHTML = rows.map(replyHtml).join('') || '<p class="sub">No replies yet.</p>';
        // The real count, in case the feed's number was stale.
        postElement.querySelector('[data-reply-count]').textContent = rows.length;
        postElement.querySelector('[data-reply-panel]').dataset.loaded = 'true';
        return true;
    }

    // Posts people wrote and the things friends did, newest first.
    async function loadFeed(ready) {
        const seq = ++feedSeq;
        const [events, posts] = await Promise.all([
            db.rpc('friend_feed', { p_limit: FEED_LIMIT }),
            db.rpc('post_feed', { p_scope: scope, p_limit: FEED_LIMIT }),
            ready   // the friends list, when the feed starts before it (empty-state wording)
        ]);
        if (seq !== feedSeq) return;   // a newer load (scope switch, new post) took over
        if (events.error) console.error('friend_feed failed:', events.error.message);
        if (posts.error) console.error('post_feed failed:', posts.error.message);
        if (events.error && posts.error) {
            $('feedList').innerHTML = '<div class="empty-card"><b>The feed is not set up yet.</b>' +
                '<p>It needs the latest database update. Requests, search and messages still work.</p></div>';
            return;
        }

        const rows = (posts.data || []).map((p) => ({ post: p, at: p.created_at }))
            .concat((events.data || []).map((e) => ({ event: e, at: e.happened_at })))
            .sort((a, b) => new Date(b.at) - new Date(a.at))
            .slice(0, FEED_LIMIT);

        if (!rows.length) {
            $('feedList').innerHTML = scope === 'all'
                ? '<div class="empty-card"><b>Nobody has posted yet.</b><p>Be the first. Write something above.</p></div>'
                : (friends.length
                    ? '<div class="empty-card"><b>Quiet for now.</b><p>Write something above, or switch to Everyone to see what the rest of Brotein is saying.</p></div>'
                    : '<div class="empty-card"><b>No friends yet.</b><p>Find people by their username, or switch to Everyone to see what the rest of Brotein is saying.</p></div>');
            return;
        }

        $('feedList').innerHTML = rows.map((row) => row.post ? postHtml(row.post) : eventHtml(row.event)).join('');
        // New faces keep their online dots until the next presence check.
        applyPresence(Object.values(presenceByUsername));
    }

    // A GIF's WebP can fail: a phone older than iOS 14, or an old GIF Giphy
    // never made one for. Then it gets the original .gif, once. Image errors
    // don't bubble, hence the capture phase; the CSP rules out onerror="".
    $('feedList')?.addEventListener('error', (event) => {
        const img = event.target;
        if (!img.classList?.contains('post-gif') || img.dataset.gifFallback) return;
        img.dataset.gifFallback = 'true';
        const gif = img.src.replace(/\/giphy\.webp$/, '/giphy.gif');
        if (gif !== img.src) img.src = gif;
    }, true);
    $('messageList')?.addEventListener('error', (event) => {
        const img = event.target;
        if (!img.classList?.contains('chat-gif') || img.dataset.gifFallback) return;
        img.dataset.gifFallback = 'true';
        const gif = img.src.replace(/\/giphy\.webp$/, '/giphy.gif');
        if (gif !== img.src) img.src = gif;
    }, true);

    // ---- writing a post -------------------------------------------------
    const postForm = $('postForm');
    const postText = $('postText');
    const giphyApiKey = window.BROTEIN_GIPHY_API_KEY || '';
    let selectedGif = null;
    let selectedChatGifs = [];
    let gifPickerTarget = 'post';
    let gifSearchTimer = null;
    let gifSearchController = null;

    const gifPicker = document.createElement('dialog');
    gifPicker.id = 'gifPickerDialog';
    gifPicker.className = 'gif-picker';
    gifPicker.setAttribute('aria-labelledby', 'gifPickerTitle');
    gifPicker.innerHTML = '<div class="gif-picker__inner"><div class="gif-picker__head"><h2 id="gifPickerTitle">Choose a GIF</h2>' +
        '<button type="button" class="btn quiet xs" data-gif-close aria-label="Close GIF picker" title="Close"><i class="ph ph-x" aria-hidden="true"></i></button></div>' +
        '<form class="gif-picker__search" data-gif-search><label class="hide" for="gifSearchInput">Search GIFs</label>' +
        '<input class="inp" id="gifSearchInput" type="search" maxlength="80" placeholder="Search GIPHY" autocomplete="off">' +
        '<button class="btn accent sm" type="submit">Search</button></form>' +
        '<p class="gif-picker__status" data-gif-status aria-live="polite"></p>' +
        '<div class="gif-picker__results" data-gif-results></div>' +
        '<div class="gif-picker__foot"><span>Powered by GIPHY</span><span id="gifPickerHint">Select a GIF to attach</span></div></div>';
    document.body.appendChild(gifPicker);

    const emojiPicker = document.createElement('dialog');
    emojiPicker.id = 'emojiPickerDialog';
    emojiPicker.className = 'emoji-picker';
    emojiPicker.setAttribute('aria-labelledby', 'emojiPickerTitle');
    const postEmojis = [
        ['😀', 'grinning face'], ['😃', 'grinning face with big eyes'], ['😄', 'grinning face with smiling eyes'],
        ['😁', 'beaming face'], ['😆', 'grinning squinting face'], ['😂', 'face with tears of joy'],
        ['🤣', 'rolling on the floor laughing'], ['🥹', 'face holding back tears'], ['😊', 'smiling face'],
        ['🙂', 'slightly smiling face'], ['😉', 'winking face'], ['😍', 'heart eyes'],
        ['🥰', 'smiling face with hearts'], ['😎', 'smiling face with sunglasses'], ['🤔', 'thinking face'],
        ['😅', 'grinning face with sweat'], ['😭', 'loudly crying face'], ['😮', 'face with open mouth'],
        ['🤗', 'hugging face'], ['🙏', 'folded hands'], ['👏', 'clapping hands'],
        ['🙌', 'raising hands'], ['💪', 'flexed biceps'], ['🔥', 'fire'],
        ['❤️', 'red heart'], ['💯', 'hundred points'], ['🎉', 'party popper'],
        ['✨', 'sparkles'], ['⭐', 'star'], ['🚀', 'rocket'],
        ['🏋️', 'person lifting weights'], ['🥗', 'green salad'], ['🏆', 'trophy'],
        ['👀', 'eyes'], ['🤝', 'handshake'], ['😴', 'sleeping face'],
        ['😤', 'face with steam from nose'], ['😈', 'smiling face with horns'], ['🫡', 'saluting face'],
        ['💀', 'skull'], ['💔', 'broken heart'], ['😬', 'grimacing face'],
        ['🥲', 'smiling face with tear'], ['🤩', 'star struck'], ['😋', 'face savoring food'],
        ['😜', 'winking face with tongue'], ['😏', 'smirking face'], ['🤯', 'exploding head'],
        ['🫶', 'heart hands']
    ];
    emojiPicker.innerHTML = '<div class="emoji-picker__inner"><div class="emoji-picker__head"><h2 id="emojiPickerTitle">Choose an emoji</h2>' +
        '<button type="button" class="btn quiet xs" data-emoji-close aria-label="Close emoji picker" title="Close"><i class="ph ph-x" aria-hidden="true"></i></button></div>' +
        '<div class="emoji-picker__grid" role="group" aria-label="Emoji choices">' +
        postEmojis.map(([emoji, label]) => '<button type="button" class="emoji-picker__choice" data-emoji="' + emoji +
            '" aria-label="Insert ' + label + '" title="' + label + '">' + emoji + '</button>').join('') +
        '</div><p class="emoji-picker__status" data-emoji-status role="status"></p></div>';
    document.body.appendChild(emojiPicker);

    const chatReportDialog = document.createElement('dialog');
    chatReportDialog.className = 'chat-report-dialog';
    chatReportDialog.setAttribute('aria-labelledby', 'chatReportTitle');
    chatReportDialog.innerHTML = '<form class="chat-report__form" data-chat-report-form>' +
        '<div class="chat-report__head"><h2 id="chatReportTitle">Report conversation</h2>' +
        '<button type="button" class="btn quiet xs" data-chat-report-close aria-label="Close report form" title="Close"><i class="ph ph-x" aria-hidden="true"></i></button></div>' +
        '<p class="sub">Choose the reason that best describes your concern. Reports are reviewed by the moderation team.</p>' +
        '<label for="chatReportReason">Reason</label>' +
        '<select class="inp" id="chatReportReason" name="reason" required>' +
        '<option value="" selected disabled>Select a reason</option>' +
        '<option>Harassment or bullying</option><option>Impersonation</option><option>Scam or fraud</option>' +
        '<option>Spam</option><option>Inappropriate content</option><option>Threats or violence</option><option>Other</option>' +
        '</select><label for="chatReportDetails">Additional details (optional)</label>' +
        '<textarea class="inp" id="chatReportDetails" name="details" rows="4" maxlength="1000" placeholder="Share any details that may help us review this report."></textarea>' +
        '<p class="chat-report__status" data-chat-report-status role="status" aria-live="polite"></p>' +
        '<div class="chat-report__actions"><button type="button" class="btn quiet" data-chat-report-close>Cancel</button>' +
        '<button type="submit" class="btn accent">Submit report</button></div></form>';
    document.body.appendChild(chatReportDialog);

    const chatReportForm = chatReportDialog.querySelector('[data-chat-report-form]');
    const chatReportStatus = chatReportDialog.querySelector('[data-chat-report-status]');
    const chatReportSubmit = chatReportForm.querySelector('[type="submit"]');
    const chatReportReason = chatReportForm.querySelector('#chatReportReason');
    const chatReportDetails = chatReportForm.querySelector('#chatReportDetails');
    $('head')?.addEventListener('click', (event) => {
        if (!event.target.closest('[data-report-chat]') || !openWith) return;
        chatReportForm.reset();
        chatReportStatus.textContent = '';
        chatReportStatus.classList.remove('is-success');
        chatReportSubmit.disabled = false;
        chatReportSubmit.textContent = 'Submit report';
        chatReportDialog.dataset.username = openWith;
        chatReportDialog.showModal();
        chatReportDialog.querySelector('#chatReportReason').focus();
    });
    chatReportDialog.querySelectorAll('[data-chat-report-close]').forEach((button) => {
        button.addEventListener('click', () => chatReportDialog.close());
    });
    chatReportDialog.addEventListener('click', (event) => {
        if (event.target === chatReportDialog) chatReportDialog.close();
    });
    chatReportForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        chatReportSubmit.disabled = true;
        chatReportStatus.textContent = '';
        const { data, error } = await db.rpc('report_chat', {
            p_username: chatReportDialog.dataset.username,
            p_reason: chatReportReason.value,
            p_details: chatReportDetails.value.trim()
        });
        if (error) {
            chatReportStatus.textContent = 'Could not submit the report: ' + error.message;
            chatReportSubmit.disabled = false;
            return;
        }
        chatReportStatus.classList.add('is-success');
        chatReportStatus.textContent = data === 'already_reported'
            ? 'You have already reported this person. The moderation team has your report.'
            : 'Report submitted. Thank you for helping keep Brotein safe.';
        chatReportSubmit.textContent = data === 'already_reported' ? 'Already reported' : 'Submitted';
    });

    function gifMarker() {
        return selectedGif ? '\n\n[giphy:' + selectedGif.id + ']' : '';
    }

    function updateGifAttachment() {
        const preview = $('composeGifPreview');
        preview.hidden = !selectedGif;
        if (selectedGif) $('composeGifImage').src = selectedGif.preview;
        updatePostButton();
    }

    function updateChatGifAttachment() {
        const preview = $('chatGifPreview');
        if (!preview) return;
        preview.hidden = selectedChatGifs.length === 0;
        preview.innerHTML = selectedChatGifs.map((gif, index) => {
            if (!/^[A-Za-z0-9_-]{1,80}$/.test(gif.id)) return '';
            const image = safeGiphyImage(gif.preview) || giphyPreviewUrl(gif.id);
            return '<div class="chat-gif-preview__item"><img src="' + escapeHtml(image) + '" alt="Selected GIF preview">' +
                '<button type="button" data-remove-chat-gif="' + index + '" aria-label="Remove selected GIF" title="Remove GIF">' +
                '<i class="ph ph-x" aria-hidden="true"></i></button></div>';
        }).join('');
    }

    let emojiSelection = { start: 0, end: 0 };
    $('emojiBtn')?.addEventListener('click', () => {
        emojiSelection = { start: postText.selectionStart, end: postText.selectionEnd };
        emojiPicker.querySelector('[data-emoji-status]').textContent = '';
        emojiPicker.showModal();
        emojiPicker.querySelector('[data-emoji]').focus();
    });
    emojiPicker.querySelector('[data-emoji-close]').addEventListener('click', () => emojiPicker.close());
    emojiPicker.addEventListener('click', (event) => {
        if (event.target === emojiPicker) {
            emojiPicker.close();
            return;
        }
        const choice = event.target.closest('[data-emoji]');
        if (!choice) return;

        const start = Math.min(emojiSelection.start, postText.value.length);
        const end = Math.min(emojiSelection.end, postText.value.length);
        const next = postText.value.slice(0, start) + choice.dataset.emoji + postText.value.slice(end);

        postText.value = next;
        emojiSelection = { start: start + choice.dataset.emoji.length, end: start + choice.dataset.emoji.length };
        emojiPicker.close();
        postStatus('');
        grow();
        updatePostButton();
        postText.focus();
        postText.setSelectionRange(emojiSelection.start, emojiSelection.end);
    });

    function safeGiphyImage(url) {
        try {
            const parsed = new URL(url);
            return parsed.protocol === 'https:' && /(^|\.)giphy\.com$/i.test(parsed.hostname) ? parsed.href : '';
        } catch (error) {
            return '';
        }
    }

    function renderGifResults(items) {
        const results = gifPicker.querySelector('[data-gif-results]');
        results.innerHTML = (items || []).map((gif) => {
            const id = String(gif.id || '');
            const preview = safeGiphyImage(gif.images?.fixed_width_small?.webp || gif.images?.fixed_width_small?.url || '');
            if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || !preview) return '';
            return '<button type="button" class="gif-picker__result" data-gif-id="' + escapeHtml(id) + '" data-gif-preview="' + escapeHtml(preview) + '" aria-label="Select GIF: ' + escapeHtml(gif.title || 'GIF') + '">' +
                '<img src="' + escapeHtml(preview) + '" alt="" loading="lazy"></button>';
        }).join('');
    }

    async function searchGifs(query) {
        const status = gifPicker.querySelector('[data-gif-status]');
        const results = gifPicker.querySelector('[data-gif-results]');
        if (!giphyApiKey) {
            status.textContent = 'GIPHY search needs an API key. Configure BROTEIN_GIPHY_API_KEY in supabase-client.js.';
            results.replaceChildren();
            return;
        }
        if (gifSearchController) gifSearchController.abort();
        gifSearchController = new AbortController();
        const endpoint = query
            ? 'https://api.giphy.com/v1/gifs/search'
            : 'https://api.giphy.com/v1/gifs/trending';
        const params = new URLSearchParams({ api_key: giphyApiKey, limit: '24', rating: 'g' });
        if (query) params.set('q', query);
        status.textContent = 'Loading GIFs...';
        results.replaceChildren();
        try {
            const response = await fetch(endpoint + '?' + params, { signal: gifSearchController.signal });
            if (!response.ok) throw new Error('GIPHY search could not be loaded. Check the API key and try again.');
            const payload = await response.json();
            const items = payload.data || [];
            renderGifResults(items);
            status.textContent = items.length ? '' : 'No GIFs found. Try another search.';
        } catch (error) {
            if (error.name === 'AbortError') return;
            status.textContent = error.message || 'GIF search failed. Try again.';
        }
    }

    function openGifPicker(target) {
        gifPickerTarget = target;
        $('gifPickerHint').textContent = target === 'chat' ? 'Select a GIF to send in chat' : 'Select a GIF to attach';
        if (!gifPicker.open) gifPicker.showModal();
        const input = $('gifSearchInput');
        input.value = '';
        searchGifs('');
        input.focus();
    }
    $('gifBtn')?.addEventListener('click', () => openGifPicker('post'));
    $('chatGifBtn')?.addEventListener('click', () => openGifPicker('chat'));
    gifPicker.querySelector('[data-gif-close]').addEventListener('click', () => gifPicker.close());
    gifPicker.querySelector('[data-gif-search]').addEventListener('submit', (event) => {
        event.preventDefault();
        clearTimeout(gifSearchTimer);
        searchGifs($('gifSearchInput').value.trim());
    });
    $('gifSearchInput').addEventListener('input', () => {
        clearTimeout(gifSearchTimer);
        const query = $('gifSearchInput').value.trim();
        if (query) gifSearchTimer = setTimeout(() => searchGifs(query), 350);
    });
    gifPicker.querySelector('[data-gif-results]').addEventListener('click', (event) => {
        const button = event.target.closest('[data-gif-id]');
        if (!button) return;
        const selected = { id: button.dataset.gifId, preview: button.dataset.gifPreview };
        if (gifPickerTarget === 'chat') {
            selectedChatGifs.push(selected);
            updateChatGifAttachment();
            const composer = $('composer');
            const input = $('text');
            const draftText = input.value;
            gifPicker.close();
            if (openWith && composer && !composer.hidden) {
                input.value = '';
                try {
                    composer.requestSubmit();
                } finally {
                    input.value = draftText;
                }
            }
            input.focus();
            return;
        }
        selectedGif = selected;
        updateGifAttachment();
        gifPicker.close();
    });
    $('chatGifPreview')?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-remove-chat-gif]');
        if (!button) return;
        const index = Number(button.dataset.removeChatGif);
        if (!Number.isInteger(index) || index < 0 || index >= selectedChatGifs.length) return;
        selectedChatGifs.splice(index, 1);
        updateChatGifAttachment();
    });
    $('removeGifBtn')?.addEventListener('click', () => {
        selectedGif = null;
        $('composeGifImage').removeAttribute('src');
        updateGifAttachment();
    });

    function grow() {
        postText.style.height = 'auto';
        postText.style.height = Math.max(48, postText.scrollHeight) + 'px';
    }

    function updatePostButton() {
        $('postBtn').disabled = postText.value.trim().length === 0 && !selectedGif;
        if ($('postStatus').textContent === POST_LIMIT_NOTICE &&
            postText.value.trim().length + gifMarker().length <= POST_CHARACTER_LIMIT) {
            postStatus('');
        }
    }

    function postStatus(message, kind) {
        $('postStatus').textContent = message || '';
        $('postStatus').className = 'status' + (kind ? ' ' + kind : '');
    }

    if (postForm) {
        postText.addEventListener('input', () => { grow(); updatePostButton(); });
        // Enter posts; Shift+Enter makes a new line.
        postText.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                // Same rule as the button: nothing to post, or one on its way.
                if (!$('postBtn').disabled) postForm.requestSubmit();
            }
        });
        postForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const text = postText.value.trim();
            if (!text && !selectedGif) return;
            if ($('postBtn').disabled) return;
            const body = text + gifMarker();
            if (body.length > POST_CHARACTER_LIMIT) {
                postStatus(POST_LIMIT_NOTICE, 'bad');
                return;
            }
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
            selectedGif = null;
            $('composeGifImage').removeAttribute('src');
            updateGifAttachment();
            grow();
            updatePostButton();
            loadFeed();
        });
        updatePostButton();
    }

    // Your own posts can be taken down.
    document.addEventListener('click', async (event) => {
        const b = event.target.closest('[data-del]');
        if (!b) return;
        if (!await window.BroteinUI.confirm('Delete this post?', {
            title: 'Delete post', confirmLabel: 'Delete', danger: true
        })) return;
        b.disabled = true;
        const { error } = await db.from('posts').delete().eq('id', b.dataset.del);
        if (error) {
            b.disabled = false;
            window.alert('Could not delete it: ' + error.message);
            return;
        }
        loadFeed();
    });

    document.addEventListener('click', async (event) => {
        const like = event.target.closest('[data-like]');
        if (like) {
            const wasLiked = like.getAttribute('aria-pressed') === 'true';
            like.disabled = true;
            const { data, error } = await db.rpc('toggle_post_like', { p_post_id: Number(like.dataset.like) });
            if (error) {
                like.disabled = false;
                const message = error.code === 'PGRST202'
                    ? 'Likes are not enabled in the database yet. Run supabase/post-likes-migration.sql in Supabase SQL Editor, then retry.'
                    : 'Could not update the like: ' + error.message;
                window.alert(message);
                return;
            }
            const isLiked = Boolean(data);
            const count = like.querySelector('[data-like-count]');
            count.textContent = Math.max(0, (Number(count.textContent) || 0) + (isLiked === wasLiked ? 0 : isLiked ? 1 : -1));
            like.setAttribute('aria-pressed', String(isLiked));
            like.classList.toggle('is-liked', isLiked);
            like.setAttribute('aria-label', isLiked ? 'Liked' : 'Like');
            like.title = isLiked ? 'Liked' : 'Like';
            like.disabled = false;
            return;
        }

        const replyButton = event.target.closest('[data-replies]');
        if (replyButton) {
            const post = replyButton.closest('[data-post]');
            const panel = post.querySelector('[data-reply-panel]');
            panel.hidden = !panel.hidden;
            replyButton.setAttribute('aria-expanded', String(!panel.hidden));
            if (!panel.hidden && panel.dataset.loaded !== 'true') {
                replyButton.disabled = true;
                await loadReplies(replyButton.dataset.replies, post);
                replyButton.disabled = false;
            }
            return;
        }

        const report = event.target.closest('[data-report]');
        if (!report) return;
        if (!await window.BroteinUI.confirm('Report this post?', {
            title: 'Report post', confirmLabel: 'Report'
        })) return;
        report.disabled = true;
        const { error } = await db.rpc('report_post', { p_post_id: Number(report.dataset.report) });
        if (error) {
            report.disabled = false;
            window.alert('Could not report this post: ' + error.message);
            return;
        }
        report.classList.add('is-reported');
        report.innerHTML = '<i class="ph ph-flag" aria-hidden="true"></i> Reported';
    });

    document.addEventListener('submit', async (event) => {
        const form = event.target.closest('[data-reply-form]');
        if (!form) return;
        event.preventDefault();
        const input = form.querySelector('input');
        const body = input.value.trim();
        if (!body) return;

        const button = form.querySelector('button[type="submit"]');
        const status = form.closest('[data-post]').querySelector('[data-reply-status]');
        button.disabled = true;
        status.textContent = '';
        const { error } = await db.rpc('create_post_reply', {
            p_post_id: Number(form.dataset.postId),
            p_body: body
        });
        if (error) {
            button.disabled = false;
            status.textContent = error.message;
            return;
        }

        input.value = '';
        button.disabled = false;
        const post = form.closest('[data-post]');
        const replyCount = post.querySelector('[data-reply-count]');
        replyCount.textContent = (Number(replyCount.textContent) || 0) + 1;
        await loadReplies(form.dataset.postId, post);
    });

    // ---- requests -------------------------------------------------------
    function setRailBadge(selector, count) {
        const link = document.querySelector(selector);
        if (!link) return;
        let badge = link.querySelector('.badge');
        if (count > 0) {
            if (!badge) {
                badge = document.createElement('span');
                badge.className = 'badge';
                link.appendChild(badge);
            }
            badge.textContent = String(count);
        } else if (badge) {
            badge.remove();
        }
    }

    async function loadRequests() {
        const { data, error } = await db.rpc('my_friend_requests');
        if (error) {
            console.warn('Could not refresh friend-request notifications:', error.message);
            pendingRequests = 0;
            setRailBadge('#peopleTab', 0);
            updateUnreadUi(friends);
            return;
        }
        const acceptedFriendUsernames = new Set(friends.map((friend) => normalizedUsername(friend.username)));
        const incoming = (data || []).filter((request) => {
            const username = normalizedUsername(request.username);
            return request.direction === 'incoming' && username &&
                !acceptedFriendUsernames.has(username);
        });
        pendingRequests = incoming.length;
        requestsKnown = true;
        setRailBadge('#peopleTab', incoming.length);
        updateUnreadUi(friends);
        $('requestsCard').hidden = !incoming.length;
        $('requestsTitle').textContent = incoming.length === 1 ? 'Friend request' : incoming.length + ' friend requests';
        $('requests').innerHTML = incoming.map((person) => {
            const u = escapeHtml(person.username);
            const id = escapeHtml(person.user_id);
            return '<div class="req">' + avatar(person) +
                '<div class="req-who">' + profileLink(person) + '<span>@' + u + '</span></div>' +
                '<div class="row" style="gap:6px"><button class="btn accent xs" data-act="accept" data-u="' + u + '" data-requester-id="' + id + '">Accept</button>' +
                '<button class="btn quiet xs" data-act="decline" data-u="' + u + '" data-requester-id="' + id + '">Decline</button></div></div>';
        }).join('');
    }

    async function loadNotifications() {
        const list = $('notificationsList');
        if (!list || !db || notificationPollInFlight) return;
        if (document.hidden && list.dataset.loaded) return;
        list.dataset.loaded = '1';
        notificationPollInFlight = true;
        try {
            const { data, error } = await db.rpc('my_notifications');
            if (error) {
                console.warn('Could not load notifications:', error.message);
                list.innerHTML = '<p class="sub notification-empty">Notifications need the latest database update.</p>';
                return;
            }
            const icons = {
                like: ['heart', 'liked your post'],
                reply: ['chat-circle-text', 'replied to your post'],
                message: ['envelope-simple', 'sent you a message'],
                friend_request: ['user-plus', 'sent you a friend request']
            };
            const rows = (data || []).slice(0, 5);
            if ($('inboxNote') && !document.querySelector('#inbox .inbox-row')) {
                $('inboxNote').textContent = rows.length ? 'Your latest activity' : 'Nothing new';
            }
            list.innerHTML = rows.length
                ? rows.map((item) => {
                    const [icon, description] = icons[item.notification_type] || ['bell', 'sent you a notification'];
                    const name = escapeHtml(item.actor_name || '@' + item.actor_username);
                    // The exact time lets Home's bell tell new ones from seen ones.
                    const when = '<time class="sub" datetime="' + escapeHtml(item.created_at) + '">' + escapeHtml(ago(item.created_at)) + '</time>';
                    if (item.notification_type === 'friend_request') {
                        // Accept right here: the Accept handler below answers it by username.
                        return '<div class="notification-item is-request" role="listitem">' +
                            '<span class="notification-icon" aria-hidden="true"><i class="ph ph-' + icon + '"></i></span>' +
                            '<span class="notification-copy"><span><b>' + name + '</b> ' + description + '</span>' + when + '</span>' +
                            '<button class="btn accent xs" type="button" data-act="accept" data-u="' + escapeHtml(item.actor_username) + '">Accept</button></div>';
                    }
                    const href = item.notification_type === 'message'
                        ? 'social.html#messages/' + encodeURIComponent(item.actor_username)
                        : item.notification_type === 'friend_request'
                            ? 'social.html#people'
                            : 'home.html#feedList';
                    return '<a class="notification-item" role="listitem" href="' + escapeHtml(href) + '">' +
                        '<span class="notification-icon" aria-hidden="true"><i class="ph ph-' + icon + '"></i></span>' +
                        '<span class="notification-copy"><span><b>' + name + '</b> ' + description + '</span>' + when + '</span></a>';
                }).join('')
                : ($('inbox') ? '' : '<p class="sub notification-empty">You are all caught up.</p>');
        } finally {
            notificationPollInFlight = false;
        }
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
        if (action === 'decline' && !await window.BroteinUI.confirm('Decline the friend request from @' + u + '?', {
            title: 'Decline friend request', confirmLabel: 'Decline', danger: true
        })) return;

        b.disabled = true;
        let result;
        try {
            if (action === 'add') result = await db.rpc('send_friend_request', { p_username: u });
            if (action === 'accept') result = b.dataset.requesterId
                ? await db.rpc('respond_friend_request_by_id', { p_requester_id: b.dataset.requesterId, p_accept: true })
                : await db.rpc('respond_friend_request', { p_username: u, p_accept: true });
            if (action === 'decline') result = b.dataset.requesterId
                ? await db.rpc('respond_friend_request_by_id', { p_requester_id: b.dataset.requesterId, p_accept: false })
                : await db.rpc('respond_friend_request', { p_username: u, p_accept: false });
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
        if (result?.data === 'stale' || result?.data === 'missing') {
            await loadFriends();
            await loadRequests();
            loadNotifications();
            return;
        }

        if (action === 'accept' || action === 'decline') {
            const requestRow = b.closest('.req');
            requestRow?.classList.add('is-closing');
            const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            await new Promise((resolve) => setTimeout(resolve, reducedMotion ? 0 : 240));
        }

        const refreshedFriends = await loadFriends();
        await loadRequests();
        // An accepted request leaves the bell's panel too.
        loadNotifications();
        if (action === 'accept' && (!refreshedFriends || !refreshedFriends.some((friend) => friend.username.toLowerCase() === u.toLowerCase()))) {
            window.alert('The request was accepted, but Brotein could not confirm the friendship in your friends list. Refresh the page and check again.');
        }
        if ($('search') && $('search').value.trim()) await runSearch($('search').value);
        if (action === 'accept') loadFeed();
    });

    // ---- messages -------------------------------------------------------
    function updateUnreadUi(rows) {
        const unreadByUsername = Object.create(null);
        const totalUnread = (rows || []).reduce((sum, friend) => {
            const username = String(friend.username || '').toLowerCase();
            const unread = Number(friend.unread) || 0;
            if (username) unreadByUsername[username] = unread;
            return sum + unread;
        }, 0);
        const badge = $('unreadBadge');
        if (badge) {
            badge.textContent = totalUnread;
            badge.hidden = totalUnread === 0;
        }
        setRailBadge('#messagesLink', totalUnread + pendingRequests);
        // The next page paints this count straight away (rail.js).
        if (requestsKnown) window.BroteinNav?.rememberBadge(totalUnread + pendingRequests);
        renderInbox(rows);

        document.querySelectorAll('#friendsRow [data-open], #threadList [data-open]').forEach((button) => {
            const unread = unreadByUsername[String(button.dataset.open || '').toLowerCase()] || 0;
            if (button.classList.contains('ci')) {
                let count = button.querySelector('.ci-unread');
                if (unread && !count) {
                    count = document.createElement('i');
                    count.className = 'ci-unread';
                    button.appendChild(count);
                }
                if (count) {
                    count.textContent = unread;
                    count.hidden = unread === 0;
                }
            } else {
                button.classList.toggle('has-new', unread > 0);
            }
        });
    }

    // The hub's message panel: who wrote and how many, never what. Each row
    // opens that chat on the Messages page.
    function renderInbox(rows) {
        const box = $('inbox');
        if (!box) return;
        const waiting = (rows || []).filter((friend) => Number(friend.unread) > 0);
        const total = waiting.reduce((sum, friend) => sum + Number(friend.unread), 0);
        if ($('inboxNote')) {
            $('inboxNote').textContent = total
                ? total + ' new message' + (total === 1 ? '' : 's') + ' from ' + waiting.length + (waiting.length === 1 ? ' person' : ' people')
                : 'Nothing new';
        }
        box.innerHTML = waiting.map((friend) => {
            const u = escapeHtml(friend.username);
            const n = Number(friend.unread);
            return '<a class="inbox-row" href="social.html#messages/' + encodeURIComponent(friend.username) + '">' +
                '<span class="av" data-avatar="' + u + '" data-avatar-url="' + escapeHtml(friend.avatar_url || '') + '">' + escapeHtml(initials(friend.name, friend.username)) + '</span>' +
                '<b>' + escapeHtml(friend.name || friend.username) + '</b>' +
                '<span class="unread" aria-label="' + n + ' new message' + (n === 1 ? '' : 's') + '">' + n + '</span></a>';
        }).join('');
    }

    async function pollMessageNotifications() {
        if (document.hidden || messageNotificationPollInFlight) return;
        messageNotificationPollInFlight = true;
        try {
            const { data, error } = await db.rpc('my_friends');
            if (error) {
                console.warn('Could not refresh message notifications:', error.message);
                return;
            }

            const previousUnread = new Map(friends.map((friend) => [
                String(friend.username || '').toLowerCase(), Number(friend.unread) || 0
            ]));
            const updatedFriends = data || [];
            const newlyUnread = updatedFriends.filter((friend) =>
                (Number(friend.unread) || 0) > (previousUnread.get(String(friend.username || '').toLowerCase()) || 0));
            friends = updatedFriends;
            updateUnreadUi(friends);
            if (onSocialPage && !$('viewMessages').hidden && !openWith) {
                renderThreadList();
                applyPresence(Object.values(presenceByUsername));
            }

            const viewingThread = Boolean(openWith && (!onSocialPage || !$('viewMessages').hidden));
            // On the hub the Chats badge has just been updated; no pop-up on top.
            if (document.querySelector('.social.hub')) return;
            newlyUnread.forEach((friend) => {
                if (viewingThread && String(friend.username).toLowerCase() === openWith.toLowerCase()) return;
                window.BroteinUI?.notify('You have a new message from ' + (friend.name || '@' + friend.username) + '.', {
                    title: 'New message'
                });
            });
        } finally {
            messageNotificationPollInFlight = false;
        }
    }

    // ---- friends' streaks, under the faces on the hub ---------------------
    // Loaded once; the row is redrawn whenever the friend list is, so the
    // template reads from this map rather than the DOM being patched.
    let streakByUsername = Object.create(null);

    function friendStreakHtml(username) {
        const s = streakByUsername[String(username || '').toLowerCase()];
        if (!s || !(Number(s.current) > 0)) return '';
        const icon = window.BroteinStreak ? window.BroteinStreak.tier(Number(s.current)).icon : 'ph-fire';
        return '<span class="fr-streak' + (s.at_risk ? ' is-risk' : '') + '" title="' + Number(s.current) + '-day streak' + (s.at_risk ? ', not trained yet today' : '') + '">' +
            '<i class="ph ' + icon + '" aria-hidden="true"></i>' + Number(s.current) + '</span>';
    }

    // The People tab on the Chats page: everyone you have added, with a way to write.
    function renderPeople() {
        const list = $('peopleList');
        if (!list) return;
        list.innerHTML = friends.length
            ? friends.map((f) => {
                const u = escapeHtml(f.username);
                return '<div class="req">' + avatar(f) + '<div class="req-who">' + profileLink(f) + '<span>@' + u + '</span></div>' +
                    '<button class="btn quiet xs" data-message="' + u + '">Message</button></div>';
            }).join('')
            : '<p class="sub" style="margin:0">No friends yet. Search above to find people.</p>';
    }

    async function loadFriendStreaks() {
        if (!$('friendsRow')) return;
        const today = new Date();
        const key = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
        const { data, error } = await db.rpc('friend_streaks', { p_today: key });
        if (error) {
            console.warn('Could not load friend streaks:', error.message);
            return;
        }
        streakByUsername = Object.create(null);
        (data || []).forEach((row) => { streakByUsername[String(row.username).toLowerCase()] = row; });
        document.querySelectorAll('#friendsRow .fr[data-open]').forEach((button) => {
            button.querySelector('.fr-streak')?.remove();
            button.insertAdjacentHTML('beforeend', friendStreakHtml(button.dataset.open));
        });
    }

    function renderThreadList() {
        const threadList = $('threadList');
        if (!threadList) return;
        const query = ($('threadSearch')?.value || '').trim().toLowerCase();
        const visibleFriends = friends.filter((f) =>
            [f.name, f.username].some((value) => String(value || '').toLowerCase().includes(query)));
        threadList.innerHTML = visibleFriends.length
            ? visibleFriends.map((f) => {
                const u = escapeHtml(f.username);
                const receiptStatus = f.last_seen ? 'Seen' : 'Delivered';
                const receipt = f.last_message && f.last_mine
                    ? '<span class="ci-receipt' + (f.last_seen ? ' is-seen' : '') + '" role="img" aria-label="' + receiptStatus + '" title="' + receiptStatus + '"><i class="ph ph-' + (f.last_seen ? 'checks' : 'check') + '" aria-hidden="true"></i></span>'
                    : '';
                const unread = Number(f.unread) > 0;
                const messagePreview = chatMessagePreview(f.last_message);
                return '<button type="button" class="ci' + (f.username === openWith ? ' on' : '') + (unread ? ' has-unread' : '') + '" data-open="' + u + '">' +
                    '<span class="presence-avatar" data-presence="' + u + '"><span class="av" data-avatar="' + u + '" data-avatar-url="' + escapeHtml(f.avatar_url || '') + '">' + escapeHtml(initials(f.name, f.username)) + '</span></span>' +
                    '<div><b>' + escapeHtml(f.name || f.username) + '</b><span class="ci-preview"><span class="ci-preview-text">' +
                    (messagePreview ? escapeHtml(messagePreview) : '@' + u) + '</span>' + receipt + '</span></div>' +
                    (Number(f.unread) > 0 ? '<i class="ci-unread">' + Number(f.unread) + '</i>' : '') + '</button>';
            }).join('')
            : friends.length
                ? '<p class="sub" style="padding:10px">No friends match that search.</p>'
                : '<p class="sub" style="padding:10px">No friends yet. Find people on the Home page.</p>';
    }

    async function loadFriends() {
        const { data, error } = await db.rpc('my_friends');
        if (error) return null;
        friends = data || [];
        if (onSocialPage && friends.some((friend) => friend.last_message &&
            (typeof friend.last_mine !== 'boolean' || typeof friend.last_seen !== 'boolean')) &&
            !warnedMissingFriendReceipts) {
            warnedMissingFriendReceipts = true;
            console.warn('Friend chat receipts are unavailable until my_friends() is updated with messages-presence-migration.sql.');
        }
        updateUnreadUi(friends);

        // The home page's row of faces: tap one to open the chat.
        if ($('friendsRow')) {
            $('friendsRow').innerHTML = friends.map((f) => {
                const u = escapeHtml(f.username);
                return '<button type="button" class="fr' + (Number(f.unread) > 0 ? ' has-new' : '') + '" data-open="' + u + '" title="Message ' + u + '">' +
                    '<span class="presence-avatar" data-presence="' + u + '"><span class="av" data-avatar="' + u + '" data-avatar-url="' + escapeHtml(f.avatar_url || '') + '">' + escapeHtml(initials(f.name, f.username)) + '</span></span>' +
                    '<b>' + escapeHtml((f.name || f.username).split(' ')[0]) + '</b>' + friendStreakHtml(f.username) + '</button>';
            }).join('') + '<a class="fr add" href="social.html#people" title="Find people"><span class="av">+</span><b>Add</b></a>';
        }
        // The hub: with nobody added yet the row of faces becomes a search box.
        if ($('findCard')) {
            $('findCard').hidden = friends.length > 0;
            const row = $('friendsRow')?.closest('.storyrow');
            if (row) row.hidden = friends.length === 0;
        }
        renderPeople();

        renderThreadList();
        // Redrawn faces keep their online dots until the next presence check.
        applyPresence(Object.values(presenceByUsername));
        return friends;
    }

    function applyPresence(rows) {
        presenceByUsername = Object.create(null);
        (rows || []).forEach((row) => {
            presenceByUsername[String(row.username).toLowerCase()] = row;
        });
        document.querySelectorAll('[data-presence]').forEach((element) => {
            const state = presenceByUsername[element.dataset.presence.toLowerCase()];
            element.classList.toggle('online', Boolean(state && state.online));
        });

        const state = presenceByUsername[String(openWith).toLowerCase()];
        const isTyping = Boolean(state && state.typing);
        if (isTyping !== lastTypingRendered) {
            lastTypingRendered = isTyping;
            renderTypingIndicator(isTyping);
        }
    }

    async function refreshPresence() {
        // Nobody sees the dots while the app is in the background.
        if (document.hidden && presenceStarted) return;
        presenceStarted = true;
        const { data, error } = await db.rpc('friend_presence');
        if (error) {
            console.warn('Could not refresh friend presence:', error.message);
            return;
        }
        applyPresence(data || []);
    }

    async function updatePresence(typingUsername) {
        const { error } = await db.rpc('update_presence', { p_typing_to: typingUsername || null });
        if (error) console.warn('Could not update typing presence:', error.message);
    }

    [$('threadList'), $('friendsRow')].forEach((list) => list?.addEventListener('click', (event) => {
        const b = event.target.closest('[data-open]');
        if (b) openThread(b.dataset.open);
    }));
    $('head')?.addEventListener('click', (event) => {
        if (event.target.closest('[data-chat-back]')) openThread('');
    });
    $('threadSearch')?.addEventListener('input', renderThreadList);

    // The words over each day's messages and the time on each one. Built once
    // per drawing, not once per bubble: making a formatter is the slow part of
    // toLocaleTimeString, and a thread holds up to 200 messages.
    function threadClock() {
        const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
        const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate() - 1);
        const todayKey = today.toDateString();
        const yesterdayKey = yesterday.toDateString();
        let lastKey = null;
        let lastLabel = '';
        return {
            time: (date) => timeFormat.format(date),
            day(date) {
                // Messages come oldest first, so most share the day before them.
                const key = date.toDateString();
                if (key !== lastKey) {
                    lastKey = key;
                    lastLabel = key === todayKey ? 'Today'
                        : key === yesterdayKey ? 'Yesterday'
                            : dateFormat.format(date);
                }
                return lastLabel;
            }
        };
    }

    function showChatError(action, error) {
        console.error(`Could not ${action}:`, error);
        const message = String(error?.message || '');
        $('chatStatus').textContent = /load failed|failed to fetch|networkerror/i.test(message)
            ? `Couldn't ${action} because of a connection problem. Check your connection and try again.`
            : message || `Couldn't ${action}. Please try again.`;
    }

    const NO_MESSAGES = '<p class="sub" style="margin:auto">No messages yet. Say something.</p>';

    // A message on its way: your usual bubble, faded, with no tick yet.
    function pendingHtml(pending, clock) {
        return '<div class="b me is-pending" data-pending="' + pending.key + '">' + chatBodyHtml(pending.body) +
            '<span class="t"><time>' + clock.time(pending.at) + '</time></span></div>';
    }

    // Which of your sends to draw after this answer's rows, oldest first.
    function pendingFor(username, rows, loadNumber) {
        // An answer asked for after a send landed has it as a real row.
        const answered = (pending) => pending.landed !== null && pending.landed < loadNumber;
        // Each row stands for one send, so two "ok"s sent quickly stay two.
        const matched = new Set();
        const claim = (pending) => {
            const real = rows.find((row) => row.mine && !matched.has(row) &&
                Number(row.id) > pending.after && row.body === pending.body);
            if (real) matched.add(real);
            return real;
        };
        // Sends this answer is sure to hold claim their rows first.
        pendingSends.filter((p) => p.username === username && answered(p)).forEach(claim);
        pendingSends = pendingSends.filter((p) => !answered(p));
        // One asked for just before a send landed can hold it too: then it
        // shows once, as the real row.
        return pendingSends.filter((p) => p.username === username && !claim(p));
    }

    // One conversation request at a time: on a slow connection the 5-second
    // poll would stack them up. Asking while one is out queues one more behind
    // it, shared by everyone who asks meanwhile, so the refresh after a send
    // is never dropped.
    function loadThread() {
        if (!threadLoad) {
            threadLoad = fetchThread().finally(() => { threadLoad = null; });
            return threadLoad;
        }
        if (!threadLoadNext) {
            const again = () => {
                threadLoadNext = null;
                return loadThread();
            };
            threadLoadNext = threadLoad.then(again, again);
        }
        return threadLoadNext;
    }

    async function fetchThread() {
        const username = openWith;
        if (!username) return;
        const loadNumber = ++threadLoadCount;
        let data;
        let stallTimer = null;
        try {
            const stalled = new Promise((resolve) => {
                stallTimer = setTimeout(resolve, THREAD_STALL_MS, { error: { message: 'Load failed' } });
            });
            const result = await Promise.race([db.rpc('conversation', { p_username: username, p_limit: 200 }), stalled]);
            if (username !== openWith) return;   // another chat was opened meanwhile
            if (result.error) {
                showChatError('load messages', result.error);
                return;
            }
            data = result.data;
        } catch (error) {
            if (username !== openWith) return;
            showChatError('load messages', error);
            return;
        } finally {
            clearTimeout(stallTimer);
        }
        $('chatStatus').textContent = '';
        const rows = data || [];
        const pending = pendingFor(username, rows, loadNumber);
        const latestMine = [...rows].reverse().find((row) => row.mine);
        const receiptAt = latestMine ? latestMine.read_at : null;
        const repliedAfterLatestMine = latestMine && rows.some((row) =>
            !row.mine && new Date(row.created_at) > new Date(latestMine.created_at));
        const latestWasSeen = Boolean(latestMine && (latestMine.read_at || repliedAfterLatestMine));
        const typingNow = Boolean(presenceByUsername[String(openWith).toLowerCase()]?.typing);
        const box = $('messageList');
        // A bubble drawn by a send, or one to take away, is a change too.
        const pendingKeys = pending.map((p) => p.key).join(',');
        const pendingShown = Array.from(box.querySelectorAll('[data-pending]'), (el) => el.dataset.pending).join(',');
        if (rows.length && String(rows[rows.length - 1].id) === String(lastMessageId) && receiptAt === lastReceiptAt && typingNow === lastTypingRendered && pendingKeys === pendingShown) return;

        const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
        const clock = threadClock();
        let lastDay = '';
        const dayLine = (date) => {
            const day = clock.day(date);
            const divider = day === lastDay ? '' : '<span class="day-line">' + day + '</span>';
            lastDay = day;
            return divider;
        };
        const html = rows.map((row) => {
            const at = new Date(row.created_at);
            const receipt = row.mine && latestMine && row.id === latestMine.id
                ? '<span class="receipt' + (latestWasSeen ? ' is-seen' : '') + '" role="img" aria-label="' + (latestWasSeen ? 'Seen' : 'Delivered') + '" title="' + (latestWasSeen ? 'Seen' : 'Delivered') + '"><i class="ph ph-' + (latestWasSeen ? 'checks' : 'check') + '" aria-hidden="true"></i></span>' : '';
            return dayLine(at) + '<div class="b ' + (row.mine ? 'me' : 'them') + '">' + chatBodyHtml(row.body) +
                '<span class="t"><time>' + clock.time(at) + '</time>' + receipt + '</span></div>';
        }).join('') + pending.map((p) => dayLine(p.at) + pendingHtml(p, clock)).join('') +
            (typingNow ? '<div class="typing-indicator" aria-label="' + escapeHtml(openWith) + ' is typing"><i></i><i></i><i></i></div>' : '');
        box.innerHTML = rows.length || pending.length || typingNow ? html : NO_MESSAGES;

        lastMessageId = rows.length ? rows[rows.length - 1].id : 0;
        lastReceiptAt = receiptAt;
        lastTypingRendered = typingNow;
        if (atBottom || rows.length <= 1) box.scrollTop = box.scrollHeight;
    }

    // A send goes on screen straight away, at the end of the chat but above
    // the typing dots, and the chat scrolls down to it.
    function showPendingSend(pending) {
        const box = $('messageList');
        if (!box) return;
        box.querySelector(':scope > .sub')?.remove();   // the "No messages yet" line
        const clock = threadClock();
        const day = clock.day(pending.at);
        // The last day line on screen may already be in another language (i18n.js).
        const last = Array.from(box.querySelectorAll('.day-line')).pop();
        const shown = last ? last.textContent : '';
        const divider = shown === day || shown === window.BroteinI18n?.t(day) ? '' : '<span class="day-line">' + day + '</span>';
        const typing = box.querySelector('.typing-indicator');
        if (typing) typing.insertAdjacentHTML('beforebegin', divider + pendingHtml(pending, clock));
        else box.insertAdjacentHTML('beforeend', divider + pendingHtml(pending, clock));
        box.scrollTop = box.scrollHeight;
    }

    // The send failed: its bubble comes back out and its words go back in the box.
    function failSend(pending, error) {
        pendingSends = pendingSends.filter((p) => p !== pending);
        const box = $('messageList');
        const bubble = box?.querySelector('[data-pending="' + pending.key + '"]');
        if (bubble) {
            // A day line drawn for it goes too, unless another bubble follows.
            const line = bubble.previousElementSibling;
            if (line?.classList.contains('day-line') && !bubble.nextElementSibling?.classList.contains('b')) line.remove();
            bubble.remove();
            if (!box.children.length) box.innerHTML = NO_MESSAGES;
        }
        showChatError('send message', error);
        const failedContent = parseChatBody(pending.body);
        // Anything typed since stays, ahead of the failed message's text.
        const restore = (typed) => {
            const current = typed.trim();
            return current && failedContent.text
                ? current.trimEnd() + ' ' + failedContent.text
                : current || failedContent.text;
        };
        if (pending.username !== openWith) {
            // You're in another chat now: its box is no place for these words.
            const previous = unsentText[pending.username] || '';
            unsentText[pending.username] = previous.trim()
                ? previous.trimEnd() + '\n\n' + pending.body
                : pending.body;
            $('chatStatus').textContent = 'Your message to @' + pending.username + " didn't send. It's back in your chat with them.";
            return;
        }
        const input = $('text');
        input.value = restore(input.value);
        failedContent.gifIds.forEach((id) => selectedChatGifs.push({ id, preview: giphyPreviewUrl(id) }));
        updateChatGifAttachment();
    }

    function renderTypingIndicator(isTyping) {
        const box = $('messageList');
        if (!box || !openWith) return;
        const existing = box.querySelector('.typing-indicator');
        if (isTyping && !existing) {
            box.insertAdjacentHTML('beforeend', '<div class="typing-indicator" aria-label="' + escapeHtml(openWith) + ' is typing"><i></i><i></i><i></i></div>');
            box.scrollTop = box.scrollHeight;
        } else if (!isTyping && existing) {
            existing.remove();
        }
    }

    async function openThread(username) {
        if (!onSocialPage) {
            if (username) window.location.href = 'social.html#messages/' + encodeURIComponent(username);
            return;
        }
        clearInterval(polling);
        updatePresence(null);
        const person = friends.find((f) => f.username.toLowerCase() === String(username).toLowerCase());
        const nextUsername = person ? person.username : '';
        if (nextUsername !== openWith) {
            selectedChatGifs = [];
            updateChatGifAttachment();
        }
        openWith = nextUsername;
        $('viewMessages').classList.toggle('has-thread', Boolean(person));
        $('main').classList.toggle('is-chat-open', Boolean(person));
        lastMessageId = 0;
        lastReceiptAt = null;
        lastTypingRendered = null;
        typingUntil = 0;
        clearTimeout(typingTimer);
        $('chatStatus').textContent = '';

        if (!person) {
            $('head').innerHTML = '';
            $('messageList').innerHTML = '';
            $('composer').hidden = true;
            renderThreadList();
            applyPresence(Object.values(presenceByUsername));
            if (onSocialPage) history.replaceState(null, '', '#messages');
            return;
        }

        $('composer').hidden = false;
        // The words of a send to this chat that failed while you were elsewhere.
        const unsent = unsentText[person.username];
        if (unsent) {
            delete unsentText[person.username];
            const input = $('text');
            const restored = parseChatBody(unsent);
            const current = input.value.trim();
            input.value = current && restored.text
                ? current.trimEnd() + ' ' + restored.text
                : current || restored.text;
            restored.gifIds.forEach((id) => selectedChatGifs.push({ id, preview: giphyPreviewUrl(id) }));
            updateChatGifAttachment();
        }
        $('head').innerHTML = '<button type="button" class="chat-back" data-chat-back aria-label="Back to chats" title="Back to chats"><i class="ph ph-arrow-left" aria-hidden="true"></i></button>' +
            avatar(person) + '<div class="chat-who"><span class="chat-name">' + profileLink(person) + '</span>' +
            '<span class="sub">@' + escapeHtml(person.username) +
            (person.level ? ', level ' + Number(person.level) : '') + '</span></div>' +
            '<button type="button" class="report-chat-btn" data-report-chat aria-label="Report this chat" title="Report this chat">' +
            '<i class="ph ph-flag" aria-hidden="true"></i></button>';
        if (onSocialPage) history.replaceState(null, '', '#messages/' + encodeURIComponent(openWith));

        await loadThread();
        if (openWith !== person.username) return;   // another chat was opened meanwhile
        // Coming back to the app may have restarted the poll while this loaded.
        clearInterval(polling);
        if (!document.hidden && !$('viewMessages').hidden) polling = setInterval(loadThread, POLL_MS);
        // Opening it marks it read, so the badges follow; loadFriends keeps the
        // online dots from the presence already loaded.
        loadFriends();
    }

    $('text')?.addEventListener('input', () => {
        if (!$('text').value.trim() || !openWith) {
            typingUntil = 0;
            clearTimeout(typingTimer);
            updatePresence(null);
            return;
        }
        typingUntil = Date.now() + 7000;
        if (Date.now() - lastTypingSentAt >= 2000) {
            lastTypingSentAt = Date.now();
            updatePresence(openWith);
        }
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => {
            typingUntil = 0;
            updatePresence(null);
        }, 3500);
    });

    $('composer')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const input = $('text');
        const text = input.value.trim();
        const gifIds = selectedChatGifs
            .map((gif) => gif.id)
            .filter((id) => /^[A-Za-z0-9_-]{1,80}$/.test(id));
        if ((!text && !gifIds.length) || !openWith) return;
        const body = text + gifIds.map((id) => '\n\n[giphy:' + id + ']').join('');
        if (body.length > 2000) {
            $('chatStatus').textContent = 'Messages must be 2,000 characters or fewer.';
            return;
        }
        typingUntil = 0;
        clearTimeout(typingTimer);
        updatePresence(null);
        input.value = '';
        selectedChatGifs = [];
        updateChatGifAttachment();
        $('chatStatus').textContent = '';
        // On screen now, faded, instead of after the send and a reload.
        // after: the newest message shown, so only a newer row can be this one.
        const pending = { key: ++pendingSendCount, username: openWith, body, gifIds, at: new Date(), after: Number(lastMessageId) || 0, landed: null };
        if (gifIds.length) $('chatGifBtn').disabled = true;
        pendingSends.push(pending);
        showPendingSend(pending);
        try {
            const { error } = await db.rpc('send_message', { p_username: pending.username, p_body: body });
            if (error) {
                failSend(pending, error);
                return;
            }
        } catch (error) {
            failSend(pending, error);
            return;
        } finally {
            if (gifIds.length) $('chatGifBtn').disabled = false;
        }
        // Every conversation request from here on comes back with it.
        pending.landed = threadLoadCount;
        await loadThread();
        loadFriends();
    });

    document.addEventListener('visibilitychange', () => {
        clearInterval(polling);
        if (!document.hidden && (!onSocialPage || !$('viewMessages').hidden) && openWith) {
            updatePresence(null);
            loadThread();
            polling = setInterval(loadThread, POLL_MS);
        }
        if (!document.hidden) refreshPresence();
        if (!document.hidden) pollMessageNotifications();
        if (!document.hidden) loadNotifications();
    });

    // ---- start ----------------------------------------------------------
    let presenceStarted = false;

    async function start() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) {
            if ($('guestCard')) $('guestCard').hidden = false;
            if ($('socialBody')) $('socialBody').hidden = true;
            return;
        }

        // On the hub the feed needs only its scope, so when that is already
        // known it loads alongside your row and your friends, not after them.
        const friendsSoon = loadFriends();
        let early = '';
        if (!onSocialPage) {
            try { early = localStorage.getItem(SCOPE_KEY) || localStorage.getItem(DEFAULT_SCOPE_KEY) || ''; } catch (e) {}
            if (early) { setScope(early, false); loadFeed(friendsSoon); }
        }

        // Your own row and your friends together; everything that needs the
        // friends list then starts at once instead of one after another.
        const [mine] = await Promise.all([
            db.from('profiles').select('name, username, avatar_url').eq('id', session.user.id).maybeSingle(),
            friendsSoon
        ]);
        me = mine.data || {};
        if ($('composeAvatar')) {
            $('composeAvatar').textContent = initials(me.name, me.username);
            $('composeAvatar').dataset.avatar = me.username || session.user.id;
            $('composeAvatar').dataset.avatarUrl = me.avatar_url || '';
        }

        // Your friends' posts when you have friends, everyone's when you don't,
        // unless you picked one yourself. The worked-out choice is kept for the
        // next visit; the feed loads here only if there was no guess or it was wrong.
        if (!onSocialPage) {
            let saved = '';
            try { saved = localStorage.getItem(SCOPE_KEY) || ''; } catch (e) {}
            const want = (saved || (friends.length ? 'friends' : 'all')) === 'all' ? 'all' : 'friends';
            if (!saved) { try { localStorage.setItem(DEFAULT_SCOPE_KEY, want); } catch (e) {} }
            if (!early || want !== scope) { setScope(want, false); loadFeed(); }
        }

        // Open the chat now; requests, notifications and presence load
        // alongside it instead of in front of it.
        if (onSocialPage) {
            const hash = decodeURIComponent(location.hash.slice(1));
            if (hash.startsWith('messages')) show('messages', hash.split('/')[1] || '');
            else if (hash === 'people' && $('viewPeople')) show('people');
            else show('messages');
            // A link to another view on this page (Find people, Back to chats)
            // only changes the hash. show() uses replaceState, so this can't loop.
            window.addEventListener('hashchange', () => {
                const next = decodeURIComponent(location.hash.slice(1));
                if (next === 'people' && $('viewPeople')) show('people');
                else if (next.startsWith('messages')) show('messages', next.split('/')[1] || '');
            });
        }
        await Promise.all([loadRequests(), loadNotifications(), refreshPresence()]);
        loadFriendStreaks();
        if (onSocialPage) {
            // An open chat needs typing dots and new messages quickly.
            setInterval(refreshPresence, POLL_MS);
            setInterval(pollMessageNotifications, MESSAGE_NOTIFY_POLL_MS);
            setInterval(loadNotifications, MESSAGE_NOTIFY_POLL_MS);
        } else {
            setInterval(() => {
                refreshPresence();
                pollMessageNotifications();
                loadNotifications();
            }, HUB_POLL_MS);
        }
    }

    start();
})();
