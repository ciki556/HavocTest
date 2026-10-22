// Reporting someone's profile photo (the More menu on their profile):
//
//   BroteinPhotoReport.open({ username, name, url, opener, onDone })
//     username  whose photo; name their first name for the sentences
//     url       the photo being reported (this viewer sees the drawn face
//               for it from then on, avatars.js)
//     opener    the element the focus goes back to; onDone(result) after sending
//
// Six reasons, none picked to start with. They are shown translated but
// sent in English, exactly as report_picture() in profile-migration.sql
// accepts them. The person is not told who reported; three reports from
// saved members hide the photo until an admin looks (admin.html).
(function () {
    const db = window.broteinSupabase;
    const REASONS = ['Nudity or sexual', 'Violence or gore', 'Hate or bullying',
        'Pretending to be someone', 'Spam or ads', 'Something else'];
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    const phone = window.matchMedia('(max-width: 1080px)');

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    let sheet = null;
    let card = null;
    let opts = {};
    let sending = false;

    function close(giveFocusBack) {
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        if (giveFocusBack && opts.opener && opts.opener.focus) opts.opener.focus({ preventScroll: true });
    }

    function make() {
        if (sheet) return;
        sheet = document.createElement('div');
        sheet.className = 'sheet pic-host';
        sheet.id = 'picReport';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'picReportTitle');
        sheet.innerHTML = '<div class="sheet-card pic-report"><div class="pic-body"></div></div>';
        document.body.appendChild(sheet);
        card = sheet.querySelector('.sheet-card');
        card._sheetDismiss = () => close(true);
        sheet.addEventListener('click', (event) => {
            if (event.target === sheet && !phone.matches) return close(true);
            if (event.target.closest('[data-sheet-cancel]')) return close(true);
            if (event.target.closest('[data-report-send]')) send();
        });
        sheet.addEventListener('change', (event) => {
            if (event.target.name !== 'picReason') return;
            sheet.querySelector('[data-report-send]').disabled = false;
            showError('');
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && sheet.classList.contains('is-open')) close(true);
        });
    }

    function showError(text) {
        const line = sheet.querySelector('.pic-err');
        line.querySelector('span').textContent = text || '';
        line.hidden = !text;
    }

    function open(options = {}) {
        if (!db || !options.username) return;
        make();
        opts = options;
        sending = false;
        const name = String(options.name || '@' + options.username);
        sheet.querySelector('.pic-body').innerHTML =
            '<div class="pic-who">' +
                '<span class="avatar pic-face" style="--s:44px" data-avatar="' + escapeHtml(options.username) + '" data-avatar-url="' + escapeHtml(options.url || '') + '" aria-hidden="true"></span>' +
                '<div><h3 id="picReportTitle">What’s wrong with it?</h3>' +
                '<p>' + escapeHtml(t('Reporting {name}’s photo').replace('{name}', name)) + '</p></div>' +
            '</div>' +
            '<div class="pic-reasons" role="radiogroup" aria-labelledby="picReportTitle">' +
                REASONS.map((reason) => '<label><span>' + escapeHtml(reason) + '</span><input type="radio" name="picReason" value="' + escapeHtml(reason) + '"></label>').join('') +
            '</div>' +
            '<p class="pic-err" role="alert" hidden><i class="ph ph-warning-circle" aria-hidden="true"></i><span></span></p>' +
            '<button type="button" class="btn accent wide pic-send" data-report-send disabled>Send report</button>' +
            '<button type="button" class="btn quiet wide pic-cancel" data-sheet-cancel>Cancel</button>' +
            '<p class="pic-foot"><i class="ph ph-eye" aria-hidden="true"></i><span>' +
                escapeHtml(t('{name} isn’t told who reported. Until we look, you’ll see the drawn face instead.').replace('{name}', name)) + '</span></p>';
        sheet.classList.add('is-open');
        const first = sheet.querySelector('.pic-reasons input');
        if (first) first.focus({ preventScroll: true });
    }

    async function send() {
        const picked = sheet.querySelector('input[name="picReason"]:checked');
        if (!picked || sending) return;
        sending = true;
        const button = sheet.querySelector('[data-report-send]');
        button.disabled = true;
        showError('');
        const { data, error } = await db.rpc('report_picture', { p_username: opts.username, p_reason: picked.value });
        sending = false;
        if (error) {
            console.warn('The photo report failed:', error.message);
            button.disabled = false;
            showError('Couldn’t send the report. Try again.');
            return;
        }
        // 'reported', 'hidden', 'already_reported' or 'no_picture': either
        // way this viewer is done with that photo.
        if (window.BroteinAvatar && opts.url) window.BroteinAvatar.hide(opts.url);
        close(true);
        if (window.BroteinToast) window.BroteinToast.show('Thanks. We’ll take a look.');
        if (typeof opts.onDone === 'function') opts.onDone(data);
    }

    window.BroteinPhotoReport = { REASONS, open };
})();
