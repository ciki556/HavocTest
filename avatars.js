// blobatar: a face drawn from a name, the same one every time. For now it is
// everyone's profile picture: uploaded pictures are not shown anywhere, so
// every member has a face and nobody has a blank or a broken image.
//
// The site has no build step, so the library is imported the way three.js
// is: as an ES module from jsDelivr, pinned to one version (the same major
// version always draws the same face for the same name).
//
// How pages use it: any element with data-avatar="<username>" gets that
// person's face drawn into it, now or whenever it appears. The scripts that
// build lists just write the attribute (with the initials inside as the
// fallback until this module has loaded, or if it never does).
import { blobatar, VERSION } from 'https://cdn.jsdelivr.net/npm/blobatar@2.7.0/dist/index.js';

// A pale tile in the face's own colour; the element's rounded corners clip it.
const OPTIONS = { background: 'square' };

// SVG markup for a name (a username, an id, an email: any string).
function svg(name, options) {
    return blobatar(String(name || 'brotein'), Object.assign({}, OPTIONS, options));
}

// The same face as a data URI, for an <img src> or a CSS background.
function uri(name, options) {
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg(name, options));
}

function fill(el) {
    const name = el.dataset.avatar;
    if (!name) return;
    // Already holding this person's face: leave it alone.
    if (el._blobatar === name && el.querySelector(':scope > svg')) return;
    el._blobatar = name;
    el.innerHTML = svg(name);
    el.classList.add('is-blob');
}

function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1 && root.hasAttribute('data-avatar')) fill(root);
    root.querySelectorAll('[data-avatar]').forEach(fill);
}

window.BroteinAvatar = { svg, uri, scan, version: VERSION };

scan(document);
// Lists are drawn and redrawn by other scripts; keep up with them.
new MutationObserver((mutations) => {
    for (const m of mutations) {
        if (m.type === 'attributes') { fill(m.target); continue; }
        const holder = m.target.nodeType === 1 && m.target.closest('[data-avatar]');
        if (holder) fill(holder);
        m.addedNodes.forEach(scan);
    }
}).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-avatar'] });

document.dispatchEvent(new CustomEvent('avatars-ready'));
