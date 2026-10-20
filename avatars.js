// blobatar: a face drawn from a name, the same one every time. Everyone has
// one, so nobody has a blank or a broken image. A member who adds a profile
// photo (avatar-picker.js) is shown with it instead, wherever their face
// appears; the drawn face stays underneath until the photo has loaded, and
// comes back if it never does.
//
// The site has no build step, so the library is imported the way three.js
// is: as an ES module from jsDelivr, pinned to one version (the same major
// version always draws the same face for the same name).
//
// How pages use it: any element with data-avatar="<username>" gets that
// person's face drawn into it, now or whenever it appears. The scripts that
// build lists just write the attribute (with the initials inside as the
// fallback until this module has loaded, or if it never does). A page that
// knows the person's photo adds data-avatar-url="<url>" on the same element
// (empty: no photo). It is remembered for that person, so their other faces
// on the page show it too, also ones that only carry data-avatar.
import { blobatar, VERSION } from 'https://cdn.jsdelivr.net/npm/blobatar@2.7.0/dist/index.js';

// A pale tile in the face's own colour; the element's rounded corners clip it.
const OPTIONS = { background: 'square' };

// Only photos in exactly the shape the database allows (a member's own
// cleaned 512 px file in the avatars bucket) are ever shown, so the old raw
// uploads still in some profiles before profile-migration.sql has run stay
// hidden. The test pages point it at their own pictures.
const PHOTO = window.BroteinPhotoPattern || /^https:\/\/hpemrvjavsvvfxrnifgn\.supabase\.co\/storage\/v1\/object\/public\/avatars\/[0-9a-f-]{36}\/[0-9]{13}\.(webp|jpg)$/;
// And only once the database has the photo rules (profile-migration.sql):
// before that anyone could point avatar_url at any file of the right name.
// rail.js finds that out from your profile and calls enable() (or sets the
// flag first when it knew already).
let live = Boolean(window.BroteinPhotosLive);

// What is known about people's photos on this page: key (username, or id
// when there is no username, lower case) -> url, or null for the drawn face.
const photos = new Map();
// Photos that would not load (gone, offline): the drawn face from then on.
const failed = new Set();
// Photos already shown once, so a list drawn again puts them straight in.
const loaded = new Set();

// Photos this viewer reported: the drawn face for them on this device.
const HIDDEN_KEY = 'brotein_hidden_photos';
let hidden = new Set();
try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]');
    if (Array.isArray(saved)) hidden = new Set(saved.map(String));
} catch (error) {
    // No storage: nothing is hidden.
}

// SVG markup for a name (a username, an id, an email: any string).
function svg(name, options) {
    return blobatar(String(name || 'brotein'), Object.assign({}, OPTIONS, options));
}

// The same face as a data URI, for an <img src> or a CSS background.
function uri(name, options) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg(name, options));
}

const keyOf = (name) => String(name || '').trim().toLowerCase();
const photoOk = (url) => PHOTO.test(String(url || ''));
const isHidden = (url) => Boolean(url) && hidden.has(String(url));

// The photo an element should show, or null for the drawn face.
function wanted(el, key) {
    const url = el.hasAttribute('data-avatar-url') ? el.getAttribute('data-avatar-url') : photos.get(key);
    if (!live) return null;
    return url && photoOk(url) && !failed.has(url) && !isHidden(url) ? url : null;
}

// The database has the photo rules: photos from now on, the faces already
// drawn included.
function enable() {
    if (live) return;
    live = true;
    refill(null);
}

// An element that names its photo tells the page once, and this person's
// other faces follow it.
function remember(el, key) {
    if (!el.hasAttribute('data-avatar-url')) return;
    const url = el.getAttribute('data-avatar-url') || null;
    if (el._avatarSaid === url && el._avatarSaidKey === key) return;
    el._avatarSaid = url;
    el._avatarSaidKey = key;
    if (photos.has(key) && photos.get(key) === url) return;
    photos.set(key, url);
    refill(key, el);
}

function drawFace(el, name) {
    if (!(el._blobatar === name && el.querySelector(':scope > svg'))) el.innerHTML = svg(name);
    el._blobatar = name;
    el.classList.add('is-blob');
    el.classList.remove('is-photo');
}

function putPhoto(el, img) {
    el.replaceChildren(img);
    el.classList.add('is-photo');
    el.classList.remove('is-blob');
}

// The photo is loaded off the page and swapped in once it is ready, so the
// element keeps its size and never shows a broken image. (Not loading="lazy":
// Chrome never loads a lazy image that is not on the page yet.)
function load(el, name, url) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.draggable = false;
    const stillWanted = () => el._avatarPhoto === url && el.dataset.avatar === name;
    img.onload = () => {
        loaded.add(url);
        if (stillWanted()) putPhoto(el, img);
    };
    img.onerror = () => {
        failed.add(url);
        loaded.delete(url);
        if (!stillWanted()) return;
        el._avatarPhoto = null;
        drawFace(el, name);
    };
    img.src = url;
    if (loaded.has(url)) putPhoto(el, img);
}

function fill(el) {
    const name = el.dataset.avatar;
    if (!name) return;
    const key = keyOf(name);
    remember(el, key);
    const url = wanted(el, key);
    // Already holding this person's face, or the photo they want: leave it alone.
    if (el._blobatar === name && el._avatarPhoto === url && el.querySelector(':scope > svg, :scope > img')) return;
    el._avatarPhoto = url;
    if (!url) {
        drawFace(el, name);
        return;
    }
    // Someone else's photo, or none yet: the drawn face until this one loads.
    if (el._blobatar !== name || !el.classList.contains('is-photo')) drawFace(el, name);
    el._blobatar = name;
    load(el, name, url);
}

// Every face of one person (or everyone's), except the one that asked.
function refill(key, except) {
    document.querySelectorAll('[data-avatar]').forEach((el) => {
        if (el !== except && (key == null || keyOf(el.dataset.avatar) === key)) fill(el);
    });
}

// A page that learns someone's photo (yours, after you change it): every
// face of theirs follows, including ones that named the old photo.
function know(name, url) {
    const key = keyOf(name);
    if (!key) return;
    const value = url || null;
    photos.set(key, value);
    document.querySelectorAll('[data-avatar-url]').forEach((el) => {
        if (keyOf(el.dataset.avatar) === key && (el.getAttribute('data-avatar-url') || null) !== value) {
            el.setAttribute('data-avatar-url', value || '');
        }
    });
    refill(key);
}

// After a report: this viewer sees the drawn face for that photo from now on.
function hide(url) {
    if (!url) return;
    hidden.add(String(url));
    const list = Array.from(hidden).slice(-200);
    hidden = new Set(list);
    try {
        localStorage.setItem(HIDDEN_KEY, JSON.stringify(list));
    } catch (error) {
        // No storage: hidden until the page is left.
    }
    refill(null);
}

function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1 && root.hasAttribute('data-avatar')) fill(root);
    root.querySelectorAll('[data-avatar]').forEach(fill);
}

window.BroteinAvatar = { svg, uri, scan, version: VERSION, know, hide, isHidden, photoOk, enable };

scan(document);
// Lists are drawn and redrawn by other scripts; keep up with them.
new MutationObserver((mutations) => {
    for (const m of mutations) {
        if (m.type === 'attributes') { fill(m.target); continue; }
        const holder = m.target.nodeType === 1 && m.target.closest('[data-avatar]');
        if (holder) fill(holder);
        m.addedNodes.forEach(scan);
    }
}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-avatar', 'data-avatar-url'] });

document.dispatchEvent(new CustomEvent('avatars-ready'));
