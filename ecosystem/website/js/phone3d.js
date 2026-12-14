// The 3D phone view: renderer, studio light, contact shadow, motion and screen changes.
// Loaded only when WebGL works and motion is allowed. If anything here fails, main.js keeps
// the CSS phone instead.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildPhone, SIZE } from './phone-model.js';
import { TIMING } from './chapters.js';
import { scrollTop, windowHeight, screenWindow, easeInOut, easeOut, clamp01 } from './motion.js';

const DEG = Math.PI / 180;
const MAX_DPR = 2;
const FOV = 20;
const ELEVATION = 3 * DEG;
const FILL = 0.965;             // share of the slot height the phone fills
const BASE_YAW = 9 * DEG;       // a little of the left band and its buttons shows
const SWAY_YAW = 3 * DEG;
const SWAY_PITCH = 1.5 * DEG;
const SWAY_MS = 6000;
const FLOAT_MM = 1.2;
const KICK_YAW = 12 * DEG;
const TILT_MAX = 3 * DEG;
const ENTRY_MS = 1900;
const SLOW_FRAME_MS = 50;       // slower than about 20 fps on average: hand over to the CSS phone
const SLOW_SAMPLE = 90;
const RIM_WARM = new THREE.Color(0xfff0dc);
const RIM_THEM = new THREE.Color(0x6e8bff);
const TEX_HEADROOM = 1.25;     // texels per device pixel of phone width
const TEX_MIN_W = 512;

function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.95)');
  g.addColorStop(0.45, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** How much of a screen picture the phone can ever show: tall ones stop scrolling at
 *  `scroll.to`, so the rest is never uploaded. Returns the height in the picture's pixels. */
export function usedHeight(screen) {
  if (!screen.tall || !screen.scroll) return screen.height;
  return Math.min(screen.height, Math.ceil(screen.scroll.to + windowHeight(screen, SIZE.displayAspect)) + 2);
}

/** Width in texels a screen needs on this display: the phone's width on screen in device
 *  pixels, with some room for a bigger window, never more than the picture itself. */
export function textureWidth(screen, slotWidthCss, dpr, maxTexture) {
  const want = Math.max(TEX_MIN_W, Math.ceil(slotWidthCss * dpr * TEX_HEADROOM));
  const height = usedHeight(screen);
  return Math.min(screen.width, want, Math.floor(maxTexture * screen.width / height));
}

/** Draws the used part of a screen picture into a canvas sized for this display. The canvas
 *  is shrunk to 1 px once the GPU has its copy, so the picture is not held twice. */
function makeScreenTexture(img, screen, renderer, slotWidthCss) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const width = textureWidth(screen, slotWidthCss, dpr, renderer.capabilities.maxTextureSize);
  const height = usedHeight(screen);
  const scale = width / screen.width;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, screen.width, height, 0, 0, canvas.width, canvas.height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.userData.texels = canvas.width * canvas.height;
  tex.userData.size = [canvas.width, canvas.height];
  tex.onUpdate = () => { canvas.width = 1; canvas.height = 1; };
  return { tex, height };
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('screen did not load: ' + src));
    img.src = src;
  });
}

export function webglWorks() {
  try {
    // three.js 0.170 needs WebGL 2. The test context is released at once.
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function createPhone3d({ canvas, slot, clock, still = false, startYaw = null, allChapters = [], onSlow, onReady }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.62;
  scene.environmentRotation.set(0, 0.55, 0);
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 6000);

  const key = new THREE.SpotLight(0xffe4bd, 2.6, 0, 0.42, 0.9, 0);
  key.position.set(0, 520, 300);
  scene.add(key, key.target);
  const rimLeft = new THREE.DirectionalLight(0xffc27a, 1.1);
  rimLeft.position.set(-320, 160, -180);
  const rimRight = new THREE.DirectionalLight(RIM_WARM, 0.55);
  rimRight.position.set(320, 160, -180);
  scene.add(rimLeft, rimRight);

  const { group: phone, screenMaterial, streakMaterial } = buildPhone();
  const holder = new THREE.Group();
  holder.add(phone);
  scene.add(holder);

  const floorY = -SIZE.h / 2 - 7;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(96, 30),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, color: 0xffffff, toneMapped: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, floorY, 2);
  scene.add(shadow);

  // ---- screens ----
  const cache = new Map();
  const heights = new Map();   // src -> uploaded height, in the picture's pixels
  const made = [];
  function texture(screen) {
    if (!cache.has(screen.src)) {
      cache.set(screen.src, loadImage(screen.src).then((img) => {
        const out = makeScreenTexture(img, screen, renderer, slot.getBoundingClientRect().width);
        heights.set(screen.src, out.height);
        made.push(out.tex);
        return out.tex;
      }));
    }
    return cache.get(screen.src);
  }
  const U = screenMaterial.uniforms;
  const shown = { a: null, b: null, changeAt: -1, instant: false };
  let token = 0;

  function windowFor(screen, top) {
    return screenWindow(screen, top, heights.get(screen.src), SIZE.displayAspect);
  }

  function settle() {
    if (shown.b) {
      shown.a = shown.b;
      U.mapA.value = U.mapB.value;
      U.winA.value.copy(U.winB.value);
      shown.b = null;
    }
    U.mixv.value = 0;
    U.lift.value = 0;
    shown.changeAt = -1;
  }

  async function show(chapter, { instant = false } = {}) {
    const mine = ++token;
    const tex = await texture(chapter.screen);
    if (mine !== token) return;
    if (shown.changeAt >= 0) settle();
    // while paused no frames run, so a crossfade would never finish: swap at once
    if (!shown.a || instant || paused) {
      shown.a = chapter.screen;
      U.mapA.value = tex;
      U.winA.value.set(...windowFor(chapter.screen, scrollTop(chapter.screen, clock(), still)));
      U.mixv.value = 0;
      shown.b = null;
    } else {
      shown.b = chapter.screen;
      U.mapB.value = tex;
      shown.changeAt = performance.now();
    }
    rimTarget = chapter.split ? 1 : 0;
    if (!ready) markReady();
    wake();
  }

  // ---- sizing ----
  function fit() {
    const box = canvas.getBoundingClientRect();
    const target = slot.getBoundingClientRect();
    if (box.width < 2 || box.height < 2 || target.height < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    renderer.setPixelRatio(dpr);
    renderer.setSize(box.width, box.height, false);
    camera.aspect = box.width / box.height;
    const visibleH = (SIZE.h / FILL) * (box.height / target.height);
    const dist = visibleH / 2 / Math.tan((FOV * DEG) / 2);
    camera.position.set(0, dist * Math.sin(ELEVATION), dist * Math.cos(ELEVATION));
    camera.lookAt(0, 0, 0);
    const cx = target.left + target.width / 2 - box.left;
    const cy = target.top + target.height / 2 - box.top;
    camera.setViewOffset(box.width, box.height, box.width / 2 - cx, box.height / 2 - cy, box.width, box.height);
    camera.updateProjectionMatrix();
    wake();
  }
  const resizer = new ResizeObserver(fit);
  resizer.observe(canvas);
  resizer.observe(slot);

  // ---- motion ----
  let paused = false;
  let onScreen = true;
  let raf = 0;
  let ready = false;
  let animTime = 0;          // advances only while running, so pausing freezes the sway
  let lastNow = 0;
  let rim = 0;
  let rimTarget = 0;
  let entryAt = still || startYaw !== null ? -1 : 0;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  const fine = window.matchMedia('(pointer: fine) and (min-width: 861px)');
  const frameTimes = [];
  let slowChecked = false;

  window.addEventListener('pointermove', (event) => {
    if (!fine.matches || still) return;
    tilt.tx = (event.clientX / window.innerWidth) * 2 - 1;
    tilt.ty = (event.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  function markReady() {
    ready = true;
    requestAnimationFrame(() => {
      renderFrame(performance.now());
      if (onReady) onReady();
      if (entryAt === 0) entryAt = performance.now() + 250;
    });
  }

  function updateScreen(now) {
    if (shown.b && shown.changeAt >= 0) {
      const p = clamp01((now - shown.changeAt) / TIMING.change);
      U.mixv.value = easeInOut(p);
      U.lift.value = 0.035;
      U.winB.value.set(...windowFor(shown.b, scrollTop(shown.b, clock(), still)));
      if (p >= 1) settle();
      return p;
    }
    if (shown.a) {
      U.winA.value.set(...windowFor(shown.a, scrollTop(shown.a, clock(), still)));
    }
    return -1;
  }

  function renderFrame(now) {
    const dt = lastNow ? Math.min(64, now - lastNow) : 16;
    lastNow = now;
    if (!still) animTime += dt;
    const change = updateScreen(now);

    const phase = (animTime / SWAY_MS) * Math.PI * 2;
    tilt.x += (tilt.tx - tilt.x) * 0.06;
    tilt.y += (tilt.ty - tilt.y) * 0.06;
    const kick = change >= 0 ? Math.sin(Math.PI * easeInOut(change)) * KICK_YAW : 0;
    let entry = 0;
    if (entryAt > 0) {
      const p = clamp01((now - entryAt) / ENTRY_MS);
      entry = (1 - easeOut(p)) * -Math.PI * 2;
      if (p >= 1) entryAt = -1;
    }
    const yaw = startYaw !== null
      ? startYaw * DEG
      : BASE_YAW + (still ? 0 : Math.sin(phase) * SWAY_YAW) + kick + entry + tilt.x * TILT_MAX;
    const pitch = (still ? 0 : Math.sin(phase * 0.5 + 1.3) * SWAY_PITCH) + tilt.y * TILT_MAX * 0.6;
    const lift = still ? 0 : Math.sin(phase + 0.8) * FLOAT_MM;
    holder.rotation.set(pitch, yaw, 0);
    holder.position.y = lift;
    shadow.scale.setScalar(1 - lift * 0.03);
    shadow.material.opacity = 0.85 - lift * 0.06;
    streakMaterial.uniforms.shift.value = -yaw * 0.9 + pitch * 0.6;

    rim += (rimTarget - rim) * 0.08;
    rimRight.color.copy(RIM_WARM).lerp(RIM_THEM, rim);
    rimRight.intensity = 0.55 + rim * 1.8;
    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = 0;
    if (paused || !onScreen) { lastNow = 0; return; }
    const before = performance.now();
    renderFrame(now);
    if (!slowChecked && ready) checkSpeed(now, before);
    raf = requestAnimationFrame(frame);
  }

  let lastFrameAt = 0;
  function checkSpeed(now) {
    if (lastFrameAt) frameTimes.push(now - lastFrameAt);
    lastFrameAt = now;
    if (frameTimes.length < SLOW_SAMPLE) return;
    slowChecked = true;
    const sorted = [...frameTimes].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (median > SLOW_FRAME_MS && onSlow) onSlow(median);
  }

  function wake() {
    if (!raf && !paused && onScreen) raf = requestAnimationFrame(frame);
    else if (paused) renderFrame(performance.now());
  }

  const seen = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
    wake();
  });
  seen.observe(canvas);

  let stopped = false;
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    if (!stopped && onSlow) onSlow(Infinity);
  });

  fit();
  // load the other screens once the page is idle
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
  idle(() => allChapters.forEach((c) => texture(c.screen).catch(() => {})));

  return {
    kind: '3d',
    show(chapter, options) { return show(chapter, options).catch(() => onSlow && onSlow(Infinity)); },
    setPaused(value) {
      paused = value;
      if (!value) { wake(); return; }
      cancelAnimationFrame(raf); raf = 0; lastNow = 0;
      if (shown.changeAt >= 0 && !stopped) { settle(); renderFrame(performance.now()); }   // never freeze half-way through a change
    },
    stop() {
      if (stopped) return;
      stopped = true;
      paused = true;
      cancelAnimationFrame(raf);
      resizer.disconnect();
      seen.disconnect();
      made.forEach((tex) => tex.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
    /** Texture sizes and GPU memory, for the test scripts. */
    get textures() {
      const texels = made.reduce((sum, tex) => sum + tex.userData.texels, 0);
      return { sizes: made.map((tex) => tex.userData.size), mb: Math.round((texels * 4 * 4) / 3 / 1048576) };
    },
    get fps() {
      if (!frameTimes.length) return null;
      const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      return Math.round(1000 / avg);
    },
  };
}
