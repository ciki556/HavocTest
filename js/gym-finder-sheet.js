/* Gym finder: the sheet of one gym (html/gym-finder.html #gf-gym). window.GymSheet, called by
   js/gym-finder.js, which hands over what it shares as window.GymPage (read at call time, so
   this file can load first). Hours, address, phone, what's here, directions, website, save,
   the rating and review (gym_ratings, save_gym_review), the reviews (gym_reviews_for_gym) with
   likes (toggle_gym_review_like) and replies (gym_review_replies, add_gym_review_reply). */
(function () {
    'use strict';

    const P = () => window.GymPage;
    const D = () => window.HavocGymData;
    const REVIEW_MAX = 2000;
    const REPLY_MAX = 1000;
    const REVIEWS_PENDING = 'Loading reviews';

    function starRow(n, interactive, locked) {
        const { esc, icon, t } = P();
        let s = '';
        for (let i = 1; i <= 5; i += 1) {
            s += interactive
                ? '<button type="button" class="gf-star' + (i <= n ? ' is-on' : '') + '" role="radio" aria-checked="' + (i === n) + '"' +
                  (locked ? ' aria-disabled="true"' : '') +
                  ' tabindex="' + ((n ? i === n : i === 1) ? 0 : -1) + '" data-star="' + i + '" aria-label="' + esc(i + ' ' + t(i > 1 ? 'stars' : 'star')) + '">' + icon('star') + '</button>'
                : '<span class="gf-mini-star' + (i <= n ? ' is-on' : '') + '">' + icon('star') + '</span>';
        }
        return s;
    }

    function avgText(info) {
        const { t } = P();
        return info && info.count ? Number(info.avg).toFixed(1) + ' / 5 (' + info.count + ')' : t('No ratings yet');
    }

    // One line of the hours as key / value: "Mon to Fri" | "06:00–23:00".
    function hoursRow(line) {
        const { esc, t } = P();
        // Split "Mon–Fri 06:00–23:00" into key and value only when the value is a clock time,
        // so "Open 24/7" or "closed" (and their translations) stay one full-width line.
        const m = /^(.*?\D)\s+(\d\d:\d\d.*)$/.exec(line.text);
        const key = m ? m[1] : '';
        const value = m ? m[2] : line.text;
        return '<span class="gf-hours-row' + (line.today ? ' is-today' : '') + '">' +
            (key ? '<span class="gf-hours-k">' + esc(key) + '</span>' : '') +
            '<span class="gf-hours-v">' + esc(value).replace(/(\d\d:\d\d–\d\d:\d\d)/g, '<span class="gf-nowrap">$1</span>') + '</span>' +
            (line.today ? '<span class="sr-only"> (' + esc(t('today')) + ')</span>' : '') + '</span>';
    }

    // Opening hours as an expand row: today in the head, every rule in the body.
    function hoursHtml(g) {
        const { esc, icon, t, view } = P();
        const lines = g.hours ? D().hoursLines(g.hours, view.now || new Date()) : [];
        const head = '<span class="k-xrow-main"><span class="k-xrow-title">' + esc(t('Opening hours')) + '</span>' +
            '<span class="k-xrow-sub">' + esc(t(g.today.text)) + '</span></span>';
        if (!lines.length) {
            return '<div class="k-xrow gf-hours"><div class="k-xrow-head">' + icon('clock') + head + '</div></div>';
        }
        return '<details class="k-xrow gf-hours"><summary class="k-xrow-head">' + icon('clock') + head +
            icon('chev-down', 'k-xrow-chev') + '</summary>' +
            '<div class="gf-hours-body">' + lines.map(hoursRow).join('') + '</div></details>';
    }

    function detailsHtml(g) {
        const { esc, icon, t } = P();
        const tel = D().telUrl(g.phone);
        const rows = [
            g.address ? { ic: icon('mapPin'), label: t('Address'), body: '<span data-no-translate>' + esc(g.address) + '</span>' } : null,
            g.phone ? { ic: PHONE_ICON, label: t('Call'), body: esc(g.phone), href: tel } : null
        ].filter(Boolean);
        if (!rows.length) return hoursHtml(g);
        return hoursHtml(g) + '<ul class="k-list is-surface gf-facts">' + rows.map((r) => {
            const inner = '<span class="k-row-icon">' + r.ic + '</span><span class="k-row-text"><span>' + esc(r.label) + '</span><b>' + r.body + '</b></span>';
            return '<li>' + (r.href ? '<a class="k-row" href="' + esc(r.href) + '">' + inner + '</a>' : '<div class="k-row">' + inner + '</div>') + '</li>';
        }).join('') + '</ul>';
    }

    // The kit's icon set has no phone yet: a small one in the same stroke style.
    const PHONE_ICON = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M6.6 3.5h2.6l1.4 4.1-2 1.5a11 11 0 0 0 6.3 6.3l1.5-2 4.1 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z"/></svg>';

    // "4 listed": the template goes through t() whole, the number is put in after.
    function fillCount(n) {
        return P().t('{n} listed').replace('{n}', String(n));
    }

    function hereHtml(g) {
        const { esc, icon, t } = P();
        const f = g.features;
        const total = f.training.length + f.has.length;
        const group = (title, items, cls) => !items.length ? '' :
            '<p class="gf-here-title">' + esc(t(title)) + '</p><ul class="gf-here-chips' + cls + '">' +
            items.map((x) => '<li>' + esc(t(x)) + '</li>').join('') + '</ul>';
        return '<details class="k-xrow gf-here"><summary class="k-xrow-head">' + icon('dumbbell') +
            '<span class="k-xrow-main"><span class="k-xrow-title">' + esc(t("What's here")) + '</span>' +
            '<span class="k-xrow-sub">' + esc(total ? fillCount(total) : t('Nothing recorded yet')) + '</span></span>' +
            icon('chev-down', 'k-xrow-chev') + '</summary><div class="gf-here-body">' +
            (total || f.hasNot.length
                ? group('Training', f.training, '') + group('Services & facilities', f.has, ' is-yes') + group('Not available', f.hasNot, ' is-no')
                : '<p class="k-small">' + esc(t('No extra services recorded for this gym yet.')) + '</p>') +
            '<p class="k-small gf-osm">' + esc(t('Info comes from OpenStreetMap and may be incomplete. Know this gym?')) + ' ' +
            '<a class="k-link" href="' + esc(g.osmUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(t('Add details on OpenStreetMap')) + '</a></p></div></details>';
    }

    function rateHtml(g) {
        const p = P();
        const { esc, t } = p;
        if (!p.currentUserId) {
            return '<section class="gf-rate" aria-labelledby="gf-rate-h"><h3 id="gf-rate-h">' + esc(t('Rate this gym')) + '</h3>' +
                '<a class="k-btn is-block" href="' + p.LOGIN_URL + '">' + esc(t('Log in to rate and review')) + '</a></section>';
        }
        const mine = Number((p.ratings[g.id] || {}).byUser) || 0;
        return '<section class="gf-rate" aria-labelledby="gf-rate-h">' +
            '<h3 id="gf-rate-h">' + esc(t(mine ? 'Your rating' : 'Rate this gym')) + '</h3>' +
            '<div class="gf-stars" role="radiogroup" aria-label="' + esc(t('Rate this gym')) + '" data-rating="' + mine + '">' + starRow(mine, true, !!mine) + '</div>' +
            '<label class="sr-only" for="gf-review-text">' + esc(t('Write a review for') + ' ' + g.name) + '</label>' +
            '<textarea class="k-input gf-review-text" id="gf-review-text" maxlength="' + REVIEW_MAX + '" placeholder="' + esc(t('What is this gym like?')) + '"></textarea>' +
            '<button class="k-btn is-block gf-rate-save" type="button" data-rate-save id="gf-rate-save">' + esc(t('Save rating')) + '</button>' +
            '<p class="gf-rate-status" id="gf-rate-status" role="status" aria-live="polite"></p>' +
            '</section>';
    }

    function html(g) {
        const p = P();
        const { esc, icon, t } = p;
        const saved = p.isSaved(g.id);
        return '<div class="k-sheet-head gf-gym-head">' +
            '<h2 id="gf-gym-title" data-no-translate>' + esc(g.name) + '</h2>' +
            '<button class="icon-btn" type="button" data-k-close="gf-gym" aria-label="' + esc(t('Close')) + '">' + icon('x') + '</button></div>' +
            '<p class="gf-gym-sub"><span>' + p.todayLine(g) + '. ' + esc(p.dist(g.distance) + ' ' + t('away') + '.') + '</span></p>' +
            '<p class="gf-gym-avg" id="gf-gym-avg">' + icon('star') + '<span>' + esc(avgText(p.ratings[g.id])) + '</span></p>' +
            '<a class="k-cta" href="' + esc(D().directionsUrl(g)) + '" target="_blank" rel="noopener noreferrer">' + icon('mapPin') + '<span>' + esc(t('Directions')) + '</span></a>' +
            '<div class="k-btn-row gf-gym-btns">' +
            '<button class="k-btn gf-save' + (saved ? ' is-saved' : '') + '" type="button" data-save="' + esc(g.id) + '" aria-pressed="' + saved + '">' + icon('star') + '<span>' + esc(t(saved ? 'Saved' : 'Save gym')) + '</span></button>' +
            '<button class="k-btn" type="button" data-show="' + esc(g.id) + '">' + icon('target') + '<span>' + esc(t('On the map')) + '</span></button>' +
            '</div>' +
            (g.website ? '<a class="k-link gf-web" href="' + esc(g.website) + '" target="_blank" rel="noopener noreferrer">' + esc(t('Website') + ', ' + hostOf(g.website)) + '</a>' : '') +
            detailsHtml(g) + hereHtml(g) + rateHtml(g) +
            '<section class="gf-reviews" id="gf-reviews" aria-labelledby="gf-reviews-h">' +
            '<h3 id="gf-reviews-h">' + esc(t('Reviews')) + '</h3><div id="gf-review-list" aria-busy="true"><p class="k-small">' + esc(t(REVIEWS_PENDING)) + '</p></div></section>';
    }

    function hostOf(url) {
        try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return url; }
    }

    /* ---------- reviews ---------- */
    function reviewHtml(r) {
        const { esc, icon, t } = P();
        const id = esc(r.id);
        const who = r.name || r.username || t('Someone');
        const rating = Math.max(0, Math.min(5, Number(r.rating) || 0));
        const replies = Number(r.reply_count) || 0;
        return '<article class="gf-review" data-review-id="' + id + '">' +
            '<div class="gf-review-head">' + window.HavocUI.avatar(who, r.mine ? 'you' : '', 32) +
            '<span class="gf-review-who"><b data-no-translate>' + esc(who) + '</b><span>' + esc(window.HavocUI.date(r.created_at, true)) + '</span></span>' +
            '<span class="gf-review-stars" role="img" aria-label="' + esc(rating + ' ' + t('out of 5 stars')) + '">' + starRow(rating, false) + '</span></div>' +
            '<p class="gf-review-body" data-no-translate>' + esc(r.body) + '</p>' +
            '<div class="gf-review-actions">' +
            '<button type="button" class="gf-act' + (r.liked_by_me ? ' is-liked' : '') + '" data-like="' + id + '" aria-pressed="' + Boolean(r.liked_by_me) + '">' + icon('heart') + '<span>' + esc(t('Like')) + '</span> <span class="k-num" data-like-count>' + (Number(r.like_count) || 0) + '</span></button>' +
            '<button type="button" class="gf-act" data-replies="' + id + '" aria-expanded="false" aria-controls="gf-thread-' + id + '">' + icon('comment') + '<span>' + esc(t('Reply')) + '</span> <span class="k-num" data-reply-count>' + replies + '</span></button>' +
            '</div>' +
            '<div class="gf-thread" id="gf-thread-' + id + '" hidden><div class="gf-replies" data-reply-list></div>' +
            '<form class="gf-reply-form" data-reply-form="' + id + '" novalidate>' +
            '<label class="sr-only" for="gf-reply-' + id + '">' + esc(t('Write a reply')) + '</label>' +
            '<input class="k-input" id="gf-reply-' + id + '" type="text" maxlength="' + REPLY_MAX + '" placeholder="' + esc(t('Write a reply')) + '" autocomplete="off">' +
            '<button class="icon-btn gf-send" type="submit" aria-label="' + esc(t('Send reply')) + '">' + icon('play') + '</button></form>' +
            '<p class="gf-reply-status" data-reply-status role="status" aria-live="polite"></p></div>' +
            '</article>';
    }

    async function loadReviews(g) {
        const p = P();
        const { t, esc } = p;
        const list = document.getElementById('gf-review-list');
        if (!list || !p.db) return null;
        const { data, error } = await p.db.rpc('gym_reviews_for_gym', { p_gym_osm_id: g.id });
        if (p.openGymId !== g.id || !document.getElementById('gf-review-list')) return null;
        list.removeAttribute('aria-busy');
        if (error) {
            list.innerHTML = '<p class="k-small">' + esc(t('Reviews could not be loaded.')) + '</p>';
            console.error('Could not load gym reviews:', error.message);
            return null;
        }
        const reviews = data || [];
        document.getElementById('gf-reviews-h').textContent = t('Reviews') + ' (' + reviews.length + ')';
        list.innerHTML = reviews.map(reviewHtml).join('') || '<p class="k-small">' + esc(t('No written reviews yet.')) + '</p>';
        const own = reviews.find((r) => r.mine);
        if (own) lockReview(own.body, document.getElementById('gf-rate-status') &&
            document.getElementById('gf-rate-status').textContent === t('Review posted.'));
        return reviews;
    }

    // Their review is in the list below, so there is nothing more to write.
    function lockReview(body, keepPosted) {
        const { t } = P();
        const input = document.getElementById('gf-review-text');
        const status = document.getElementById('gf-rate-status');
        if (!input) return;
        input.value = body || '';
        input.disabled = true;
        document.getElementById('gf-rate-save').hidden = true;
        if (!keepPosted) setRateStatus(t('You have already reviewed this gym.'), 'info');
        if (status && keepPosted) status.className = 'gf-rate-status is-ok';
    }

    function setRateStatus(text, kind) {
        const status = document.getElementById('gf-rate-status');
        if (!status) return;
        status.textContent = text || '';
        status.className = 'gf-rate-status' + (kind ? ' is-' + kind : '');
    }

    /* ---------- rating ---------- */
    function currentStars() {
        const box = document.querySelector('#gf-gym .gf-stars');
        return box ? Number(box.getAttribute('data-rating')) || 0 : 0;
    }

    function pickStar(n) {
        const box = document.querySelector('#gf-gym .gf-stars');
        if (!box || box.querySelector('[aria-disabled="true"]')) return;
        box.setAttribute('data-rating', n);
        box.querySelectorAll('.gf-star').forEach((b) => {
            const i = Number(b.getAttribute('data-star'));
            b.classList.toggle('is-on', i <= n);
            b.setAttribute('aria-checked', String(i === n));
            b.tabIndex = i === n ? 0 : -1;
        });
        updateRateState();
    }

    function onStarKeys(e) {
        const star = e.target.closest && e.target.closest('.gf-star');
        if (!star || star.getAttribute('aria-disabled') === 'true') return;
        const n = Number(star.getAttribute('data-star'));
        const next = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? Math.min(5, n + 1)
            : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? Math.max(1, n - 1) : 0;
        if (!next) return;
        e.preventDefault();
        pickStar(next);
        document.querySelector('#gf-gym .gf-star[data-star="' + next + '"]').focus();
    }

    function updateRateState() {
        const p = P();
        const { t } = p;
        const btn = document.getElementById('gf-rate-save');
        const input = document.getElementById('gf-review-text');
        if (!btn || !input) return;
        const info = p.ratings[p.openGymId];
        const hasSaved = !!(info && info.byUser != null);
        const text = input.value.trim();
        btn.textContent = t(hasSaved ? 'Save review' : (text ? 'Save rating and review' : 'Save rating'));
        btn.hidden = input.disabled;
        // Nothing to save yet: no stars picked (first rating) or no text (rating already saved).
        btn.disabled = hasSaved ? !text : !currentStars();
        // Text without stars cannot be posted, so say what is missing.
        const status = document.getElementById('gf-rate-status');
        if (text && !hasSaved && !currentStars()) setRateStatus(t(p.STARS_HINT), 'info');
        else if (status && status.textContent === t(p.STARS_HINT)) setRateStatus('');
    }

    async function save() {
        const p = P();
        const { t } = p;
        const g = p.findGym(p.openGymId);
        const btn = document.getElementById('gf-rate-save');
        const input = document.getElementById('gf-review-text');
        if (!g || !btn || !input) return;
        let info = p.ratings[g.id];
        const r = currentStars() || Number(info && info.byUser) || 0;
        if (!r) { setRateStatus(t(p.STARS_HINT), 'info'); return; }
        if (!p.currentUserId) { window.location.href = p.LOGIN_URL; return; }
        const body = input.value.trim();
        const hadRating = !!(info && info.byUser != null);
        btn.disabled = true;
        setRateStatus('');
        try {
            if (body) {
                const { error } = await p.db.rpc('save_gym_review', {
                    p_gym_osm_id: g.id, p_gym_name: g.name, p_lat: g.lat, p_lon: g.lon,
                    p_address: g.address || null, p_rating: r, p_body: body
                });
                if (error) throw error;
            } else {
                const { error } = await p.db.from('gym_ratings').upsert({
                    gym_osm_id: g.id, user_id: p.currentUserId, rating: r
                }, { onConflict: 'gym_osm_id,user_id' });
                if (error) throw error;
            }
            const refreshed = await p.fetchRatingsForGymIds([g.id]);
            info = refreshed[g.id] || { avg: r, count: 1, byUser: r };
            p.setRating(g.id, info);
            const avg = document.querySelector('#gf-gym-avg span');
            if (avg) avg.textContent = avgText(info);
            lockStars(Number(info.byUser) || r);
            setRateStatus(t(body ? 'Review posted.' : 'Rating saved.'), 'ok');
            if (!hadRating && window.BroteinXP && typeof window.BroteinXP.claim === 'function') await window.BroteinXP.claim();
            if (body) {
                // One review per gym: the box locks with what was posted.
                input.disabled = true;
                await loadReviews(g);
            }
        } catch (error) {
            console.error('Could not save gym rating or review:', error);
            const msg = String((error && error.message) || '');
            if (body && msg.includes('You have already reviewed this gym')) {
                setRateStatus(t('You have already reviewed this gym.'), 'info');
                input.disabled = true;
                loadReviews(g).catch((loadError) => console.error('Could not load the existing gym review:', loadError));
            } else if (error && error.code === 'PGRST202' && msg.includes('save_gym_review')) {
                setRateStatus('Review saving is not set up in Supabase yet. Run supabase/gym-reviews-migration.sql in the SQL Editor, then retry.');
            } else {
                setRateStatus(msg || t('Could not save your review. Try again.'));
            }
        } finally {
            btn.disabled = false;
            updateRateState();
        }
    }

    function lockStars(n) {
        const { t } = P();
        const box = document.querySelector('#gf-gym .gf-stars');
        if (!box) return;
        box.outerHTML = '<div class="gf-stars" role="radiogroup" aria-label="' + P().esc(t('Rate this gym')) + '" data-rating="' + n + '">' + starRow(n, true, true) + '</div>';
        const head = document.getElementById('gf-rate-h');
        if (head) head.textContent = t('Your rating');
    }

    /* ---------- likes and replies ---------- */
    async function toggleLike(btn) {
        const p = P();
        if (!p.db || btn.disabled) return;
        if (!p.currentUserId) { window.location.href = p.LOGIN_URL; return; }
        const wasLiked = btn.getAttribute('aria-pressed') === 'true';
        btn.disabled = true;
        const { data, error } = await p.db.rpc('toggle_gym_review_like', { p_review_id: Number(btn.getAttribute('data-like')) });
        btn.disabled = false;
        if (error) {
            window.HavocUI.toast(p.t('Could not update the review like. Try again.'));
            return;
        }
        const isLiked = Boolean(data);
        const count = btn.querySelector('[data-like-count]');
        count.textContent = Math.max(0, (Number(count.textContent) || 0) + (isLiked === wasLiked ? 0 : isLiked ? 1 : -1));
        btn.setAttribute('aria-pressed', String(isLiked));
        btn.classList.toggle('is-liked', isLiked);
    }

    async function loadReplies(card) {
        const p = P();
        const { esc, t } = p;
        const id = card.getAttribute('data-review-id');
        const { data, error } = await p.db.rpc('gym_review_replies', { p_review_id: Number(id) });
        const list = card.querySelector('[data-reply-list]');
        const status = card.querySelector('[data-reply-status]');
        if (error) { status.textContent = error.message; return false; }
        status.textContent = '';
        list.innerHTML = (data || []).map((reply) => '<p class="gf-reply"><b data-no-translate>' + esc(reply.name || reply.username) + '</b> <span data-no-translate>' + esc(reply.body) + '</span></p>').join('') ||
            '<p class="gf-reply">' + esc(t('No replies yet.')) + '</p>';
        card.querySelector('.gf-thread').dataset.loaded = 'true';
        return true;
    }

    async function toggleThread(btn) {
        const card = btn.closest('[data-review-id]');
        const thread = card && card.querySelector('.gf-thread');
        if (!thread) return;
        thread.hidden = !thread.hidden;
        btn.setAttribute('aria-expanded', String(!thread.hidden));
        if (!thread.hidden && thread.dataset.loaded !== 'true') {
            btn.disabled = true;
            await loadReplies(card);
            btn.disabled = false;
        }
    }

    async function onReplySubmit(e) {
        const form = e.target.closest && e.target.closest('[data-reply-form]');
        if (!form) return;
        e.preventDefault();
        const p = P();
        if (!p.currentUserId) { window.location.href = p.LOGIN_URL; return; }
        const input = form.querySelector('input');
        const body = input.value.trim();
        if (!body) { input.focus(); return; }
        const card = form.closest('.gf-review');
        const status = card.querySelector('[data-reply-status]');
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        status.textContent = '';
        const { error } = await p.db.rpc('add_gym_review_reply', { p_review_id: Number(form.getAttribute('data-reply-form')), p_body: body });
        button.disabled = false;
        if (error) { status.textContent = error.message; return; }
        input.value = '';
        const count = card.querySelector('[data-reply-count]');
        count.textContent = (Number(count.textContent) || 0) + 1;
        await loadReplies(card);
    }

    window.GymSheet = { html, loadReviews, pickStar, save, updateRateState, onStarKeys, toggleLike, toggleThread, onReplySubmit };
})();
