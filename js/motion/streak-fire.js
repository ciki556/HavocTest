/* streak-fire: the streak card catches fire when the streak is continued.
   Gray until today's workout is done; then today's circle sparks, flames run from it along the
   bottom edge and climb across the card, the card heats from gray to orange behind a burn front,
   22 rolls to 23, sparks rise, and the fire dies down to a soft orange glow (~2.3 s).

   Ported from zz-havoc/orange-mocks/motion/streak-fire.js for the app: the tick is the inline
   FL_ICON('check') (the app has no SVG sprite), there are no saver counts, and the CSS is in
   css/havoc-motion.css, every rule under .sf-card (brotein.css also styles .streak-top).
   The markup is drawn by BroteinStreak.cardHtml (js/streak.js).

   Markup (inside the card): the streak-top (.streak-flame [data-streak-flame], .streak-num >
   [data-streak-num], [data-sf-sub] with data-gray / data-lit texts) and the .chain (.c circles:
   .done tick, .rest dash, today [data-sf-today]; .c-d labels).
   Perfect week: [data-sf-perfect] (the .pw-band and .pw-tag) and the week's days ([data-pw] on
   its .c and .c-d) turn on with the lit state only when the card has data-sf-week-perfect (the
   week is perfect once today is done) and opts.perfect is not false; in play() they come in as
   the last beat. Screen readers: the .chain (role="img") takes its aria-label from data-aria-gray
   / data-aria-lit when they are set.

     StreakFire.gray(card, { num: 22 })          the morning state, at once
     StreakFire.lit(card, { num: 23, fade })     the settled orange state (fade: quick crossfade)
     StreakFire.play(card, { from, to, onNumber }) -> Promise   gray -> fire -> orange
     HM.play('streak-fire', card, { from, to, onNumber })      the same, through the motion core
     HM.play('streak-fire', card, { action: 'gray' | 'lit', num }) the still states
   Reduced motion (or HM's Motion off): play() only crossfades to the lit state.
   Canvas only (no images, no requests); the fire runs on transform-free 2D drawing and the
   card's layers move by opacity and a mask. */
(function () {
  'use strict';

  var IGNITE_MS = 280;          // the ember at today's circle, before the flames spread
  var BURN_MS = 1000;           // the burn front crosses the card
  var DIE_MS = 900;             // after the burn: flames die down (tongues shrink, then embers)
  var EMBER_MS = 300;           // the last part of the die-down: a low ember row along the bottom
  var FRONT_SOFT = 56;          // px of soft edge on the heat mask (matches streak-fire.css)
  var PAD_X = 14, PAD_TOP = 44, PAD_BOTTOM = 16;   // canvas reach beyond the card
  var FADE_ABOVE = 26;          // px above the card where flames are gone (keeps the heading readable)
  var MAX_PARTS = 900;
  var TAIL_MS = 350;            // the last embers fade out, so the whole run ends by ~2.5 s
  var FRONT_RATE = 10;          // front flames per frame (at 60 fps) on the burn edge
  var BUBBLE_SPARKS = 8;        // the burst when the flame bubble catches
  var PERFECT_AT = 0.5;         // the perfect week comes in this far into the die-down (the last beat)
  var PERFECT_SWEEP_MS = 520;   // the band's sweep from today (pw-sweep in streak-fire.css, ease-out cubic)
  var PERFECT_LEAD_MS = 60;     // a day starts turning this long before the band edge reaches it
  function check() { return window.FL_ICON ? window.FL_ICON('check') : ''; }
  var runs = typeof WeakMap === 'function' ? new WeakMap() : null;
  var sprites = null;

  function motionOn() {
    if (window.HM && typeof window.HM.enabled === 'function') return window.HM.enabled();
    try { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return true; }
  }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function easeInOut(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }

  /* ---------- sprites: soft round blobs per flame colour stage ---------- */
  var STAGES = [
    [255, 246, 214],   // white-hot core
    [255, 196, 92],    // yellow
    [255, 122, 48],    // orange (#ff7a30)
    [240, 70, 27],     // red-orange (#f0461b)
    [150, 30, 10]      // smoke-red
  ];
  function makeSprite(rgb, size) {
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    var col = rgb.join(',');
    grad.addColorStop(0, 'rgba(' + col + ',1)');
    grad.addColorStop(0.3, 'rgba(' + col + ',.45)');
    grad.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }
  /* a flame tongue: wide and bright at the base, narrowing to a transparent tip (1.2 : 4) */
  function makeTongue(rgb) {
    var w = 48, h = 160, pad = 6;
    var shape = document.createElement('canvas');
    shape.width = w; shape.height = h;
    var g = shape.getContext('2d');
    g.beginPath();
    g.moveTo(w / 2, 2);
    g.quadraticCurveTo(w * 0.86, h * 0.42, w * 0.9, h * 0.8);
    g.arc(w / 2, h * 0.8, w * 0.4, 0, Math.PI);
    g.quadraticCurveTo(w * 0.14, h * 0.42, w / 2, 2);
    g.closePath();
    g.save();
    g.scale(1, 5);
    var grad = g.createRadialGradient(w / 2, (h * 0.84) / 5, 0, w / 2, (h * 0.84) / 5, w / 2);
    var col = rgb.join(',');
    grad.addColorStop(0, 'rgba(' + col + ',1)');
    grad.addColorStop(0.45, 'rgba(' + col + ',.6)');
    grad.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = grad;
    g.restore();
    g.fill();
    // soften the edge so the tongue has no hard outline
    var out = document.createElement('canvas');
    out.width = w + pad * 2; out.height = h + pad * 2;
    var o = out.getContext('2d');
    o.filter = 'blur(3px)';
    o.drawImage(shape, pad, pad);
    return out;
  }
  function getSprites() {
    if (!sprites) sprites = {
      blob: STAGES.map(function (rgb) { return makeSprite(rgb, 64); }),
      tongue: STAGES.map(makeTongue)
    };
    return sprites;
  }
  /* tongue height along the bottom edge: a moving map, so a few tall tongues stand out with gaps */
  function tongueHeight(x, t) { return 0.6 + 0.4 * Math.sin(x * 0.045 + t * 0.004) * Math.sin(x * 0.11 - t * 0.007); }
  function cornerDist(b, box, ox, oy) {
    var l = b.left - box.left, tp = b.top - box.top, r = l + b.width, bt = tp + b.height;
    return Math.max(Math.hypot(l - ox, tp - oy), Math.hypot(r - ox, tp - oy), Math.hypot(l - ox, bt - oy), Math.hypot(r - ox, bt - oy));
  }

  /* ---------- the parts that change colour ---------- */
  function partsOf(card) {
    return Array.prototype.slice.call(card.querySelectorAll(
      '.streak-flame, .streak-num, [data-sf-sub], .chain .c, .chain .c-d'));
  }
  function todayOf(card) { return card.querySelector('[data-sf-today]'); }

  function ensureLayers(card) {
    card.classList.add('sf-card');
    if (card.querySelector(':scope > .sf-heat')) return;
    var heat = document.createElement('div');
    heat.className = 'sf-layer sf-heat';
    var glow = document.createElement('div');
    glow.className = 'sf-layer sf-glow';
    [heat, glow].forEach(function (n) { n.setAttribute('aria-hidden', 'true'); card.insertBefore(n, card.firstChild); });
    var today = todayOf(card);
    if (today && !today.hasAttribute('data-sf-ring')) today.setAttribute('data-sf-ring', today.innerHTML);
  }

  function setNum(card, n) {
    var num = card.querySelector('[data-streak-num]');
    if (num && n != null) num.textContent = String(n);
  }
  function setSub(card, lit) {
    var sub = card.querySelector('[data-sf-sub]');
    if (!sub) return;
    var text = sub.getAttribute(lit ? 'data-lit' : 'data-gray');
    if (text) sub.textContent = text;
  }
  function setToday(card, lit) {
    var today = todayOf(card);
    if (!today) return;
    today.classList.add('sf-today');
    today.classList.toggle('done', lit);
    today.innerHTML = lit ? check() : (today.getAttribute('data-sf-ring') || '');
  }
  function lightPart(part) { part.classList.add('sf-on'); }
  function isPerfect(card, opts) { return !(opts && opts.perfect === false) && card.hasAttribute('data-sf-week-perfect'); }
  function setChainLabel(card, lit) {
    var chain = card.querySelector('.chain');
    var label = chain && chain.getAttribute(lit ? 'data-aria-lit' : 'data-aria-gray');
    if (label) chain.setAttribute('aria-label', label);
  }

  /* ---------- perfect week ---------- */
  function perfectOf(card) { return Array.prototype.slice.call(card.querySelectorAll('[data-sf-perfect], .chain [data-pw]')); }
  // [data-pw-now] parts belong to a week that is perfect already (BroteinStreak.cardHtml): they stay lit
  function setPerfect(card, on) {
    perfectOf(card).forEach(function (el) {
      if (!on && el.hasAttribute('data-pw-now')) return;
      el.classList.toggle('pw-on', on);
      if (!on) { el.classList.remove('pw-in'); el.style.removeProperty('transition-delay'); }
    });
  }
  // the band sweeps in from today's side, each rest dash turns orange as the sweep passes it
  function perfectIn(card) {
    var band = card.querySelector('.pw-band');
    var bb = band && band.getBoundingClientRect();
    perfectOf(card).forEach(function (el) {
      if (el.hasAttribute('data-sf-perfect')) { el.classList.add('pw-in'); }
      else if (bb && bb.width) {
        var b = el.getBoundingClientRect();
        // when the ease-out sweep (1 - (1 - x)^3) reaches this day's centre
        var back = clamp((bb.right - (b.left + b.width / 2)) / bb.width, 0, 1);
        var at = (1 - Math.pow(1 - back, 1 / 3)) * PERFECT_SWEEP_MS;
        el.style.transitionDelay = Math.max(0, Math.round(at - PERFECT_LEAD_MS)) + 'ms';
      }
      el.classList.add('pw-on');
    });
  }

  function stopRun(card) {
    var run = runs && runs.get(card);
    if (!run) return;
    cancelAnimationFrame(run.raf);
    if (run.canvas && run.canvas.parentNode) run.canvas.parentNode.removeChild(run.canvas);
    runs.delete(card);
    run.resolve();
  }

  function gray(card, opts) {
    ensureLayers(card);
    stopRun(card);
    card.classList.remove('is-lit', 'is-burning', 'sf-fade');
    card.style.removeProperty('--sf-r');
    var glow = card.querySelector('.sf-glow');
    if (glow) glow.style.opacity = '';
    partsOf(card).forEach(function (p) { p.classList.remove('sf-on', 'sf-pop', 'sf-text-in'); });
    setPerfect(card, false);
    setChainLabel(card, false);
    setToday(card, false);
    setSub(card, false);
    setNum(card, opts && opts.num);
  }

  function lit(card, opts) {
    ensureLayers(card);
    stopRun(card);
    card.classList.toggle('sf-fade', !!(opts && opts.fade));
    card.classList.remove('is-burning');
    card.classList.add('is-lit');
    var glow = card.querySelector('.sf-glow');
    if (glow) glow.style.opacity = '';
    setToday(card, true);
    setSub(card, true);
    setNum(card, opts && opts.num);
    partsOf(card).forEach(lightPart);
    setPerfect(card, isPerfect(card, opts));
    setChainLabel(card, true);
  }

  /* ---------- the fire ---------- */
  function play(card, opts) {
    opts = opts || {};
    var from = opts.from, to = opts.to;
    gray(card, { num: from });
    if (!motionOn()) {
      void card.offsetWidth;   // so the crossfade starts from gray
      lit(card, { num: to, fade: true, perfect: opts.perfect });
      if (opts.onNumber) opts.onNumber(to);
      return Promise.resolve();
    }
    return new Promise(function (resolve) { burn(card, from, to, opts.onNumber, isPerfect(card, opts), resolve); });
  }

  function burn(card, from, to, onNumber, perfect, resolve) {
    var W = card.offsetWidth, H = card.offsetHeight;
    var cw = W + PAD_X * 2, ch = H + PAD_TOP + PAD_BOTTOM;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var canvas = document.createElement('canvas');
    canvas.className = 'sf-layer sf-fire';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
    card.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); lit(card, { num: to }); if (onNumber) onNumber(to); resolve(); return; }
    ctx.scale(dpr, dpr);
    var spr = getSprites();
    var glow = card.querySelector('.sf-glow');

    // origin: today's circle (the workout that keeps the streak lights the card)
    var box = card.getBoundingClientRect();
    var today = todayOf(card);
    var tb = today ? today.getBoundingClientRect() : { left: box.right - 30, top: box.bottom - 40, width: 26, height: 26 };
    var ox = tb.left - box.left + tb.width / 2, oy = tb.top - box.top + tb.height / 2;
    var rMax = Math.max(Math.hypot(ox, oy), Math.hypot(W - ox, oy), Math.hypot(ox, H - oy), Math.hypot(W - ox, H - oy)) + FRONT_SOFT;
    card.style.setProperty('--sf-ox', ox + 'px');
    card.style.setProperty('--sf-oy', oy + 'px');
    card.style.setProperty('--sf-r', '0px');

    // the parts light in the order the front reaches them, once the heat is fully opaque under
    // them (r - FRONT_SOFT): at the centre for text and small circles, at the farthest corner for
    // the wide saver tag, so it never turns into a dark box half on gray
    var parts = partsOf(card).map(function (p) {
      var b = p.getBoundingClientRect();
      var cx = b.left - box.left + b.width / 2, cy = b.top - box.top + b.height / 2;
      var wide = p.classList.contains('tag');
      return { el: p, d: wide ? cornerDist(b, box, ox, oy) : Math.hypot(cx - ox, cy - oy), cx: cx, cy: cy, on: false };
    });
    var numEl = card.querySelector('[data-streak-num]');
    var nb = numEl ? numEl.getBoundingClientRect() : box;
    var numD = Math.hypot(nb.left - box.left + nb.width / 2 - ox, nb.top - box.top + nb.height / 2 - oy);
    var rolled = false, subDone = false, perfectDone = false;

    card.classList.add('is-burning');
    var flames = [], sparks = [];
    var t0 = performance.now(), last = t0;
    var TOTAL = IGNITE_MS + BURN_MS + DIE_MS;
    var run = { raf: 0, canvas: canvas, resolve: resolve };
    if (runs) runs.set(card, run);

    // kind: 'tall' (a tongue on the bottom edge, scaled by reach), 'front' (on the burn edge),
    // 'lick' (low flames over the burned body), 'ember' (the last low glow along the bottom)
    function spawnFlame(x, y, power, kind, reach) {
      if (flames.length >= MAX_PARTS) return;
      var tall = kind === 'tall', ember = kind === 'ember', top = kind === 'top';
      var k = reach == null ? 1 : reach;
      var life = rand(0.42, 0.82) * (tall ? 1.15 : 0.9) * k;
      // near the top a flame lives shorter, so it barely licks over the card's edge
      life *= clamp((y + 20) / 70, 0.3, 1);
      if (ember) life = rand(0.25, 0.45);
      flames.push({ x: x, y: y, vx: rand(-14, 14) * (ember ? 0.3 : 1), vy: ember ? -rand(4, 14) : -rand(60, 130) * (tall ? 1.25 : 1) * k,
        age: 0, life: life, size: ember ? rand(4, 8) : rand(8, 17) * (tall ? 1.15 * (0.7 + 0.5 * k) : 1.1) * (0.6 + 0.4 * power),
        seed: rand(0, 6.28), power: power, tall: tall || top, ember: ember, front: kind === 'front' || top });
    }
    function spawnSpark(x, y, burst) {
      sparks.push({ x: x, y: y, px: x, py: y, vx: burst ? rand(-95, 95) : rand(-50, 50), vy: burst ? -rand(20, 120) : -rand(130, 280),
        age: 0, life: burst ? rand(0.4, 0.7) : rand(0.6, 1.25), size: rand(1, 2.1) });
    }

    function frame(now) {
      var t = now - t0;
      var dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      var burnP = clamp((t - IGNITE_MS) / BURN_MS, 0, 1);
      var r = easeInOut(burnP) * rMax;
      card.style.setProperty('--sf-r', r.toFixed(1) + 'px');
      // fire strength: ramps in after the ember, holds through the burn, then dies down
      var power = t < IGNITE_MS ? 0 : t < IGNITE_MS + 220 ? (t - IGNITE_MS) / 220 :
        t < IGNITE_MS + BURN_MS ? 1 : Math.max(0, 1 - (t - IGNITE_MS - BURN_MS) / DIE_MS);
      power = power * power * (3 - 2 * power);

      // today's circle catches first; then each part as the front passes it
      parts.forEach(function (p) {
        if (p.on) return;
        var reach = p.el === today ? (t > IGNITE_MS * 0.85 ? Infinity : -1) : r - FRONT_SOFT;
        if (p.d <= reach) {
          p.on = true;
          lightPart(p.el);
          if (p.el === today) { setToday(card, true); p.el.classList.add('sf-pop'); }
          if (p.el.classList.contains('streak-flame')) {
            p.el.classList.add('sf-pop');
            for (var b = 0; b < BUBBLE_SPARKS; b++) spawnSpark(p.cx + rand(-8, 8), p.cy + rand(-8, 8), true);
          }
          if (p.el.hasAttribute('data-sf-sub') && !subDone) {
            subDone = true; setSub(card, true);
            p.el.classList.remove('sf-text-in'); void p.el.offsetWidth; p.el.classList.add('sf-text-in');
          }
        }
      });
      if (!rolled && r - FRONT_SOFT >= numD) { rolled = true; roll(numEl, from, to); if (onNumber) onNumber(to); }
      if (perfect && !perfectDone && t >= IGNITE_MS + BURN_MS + DIE_MS * PERFECT_AT) { perfectDone = true; perfectIn(card); }

      // glow: swells with the fire, settles at the lit state's level
      if (glow) glow.style.opacity = String(clamp(burnP * 1.4, 0, 1) * (0.5 + 0.5 * power));

      // ---- emit ----
      if (t < IGNITE_MS) {
        if (Math.random() < 0.5) spawnSpark(ox + rand(-6, 6), oy + rand(-6, 6));
      } else if (power > 0.01) {
        // tongues along the bottom edge, as far as the fire has reached
        var reachX = Math.sqrt(Math.max(0, r * r - (H - oy) * (H - oy)));
        var x0 = Math.max(0, ox - reachX), x1 = Math.min(W, ox + reachX);
        var nBottom = (x1 - x0) * 0.5 * dt * 60 * power / 6;
        // dying down: tongues get shorter, not only fainter
        var shrink = t > IGNITE_MS + BURN_MS ? Math.max(0.3, power) : 1;
        for (var i = 0; i < nBottom; i++) {
          var bx = rand(x0, x1), hx = tongueHeight(bx, t);
          if (Math.random() > 0.35 + 0.65 * hx) continue;          // gaps between the tall tongues
          spawnFlame(bx, H - rand(0, 10), power, 'tall', hx * shrink);
        }
        // the burning front climbing over the card, right on the burn edge
        if (burnP < 1) {
          for (var k = 0; k < FRONT_RATE * dt * 60; k++) {
            var a = rand(Math.PI, 2 * Math.PI) + rand(-0.6, 0.6);
            var fr = r - rand(4, 24);
            var fx = ox + Math.cos(a) * fr, fy = oy + Math.sin(a) * fr;
            if (fx > 4 && fx < W - 4 && fy > 6 && fy < H) spawnFlame(fx, fy, power, 'front');
          }
        }
        // the top edge burns too: short tongues lick over it where the heat has arrived
        if (burnP > 0.4) {
          for (var q = 0; q < 2 * dt * 60 * power; q++) {
            var tx = rand(6, W - 6), ty = rand(0, 8);
            if (Math.hypot(tx - ox, ty - oy) < r - FRONT_SOFT) spawnFlame(tx, ty, power, 'top');
          }
        }
        // after the front: low flames licking over the whole lit body
        if (burnP > 0.55) {
          for (var m = 0; m < 2 * dt * 60 * power; m++) spawnFlame(rand(6, W - 6), rand(H * 0.45, H), power * 0.7, 'lick');
        }
        if (power > 0.25 && Math.random() < 0.9 * power) spawnSpark(rand(x0, x1), H - rand(0, 30));
        if (power > 0.25 && Math.random() < 0.5 * power) spawnSpark(rand(0, W), rand(H * 0.3, H));
      }
      // the fire settles into a low ember row before the lit glow takes over
      if (t > TOTAL - EMBER_MS && t < TOTAL) {
        for (var em = 0; em < 3 * dt * 60; em++) spawnFlame(rand(4, W - 4), H - rand(0, 4), 0.6, 'ember');
      }

      // ---- draw ----
      ctx.clearRect(0, 0, cw, ch);
      var tail = t > TOTAL ? clamp(1 - (t - TOTAL) / TAIL_MS, 0, 1) : 1;
      ctx.globalCompositeOperation = 'lighter';
      if (t < IGNITE_MS + 260) {
        // the ember at today's circle
        var e = clamp(t / IGNITE_MS, 0, 1);
        var er = 6 + 26 * e;
        var flick = 0.8 + 0.2 * Math.sin(t * 0.06);
        ctx.globalAlpha = (t < IGNITE_MS ? e : 1 - (t - IGNITE_MS) / 260) * flick;
        ctx.drawImage(spr.blob[2], PAD_X + ox - er * 1.6, PAD_TOP + oy - er * 1.6, er * 3.2, er * 3.2);
        ctx.drawImage(spr.blob[0], PAD_X + ox - er * 0.6, PAD_TOP + oy - er * 0.6, er * 1.2, er * 1.2);
      }
      flames = flames.filter(function (f) {
        f.age += dt;
        var p = f.age / f.life;
        if (p >= 1) return false;
        f.vy -= 70 * dt;                                        // buoyancy
        f.x += (f.vx + Math.sin(f.age * 10 + f.seed) * 22) * dt;  // sway
        f.y += f.vy * dt;
        var cy = PAD_TOP + f.y;
        var s = f.size * (1 - p * 0.55);
        // judge the fade on the top of what is drawn: a tongue reaches ~3 sizes above its base
        var fadeTop = clamp((cy - (f.tall ? s * 3 : s) - (PAD_TOP - FADE_ABOVE)) / 24, 0, 1);
        if (fadeTop <= 0) return false;
        // white core only at birth and dimmer, so the band runs yellow -> orange -> red, not white
        var stage = f.ember ? (p < 0.5 ? 3 : 4) : p < 0.04 ? 0 : p < 0.26 ? 1 : p < 0.55 ? 2 : p < 0.8 ? 3 : 4;
        if (f.tall && stage > 3) stage = 3;                     // no smoke-dark tongues over the page
        var alpha = (p < 0.08 ? p / 0.08 : 1) * Math.pow(1 - p, 1.1) * fadeTop * (0.55 + 0.45 * f.power) *
          (f.front ? 1.8 : f.tall ? 1.6 : f.ember ? 1.6 : 1.35) * (stage === 0 ? 0.6 : 1);
        ctx.globalAlpha = clamp(alpha * 0.5 * tail, 0, 1);
        if (f.tall) ctx.drawImage(spr.tongue[stage], PAD_X + f.x - s * 0.6, cy - s * 3.7, s * 1.2, s * 4);
        else ctx.drawImage(spr.blob[stage], PAD_X + f.x - s * 0.75, cy - s * 1.9, s * 1.5, s * 3.4);
        return true;
      });
      sparks = sparks.filter(function (s) {
        s.age += dt;
        var p = s.age / s.life;
        if (p >= 1) return false;
        s.px = s.x; s.py = s.y;
        s.vx += Math.sin(s.age * 7) * 30 * dt;
        s.vy += 60 * dt;                                       // they slow as they cool
        s.x += s.vx * dt; s.y += s.vy * dt;
        var sTop = clamp((PAD_TOP + s.y - (PAD_TOP - FADE_ABOVE)) / 24, 0, 1);   // gone before the heading
        var a = (1 - p) * (0.6 + 0.4 * Math.sin(s.age * 40)) * sTop;
        ctx.globalAlpha = clamp(a * tail, 0, 1);
        ctx.strokeStyle = p < 0.4 ? 'rgb(255,236,190)' : 'rgb(255,150,70)';
        ctx.lineWidth = s.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(PAD_X + s.px, PAD_TOP + s.py);
        ctx.lineTo(PAD_X + s.x - s.vx * 0.02, PAD_TOP + s.y - s.vy * 0.02);
        ctx.stroke();
        return true;
      });
      ctx.globalAlpha = 1;

      if (t < TOTAL || (t < TOTAL + TAIL_MS && (flames.length || sparks.length))) { run.raf = requestAnimationFrame(frame); return; }
      finish();
    }

    function finish() {
      if (runs) runs.delete(card);
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      card.classList.remove('is-burning');
      card.classList.add('is-lit');
      card.style.removeProperty('--sf-r');
      if (glow) glow.style.opacity = '';
      if (!rolled && onNumber) onNumber(to);
      lit(card, { num: to, perfect: perfect });
      resolve();
    }

    run.raf = requestAnimationFrame(frame);
  }

  function roll(num, from, to) {
    if (!num) return;
    num.innerHTML = '';
    var wrap = document.createElement('span');
    wrap.className = 'sf-roll';
    var oldN = document.createElement('span');
    oldN.className = 'sf-old';
    oldN.setAttribute('aria-hidden', 'true');
    oldN.textContent = String(from);
    var newN = document.createElement('span');
    newN.className = 'sf-new';
    newN.textContent = String(to);
    wrap.appendChild(oldN);
    wrap.appendChild(newN);
    num.appendChild(wrap);
  }

  window.StreakFire = { gray: gray, lit: lit, play: play };
  if (window.HM && typeof window.HM.register === 'function') {
    window.HM.register('streak-fire', {
      play: function (card, opts) {
        var o = opts || {};
        if (!card || !card.querySelector) return Promise.resolve(null);
        if (o.action === 'gray') { gray(card, o); return Promise.resolve(card); }
        if (o.action === 'lit') { lit(card, o); return Promise.resolve(card); }
        return play(card, o);
      }
    });
  }
})();
