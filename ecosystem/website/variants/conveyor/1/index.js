// Conveyor 1: "Industrial". A rubber belt on steel rollers carries HAVOC crates to the left.
// The belt sags a little between rollers, so belt panels and crates ride the curve.
// Only transform is animated. The loop stops when the band is off screen or the tab is hidden.

export const meta = {
  key: 'conveyor',
  n: 1,
  name: 'Industrial belt',
  idea: 'A real-looking rubber belt on spinning steel rollers, with HAVOC stamped on crates that ride it to the left.',
};

const ROOT = 'v-conveyor-1';
const ROLLER_PITCH = 1.5;     // roller gap, in band heights
const PANELS_PER_PITCH = 6;   // belt pieces between two rollers (more = smoother sag)
const SAG = 0.022;            // deepest dip between rollers, in band heights
const CRATE_SAG = 0.4;        // crates are stiff, they dip a bit less than the belt
const CRATE_GAP = 0.42;       // space between crates, in crate widths
const SEAM_EVERY = 7;         // one belt splice every N panels
const RIB = 7;                // target rib spacing on the belt, px
const SPEED = 0.42;           // belt speed, band heights per second
const MIN_SPEED = 36;         // px per second, so phones do not crawl
const MAX_STEP = 0.05;        // longest frame step in seconds (after a stall)
const RETURN_TILE = 40;       // pattern size on the return belt, px
const ROLLER_RADIUS = 0.09;   // matches --cv1-r in style.css, in band heights

const mod = (a, n) => ((a % n) + n) % n;

function crateHtml(i) {
  const tone = i % 2 === 0 ? 'is-steel' : 'is-paint';
  return `<div class="cv1-crate ${tone}"><span class="cv1-lid"></span>`
    + `<span class="cv1-face"><b class="cv1-word">HAVOC</b></span></div>`;
}

function rollerHtml() {
  return '<span class="cv1-roller"><i class="cv1-hub"></i></span>';
}

function panelHtml(i) {
  return `<span class="cv1-panel${i % SEAM_EVERY === 0 ? ' is-seam' : ''}"></span>`;
}

function measure(root) {
  const width = root.clientWidth;
  const height = root.clientHeight;
  const pitch = height * ROLLER_PITCH; // same as the rail bolts in style.css
  const panel = pitch / PANELS_PER_PITCH;
  const probe = root.querySelector('.cv1-crate');
  const crateW = probe ? probe.offsetWidth : height * 1.5;
  const cratePitch = crateW * (1 + CRATE_GAP);
  const panelCount = Math.ceil((width + panel) / panel) + 1;
  // Even count, so steel and paint crates keep alternating across the wrap.
  let crateCount = Math.ceil((width + crateW) / cratePitch) + 1;
  if (crateCount % 2) crateCount += 1;
  const speed = Math.max(MIN_SPEED, height * SPEED);
  const radius = height * ROLLER_RADIUS;
  return {
    width, height, pitch, panel, crateW, cratePitch, panelCount, crateCount, speed, radius,
    rollerX0: pitch * 0.5,
    sag: height * SAG,
  };
}

// Dip and slope of the belt at screen x. Rollers sit at rollerX0 + k * pitch.
function belt(g, x) {
  const u = mod(x - g.rollerX0, g.pitch) / g.pitch;
  const s = Math.sin(Math.PI * u);
  return { y: g.sag * s * s, slope: (g.sag * Math.PI / g.pitch) * Math.sin(2 * Math.PI * u) };
}

function place(node, x, dip, slope) {
  node.style.transform = `translate3d(${x.toFixed(2)}px,${dip.toFixed(2)}px,0) rotate(${Math.atan(slope).toFixed(4)}rad)`;
}

export function mount(el, ctx = {}) {
  const reducedMotion = Boolean(ctx.reducedMotion);
  const root = document.createElement('div');
  root.className = ROOT + (reducedMotion ? ' is-still' : '');
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'HAVOC');
  root.innerHTML = '<div class="cv1-machine" aria-hidden="true">'
    + '<div class="cv1-back"></div>'
    + '<div class="cv1-return"><div class="cv1-return-band"></div></div>'
    + '<div class="cv1-rollers"></div>'
    + '<div class="cv1-belt"></div>'
    + '<div class="cv1-crates"></div>'
    + '<div class="cv1-rail"></div>'
    + '<div class="cv1-shade"></div>'
    + '</div>';
  el.appendChild(root);

  const beltEl = root.querySelector('.cv1-belt');
  const cratesEl = root.querySelector('.cv1-crates');
  const rollersEl = root.querySelector('.cv1-rollers');
  // One crate first, so its CSS width can be measured.
  cratesEl.innerHTML = crateHtml(0);

  let g = null;
  let panels = [];
  let crates = [];
  let offset = 0;
  let frame = 0;
  let last = 0;
  let onScreen = false;
  let destroyed = false;

  function build() {
    g = measure(root);
    root.style.setProperty('--cv1-panel', `${(g.panel + 1).toFixed(2)}px`);
    root.style.setProperty('--cv1-rib', `${(g.panel / Math.max(1, Math.round(g.panel / RIB))).toFixed(3)}px`);
    root.style.setProperty('--cv1-spin', `${((2 * Math.PI * g.radius) / g.speed).toFixed(3)}s`);
    root.style.setProperty('--cv1-tile', `${RETURN_TILE}px`);
    root.style.setProperty('--cv1-return-time', `${(RETURN_TILE / g.speed).toFixed(3)}s`);

    beltEl.innerHTML = Array.from({ length: g.panelCount }, (_, i) => panelHtml(i)).join('');
    cratesEl.innerHTML = Array.from({ length: g.crateCount }, (_, i) => crateHtml(i)).join('');
    const rollerCount = Math.ceil(g.width / g.pitch) + 1;
    rollersEl.innerHTML = Array.from({ length: rollerCount }, rollerHtml).join('');
    Array.from(rollersEl.children).forEach((node, k) => {
      node.style.transform = `translate3d(${(g.rollerX0 + k * g.pitch - g.radius).toFixed(2)}px,0,0)`;
    });
    panels = Array.from(beltEl.children);
    crates = Array.from(cratesEl.children);
    draw();
  }

  function draw() {
    const panelLoop = g.panelCount * g.panel;
    panels.forEach((node, i) => {
      const x = mod(i * g.panel - offset, panelLoop) - g.panel;
      const b = belt(g, x + g.panel / 2);
      place(node, x, b.y, b.slope);
    });
    const crateLoop = g.crateCount * g.cratePitch;
    crates.forEach((node, i) => {
      const x = mod(i * g.cratePitch - offset, crateLoop) - g.crateW;
      const b = belt(g, x + g.crateW / 2);
      place(node, x, b.y * CRATE_SAG, b.slope * CRATE_SAG);
    });
  }

  function tick(now) {
    frame = 0;
    if (destroyed) return;
    const step = last ? Math.min(MAX_STEP, (now - last) / 1000) : 0;
    last = now;
    // Wrap well before float precision matters; every loop length divides out cleanly.
    offset = mod(offset + g.speed * step, g.panelCount * g.panel * g.crateCount * g.cratePitch);
    draw();
    frame = requestAnimationFrame(tick);
  }

  function shouldRun() {
    return !reducedMotion && !destroyed && onScreen && !document.hidden;
  }

  function sync() {
    const run = shouldRun();
    root.classList.toggle('is-paused', !run);
    if (run && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  build();

  let width = root.clientWidth;
  let height = root.clientHeight;
  const resize = new ResizeObserver(() => {
    if (root.clientWidth === width && root.clientHeight === height) return;
    width = root.clientWidth;
    height = root.clientHeight;
    build();
  });
  resize.observe(root);

  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  seen.observe(root);

  document.addEventListener('visibilitychange', sync);
  sync();

  return {
    destroy() {
      destroyed = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      resize.disconnect();
      seen.disconnect();
      document.removeEventListener('visibilitychange', sync);
      root.remove();
    },
  };
}
