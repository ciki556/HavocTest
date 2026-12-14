/* HAVOC Stat Builder screens: small DOM helpers (window.HavocSBDom).
 * h(tag, attrs, children) builds elements without innerHTML, so no text is ever parsed as HTML.
 * Icons come from the app kit (FL_ICON), which returns trusted SVG strings. */
(function (root) {
  'use strict';

  function append(el, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) { child.forEach(function (c) { append(el, c); }); return; }
    el.appendChild(child.nodeType ? child : document.createTextNode(String(child)));
  }

  function setAttr(el, key, value) {
    if (value === null || value === undefined || value === false) return;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = value;
    else if (key.indexOf('on') === 0 && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.keys(value).forEach(function (k) { el.dataset[k] = value[k]; });
    else if (key === 'hidden' || key === 'disabled' || key === 'checked') el[key] = Boolean(value);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { setAttr(el, k, attrs[k]); });
    append(el, children);
    return el;
  }

  // An inline icon from the kit. FL_ICON output is a fixed SVG string from the app's own file.
  function icon(name, cls) {
    const span = document.createElement('span');
    span.className = 'sb-ic' + (cls ? ' ' + cls : '');
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = root.FL_ICON ? root.FL_ICON(name) : '';
    return span;
  }

  // A chevron the kit has no icon for (Back).
  function chevron() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M15.4 4.6 8 12l7.4 7.4 1.4-1.4-6-6 6-6z');
    svg.appendChild(path);
    return svg;
  }

  // The lit scene from the kit (HavocUI.scene returns the app's SVG string).
  function scene(prop, opts) {
    const o = opts || {};
    const div = document.createElement('div');
    div.className = 'k-hero-media';
    div.setAttribute('aria-hidden', 'true');
    div.setAttribute('data-st-hero', '');
    const ui = root.HavocUI;
    div.innerHTML = ui ? ui.scene({ prop: prop, tone: o.tone || 'amber', seed: o.seed || 7, lx: o.lx, dim: o.dim || 0 }) : '';
    return div;
  }

  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function reduced() {
    return root.HavocUI ? root.HavocUI.reduced() : false;
  }

  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function toast(text) { if (root.HavocUI) root.HavocUI.toast(text); }

  // Copies text to the clipboard. Resolves true when it worked.
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    const area = h('textarea', { class: 'sb-offscreen', 'aria-hidden': 'true', readonly: true });
    area.value = text;
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    area.remove();
    return ok;
  }

  // Saves a Blob as a file on this device. Nothing is uploaded.
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name, class: 'sb-offscreen' });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  root.HavocSBDom = Object.freeze({
    h: h, icon: icon, chevron: chevron, scene: scene, clear: clear, reduced: reduced,
    wait: wait, toast: toast, copyText: copyText, download: download
  });
})(window);
