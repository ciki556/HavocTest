/* Ported from the Floodlight II mockup (zz-havoc/concept-11/motion/duel-bars.js) for HAVOC.
   Colours only from the CSS variables (themes later); no mock data; motion off with
   prefers-reduced-motion (HM.enabled()). */
/* duel-bars (Floodlight II): the duel score bars fill from 0 to the scores (you amber, rival
   blue) while the numbers count up. On an update, the bars slide from the old split to the new
   one, a "+N" chip pops beside every score that rose, and when the lead swaps the leading bar
   pulses, the leading number pops and the lead chip gets its new text.

   HM.play('duel-bars', scope, opts)
     scope  one of: the Home B ticker (.duel-ticker / .dt-score), the Home A card
            (.duel-card / .dc-score), the Duels poster (.poster, #duel-poster), or anything that
            holds one of them (a layer). null = document.
     opts   { you, them, fromYou, fromThem, lead, bars, ms, delay }
            you / them         end scores (default: the numbers already shown)
            fromYou / fromThem start scores. Leave both out to fill from 0 (first show).
                               Give them for an update (after a workout, the midweek swap).
            lead               new text for the poster's [data-lead] chip (optional)
            bars               poster only: add a pair of score bars under the numbers when the
                               poster has none (default true; false = shard and numbers only)
            ms                 fill and count time (default 600), delay before it (default 120)
   Motion off or reduced motion: end scores, split and lead text at once; no chips, no pulse.
   Returns a promise (never rejects) that resolves when the bars have settled. */
(function () {
  'use strict';
  var HM = window.HM;
  if (!HM) { if (window.console) console.warn('[duel-bars] motion-core.js must load first'); return; }

  var NAME = 'duel-bars';
  var FILL_MS = 600;
  var DELAY_MS = 120;
  var RIVAL_LAG_MS = 80;
  var PULSE_MS = 420;
  var NUM_POP_MS = 280;
  var CHIP_IN_MS = 280;
  var CHIP_HOLD_MS = 1400;
  var CHIP_OUT_MS = 240;
  var CHIP_GAP_PX = 8;
  var EASE_FILL = 'cubic-bezier(.25, 1, .5, 1)';      /* ease-out-quart */
  var EASE_SLIDE = 'cubic-bezier(.16, 1, .3, 1)';     /* ease-out-expo */
  var EASE_POP = 'cubic-bezier(.34, 1.56, .64, 1)';   /* spring, one overshoot */
  var ROW_SEL = '.dt-score, .dc-score';
  var runs = typeof WeakMap === 'function' ? new WeakMap() : null;

  function warn(msg) { if (window.console) console.warn('[duel-bars] ' + msg); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? Math.max(0, v) : fallback; }
  function parseScore(el) {
    var n = parseInt(String((el && el.textContent) || '').replace(/[^\d]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }
  function fmt(n) { return Math.round(n).toLocaleString('en-US'); }
  /* Same split as home.js splitBar: your share of the total, 50/50 at 0 v 0. */
  function share(you, them) { var t = you + them; return t > 0 ? Math.round((you / t) * 100) : 50; }
  function leader(you, them) { return you === them ? '' : (you > them ? 'you' : 'them'); }

  /* Same maths as FL_UI.splitVars (ui.js), used when ui.js is not on the page. */
  function splitVars(you, them) {
    if (window.FL_UI && typeof window.FL_UI.splitVars === 'function') return window.FL_UI.splitVars(you, them);
    var t = you + them;
    var s = t > 0 ? you / t : 0.5;
    var c = 50 + (s - 0.5) * 80;
    return '--split-top:' + (c + 7).toFixed(1) + '%;--split-mid:' + (c - 1).toFixed(1) + '%;--split-bot:' + (c - 8).toFixed(1) + '%';
  }
  function applySplit(poster, you, them) {
    splitVars(you, them).split(';').forEach(function (pair) {
      var kv = pair.split(':');
      if (kv.length === 2) poster.style.setProperty(kv[0].trim(), kv[1].trim());
    });
    var lead = leader(you, them);
    poster.classList.toggle('is-them-trailing', lead === 'you');
    poster.classList.toggle('is-you-trailing', lead === 'them');
  }

  /* ---------- finding the parts ---------- */
  function makePosterBars(poster) {
    var scores = poster.querySelector('.poster-scores');
    if (!scores) return null;
    var bars = document.createElement('span');
    bars.className = 'dc-bars m-duel-bars-poster';
    bars.setAttribute('aria-hidden', 'true');
    ['you', 'them'].forEach(function (side) {
      var bar = document.createElement('i');
      bar.className = side;
      bars.appendChild(bar);
    });
    scores.appendChild(bars);
    return bars;
  }

  function findParts(scope, opts) {
    var root = scope && scope.nodeType === 1 ? scope : document;
    var row = root.matches && root.matches(ROW_SEL) ? root : root.querySelector(ROW_SEL);
    if (row) {
      return {
        kind: 'row', host: row, lead: null, poster: null,
        you: row.querySelector('b.you'), them: row.querySelector('b.them'),
        bars: row.querySelector('.dc-bars')
      };
    }
    var poster = root.matches && root.matches('.poster') ? root : root.querySelector('.poster');
    if (!poster) return null;
    var bars = poster.querySelector('.dc-bars');
    if (!bars && opts.bars !== false) bars = makePosterBars(poster);
    var leadEl = poster.querySelector('[data-lead]') || (root !== document && root.querySelector('[data-lead]'));
    return {
      kind: 'poster', host: poster, poster: poster, lead: leadEl || null,
      you: poster.querySelector('[data-score="you"]'), them: poster.querySelector('[data-score="them"]'),
      bars: bars
    };
  }

  /* ---------- bars ---------- */
  function setGrow(p, you, them) {
    if (!p.bars) return;
    var s = share(you, them);
    var bY = p.bars.querySelector('.you');
    var bT = p.bars.querySelector('.them');
    if (bY) bY.style.flexGrow = String(s);
    if (bT) bT.style.flexGrow = String(100 - s);
  }

  function track(state, anim) { if (anim) state.anims.push(anim); return anim; }
  function animate(state, el, frames, o) {
    if (!el || typeof el.animate !== 'function') return null;
    try { return track(state, el.animate(frames, o)); } catch (e) { warn('animate failed: ' + (e && e.message)); return null; }
  }
  function done(anim) { return anim ? anim.finished.then(null, function () {}) : Promise.resolve(); }

  /* First show: both bars grow out from their own end toward the gap. */
  function fillBars(state, p, ms, delay) {
    if (!p.bars) return Promise.resolve();
    var bY = p.bars.querySelector('.you');
    var bT = p.bars.querySelector('.them');
    var a = animate(state, bY, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: ms, delay: delay, easing: EASE_FILL, fill: 'backwards' });
    var b = animate(state, bT, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: ms, delay: delay + RIVAL_LAG_MS, easing: EASE_FILL, fill: 'backwards' });
    return Promise.all([done(a), done(b)]);
  }

  /* Update: the split is set at once (flex-grow), then each bar is scaled back from its old
     width to the new one (FLIP), so only transform moves. */
  function slideBars(state, p, from, to, ms, delay) {
    if (!p.bars) return Promise.resolve();
    var bY = p.bars.querySelector('.you');
    var bT = p.bars.querySelector('.them');
    setGrow(p, from.you, from.them);
    var w0 = [bY ? bY.getBoundingClientRect().width : 0, bT ? bT.getBoundingClientRect().width : 0];
    setGrow(p, to.you, to.them);
    var w1 = [bY ? bY.getBoundingClientRect().width : 0, bT ? bT.getBoundingClientRect().width : 0];
    var o = { duration: ms, delay: delay, easing: EASE_SLIDE, fill: 'backwards' };
    var a = w1[0] > 0 ? animate(state, bY, [{ transform: 'scaleX(' + (w0[0] / w1[0]) + ')' }, { transform: 'scaleX(1)' }], o) : null;
    var b = w1[1] > 0 ? animate(state, bT, [{ transform: 'scaleX(' + (w0[1] / w1[1]) + ')' }, { transform: 'scaleX(1)' }], o) : null;
    return Promise.all([done(a), done(b)]);
  }

  /* ---------- chips and pulses ---------- */
  function clearChips(host) {
    Array.prototype.forEach.call(host.querySelectorAll('.m-duel-bars-chip'), function (c) {
      if (c.parentNode) c.parentNode.removeChild(c);
    });
  }

  /* Row (Home): the chip sits beside the number, over the bar's end. Poster: inside the
     "You" / "Jelena" label, so the big numbers never move. */
  function placeChip(p, side, text) {
    var numEl = p[side];
    if (!numEl) return null;
    var chip = document.createElement('span');
    chip.className = 'm-duel-bars-chip is-' + side;
    chip.setAttribute('aria-hidden', 'true');
    chip.textContent = text;
    if (p.kind === 'poster') {
      var who = numEl.parentNode && numEl.parentNode.querySelector('.who');
      if (!who) return null;
      chip.classList.add('is-inline');
      if (side === 'you') who.appendChild(chip); else who.insertBefore(chip, who.firstChild);
      return chip;
    }
    p.host.classList.add('m-duel-bars-host');
    p.host.appendChild(chip);
    var hostBox = p.host.getBoundingClientRect();
    var numBox = numEl.getBoundingClientRect();
    if (side === 'you') chip.style.left = (numBox.right - hostBox.left + CHIP_GAP_PX) + 'px';
    else chip.style.right = (hostBox.right - numBox.left + CHIP_GAP_PX) + 'px';
    return chip;
  }

  function popChip(state, p, side, gain, delay) {
    var chip = placeChip(p, side, '+' + fmt(gain));
    if (!chip) return;
    state.chips.push(chip);
    var inA = animate(state, chip, [
      { opacity: 0, transform: 'translate3d(0, 6px, 0) scale(.6)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
    ], { duration: CHIP_IN_MS, delay: delay, easing: EASE_POP, fill: 'backwards' });
    done(inA).then(function () { return wait(CHIP_HOLD_MS); }).then(function () {
      if (!state.live()) return null;
      return done(animate(state, chip, [
        { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        { opacity: 0, transform: 'translate3d(0, -8px, 0)' }
      ], { duration: CHIP_OUT_MS, easing: 'cubic-bezier(.5, 0, .75, 0)', fill: 'forwards' }));
    }).then(function () { if (chip.parentNode) chip.parentNode.removeChild(chip); });
  }

  function pulseLead(state, p, side) {
    var bar = p.bars && p.bars.querySelector('.' + side);
    if (bar) {
      bar.classList.remove('m-duel-bars-glow');
      void bar.offsetWidth; /* restart the glow keyframes */
      bar.classList.add('m-duel-bars-glow');
      setTimeout(function () { bar.classList.remove('m-duel-bars-glow'); }, PULSE_MS + 200);
      animate(state, bar, [
        { transform: 'scaleY(1)' }, { transform: 'scaleY(2.2)', offset: .35 }, { transform: 'scaleY(1)' }
      ], { duration: PULSE_MS, easing: EASE_FILL });
    }
    var numEl = p[side];
    if (numEl) {
      numEl.classList.add('m-duel-bars-num', 'is-' + side);
      animate(state, numEl, [
        { transform: 'scale(1)' }, { transform: 'scale(1.14)', offset: .4 }, { transform: 'scale(1)' }
      ], { duration: NUM_POP_MS, easing: EASE_FILL });
    }
    if (p.lead) {
      animate(state, p.lead, [
        { transform: 'scale(.9)', opacity: .4 }, { transform: 'scale(1.06)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }
      ], { duration: NUM_POP_MS + 60, easing: EASE_FILL });
    }
  }

  /* ---------- play ---------- */
  function endState(p, to, opts) {
    if (p.you) p.you.textContent = fmt(to.you);
    if (p.them) p.them.textContent = fmt(to.them);
    setGrow(p, to.you, to.them);
    if (p.poster) applySplit(p.poster, to.you, to.them);
    if (p.lead && typeof opts.lead === 'string') p.lead.textContent = opts.lead;
    if (p.bars) p.bars.classList.remove('m-duel-bars-moving');
  }

  function play(scope, opts) {
    var o = opts || {};
    var p = findParts(scope, o);
    if (!p || !p.you || !p.them) { warn('no duel score found'); return Promise.resolve(null); }

    /* A run still counting would show a half-way number: take its target instead. */
    var prev = runs && runs.get(p.host);
    var shown = prev && prev.to ? prev.to : { you: parseScore(p.you), them: parseScore(p.them) };
    var to = { you: num(o.you, shown.you), them: num(o.them, shown.them) };
    var update = typeof o.fromYou === 'number' || typeof o.fromThem === 'number';
    var from = update ? { you: num(o.fromYou, to.you), them: num(o.fromThem, to.them) } : { you: 0, them: 0 };
    var ms = Number(o.ms) > 0 ? Number(o.ms) : FILL_MS;
    var delay = Number(o.delay) >= 0 ? Number(o.delay) : DELAY_MS;

    /* A new run on the same part stops the old one where it stands. */
    if (prev) prev.stop();
    var token = { to: to };
    var state = {
      anims: [], chips: [],
      live: function () { return !runs || runs.get(p.host) === token; },
      stop: function () {
        state.anims.forEach(function (a) { try { a.cancel(); } catch (e) { /* already gone */ } });
        state.chips.forEach(function (c) { if (c.parentNode) c.parentNode.removeChild(c); });
      }
    };
    token.stop = state.stop;
    if (runs) runs.set(p.host, token);
    clearChips(p.host);
    if (p.bars) p.bars.classList.add('m-duel-bars');

    if (!HM.enabled()) { endState(p, to, o); token.to = null; return Promise.resolve(p.host); }

    var swapped = update && from.you + from.them > 0 && leader(to.you, to.them) !== '' &&
      leader(to.you, to.them) !== leader(from.you, from.them);

    if (p.bars) p.bars.classList.add('m-duel-bars-moving');
    if (p.poster) {
      applySplit(p.poster, from.you, from.them);
      void p.poster.offsetWidth; /* the shard starts from the old split, then its CSS transition runs */
    }
    var barsDone = update ? slideBars(state, p, from, to, ms, delay) : (setGrow(p, to.you, to.them), fillBars(state, p, ms, delay));
    p.you.textContent = fmt(from.you);
    p.them.textContent = fmt(from.them);

    return wait(delay).then(function () {
      if (!state.live()) return null;
      if (p.poster) applySplit(p.poster, to.you, to.them);
      HM.countUp(p.you, from.you, to.you, ms, fmt);
      HM.countUp(p.them, from.them, to.them, update ? ms : ms + RIVAL_LAG_MS, fmt);
      if (update && to.you > from.you) popChip(state, p, 'you', to.you - from.you, 0);
      if (update && to.them > from.them) popChip(state, p, 'them', to.them - from.them, RIVAL_LAG_MS);
      return barsDone;
    }).then(function () {
      if (!state.live()) return null;
      token.to = null; /* settled: the shown numbers are true again */
      if (p.bars) p.bars.classList.remove('m-duel-bars-moving');
      if (p.lead && typeof o.lead === 'string') p.lead.textContent = o.lead;
      if (swapped) pulseLead(state, p, leader(to.you, to.them));
      return p.host;
    });
  }

  /* ---------- demo page ---------- */
  var demoRun = 0;
  HM.register(NAME, {
    play: function (el, opts) {
      try { return play(el, opts); }
      catch (e) { warn('play failed: ' + (e && e.message)); return Promise.resolve(null); }
    },
    demo: function (root) {
      var doc = root || document;
      var run = ++demoRun;
      var again = function () { return run === demoRun; };
      HM.play(NAME, doc.querySelector('#db-ticker'), { you: 459, them: 384 });
      HM.play(NAME, doc.querySelector('#db-card'), { you: 459, them: 384 });
      /* Thursday to Friday on Home: Jelena led 224 v 127, Arms puts you ahead. */
      HM.play(NAME, doc.querySelector('#db-swap'), { you: 127, them: 224 })
        .then(function () { return again() && HM.enabled() ? wait(500) : null; })
        .then(function () {
          if (!again()) return null;
          return HM.play(NAME, doc.querySelector('#db-swap'), { fromYou: 127, fromThem: 224, you: 459, them: 224 });
        });
      /* The Duels poster's midweek swap: Jelena leads by 32, then you lead by 75. */
      var poster = doc.querySelector('#db-poster');
      var lead = poster && poster.querySelector('[data-lead]');
      if (lead) lead.textContent = 'Jelena leads by 32';
      HM.play(NAME, poster, { you: 352, them: 384 })
        .then(function () { return again() && HM.enabled() ? wait(600) : null; })
        .then(function () {
          if (!again()) return null;
          return HM.play(NAME, poster, { fromYou: 352, fromThem: 384, you: 459, them: 384, lead: 'You lead by 75' });
        });
    }
  });
})();
