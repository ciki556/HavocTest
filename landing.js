// The public home page: the ring that counts the page in and folds into the
// logo, the stream that runs from that logo to the footer, the hero window
// logging a workout by itself, and the days meter. Nothing here listens to
// scroll: the stream is poured by a CSS scroll timeline, and this file only
// measures where its ends and its nodes go.
(function () {
    const root = document.documentElement;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const $ = (id) => document.getElementById(id);

    // ---- the count-in -----------------------------------------------------
    (function countIn() {
        const cover = $('countin');
        if (!cover || !root.classList.contains('countin')) return;
        const logo = document.querySelector('.nav .logo img');
        const fill = $('countinFill'), num = $('countinNum');
        const len = 2 * Math.PI * 44;

        // Where the ring will fold to: the middle of the logo.
        function aim() {
            const r = logo ? logo.getBoundingClientRect() : { left: 40, top: 22, width: 60, height: 24 };
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            cover.style.setProperty('--cx', cx + 'px');
            cover.style.setProperty('--cy', cy + 'px');
            cover.style.setProperty('--dx', (cx - window.innerWidth / 2) + 'px');
            cover.style.setProperty('--dy', (cy - window.innerHeight / 2) + 'px');
        }

        function done() {
            cover.remove();
            root.classList.remove('countin');
            try { sessionStorage.setItem('brotein-counted', '1'); } catch (error) {}
        }

        // Animation frames stop in a background tab, which would leave the
        // cover up; so each step takes whichever of the next frame or a short
        // timer comes first, and progress is read from the clock.
        function nextFrame(callback) {
            let ran = false;
            const run = () => { if (!ran) { ran = true; callback(); } };
            requestAnimationFrame(run);
            setTimeout(run, 60);
        }

        aim();
        const t0 = performance.now(), dur = 1000;
        function step() {
            const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - Math.pow(1 - k, 3);
            num.textContent = Math.round(e * 100);
            fill.setAttribute('stroke-dasharray', (len * e).toFixed(1) + ' ' + len.toFixed(1));
            if (k < 1) return nextFrame(step);
            setTimeout(() => {
                aim();
                cover.classList.add('is-folding');
                setTimeout(done, 660);
            }, 140);
        }
        nextFrame(step);
    })();

    // ---- the stream: where it starts, where it ends, where its nodes sit ----
    (function stream() {
        const holder = $('stream');
        if (!holder) return;
        const bed = $('streamBed'), flow = $('streamFlow');
        const topLogo = document.querySelector('.nav .logo img');
        const footer = document.querySelector('.foot');
        const runner = document.querySelector('.runner');

        function pageY(el) {
            const r = el.getBoundingClientRect();
            return { top: r.top + window.scrollY, height: r.height };
        }

        function layout() {
            const pageH = document.body.scrollHeight;
            if (topLogo) {
                const a = pageY(topLogo);
                root.style.setProperty('--stream-top', Math.round(a.top + a.height / 2) + 'px');
            }
            // The backdrop needs to know where the hero ends and the band of
            // running names sits: the outline is cut off by it, the dots start under it.
            if (runner) {
                const r = pageY(runner);
                root.style.setProperty('--hero-bottom', Math.round(r.top) + 'px');
                root.style.setProperty('--runner-bottom', Math.round(r.top + r.height) + 'px');
            }
            // It stops level with the rule above the footer.
            let endY = pageH - 60;
            if (footer) endY = Math.round(pageY(footer).top);
            root.style.setProperty('--stream-bottom', Math.max(0, pageH - endY) + 'px');
            // One node beside each section heading, in both layers: plain in
            // the bed, lit in the flow, so the pour lights them as it passes.
            const nodes = [...document.querySelectorAll('[data-node]')].map((heading) => {
                const p = pageY(heading);
                const size = parseFloat(getComputedStyle(heading).fontSize) || 40;
                return Math.round(p.top + size * 0.48);
            });
            [bed, flow].forEach((layer) => {
                layer.querySelectorAll('.node').forEach((n) => n.remove());
                nodes.concat(endY).forEach((y, i) => {
                    const dot = document.createElement('i');
                    dot.className = i === nodes.length ? 'node end' : 'node';
                    dot.style.top = y + 'px';
                    layer.appendChild(dot);
                });
            });
        }

        layout();
        // Fonts, images and the 3D stage all change the page's height.
        new ResizeObserver(layout).observe(document.body);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    })();

    // ---- the hero window: a push day that ticks itself off, one exercise at a time ----
    (function liveWindow() {
        const win = $('heroWindow');
        if (!win) return;
        const sets = [...win.querySelectorAll('.win-sets li')];
        const bar = $('winBar'), count = $('winCount'), note = $('winNote'), week = $('winWeek'), state = $('winState');
        let done = 0, timer = null, visible = true;

        function paint() {
            sets.forEach((li, n) => li.classList.toggle('done', n < done));
            bar.style.width = Math.round(done / sets.length * 100) + '%';
            count.textContent = `${done} of ${sets.length} exercises`;
            const finished = done === sets.length;
            state.textContent = finished ? 'Done' : 'Logging';
            note.textContent = finished ? 'Workout finished. Nice work.' : 'Tick each one off as you go.';
            week.textContent = finished ? '1 of 4 this week' : '0 of 4 this week';
        }

        function next() {
            if (!visible || document.hidden) { timer = null; return; }
            if (done < sets.length) {
                done += 1;
                paint();
                timer = setTimeout(next, done === sets.length ? 2800 : 950);
            } else {
                done = 0;
                paint();
                timer = setTimeout(next, 1100);
            }
        }

        function resume() {
            if (!timer && visible && !document.hidden) timer = setTimeout(next, 700);
        }

        if (reduced) {
            done = sets.length;
            paint();
            return;
        }
        paint();
        new IntersectionObserver((entries) => {
            visible = entries[0].isIntersecting;
            resume();
        }, { threshold: 0.2 }).observe(win);
        document.addEventListener('visibilitychange', resume);
    })();

    // ---- the days stepper: the same split and week layout the plan builder uses ----
    (function meter() {
        const box = $('daysStep'), out = $('daysOut'), plan = $('weekPlan');
        const title = $('ddTitle'), body = $('ddBody');
        const down = $('daysDown'), up = $('daysUp');
        if (!box || !plan) return;
        const MIN = 2, MAX = 6;
        const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const SPLITS = {
            2: ['Upper', 'Lower'],
            3: ['Push', 'Pull', 'Legs'],
            4: ['Push', 'Pull', 'Legs', 'Arms'],
            5: ['Push', 'Pull', 'Legs', 'Chest & Back', 'Arms'],
            6: ['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs']
        };
        const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
        // What a session of each kind looks like: the shape the plan builder
        // gives it (a push day is two chest, two shoulders, two triceps).
        const SESSIONS = {
            Push: [['Bench press', '3 × 6-8'], ['Incline dumbbell press', '2 × 6-8'], ['Overhead press', '3 × 6-8'], ['Lateral raise', '2 × 8-10'], ['Triceps pushdown', '2 × 6-8'], ['Overhead triceps extension', '2 × 6-8']],
            Pull: [['Lat pulldown', '3 × 6-8'], ['Barbell row', '3 × 6-8'], ['Seated cable row', '2 × 6-8'], ['Rear delt fly', '2 × 8-10'], ['Barbell curl', '2 × 6-8'], ['Hammer curl', '2 × 6-8']],
            Legs: [['Back squat', '3 × 6-8'], ['Romanian deadlift', '3 × 6-8'], ['Leg press', '2 × 6-8'], ['Lying leg curl', '2 × 6-8'], ['Standing calf raise', '2 × 8-10']],
            Arms: [['Barbell curl', '3 × 6-8'], ['Skull crusher', '3 × 6-8'], ['Incline dumbbell curl', '2 × 6-8'], ['Triceps pushdown', '2 × 6-8'], ['Hammer curl', '2 × 6-8'], ['Lateral raise', '2 × 8-10']],
            'Chest & Back': [['Bench press', '3 × 6-8'], ['Barbell row', '3 × 6-8'], ['Incline dumbbell press', '2 × 6-8'], ['Lat pulldown', '2 × 6-8'], ['Cable fly', '2 × 8-10'], ['Rear delt fly', '2 × 8-10']],
            Upper: [['Bench press', '3 × 6-8'], ['Barbell row', '3 × 6-8'], ['Overhead press', '2 × 6-8'], ['Lat pulldown', '2 × 6-8'], ['Barbell curl', '2 × 6-8'], ['Triceps pushdown', '2 × 6-8']],
            Lower: [['Back squat', '3 × 6-8'], ['Romanian deadlift', '3 × 6-8'], ['Leg press', '2 × 6-8'], ['Lying leg curl', '2 × 6-8'], ['Standing calf raise', '2 × 8-10']]
        };
        let days = 4;
        let chosen = 0;      // which weekday's session is showing, Monday = 0
        let week = [];       // the seven days: a session name, or null for rest

        // Mirrors getWeeklyTrainingLayout() in plan-builder.js: up to three days
        // in a row, then a rest day, then the remainder.
        function layout(n) {
            const first = n <= 3 ? n : Math.ceil(n / 2);
            const second = n <= 3 ? 0 : Math.floor(n / 2);
            const week = [];
            for (let i = 0; i < first; i++) week.push(true);
            if (second) week.push(false);
            for (let i = 0; i < second; i++) week.push(true);
            while (week.length < 7) week.push(false);
            return week;
        }

        // The exercises for the chosen day, under the week.
        function drawDay() {
            const session = week[chosen];
            plan.querySelectorAll('.wp').forEach((chip, i) => {
                chip.classList.toggle('sel', i === chosen);
                chip.setAttribute('aria-pressed', String(i === chosen));
            });
            if (!session) {
                title.textContent = `${DAY_NAMES[chosen]}: rest day`;
                body.innerHTML = '<p class="dd-rest">Nothing to lift. Recovery is part of the plan.</p>';
                return;
            }
            title.textContent = `${DAY_NAMES[chosen]}: ${session}`;
            body.innerHTML = '<ul class="dd-list">' + SESSIONS[session].map(([name, sets]) =>
                `<li>${name}<span>${sets}</span></li>`).join('') + '</ul>';
        }

        function draw() {
            const names = SPLITS[days].slice();
            out.textContent = days;
            down.disabled = days <= MIN;
            up.disabled = days >= MAX;
            week = layout(days).map((training) => training ? names.shift() : null);
            plan.innerHTML = week.map((session, i) =>
                `<button type="button" class="wp${session ? ' on' : ''}" data-day="${i}"><span>${DAYS[i]}</span><b>${session || 'Rest'}</b></button>`).join('');
            drawDay();
        }

        function step(by) {
            days = Math.max(MIN, Math.min(MAX, days + by));
            box.classList.remove('is-new');   // the hint has done its job
            draw();
        }

        plan.addEventListener('click', (event) => {
            const chip = event.target.closest('[data-day]');
            if (!chip) return;
            chosen = Number(chip.dataset.day);
            plan.classList.remove('is-new');
            drawDay();
        });

        down.addEventListener('click', () => step(-1));
        up.addEventListener('click', () => step(1));
        // With either arrow focused, the keyboard's arrows work too.
        box.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
            if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
        });
        draw();
    })();

    // ---- the calendar cell: a year of made-up training, the same every visit ----
    (function yearDemo() {
        const grid = $('yearDemo');
        if (!grid) return;

        // A small seeded generator, so the picture is random-looking but does
        // not reshuffle on every load.
        let seed = 20261002;
        const rand = () => {
            seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayIndex = (today.getDay() + 6) % 7;      // Monday = 0
        const WEEKS = 52, HALF = 26;
        const PATTERN = [true, true, false, true, true, false, false];   // a four day week
        const weeks = [];

        for (let w = WEEKS - 1; w >= 0; w--) {
            // Most weeks go to plan; some lose a session, a few are missed outright.
            const mood = rand();
            const away = mood < 0.07;
            const keen = mood > 0.82;
            let cells = '';
            for (let d = 0; d < 7; d++) {
                if (w === 0 && d > todayIndex) { cells += '<i class="off"></i>'; continue; }
                let trained = !away && PATTERN[d] && rand() > 0.14;
                if (keen && d === 5 && rand() > 0.4) trained = true;       // a Saturday extra
                const weighed = !trained && !away && rand() > 0.9;         // a weigh-in on a rest day
                cells += trained ? '<i class="on"></i>' : weighed ? '<i class="lo"></i>' : '<i></i>';
            }
            weeks.push(cells);
        }

        // Two blocks of twenty-six weeks, each with the months it covers.
        const monday = new Date(today);
        monday.setDate(today.getDate() - todayIndex);
        grid.innerHTML = [0, 1].map((half) => {
            const start = new Date(monday);
            start.setDate(monday.getDate() - (WEEKS - 1 - half * HALF) * 7);
            const first = start.getMonth() + (start.getDate() > 15 ? 1 : 0);
            const months = [0, 1, 2, 3, 4, 5].map((k) =>
                new Date(start.getFullYear(), first + k, 1).toLocaleDateString(undefined, { month: 'short' }));
            return '<div><div class="year">' + weeks.slice(half * HALF, half * HALF + HALF).join('') + '</div>' +
                '<div class="year-months">' + months.map((m) => `<span>${m}</span>`).join('') + '</div></div>';
        }).join('');
    })();
})();
