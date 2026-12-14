/* HAVOC scenes (ported from zz-havoc/concept-11/scenes.js). window.FL_SCENE(opts) returns the SVG,
   window.FL_DUST the dust settings; the drifting dust plays only on screen, with the tab
   visible, never with reduced motion, at most DUST.maxLive scenes at once.
   Floodlight scenes: the "photography" of this concept, drawn as SVG so the
   mockup needs no remote photos. One sodium floodlight, haze, a floor pool
   and gym props in silhouette with an amber rim. */
(function () {
  'use strict';

  /* Colours come from the colorway variables in style.css (a theme file overrides them, see
     themes/README.md): --scene-light for the lamp (amber by default), --them for the rival's
     cold scenes and --scene-hot for the white-hot core and the dust. They are written as
     var() in style attributes, so a scene follows the theme without being drawn again. */
  var AMBER = 'var(--scene-light)';
  var COLD = 'var(--them)';
  var HOT = 'var(--scene-hot)';
  var SILHOUETTE = '#060606';
  var uid = 0;
  /* Raised stage: y' = .68y + 18.24 puts the floor (232) at 176; x' = .68x + 62.4 keeps x 195 centred. */
  var RAISED = 'translate(62.4 18.24) scale(.68)';
  var RAISED_FLOOR = 176;

  function nextId(prefix) {
    uid += 1;
    return prefix + uid;
  }

  /* Deterministic pseudo random, so every render of a scene is identical. */
  function seeded(seed) {
    var s = seed;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  /* ---------- drifting dust in the beam ----------
     Each speck is <g class="fl-mote"> (slow rise + fade in/out, so the loop jump is never
     seen) around a <circle> (sideways sway + twinkle). All motion is CSS transform/opacity
     with per-speck custom properties, drawn once and seeded, so a scene is stable.
     Tuning: the DUST block below. Specks only move when the scene is on screen, wide enough,
     the tab is visible and motion is on (see watchDust at the end of this file). */
  var DUST = {
    count: 44,            /* specks per scene (30-60 is the budget) */
    riseMin: 14, riseMax: 40,        /* upward float per cycle, in scene units (stage is 390 x 260) */
    swayMin: 3, swayMax: 10,         /* sideways sway either way */
    driftMin: 8, driftMax: 20,       /* seconds for one rise cycle */
    swayTimeMin: 4, swayTimeMax: 9,  /* seconds for one sway */
    twinkleMin: 2.2, twinkleMax: 6,  /* seconds for one twinkle */
    minWidth: 140,        /* scenes drawn narrower than this (thumbnails) stay still */
    maxLive: 6            /* most scenes moving at once */
  };

  /* Half width of the outer beam at height y (the polygon goes from lx +-16 at the top to lx +-200 at 260). */
  function beamHalf(y) {
    return 16 + 184 * y / 260;
  }

  function between(rand, lo, hi) {
    return lo + rand() * (hi - lo);
  }

  function dust(rand, count, lx, tone) {
    var out = '<g class="fl-dust">';
    for (var i = 0; i < count; i += 1) {
      var y = 14 + rand() * 226;
      /* sum of three randoms: most specks near the beam's centre line, few at its edge */
      var t = (rand() + rand() + rand() - 1.5) / 1.5;
      var x = lx + t * beamHalf(y) * 1.05;
      var core = Math.max(0, 1 - Math.abs(t));
      var fade = 0.35 + 0.65 * Math.pow(core, 1.2);
      var depth = 1 - 0.4 * y / 260;
      var r = (0.5 + rand() * 1.1 + core * 0.4).toFixed(2);
      var o = ((0.14 + rand() * 0.5) * fade * depth).toFixed(2);
      var colour = core > 0.6 ? HOT : tone;
      var vars = '--fl-rise:' + (-between(rand, DUST.riseMin, DUST.riseMax)).toFixed(1) + 'px;' +
        '--fl-sway:' + ((rand() < 0.5 ? -1 : 1) * between(rand, DUST.swayMin, DUST.swayMax)).toFixed(1) + 'px;';
      var drift = between(rand, DUST.driftMin, DUST.driftMax);
      var sway = between(rand, DUST.swayTimeMin, DUST.swayTimeMax);
      var twinkle = between(rand, DUST.twinkleMin, DUST.twinkleMax);
      var times = '--fl-drift:' + drift.toFixed(1) + 's;--fl-drift-at:' + (-rand() * drift).toFixed(1) + 's;' +
        '--fl-sway-t:' + sway.toFixed(1) + 's;--fl-sway-at:' + (-rand() * sway).toFixed(1) + 's;' +
        '--fl-tw:' + twinkle.toFixed(1) + 's;--fl-tw-at:' + (-rand() * twinkle).toFixed(1) + 's';
      out += '<g class="fl-mote" style="' + vars + times + '"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r +
        '" style="fill:' + colour + '" opacity="' + o + '"/></g>';
    }
    return out + '</g>';
  }

  /* Gym props, drawn on a 390 x 260 stage with the floor at y 232. */
  var PROPS = {
    rack: function () {
      return '<rect x="118" y="38" width="12" height="194"/><rect x="262" y="38" width="12" height="194"/>' +
        '<rect x="112" y="34" width="168" height="10"/><rect x="98" y="226" width="44" height="8"/><rect x="250" y="226" width="44" height="8"/>' +
        '<rect x="130" y="112" width="8" height="10"/><rect x="254" y="112" width="8" height="10"/>' +
        '<rect x="30" y="104" width="330" height="6"/>' +
        '<rect x="52" y="66" width="16" height="82" rx="3"/><rect x="68" y="74" width="11" height="66" rx="2"/><rect x="79" y="98" width="8" height="18" rx="1"/>' +
        '<rect x="322" y="66" width="16" height="82" rx="3"/><rect x="311" y="74" width="11" height="66" rx="2"/><rect x="303" y="98" width="8" height="18" rx="1"/>';
    },
    floorbar: function () {
      return '<rect x="26" y="184" width="338" height="6"/>' +
        '<rect x="58" y="140" width="18" height="92" rx="4"/><rect x="76" y="150" width="12" height="72" rx="3"/><rect x="88" y="178" width="8" height="18" rx="1"/>' +
        '<rect x="314" y="140" width="18" height="92" rx="4"/><rect x="302" y="150" width="12" height="72" rx="3"/><rect x="294" y="178" width="8" height="18" rx="1"/>';
    },
    dumbbells: function () {
      var bells = '';
      [118, 195, 272].forEach(function (cx) {
        bells += '<rect x="' + (cx - 30) + '" y="140" width="14" height="30" rx="3"/><rect x="' + (cx - 16) + '" y="151" width="32" height="8"/><rect x="' + (cx + 16) + '" y="140" width="14" height="30" rx="3"/>';
      });
      return '<rect x="70" y="170" width="250" height="7"/><rect x="82" y="177" width="7" height="55"/><rect x="301" y="177" width="7" height="55"/>' +
        '<rect x="70" y="205" width="250" height="6"/>' + bells;
    },
    bench: function () {
      /* A flat bench with a towel over one end and a water bottle under it: rest. */
      return '<rect x="100" y="166" width="190" height="16" rx="4"/><rect x="128" y="182" width="9" height="50"/><rect x="252" y="182" width="9" height="50"/>' +
        '<rect x="110" y="226" width="44" height="7"/><rect x="236" y="226" width="44" height="7"/>' +
        '<path d="M232 164h42v34c0 4-3 6-7 6h-6v-28h-29z"/>' +
        '<rect x="190" y="208" width="14" height="24" rx="4"/><rect x="193" y="202" width="8" height="7" rx="1"/>' +
        '<rect x="56" y="196" width="34" height="36" rx="3"/>';
    },
    plates: function () {
      return '<rect x="191" y="92" width="8" height="140"/><rect x="150" y="226" width="90" height="8"/>' +
        '<rect x="142" y="208" width="106" height="16" rx="3"/><rect x="150" y="190" width="90" height="16" rx="3"/>' +
        '<rect x="158" y="174" width="74" height="14" rx="3"/><rect x="166" y="160" width="58" height="12" rx="3"/>' +
        '<rect x="40" y="150" width="20" height="82" rx="4"/><rect x="62" y="166" width="16" height="66" rx="4"/>';
    },
    kettlebells: function () {
      /* A low shelf of kettlebells and a hanging battle rope: no barbell. */
      var bells = '';
      [[70, 1], [128, 1.2], [196, 1.45], [270, 1.2], [326, 1]].forEach(function (k) {
        var cx = k[0];
        var r = 17 * k[1];
        var top = 208 - r * 2;
        bells += '<circle cx="' + cx + '" cy="' + (208 - r) + '" r="' + r.toFixed(1) + '"/>' +
          '<path d="M' + (cx - r * 0.6).toFixed(1) + ' ' + (top + r * 0.3).toFixed(1) + 'c0-' + (r * 0.9).toFixed(1) + ' ' + (r * 1.2).toFixed(1) + '-' + (r * 0.9).toFixed(1) + ' ' + (r * 1.2).toFixed(1) + ' 0" fill="none" stroke-width="' + (5 * k[1]).toFixed(1) + '"/>';
      });
      return '<rect x="30" y="208" width="330" height="8"/><rect x="44" y="216" width="8" height="18"/><rect x="338" y="216" width="8" height="18"/>' + bells;
    },
    pullup: function () {
      /* A power tower, front on: two uprights on splayed feet, a crossbar with a
         knurled grip zone and angled wide-grip ends, a back pad and dip arms. */
      var knurl = '';
      for (var kx = 166; kx <= 224; kx += 4) {
        knurl += 'M' + kx + ' 36.5v5';
      }
      return '<rect x="122" y="108" width="146" height="6"/><rect x="122" y="196" width="146" height="6"/>' +
        '<rect x="110" y="40" width="12" height="192"/><rect x="268" y="40" width="12" height="192"/>' +
        '<polygon points="110,182 110,194 90,226 76,226"/><polygon points="280,182 280,194 300,226 314,226"/>' +
        '<rect x="72" y="226" width="84" height="8" rx="2"/><rect x="234" y="226" width="84" height="8" rx="2"/>' +
        '<path d="M90 39L60 70M300 39L330 70" fill="none" stroke-width="11" stroke-linecap="round"/>' +
        '<path d="M90 39L60 70M300 39L330 70" fill="none" stroke="' + SILHOUETTE + '" stroke-width="8" stroke-linecap="round"/>' +
        '<rect x="84" y="34" width="222" height="10" rx="2"/>' +
        '<path d="' + knurl + '" fill="none" stroke-width="1" opacity=".7"/>' +
        '<rect x="177" y="86" width="36" height="84" rx="8"/>' +
        '<rect x="122" y="122" width="44" height="11" rx="4"/><rect x="224" y="122" width="44" height="11" rx="4"/>' +
        '<rect x="154" y="133" width="9" height="24" rx="3"/><rect x="227" y="133" width="9" height="24" rx="3"/>';
    },
    benchpress: function () {
      /* Push day, seen from the side: a long flat bench, a short upright at its head
         and the barbell end-on, so its plate reads as one big disc on the hooks. */
      return '<rect x="84" y="164" width="196" height="20" rx="6"/><rect x="100" y="184" width="168" height="6"/>' +
        '<rect x="104" y="190" width="10" height="42"/><rect x="250" y="190" width="10" height="42"/>' +
        '<rect x="90" y="226" width="38" height="7"/><rect x="236" y="226" width="38" height="7"/>' +
        '<rect x="300" y="104" width="10" height="128"/><rect x="282" y="226" width="48" height="7"/>' +
        '<circle cx="305" cy="118" r="40"/><circle cx="305" cy="118" r="8"/>' +
        '<rect x="34" y="214" width="10" height="18" rx="2"/><rect x="44" y="220" width="20" height="6"/><rect x="64" y="214" width="10" height="18" rx="2"/>';
    },
    curls: function () {
      /* Arms day, the preacher bench from the side: seat, angled arm pad and the
         J-hook post; the EZ bar sits on the hook, its zigzag facing us, with a
         pair of hex dumbbells on the floor. */
      var ez = 'M66 96H130L148 84L166 106L181 96H209L224 106L242 84L260 96H324';
      function hexBell(cx) {
        function head(x) {
          return '<polygon points="' + x + ',204 ' + (x + 11) + ',210.5 ' + (x + 11) + ',225.5 ' + x + ',232 ' + (x - 11) + ',225.5 ' + (x - 11) + ',210.5"/>';
        }
        return '<rect x="' + (cx - 12) + '" y="215" width="24" height="6" rx="2"/>' + head(cx - 21) + head(cx + 21);
      }
      return '<rect x="112" y="226" width="186" height="8" rx="2"/>' +
        '<rect x="136" y="188" width="10" height="38"/><rect x="226" y="166" width="10" height="60"/>' +
        '<rect x="136" y="204" width="100" height="7"/>' +
        '<rect x="104" y="176" width="78" height="14" rx="5"/>' +
        '<rect x="196" y="98" width="8" height="42"/><path d="M190 96v4h20v-4" fill="none" stroke-width="5" stroke-linejoin="round"/>' +
        '<polygon points="182,120 264,170 254.6,185.3 172.6,135.3" stroke-linejoin="round"/>' +
        '<path d="' + ez + '" fill="none" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<path d="' + ez + '" fill="none" stroke="' + SILHOUETTE + '" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>' +
        '<rect x="80" y="70" width="12" height="52" rx="3"/><rect x="92" y="78" width="8" height="36" rx="2"/><rect x="100" y="91" width="5" height="10" rx="1"/>' +
        '<rect x="298" y="70" width="12" height="52" rx="3"/><rect x="290" y="78" width="8" height="36" rx="2"/><rect x="285" y="91" width="5" height="10" rx="1"/>' +
        hexBell(64) + hexBell(326);
    },
    mat: function () {
      return '<rect x="60" y="214" width="270" height="10" rx="2"/>' +
        '<rect x="290" y="150" width="58" height="82" rx="3"/><rect x="290" y="146" width="58" height="8" rx="2"/>' +
        '<rect x="40" y="186" width="16" height="46" rx="3"/><rect x="58" y="192" width="14" height="40" rx="3"/>';
    }
  };

  /**
   * A gym scene under one floodlight.
   * opts: prop (key of PROPS), lx (light x on 0..390), tone ('amber' | 'cold'),
   *       seed (number), dim (0..1 extra darkness), low (a smaller lamp),
   *       raised (Home B hero: props at 68% with their floor at y 176, so each
   *       prop's base shows above the week row that covers the bottom band).
   */
  function scene(opts) {
    var o = opts || {};
    var prop = PROPS[o.prop] || PROPS.rack;
    var lx = typeof o.lx === 'number' ? o.lx : 195;
    var tone = o.tone === 'cold' ? COLD : AMBER;
    var beam = nextId('beam');
    var pool = nextId('pool');
    var rim = nextId('rim');
    var halo = nextId('halo');
    var floor = o.raised ? RAISED_FLOOR : 232;
    return '<svg class="scene-svg fl-has-dust" viewBox="0 0 390 260" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">' +
      '<defs>' +
      '<linearGradient id="' + beam + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:' + tone + ';stop-opacity:.42"/><stop offset=".75" style="stop-color:' + tone + ';stop-opacity:.06"/><stop offset="1" style="stop-color:' + tone + ';stop-opacity:0"/></linearGradient>' +
      '<radialGradient id="' + pool + '" cx=".5" cy=".5" r=".5"><stop offset="0" style="stop-color:' + tone + ';stop-opacity:.38"/><stop offset="1" style="stop-color:' + tone + ';stop-opacity:0"/></radialGradient>' +
      '<radialGradient id="' + halo + '" cx=".5" cy=".5" r=".5"><stop offset="0" style="stop-color:' + HOT + ';stop-opacity:.95"/><stop offset=".25" style="stop-color:' + tone + ';stop-opacity:.55"/><stop offset="1" style="stop-color:' + tone + ';stop-opacity:0"/></radialGradient>' +
      '<linearGradient id="' + rim + '" gradientUnits="userSpaceOnUse" x1="0" y1="30" x2="0" y2="236"><stop offset="0" style="stop-color:' + tone + ';stop-opacity:.95"/><stop offset=".55" style="stop-color:' + tone + ';stop-opacity:.35"/><stop offset="1" style="stop-color:' + tone + ';stop-opacity:0"/></linearGradient>' +
      '</defs>' +
      '<rect width="390" height="260" fill="#000"/>' +
      '<polygon points="' + (lx - 16) + ',0 ' + (lx + 16) + ',0 ' + (lx + 200) + ',260 ' + (lx - 200) + ',260" fill="url(#' + beam + ')"/>' +
      '<polygon points="' + (lx - 6) + ',0 ' + (lx + 6) + ',0 ' + (lx + 90) + ',260 ' + (lx - 90) + ',260" fill="url(#' + beam + ')" opacity=".6"/>' +
      '<ellipse cx="' + lx + '" cy="' + (floor + 4) + '" rx="210" ry="34" fill="url(#' + pool + ')"/>' +
      '<rect y="' + floor + '" width="390" height="' + (260 - floor) + '" fill="#000" opacity=".35"/>' +
      dust(seeded((o.seed || 7) * 31 + 5), DUST.count, lx, tone) +
      '<g fill="' + SILHOUETTE + '" stroke="url(#' + rim + ')" stroke-width="1.6"' + (o.raised ? ' transform="' + RAISED + '"' : '') + '>' + prop() + '</g>' +
      '<ellipse cx="' + lx + '" cy="-4" rx="' + (o.low ? 34 : 70) + '" ry="' + (o.low ? 12 : 26) + '" fill="url(#' + halo + ')"/>' +
      (o.dim ? '<rect width="390" height="260" fill="#000" opacity="' + o.dim + '"/>' : '') +
      '</svg>';
  }

  /* ---------- dust motion: CSS once, and a watcher that only lets visible scenes move ---------- */
  var DUST_CSS =
    '.fl-dust .fl-mote circle{transform-box:fill-box;transform-origin:center}' +
    '.scene-svg.fl-live .fl-mote{animation:fl-rise var(--fl-drift) linear var(--fl-drift-at) infinite}' +
    '.scene-svg.fl-live .fl-mote circle{animation:fl-sway var(--fl-sway-t) ease-in-out var(--fl-sway-at) infinite alternate,' +
      'fl-twinkle var(--fl-tw) ease-in-out var(--fl-tw-at) infinite alternate}' +
    '.scene-svg.fl-paused .fl-mote,.scene-svg.fl-paused .fl-mote circle,html.fl-tab-hidden .fl-mote,html.fl-tab-hidden .fl-mote circle{animation-play-state:paused}' +
    'html[data-motion="off"] .fl-mote,html[data-motion="off"] .fl-mote circle{animation:none!important}' +
    '@media (prefers-reduced-motion: reduce){.fl-mote,.fl-mote circle{animation:none!important}}' +
    '@keyframes fl-rise{0%{transform:translate(0,0);opacity:0}18%{opacity:1}82%{opacity:1}100%{transform:translate(0,var(--fl-rise));opacity:0}}' +
    '@keyframes fl-sway{from{transform:translateX(calc(var(--fl-sway) * -1))}to{transform:translateX(var(--fl-sway))}}' +
    '@keyframes fl-twinkle{from{fill-opacity:1}to{fill-opacity:.3}}';

  function motionOff() {
    if (document.documentElement.getAttribute('data-motion') === 'off') return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function watchDust() {
    if (!('IntersectionObserver' in window) || !('MutationObserver' in window)) return;
    if (motionOff()) return;
    var style = document.createElement('style');
    style.id = 'fl-dust-style';
    style.textContent = DUST_CSS;
    document.head.appendChild(style);

    var seen = new WeakSet();
    var live = new Set();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var svg = entry.target;
        var on = entry.isIntersecting && svg.isConnected && entry.boundingClientRect.width >= DUST.minWidth;
        if (on && (live.has(svg) || live.size < DUST.maxLive)) {
          live.add(svg);
          svg.classList.add('fl-live');
          svg.classList.remove('fl-paused');
          return;
        }
        live.delete(svg);
        svg.classList.add('fl-paused');
        if (!svg.isConnected) io.unobserve(svg);
      });
    }, { rootMargin: '40px' });

    function track(root) {
      if (!root || root.nodeType !== 1) return;
      var list = root.matches && root.matches('svg.fl-has-dust') ? [root] : root.querySelectorAll('svg.fl-has-dust');
      Array.prototype.forEach.call(list, function (svg) {
        if (seen.has(svg)) return;
        seen.add(svg);
        io.observe(svg);
      });
    }

    new MutationObserver(function (records) {
      records.forEach(function (rec) {
        Array.prototype.forEach.call(rec.addedNodes, track);
        Array.prototype.forEach.call(rec.removedNodes, function (node) {
          if (node.nodeType !== 1) return;
          live.forEach(function (svg) { if (!svg.isConnected) { live.delete(svg); io.unobserve(svg); } });
        });
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
    track(document.body);

    document.addEventListener('visibilitychange', function () {
      document.documentElement.classList.toggle('fl-tab-hidden', document.hidden);
    });
  }

  /* HavocScenes: the API pages use. paint(root) fills every [data-scene] element in root
     (data-scene = a prop name, data-tone="cold" for the rival, data-seed, data-lx, data-raised,
     data-dim). HavocUI.paintScenes does the same and is used when it is there, so there is one
     way of drawing; the fallback below only runs on a page without havoc-ui.js. */
  function attrs(el) {
    return {
      prop: el.getAttribute('data-scene'),
      tone: el.getAttribute('data-tone') === 'cold' ? 'cold' : 'amber',
      seed: Number(el.getAttribute('data-seed')) || 7,
      lx: el.hasAttribute('data-lx') ? Number(el.getAttribute('data-lx')) : undefined,
      raised: el.hasAttribute('data-raised'),
      dim: Number(el.getAttribute('data-dim')) || 0
    };
  }
  function paint(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (window.HavocUI && typeof window.HavocUI.paintScenes === 'function') {
      window.HavocUI.paintScenes(scope);
      return;
    }
    Array.prototype.forEach.call(scope.querySelectorAll('[data-scene]'), function (el) {
      try { el.innerHTML = scene(attrs(el)); } catch (e) { if (window.console) console.warn('HAVOC: scene not drawn', e); }
    });
  }

  window.FL_SCENE = scene;
  window.FL_DUST = DUST;
  window.HavocScenes = Object.freeze({
    scene: function (opts) { return scene(opts || {}); },
    paint: paint,
    props: Object.freeze(Object.keys(PROPS)),
    dust: DUST,
    still: motionOff
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchDust);
  else watchDust();
})();
