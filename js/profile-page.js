// Someone's profile, as the person looking may see it (profile.html?u=<username>).
// RLS keeps one member out of another's tables, so everything comes back from
// public_profile() in one call, already cut by how the two of you are linked:
// people who aren't friends get the nameplate, the trophy case and the longest
// streak; friends also get the week, the personal bests and, when that person
// turned on "Friends can see my records", the lifts. Body weight, the plan, the
// gym's address and Free or Premium never come back at all.
//
// Your own hub is dashboard.html, so profile.html with no ?u= goes there.
// profile.html?u=<your own handle> stays here on purpose: that is the preview
// of how other people see you, with a Friends | Everyone else switch.
//
// Before the database update (supabase/profile-migration.sql) public_profile
// answers in its old shape, which gave everything to everyone. toModel() maps
// it to the same view and keeps the friends-only parts for friends; there are
// no records, no friends in common and no Report photo until the update.
(function () {
    const db = window.broteinSupabase;
    const $ = (id) => document.getElementById(id);
    // The violet look (css/violet.css, section 7): the nameplate on a photo
    // header, the lifts as photo tiles, the trophies as chips on a photo.
    // Off, the page is as it was.
    const VIOLET = document.documentElement.dataset.look === 'violet';

    const wanted = (new URLSearchParams(location.search).get('u') || '')
        .trim().replace(/^@/, '');

    let model = null;
    // What the page shows right now: your preview's view, the lift comparison,
    // the full list of lifts, your own lifts once loaded, the More menu's step.
    const ui = { as: 'friends', compare: false, expanded: false, mine: null, step: 'menu', planToCopy: false, copying: false };

    // The badge each trophy wears, by achievement key.
    const MEDALS = {
        streak_7: 'fire', streak_30: 'fire', streak_100: 'fire', streak_365: 'fire',
        workouts_10: 'barbell', workouts_100: 'trophy',
        two_full_weeks: 'calendar-check', perfect_month: 'calendar-check',
        first_workout_plan: 'sparkle', first_food_plan: 'fork-knife', both_plans: 'fork-knife',
        first_weight: 'scales', weight_4_weeks: 'scales', meals_tracked: 'bowl-food',
        rated_5_gyms: 'star', favourite_gym: 'map-pin', variety_3_goals: 'shuffle',
        profile_complete: 'user-circle', supporter: 'heart', one_year: 'cake',
        comeback: 'arrow-counter-clockwise', shield_saved: 'shield-check'
    };
    const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7.5"/></svg>';

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);

    // Text with numbers or names in it, translated as a whole (i18n.js matches
    // whole strings, so "2 sessions so far" is built from "{n} sessions so far").
    function fill(template, values) {
        return t(template).replace(/\{(\w+)\}/g, (match, key) => (key in values ? String(values[key]) : match));
    }

    // The same for HTML: the template's own words are escaped, the values go in
    // as given (the caller escapes them, and wraps a name in <b> when it wants).
    function fillHtml(template, values) {
        return t(template).split(/(\{\w+\})/).map((part) => {
            const key = /^\{(\w+)\}$/.exec(part);
            return key && key[1] in values ? values[key[1]] : escapeHtml(part);
        }).join('');
    }

    function lang() {
        return document.documentElement.lang || undefined;
    }

    function number(value) {
        return new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(Number(value) || 0);
    }

    // A date from the server: a day ('2026-10-14', read as that day wherever
    // you are) or a moment.
    function toDate(value) {
        if (!value) return null;
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
        const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
        const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    function dateText(value, options) {
        const date = toDate(value);
        return date ? date.toLocaleDateString(lang(), options) : '';
    }

    // Dates read day/month everywhere: 27/10.
    function dayMonthText(value) {
        const date = toDate(value);
        return date ? String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0') : '';
    }

    function daysAgo(value) {
        const date = toDate(value);
        if (!date) return Infinity;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        date.setHours(0, 0, 0, 0);
        return Math.round((today - date) / 86400000);
    }

    function initials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '';
        return (parts[0][0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
    }

    // A face: avatars.js draws it from the username, or shows the photo given.
    function face(person, className) {
        const key = person.username || '';
        const photo = 'avatarUrl' in person ? person.avatarUrl : person.avatar_url;
        const url = photo === undefined ? '' : ` data-avatar-url="${escapeHtml(photo || '')}"`;
        return `<span class="avatar ${className}" data-avatar="${escapeHtml(key)}"${url} aria-hidden="true">${escapeHtml(initials(person.name || key))}</span>`;
    }

    // The RPCs answer { data, error }; a dropped connection can throw instead.
    async function call(name, args) {
        try {
            return await db.rpc(name, args);
        } catch (error) {
            return { data: null, error };
        }
    }

    function toast(text, options) {
        if (window.BroteinToast) window.BroteinToast.show(text, options);
    }

    // ---- copying a friend's workout plan ------------------------------------
    // Friends only (friend_has_workout_plan / friend_workout_plan in
    // supabase/plan-copy-migration.sql). The copy becomes your own plan, saved
    // the way workout-builder.js saves a hand-picked one, with your own name
    // and stats; your old plan is deleted first, after you say you are sure.

    // A friend's plan (friend_workout_plan) as builder days, the way they
    // train it now: their swaps and the exercises they added or removed in
    // the calendar included. Body stats don't change which exercises a plan
    // has, so stand-ins fill the ones the friend's answer leaves out. The
    // dataset ids come from the engine's own days where the names match.
    function copiedDays(shared) {
        const row = { ...shared, name: '', age: 30, weight_kg: 70, height_cm: 175 };
        const base = customDaysFromRow(row);
        return sessionsFromRow(row).map((session, index) => {
            const ids = new Map(((base[index] && base[index].exercises) || []).map((exercise) => [exercise.name, exercise.id]));
            return {
                title: session.title,
                exercises: session.exercises.map((line) => {
                    const exercise = parseExerciseLine(line);
                    return { name: exercise.name, id: ids.get(exercise.name) || null, sets: exercise.sets, reps: exercise.target };
                })
            };
        }).filter((day) => day.exercises.length);
    }

    // The copy as your own hand-picked plan, with your own name and stats,
    // stored like workout-builder.js stores one (answers.kind 'custom').
    function copyAnswers(days, me) {
        const weight = Number(me.weight);
        const custom = days.map((day) => ({
            title: String(day.title || 'Workout').slice(0, 60),
            exercises: day.exercises.map(({ name, id, sets, reps }) => ({ name, id, sets, reps }))
        }));
        return {
            kind: 'custom',
            goal: 'custom',
            days: custom.length,
            sessionMinutes: Math.max(...custom.map((day) => day.exercises.reduce((total, exercise) => total + (Number(exercise.sets) || 0) * 2, 0) + 8)),
            name: me.name || 'Athlete',
            gender: me.gender,
            weight: Number((me.weight_unit === 'lbs' ? weight / 2.20462 : weight).toFixed(1)),
            height: Number(me.height),
            age: Number(me.age),
            custom
        };
    }

    // Whether this friend has a plan to copy; the row shows once they do.
    async function checkPlanToCopy() {
        if (!model || model.relation !== 'friend') return;
        const { data, error } = await call('friend_has_workout_plan', { p_username: model.username });
        if (error || data !== true || !model || model.relation !== 'friend') return;
        ui.planToCopy = true;
        draw();
    }

    function setCopying(copying) {
        ui.copying = copying;
        const row = document.querySelector('#profileView [data-act="copy-plan"]');
        if (!row) return;
        row.disabled = copying;
        if (copying) row.setAttribute('aria-busy', 'true');
        else row.removeAttribute('aria-busy');
    }

    async function copyPlan() {
        if (ui.copying || !model || model.relation !== 'friend') return;
        if (typeof sessionsFromRow !== 'function' || typeof planToRow !== 'function') {
            toast('Refresh the page and try again.', { tone: 'error' });
            return;
        }
        setCopying(true);
        try {
            await copyPlanNow();
        } catch (error) {
            console.error('Copying the plan failed:', error);
            toast('Something went wrong. Please try again.', { tone: 'error' });
        } finally {
            setCopying(false);
        }
    }

    async function copyPlanNow() {
        const { data: { session } } = await db.auth.getSession();
        if (!session) {
            toast('Log in with your account to save a plan.', { tone: 'error' });
            return;
        }
        const userId = session.user.id;
        const [profileRes, planRes, sharedRes] = await Promise.all([
            db.from('profiles').select('name, weight, weight_unit, height, age, gender, package, premium_expires_at').eq('id', userId).maybeSingle(),
            db.from('workout_plans').select('*').eq('user_id', userId).maybeSingle(),
            call('friend_workout_plan', { p_username: model.username })
        ]);
        if (profileRes.error || planRes.error) {
            toast('Couldn’t load your plan. Check your signal and try again.', { tone: 'error' });
            return;
        }
        if (sharedRes.error) {
            const update = sharedRes.error.code === 'PGRST202';
            toast(update ? 'Copying plans needs the latest database update.' : 'Couldn’t load their plan. Check your signal and try again.', { tone: 'error' });
            return;
        }
        if (!sharedRes.data) {
            ui.planToCopy = false;
            draw();
            toast(fill('{name} has no workout plan to copy.', { name: model.first }));
            return;
        }

        const me = profileRes.data || {};
        if (!window.BroteinPremium || !window.BroteinPremium.isActive(me)) {
            toast('Copying a plan needs Premium.', { tone: 'error', action: 'Go Premium', onAction: () => { location.href = '/html/upgrade.html'; } });
            return;
        }
        if (!(Number(me.weight) > 0 && Number(me.height) > 0 && Number(me.age) > 0 && ['male', 'female'].includes(me.gender))) {
            toast('Your plan needs your age, height, weight and gender. Add them in the workout builder first.', { tone: 'error', action: 'Open builder', onAction: () => { location.href = '/html/workout-builder.html'; } });
            return;
        }

        const days = copiedDays(sharedRes.data);
        if (!days.length) {
            toast('Couldn’t copy that plan. Please try again.', { tone: 'error' });
            return;
        }
        const answers = copyAnswers(days, me);
        // Fails here, before anything is deleted, if the engine can't read it.
        buildWorkoutPlan(answers);

        // Always asked, since your own plan goes.
        const existing = planRes.data;
        const named = model.first;
        const ask = existing
            ? fill('Are you sure? Your current workout plan will be deleted and replaced with {name}’s.', { name: named })
            : fill('Are you sure? {name}’s plan will become your workout plan.', { name: named });
        const title = fill('Copy {name}’s plan', { name: named });
        const ok = window.BroteinUI
            ? await window.BroteinUI.confirm(ask, { title, confirmLabel: 'Copy plan', danger: Boolean(existing) })
            : window.confirm(ask);
        if (!ok) return;

        // Checked again now, on the server, before anything is deleted: Premium
        // may have run out while the box was open (or this device's clock is
        // off), and then neither the copy nor your old plan could be saved
        // back. Your plan is read again too, so a change made meanwhile (a swap
        // in another tab) is what goes back if the copy fails.
        const [premiumRes, currentRes] = await Promise.all([
            call('has_premium', { p_user_id: userId }),
            db.from('workout_plans').select('*').eq('user_id', userId).maybeSingle()
        ]);
        if (premiumRes.error || currentRes.error) {
            toast('Couldn’t load your plan. Check your signal and try again.', { tone: 'error' });
            return;
        }
        if (premiumRes.data !== true) {
            toast('Copying a plan needs Premium.', { tone: 'error', action: 'Go Premium', onAction: () => { location.href = '/html/upgrade.html'; } });
            return;
        }
        const current = currentRes.data;

        if (current) {
            const { error } = await db.from('workout_plans').delete().eq('user_id', userId);
            if (error) {
                toast('Couldn’t delete your current plan, so nothing was copied. Please try again.', { tone: 'error' });
                return;
            }
        }
        const { error: insertError } = await db.from('workout_plans').insert(planToRow(answers, userId));
        if (insertError) {
            // The old plan goes back, so a failed copy never leaves you with none.
            if (current) {
                const { error: restoreError } = await db.from('workout_plans').insert(current);
                if (restoreError) {
                    console.error('Could not put your old plan back:', restoreError.message, current);
                    toast('The copy failed and your old plan couldn’t be put back. Keep this page open and try copying again.', { tone: 'error', ms: 12000 });
                    return;
                }
            }
            if (insertError.code === '42501') toast('Copying a plan needs Premium.', { tone: 'error' });
            else if (insertError.code === '23514' && /goal/i.test(insertError.message || '')) toast('Copying plans needs the latest database update.', { tone: 'error' });
            else toast('Couldn’t copy the plan. Please try again.', { tone: 'error' });
            return;
        }

        // Swapped training days belonged to the old plan, as in workout-builder.js.
        const { error: overridesError } = await db.from('profiles').update({ training_day_overrides: null }).eq('id', userId);
        if (overridesError) console.error('Could not reset swapped days:', overridesError.message);
        if (window.BroteinXP) window.BroteinXP.claim().catch(() => {});
        // The menu's Workout plan now opens this plan (rail.js).
        if (window.BroteinNav && window.BroteinNav.setHasPlan) window.BroteinNav.setHasPlan(true);
        toast(fill('Copied. {name}’s plan is your workout plan now.', { name: named }), { action: 'See plan', onAction: () => { location.href = '/html/my-plans.html'; } });
    }

    // ---- the answer, in one shape -------------------------------------------
    function toModel(data) {
        const relation = data.is_self ? 'self'
            : (['friend', 'sent', 'incoming'].includes(data.relation) ? data.relation : 'none');
        const close = relation === 'friend' || relation === 'self';
        const name = String(data.name || '').trim();
        const person = {
            v2: data.version === 2,
            relation,
            username: data.username,
            name,
            first: name ? name.split(/\s+/)[0] : '@' + data.username,
            avatarUrl: data.avatar_url || '',
            bio: String(data.bio || '').trim(),
            xp: Number(data.xp) || 0,
            isAdmin: Boolean(data.is_admin),
            achievements: data.achievements || {}
        };

        if (person.v2) {
            return Object.assign(person, {
                streakCurrent: Number(data.streak_current) || 0,
                streakBest: Number(data.streak_best) || 0,
                mutual: relation === 'self' ? null : (data.mutual || null),
                friendsSince: relation === 'friend' ? data.friends_since || null : null,
                week: close && Array.isArray(data.week) ? data.week : null,
                weekCount: close ? Number(data.week_count) || 0 : 0,
                gym: close && data.gym && data.gym.name ? data.gym : null,
                bests: close ? data.bests || null : null,
                ratings: close ? data.ratings : undefined,
                showsRecords: close && 'shows_records' in data ? Boolean(data.shows_records) : undefined,
                records: close && Array.isArray(data.records) ? data.records : null
            });
        }

        // The old answer: the friends-only parts go to friends (and you) only.
        const streak = data.streak || {};
        const week = close && Array.isArray(data.week) ? data.week : null;
        return Object.assign(person, {
            streakCurrent: Number(streak.current) || 0,
            streakBest: Number(streak.best) || 0,
            mutual: null,
            friendsSince: null,
            week,
            weekCount: week ? week.filter(Boolean).length : 0,
            gym: close && data.favorite_gym && data.favorite_gym.name
                ? { name: data.favorite_gym.name, same_as_you: false } : null,
            bests: close ? { longest_streak: Number(streak.best) || 0, sessions: Number(data.workouts) || 0 } : null,
            ratings: close ? data.ratings : undefined,
            showsRecords: undefined,
            records: null
        });
    }

    // Who the page is drawn for. Your own preview is drawn as a friend or as
    // someone who isn't one, whichever the switch says.
    function seenAs() {
        if (model.relation !== 'self') return model.relation;
        return ui.as === 'friends' ? 'friend' : 'none';
    }

    // ---- the parts ------------------------------------------------------------
    function topBar() {
        if (model.relation === 'self') {
            return `<header class="pp-top">
                <a class="pp-icon" href="/html/dashboard.html" aria-label="Back to your profile"><i class="ph ph-arrow-left" aria-hidden="true"></i></a>
                <span class="pp-top-title">Your profile</span>
            </header>`;
        }
        return `<header class="pp-top">
            <button type="button" class="pp-icon" data-act="back" aria-label="Back"><i class="ph ph-arrow-left" aria-hidden="true"></i></button>
            <span class="pp-top-title" data-no-translate>@${escapeHtml(model.username)}</span>
            <button type="button" class="pp-icon" id="ppMoreBtn" data-act="more" aria-label="More" aria-haspopup="dialog" aria-expanded="false"><i class="ph ph-dots-three" aria-hidden="true"></i></button>
        </header>`;
    }

    function previewBanner() {
        let line;
        if (ui.as === 'everyone') {
            line = 'People who aren’t your friends see your trophies and your longest streak. Nothing about when or where you train.';
        } else if (model.showsRecords === true) {
            line = 'Friends see your week, your bests, your lifts and your trophies.';
        } else if (model.showsRecords === false) {
            line = 'Friends see your week, your bests and your trophies. Your lifts stay hidden until you turn on “Friends can see my records” on your profile.';
        } else {
            line = 'Friends see your week, your bests and your trophies.';
        }
        const choice = (key, label) =>
            `<button type="button" data-as="${key}" class="${ui.as === key ? 'on' : ''}" aria-pressed="${ui.as === key}">${label}</button>`;
        return `<section class="card pp-preview" aria-labelledby="ppPreviewTitle">
            <b id="ppPreviewTitle">This is what others see</b>
            <p>${escapeHtml(line)}</p>
            <div class="seg pp-seg" role="group" aria-label="Seen by">${choice('friends', 'Friends')}${choice('everyone', 'Everyone else')}</div>
        </section>`;
    }

    function mutualLine() {
        const mutual = model.mutual;
        const count = mutual ? Number(mutual.count) || 0 : 0;
        if (!count) return '';
        const people = Array.isArray(mutual.people) ? mutual.people.slice(0, 3) : [];
        const lead = people[0] || {};
        const leadName = String(lead.name || '').trim().split(/\s+/)[0] || (lead.username ? '@' + lead.username : '');
        const named = `<b data-no-translate>${escapeHtml(leadName)}</b>`;
        const text = count === 1 ? fillHtml('You both know {name}', { name: named })
            : count === 2 ? fillHtml('{name} and 1 other you know', { name: named })
                : fillHtml('{name} and {n} others you know', { name: named, n: escapeHtml(number(count - 1)) });
        const faces = people.map((person) => face(person, 'pp-mface')).join('');
        return `<p class="pp-mutual"><span class="pp-faces">${faces}</span><span>${text}</span></p>`;
    }

    function actionButton() {
        const user = model.username;
        if (model.relation === 'self') {
            const label = ui.as === 'friends' ? 'Friends see: Message' : 'Others see: Add friend';
            const icon = ui.as === 'friends' ? 'chat-circle' : 'user-plus';
            return `<div class="pp-acts is-inert"><span class="btn" aria-disabled="true"><i class="ph ph-${icon}" aria-hidden="true"></i>${label}</span></div>`;
        }
        const buttons = {
            none: `<button type="button" class="btn accent" id="ppAction" data-act="add"><i class="ph ph-user-plus" aria-hidden="true"></i>Add friend</button>`,
            sent: `<button type="button" class="btn quiet" id="ppAction" disabled><i class="ph ph-check" aria-hidden="true"></i>Request sent</button>`,
            incoming: `<button type="button" class="btn accent" id="ppAction" data-act="accept"><i class="ph ph-user-plus" aria-hidden="true"></i>Accept request</button>`,
            friend: `<a class="btn accent" id="ppAction" href="/html/social.html#messages/${encodeURIComponent(user)}"><i class="ph ph-chat-circle" aria-hidden="true"></i>Message</a>`
        };
        return `<div class="pp-acts">${buttons[model.relation] || buttons.none}</div>`;
    }

    function plate() {
        // Their rank after the handle, painted by ranks.js ([data-rank]); just
        // the handle until it comes, or when ranks are not on.
        const ranked = `<span data-rank="${escapeHtml(model.username)}" data-rank-sep=" · "></span>`;
        const flame = window.BroteinStreak ? window.BroteinStreak.badge(model.username, { large: true }) : '';
        const shown = model.name || '@' + model.username;
        if (VIOLET) {
            // The top bar, face, name and rank on a photo of a lift this
            // viewer can see (plain violet without one); the rest under it.
            const photo = shownPhotos()[0] || '';
            return `<section class="pp-plate vp-hero${photo ? '' : ' is-plain'}" aria-labelledby="ppName">
                ${photoHtml(photo)}
                ${topBar()}
                <div class="pp-plate-head">
                    ${face(model, 'pp-face')}
                    <div class="pp-who">
                        <h1 class="pp-name" id="ppName"><span data-no-translate>${escapeHtml(shown)}</span>${flame}</h1>
                        <p class="pp-handle"><span class="pp-at" data-no-translate>@${escapeHtml(model.username)}</span>${ranked}</p>
                    </div>
                </div>
            </section>
            ${model.relation === 'self' ? previewBanner() : ''}
            <div class="vp-plate-rest">
                ${model.bio ? `<p class="pp-bio" data-no-translate>${escapeHtml(model.bio)}</p>` : ''}
                ${model.relation === 'self' ? '' : mutualLine()}
                ${actionButton()}
            </div>`;
        }
        return `<section class="card pp-plate" aria-labelledby="ppName">
            <div class="pp-plate-head">
                ${face(model, 'pp-face')}
                <div class="pp-who">
                    <h1 class="pp-name" id="ppName"><span data-no-translate>${escapeHtml(shown)}</span>${flame}</h1>
                    <p class="pp-handle"><span class="pp-at" data-no-translate>@${escapeHtml(model.username)}</span>${ranked}</p>
                </div>
            </div>
            ${model.bio ? `<p class="pp-bio" data-no-translate>${escapeHtml(model.bio)}</p>` : ''}
            ${model.relation === 'self' ? '' : mutualLine()}
            ${actionButton()}
        </section>`;
    }

    // "<First>'s week": Monday to Sunday, the days they trained, where, and
    // since when you have been friends.
    function weekCard() {
        if (!model.week) return '';
        const self = model.relation === 'self';
        const title = self ? escapeHtml(t('Your week')) : fillHtml('{name}’s week', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>` });
        const count = model.weekCount;
        const so = count === 0 ? t('No sessions yet') : count === 1 ? t('1 session so far') : fill('{n} sessions so far', { n: number(count) });

        // Any Monday works for the day names; 1 January 2024 was one.
        const narrow = new Intl.DateTimeFormat(lang(), { weekday: 'narrow' });
        const long = new Intl.DateTimeFormat(lang(), { weekday: 'long' });
        const todayIndex = (new Date().getDay() + 6) % 7;
        const days = Array.from({ length: 7 }, (unused, i) => {
            const day = new Date(2024, 0, 1 + i);
            const done = Boolean(model.week[i]);
            const isToday = i === todayIndex;
            const said = [long.format(day)];
            if (done) said.push(t('trained'));
            if (isToday) said.push(t('today'));
            const classes = [done ? 'is-done' : '', isToday ? 'is-today' : '', i > todayIndex ? 'is-later' : ''].filter(Boolean).join(' ');
            return `<li class="${classes}"><span aria-hidden="true">${escapeHtml(narrow.format(day))}</span><i aria-hidden="true">${done ? TICK : ''}</i><span class="pp-said">${escapeHtml(said.join(', '))}</span></li>`;
        }).join('');

        const facts = [];
        if (model.gym) {
            const same = model.gym.same_as_you && !self ? '<span class="pp-chip">Same as you</span>' : '';
            facts.push(`<div class="pp-fact"><i class="ph ph-map-pin" aria-hidden="true"></i><span>${fillHtml('Trains at {gym}', { gym: `<b data-no-translate>${escapeHtml(model.gym.name)}</b>` })}</span>${same}</div>`);
        }
        if (model.friendsSince && !self) {
            const since = dateText(model.friendsSince, { month: 'long', year: 'numeric' });
            if (since) facts.push(`<div class="pp-fact"><i class="ph ph-users" aria-hidden="true"></i><span>${escapeHtml(fill('Friends since {date}', { date: since }))}</span></div>`);
        }
        if (model.relation === 'friend' && ui.planToCopy) {
            facts.push(`<button type="button" class="pp-fact pp-copy-plan" data-act="copy-plan"${ui.copying ? ' disabled aria-busy="true"' : ''}><i class="ph ph-copy" aria-hidden="true"></i><span>${fillHtml('Copy {name}’s workout plan', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>` })}</span><i class="ph ph-caret-right pp-go" aria-hidden="true"></i></button>`);
        }

        return `<section class="card pp-week" aria-labelledby="ppWeekTitle">
            <div class="pp-head"><h2 id="ppWeekTitle">${title}</h2><span class="pp-count">${escapeHtml(so)}</span></div>
            <ol class="pp-days" data-no-translate>${days}</ol>
            ${facts.length ? `<div class="pp-facts">${facts.join('')}</div>` : ''}
        </section>`;
    }

    // Whether the lifts themselves show (not just the note that they are private).
    function liftsShown() {
        return model.showsRecords === true;
    }

    function setText(weight, reps) {
        return number(weight) + ' kg' + (reps ? ' × ' + number(reps) : '');
    }

    // Big lifts first: squat, bench, deadlift, overhead press, barbell row and
    // pull-ups in that order, then other compound moves, then accessories.
    // The server's order holds inside each group.
    const BIG_LIFTS = [
        /squat/i, /bench press/i, /deadlift/i, /(overhead|military|shoulder) press/i,
        /(barbell|bent[- ]over|pendlay).*\brow\b/i, /(pull|chin)[- ]?ups?\b/i
    ];
    const NOT_BIG = /split|goblet|jump|sissy|hack|bulgarian/i;
    const COMPOUND = /press|\brow\b|dip|lunge|thrust|clean|snatch|step[- ]?up|push[- ]?up|pulldown/i;

    function liftRank(name) {
        const big = NOT_BIG.test(name) ? -1 : BIG_LIFTS.findIndex((re) => re.test(name));
        if (big !== -1) return big;
        return COMPOUND.test(name) ? BIG_LIFTS.length : BIG_LIFTS.length + 1;
    }

    function bigLiftsFirst(rows) {
        return rows.slice().sort((a, b) => liftRank(String(a.exercise || '')) - liftRank(String(b.exercise || '')));
    }

    // Personal records: the best set for each lift, when they share them.
    function recordsCard() {
        const self = model.relation === 'self';
        if (model.showsRecords === undefined && !model.records) return '';
        const head = (button) => `<div class="pp-head"><h2 id="ppRecTitle">Personal records</h2>${button || ''}</div>`;

        if (!liftsShown()) {
            const note = self
                ? `<p>${escapeHtml(t('Your lifts are private. Turn on “Friends can see my records” on your profile to show them.'))}</p>
                   <a class="pp-link" href="/html/dashboard.html">Your profile<i class="ph ph-caret-right" aria-hidden="true"></i></a>`
                : `<p><b>${fillHtml('{name} keeps lifts private.', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>` })}</b></p>`;
            return `<section class="card pp-recs" id="ppRecs" aria-labelledby="ppRecTitle">${head()}
                <div class="pp-quiet"><span class="pp-tile" aria-hidden="true"><i class="ph ph-lock-key"></i></span><div>${note}</div></div>
            </section>`;
        }

        const list = bigLiftsFirst(model.records || []);
        if (!list.length) {
            return `<section class="card pp-recs" id="ppRecs" aria-labelledby="ppRecTitle">${head()}
                <p class="pp-sub">No lifts with a weight logged yet.</p>
            </section>`;
        }

        const comparing = ui.compare && !self && Array.isArray(ui.mine);
        const mine = new Map();
        if (comparing) ui.mine.forEach((row) => mine.set(String(row.exercise || '').trim().toLowerCase(), row));

        const compare = self ? '' : `<button type="button" class="pp-link" id="ppCompare" data-act="compare" aria-pressed="${comparing}">${comparing ? 'Comparing' : 'Compare with me'}</button>`;
        const sub = comparing ? escapeHtml(t('Your best set sits under each lift you both do.'))
            : self ? escapeHtml(t('Your best set for each lift.'))
                : fillHtml('{name}’s best set for each lift.', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>` });

        const rows = (ui.expanded ? list : list.slice(0, 4)).map((row) => {
            const fresh = daysAgo(row.achieved_on) < 7 ? ' <span class="pp-new">New</span>' : '';
            const when = dayMonthText(row.achieved_on);
            const yours = comparing ? mine.get(String(row.exercise || '').trim().toLowerCase()) : null;
            const you = yours ? `<span class="pp-you">${fillHtml('You {set}', { set: `<b>${escapeHtml(setText(yours.weight_kg, yours.reps))}</b>` })}</span>` : '';
            if (VIOLET) {
                // A tile: the lift's photo, the set, then its name and day.
                return `<li class="pp-rec vp-rec">
                    ${photoHtml(photos.get(row.exercise))}
                    <span class="pp-rec-v"><span><strong>${escapeHtml(number(row.weight_kg))}</strong><em>kg</em>${row.reps ? `<em class="vp-reps">× ${escapeHtml(number(row.reps))}</em>` : ''}</span></span>
                    <span class="pp-rec-l"><b><span data-no-translate>${escapeHtml(row.exercise)}</span>${fresh}</b>${when ? `<small>${escapeHtml(when)}</small>` : ''}${you}</span>
                </li>`;
            }
            return `<li class="pp-rec">
                <span class="pp-rec-l"><b><span data-no-translate>${escapeHtml(row.exercise)}</span>${fresh}</b>${when ? `<small>${escapeHtml(when)}</small>` : ''}</span>
                <span class="pp-rec-v"><span><strong>${escapeHtml(number(row.weight_kg))}</strong><em>kg${row.reps ? ' × ' + escapeHtml(number(row.reps)) : ''}</em></span>${you}</span>
            </li>`;
        }).join('');

        const more = list.length > 4
            ? `<button type="button" class="pp-link pp-all" data-act="lifts" aria-expanded="${ui.expanded}">${escapeHtml(ui.expanded ? t('Show fewer') : fill('Show all {n} lifts', { n: number(list.length) }))}</button>`
            : '';

        return `<section class="card pp-recs" id="ppRecs" aria-labelledby="ppRecTitle">${head(compare)}
            <p class="pp-sub">${sub}</p>
            <ul class="pp-rec-list">${rows}</ul>
            ${more}
        </section>`;
    }

    function bestsCard() {
        const b = model.bests;
        if (!b) return '';
        const has = (value) => value !== null && value !== undefined && value !== '';
        // The violet look gives each tile a round icon.
        const tile = (value, unit, label, small, icon) => `<div>
                ${VIOLET ? `<span class="vp-disc" aria-hidden="true"><i class="ph ph-${icon}"></i></span>` : ''}
                <b>${escapeHtml(number(value))}${unit ? `<small>${unit}</small>` : ''}</b>
                <span>${label}</span>${small ? `<em>${escapeHtml(small)}</em>` : ''}
            </div>`;
        const tiles = [];
        if (has(b.longest_streak)) tiles.push(tile(b.longest_streak, Number(b.longest_streak) === 1 ? 'day' : 'days', 'Longest streak', '', 'fire'));
        if (has(b.best_week)) {
            const of = b.best_week_of ? dayMonthText(b.best_week_of) : '';
            tiles.push(tile(b.best_week, Number(b.best_week) === 1 ? 'session' : 'sessions', 'Best week', of ? fill('Week of {date}', { date: of }) : '', 'calendar-check'));
        }
        if (has(b.full_weeks)) tiles.push(tile(b.full_weeks, '', 'Full weeks', t('Every planned session done'), 'check-circle'));
        if (has(b.sessions)) {
            const since = b.first_session ? dayMonthText(b.first_session) : '';
            tiles.push(tile(b.sessions, '', 'Sessions logged', since ? fill('Since {date}', { date: since }) : '', 'barbell'));
        }
        if (!tiles.length) return '';
        // Nothing logged yet: one kind line, not a grid of zeros.
        const values = [b.longest_streak, b.best_week, b.full_weeks, b.sessions].filter(has);
        if (values.every((value) => !Number(value))) {
            const line = model.relation === 'self'
                ? escapeHtml(t('Your bests show up after your first session.'))
                : fillHtml('{name} hasn’t logged a session yet.', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>` });
            return `<section class="card pp-bests-card" aria-labelledby="ppBestTitle">
                <div class="pp-head"><h2 id="ppBestTitle">Personal bests</h2></div>
                <p class="pp-sub pp-none">${line}</p>
            </section>`;
        }
        return `<section class="card pp-bests-card" aria-labelledby="ppBestTitle">
            <div class="pp-head"><h2 id="ppBestTitle">Personal bests</h2></div>
            <div class="pp-bests${tiles.length % 2 ? ' is-odd' : ''}">${tiles.join('')}</div>
        </section>`;
    }

    // The four newest trophies on a shelf, and (for friends) the one they are
    // closest to.
    function trophyCase(close) {
        const xp = window.BroteinXP;
        const all = xp ? xp.ACHIEVEMENTS.length : 0;
        const earned = xp ? xp.earnedList(model.achievements) : [];
        const self = model.relation === 'self';
        const link = self ? '/html/achievements.html' : `/html/achievements.html?u=${encodeURIComponent(model.username)}`;

        let body;
        if (!earned.length) {
            body = '<p class="pp-sub pp-none">No trophies yet.</p>';
        } else if (VIOLET) {
            // The four newest as chips on a photo of another lift this viewer
            // can see (plain violet without one).
            const photo = shownPhotos()[1] || '';
            const chips = earned.slice(0, 4).map((item) => {
                const when = item.at ? dayMonthText(item.at) : '';
                return `<a class="vp-chip" href="${link}">
                    <span class="vp-medal"><i class="ph ph-${MEDALS[item.key] || 'trophy'}" aria-hidden="true"></i></span>
                    <span><b>${escapeHtml(item.title)}</b>${when ? `<small>${escapeHtml(when)}</small>` : ''}</span>
                </a>`;
            }).join('');
            body = `<div class="vp-shelf${photo ? '' : ' is-plain'}">${photoHtml(photo)}${chips}</div>`;
        } else {
            const shelf = earned.slice(0, 4).map((item) => {
                const when = item.at ? dayMonthText(item.at) : '';
                return `<a class="pp-trophy" href="${link}">
                    <span class="pp-medal"><i class="ph ph-${MEDALS[item.key] || 'trophy'}" aria-hidden="true"></i></span>
                    <b>${escapeHtml(item.title)}</b><small>${escapeHtml(when)}</small>
                </a>`;
            });
            while (shelf.length < 4) shelf.push('<span class="pp-trophy is-empty" aria-hidden="true"><span class="pp-medal"></span><b></b><small></small></span>');
            body = `<div class="pp-shelf">${shelf.join('')}</div>`;
        }

        let next = '';
        if (close && xp && typeof xp.nextUp === 'function') {
            const facts = { streak: model.streakCurrent };
            if (model.bests && model.bests.sessions !== undefined && model.bests.sessions !== null) facts.workouts = Number(model.bests.sessions) || 0;
            if (model.ratings !== undefined && model.ratings !== null) facts.ratings = Number(model.ratings) || 0;
            const up = xp.nextUp(model.achievements, facts);
            if (up) {
                const counted = up.have !== null && up.have !== undefined && up.need;
                const share = counted ? Math.round((up.have / up.need) * 100) : 0;
                const tally = counted ? escapeHtml(fill('{n} of {m}', { n: number(up.have), m: number(up.need) })) : '';
                next = `<div class="pp-next">
                    <span class="pp-medal is-next"><i class="ph ph-${MEDALS[up.key] || 'trophy'}" aria-hidden="true"></i></span>
                    <div>
                        <b>${escapeHtml(fill('Next up: {title}', { title: t(up.title) }))}</b>
                        <small>${escapeHtml(t(up.note))}</small>
                        ${counted ? `<div class="pp-tally"><span class="tally-track" role="progressbar" aria-valuemin="0" aria-valuemax="${up.need}" aria-valuenow="${up.have}" aria-label="${tally}"><span class="tally-fill" style="--p: ${share}%"></span></span><small aria-hidden="true">${tally}</small></div>` : ''}
                    </div>
                </div>`;
            }
        }

        const see = earned.length
            ? `<div class="pp-seeall"><a class="pp-link" href="${link}">${VIOLET ? '<span class="vp-ic" aria-hidden="true"><i class="ph ph-trophy"></i></span>' : ''}<span>${self
                ? escapeHtml(fill('See your {n}', { n: number(earned.length) }))
                : fillHtml('See {name}’s {n}', { name: `<span data-no-translate>${escapeHtml(model.first)}</span>`, n: escapeHtml(number(earned.length)) })}</span><i class="ph ph-caret-right" aria-hidden="true"></i></a></div>`
            : '';

        return `<section class="card pp-case" aria-labelledby="ppCaseTitle">
            <div class="pp-head"><h2 id="ppCaseTitle">Trophy case</h2><span class="pp-count">${escapeHtml(fill('{n} of {m}', { n: number(earned.length), m: number(all) }))}</span></div>
            ${body}${next}${see}
        </section>`;
    }

    // Someone who isn't a friend sees how long it lasted, not which days.
    function longestCard() {
        const n = model.streakBest;
        return `<section class="card pp-longest" aria-labelledby="ppLongTitle">
            <span id="ppLongTitle">Longest streak</span>
            <b>${escapeHtml(number(n))}<small>${n === 1 ? 'day' : 'days'}</small></b>
        </section>`;
    }

    function friendsNote() {
        const named = `<span data-no-translate>${escapeHtml(model.first)}</span>`;
        let text;
        if (model.relation === 'self') text = escapeHtml(t('Friends see more: your week, your bests, and your lifts if you share them.'));
        else if (model.relation === 'sent') text = fillHtml('You’ll see more once {name} accepts.', { name: named });
        else if (model.relation === 'incoming') text = fillHtml('Accept to see {name}’s week and personal bests.', { name: named });
        else text = fillHtml('Add {name} as a friend to see their week and personal bests.', { name: named });
        return `<div class="card pp-note"><span class="pp-tile" aria-hidden="true"><i class="ph ph-users"></i></span><p>${text}</p></div>`;
    }

    // ---- drawing --------------------------------------------------------------
    function draw() {
        const view = $('profileView');
        const as = seenAs();
        const left = [];
        const right = [];
        // The violet look puts the top bar and your preview's banner in the plate.
        if (model.relation === 'self' && !VIOLET) left.push(previewBanner());
        left.push(plate());

        if (as === 'friend') {
            left.push(weekCard());
            // Lifts that show come first; a private note sits under the bests.
            if (liftsShown()) right.push(recordsCard(), bestsCard());
            else right.push(bestsCard(), recordsCard());
            right.push(trophyCase(true));
        } else {
            right.push(trophyCase(false), longestCard(), friendsNote());
        }

        // Faces already drawn (or showing a photo) are kept, so switching the
        // preview or answering a request does not flash the drawn face first.
        const kept = new Map();
        const faceKey = (el) => [el.className.replace(/\bis-\w+/g, '').trim(), el.dataset.avatar, el.getAttribute('data-avatar-url')].join('|');
        view.querySelectorAll('[data-avatar]').forEach((el) => {
            const k = faceKey(el);
            if (!kept.has(k)) kept.set(k, []);
            kept.get(k).push(el);
        });
        view.innerHTML = (VIOLET ? '' : topBar()) +
            `<div class="pp-col pp-left">${left.join('')}</div>` +
            `<div class="pp-col pp-right">${right.filter(Boolean).join('')}</div>`;
        view.querySelectorAll('[data-avatar]').forEach((el) => {
            const old = (kept.get(faceKey(el)) || []).shift();
            if (old) el.replaceWith(old);
        });
        if ($('ppMore') && $('ppMore').classList.contains('is-open')) drawMore();
        if (VIOLET) needPhotos();
    }

    // ---- the violet look: photos of the lifts this viewer can see -----------------
    // Exercise form photos from the library (exercise-library.js, loaded here
    // only for the look), by exercise name. Only lifts this view shows give
    // photos: a private profile or "Everyone else" stays plain violet.
    const photos = new Map();   // exercise name -> photo address, '' for none
    let library = null;

    function withLibrary() {
        if (!library) {
            library = new Promise((resolve) => {
                if (window.BroteinExercises) return resolve();
                const script = document.createElement('script');
                script.src = '/js/exercise-library.js?v=9';
                script.onload = resolve;
                script.onerror = resolve;
                document.head.appendChild(script);
            }).then(() => (window.BroteinExercises
                ? window.BroteinExercises.ready().then(() => window.BroteinExercises, () => null)
                : null));
        }
        return library;
    }

    // The library's own name for it, else its best match that has every
    // word of the name ("Squat" finds a squat, never a lunge).
    function photoFor(lib, name) {
        const words = String(name).toLowerCase().split(/\s+/).filter(Boolean);
        const hit = lib.search(name)[0];
        const item = lib.find(name) || (hit && words.every((w) => hit.name.toLowerCase().includes(w)) ? hit : null);
        const pair = item ? lib.photos(item) : null;
        return pair ? pair[0] : '';
    }

    function photoHtml(url) {
        return `<span class="vp-photo" aria-hidden="true">${url ? `<img src="${escapeHtml(url)}" alt="" decoding="async">` : ''}</span>`;
    }

    function shownRecords() {
        return seenAs() === 'friend' && liftsShown() ? bigLiftsFirst(model.records || []) : [];
    }

    // Each photo once, big lifts first: the header takes the first, the
    // trophy case the second.
    function shownPhotos() {
        return [...new Set(shownRecords().map((row) => photos.get(row.exercise)).filter(Boolean))];
    }

    // Asked once per name; drawn again when any photo turns up.
    function needPhotos() {
        const names = shownRecords().map((row) => row.exercise).filter((name) => name && !photos.has(name));
        if (!names.length) return;
        names.forEach((name) => photos.set(name, ''));
        withLibrary().then((lib) => {
            if (!lib || !model) return;
            names.forEach((name) => photos.set(name, photoFor(lib, name)));
            if (names.some((name) => photos.get(name))) draw();
        });
    }

    // Only the records card, for Compare and Show all (the faces stay put).
    function redrawRecords(focusId) {
        const card = $('ppRecs');
        if (!card) return draw();
        card.outerHTML = recordsCard();
        const target = $(focusId) || document.querySelector('#ppRecs [data-act="lifts"]');
        if (target) target.focus({ preventScroll: true });
    }

    function show(which) {
        ['ppLoading', 'guestCard', 'missingCard', 'profileView'].forEach((id) => {
            if ($(id)) $(id).hidden = id !== which;
        });
    }

    function missing(title, note, retry) {
        $('missingTitle').textContent = title;
        $('missingNote').textContent = note;
        // The profile could not be loaded: the button asks again instead.
        if (retry) $('missingAction').outerHTML = `<a href="${escapeHtml(location.href)}" class="btn accent" id="missingAction"><i class="ph ph-arrow-clockwise" aria-hidden="true"></i>Try again</a>`;
        show('missingCard');
    }

    // Ask again rather than guess: adding someone who already asked you makes
    // you friends outright, and removing a friend takes their week away.
    async function reload() {
        const { data, error } = await call('public_profile', { p_username: model.username });
        if (error || !data) return false;
        model = toModel(data);
        if (window.BroteinStreak) window.BroteinStreak.know(model.username, model.streakCurrent, model.isAdmin);
        if (!liftsShown()) ui.compare = false;
        draw();
        return true;
    }

    // ---- friend actions ---------------------------------------------------------
    async function friendAction(button) {
        const accept = button.dataset.act === 'accept';
        button.disabled = true;
        const { error } = accept
            ? await call('respond_friend_request', { p_username: model.username, p_accept: true })
            : await call('send_friend_request', { p_username: model.username });
        if (error) {
            button.disabled = false;
            toast('Something went wrong. Try again.', { tone: 'error' });
            return;
        }
        if (!(await reload())) {
            model.relation = accept ? 'friend' : 'sent';
            draw();
        }
        toast(model.relation === 'friend' ? 'You’re friends now' : 'Request sent');
        const next = $('ppAction');
        if (next && !next.disabled) next.focus({ preventScroll: true });
    }

    async function toggleCompare(button) {
        if (ui.compare) {
            ui.compare = false;
            redrawRecords('ppCompare');
            return;
        }
        if (!Array.isArray(ui.mine)) {
            button.disabled = true;
            const { data, error } = await call('my_records');
            if (error || !Array.isArray(data)) {
                button.disabled = false;
                toast('Couldn’t load your lifts. Try again.', { tone: 'error' });
                return;
            }
            ui.mine = data;
        }
        ui.compare = true;
        redrawRecords('ppCompare');
    }

    function goBack() {
        let fromHere = false;
        try {
            fromHere = Boolean(document.referrer) && new URL(document.referrer).origin === location.origin;
        } catch (error) {
            fromHere = false;
        }
        if (fromHere && history.length > 1) history.back();
        else location.href = '/html/social.html#people';
    }

    // ---- the More menu ------------------------------------------------------------
    function moreSheet() {
        let sheet = $('ppMore');
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.className = 'sheet pp-sheet';
        sheet.id = 'ppMore';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'ppMoreTitle');
        // The steps are drawn inside a body of their own, so the sheet's top bar
        // (ui.js puts it first in the card on a phone) stays between them.
        sheet.innerHTML = '<div class="sheet-card" tabindex="-1"><div id="ppMoreBody"></div></div>';
        document.body.appendChild(sheet);
        sheet.addEventListener('click', onSheetClick);
        return sheet;
    }

    // Report photo only for a photo this viewer still sees, from the updated database.
    function canReport() {
        const url = model.avatarUrl;
        const avatars = window.BroteinAvatar;
        if (!url || !model.v2 || model.relation === 'self' || !window.BroteinPhotoReport) return false;
        if (avatars && typeof avatars.photoOk === 'function' && !avatars.photoOk(url)) return false;
        if (avatars && typeof avatars.isHidden === 'function' && avatars.isHidden(url)) return false;
        return true;
    }

    function drawMore() {
        const body = $('ppMoreBody');
        if (!body) return;
        const named = `<span data-no-translate>${escapeHtml(model.first)}</span>`;
        if (ui.step === 'unfriend') {
            body.innerHTML = `<h3 id="ppMoreTitle">${fillHtml('Remove {name} as a friend?', { name: named })}</h3>
                <p class="sheet-lead">You can add each other again later.</p>
                <div class="sheet-actions is-stacked">
                    <button type="button" class="btn danger" data-more="unfriend-yes"><i class="ph ph-user-minus" aria-hidden="true"></i>Remove friend</button>
                    <button type="button" class="btn quiet" data-sheet-cancel>Keep</button>
                </div>`;
            return;
        }
        const rows = [];
        if (canReport()) rows.push('<button type="button" data-more="report"><i class="ph ph-flag" aria-hidden="true"></i>Report photo</button>');
        if (model.relation === 'friend') rows.push('<button type="button" data-more="unfriend"><i class="ph ph-user-minus" aria-hidden="true"></i>Remove friend</button>');
        rows.push('<button type="button" data-more="copy"><i class="ph ph-copy" aria-hidden="true"></i>Copy profile link</button>');
        body.innerHTML = `<div class="pp-sheet-who">
                ${face(model, 'pp-sface')}
                <span><h3 id="ppMoreTitle" data-no-translate>${escapeHtml(model.name || '@' + model.username)}</h3><small data-no-translate>@${escapeHtml(model.username)}</small></span>
            </div>
            <div class="pp-choices">${rows.join('')}</div>
            <button type="button" class="btn quiet wide" data-sheet-cancel>Cancel</button>`;
    }

    function openMore() {
        const sheet = moreSheet();
        ui.step = 'menu';
        drawMore();
        sheet.classList.add('is-open');
        if ($('ppMoreBtn')) $('ppMoreBtn').setAttribute('aria-expanded', 'true');
        const first = sheet.querySelector('.pp-choices button');
        if (first) first.focus({ preventScroll: true });
    }

    function closeMore(returnFocus) {
        const sheet = $('ppMore');
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        const button = $('ppMoreBtn');
        if (button) button.setAttribute('aria-expanded', 'false');
        if (returnFocus === false) return;
        if (button) button.focus({ preventScroll: true });
    }

    // The clipboard, or the old copy command where it is missing, refuses or
    // never answers (a browser that asks first).
    async function copyText(text) {
        let done = false;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            const late = new Promise((resolve) => setTimeout(() => resolve(false), 2000));
            done = await Promise.race([navigator.clipboard.writeText(text).then(() => true), late]).catch(() => false);
        }
        if (done) return true;
        const box = document.createElement('textarea');
        box.value = text;
        box.setAttribute('readonly', '');
        box.className = 'pp-copy-box';
        document.body.appendChild(box);
        box.select();
        try {
            done = document.execCommand('copy');
        } catch (error) {
            done = false;
        }
        box.remove();
        return done;
    }

    async function copyLink() {
        closeMore();
        const link = new URL('/html/profile.html?u=' + encodeURIComponent(model.username), location.href).href;
        const done = await copyText(link);
        if ($('ppMoreBtn')) $('ppMoreBtn').focus({ preventScroll: true });
        toast(done ? 'Link copied' : 'Couldn’t copy the link', done ? {} : { tone: 'error' });
    }

    async function removeFriend(button) {
        button.disabled = true;
        const { error } = await call('remove_friend', { p_username: model.username });
        if (error) {
            button.disabled = false;
            toast('Something went wrong. Try again.', { tone: 'error' });
            return;
        }
        closeMore(false);
        if (!(await reload())) {
            model.relation = 'none';
            draw();
        }
        toast('Removed from friends');
        if ($('ppMoreBtn')) $('ppMoreBtn').focus({ preventScroll: true });
    }

    function reportPhoto() {
        closeMore(false);
        window.BroteinPhotoReport.open({
            username: model.username,
            name: model.first,
            url: model.avatarUrl,
            opener: $('ppMoreBtn'),
            onDone: () => {
                // The photo is hidden for this viewer now: the drawn face, no Report.
                closeMore(false);
                draw();
                if ($('ppMoreBtn')) $('ppMoreBtn').focus({ preventScroll: true });
            }
        });
    }

    function onSheetClick(event) {
        const sheet = $('ppMore');
        // A click on the dim backdrop (a computer; ui.js handles phones).
        if (event.target === sheet) {
            if (!window.matchMedia('(max-width: 1080px)').matches) closeMore();
            return;
        }
        const target = event.target.closest('button');
        if (!target) return;
        if (target.matches('[data-sheet-cancel]')) return closeMore();
        const what = target.dataset.more;
        if (what === 'copy') copyLink();
        else if (what === 'report') reportPhoto();
        else if (what === 'unfriend') {
            ui.step = 'unfriend';
            drawMore();
            const yes = sheet.querySelector('[data-more="unfriend-yes"]');
            if (yes) yes.focus({ preventScroll: true });
        } else if (what === 'unfriend-yes') removeFriend(target);
    }

    // ---- taps on the page -----------------------------------------------------------
    $('profileView').addEventListener('click', (event) => {
        const target = event.target.closest('button, [data-act]');
        if (!target || !model) return;
        if (target.dataset.as) {
            if (ui.as === target.dataset.as) return;
            ui.as = target.dataset.as;
            draw();
            const pressed = document.querySelector(`#profileView [data-as="${ui.as}"]`);
            if (pressed) pressed.focus({ preventScroll: true });
            return;
        }
        const act = target.dataset.act;
        if (act === 'back') goBack();
        else if (act === 'more') openMore();
        else if (act === 'add' || act === 'accept') friendAction(target);
        else if (act === 'compare') toggleCompare(target);
        else if (act === 'copy-plan') copyPlan();
        else if (act === 'lifts') {
            ui.expanded = !ui.expanded;
            redrawRecords();
        }
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && $('ppMore') && $('ppMore').classList.contains('is-open')) closeMore();
    });

    // i18n.js is deferred, so it may not have run when the answer comes back:
    // wait for it. The text has names and numbers filled in, so a new language
    // means drawing again (once i18n.js has switched, hence the timeout).
    const ready = new Promise((resolve) => {
        if (document.readyState !== 'loading') resolve();
        else document.addEventListener('DOMContentLoaded', resolve, { once: true });
    });
    document.addEventListener('languagechange', () => setTimeout(() => {
        if (model && !$('profileView').hidden) draw();
    }));

    // ---- load -------------------------------------------------------------------------
    async function start() {
        if (!db) return show('guestCard');

        let session = null;
        try {
            ({ data: { session } } = await db.auth.getSession());
        } catch (error) {
            session = null;
        }
        if (!session) return show('guestCard');

        // No handle asked for: your own hub is the page you wanted.
        if (!wanted) {
            window.location.replace('/html/dashboard.html');
            return;
        }

        const { data, error } = await call('public_profile', { p_username: wanted });
        await ready;
        if (error) return missing('Couldn’t load that profile', 'Check your signal and try again.', true);
        if (!data) return missing('Nobody here', fill('Nobody goes by @{name}.', { name: wanted }));

        model = toModel(data);
        document.title = `Brotein | ${model.name || '@' + model.username}`;
        // The flame beside the name: the streak came with the profile. Admins
        // wear the crown whatever their streak, so the flag goes along.
        if (window.BroteinStreak) window.BroteinStreak.know(model.username, model.streakCurrent, model.isAdmin);
        show('profileView');
        draw();
        checkPlanToCopy();
    }

    start();
})();
