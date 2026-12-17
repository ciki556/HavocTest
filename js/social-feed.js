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
    // The violet look (css/violet.css, section 8): the chat list's rows, dates as day/month.
    const VIOLET = document.documentElement.dataset.look === 'violet';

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
    let progressStories = [];
    let progressStoriesByUsername = Object.create(null);
    let progressStoriesLoading = false;
    let progressStoriesRefreshQueued = false;
    let storyUploadFile = null;
    let storyUploadBusy = false;
    let storyPreviewUrl = '';
    let storyViewerIndex = -1;
    let storyViewerSwipe = null;
    let storyViewerTap = null;
    let storyReplyStoryId = null;
    let storyExpiryTimer = null;
    let storyRefreshTimer = null;
    const progressStoryViewsPending = new Set();
    // Stories this device has opened, kept so the gray "seen" ring survives reloads.
    const VIEWED_STORIES_KEY = 'brotein-viewed-stories';
    const viewedStoryIds = new Set((() => {
        try {
            const saved = JSON.parse(localStorage.getItem(VIEWED_STORIES_KEY) || '[]');
            return Array.isArray(saved) ? saved : [];
        } catch (e) { return []; }
    })());
    function rememberViewedStory(id) {
        viewedStoryIds.add(id);
        try {
            localStorage.setItem(VIEWED_STORIES_KEY, JSON.stringify([...viewedStoryIds].slice(-300)));
        } catch (e) {}
    }
    let scope = 'friends';  // whose posts the feed shows: 'friends' or 'all'
    const SCOPE_KEY = 'brotein-feed-scope';
    const DEFAULT_SCOPE_KEY = 'brotein-feed-default';  // the scope worked out last visit
    let feedSeq = 0;
    let openWith = '';
    let replyTarget = null;
    let activeReplySwipe = null;
    let lastMessageId = 0;
    let lastReactionState = null;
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

    // The 💪 just given, so a redraw of the thread while its chip is still
    // popping carries the pop on from where it was instead of starting again.
    let reactionPop = null;   // { id, at }
    const REACTION_POP_MS = 450;
    function reactionPopAttrs(messageId) {
        if (!reactionPop || reactionPop.id !== String(messageId)) return '';
        const elapsed = Date.now() - reactionPop.at;
        return elapsed < REACTION_POP_MS ? ' is-pop" style="animation-delay: -' + elapsed + 'ms' : '';
    }

    // A small 💪 rising from where the message was double-clicked, with a ring
    // of sparks. On the page, not the bubble, so a redraw can't cut it short.
    function reactionBurst(x, y) {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const burst = document.createElement('span');
        burst.className = 'reaction-burst';
        burst.setAttribute('aria-hidden', 'true');
        burst.style.left = x + 'px';
        burst.style.top = y + 'px';
        burst.innerHTML = '<b>💪</b>' + '<i></i>'.repeat(6);
        document.body.appendChild(burst);
        setTimeout(() => burst.remove(), 700);
    }

    function chatReactionHtml(count, reacted, messageId) {
        if (!count) return '';
        return '<span class="chat-reaction' + (reacted ? ' is-reacted' : '') + (reacted ? reactionPopAttrs(messageId) : '') +
            '" role="img" aria-label="' + count + ' bicep reaction' + (count === 1 ? '' : 's') +
            '" title="Double-click a message to react with 💪">💪' +
            (count > 1 ? '<span>' + count + '</span>' : '') + '</span>';
    }

    function chatMessagePreview(body) {
        const parsed = parseChatBody(body);
        return parsed.text ? parsed.text.slice(0, 60) : parsed.gifIds.length ? 'GIF' : '';
    }

    function messageReplyHtml(reply) {
        if (!reply) return '';
        // The violet look names them as the chat's head does.
        const them = VIOLET ? friends.find((f) => f.username === openWith) : null;
        const author = reply.mine ? 'You' : (them && them.name) || openWith;
        const preview = chatMessagePreview(reply.body) || 'Message';
        return '<div class="message-reply"><span class="message-reply__author">' + escapeHtml(author) +
            '</span><span class="message-reply__text">' + escapeHtml(preview) + '</span></div>';
    }

    const storyReplyUrls = new Map();

    async function signStoryReplyImages(rows) {
        await Promise.all(rows.map(async (row) => {
            const path = row.story_image_path;
            if (!row.is_story_reply || !path || storyReplyUrls.has(path)) return;
            const { data, error } = await db.storage.from('progress-stories').createSignedUrl(path, 60 * 60);
            if (!error && data?.signedUrl) storyReplyUrls.set(path, data.signedUrl);
        }));
    }

    function storyReplyHtml(row) {
        if (!row.is_story_reply) return '';
        const label = row.mine ? 'You replied to their story' : 'Replied to your story';
        const url = row.story_image_path ? storyReplyUrls.get(row.story_image_path) : '';
        const thumb = url
            ? '<img class="story-reply__thumb" src="' + escapeHtml(url) + '" alt="Story you replied to" loading="lazy">'
            : '<span class="story-reply__thumb is-expired">Story expired</span>';
        return '<div class="story-reply"><span class="story-reply__label">' + label + '</span>' + thumb + '</div>';
    }

    function renderReplyComposer() {
        const preview = $('replyPreview');
        if (!preview) return;
        preview.hidden = !replyTarget;
        preview.innerHTML = replyTarget
            ? messageReplyHtml(replyTarget) + '<button type="button" data-cancel-reply aria-label="Cancel reply" title="Cancel reply"><i class="ph ph-x" aria-hidden="true"></i></button>'
            : '';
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
            '<a class="av" data-avatar="' + escapeHtml(person.username) + '" data-avatar-url="' + escapeHtml(person.avatar_url || '') + '" href="/html/profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(initials(person.name, person.username)) + '</a></span>';
    }

    function profileLink(person) {
        return '<a class="who-link" href="/html/profile.html?u=' + encodeURIComponent(person.username) + '">' +
            escapeHtml(person.name || person.username) + '</a>' + tierBadge(person.username);
    }

    // The flame beside a name: an empty slot that streak.js fills in for
    // whoever it names, the same way avatars.js fills in faces.
    function tierBadge(username) {
        return window.BroteinStreak ? window.BroteinStreak.badge(username) : '';
    }

    // Violet look only. Dates read day/month everywhere: 27/10.
    function dayMonth(date) {
        return String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0');
    }

    function lang() {
        return window.BroteinI18n ? window.BroteinI18n.getLanguage() : undefined;
    }

    // Text this script composes, translated whole through i18n.js (keyed by
    // the English), then filled in: "12-day streak" from "{n}-day streak".
    function t(text) {
        return window.BroteinI18n ? window.BroteinI18n.t(text) : text;
    }
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }
    // i18n.js is deferred and has run by DOMContentLoaded. The friends row and
    // the feed wait for it before drawing, so lines built with fill() are not
    // left in English when the data comes back first; the requests never wait.
    const i18nReady = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });

    // Violet look only: when a chat's last message came, for its row in the
    // list. The time today, then Yesterday, the weekday within the week,
    // then the date.
    function chatWhen(value) {
        const date = new Date(value);
        if (!value || Number.isNaN(date.getTime())) return '';
        const now = new Date();
        const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) -
            new Date(date.getFullYear(), date.getMonth(), date.getDate())) / 864e5);
        if (days <= 0) return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
        if (days === 1) return 'Yesterday';
        if (days < 7) return date.toLocaleDateString(lang(), { weekday: 'short' });
        return dayMonth(date);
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
                    : escapeHtml(fill('ticked off {weekday}’s workout', { weekday: day.toLocaleDateString(lang(), { weekday: 'long' }) }));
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
                return escapeHtml(fill(n === 1 ? 'rated a gym 1 star' : 'rated a gym {n} stars', { n }));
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
        const face = '<a class="av" data-avatar="' + escapeHtml(reply.username) + '" data-avatar-url="' + escapeHtml(reply.avatar_url || '') + '" href="/html/profile.html?u=' + encodeURIComponent(reply.username) + '" tabindex="-1">' +
            escapeHtml(initials(reply.name, reply.username)) + '</a>';
        // The heart only once the database gives replies their ids
        // (supabase/reply-likes-migration.sql).
        const hasId = reply.id != null;
        const liked = Boolean(reply.liked_by_me);
        const heart = hasId
            ? '<button type="button" class="reply-like' + (liked ? ' is-liked' : '') + '" data-reply-like="' + Number(reply.id) + '" aria-pressed="' + liked + '" aria-label="' + (liked ? 'Liked' : 'Like') + '" title="' + (liked ? 'Liked' : 'Like') + '">' +
                '<i class="ph ph-heart" aria-hidden="true"></i><span data-reply-like-count>' + (Number(reply.like_count) || 0) + '</span></button>'
            : '';
        return '<div class="post-reply"' + (hasId ? ' data-reply="' + Number(reply.id) + '"' : '') + '>' + face + '<div><div class="post-reply-head">' + profileLink(reply) +
            '<span>' + escapeHtml(ago(reply.created_at)) + '</span>' + heart + '</div><p>' + escapeHtml(reply.body) + '</p></div></div>';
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
            ready,   // the friends list, when the feed starts before it (empty-state wording)
            i18nReady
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
                    ? '<div class="empty-card"><b>Quiet for now.</b><p>Write something above, or switch to Everyone to see what the rest of HAVOC is saying.</p></div>'
                    : '<div class="empty-card"><b>No friends yet.</b><p>Find people by their username, or switch to Everyone to see what the rest of HAVOC is saying.</p></div>');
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
            : 'Report submitted. Thank you for helping keep HAVOC safe.';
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
            console.warn('GIPHY search needs an API key: set BROTEIN_GIPHY_API_KEY in supabase-client.js.');
            status.textContent = t('GIFs are not available right now.');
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

    // The box's smallest height comes from the stylesheet (one line, which is
    // taller in the phone layout's big type); this only lets it grow.
    function grow() {
        postText.style.height = 'auto';
        postText.style.height = postText.scrollHeight + 'px';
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

    // A heart, on a post or a reply: the database flips it and says which way
    // it went. onlyLike (a double tap) never takes a like back.
    async function toggleLike(button, rpc, args, countSelector, onlyLike) {
        if (button.disabled) return;
        const wasLiked = button.getAttribute('aria-pressed') === 'true';
        if (onlyLike && wasLiked) return;
        button.disabled = true;
        const { data, error } = await db.rpc(rpc, args);
        button.disabled = false;
        if (error) {
            const message = error.code === 'PGRST202'
                ? (rpc === 'toggle_post_like'
                    ? 'Likes are not enabled in the database yet. Run supabase/post-likes-migration.sql in Supabase SQL Editor, then retry.'
                    : 'Liking replies needs the latest database update (supabase/reply-likes-migration.sql).')
                : 'Could not update the like: ' + error.message;
            window.alert(message);
            return;
        }
        const isLiked = Boolean(data);
        const count = button.querySelector(countSelector);
        count.textContent = Math.max(0, (Number(count.textContent) || 0) + (isLiked === wasLiked ? 0 : isLiked ? 1 : -1));
        button.setAttribute('aria-pressed', String(isLiked));
        button.classList.toggle('is-liked', isLiked);
        button.setAttribute('aria-label', isLiked ? 'Liked' : 'Like');
        button.title = isLiked ? 'Liked' : 'Like';
    }
    const likePost = (button, onlyLike) => toggleLike(button, 'toggle_post_like', { p_post_id: Number(button.dataset.like) }, '[data-like-count]', onlyLike);
    const likeReply = (button, onlyLike) => toggleLike(button, 'toggle_reply_like', { p_reply_id: Number(button.dataset.replyLike) }, '[data-reply-like-count]', onlyLike);

    // A heart that pops where you double-tapped; nothing with reduced motion.
    function likeBurst(x, y, small) {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const heart = document.createElement('span');
        heart.className = 'like-burst' + (small ? ' is-small' : '');
        heart.setAttribute('aria-hidden', 'true');
        heart.style.left = x + 'px';
        heart.style.top = y + 'px';
        heart.innerHTML = '<i class="ph ph-heart"></i>';
        document.body.appendChild(heart);
        setTimeout(() => heart.remove(), 750);
    }

    // Double tap (or double click) a post or a reply to like it. Taps on
    // buttons, links, names and the reply box are left alone; a tap in the
    // replies panel that isn't on a reply does nothing.
    let lastTap = null;
    document.addEventListener('click', (event) => {
        const target = event.target;
        const reply = target.closest('.feed [data-reply]');
        const post = target.closest('.feed [data-post]');
        const ignored = target.closest('a, button, input, textarea, select, label, form') ||
            (!reply && target.closest('[data-reply-panel]'));
        const spot = ignored ? null : (reply || post);
        if (!spot) { lastTap = null; return; }
        const now = Date.now();
        if (lastTap && lastTap.spot === spot && now - lastTap.at < 350 &&
            Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 40) {
            lastTap = null;
            if (window.getSelection) window.getSelection().removeAllRanges();
            const button = reply ? reply.querySelector('[data-reply-like]') : post.querySelector('[data-like]');
            if (!button) return;
            likeBurst(event.clientX, event.clientY, Boolean(reply));
            if (reply) likeReply(button, true);
            else likePost(button, true);
            return;
        }
        lastTap = { spot, at: now, x: event.clientX, y: event.clientY };
    });

    document.addEventListener('click', async (event) => {
        const like = event.target.closest('[data-like]');
        if (like) {
            await likePost(like, false);
            return;
        }
        const replyLike = event.target.closest('[data-reply-like]');
        if (replyLike) {
            await likeReply(replyLike, false);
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
            announce();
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
        announce();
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

    // "Your duel with {name} is over": the name sits inside the sentence, so
    // the row is put together from the translated sentence (name escaped).
    function duelResultCopy(name) {
        const sentence = window.BroteinI18n ? window.BroteinI18n.t('Your duel with {name} is over') : 'Your duel with {name} is over';
        const [before, after = ''] = sentence.split('{name}');
        return '<span data-no-translate>' + escapeHtml(before) + '<b>' + name + '</b>' + escapeHtml(after) + '</span>';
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
            // i18n.js is deferred: wait for it, so a duel result's sentence is put together in your language.
            if (document.readyState === 'loading') await new Promise((resolve) => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
            const icons = {
                like: ['heart', 'liked your post'],
                reply: ['chat-circle-text', 'replied to your post'],
                message: ['envelope-simple', 'sent you a message'],
                friend_request: ['user-plus', 'sent you a friend request'],
                duel_challenge: ['sword', 'wants a duel next week'],
                duel_accepted: ['sword', 'accepted your duel'],
                duel_result: ['sword', '']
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
                        ? '/html/social.html#messages/' + encodeURIComponent(item.actor_username)
                        : item.notification_type === 'friend_request'
                            ? '/html/social.html#people'
                            : /^duel_/.test(String(item.notification_type)) ? '/html/duels.html' : '/html/home.html#feedList';
                    const copy = item.notification_type === 'duel_result' ? duelResultCopy(name) : '<span><b>' + name + '</b> ' + description + '</span>';
                    return '<a class="notification-item" role="listitem" href="' + escapeHtml(href) + '">' +
                        '<span class="notification-icon" aria-hidden="true"><i class="ph ph-' + icon + '"></i></span>' +
                        '<span class="notification-copy">' + copy + when + '</span></a>';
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
            window.alert(t('The request was accepted, but HAVOC could not confirm the friendship in your friends list. Refresh the page and check again.'));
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
                // Violet look: the ring and the bold preview follow the count.
                if (VIOLET) button.classList.toggle('has-unread', unread > 0);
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
            return '<a class="inbox-row" href="/html/social.html#messages/' + encodeURIComponent(friend.username) + '">' +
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
            // A first load that failed is over once a poll gets through.
            friendsLoaded = true;
            friendsError = null;
            const newlyUnread = updatedFriends.filter((friend) =>
                (Number(friend.unread) || 0) > (previousUnread.get(String(friend.username || '').toLowerCase()) || 0));
            friends = updatedFriends;
            updateUnreadUi(friends);
            // The violet look keeps the list beside an open chat on a computer,
            // so it is redrawn then too (the new message, its time, the ring).
            if (onSocialPage && !$('viewMessages').hidden && (!openWith || VIOLET)) {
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
        // The streak's own flame picture (tiers carry a picture now, not an icon name).
        const mark = window.BroteinStreak && window.BroteinStreak.tierIcon
            ? window.BroteinStreak.tierIcon(Number(s.current))
            : '<i class="ph ph-fire" aria-hidden="true"></i>';
        return '<span class="fr-streak' + (s.at_risk ? ' is-risk' : '') + '" title="' + escapeHtml(fill(s.at_risk ? '{n}-day streak, not trained yet today' : '{n}-day streak', { n: Number(s.current) })) + '">' +
            mark + Number(s.current) + '</span>';
    }

    function renderFriendsRow() {
        const row = $('friendsRow');
        if (!row) return;
        const selfKey = String(me?.username || '').toLowerCase();
        const ownStories = progressStoriesByUsername[selfKey] || [];
        const selfName = escapeHtml(String(me?.name || me?.username || 'You').split(' ')[0]);
        const selfAvatar = escapeHtml(me?.username || me?.id || 'you');
        const selfHasStory = ownStories.length > 0;
        const selfHasUnseenStory = ownStories.some((story) => !story.viewed_by_me);
        const selfHasSeenStory = selfHasStory && !selfHasUnseenStory;
        // Your story leads the row, split from your friends by a line: an
        // accent tile that posts one, or once you have one, your face with
        // its ring (tap to watch) and a small + on it to post another.
        // The violet look writes popup titles in sentence case.
        const storyNewLabel = VIOLET ? 'Post a progress pic' : 'Post a Progress Pic';
        const storyNew = (cls, icon) => '<button type="button" class="' + cls + '" data-story-new aria-label="' + storyNewLabel + '" title="' + storyNewLabel + '" aria-haspopup="dialog" aria-controls="progressStoryCompose">' + icon + '</button>';
        const plusIcon = '<i class="ph ph-plus" aria-hidden="true"></i>';
        // Two progress pics fanned out, a + on the top one.
        const stackIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.2" y="6.2" width="11.5" height="14" rx="2" transform="rotate(-8 9 13)" opacity="0.6"/><rect x="8.5" y="3.5" width="12" height="15" rx="2" transform="rotate(6 14.5 11)"/><path d="M14.6 8.4v5M12.1 10.9h5" transform="rotate(6 14.5 11)"/></svg>';
        const ownStory = (selfHasStory
            ? '<div class="fr story-self"><div class="story-self__pic">' +
                '<button type="button" class="story-self__avatar has-story' + (selfHasSeenStory ? ' is-seen' : '') +
                '" data-own-story data-has-story="true" aria-label="View your progress story">' +
                '<span class="av" data-avatar="' + selfAvatar + '" data-avatar-url="' + escapeHtml(me?.avatar_url || '') + '">' +
                escapeHtml(initials(me?.name, me?.username || 'You')) + '</span></button>' +
                storyNew('story-self__add', plusIcon) + '</div>' +
                '<div class="story-self__label"><b>' + selfName + '</b></div></div>'
            : '<div class="fr story-self">' + storyNew('story-new', stackIcon) +
                '<div class="story-self__label"><b>Your story</b></div></div>') +
            '<span class="fr-split" aria-hidden="true"></span>';
        const hasUnseenStory = (friend) => (progressStoriesByUsername[String(friend.username).toLowerCase()] || [])
            .some((story) => !story.viewed_by_me);
        const orderedFriends = friends
            .map((friend, index) => ({ friend, index, unseen: hasUnseenStory(friend) }))
            .sort((a, b) => Number(b.unseen) - Number(a.unseen) || a.index - b.index)
            .map((entry) => entry.friend);
        row.innerHTML = ownStory + orderedFriends.map((friend) => {
            const username = escapeHtml(friend.username);
            const friendStories = progressStoriesByUsername[String(friend.username).toLowerCase()] || [];
            const hasStory = friendStories.length > 0;
            const hasUnseenStory = friendStories.some((story) => !story.viewed_by_me);
            const hasSeenStory = hasStory && !hasUnseenStory;
            return '<button type="button" class="fr' + (Number(friend.unread) > 0 ? ' has-new' : '') +
                (hasStory ? ' has-story' : '') + (hasSeenStory ? ' is-seen' : '') +
                '" data-open="' + username + '"' +
                (hasStory ? ' data-story-open="true"' : '') +
                ' title="' + escapeHtml(fill(hasStory ? "View {name}'s progress story" : 'Message {name}', { name: friend.username })) + '">' +
                '<span class="presence-avatar" data-presence="' + username + '"><span class="av" data-avatar="' +
                username + '" data-avatar-url="' + escapeHtml(friend.avatar_url || '') + '">' + escapeHtml(initials(friend.name, friend.username)) + '</span></span>' +
                '<b>' + escapeHtml((friend.name || friend.username).split(' ')[0]) + '</b>' +
                friendStreakHtml(friend.username) + '</button>';
        }).join('') + '<a class="fr add" href="/html/social.html#people" title="Find people"><span class="av">+</span><b>Add</b></a>';
    }

    async function loadProgressStories() {
        if (!$('friendsRow') || !me?.id) return;
        if (progressStoriesLoading) {
            progressStoriesRefreshQueued = true;
            return;
        }
        progressStoriesLoading = true;
        progressStoriesRefreshQueued = false;
        const currentStoryId = $('progressStoryViewer')?.open
            ? progressStories[storyViewerIndex]?.id
            : null;
        try {
            const { data, error } = await db.rpc('list_progress_stories');
            if (error) {
                console.warn('Could not load progress stories:', error.message);
                return;
            }

            const existingUrls = new Map(progressStories.map((story) => [story.id, story.image_url]));
            const signedRows = await Promise.all((data || []).map(async (story) => {
                const existingUrl = existingUrls.get(story.id);
                if (existingUrl) return { ...story, image_url: existingUrl };
                const { data: signed, error: signedError } = await db.storage
                    .from('progress-stories')
                    .createSignedUrl(story.image_path, 24 * 60 * 60);
                if (signedError) {
                    console.warn('Could not load a progress story image:', signedError.message);
                    return null;
                }
                return { ...story, image_url: signed.signedUrl };
            }));
            progressStories = signedRows.filter(Boolean).map((story) =>
                viewedStoryIds.has(story.id) ? { ...story, viewed_by_me: true } : story);
            progressStoriesByUsername = Object.create(null);
            progressStories.forEach((story) => {
                const key = String(story.username || '').toLowerCase();
                (progressStoriesByUsername[key] ||= []).push(story);
            });
            renderFriendsRow();
            applyPresence(Object.values(presenceByUsername));

            if (currentStoryId) {
                const refreshedIndex = progressStories.findIndex((story) => story.id === currentStoryId);
                if (refreshedIndex < 0) {
                    $('progressStoryViewer').close();
                } else {
                    storyViewerIndex = refreshedIndex;
                    renderProgressStory();
                }
            }
        } catch (error) {
            console.warn('Could not refresh progress stories:', error);
        } finally {
            progressStoriesLoading = false;
            if (progressStoriesRefreshQueued) void loadProgressStories();
        }
    }

    function showProgressStoryComposer() {
        const dialog = $('progressStoryCompose');
        if (!dialog || dialog.open) return;
        // The violet look writes popup titles in sentence case, like its other sheets.
        if (VIOLET && $('progressStoryComposeTitle')) $('progressStoryComposeTitle').textContent = 'Post a progress pic';
        setStoryStatus('');
        dialog.showModal();
        syncStoryStageSize();
    }


    function resetProgressStoryComposer() {
        if (storyPreviewUrl) URL.revokeObjectURL(storyPreviewUrl);
        storyPreviewUrl = '';
        storyUploadFile = null;
        $('progressStoryForm')?.reset();
        $('progressStoryPreview').removeAttribute('src');
        resetStoryText();
        syncStoryEditor();
        $('progressStoryUpload').disabled = true;
        setStoryStatus('');
    }

    // Text on the photo. x and y are where the middle of the text sits, as a share
    // of the photo; size is the height of the type as a share of its width. The
    // preview and cropProgressPhoto both draw from these, so they match.
    const STORY_WIDTH = 1080;
    const STORY_HEIGHT = 1920;
    const STORY_FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';
    const STORY_TEXT_MIN_SIZE = 0.04;
    const STORY_TEXT_MAX_SIZE = 0.16;
    const STORY_TEXT_DEFAULTS = { x: 0.5, y: 0.5, size: 0.07, color: '#ffffff', background: false };
    const storyText = { text: '', editing: false, ...STORY_TEXT_DEFAULTS };
    const storyTextPointers = new Map();
    let storyTextGesture = null;
    let storyMeasureContext = null;

    function clampNumber(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function setStoryStatus(message, isError) {
        const status = $('progressStoryStatus');
        status.textContent = message || '';
        status.classList.toggle('is-error', Boolean(message && isError));
    }

    function syncStoryStageSize(width) {
        const stage = $('progressStoryStage');
        const size = width || stage?.offsetWidth;
        if (size) stage.style.setProperty('--story-px', size + 'px');
    }

    if (window.ResizeObserver && $('progressStoryStage')) {
        new ResizeObserver((entries) => syncStoryStageSize(entries[0].contentRect.width))
            .observe($('progressStoryStage'));
    }

    function resetStoryText() {
        Object.assign(storyText, { text: '', editing: false }, STORY_TEXT_DEFAULTS);
        $('progressStoryText').value = '';
        $('progressStoryEditBox').dataset.value = '';
        $('progressStoryTextLayer').classList.remove('is-dragging');
        storyTextPointers.clear();
        storyTextGesture = null;
    }

    // Breaks the text into the lines it is drawn in, at the size of the finished
    // 1080-wide image. The preview prints these same lines without wrapping.
    function layoutStoryText(text, size) {
        if (!storyMeasureContext) storyMeasureContext = document.createElement('canvas').getContext('2d');
        const context = storyMeasureContext;
        if (!context) throw new Error('Your browser could not prepare the photo.');
        const fontPx = size * STORY_WIDTH;
        context.font = '700 ' + fontPx + 'px ' + STORY_FONT;
        const maxWidth = STORY_WIDTH * 0.9 - fontPx;
        const lines = [];
        String(text).replace(/\r\n?/g, '\n').split('\n').forEach((paragraph) => {
            let line = '';
            paragraph.split(/\s+/).filter(Boolean).forEach((word) => {
                const candidate = line ? line + ' ' + word : word;
                if (context.measureText(candidate).width <= maxWidth) {
                    line = candidate;
                    return;
                }
                if (line) {
                    lines.push(line);
                    line = '';
                }
                if (context.measureText(word).width <= maxWidth) {
                    line = word;
                    return;
                }
                // One word wider than the photo: split it wherever it fits.
                Array.from(word).forEach((character) => {
                    if (line && context.measureText(line + character).width > maxWidth) {
                        lines.push(line);
                        line = character;
                    } else {
                        line += character;
                    }
                });
            });
            lines.push(line);
        });
        const textWidth = Math.max(0, ...lines.map((line) => context.measureText(line).width));
        return { lines, fontPx, textWidth };
    }

    function applyStoryTextStyle(element) {
        element.style.setProperty('--story-text-size', String(storyText.size));
        element.style.color = storyText.color;
        element.classList.toggle('has-background', storyText.background);
    }

    function positionStoryText() {
        const layer = $('progressStoryTextLayer');
        layer.style.left = storyText.x * 100 + '%';
        layer.style.top = storyText.y * 100 + '%';
    }

    // Moves the text's middle to x, y but keeps its whole box on the photo.
    function placeStoryText(x, y) {
        let halfWidth = 0;
        let halfHeight = 0;
        if (storyText.text) {
            const { lines, fontPx, textWidth } = layoutStoryText(storyText.text, storyText.size);
            halfWidth = Math.min(0.5, (textWidth + fontPx) / STORY_WIDTH / 2);
            halfHeight = Math.min(0.5, (lines.length * fontPx * 1.25 + fontPx * 0.5) / STORY_HEIGHT / 2);
        }
        storyText.x = clampNumber(x, halfWidth, 1 - halfWidth);
        storyText.y = clampNumber(y, halfHeight, 1 - halfHeight);
    }

    function renderStoryText() {
        const layer = $('progressStoryTextLayer');
        const visible = Boolean(storyUploadFile && storyText.text && !storyText.editing);
        layer.hidden = !visible;
        applyStoryTextStyle($('progressStoryEditBox'));
        if (!visible) return;
        applyStoryTextStyle(layer);
        layer.textContent = layoutStoryText(storyText.text, storyText.size).lines.join('\n');
        positionStoryText();
    }

    // Shows what the editor can do right now: before a photo there is only the
    // picker, then the Aa button, and the color, background and size controls
    // once there is text to style.
    function syncStoryEditor() {
        const hasPhoto = Boolean(storyUploadFile);
        const editing = storyText.editing;
        $('progressStoryChoose').hidden = hasPhoto;
        $('progressStoryPreview').hidden = !hasPhoto;
        $('progressStoryChange').hidden = !hasPhoto || editing;
        $('progressStoryTextButton').hidden = !hasPhoto || editing;
        $('progressStoryEditLayer').hidden = !editing;
        $('progressStoryTextControls').hidden = !hasPhoto || !(editing || storyText.text);
        $('progressStoryTextButton').setAttribute('aria-label', storyText.text ? 'Edit text' : 'Add text');
        $('progressStoryTextButton').title = storyText.text ? 'Edit text' : 'Add text';
        const color = storyText.color.toLowerCase();
        let presetColor = false;
        document.querySelectorAll('[data-story-color]').forEach((button) => {
            const selected = button.dataset.storyColor === color;
            presetColor = presetColor || selected;
            button.setAttribute('aria-pressed', String(selected));
        });
        $('progressStoryCustomColor').classList.toggle('is-active', !presetColor);
        $('progressStoryCustomColor').style.setProperty('--swatch', color);
        $('progressStoryTextColor').value = color;
        $('progressStoryTextBackground').setAttribute('aria-pressed', String(storyText.background));
        $('progressStorySize').value = String(storyText.size);
        const locked = storyUploadBusy;
        $('progressStoryChange').disabled = locked;
        $('progressStoryTextButton').disabled = locked;
        $('progressStoryTextDone').disabled = locked;
        $('progressStoryTextControls').querySelectorAll('button, input').forEach((control) => { control.disabled = locked; });
        renderStoryText();
    }

    function startStoryTextEdit() {
        if (!storyUploadFile || storyUploadBusy || storyText.editing) return;
        const field = $('progressStoryText');
        storyText.editing = true;
        field.value = storyText.text;
        $('progressStoryEditBox').dataset.value = field.value;
        setStoryStatus('');
        syncStoryEditor();
        field.focus({ preventScroll: true });
        field.setSelectionRange(field.value.length, field.value.length);
    }

    function finishStoryTextEdit() {
        if (!storyText.editing) return;
        storyText.text = $('progressStoryText').value.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        storyText.editing = false;
        placeStoryText(storyText.x, storyText.y);
        syncStoryEditor();
        setStoryStatus(storyText.text ? 'Drag to move. Pinch or use the slider to resize.' : '');
        if (!$('progressStoryTextButton').hidden) $('progressStoryTextButton').focus({ preventScroll: true });
    }

    function removeStoryText() {
        storyText.text = '';
        storyText.editing = false;
        storyText.x = STORY_TEXT_DEFAULTS.x;
        storyText.y = STORY_TEXT_DEFAULTS.y;
        $('progressStoryText').value = '';
        $('progressStoryEditBox').dataset.value = '';
        setStoryStatus('');
        syncStoryEditor();
    }

    function setStoryTextSize(size) {
        storyText.size = clampNumber(size, STORY_TEXT_MIN_SIZE, STORY_TEXT_MAX_SIZE);
        placeStoryText(storyText.x, storyText.y);
        syncStoryEditor();
    }

    $('progressStoryTextButton')?.addEventListener('click', startStoryTextEdit);
    $('progressStoryTextDone')?.addEventListener('click', finishStoryTextEdit);
    $('progressStoryTextRemove')?.addEventListener('click', removeStoryText);
    $('progressStoryChange')?.addEventListener('click', () => {
        if (!storyUploadBusy) $('progressStoryFile').click();
    });
    $('progressStoryEditLayer')?.addEventListener('click', (event) => {
        if (event.target === event.currentTarget) finishStoryTextEdit();
    });
    $('progressStoryText')?.addEventListener('input', (event) => {
        $('progressStoryEditBox').dataset.value = event.target.value;
    });
    $('progressStoryText')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        finishStoryTextEdit();
    });
    document.querySelectorAll('[data-story-color]').forEach((button) => {
        button.addEventListener('click', () => {
            storyText.color = button.dataset.storyColor;
            syncStoryEditor();
        });
    });
    $('progressStoryTextColor')?.addEventListener('input', (event) => {
        storyText.color = event.target.value;
        syncStoryEditor();
    });
    $('progressStoryTextBackground')?.addEventListener('click', () => {
        storyText.background = !storyText.background;
        syncStoryEditor();
    });
    $('progressStorySize')?.addEventListener('input', (event) => {
        const size = parseFloat(event.target.value);
        if (Number.isFinite(size)) setStoryTextSize(size);
    });

    // Drag the text with one finger or the mouse, pinch with two to resize.
    // Tapping it without moving opens it for editing.
    function beginStoryTextGesture() {
        const points = [...storyTextPointers.values()];
        storyTextGesture = {
            x: storyText.x,
            y: storyText.y,
            size: storyText.size,
            origin: points[0] || null,
            distance: points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0,
            moved: storyTextGesture ? storyTextGesture.moved : false,
            startedAt: storyTextGesture ? storyTextGesture.startedAt : Date.now()
        };
    }

    $('progressStoryTextLayer')?.addEventListener('pointerdown', (event) => {
        if (storyUploadBusy || storyText.editing || storyTextPointers.size >= 2) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        const layer = event.currentTarget;
        try { layer.setPointerCapture(event.pointerId); } catch (error) {}
        layer.focus({ preventScroll: true });
        layer.classList.add('is-dragging');
        storyTextPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        beginStoryTextGesture();
    });

    $('progressStoryTextLayer')?.addEventListener('pointermove', (event) => {
        if (!storyTextGesture || !storyTextPointers.has(event.pointerId)) return;
        storyTextPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const rect = $('progressStoryStage').getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const points = [...storyTextPointers.values()];
        if (points.length > 1 && storyTextGesture.distance > 0) {
            const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
            storyTextGesture.moved = true;
            setStoryTextSize(storyTextGesture.size * distance / storyTextGesture.distance);
        } else if (storyTextGesture.origin) {
            const dx = event.clientX - storyTextGesture.origin.x;
            const dy = event.clientY - storyTextGesture.origin.y;
            if (Math.hypot(dx, dy) > 4) storyTextGesture.moved = true;
            if (!storyTextGesture.moved) return;
            placeStoryText(storyTextGesture.x + dx / rect.width, storyTextGesture.y + dy / rect.height);
            positionStoryText();
        }
    });

    function endStoryTextPointer(event) {
        if (!storyTextPointers.has(event.pointerId)) return;
        storyTextPointers.delete(event.pointerId);
        const layer = event.currentTarget;
        try { layer.releasePointerCapture(event.pointerId); } catch (error) {}
        if (storyTextPointers.size) {
            beginStoryTextGesture();
            return;
        }
        const gesture = storyTextGesture;
        storyTextGesture = null;
        layer.classList.remove('is-dragging');
        if (event.type === 'pointerup' && gesture && !gesture.moved && Date.now() - gesture.startedAt < 500) {
            startStoryTextEdit();
        }
    }

    $('progressStoryTextLayer')?.addEventListener('pointerup', endStoryTextPointer);
    $('progressStoryTextLayer')?.addEventListener('pointercancel', endStoryTextPointer);

    $('progressStoryTextLayer')?.addEventListener('wheel', (event) => {
        if (storyUploadBusy) return;
        event.preventDefault();
        setStoryTextSize(storyText.size * (event.deltaY < 0 ? 1.06 : 1 / 1.06));
    }, { passive: false });

    $('progressStoryTextLayer')?.addEventListener('keydown', (event) => {
        if (storyUploadBusy) return;
        const step = event.shiftKey ? 0.05 : 0.01;
        const nudges = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (nudges[event.key]) {
            event.preventDefault();
            placeStoryText(storyText.x + nudges[event.key][0], storyText.y + nudges[event.key][1]);
            positionStoryText();
        } else if (event.key === '+' || event.key === '=') {
            event.preventDefault();
            setStoryTextSize(storyText.size * 1.08);
        } else if (event.key === '-' || event.key === '_') {
            event.preventDefault();
            setStoryTextSize(storyText.size / 1.08);
        } else if (event.key === 'Enter') {
            event.preventDefault();
            startStoryTextEdit();
        }
    });

    $('friendsRow')?.addEventListener('click', (event) => {
        if (event.target.closest('[data-story-new]')) {
            showProgressStoryComposer();
            return;
        }
        const ownStory = event.target.closest('[data-own-story]');
        if (ownStory) {
            if (ownStory.dataset.hasStory === 'true') openProgressStory(me?.username);
            else showProgressStoryComposer();
            return;
        }
        const storyButton = event.target.closest('[data-story-open]');
        if (storyButton) {
            openProgressStory(storyButton.dataset.open);
            return;
        }
        const chatButton = event.target.closest('[data-open]');
        if (chatButton) openThread(chatButton.dataset.open);
    });

    $('progressStoryFile')?.addEventListener('change', (event) => {
        const file = event.target.files?.[0];
        const supported = ['image/jpeg', 'image/png', 'image/webp'];
        if (!file) return;
        if (!supported.includes(file.type)) {
            storyUploadFile = null;
            clearProgressPhotoPreview();
            setStoryStatus('Choose a JPEG, PNG or WebP photo.', true);
            event.target.value = '';
            $('progressStoryUpload').disabled = true;
            return;
        }
        if (file.size > 15 * 1024 * 1024) {
            storyUploadFile = null;
            clearProgressPhotoPreview();
            setStoryStatus('Choose a photo smaller than 15 MB.', true);
            event.target.value = '';
            $('progressStoryUpload').disabled = true;
            return;
        }
        if (storyPreviewUrl) URL.revokeObjectURL(storyPreviewUrl);
        storyUploadFile = file;
        storyPreviewUrl = URL.createObjectURL(file);
        $('progressStoryPreview').src = storyPreviewUrl;
        setStoryStatus('Your photo will be cropped to 9:16. Tap Aa to add text.');
        $('progressStoryUpload').disabled = false;
        syncStoryEditor();
    });

    function clearProgressPhotoPreview() {
        if (storyPreviewUrl) URL.revokeObjectURL(storyPreviewUrl);
        storyPreviewUrl = '';
        $('progressStoryPreview').removeAttribute('src');
        resetStoryText();
        syncStoryEditor();
    }

    function loadStoryImage(file) {
        return new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const image = new Image();
            image.onload = () => {
                URL.revokeObjectURL(url);
                resolve(image);
            };
            image.onerror = () => {
                URL.revokeObjectURL(url);
                reject(new Error('The selected photo could not be opened.'));
            };
            image.src = url;
        });
    }

    function fillRoundedRect(context, x, y, width, height, radius) {
        const corner = Math.min(radius, width / 2, height / 2);
        context.beginPath();
        context.moveTo(x + corner, y);
        context.arcTo(x + width, y, x + width, y + height, corner);
        context.arcTo(x + width, y + height, x, y + height, corner);
        context.arcTo(x, y + height, x, y, corner);
        context.arcTo(x, y, x + width, y, corner);
        context.closePath();
        context.fill();
    }

    // Paints the text into the photo with the same box the preview shows: padding
    // of 0.5em by 0.25em, 1.25em lines, centered on x and y.
    function drawStoryText(context, overlay) {
        const { lines, fontPx, textWidth } = layoutStoryText(overlay.text, overlay.size);
        const lineHeight = fontPx * 1.25;
        const padX = fontPx * 0.5;
        const padY = fontPx * 0.25;
        const boxWidth = textWidth + padX * 2;
        const boxHeight = lines.length * lineHeight + padY * 2;
        const left = overlay.x * STORY_WIDTH - boxWidth / 2;
        const top = overlay.y * STORY_HEIGHT - boxHeight / 2;
        context.save();
        context.font = '700 ' + fontPx + 'px ' + STORY_FONT;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        if (overlay.background) {
            context.fillStyle = '#000000';
            fillRoundedRect(context, left, top, boxWidth, boxHeight, fontPx * 0.3);
        } else {
            context.shadowColor = 'rgba(0, 0, 0, 0.55)';
            context.shadowBlur = fontPx * 0.12;
            context.shadowOffsetY = fontPx * 0.04;
        }
        context.fillStyle = overlay.color;
        lines.forEach((line, index) => {
            context.fillText(line, left + boxWidth / 2, top + padY + lineHeight * (index + 0.5));
        });
        context.restore();
    }

    async function cropProgressPhoto(file, overlay) {
        const image = await loadStoryImage(file);
        const targetRatio = 9 / 16;
        const sourceRatio = image.naturalWidth / image.naturalHeight;
        let sx = 0;
        let sy = 0;
        let sw = image.naturalWidth;
        let sh = image.naturalHeight;
        if (sourceRatio > targetRatio) {
            sw = sh * targetRatio;
            sx = (image.naturalWidth - sw) / 2;
        } else {
            sh = sw / targetRatio;
            sy = (image.naturalHeight - sh) / 2;
        }

        const canvas = document.createElement('canvas');
        canvas.width = STORY_WIDTH;
        canvas.height = STORY_HEIGHT;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Your browser could not prepare the photo.');
        context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

        if (overlay?.text) drawStoryText(context, overlay);

        const encode = (quality) => new Promise((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Your browser could not encode the photo.')), 'image/jpeg', quality);
        });
        let blob = await encode(0.86);
        if (blob.size > 8 * 1024 * 1024) blob = await encode(0.7);
        if (blob.size > 8 * 1024 * 1024) throw new Error('The cropped photo is too large to upload.');
        return blob;
    }

    $('progressStoryForm')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!storyUploadFile || !me?.id || storyUploadBusy) return;
        finishStoryTextEdit();
        const overlay = storyText.text ? { ...storyText } : null;
        storyUploadBusy = true;
        $('progressStoryUpload').disabled = true;
        $('progressStoryFile').disabled = true;
        syncStoryEditor();
        setStoryStatus('Preparing your 9:16 photo…');
        let imagePath = '';
        try {
            const photo = await cropProgressPhoto(storyUploadFile, overlay);
            imagePath = me.id + '/' + crypto.randomUUID() + '.jpg';
            setStoryStatus('Uploading your photo…');
            const { error: uploadError } = await db.storage.from('progress-stories').upload(imagePath, photo, {
                contentType: 'image/jpeg',
                cacheControl: '3600',
                upsert: false
            });
            if (uploadError) throw uploadError;

            const { error: createError } = await db.rpc('create_progress_story', { p_image_path: imagePath });
            if (createError) {
                const { error: cleanupError } = await db.storage.from('progress-stories').remove([imagePath]);
                if (cleanupError) console.error('Could not remove an unregistered story image:', cleanupError.message);
                throw createError;
            }
            resetProgressStoryComposer();
            $('progressStoryCompose').close();
            await loadProgressStories();
        } catch (error) {
            setStoryStatus('Could not upload your progress photo: ' + String(error?.message || error), true);
        } finally {
            storyUploadBusy = false;
            $('progressStoryFile').disabled = false;
            $('progressStoryUpload').disabled = !storyUploadFile;
            syncStoryEditor();
        }
    });

    document.querySelectorAll('[data-story-compose-cancel]').forEach((button) => {
        button.addEventListener('click', () => {
            if (storyUploadBusy) return;
            resetProgressStoryComposer();
            $('progressStoryCompose').close();
        });
    });
    $('progressStoryCompose')?.addEventListener('cancel', (event) => {
        if (storyText.editing) {
            event.preventDefault();
            finishStoryTextEdit();
            return;
        }
        if (!storyUploadBusy) resetProgressStoryComposer();
    });

    function renderProgressStory() {
        const story = progressStories[storyViewerIndex];
        if (!story) return;
        clearTimeout(storyExpiryTimer);
        const remaining = new Date(story.expires_at).getTime() - Date.now();
        if (remaining <= 0) {
            nextProgressStory();
            return;
        }
        void markProgressStoryViewed(story);
        const storyId = story.id;
        storyExpiryTimer = setTimeout(() => {
            if (progressStories[storyViewerIndex]?.id === storyId) nextProgressStory();
        }, remaining);
        const image = $('progressStoryImage');
        if (image.src !== story.image_url) image.src = story.image_url;
        image.alt = 'Progress photo shared by ' + (story.name || story.username);
        $('progressStoryAuthor').textContent = story.name || '@' + story.username;
        $('progressStoryAge').textContent = ago(story.created_at);
        $('progressStoryAvatar').dataset.avatar = story.username;
        $('progressStoryAvatar').textContent = initials(story.name, story.username);
        const likeButton = $('progressStoryLike');
        const ownStory = String(story.username).toLowerCase() === String(me?.username || '').toLowerCase();
        $('progressStoryReply').hidden = ownStory;
        $('progressStoryDelete').hidden = !ownStory;
        if (storyReplyStoryId !== story.id) {
            storyReplyStoryId = story.id;
            $('progressStoryReplyInput').value = '';
            $('progressStoryReplySend').hidden = true;
        }
        likeButton.setAttribute('aria-pressed', String(Boolean(story.liked_by_me)));
        likeButton.setAttribute('aria-label', story.liked_by_me ? 'Unlike progress story' : 'Like progress story');
        $('progressStoryPrevious').disabled = findProgressStoryIndex(-1) < 0;
        const nextIsClose = findProgressStoryIndex(1) < 0;
        $('progressStoryNext').setAttribute('aria-label', nextIsClose ? 'Close story' : 'Next story');
        $('progressStoryNext').title = nextIsClose ? 'Close story' : 'Next story';
        $('progressStoryNext').innerHTML = nextIsClose
            ? '<i class="ph ph-x" aria-hidden="true"></i>'
            : '<i class="ph ph-caret-right" aria-hidden="true"></i>';
        const upcomingStories = progressStories.slice(storyViewerIndex + 1)
            .filter((nextStory) => new Date(nextStory.expires_at).getTime() > Date.now())
            .slice(0, 2);
        upcomingStories.forEach((nextStory, offset) => {
            const number = offset + 1;
            const preview = $('progressStoryNeighbor' + (number === 1 ? 'One' : 'Two'));
            const previewImage = $('progressStoryNeighborImage' + (number === 1 ? 'One' : 'Two'));
            preview.hidden = false;
            preview.dataset.storyId = nextStory.id;
            preview.setAttribute('aria-label', 'View ' + (nextStory.name || '@' + nextStory.username) + '\'s story');
            previewImage.src = nextStory.image_url;
            previewImage.alt = '';
            $('progressStoryNeighborName' + (number === 1 ? 'One' : 'Two')).textContent =
                nextStory.name || '@' + nextStory.username;
        });
        for (let number = upcomingStories.length + 1; number <= 2; number += 1) {
            $('progressStoryNeighbor' + (number === 1 ? 'One' : 'Two')).hidden = true;
        }
        $('progressStoryViewerStatus').textContent = '';
    }

    async function markProgressStoryViewed(story) {
        if (story.viewed_by_me || progressStoryViewsPending.has(story.id)) return;
        progressStoryViewsPending.add(story.id);
        try {
            const { error } = await db.rpc('mark_progress_story_viewed', { p_story_id: story.id });
            if (error) console.warn('Could not mark progress story as viewed:', error.message);
            story.viewed_by_me = true;
            rememberViewedStory(story.id);
            renderFriendsRow();
            applyPresence(Object.values(presenceByUsername));
        } catch (error) {
            console.warn('Could not mark progress story as viewed:', error);
        } finally {
            progressStoryViewsPending.delete(story.id);
        }
    }

    function openProgressStory(username) {
        const key = String(username || '').toLowerCase();
        const index = progressStories.findIndex((story) => String(story.username).toLowerCase() === key);
        if (index < 0) {
            if (key === String(me?.username || '').toLowerCase()) showProgressStoryComposer();
            return;
        }
        storyViewerTap = null;
        storyViewerIndex = index;
        $('progressStoryViewer').showModal();
        renderProgressStory();
    }

    function findProgressStoryIndex(direction) {
        let index = storyViewerIndex + direction;
        while (index >= 0 && index < progressStories.length &&
            new Date(progressStories[index].expires_at).getTime() <= Date.now()) {
            index += direction;
        }
        return index >= 0 && index < progressStories.length ? index : -1;
    }

    function nextProgressStory() {
        const nextIndex = findProgressStoryIndex(1);
        if (nextIndex >= 0) {
            storyViewerIndex = nextIndex;
            renderProgressStory();
        } else {
            $('progressStoryViewer').close();
        }
    }

    $('progressStoryNext')?.addEventListener('click', nextProgressStory);
    ['One', 'Two'].forEach((suffix) => {
        $('progressStoryNeighbor' + suffix)?.addEventListener('click', (event) => {
            const storyId = event.currentTarget.dataset.storyId;
            const nextIndex = progressStories.findIndex((story) => story.id === storyId);
            if (nextIndex < 0) return;
            storyViewerIndex = nextIndex;
            renderProgressStory();
        });
    });
    $('progressStoryPrevious')?.addEventListener('click', () => {
        const previousIndex = findProgressStoryIndex(-1);
        if (previousIndex >= 0) {
            storyViewerIndex = previousIndex;
            renderProgressStory();
        }
    });
    $('progressStoryViewer')?.querySelector('[data-story-close]')?.addEventListener('click', () => $('progressStoryViewer').close());
    $('progressStoryViewer')?.addEventListener('click', (event) => {
        if (event.target === $('progressStoryViewer')) $('progressStoryViewer').close();
    });
    $('progressStoryViewer')?.addEventListener('close', () => {
        clearTimeout(storyExpiryTimer);
        storyViewerTap = null;
        storyViewerIndex = -1;
    });
    $('progressStoryFrame')?.addEventListener('pointerdown', (event) => {
        if (event.target.closest('button, form') || event.button !== 0) {
            storyViewerTap = null;
            return;
        }
        storyViewerSwipe = {
            pointerId: event.pointerId,
            storyId: progressStories[storyViewerIndex]?.id,
            x: event.clientX,
            y: event.clientY
        };
    });
    $('progressStoryFrame')?.addEventListener('pointerup', (event) => {
        const swipe = storyViewerSwipe;
        storyViewerSwipe = null;
        if (!swipe || swipe.pointerId !== event.pointerId ||
            swipe.storyId !== progressStories[storyViewerIndex]?.id) return;
        const dx = event.clientX - swipe.x;
        const dy = event.clientY - swipe.y;
        if (Math.abs(dx) < 18 && Math.abs(dy) < 18) {
            const now = Date.now();
            if (storyViewerTap && storyViewerTap.storyId === swipe.storyId &&
                now - storyViewerTap.time <= 320 &&
                Math.hypot(event.clientX - storyViewerTap.x, event.clientY - storyViewerTap.y) <= 48) {
                storyViewerTap = null;
                void likeProgressStory(true, true);
            } else {
                storyViewerTap = { storyId: swipe.storyId, time: now, x: event.clientX, y: event.clientY };
            }
            return;
        }
        storyViewerTap = null;
        if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy)) return;
        if (dx > 0) nextProgressStory();
        else {
            const previousIndex = findProgressStoryIndex(-1);
            if (previousIndex < 0) return;
            storyViewerIndex = previousIndex;
            renderProgressStory();
        }
    });
    $('progressStoryFrame')?.addEventListener('pointercancel', () => {
        storyViewerSwipe = null;
        storyViewerTap = null;
    });

    function animateProgressStoryLike() {
        const burst = $('progressStoryLikeBurst');
        burst.classList.remove('is-animating');
        void burst.offsetWidth;
        burst.classList.add('is-animating');
    }

    async function likeProgressStory(forceLike, animate) {
        const story = progressStories[storyViewerIndex];
        if (!story) return;
        const button = $('progressStoryLike');
        if (button.disabled) return;
        if (forceLike && story.liked_by_me) {
            if (animate) animateProgressStoryLike();
            return;
        }
        button.disabled = true;
        try {
            const { data, error } = await db.rpc('toggle_progress_story_like', { p_story_id: story.id });
            if (error) throw error;
            const liked = Boolean(data);
            story.like_count = Math.max(0, (Number(story.like_count) || 0) + (liked ? 1 : -1));
            story.liked_by_me = liked;
            renderProgressStory();
            if (animate && liked) animateProgressStoryLike();
        } catch (error) {
            $('progressStoryViewerStatus').textContent = 'Could not update your like: ' + String(error?.message || error);
        } finally {
            button.disabled = false;
        }
    }

    $('progressStoryReplyInput')?.addEventListener('input', (event) => {
        $('progressStoryReplySend').hidden = !event.target.value.trim();
    });
    $('progressStoryReply')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const story = progressStories[storyViewerIndex];
        const input = $('progressStoryReplyInput');
        const send = $('progressStoryReplySend');
        const text = input.value.trim();
        if (!story || !text || send.disabled) return;
        send.disabled = true;
        input.disabled = true;
        try {
            const { error } = await db.rpc('send_message', {
                p_username: story.username,
                p_body: text,
                p_reply_to_id: null,
                p_story_id: story.id
            });
            if (error) {
                if (error.code === 'PGRST202') {
                    throw new Error('Story replies are not enabled yet. Run supabase/story-replies-migration.sql in the Supabase SQL Editor, then retry.');
                }
                throw error;
            }
            input.value = '';
            send.hidden = true;
            $('progressStoryViewerStatus').textContent = 'Reply sent';
            setTimeout(() => {
                if ($('progressStoryViewerStatus').textContent === 'Reply sent') {
                    $('progressStoryViewerStatus').textContent = '';
                }
            }, 1800);
            void loadFriends();
        } catch (error) {
            $('progressStoryViewerStatus').textContent = 'Could not send your reply: ' + String(error?.message || error);
        } finally {
            send.disabled = false;
            input.disabled = false;
        }
    });

    $('progressStoryLike')?.addEventListener('click', () => {
        void likeProgressStory(false, false);
    });

    $('progressStoryDelete')?.addEventListener('click', async (event) => {
        const story = progressStories[storyViewerIndex];
        const button = event.currentTarget;
        if (!story || button.disabled) return;
        if (!await window.BroteinUI.confirm('Delete this story?', {
            title: 'Delete story', confirmLabel: 'Delete', danger: true
        })) return;

        button.disabled = true;
        try {
            const { data: imagePath, error } = await db.rpc('delete_progress_story', { p_story_id: story.id });
            if (error) throw error;
            if (!imagePath) throw new Error('Story was not found or could not be deleted.');

            const { error: storageError } = await db.storage.from('progress-stories').remove([imagePath]);
            if (storageError) {
                console.error('Could not remove a deleted story image:', storageError.message);
                window.alert('Story deleted, but its photo could not be removed: ' + storageError.message);
            }
            await loadProgressStories();
        } catch (error) {
            $('progressStoryViewerStatus').textContent = 'Could not delete your story: ' + String(error?.message || error);
            button.disabled = false;
        }
    });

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
        // HAVOC: on a phone the hero above the list already shows the chat
        // waiting for you, so its row steps aside while the search is empty.
        const skip = !query && heroShown() ? heroUsername() : '';
        const visibleFriends = friends.filter((f) => f.username !== skip &&
            [f.name, f.username].some((value) => String(value || '').toLowerCase().includes(query)));
        listInfo = { skipped: skip, shown: visibleFriends.length, query };
        announce();
        if (VIOLET) {
            // With the HAVOC hero, "no friends yet" is said there, not here.
            threadList.innerHTML = visibleFriends.length
                ? visibleFriends.map(violetThreadRow).join('')
                : friends.length
                    ? (skip ? '' : '<p class="sub">No friends match that search.</p>')
                    : $('socHeroBody') ? '' : '<div class="v-empty"><i class="ph ph-chats-circle" aria-hidden="true"></i><b>No chats yet</b>' +
                        '<p>Add a friend and your chats with them show up here.</p>' +
                        '<a class="btn accent sm" href="/html/social.html#people">Find people</a></div>';
            return;
        }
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

    // ---- HAVOC Chats page (js/social-page.js draws the hero from these) ----
    // The chat waiting for you: the newest one with something unread.
    function heroUsername() {
        // The chat already open is not "waiting": skip it while it is on screen.
        const chatOpen = Boolean($('main')?.classList.contains('is-chat-open'));
        const waiting = friends.filter((f) => Number(f.unread) > 0 && !(chatOpen && f.username === openWith))
            .sort((a, b) => (Date.parse(b.last_at) || 0) - (Date.parse(a.last_at) || 0))[0];
        return waiting ? waiting.username : '';
    }
    // The hero sits above the list on phones; beside the rail the list keeps every row.
    function heroShown() {
        return Boolean($('socHeroBody')) && !(window.matchMedia && window.matchMedia('(min-width: 1081px)').matches);
    }
    let listInfo = {};          // what the list shows: the hero's chat left out, the count, the search
    let friendsLoaded = false;
    let friendsError = null;
    function socialState() {
        return Object.assign({
            friends: friends.slice(),
            loaded: friendsLoaded,
            error: friendsError,
            pendingRequests,
            requestsKnown,
            hero: heroUsername()
        }, listInfo);
    }
    function announce() {
        if (!onSocialPage) return;
        document.dispatchEvent(new CustomEvent('brotein:social', { detail: socialState() }));
    }
    if (onSocialPage) {
        window.BroteinSocial = {
            // Pull to refresh and Try again: the chats and the requests, fresh.
            refresh: async () => {
                const rows = await loadFriends();
                await loadRequests();
                if (!rows) throw new Error('Could not load your chats');
                return rows;
            },
            heroUsername,
            // What the page knows so far, for a script that starts listening late.
            state: socialState,
            preview: chatMessagePreview,
            when: chatWhen,
            initials,
            redraw: () => renderThreadList(),
            // Open one chat, as tapping its row does (no new history step).
            open: (username) => show('messages', username)
        };
    }

    // Violet look: one chat's row. The face (ringed while something is new),
    // the name with when the last message came, then that message after its
    // tick, and the count of new ones.
    function violetThreadRow(f) {
        const u = escapeHtml(f.username);
        const receiptStatus = f.last_seen ? 'Seen' : 'Delivered';
        const receipt = f.last_message && f.last_mine
            ? '<span class="ci-receipt' + (f.last_seen ? ' is-seen' : '') + '" role="img" aria-label="' + receiptStatus + '" title="' + receiptStatus + '"><i class="ph ph-' + (f.last_seen ? 'checks' : 'check') + '" aria-hidden="true"></i></span>'
            : '';
        const unread = Number(f.unread) > 0;
        const messagePreview = chatMessagePreview(f.last_message);
        const when = f.last_message ? chatWhen(f.last_at) : '';
        return '<button type="button" class="ci' + (f.username === openWith ? ' on' : '') + (unread ? ' has-unread' : '') + '" data-open="' + u + '">' +
            '<span class="presence-avatar" data-presence="' + u + '"><span class="av" data-avatar="' + u + '" data-avatar-url="' + escapeHtml(f.avatar_url || '') + '">' + escapeHtml(initials(f.name, f.username)) + '</span></span>' +
            '<span class="ci-main"><span class="ci-top"><b>' + escapeHtml(f.name || f.username) + '</b>' +
            (when ? '<time class="ci-time" datetime="' + escapeHtml(f.last_at) + '">' + escapeHtml(when) + '</time>' : '') + '</span>' +
            '<span class="ci-preview"><span class="ci-preview-text">' + (messagePreview ? escapeHtml(messagePreview) : '@' + u) + '</span>' + receipt + '</span></span>' +
            (unread ? '<i class="ci-unread">' + Number(f.unread) + '</i>' : '') + '</button>';
    }

    async function loadFriends() {
        const { data, error } = await db.rpc('my_friends');
        if (error) {
            console.warn('Could not load friends:', error.message);
            friendsError = error.message || 'error';
            announce();
            return null;
        }
        friends = data || [];
        friendsLoaded = true;
        friendsError = null;
        if (onSocialPage && friends.some((friend) => friend.last_message &&
            (typeof friend.last_mine !== 'boolean' || typeof friend.last_seen !== 'boolean')) &&
            !warnedMissingFriendReceipts) {
            warnedMissingFriendReceipts = true;
            console.warn('Friend chat receipts are unavailable until my_friends() is updated with messages-presence-migration.sql.');
        }
        updateUnreadUi(friends);

        // The home page's row of faces: tap one to open the chat.
        await i18nReady;
        renderFriendsRow();
        // The hub: with nobody added yet the row of faces becomes a search box.
        if ($('findCard')) {
            $('findCard').hidden = friends.length > 0;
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

    $('threadList')?.addEventListener('click', (event) => {
        const b = event.target.closest('[data-open]');
        if (b) openThread(b.dataset.open);
    });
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
                    // The violet look writes older days as the weekday and day/month.
                    lastLabel = key === todayKey ? 'Today'
                        : key === yesterdayKey ? 'Yesterday'
                            : VIOLET ? date.toLocaleDateString(lang(), { weekday: 'long' }) + ' ' + dayMonth(date)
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
        return '<div class="b me is-pending" data-pending="' + pending.key + '">' +
            messageReplyHtml(pending.replyTarget) + chatBodyHtml(pending.body) +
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
        await signStoryReplyImages(rows);
        if (username !== openWith) return;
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
        const reactionState = rows.map((row) =>
            String(row.id) + ':' + (Number(row.reaction_count) || 0) + ':' + Boolean(row.reacted_by_me) +
            ':' + String(row.reply_to_id || '') + ':' + (row.is_story_reply ? (row.story_image_path ? 'live' : 'gone') : '')
        ).join(',');
        if (rows.length && String(rows[rows.length - 1].id) === String(lastMessageId) &&
            reactionState === lastReactionState && receiptAt === lastReceiptAt &&
            typingNow === lastTypingRendered && pendingKeys === pendingShown) return;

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
            const reactionCount = Math.max(0, Number(row.reaction_count) || 0);
            const reacted = Boolean(row.reacted_by_me);
            return dayLine(at) + '<div class="b ' + (row.mine ? 'me' : 'them') +
                '" data-message-id="' + Number(row.id) + '" data-reaction-count="' + reactionCount +
                '" data-message-body="' + escapeHtml(row.body) + '" data-message-mine="' + Boolean(row.mine) +
                '" data-reacted="' + reacted + '" title="' +
                (reacted ? 'Double-click to remove your 💪 reaction' : 'Double-click to react with 💪') + '">' +
                '<span class="reply-swipe-hint" aria-hidden="true"><i class="ph ph-arrow-bend-up-left"></i></span>' +
                messageReplyHtml(row.reply_to_id ? { body: row.reply_to_body, mine: row.reply_to_mine } : null) +
                storyReplyHtml(row) +
                chatBodyHtml(row.body) +
                '<span class="t"><time>' + clock.time(at) + '</time>' + receipt + '</span>' +
                chatReactionHtml(reactionCount, reacted, row.id) + '</div>';
        }).join('') + pending.map((p) => dayLine(p.at) + pendingHtml(p, clock)).join('') +
            (typingNow ? '<div class="typing-indicator" aria-label="' + escapeHtml(openWith) + ' is typing"><i></i><i></i><i></i></div>' : '');
        box.innerHTML = rows.length || pending.length || typingNow ? html : NO_MESSAGES;

        lastMessageId = rows.length ? rows[rows.length - 1].id : 0;
        lastReactionState = reactionState;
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
            const previous = unsentText[pending.username] || { body: '', replyTarget: null };
            unsentText[pending.username] = {
                body: previous.body.trim()
                    ? previous.body.trimEnd() + '\n\n' + pending.body
                    : pending.body,
                replyTarget: previous.replyTarget || pending.replyTarget
            };
            $('chatStatus').textContent = 'Your message to @' + pending.username + " didn't send. It's back in your chat with them.";
            return;
        }
        const input = $('text');
        input.value = restore(input.value);
        failedContent.gifIds.forEach((id) => selectedChatGifs.push({ id, preview: giphyPreviewUrl(id) }));
        if (pending.replyTarget && !replyTarget) {
            replyTarget = pending.replyTarget;
            renderReplyComposer();
        }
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
            if (username) window.location.href = '/html/social.html#messages/' + encodeURIComponent(username);
            return;
        }
        clearInterval(polling);
        updatePresence(null);
        const person = friends.find((f) => f.username.toLowerCase() === String(username).toLowerCase());
        const nextUsername = person ? person.username : '';
        if (nextUsername !== openWith) {
            selectedChatGifs = [];
            updateChatGifAttachment();
            replyTarget = null;
            renderReplyComposer();
        }
        openWith = nextUsername;
        $('viewMessages').classList.toggle('has-thread', Boolean(person));
        $('main').classList.toggle('is-chat-open', Boolean(person));
        // The hero never offers the chat that is open, and offers it again on Back.
        announce();
        lastMessageId = 0;
        lastReactionState = null;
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
            const restored = parseChatBody(unsent.body);
            const current = input.value.trim();
            input.value = current && restored.text
                ? current.trimEnd() + ' ' + restored.text
                : current || restored.text;
            if (unsent.replyTarget && !replyTarget) {
                replyTarget = unsent.replyTarget;
                renderReplyComposer();
            }
            restored.gifIds.forEach((id) => selectedChatGifs.push({ id, preview: giphyPreviewUrl(id) }));
            updateChatGifAttachment();
        }
        // HAVOC icons when the kit is loaded, the old glyphs otherwise.
        const headIcon = (name, fallback) => window.FL_ICON ? window.FL_ICON(name) : '<i class="ph ph-' + fallback + '" aria-hidden="true"></i>';
        $('head').innerHTML = '<button type="button" class="chat-back icon-btn k-back" data-chat-back aria-label="Back to chats" title="Back to chats">' + headIcon('caretLeft', 'arrow-left') + '</button>' +
            avatar(person) + '<div class="chat-who"><span class="chat-name">' + profileLink(person) + '</span>' +
            '<span class="sub"><span class="chat-at" data-no-translate>@' + escapeHtml(person.username) + '</span>' +
            // Their rank after the handle (ranks.js paints it; nothing until it comes).
            // The handle is its own span, so a long one is cut short instead of the rank.
            '<span data-rank="' + escapeHtml(person.username) + '" data-rank-sep="' + (VIOLET ? ' · ' : ', ') + '"></span></span></div>' +
            '<button type="button" class="report-chat-btn icon-btn" data-report-chat aria-label="Report this chat" title="Report this chat">' +
            headIcon('flag', 'flag') + '</button>';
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

    function finishReplySwipe(event, cancelled) {
        const swipe = activeReplySwipe;
        if (!swipe || swipe.pointerId !== event.pointerId) return;
        activeReplySwipe = null;
        swipe.bubble.classList.remove('is-swiping');
        swipe.bubble.style.transform = '';
        if (!cancelled && swipe.distance >= 68) {
            replyTarget = {
                id: Number(swipe.bubble.dataset.messageId),
                body: swipe.bubble.dataset.messageBody,
                mine: swipe.bubble.dataset.messageMine === 'true'
            };
            renderReplyComposer();
        }
    }

    $('messageList')?.addEventListener('pointerdown', (event) => {
        const bubble = event.target.closest('.b[data-message-id]');
        if (!bubble || event.button !== 0 || activeReplySwipe) return;
        activeReplySwipe = {
            bubble,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            distance: 0
        };
        bubble.setPointerCapture(event.pointerId);
    });
    $('messageList')?.addEventListener('pointermove', (event) => {
        const swipe = activeReplySwipe;
        if (!swipe || swipe.pointerId !== event.pointerId) return;
        const dx = event.clientX - swipe.startX;
        const dy = event.clientY - swipe.startY;
        const direction = swipe.bubble.dataset.messageMine === 'true' ? -1 : 1;
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
            finishReplySwipe(event, true);
            return;
        }
        const directedDx = dx * direction;
        if (directedDx <= 0) {
            swipe.distance = 0;
            swipe.bubble.style.transform = 'translateX(0)';
            swipe.bubble.classList.remove('is-swiping');
            return;
        }
        swipe.distance = Math.min(directedDx, 96);
        if (directedDx > 8) swipe.bubble.classList.add('is-swiping');
        swipe.bubble.style.transform = 'translateX(' + swipe.distance * direction + 'px)';
    });
    $('messageList')?.addEventListener('pointerup', (event) => finishReplySwipe(event, false));
    $('messageList')?.addEventListener('pointercancel', (event) => finishReplySwipe(event, true));
    $('composer')?.addEventListener('click', (event) => {
        if (!event.target.closest('[data-cancel-reply]')) return;
        replyTarget = null;
        renderReplyComposer();
    });

    $('messageList')?.addEventListener('dblclick', async (event) => {
        const bubble = event.target.closest('.b[data-message-id]');
        if (!bubble || bubble.dataset.reactionPending) return;

        const wasReacted = bubble.dataset.reacted === 'true';
        bubble.dataset.reactionPending = 'true';
        // Giving one plays at once; taking one back is quiet.
        if (!wasReacted) reactionBurst(event.clientX, event.clientY);
        try {
            const { data, error } = await db.rpc('toggle_message_reaction', {
                p_message_id: Number(bubble.dataset.messageId)
            });
            if (error) {
                delete bubble.dataset.reactionPending;
                if (error.code === 'PGRST202') {
                    $('chatStatus').textContent = 'Message reactions are not enabled yet. Run supabase/message-reactions-migration.sql in Supabase SQL Editor, then retry.';
                } else {
                    showChatError('update the reaction', error);
                }
                return;
            }

            const reacted = Boolean(data);
            const count = Math.max(0, (Number(bubble.dataset.reactionCount) || 0) +
                (reacted === wasReacted ? 0 : reacted ? 1 : -1));
            bubble.dataset.reacted = String(reacted);
            bubble.dataset.reactionCount = String(count);
            delete bubble.dataset.reactionPending;
            bubble.querySelector('.chat-reaction')?.remove();
            reactionPop = reacted && !wasReacted ? { id: bubble.dataset.messageId, at: Date.now() } : null;
            bubble.insertAdjacentHTML('beforeend', chatReactionHtml(count, reacted, bubble.dataset.messageId));
            bubble.title = reacted
                ? 'Double-click to remove your 💪 reaction'
                : 'Double-click to react with 💪';
            $('chatStatus').textContent = '';
            loadThread();
        } catch (error) {
            delete bubble.dataset.reactionPending;
            showChatError('update the reaction', error);
        }
    });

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
        pending.replyTarget = replyTarget;
        replyTarget = null;
        renderReplyComposer();
        if (gifIds.length) $('chatGifBtn').disabled = true;
        pendingSends.push(pending);
        showPendingSend(pending);
        try {
            const { error } = await db.rpc('send_message', {
                p_username: pending.username,
                p_body: body,
                p_reply_to_id: pending.replyTarget?.id || null
            });
            if (error) {
                if (error.code === 'PGRST202') {
                    failSend(pending, error);
                    $('chatStatus').textContent = 'Message replies are not enabled yet. Run supabase/message-replies-migration.sql in Supabase SQL Editor, then retry.';
                    return;
                }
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
        if (!document.hidden && $('friendsRow')) void loadProgressStories();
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
        me = Object.assign(mine.data || {}, { id: session.user.id });
        if ($('composeAvatar')) {
            $('composeAvatar').textContent = initials(me.name, me.username);
            $('composeAvatar').dataset.avatar = me.username || session.user.id;
            $('composeAvatar').dataset.avatarUrl = me.avatar_url || '';
        }
        if ($('composeName')) $('composeName').textContent = String(me.name || '').trim().split(/\s+/)[0] || me.username || '';
        renderFriendsRow();
        applyPresence(Object.values(presenceByUsername));
        if ($('friendsRow')) {
            void loadProgressStories();
            clearInterval(storyRefreshTimer);
            storyRefreshTimer = setInterval(() => {
                if (!document.hidden) void loadProgressStories();
            }, 60000);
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
            // A link to another view on this page (Find people, Back)
            // only changes the hash. show() uses replaceState, so this can't loop.
            window.addEventListener('hashchange', () => {
                const next = decodeURIComponent(location.hash.slice(1));
                if (next === 'people' && $('viewPeople')) {
                    // Opened from Chats (its Find people), so Back returns
                    // there; arriving from anywhere else, Back goes Home.
                    if ($('peopleBack')) $('peopleBack').href = '/html/social.html#messages';
                    show('people');
                }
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
