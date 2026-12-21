/* The orange look (2026-12): from zz-havoc/orange-mocks/motion/shatter-obsidian.js.
   Copied as it is; only colour literals changed, amber/cream -> orange/peach:
     :60 rgba(255, 236, 214,  -> rgba(255, 222, 214, ; :113 rgba(255, 248, 236, .22) -> rgba(255, 242, 236, .22);
     :130 rgba(255, 250, 240, 1) -> rgba(255, 245, 240, 1); LOOK_VARS fallbacks :303-308 follow the
     orange --obsidian-* values of motion/orange-motion.css (Floodlight II line numbers).
     Kept: :38 #262225 (neutral glass). */
/* HAVOC shatter, Obsidian punch (part 2 of 2): the glass, the particles and play(). Registers
   HAVOC_SHATTER 'obsidian' ({ play, budget 2500 }). One of the two personal-best looks: the chooser
   js/motion/shatter-glass.js ('glass') loads this after shatter-obsidian-scene.js.
   Ported from ecosystem/prototypes/shatter/designs/1 (glass.js + particles.js + index.js); the
   timings and the look are the prototype's pb look, its colours now from CSS variables
   (--obsidian-* in css/havoc-shatter.css, --you, --them).
   Classic script: needs shatter-core.js and shatter-obsidian-scene.js first. Canvas 2D only. */
(function () {
  'use strict';

  var S = window.HAVOC_SHATTER;
  var SCENE = window.HAVOC_OBSIDIAN_SCENE;
  if (!S || !SCENE) { if (window.console) console.warn('[shatter obsidian] shatter-core.js and shatter-obsidian-scene.js must load first'); return; }
  if (S.get('obsidian')) return;
  const { createRun, cardIn, snapshot, isSlowDevice, range, clamp, cssVar, toRgb } = S.lib;
  const { buildWeb, createScene } = SCENE;

  /* ======== from designs/1/glass.js ======== */

  /* Design 1 glass: turns the screen snapshot into black volcanic glass and cuts it into shard
     sprites, packed in one atlas canvas (so a frame only does plain drawImage calls, no clipping).
     Every canvas is made through run.bag, so settle() frees it (set to 0 x 0). */

  const PAD = 3;                 // px round each shard in the atlas, so its bevel is not cut off
  const RIPPLE_GAP = 11;         // px between the faint conchoidal rings of the glass
  const GLOW_SIZE = 64;          // px, the soft dot every particle is drawn with

  /* the snapshot, made dark, glossy and colourless, with rings round the impact like obsidian */
  function obsidian(bag, shot, c, R, tint) {
    const { rect, dpr } = shot;
    const cv = bag.canvas(rect.width, rect.height, dpr);
    const g = cv.getContext('2d');
    g.drawImage(shot.canvas, 0, 0);
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#000';
    g.fillRect(0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#262225';
    g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr, 0, 0, dpr, -rect.left * dpr, -rect.top * dpr);
    const lx = c.x; const ly = c.y;
    g.globalCompositeOperation = 'screen';
    const warm = g.createRadialGradient(lx, ly, 0, lx, ly, R * 0.55);
    warm.addColorStop(0, 'rgba(' + tint + ', .30)');
    warm.addColorStop(0.4, 'rgba(' + tint + ', .07)');
    warm.addColorStop(1, 'rgba(' + tint + ', 0)');
    g.fillStyle = warm;
    g.fillRect(rect.left, rect.top, rect.width, rect.height);
    const sheen = g.createLinearGradient(rect.left, rect.top, rect.left + rect.width, rect.top + rect.height);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.34, 'rgba(255,255,255,.13)');
    sheen.addColorStop(0.42, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.7, 'rgba(255,255,255,.05)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(rect.left, rect.top, rect.width, rect.height);
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 1.1;
    for (let r = 16, n = 0; r < R * 0.7; r += RIPPLE_GAP + n * 0.6, n += 1) {
      g.strokeStyle = 'rgba(255, 222, 214, ' + (0.07 * (1 - r / (R * 0.7))).toFixed(3) + ')';
      g.beginPath();
      g.arc(lx, ly, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0);
    return cv;
  }

  function bbox(pts) {
    let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
    pts.forEach((p) => { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); });
    return { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + PAD * 2, h: y1 - y0 + PAD * 2 };
  }

  /* shelf packing: where each shard goes in the atlas (css px), and how big the atlas is */
  function pack(boxes, width) {
    let x = 0; let y = 0; let row = 0;
    const at = boxes.map((b) => {
      if (x + b.w > width) { x = 0; y += row + 1; row = 0; }
      const spot = { x, y };
      x += b.w + 1; row = Math.max(row, b.h);
      return spot;
    });
    return { at, height: y + row + 1 };
  }

  function tracePath(g, pts, dx, dy) {
    g.beginPath();
    pts.forEach((p, i) => { if (i) g.lineTo(p.x + dx, p.y + dy); else g.moveTo(p.x + dx, p.y + dy); });
    g.closePath();
  }

  /* every cell cut out of the glass into the atlas, with a thin bright bevel on its rim.
     Returns { atlas, dpr, shards: [{ cell, box, sx, sy, local }] } */
  function cutShards(bag, glass, shot, cells) {
    const { rect, dpr } = shot;
    const boxes = cells.map((cell) => bbox(cell.pts));
    const width = Math.max(rect.width * 1.4, ...boxes.map((b) => b.w + 2));
    const { at, height } = pack(boxes, width);
    const atlas = bag.canvas(width, height, dpr);
    const g = atlas.getContext('2d');
    const shards = cells.map((cell, i) => {
      const b = boxes[i]; const spot = at[i];
      const dx = spot.x - b.x; const dy = spot.y - b.y;     // viewport px -> atlas px
      g.save();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      tracePath(g, cell.pts, dx, dy);
      g.clip();
      g.drawImage(glass, rect.left + dx, rect.top + dy, rect.width, rect.height);
      g.lineJoin = 'round';
      g.lineWidth = 2.2;
      g.strokeStyle = 'rgba(255, 242, 236, .22)';
      g.stroke();
      g.restore();
      return {
        cell, box: b, sx: spot.x * dpr, sy: spot.y * dpr, sw: b.w * dpr, sh: b.h * dpr,
        local: cell.pts.map((p) => ({ x: p.x - cell.cx, y: p.y - cell.cy }))
      };
    });
    return { atlas, dpr, shards };
  }

  /* a soft round dot (white middle, coloured falloff) for sparks, dust and blooms */
  function glowDot(bag, rgb) {
    const cv = bag.canvas(GLOW_SIZE, GLOW_SIZE, 1);
    const g = cv.getContext('2d');
    const h = GLOW_SIZE / 2;
    const grad = g.createRadialGradient(h, h, 0, h, h, h);
    grad.addColorStop(0, 'rgba(255, 245, 240, 1)');
    grad.addColorStop(0.18, 'rgba(' + rgb + ', .9)');
    grad.addColorStop(0.5, 'rgba(' + rgb + ', .25)');
    grad.addColorStop(1, 'rgba(' + rgb + ', 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
    return cv;
  }

  /* ======== from designs/1/particles.js ======== */

  /* Design 1 particles: hot sparks at the punch, embers and glowing dust when the glass bursts,
     and a few big soft motes in front of the card. All seeded (the run's rng), all stepped by dt. */

  const TAU = Math.PI * 2;
  const STREAK_MS = 22;          // a fast spark is drawn as a line this many ms of travel long
  const ALPHA_STEPS = 4;         // streaks are batched into this many brightness steps per colour

  function createParticles(rnd, look, count) {
    const list = [];
    const motes = [];

    /* the punch: sparks spray out of the impact */
    function hit(c) {
      for (let i = 0; i < count.sparks; i += 1) {
        const a = rnd() * TAU; const v = range(rnd, 420, 1500);
        list.push({ x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: range(rnd, 260, 620), age: 0,
          size: range(rnd, 1, 2.2), drag: 4.2, grav: 900, kind: 'spark', col: rnd() < 0.5 ? 0 : 1, flick: rnd() * TAU });
      }
    }

    /* the burst: embers come off every crack, dust hangs in the air and settles */
    function burst(c, edges, R) {
      for (let i = 0; i < count.embers; i += 1) {
        const e = edges[Math.floor(rnd() * edges.length)];
        const p = e.pts[Math.floor(rnd() * e.pts.length)];
        const dx = p.x - c.x; const dy = p.y - c.y; const d = Math.hypot(dx, dy) || 1;
        const v = range(rnd, 160, 760) * (1.1 - Math.min(1, d / R) * 0.6);
        const a = Math.atan2(dy, dx) + (rnd() - 0.5) * 0.9;
        list.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + look.rise * 0.4,
          life: range(rnd, 650, 1350), age: 0, size: range(rnd, 1.2, 3.4), drag: 2.6, grav: look.emberGrav,
          kind: 'ember', col: rnd() < look.coldShare ? 2 : (rnd() < 0.3 ? 0 : 1), flick: rnd() * TAU });
      }
      for (let i = 0; i < count.dust; i += 1) {
        const a = rnd() * TAU; const d = Math.sqrt(rnd()) * R * 0.55;
        const v = range(rnd, 40, 220);
        list.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
          life: range(rnd, 1150, 1380), age: 0, size: range(rnd, 0.9, 2.2), drag: 3.2, grav: 46,
          kind: 'dust', col: 1, flick: rnd() * TAU });
      }
      for (let i = 0; i < count.motes; i += 1) {
        const a = rnd() * TAU; const d = range(rnd, 0.15, 0.6) * R;
        motes.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: Math.cos(a) * range(rnd, 20, 70),
          vy: Math.sin(a) * range(rnd, 20, 70) + 18, r: range(rnd, 14, 46), alpha: range(rnd, 0.06, 0.16), age: 0,
          life: range(rnd, 1000, 1300), col: rnd() < look.coldShare ? 2 : 1 });
      }
    }

    /* the card lands: the dust near it is blown outwards a little */
    function kick(x, y, power) {
      list.forEach((p) => {
        if (p.kind === 'spark') return;
        const dx = p.x - x; const dy = p.y - y; const d = Math.hypot(dx, dy) || 1;
        const f = power * clamp(1 - d / 420, 0, 1);
        p.vx += dx / d * f; p.vy += dy / d * f;
      });
    }

    function step(dt) {
      const s = dt / 1000;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const p = list[i];
        p.age += dt;
        if (p.age >= p.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
        const k = Math.exp(-p.drag * s);
        p.vx *= k; p.vy = p.vy * k + p.grav * s;
        p.x += p.vx * s; p.y += p.vy * s;
      }
      motes.forEach((m) => { m.age += dt; m.x += m.vx * s; m.y += m.vy * s; });
    }

    /* sparks and fast embers as streaks (batched by colour and brightness), the rest as soft dots */
    function draw(g, dots) {
      g.globalCompositeOperation = 'lighter';
      g.lineCap = 'round';
      const streaks = [];
      for (let i = 0; i < list.length; i += 1) {
        const p = list[i];
        const f = 1 - p.age / p.life;
        const fl = 0.75 + 0.25 * Math.sin(p.flick + p.age * 0.05);
        const alpha = clamp(Math.min(1, f * (p.kind === 'dust' ? 3 : 1.6)) * fl, 0, 1);
        const speed = Math.hypot(p.vx, p.vy);
        if (p.kind !== 'dust' && speed > 260) {
          const key = p.col * ALPHA_STEPS + Math.min(ALPHA_STEPS - 1, Math.floor(alpha * ALPHA_STEPS));
          (streaks[key] = streaks[key] || []).push(p, speed);
        }
        const r = p.size * 4;
        g.globalAlpha = alpha;
        g.drawImage(dots[p.col], p.x - r, p.y - r, r * 2, r * 2);
      }
      g.lineWidth = 1.7;
      streaks.forEach((group, key) => {
        if (!group) return;
        g.globalAlpha = ((key % ALPHA_STEPS) + 1) / ALPHA_STEPS;
        g.strokeStyle = look.streak[Math.floor(key / ALPHA_STEPS)];
        g.beginPath();
        for (let i = 0; i < group.length; i += 2) {
          const p = group[i]; const sp = group[i + 1]; const len = sp * STREAK_MS / 1000;
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx / sp * len, p.y - p.vy / sp * len);
        }
        g.stroke();
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    /* big soft out-of-focus motes, in front of the card */
    function drawMotes(g, dots, fade) {
      g.globalCompositeOperation = 'lighter';
      motes.forEach((m) => {
        const inF = clamp(m.age / 180, 0, 1); const outF = clamp(1 - (m.age - m.life + 400) / 400, 0, 1);
        g.globalAlpha = m.alpha * inF * outF * fade;
        g.drawImage(dots[m.col], m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
      });
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    return { hit, burst, kick, step, draw, drawMotes, get count() { return list.length; } };
  }

  /* ======== from designs/1/index.js ======== */

  /* Design 1: Obsidian punch.
     The screen turns to black volcanic glass at the punch: a dent with a spiderweb of radial and
     ring cracks, molten amber light bleeding through and pulsing, then the cells burst at you as
     thick 3D shards, with one 80 ms hit-stop, a sharp shake, and glowing dust while the card slams in.

     Timeline (real ms; the anim clock holds still during the hit-stop):
       0-150      charge: the screen is sucked in towards the punch, a pinpoint of light with a
                  lens streak, the edges go dark
       150        punch: a white-hot flash, a star of cracks shoots out ahead of the glass, the
                  middle dents in
       150-230    hit-stop (everything frozen on the impact frame)
       230-490    shake; the glass front runs out to the edges, cracks link up, a glint sweeps
                  the glass, two pulses of heat
       600        burst: the cells fly at the camera (inner first) with a shock ring, some outer
                  ones fall away
       900        the card slams in (stage cardIn), the dust is blown back and settles
       1840       settled
     Canvas 2D only (no WebGL needed). Reduced motion: the card fades in. */

  const meta = Object.freeze({ name: 'obsidian', budget: 2500, centered: false });

  const T = Object.freeze({
    HIT: 150,           // the punch lands (anim ms = real ms up to here)
    STOP: 80,           // hit-stop: real ms the frame is held
    SPREAD: 260,        // anim ms for the glass and cracks to reach the edges
    PULSE: 185,         // anim ms per heat pulse
    BURST: 520,         // anim ms when the shards go (real 600)
    CARD: 900,          // real ms the card starts
    END: 1840           // real ms it is settled (the card's slam ends at CARD + 880)
  });
  const MAX_PIXELS = 1.4e6;          // the fx canvas never has more device pixels than this
  const SHAKE_PX = 14;               // the punch shake on a 390 px wide phone
  const SHAKE_MS = 300;
  const KICK_MS = 170;
  const MOTE_DPR = 0.5;              // the soft motes in front of the card are drawn at half size

  /* the personal-best look (the prototype's pb look), read from the CSS variables at play time so a
     theme can change it: css/havoc-shatter.css, the glass section */
  const LOOK_VARS = Object.freeze({
    molten: ['--obsidian-molten-rgb', '255, 106, 40'],
    tint: ['--obsidian-tint-rgb', '255, 128, 72'],
    flash: ['--obsidian-flash-rgb', '255, 182, 160'],
    glint: ['--obsidian-glint-rgb', '255, 224, 214'],
    white: ['--obsidian-white-rgb', '255, 223, 210'],
    dust: ['--obsidian-dust-rgb', '255, 201, 180']
  });
  const EMBER_GRAVITY = 240;        // px/s2: the embers fall a little

  function lookFor(run) {
    const v = {};
    Object.keys(LOOK_VARS).forEach((k) => { v[k] = toRgb(cssVar(LOOK_VARS[k][0], LOOK_VARS[k][1])) || LOOK_VARS[k][1]; });
    return Object.freeze({
      molten: v.molten, tint: v.tint, flash: v.flash, glint: 'rgb(' + v.glint + ')', dust: v.dust,
      coldShare: 0, coldRim: 0, emberGrav: EMBER_GRAVITY, rise: 0,
      streak: ['rgb(' + v.white + ')', 'rgb(' + run.colors.youRgb + ')', 'rgb(' + run.colors.themRgb + ')']
    });
  }

  function canvasDpr(run) {
    return Math.max(1, Math.min(run.dpr, Math.sqrt(MAX_PIXELS / Math.max(1, run.vw * run.vh))));
  }

  /* the punch zoom (draw back, snap in, hold through the hit-stop) and the decaying shake */
  function shakeFrames(rnd, amp) {
    const total = T.HIT + T.STOP + SHAKE_MS;
    const frames = [{ transform: 'none', offset: 0, easing: 'cubic-bezier(.55, 0, .9, .4)' },
      { transform: 'scale(.968)', offset: (T.HIT - 1) / total },
      { transform: 'scale(1.05)', offset: T.HIT / total },
      { transform: 'scale(1.045)', offset: (T.HIT + T.STOP) / total }];
    const steps = 8;
    for (let i = 1; i <= steps; i += 1) {
      const f = Math.pow(1 - i / (steps + 1), 1.6);
      const a = rnd() * Math.PI * 2;
      const x = (Math.cos(a) * amp * f).toFixed(1); const y = (Math.sin(a) * amp * f).toFixed(1);
      const sc = (1 + 0.035 * f * f).toFixed(4);
      frames.push({ transform: 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + ((rnd() - 0.5) * 1.1 * f).toFixed(2) + 'deg) scale(' + sc + ')',
        offset: (T.HIT + T.STOP + SHAKE_MS * i / (steps + 1)) / total });
    }
    frames.push({ transform: 'none', offset: 1 });
    return { frames, total };
  }

  function kickFrames(rnd, amp) {
    const out = [{ transform: 'none' }];
    for (let i = 1; i <= 4; i += 1) {
      const f = 1 - i / 5; const a = rnd() * Math.PI * 2;
      out.push({ transform: 'translate3d(' + (Math.cos(a) * amp * f).toFixed(1) + 'px,' + (Math.sin(a) * amp * f).toFixed(1) + 'px,0)' });
    }
    out.push({ transform: 'none' });
    return out;
  }

  /* everything made before the run is on screen: glass, shards, canvases, particles */
  async function prepare(run, target) {
    const dpr = canvasDpr(run);
    const shot = await snapshot(run.target, { dpr, bag: run.bag });
    const slow = isSlowDevice();
    const web = buildWeb({ rect: shot.rect, impact: run.impact, seed: run.seed, slow });
    const look = lookFor(run);
    const glass = obsidian(run.bag, shot, web.c, web.R, look.tint);
    const atlas = cutShards(run.bag, glass, shot, web.cells);
    glass.width = 0; glass.height = 0;              // the atlas has it all now
    const dots = [glowDot(run.bag, look.dust), glowDot(run.bag, run.colors.youRgb), glowDot(run.bag, run.colors.themRgb)];
    const fxCanvas = run.bag.canvas(run.vw, run.vh, dpr);
    const topCanvas = run.bag.canvas(run.vw, run.vh, MOTE_DPR);
    const g = fxCanvas.getContext('2d');
    const gt = topCanvas.getContext('2d');
    if (!g || !gt) throw new Error('no 2D canvas');
    const scene = createScene({ g, bag: run.bag, dpr, web, shot, atlas, dots, look, T, vw: run.vw, vh: run.vh, slow });
    const count = slow ? { sparks: 40, embers: 60, dust: 30, motes: 6 } : { sparks: 80, embers: 130, dust: 60, motes: 12 };
    const parts = createParticles(run.rnd, look, count);
    return { web, scene, parts, dots, g, gt, fxCanvas, topCanvas, dpr };
  }

  async function play(target, opts = {}) {
    const run = createRun(target, opts, meta);
    if (run.reduced) return run.still();
    let k;
    try {
      k = await prepare(run, target);
    } catch (e) {
      console.warn('[shatter obsidian] could not build the break; showing the card', e);
      return run.still();
    }
    run.fx.appendChild(k.fxCanvas);
    run.top.appendChild(k.topCanvas);
    run.begin();

    const amp = SHAKE_PX * Math.min(1.4, Math.max(0.8, Math.min(run.vw, run.vh) / 390));
    const shake = shakeFrames(run.rnd, amp);
    run.bag.anim(run.fx, shake.frames, { duration: shake.total, fill: 'none' });
    run.bag.anim(run.fx, kickFrames(run.rnd, amp * 0.45), { duration: KICK_MS, delay: T.BURST + T.STOP, fill: 'none', easing: 'ease-out' });
    run.bag.anim(run.bg, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: T.HIT, easing: 'ease-out' });
    run.bag.anim(k.topCanvas, [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: T.END - T.BURST - T.STOP, delay: T.BURST + T.STOP });
    const cardEnd = cardIn(run, T.CARD);

    const cardBox = run.card.value.hidden ? run.card.title : run.card.value;
    const kickAt = T.CARD + 230;
    let lastA = 0; let hitDone = false; let burstDone = false; let kicked = false;
    const anim = (t) => (t < T.HIT ? t : (t < T.HIT + T.STOP ? T.HIT : t - T.STOP));
    const frame = (t) => {
      const a = anim(t);
      if (!hitDone && a >= T.HIT) { hitDone = true; k.parts.hit(k.web.c); k.parts.step(14); }
      if (!burstDone && a >= T.BURST) { burstDone = true; k.parts.burst(k.web.c, k.web.edges, k.web.R); }
      if (!kicked && t >= kickAt) {
        kicked = true;
        const r = cardBox.getBoundingClientRect();
        k.parts.kick(r.left + r.width / 2, r.top + r.height / 2, range(run.rnd, 260, 340));
      }
      k.parts.step(Math.max(0, Math.min(50, a - lastA)));
      lastA = a;
      k.scene.draw(t, a);
      k.parts.draw(k.g, k.dots);
      k.gt.setTransform(MOTE_DPR, 0, 0, MOTE_DPR, 0, 0);
      k.gt.clearRect(0, 0, run.vw, run.vh);
      k.parts.drawMotes(k.gt, k.dots, 1);
      return t < T.END;
    };
    frame(0);
    run.bag.loop((t) => frame(t));
    run.bag.timeout(() => run.settle(), Math.max(T.END, cardEnd + 60));
    return run.done;
  }

  S.register('obsidian', { play, budget: meta.budget, centered: meta.centered });
})();
