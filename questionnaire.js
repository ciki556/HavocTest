// Quick stats questionnaire shown to logged-in users whose profile is missing
// weight, height, age or gender (e.g. right after signing up). Works on any page
// that loads supabase-client.js first. Saves to the user's profile and refreshes
// the calculators / plan form / profile form if they're on the page.
(function () {
    const CURRENT_USER_KEY = 'brotein_current_user';
    const db = window.broteinSupabase;

    function readCurrentUser() {
        try {
            const user = JSON.parse(localStorage.getItem(CURRENT_USER_KEY) || 'null');
            return user && user.loggedIn ? user : null;
        } catch (error) {
            return null;
        }
    }

    function skipKey(userId) {
        return `brotein_questionnaire_skipped_${userId}`;
    }

    // Set once the profile has all four stats, so later visits skip the profile read.
    function doneKey(userId) {
        return `brotein_profile_complete_${userId}`;
    }

    function isComplete(profile) {
        return Boolean(profile && profile.weight > 0 && profile.height > 0 && profile.age > 0 && profile.gender);
    }

    function valueOrEmpty(value) {
        return value === null || typeof value === 'undefined' ? '' : value;
    }

    function show(profile, userId) {
        // Drawn with the site's own pieces (brotein.css): the dialog card, the
        // inputs, the segmented choices and the pill buttons.
        const backdrop = document.createElement('div');
        backdrop.className = 'bq-backdrop';
        backdrop.innerHTML = `
            <form class="sheet-card bq-card" role="dialog" aria-modal="true" aria-labelledby="bqTitle" novalidate>
                <h3 id="bqTitle">Quick setup</h3>
                <p class="bq-lead">Tell us a bit about yourself and the calculators and your plan are filled in for you.</p>
                <div class="fields two">
                    <div class="fld">
                        <label for="bqWeight">Weight</label>
                        <input class="inp" id="bqWeight" type="number" min="1" step="0.1" inputmode="decimal" placeholder="75" />
                    </div>
                    <div class="fld">
                        <label id="bqUnitLabel">Unit</label>
                        <div class="seg" id="bqWeightUnit" role="radiogroup" aria-labelledby="bqUnitLabel">
                            <button type="button" role="radio" data-v="kg">kg</button>
                            <button type="button" role="radio" data-v="lbs">lbs</button>
                        </div>
                    </div>
                    <div class="fld">
                        <label for="bqHeight">Height (cm)</label>
                        <input class="inp" id="bqHeight" type="number" min="1" max="250" step="0.1" inputmode="decimal" placeholder="180" />
                    </div>
                    <div class="fld">
                        <label for="bqAge">Age</label>
                        <input class="inp" id="bqAge" type="number" min="1" max="100" step="1" inputmode="numeric" placeholder="25" />
                    </div>
                    <div class="fld bq-wide">
                        <label id="bqGenderLabel">Gender</label>
                        <div class="seg" id="bqGender" role="radiogroup" aria-labelledby="bqGenderLabel">
                            <button type="button" role="radio" data-v="male">Male</button>
                            <button type="button" role="radio" data-v="female">Female</button>
                        </div>
                    </div>
                </div>
                <p class="status bad bq-status" aria-live="polite"></p>
                <div class="sheet-actions">
                    <button type="button" class="btn quiet bq-skip">Skip for now</button>
                    <button type="submit" class="btn accent bq-save">Save</button>
                </div>
            </form>
        `;

        const form = backdrop.querySelector('form');
        const status = backdrop.querySelector('.bq-status');
        const field = (id) => backdrop.querySelector(`#${id}`);

        // The two segmented choices keep their value on the pressed button.
        const choice = { bqWeightUnit: profile.weight_unit || 'kg', bqGender: profile.gender || 'male' };
        function paintChoice(id) {
            field(id).querySelectorAll('[data-v]').forEach((button) => {
                const on = button.dataset.v === choice[id];
                button.classList.toggle('on', on);
                button.setAttribute('aria-checked', on ? 'true' : 'false');
            });
        }
        ['bqWeightUnit', 'bqGender'].forEach((id) => {
            field(id).addEventListener('click', (event) => {
                const button = event.target.closest('[data-v]');
                if (!button) return;
                choice[id] = button.dataset.v;
                paintChoice(id);
            });
            paintChoice(id);
        });

        field('bqWeight').value = valueOrEmpty(profile.weight);
        field('bqHeight').value = valueOrEmpty(profile.height);
        field('bqAge').value = valueOrEmpty(profile.age);

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        function close() {
            backdrop.remove();
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', onKey);
        }

        // Escape puts it away for now; it comes back on the next page until
        // the stats are saved or "Skip for now" is pressed.
        function onKey(event) {
            if (event.key === 'Escape') close();
        }
        document.addEventListener('keydown', onKey);

        backdrop.querySelector('.bq-skip').addEventListener('click', function () {
            try {
                localStorage.setItem(skipKey(userId), '1');
            } catch (error) {
                // Private mode: it will just show again next time.
            }
            close();
        });

        form.addEventListener('submit', async function (event) {
            event.preventDefault();

            const weight = Number(field('bqWeight').value);
            const height = Number(field('bqHeight').value);
            const age = Number(field('bqAge').value);

            if (!(weight > 0) || !(height > 0) || height > 250 || !Number.isInteger(age) || age < 1 || age > 100) {
                status.textContent = 'Enter your weight, your height (up to 250 cm) and your age (1 to 100).';
                return;
            }

            const saved = {
                weight,
                weightUnit: choice.bqWeightUnit,
                height,
                age,
                gender: choice.bqGender
            };

            const saveButton = backdrop.querySelector('.bq-save');
            saveButton.disabled = true;
            status.textContent = '';

            const { error } = await db
                .from('profiles')
                .update({
                    weight: saved.weight,
                    weight_unit: saved.weightUnit,
                    height: saved.height,
                    age: saved.age,
                    gender: saved.gender
                })
                .eq('id', userId);

            if (error) {
                saveButton.disabled = false;
                status.textContent = 'Could not save: ' + error.message;
                return;
            }

            // Pages prefill their forms from the stored current user.
            const user = readCurrentUser();
            if (user) {
                localStorage.setItem(CURRENT_USER_KEY, JSON.stringify({
                    ...user,
                    profile: { ...(user.profile || {}), ...saved }
                }));
            }

            try {
                localStorage.setItem(doneKey(userId), '1');
            } catch (storageError) {
                // Private mode: the profile is just read again next time.
            }

            close();

            // Fill in whatever form is on this page right away.
            if (typeof window.applySavedProfileToCalculators === 'function') window.applySavedProfileToCalculators();
            if (typeof window.applySavedProfileToPlan === 'function') window.applySavedProfileToPlan();
            if (typeof window.applySavedProfileToFoodPlan === 'function') window.applySavedProfileToFoodPlan();
            if (typeof window.fillProfileFormFromUser === 'function') window.fillProfileFormFromUser();
        });

        document.body.appendChild(backdrop);
        field('bqWeight').focus();
    }

    async function init() {
        const user = readCurrentUser();
        if (!db || !user || user.guest) return;

        const { data: { session } } = await db.auth.getSession();
        if (!session) return;

        try {
            if (localStorage.getItem(skipKey(session.user.id))) return;
            if (localStorage.getItem(doneKey(session.user.id))) return;
        } catch (error) {
            // Ignore storage errors and just check the profile.
        }

        const { data: profile, error } = await db
            .from('profiles')
            .select('weight, weight_unit, height, age, gender')
            .eq('id', session.user.id)
            .maybeSingle();

        if (error || !profile) return;
        if (isComplete(profile)) {
            try {
                localStorage.setItem(doneKey(session.user.id), '1');
            } catch (storageError) {
                // Private mode: it will just check again next time.
            }
            return;
        }
        show(profile, session.user.id);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
