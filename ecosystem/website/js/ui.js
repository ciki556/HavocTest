// Download buttons, the Contact panel and the bottom-line links. Reads only js/config.js.

const STORES = Object.freeze([
  { key: 'appStore', label: 'App Store' },
  { key: 'googlePlay', label: 'Google Play' },
  { key: 'web', label: 'Web app' },
]);
const NOTE_MS = 3000;
const NOT_OUT = 'Not out yet. Store release is coming.';
const SVG_NS = 'http://www.w3.org/2000/svg';

function isLink(value) {
  return typeof value === 'string' && /^https:\/\/[^\s]+$/i.test(value);
}

/** The store links that are set and valid, in display order. */
export function liveLinks(links) {
  return STORES.filter((store) => isLink(links && links[store.key]))
    .map((store) => ({ ...store, href: links[store.key] }));
}

function arrowIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M10 3v10m0 0-4.2-4.2M10 13l4.2-4.2M4 16.5h12');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

function offButton(size, describedBy) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dl' + (size === 'sm' ? ' sm' : '');
  button.setAttribute('aria-disabled', 'true');
  if (describedBy) button.setAttribute('aria-describedby', describedBy);
  const soon = document.createElement('span');
  soon.className = 'soon';
  soon.textContent = 'Soon';
  button.append(arrowIcon(), document.createTextNode('Download'), soon);
  return button;
}

function liveButton(size, href, label) {
  const link = document.createElement('a');
  link.className = 'dl is-live' + (size === 'sm' ? ' sm' : '');
  link.href = href;
  link.rel = 'noopener';
  link.append(arrowIcon(), document.createTextNode(label));
  return link;
}

/** The best single link for this visitor's device (top bar button). */
export function pickLink(live, userAgent) {
  const ua = String(userAgent || '');
  const want = /iPhone|iPad|iPod|Macintosh/i.test(ua) ? 'appStore' : /Android/i.test(ua) ? 'googlePlay' : 'web';
  return live.find((store) => store.key === want) || live[0];
}

/** Draws both Download spots from the config. Safe to call again with a new config. */
export function renderDownload(config, root = document) {
  const top = root.getElementById('dlTop');
  const hero = root.getElementById('dlHero');
  const sub = root.getElementById('dlSub');
  const note = root.getElementById('dlNote');
  if (!top || !hero) return;
  const live = liveLinks(config && config.links);
  let noteTimer = 0;
  const showNote = () => {
    if (!note) return;
    note.textContent = NOT_OUT;
    note.classList.add('is-on');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note.classList.remove('is-on'); note.textContent = ''; }, NOTE_MS);
  };

  if (live.length === 0) {
    const small = offButton('sm', 'dlSub');
    const big = offButton('lg', 'dlSub');
    small.addEventListener('click', showNote);
    big.addEventListener('click', showNote);
    top.replaceChildren(small);
    hero.replaceChildren(big);
    if (sub) sub.textContent = 'Coming to the App Store and Google Play.';
    return;
  }
  const best = pickLink(live, navigator.userAgent);
  top.replaceChildren(liveButton('sm', best.href, 'Download'));
  hero.replaceChildren(...(live.length === 1
    ? [liveButton('lg', live[0].href, 'Download')]
    : live.map((store) => liveButton('lg', store.href, store.label))));
  if (sub) sub.textContent = live.length === 1 ? 'Opens ' + live[0].label + '.' : 'Pick where you get your apps.';
}

export function renderLegal(config, root = document) {
  const box = root.getElementById('legal');
  if (!box) return;
  const items = [['Privacy', config.legal && config.legal.privacy], ['Terms', config.legal && config.legal.terms]]
    .filter(([, href]) => typeof href === 'string' && href.length > 0)
    .map(([label, href]) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      return link;
    });
  box.replaceChildren(...items);
}

export function setupContact(root = document) {
  const dialog = root.getElementById('contact');
  const open = root.getElementById('contactOpen');
  const close = root.getElementById('contactClose');
  if (!dialog || !open || typeof dialog.showModal !== 'function') return;
  open.addEventListener('click', () => {
    dialog.showModal();
    open.setAttribute('aria-expanded', 'true');
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    open.setAttribute('aria-expanded', 'false');
    open.focus();
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();   // a click on the dimmed backdrop
  });
}
