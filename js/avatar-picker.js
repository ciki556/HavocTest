// Your profile photo: adding one, changing it and taking it off again. The
// face on your profile opens it (dashboard.js):
//
//   BroteinAvatarPicker.open({ key, url, blocked, opener, onChange })
//     key       the data-avatar key of your faces (username, or your id)
//     url       your photo now, or null for the drawn face
//     blocked   profile.avatar_blocked (an admin turned photos off)
//     opener    the element the focus goes back to afterwards
//     onChange  called with the new url (or null) after a save, a remove and an Undo
//
// The steps: a sheet with Take a photo / Choose from your photos / Remove
// photo, then a full-screen Move and zoom step with the photo in a circle,
// then one 512 x 512 WebP (or JPEG where the browser cannot make WebP) made
// on a canvas. Drawing it afresh leaves the camera's details behind,
// location included. The file goes to the public avatars bucket as
// <your id>/<time>.webp|jpg and set_my_avatar() makes it your photo; the
// server checks the file and builds the address (profile-migration.sql).
// Every face of yours on the page follows at once (avatars.js), and
// document gets a brotein:photo-changed event with detail { key, url }.
//
// An account the intro made is not saved yet (gate.js): it gets the Save
// your account form first, so a photo is never left on a lost phone.
(function () {
    const db = window.broteinSupabase;
    const SIDE = 512;
    const MAX_BYTES = 500 * 1024;
    const t = (text) => (window.BroteinI18n ? window.BroteinI18n.t(text) : text);
    // Below 1081 px sheets sit along the bottom and ui.js closes them from the dim.
    const phone = window.matchMedia('(max-width: 1080px)');

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }

    function toast(text, options) {
        return window.BroteinToast ? window.BroteinToast.show(text, options) : null;
    }

    // What the last open() was given, kept up to date as things change.
    let opts = {};
    const state = { key: '', url: null, blocked: false };
    // Which file in the bucket each photo address is (the test pages' photos
    // have addresses that do not say).
    const pathOf = new Map();

    function filePath(url) {
        if (!url) return null;
        if (pathOf.has(url)) return pathOf.get(url);
        const match = /\/object\/public\/avatars\/([^?#]+)$/.exec(url);
        return match ? decodeURIComponent(match[1]) : null;
    }
    const fileName = (url) => (filePath(url) || '').split('/').pop() || null;

    async function myId() {
        try {
            const { data } = await db.auth.getSession();
            return (data && data.session && data.session.user && data.session.user.id) || null;
        } catch (error) {
            return null;
        }
    }

    // Leftovers in your folder go (the bucket keeps at most 3 files per
    // member); the file of the photo you have now stays. Best effort: true
    // once the folder is tidy.
    async function tidy(uid, keep) {
        if (!uid) return false;
        try {
            const { data, error } = await db.storage.from('avatars').list(uid);
            if (error || !Array.isArray(data)) return false;
            const old = data.map((file) => file.name).filter((name) => name && name !== keep);
            if (old.length) {
                const gone = await db.storage.from('avatars').remove(old.map((name) => uid + '/' + name));
                if (gone.error) return false;
            }
            return true;
        } catch (error) {
            return false;   // tidied next time
        }
    }

    // The page and every face of yours follow a change.
    function announce(url) {
        state.url = url || null;
        if (window.BroteinAvatar) window.BroteinAvatar.know(state.key, state.url);
        document.dispatchEvent(new CustomEvent('brotein:photo-changed', { detail: { key: state.key, url: state.url } }));
        if (typeof opts.onChange === 'function') {
            try { opts.onChange(state.url); } catch (error) { console.error(error); }
        }
    }

    // ---- the sheet: the choices, the save-first form, the blocked note ----
    let sheet = null;
    let sheetBody = null;

    function makeSheet() {
        if (sheet) return;
        sheet = document.createElement('div');
        sheet.className = 'sheet pic-host';
        sheet.id = 'picSheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'picTitle');
        sheet.innerHTML = '<div class="sheet-card pic-sheet"><div class="pic-body"></div></div>';
        document.body.appendChild(sheet);
        sheetBody = sheet.querySelector('.pic-body');
        inputs();
        const card = sheet.querySelector('.sheet-card');
        // ui.js's close button and drag-down close it the same way.
        card._sheetDismiss = () => closeSheet(true);

        sheet.addEventListener('click', (event) => {
            // A tap on the dim around it (a computer; ui.js does phones).
            if (event.target === sheet && !phone.matches) return closeSheet(true);
            const button = event.target.closest('[data-pic], [data-sheet-cancel]');
            if (!button) return;
            if (button.hasAttribute('data-sheet-cancel')) return closeSheet(true);
            const act = button.dataset.pic;
            if (act === 'camera') return inputs().camera.click();
            if (act === 'library') return inputs().library.click();
            if (act === 'remove') return remove();
        });
        // A picture dropped anywhere on the sheet (computers).
        card.addEventListener('dragover', (event) => {
            if (!sheetBody.querySelector('.pic-drop')) return;
            event.preventDefault();
            sheetBody.querySelector('.pic-drop').classList.add('is-over');
        });
        card.addEventListener('dragleave', (event) => {
            const drop = sheetBody.querySelector('.pic-drop');
            if (drop && !card.contains(event.relatedTarget)) drop.classList.remove('is-over');
        });
        card.addEventListener('drop', (event) => {
            const drop = sheetBody.querySelector('.pic-drop');
            if (!drop) return;
            event.preventDefault();
            drop.classList.remove('is-over');
            const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
            if (file) fromFile(file);
        });
    }

    function showSheet(markup) {
        makeSheet();
        sheetBody.innerHTML = markup;
        if (!sheet.classList.contains('is-open')) sheet.classList.add('is-open');
        // The first thing that shows (a computer has no camera row).
        const first = Array.from(sheetBody.querySelectorAll('.pic-row, .btn')).find((el) => el.offsetParent !== null);
        if (first) first.focus({ preventScroll: true });
    }

    function closeSheet(giveFocusBack) {
        if (!sheet || !sheet.classList.contains('is-open')) return;
        sheet.classList.remove('is-open');
        if (giveFocusBack && opts.opener && opts.opener.focus) opts.opener.focus({ preventScroll: true });
    }

    function face(size) {
        return '<span class="avatar pic-face" style="--s:' + size + 'px" data-avatar="' + escapeHtml(state.key) + '" data-avatar-url="' + escapeHtml(state.url || '') + '" aria-hidden="true"></span>';
    }

    function showChoices() {
        showSheet('<h3 id="picTitle">Profile photo</h3>' +
            '<div class="pic-current">' + face(92) + '</div>' +
            '<div class="pic-drop" aria-hidden="true"><i class="ph ph-image"></i><span><b>Drop a picture here</b><span>or choose one below</span></span></div>' +
            '<div class="pic-rows">' +
                '<button type="button" class="pic-row pic-camera" data-pic="camera"><i class="ph ph-camera" aria-hidden="true"></i><span>Take a photo</span></button>' +
                '<button type="button" class="pic-row" data-pic="library"><i class="ph ph-image" aria-hidden="true"></i><span>Choose from your photos</span></button>' +
                (state.url ? '<button type="button" class="pic-row is-bad" data-pic="remove"><i class="ph ph-trash" aria-hidden="true"></i><span>Remove photo</span></button>' : '') +
            '</div>' +
            '<p class="pic-err" role="alert" hidden><i class="ph ph-warning-circle" aria-hidden="true"></i><span></span></p>' +
            '<button type="button" class="btn quiet wide pic-cancel" data-sheet-cancel>Cancel</button>' +
            '<p class="pic-foot"><i class="ph ph-lock-key" aria-hidden="true"></i><span>Everyone on Brotein can see your photo. Location and camera details are removed.</span></p>');
    }

    function showBlocked() {
        showSheet('<h3 id="picTitle">Profile photo</h3>' +
            '<div class="pic-current">' + face(92) + '</div>' +
            '<p class="pic-note">Photos are turned off for your account.</p>' +
            '<button type="button" class="btn quiet wide pic-cancel" data-sheet-cancel>Close</button>');
    }

    function showSaveFirst() {
        const account = window.BroteinAccount && typeof window.BroteinAccount.mountSaveForm === 'function';
        showSheet('<h3 id="picTitle">Save your account first</h3>' +
            '<p class="sheet-lead">Your account only lives on this phone for now. Save it so your photo isn’t lost.</p>' +
            (account ? '<div class="pic-save"></div>' : '<a class="btn accent wide pic-save-link" href="/html/settings.html#save-account">Save your account</a>') +
            '<button type="button" class="btn quiet wide pic-cancel" data-sheet-cancel>Cancel</button>');
        if (!account) return;
        // Saved: straight on to the photo, without asking about the account again.
        window.BroteinAccount.mountSaveForm(sheetBody.querySelector('.pic-save'), {
            context: 'photo',
            onDone: () => { if (sheet.classList.contains('is-open')) start(true); }
        });
    }

    function pickError(text) {
        const line = sheetBody && sheetBody.querySelector('.pic-err');
        if (!line) return;
        line.querySelector('span').textContent = text || '';
        line.hidden = !text;
    }

    // ---- picking a file ----
    let fileInputs = null;
    function inputs() {
        if (fileInputs) return fileInputs;
        const make = (camera) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = 'image/*';
            if (camera) input.setAttribute('capture', 'user');
            input.hidden = true;
            input.className = 'pic-file';
            input.addEventListener('change', () => {
                const file = input.files && input.files[0];
                input.value = '';
                if (file) fromFile(file);
            });
            document.body.appendChild(input);
            return input;
        };
        fileInputs = { camera: make(true), library: make(false) };
        return fileInputs;
    }

    const WONT_OPEN = 'That picture won’t open here. Try a JPG or PNG.';

    // Photos only: an SVG is a drawing whose size the browser may not know.
    function fromFile(file) {
        pickError('');
        const type = String(file.type || '');
        if (!/^image\//.test(type) || /svg/.test(type)) return pickError(WONT_OPEN);
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            if (!img.naturalWidth || !img.naturalHeight) {
                URL.revokeObjectURL(url);
                return pickError(WONT_OPEN);
            }
            openCrop({ url, nw: img.naturalWidth, nh: img.naturalHeight });
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            pickError(WONT_OPEN);
        };
        img.src = url;
    }

    // ---- move and zoom ----
    let cropEl = null;
    let crop = null;
    let source = null;   // { url, nw, nh } of the picture being cropped
    let saving = false;

    function makeCrop() {
        if (cropEl) return;
        cropEl = document.createElement('div');
        cropEl.className = 'pic-crop';
        cropEl.id = 'picCrop';
        cropEl.hidden = true;
        cropEl.setAttribute('role', 'dialog');
        cropEl.setAttribute('aria-modal', 'true');
        cropEl.setAttribute('aria-labelledby', 'picCropTitle');
        const preview = (size, caption, round) => '<figure><span class="pic-prev' + (round ? ' is-round' : '') + '" style="--s:' + size + 'px"><img alt="" draggable="false"></span><figcaption>' + caption + '</figcaption></figure>';
        cropEl.innerHTML = '<div class="pic-crop-card">' +
            '<div class="pic-crop-top">' +
                '<button type="button" class="pic-icon-btn" data-crop="back" aria-label="Back to the photo choices"><i class="ph ph-arrow-left" aria-hidden="true"></i></button>' +
                '<h2 id="picCropTitle">Move and zoom</h2><span></span>' +
            '</div>' +
            '<p class="pic-hint"><span class="pic-hint-touch">Drag to move, pinch to zoom</span><span class="pic-hint-mouse">Drag to move, scroll to zoom</span></p>' +
            '<div class="pic-stage" tabindex="0" aria-label="Your photo. Arrow keys move it, plus and minus zoom."><img alt="" draggable="false"><span class="pic-ring" aria-hidden="true"></span></div>' +
            '<div class="pic-zoom">' +
                '<button type="button" data-zoom="-1" aria-label="Zoom out"><i class="ph ph-minus" aria-hidden="true"></i></button>' +
                '<span class="pic-range"><span class="pic-track" aria-hidden="true"><i></i></span><input type="range" min="1" max="4" step="0.01" value="1" aria-label="Zoom"></span>' +
                '<button type="button" data-zoom="1" aria-label="Zoom in"><i class="ph ph-plus" aria-hidden="true"></i></button>' +
            '</div>' +
            '<p class="pic-looks">How it looks</p>' +
            '<div class="pic-sizes">' + preview(92, 'Profile', true) + preview(44, 'Lists') + preview(32, 'Posts') + '</div>' +
            '<p class="pic-err pic-crop-err" role="alert" hidden><i class="ph ph-warning-circle" aria-hidden="true"></i><span></span></p>' +
            '<div class="pic-acts">' +
                '<button type="button" class="btn quiet" data-crop="another">Choose another</button>' +
                '<button type="button" class="btn accent" data-crop="save">Save photo</button>' +
            '</div>' +
        '</div>';
        document.body.appendChild(cropEl);
        crop = new Crop(cropEl);
        cropEl.addEventListener('click', (event) => {
            if (event.target === cropEl && !phone.matches && !saving) {
                closeCrop(true);
                forgetSource();
                return;
            }
            const button = event.target.closest('[data-crop]');
            if (!button || saving) return;
            const act = button.dataset.crop;
            if (act === 'back' || act === 'another') {
                closeCrop(false);
                forgetSource();
                showChoices();
                return;
            }
            if (act === 'save') save();
        });
        // Keep the keyboard inside while it is open.
        cropEl.addEventListener('keydown', (event) => {
            if (event.key !== 'Tab') return;
            const items = Array.from(cropEl.querySelectorAll('button, input, [tabindex="0"]')).filter((el) => !el.disabled && el.offsetParent !== null);
            if (!items.length) return;
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        });
    }

    function openCrop(picture) {
        makeCrop();
        if (source && source.url !== picture.url) URL.revokeObjectURL(source.url);
        source = picture;
        closeSheet(false);
        cropError('');
        setSaving(false, 'Save photo');
        cropEl.hidden = false;
        document.documentElement.classList.add('pic-open');
        crop.load(picture);
        cropEl.querySelector('.pic-stage').focus({ preventScroll: true });
    }

    function closeCrop(giveFocusBack) {
        if (!cropEl || cropEl.hidden) return;
        cropEl.hidden = true;
        document.documentElement.classList.remove('pic-open');
        if (giveFocusBack && opts.opener && opts.opener.focus) opts.opener.focus({ preventScroll: true });
    }

    function forgetSource() {
        if (source) URL.revokeObjectURL(source.url);
        source = null;
        if (crop) crop.clear();
    }

    function cropError(text) {
        if (!cropEl) return;
        const line = cropEl.querySelector('.pic-crop-err');
        line.querySelector('span').textContent = text || '';
        line.hidden = !text;
        if (crop && crop.photo) crop.layout(true);
    }

    function setSaving(on, label) {
        saving = on;
        cropEl.classList.toggle('is-saving', on);
        const save = cropEl.querySelector('[data-crop="save"]');
        save.innerHTML = on ? '<span class="pic-spin" aria-hidden="true"></span><span>Saving</span>' : '<span>' + escapeHtml(label) + '</span>';
        save.classList.toggle('is-busy', on);
        save.setAttribute('aria-disabled', String(on));
        cropEl.querySelectorAll('[data-crop="back"], [data-crop="another"], .pic-zoom button, .pic-zoom input').forEach((el) => { el.disabled = on; });
    }

    // The photo is an <img> moved with a CSS transform inside the stage, under
    // a circle (the saved square's middle). Zoom 1 is the photo's short side
    // filling the circle, 4 the most; the photo never leaves a gap in it.
    function Crop(el) {
        this.el = el;
        this.stage = el.querySelector('.pic-stage');
        this.img = this.stage.querySelector('img');
        this.ring = this.stage.querySelector('.pic-ring');
        this.range = el.querySelector('.pic-range input');
        this.fill = el.querySelector('.pic-track i');
        this.previews = Array.from(el.querySelectorAll('.pic-prev'));
        this.photo = null;
        this.z = 1; this.ix = 0; this.iy = 0;
        const self = this;
        const pts = new Map();
        let start = null;
        let lastTap = 0;

        function snap() {
            const ids = Array.from(pts.keys());
            const r = self.stage.getBoundingClientRect();
            const s = { n: ids.length, ix: self.ix, iy: self.iy, z: self.z };
            if (ids.length === 1) { s.cx = pts.get(ids[0]).x; s.cy = pts.get(ids[0]).y; }
            if (ids.length >= 2) {
                const a = pts.get(ids[0]);
                const b = pts.get(ids[1]);
                s.d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
                s.mx = (a.x + b.x) / 2 - r.left;
                s.my = (a.y + b.y) / 2 - r.top;
            }
            return s;
        }

        this.stage.addEventListener('pointerdown', (event) => {
            if (!self.photo || saving || event.button > 0) return;
            try { self.stage.setPointerCapture(event.pointerId); } catch (error) { /* gone already */ }
            pts.set(event.pointerId, { x: event.clientX, y: event.clientY });
            self.stage.classList.add('is-dragging');
            if (pts.size === 1) {
                // A double tap puts it back as it started.
                const now = Date.now();
                if (now - lastTap < 300) { self.reset(); lastTap = 0; } else lastTap = now;
            }
            start = snap();
        });
        this.stage.addEventListener('pointermove', (event) => {
            if (!pts.has(event.pointerId) || !start) return;
            pts.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (pts.size === 1 && start.n === 1) {
                self.ix = start.ix + (event.clientX - start.cx);
                self.iy = start.iy + (event.clientY - start.cy);
                self.apply();
            } else if (pts.size >= 2 && start.n >= 2) {
                const ids = Array.from(pts.keys());
                const a = pts.get(ids[0]);
                const b = pts.get(ids[1]);
                const r = self.stage.getBoundingClientRect();
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                const mx = (a.x + b.x) / 2 - r.left;
                const my = (a.y + b.y) / 2 - r.top;
                // Pinch around the point between the fingers, and move with it.
                self.ix = start.ix; self.iy = start.iy; self.z = start.z;
                self.zoomAt(start.mx, start.my, start.z * d / start.d, true);
                self.ix += mx - start.mx;
                self.iy += my - start.my;
                self.apply();
            }
        });
        const end = (event) => {
            pts.delete(event.pointerId);
            if (!pts.size) self.stage.classList.remove('is-dragging');
            start = snap();
        };
        this.stage.addEventListener('pointerup', end);
        this.stage.addEventListener('pointercancel', end);
        this.stage.addEventListener('wheel', (event) => {
            if (!self.photo || saving) return;
            event.preventDefault();
            const r = self.stage.getBoundingClientRect();
            self.zoomAt(event.clientX - r.left, event.clientY - r.top, self.z * Math.exp(-event.deltaY * 0.0018));
        }, { passive: false });
        this.range.addEventListener('input', () => self.zoomAt(self.fx + self.F / 2, self.fy + self.F / 2, Number(self.range.value)));
        el.querySelector('[data-zoom="-1"]').addEventListener('click', () => self.zoomAt(self.fx + self.F / 2, self.fy + self.F / 2, self.z / 1.25));
        el.querySelector('[data-zoom="1"]').addEventListener('click', () => self.zoomAt(self.fx + self.F / 2, self.fy + self.F / 2, self.z * 1.25));
        this.stage.addEventListener('keydown', (event) => {
            if (!self.photo || saving) return;
            const step = 12;
            const k = event.key;
            if (k === 'ArrowLeft') self.ix += step;
            else if (k === 'ArrowRight') self.ix -= step;
            else if (k === 'ArrowUp') self.iy += step;
            else if (k === 'ArrowDown') self.iy -= step;
            else if (k === '+' || k === '=') { event.preventDefault(); return self.zoomAt(self.fx + self.F / 2, self.fy + self.F / 2, self.z * 1.15); }
            else if (k === '-') { event.preventDefault(); return self.zoomAt(self.fx + self.F / 2, self.fy + self.F / 2, self.z / 1.15); }
            else return;
            event.preventDefault();
            self.apply();
        });
        window.addEventListener('resize', () => { if (self.photo && !el.hidden) self.layout(true); });
    }

    Crop.prototype.load = function (photo) {
        this.photo = photo;
        [this.img].concat(this.previews.map((p) => p.querySelector('img'))).forEach((img) => {
            img.width = photo.nw;
            img.height = photo.nh;
            img.src = photo.url;
        });
        this.start = { z: 1, cx: 0.5, cy: 0.5 };
        this.layout(false);
    };

    Crop.prototype.clear = function () {
        this.photo = null;
        [this.img].concat(this.previews.map((p) => p.querySelector('img'))).forEach((img) => img.removeAttribute('src'));
    };

    Crop.prototype.layout = function (keep) {
        const r = this.stage.getBoundingClientRect();
        const W = r.width;
        const H = r.height;
        const kept = keep ? this.centre() : null;
        // The circle: the stage's short side less 8% on each side.
        const F = Math.round(Math.min(W, H) * 0.84);
        this.F = F;
        this.fx = (W - F) / 2;
        this.fy = (H - F) / 2;
        this.ring.style.cssText = 'left:' + this.fx + 'px;top:' + this.fy + 'px;width:' + F + 'px;height:' + F + 'px';
        this.base = Math.max(F / this.photo.nw, F / this.photo.nh);
        const s = kept || this.start || { z: 1, cx: 0.5, cy: 0.5 };
        this.z = s.z;
        const w = this.photo.nw * this.base * this.z;
        const h = this.photo.nh * this.base * this.z;
        this.ix = this.fx + F / 2 - s.cx * w;
        this.iy = this.fy + F / 2 - s.cy * h;
        this.apply();
    };

    // Where the circle's middle is on the photo (0 to 1), and the zoom.
    Crop.prototype.centre = function () {
        const w = this.photo.nw * this.base * this.z;
        const h = this.photo.nh * this.base * this.z;
        return { z: this.z, cx: (this.fx + this.F / 2 - this.ix) / w, cy: (this.fy + this.F / 2 - this.iy) / h };
    };

    Crop.prototype.zoomAt = function (px, py, z, noApply) {
        if (!this.photo) return;
        z = Math.max(1, Math.min(4, z));
        const w = this.photo.nw * this.base * this.z;
        const h = this.photo.nh * this.base * this.z;
        const ux = (px - this.ix) / w;
        const uy = (py - this.iy) / h;
        this.z = z;
        this.ix = px - ux * this.photo.nw * this.base * z;
        this.iy = py - uy * this.photo.nh * this.base * z;
        if (!noApply) this.apply();
    };

    Crop.prototype.reset = function () {
        this.start = { z: 1, cx: 0.5, cy: 0.5 };
        this.layout(false);
    };

    Crop.prototype.apply = function () {
        const k = this.base * this.z;
        const w = this.photo.nw * k;
        const h = this.photo.nh * k;
        this.ix = Math.min(this.fx, Math.max(this.fx + this.F - w, this.ix));
        this.iy = Math.min(this.fy, Math.max(this.fy + this.F - h, this.iy));
        this.img.style.transform = 'translate(' + this.ix.toFixed(2) + 'px,' + this.iy.toFixed(2) + 'px) scale(' + k.toFixed(5) + ')';
        this.range.value = String(this.z);
        this.fill.style.width = ((this.z - 1) / 3 * 100).toFixed(1) + '%';
        // How it looks: each preview shows the same square at its own size.
        const r = this.result();
        this.previews.forEach((box) => {
            const size = parseFloat(box.style.getPropertyValue('--s')) || box.clientWidth;
            const s = size / r.side;
            box.querySelector('img').style.transform = 'translate(' + (-r.x * s).toFixed(2) + 'px,' + (-r.y * s).toFixed(2) + 'px) scale(' + s.toFixed(5) + ')';
        });
    };

    // The square that is saved, in the photo's own pixels.
    Crop.prototype.result = function () {
        const k = this.base * this.z;
        const side = Math.min(this.F / k, this.photo.nw, this.photo.nh);
        const x = Math.max(0, Math.min(this.photo.nw - side, (this.fx - this.ix) / k));
        const y = Math.max(0, Math.min(this.photo.nh - side, (this.fy - this.iy) / k));
        return { x, y, side };
    };

    // ---- the file ----
    function encode(canvas, type, quality) {
        return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    }

    // One 512 x 512 picture, on white so a see-through PNG does not turn black.
    async function makeFile() {
        const r = crop.result();
        const canvas = document.createElement('canvas');
        canvas.width = SIDE;
        canvas.height = SIDE;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, SIDE, SIDE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(crop.img, r.x, r.y, r.side, r.side, 0, 0, SIDE, SIDE);
        let blob = await encode(canvas, 'image/webp', 0.82);
        // Safari makes no WebP from a canvas (it hands back a PNG): JPEG there.
        if (!blob || blob.type !== 'image/webp') blob = await encode(canvas, 'image/jpeg', 0.85);
        if (blob && blob.size > MAX_BYTES) blob = await encode(canvas, blob.type, 0.7);
        if (!blob || !/^image\/(webp|jpeg)$/.test(blob.type)) throw new Error('The picture could not be made');
        return { blob, ext: blob.type === 'image/webp' ? 'webp' : 'jpg' };
    }

    const SAVE_FAILED = 'Couldn’t save your photo. Check your signal and try again.';
    const BLOCKED = 'Photos are turned off for your account.';

    async function save() {
        if (saving || !crop.photo) return;
        cropError('');
        setSaving(true);
        let uploaded = null;
        try {
            const { blob, ext } = await makeFile();
            const uid = await myId();
            if (!uid) throw new Error('No session');
            await tidy(uid, fileName(state.url));
            const path = uid + '/' + Date.now() + '.' + ext;
            const sent = await db.storage.from('avatars').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
            if (sent.error) throw sent.error;
            uploaded = path;
            const { data: url, error } = await db.rpc('set_my_avatar', { p_path: path });
            if (error) throw error;
            if (!url) throw new Error('No address came back');
            uploaded = null;
            pathOf.set(url, path);
            announce(url);
            tidy(uid, fileName(url));
            setSaving(false, 'Save photo');
            closeCrop(true);
            forgetSource();
            toast('Photo saved');
            if (window.BroteinXP && typeof window.BroteinXP.claim === 'function') window.BroteinXP.claim();
        } catch (error) {
            if (uploaded) db.storage.from('avatars').remove([uploaded]).catch(() => {});
            const message = String((error && error.message) || error || '');
            setSaving(false, 'Try again');
            if (/SAVE_ACCOUNT_FIRST/.test(message)) {
                closeCrop(false);
                showSaveFirst();
                return;
            }
            if (/PHOTOS_BLOCKED/.test(message)) {
                state.blocked = true;
                cropError(BLOCKED);
                return;
            }
            console.warn('Saving the photo failed:', message);
            cropError(SAVE_FAILED);
        }
    }

    // ---- remove, with Undo ----
    // A removed photo's file waits out the Undo time. Leaving the page before
    // then stops that timer, so the file is noted here and goes the next time
    // this page opens.
    const LEFT = 'brotein_photo_removed';
    function noteRemoved(url) {
        const path = filePath(url);
        if (!path) return;
        try { localStorage.setItem(LEFT, path); } catch (error) { /* no storage */ }
    }
    function leftDone() {
        try { localStorage.removeItem(LEFT); } catch (error) { /* no storage */ }
    }
    // On opening: a file noted last time goes now.
    async function tidyLeft() {
        let left = null;
        try { left = localStorage.getItem(LEFT); } catch (error) { return; }
        if (!left) return;
        const uid = await myId();
        // Another account's photo on this phone waits for that account.
        if (!uid || left.split('/')[0] !== uid) return;
        const { data, error } = await db.from('profiles').select('avatar_url').eq('id', uid).maybeSingle();
        if (error) return;
        // Still your photo (the remove never reached the database): it stays.
        if (filePath(data && data.avatar_url) !== left) {
            const gone = await db.storage.from('avatars').remove([left]);
            if (gone.error) return;
        }
        leftDone();
    }
    if (db) tidyLeft().catch(() => {});

    async function remove() {
        const oldUrl = state.url;
        if (!oldUrl) return closeSheet(true);
        closeSheet(true);
        if (window.BroteinAvatar) window.BroteinAvatar.know(state.key, null);
        let removed = true;
        noteRemoved(oldUrl);
        const clearing = db.rpc('clear_my_avatar').then((answer) => answer, (error) => ({ error }));
        toast('Photo removed', {
            action: 'Undo',
            ms: 6000,
            onAction: () => undo(oldUrl, clearing),
            // Gone for good: the file goes too (a photo saved since stays).
            onClose: (reason) => {
                if (reason === 'action' || !removed) return leftDone();
                myId().then((uid) => tidy(uid, fileName(state.url))).then((tidied) => { if (tidied) leftDone(); });
            }
        });
        const { error } = await clearing;
        if (error) {
            removed = false;
            leftDone();
            if (window.BroteinAvatar) window.BroteinAvatar.know(state.key, oldUrl);
            toast('Couldn’t remove your photo. Try again.', { tone: 'error' });
            return;
        }
        announce(null);
    }

    async function undo(oldUrl, clearing) {
        const cleared = await clearing;
        if (cleared && cleared.error) return;
        const path = filePath(oldUrl);
        const { data: url, error } = path ? await db.rpc('set_my_avatar', { p_path: path }) : { error: new Error('Unknown file') };
        if (error || !url) {
            // Not back after all, so its file goes like any removed photo's.
            noteRemoved(oldUrl);
            toast(SAVE_FAILED, { tone: 'error' });
            return;
        }
        pathOf.set(url, path);
        announce(url);
        toast('Photo back');
    }

    // ---- opening ----
    function start(accountJustSaved) {
        const access = window.BroteinAccess;
        if (!accountJustSaved && access && typeof access.isUnsaved === 'function' && access.isUnsaved()) return showSaveFirst();
        if (state.blocked) return showBlocked();
        showChoices();
    }

    function open(options = {}) {
        if (!db) return;
        opts = options;
        state.key = String(options.key || '');
        state.url = options.url || null;
        state.blocked = Boolean(options.blocked);
        start(false);
    }

    // Escape: the crop goes first (back to the page), then the sheet.
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (cropEl && !cropEl.hidden) {
            if (saving) return;
            event.preventDefault();
            closeCrop(true);
            forgetSource();
            return;
        }
        if (sheet && sheet.classList.contains('is-open')) closeSheet(true);
    });

    window.BroteinAvatarPicker = { open };
})();
