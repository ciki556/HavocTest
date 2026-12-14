/* HAVOC Stat Builder screens: the optional trial timers (window.HavocSBTimer).
 * A timer only fills the number in. The score never depends on whether it ran.
 *
 *   const t = HavocSBTimer.create({ mode: 'stopwatch' | 'countdown', seconds, stopAt, beepEvery,
 *                                   silent, onTick(shownSeconds), onEnd(elapsedSeconds) })
 *   t.start()  t.stop() -> elapsed whole seconds  t.running()
 *
 * Beeps use Web Audio, started from the tap that starts the timer. On a muted iPhone they stay
 * silent, as the brief asks. */
(function (root) {
  'use strict';

  const TICK_MS = 100;
  const BEEP_HZ = 880;
  const END_HZ = 1320;
  const BEEP_S = 0.12;
  let audio = null;

  function audioContext() {
    if (audio) return audio;
    const Ctx = root.AudioContext || root.webkitAudioContext;
    if (!Ctx) return null;
    try { audio = new Ctx(); } catch (err) { audio = null; }
    return audio;
  }

  function beep(hz, at) {
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
    const start = ctx.currentTime + (at || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = hz || BEEP_HZ;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + BEEP_S);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + BEEP_S + 0.02);
  }

  function endBeep() { beep(END_HZ, 0); beep(END_HZ, 0.22); }

  function create(opts) {
    const o = opts || {};
    let t0 = 0;
    let handle = null;
    let lastWhole = -1;

    function elapsed() { return handle ? (performance.now() - t0) / 1000 : 0; }

    function tick() {
      const e = elapsed();
      const whole = Math.floor(e);
      if (whole !== lastWhole) {
        lastWhole = whole;
        if (!o.silent && o.beepEvery && whole > 0 && whole % o.beepEvery === 0 && whole !== o.stopAt) beep(BEEP_HZ, 0);
      }
      if (o.mode === 'countdown') {
        const left = Math.max(0, Math.ceil(o.seconds - e));
        if (o.onTick) o.onTick(left);
        if (e >= o.seconds) finish(o.seconds);
        return;
      }
      if (o.onTick) o.onTick(whole);
      if (o.stopAt && e >= o.stopAt) finish(o.stopAt);
    }

    function finish(value) {
      clearInterval(handle);
      handle = null;
      if (!o.silent) endBeep();
      if (o.onEnd) o.onEnd(value);
    }

    return {
      start: function () {
        if (handle) return;
        if (!o.silent) audioContext();
        t0 = performance.now();
        lastWhole = -1;
        handle = setInterval(tick, TICK_MS);
        tick();
      },
      stop: function () {
        if (!handle) return 0;
        const e = Math.floor(elapsed());
        clearInterval(handle);
        handle = null;
        return e;
      },
      // Leaves without a sound (the screen changed).
      cancel: function () { if (handle) clearInterval(handle); handle = null; },
      running: function () { return handle !== null; }
    };
  }

  function clock(seconds) {
    const s = Math.max(0, Math.round(seconds));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  root.HavocSBTimer = Object.freeze({ create: create, clock: clock, beep: beep });
})(window);
