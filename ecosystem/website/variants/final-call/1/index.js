// Final call 1: "Lamp poster". A lamp hangs from the top of the block. When the block comes
// into view the lamp flickers on, its cone opens down over the HAVOC logo, the headline and
// Download. A pull cord hangs beside the shade: pull it (click, tap, Enter) to switch the lamp
// off and on. Under it: one thin footer line with Privacy, Terms, Credits and the year.
//
// Download uses the same rules as the hero (js/config.js + js/ui.js): "Soon" until a store
// link is set. Only transform and opacity animate. Running loops (the lamp breathing) pause
// while the block is off screen.

import { CONFIG } from '../../../js/config.js';
import { liveLinks } from '../../../js/ui.js';

export const meta = {
  key: 'final-call',
  n: 1,
  name: 'Lamp poster',
  idea: 'A lamp switches on as the block comes into view. The HAVOC logo, LEVEL UP FOR REAL. and Download sit in its cone. A pull cord turns it off and on.',
};

const ROOT = 'v-final-call-1';
const ENTER_RATIO = 0.3;        // share of the block in view before the lamp switches on
const NOTE_MS = 3000;           // same as the hero's "Not out yet" note
const NOT_OUT = 'Not out yet. Store release is coming.';
const CREDITS_HREF = '/html/credits';
const SVG_NS = 'http://www.w3.org/2000/svg';

// Read off data/exercise-licence.txt, data/recipe-licence.txt and html/credits.html.
const CREDITS = Object.freeze([
  { what: 'Exercise steps', who: 'exercises-dataset by Hasan Emir Yıldırım', href: 'https://github.com/hasaneyldrm/exercises-dataset', licence: 'MIT' },
  { what: 'Exercise photos', who: 'free-exercise-db by yuhonas and contributors', href: 'https://github.com/yuhonas/free-exercise-db', licence: 'Public domain' },
  { what: 'Recipes', who: 'adapted from UniTools World Recipes', href: 'https://theunitools.com/en/data', licence: 'CC BY-SA 4.0', licenceHref: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { what: 'Food photos', who: 'Wikimedia Commons', href: 'https://commons.wikimedia.org/', licence: 'Each keeps its own' },
  { what: 'Nutrition', who: 'USDA FoodData Central, SR Legacy', href: 'https://fdc.nal.usda.gov/' },
  { what: 'Typefaces', who: 'Anton and Hanken Grotesk', licence: 'SIL Open Font License' },
  { what: '3D phone', who: 'three.js', href: 'https://threejs.org', licence: 'MIT' },
]);

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function outLink(href, text) {
  const link = make('a', null, text);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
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

// The Download spot: same look and rules as the hero's big button.
function buildDownload(ids) {
  const row = make('div', 'dl-row fc1-dl-row');
  const sub = make('p', 'fc1-sub');
  sub.id = ids.sub;
  const note = make('p', 'fc1-note');
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  const live = liveLinks(CONFIG.links);
  let timer = 0;

  if (live.length === 0) {
    const button = make('button', 'dl');
    button.type = 'button';
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-describedby', ids.sub);
    button.append(arrowIcon(), document.createTextNode('Download'), make('span', 'soon', 'Soon'));
    button.addEventListener('click', () => {
      note.textContent = NOT_OUT;
      note.classList.add('is-on');
      clearTimeout(timer);
      timer = setTimeout(() => { note.classList.remove('is-on'); note.textContent = ''; }, NOTE_MS);
    });
    row.append(button);
    sub.textContent = 'Coming to the App Store and Google Play.';
  } else {
    const stores = live.length === 1 ? [{ ...live[0], label: 'Download' }] : live;
    row.append(...stores.map((store) => {
      const link = make('a', 'dl is-live');
      link.href = store.href;
      link.rel = 'noopener';
      link.append(arrowIcon(), document.createTextNode(store.label));
      return link;
    }));
    sub.textContent = live.length === 1 ? 'Opens ' + live[0].label + '.' : 'Pick where you get your apps.';
  }
  return { row, sub, note, stop: () => clearTimeout(timer) };
}

function buildCredits(id) {
  const panel = make('div', 'fc1-credits');
  panel.id = id;
  panel.hidden = true;
  const list = make('dl', 'fc1-credit-list');
  CREDITS.forEach((item) => {
    const row = make('div', 'fc1-credit');
    const dt = make('dt', null, item.what);
    const who = make('dd', 'fc1-credit-who');
    who.append(item.href ? outLink(item.href, item.who) : document.createTextNode(item.who));
    row.append(dt, who);
    if (item.licence) {
      const lic = make('dd', 'fc1-credit-lic');
      lic.append(item.licenceHref ? outLink(item.licenceHref, item.licence) : document.createTextNode(item.licence));
      row.append(lic);
    }
    list.append(row);
  });
  const more = make('p', 'fc1-credit-more');
  const full = make('a', null, 'Every source, in full');
  full.href = CREDITS_HREF;
  more.append(full, document.createTextNode('. Naming a source does not mean it endorses HAVOC.'));
  panel.append(list, more);
  return panel;
}

function buildFooter(uid) {
  const foot = make('footer', 'fc1-foot');
  const nav = make('nav', 'fc1-foot-links');
  nav.setAttribute('aria-label', 'Legal');
  const legal = CONFIG.legal || {};
  [['Privacy', legal.privacy], ['Terms', legal.terms]]
    .filter(([, href]) => typeof href === 'string' && href.length > 0)
    .forEach(([label, href]) => {
      const link = make('a', null, label);
      link.href = href;
      nav.append(link);
    });
  const creditsId = uid + '-credits';
  const toggle = make('button', 'fc1-foot-btn', 'Credits');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', creditsId);
  nav.append(toggle);
  const line = make('div', 'fc1-foot-line');
  line.append(make('span', 'fc1-copy', '© 2026 HAVOC'), nav);
  const credits = buildCredits(creditsId);
  toggle.addEventListener('click', () => {
    const open = credits.hidden;
    credits.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  foot.append(credits, line);
  return foot;
}

// The hanging lamp: wire, shade and bulb; the cone of light; the pull cord. All of it hangs
// from one point at the top, so a pull can swing the whole light a little.
function buildLamp(uid) {
  const hang = make('div', 'fc1-hang');
  const cone = make('div', 'fc1-cone');
  cone.setAttribute('aria-hidden', 'true');
  const beam = make('div', 'fc1-beam');
  beam.append(make('i', 'fc1-cone-l'), make('i', 'fc1-cone-r'), make('i', 'fc1-pool'));
  cone.append(beam);

  const rig = make('div', 'fc1-rig');
  rig.setAttribute('aria-hidden', 'true');
  const glow = make('span', 'fc1-glow');
  glow.append(make('i', 'fc1-flare'), make('i', 'fc1-bulb'));
  rig.append(make('i', 'fc1-wire'), make('i', 'fc1-shade'), glow);

  const pull = make('button', 'fc1-pull');
  pull.type = 'button';
  pull.id = uid + '-pull';
  pull.setAttribute('aria-pressed', 'true');
  pull.setAttribute('aria-label', 'Lamp light');
  const cord = make('span', 'fc1-cord');
  cord.setAttribute('aria-hidden', 'true');
  cord.append(make('i', 'fc1-cord-line'), make('i', 'fc1-knob'));
  pull.append(cord);

  hang.append(cone, rig, pull);
  return { hang, pull };
}

function buildContent(uid, base) {
  const content = make('div', 'fc1-content');
  const logoWrap = make('div', 'fc1-logo');
  const logo = make('img');
  logo.src = base + '/assets/havoc-logo.png';
  logo.alt = 'HAVOC';
  logo.width = 512;
  logo.height = 512;
  logo.decoding = 'async';
  logo.loading = 'lazy';
  logoWrap.append(logo);

  const head = make('h2', 'fc1-head');
  head.id = uid + '-head';
  head.append(make('span', 'fc1-head-a', 'Level up'), make('span', 'fc1-head-b', 'for real.'));
  const line = make('p', 'fc1-line', 'Every logged workout earns RP. Climb from Bronze to Universal.');

  const download = buildDownload({ sub: uid + '-sub' });
  const cta = make('div', 'fc1-cta');
  cta.append(download.row, download.sub, download.note);

  const contactId = uid + '-contact';
  const contactBtn = make('button', 'link fc1-contact-btn', 'Contact');
  contactBtn.type = 'button';
  contactBtn.setAttribute('aria-expanded', 'false');
  contactBtn.setAttribute('aria-controls', contactId);
  const contact = make('div', 'fc1-contact');
  contact.id = contactId;
  contact.hidden = true;
  contact.append(make('p', 'placeholder-tag', 'Placeholder'), make('p', 'fc1-contact-text', 'Contact is not set up yet.'));
  contactBtn.addEventListener('click', () => {
    const open = contact.hidden;
    contact.hidden = !open;
    contactBtn.setAttribute('aria-expanded', String(open));
  });

  content.append(logoWrap, head, line, cta, contactBtn, contact);
  return { content, head, stopDownload: download.stop };
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const base = typeof ctx.base === 'string' ? ctx.base : '../../..';
  const uid = ROOT + '-' + Math.random().toString(36).slice(2, 8);

  const root = make('div', ROOT + (reducedMotion ? ' is-calm' : ''));
  const stage = make('div', 'fc1-stage');
  const { hang, pull } = buildLamp(uid);
  const { content, head, stopDownload } = buildContent(uid, base);
  stage.append(hang, content);
  root.append(stage, buildFooter(uid));
  el.setAttribute('aria-labelledby', head.id);
  el.append(root);

  let lit = true;
  pull.addEventListener('click', () => {
    lit = !lit;
    pull.setAttribute('aria-pressed', String(lit));
    root.classList.toggle('is-off', !lit);
    // restart the tug and swing each pull
    root.classList.remove('is-tug');
    void root.offsetWidth; // eslint-disable-line no-void
    root.classList.add('is-tug');
  });
  root.addEventListener('animationend', (event) => {
    if (event.animationName === 'fc1-swing') root.classList.remove('is-tug');
  });

  const lightUp = () => root.classList.add('is-lit');
  let observer = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        root.classList.toggle('is-seen', entry.isIntersecting);
        if (entry.intersectionRatio >= ENTER_RATIO) lightUp();
      });
    }, { threshold: [0, ENTER_RATIO] });
    observer.observe(stage);
  } else {
    root.classList.add('is-seen');
    lightUp();
  }

  return {
    destroy() {
      if (observer) observer.disconnect();
      stopDownload();
      root.remove();
      el.removeAttribute('aria-labelledby');
    },
  };
}
