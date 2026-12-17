/* Design 5 (Combo meter): its looks. Every class is .m5-*. The text goes in as one <style> on
   first use (so the first tick is never unstyled) and leaves on destroy(). Movement is all WAAPI
   in the other files; this holds the parts and their resting looks (transform and opacity only
   ever move). Colours come from the page tokens (--you, --you-hot, --you-ink, --them). */
const CSS = `
/* ---------- the tick: hit flash, sparks, wave, the number pop ---------- */
.wo-tick.m5-host { position: relative; isolation: isolate; }
.wo-tick.m5-host > .ic { position: relative; z-index: 2; }
.m5-flash, .m5-spark, .m5-wave, .m5-pop, .m5-wash, .m5-ring, .m5-sheen, .m5-word, .m5-bar-flash, .m5-sweep {
  position: absolute; pointer-events: none; will-change: transform, opacity;
}
.m5-flash { inset: 0; z-index: 1; border-radius: 50%; background: var(--you-glint, #FFF1D6); opacity: 0; }
.m5-spark {
  left: 50%; top: 50%; z-index: 0; width: 3px; height: 12px; margin: -6px 0 0 -1.5px; border-radius: 2px;
  background: var(--you-hot); box-shadow: 0 0 6px rgba(var(--you-rgb), .9); opacity: 0;
}
.m5-spark.is-big { width: 4px; height: 16px; margin: -8px 0 0 -2px; }
.m5-wave {
  left: -24px; top: -24px; width: 48px; height: 48px; z-index: 0; border-radius: 50%; opacity: 0;
  box-shadow: 0 0 0 2px var(--you-hot), 0 0 18px rgba(var(--you-rgb), .8);
}
.m5-pop {
  left: 50%; top: 50%; z-index: 3; display: grid; justify-items: center; white-space: nowrap; opacity: 0;
  font: 400 30px/1 var(--display); letter-spacing: .01em; color: var(--you);
  text-shadow: 0 0 16px rgba(var(--you-rgb), .65), 0 2px 0 rgba(0, 0, 0, .9);
}
.m5-pop.is-2 { font-size: 36px; }
.m5-pop.is-3 { font-size: 42px; }
.m5-pop.is-4 { font-size: 46px; }
.m5-pop small {
  display: block; margin-top: 4px; padding: 4px 7px 3px; border-radius: 5px; background: rgba(0, 0, 0, .82);
  font: 800 11px/1 var(--body); letter-spacing: .16em; color: var(--you-hot); text-shadow: none;
  box-shadow: 0 0 0 1px rgba(var(--you-rgb), .45);
}

/* ---------- the row: a charge wash under the content, the point the sparks fly from ---------- */
.wo-set.m5-row { isolation: isolate; }
.m5-anchor { position: absolute; right: 30px; top: 50%; width: 0; height: 0; z-index: 3; pointer-events: none; }
.m5-anchor.is-free { right: auto; left: 0; top: 0; }
.m5-layer { position: absolute; inset: 0; z-index: 58; overflow: hidden; pointer-events: none; contain: strict; }
.m5-wash {
  inset: 0; z-index: -1; opacity: 0;
  background: linear-gradient(90deg, rgba(var(--you-rgb), 0), rgba(var(--you-rgb), .16) 55%, rgba(var(--you-rgb), .34));
}

/* ---------- the combo meter across the card (on the set header line) ---------- */
.wo-sets.m5-sets { position: relative; }
.m5-meter { position: absolute; left: 0; right: 0; top: 0; height: 24px; pointer-events: none; z-index: 1; }
.m5-track {
  position: absolute; left: 8px; right: 64px; bottom: 3px; height: 4px; overflow: hidden; border-radius: 2px;
  background: rgba(243, 241, 236, .1);
}
.m5-fill {
  position: absolute; inset: 0; transform-origin: 0 50%; transform: scaleX(0);
  background: linear-gradient(90deg, var(--you-deep, #8A5A17), var(--you) 70%, var(--you-hot));
}
.m5-head {
  position: absolute; inset: 0; opacity: 0; transform: translateX(-100%);
  background: linear-gradient(90deg, rgba(255, 241, 214, 0) calc(100% - 40px), rgba(255, 241, 214, 1) calc(100% - 2px), rgba(255, 241, 214, 0) 100%);
}
.m5-notch { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: #000; }
.m5-label {
  position: absolute; right: 8px; bottom: 0; display: flex; align-items: baseline; gap: 6px;
  font: 400 20px/20px var(--display); letter-spacing: .02em; color: var(--you); transform-origin: 100% 60%;
  text-shadow: 0 0 12px rgba(var(--you-rgb), .55); font-variant-numeric: tabular-nums;
}
.m5-label small { font: 800 10px/1 var(--body); letter-spacing: .16em; color: var(--you-hot); }
.m5-sweep {
  top: 24px; left: 0; bottom: 0; width: 45%; z-index: 2; opacity: 0;
  background: linear-gradient(100deg, rgba(255, 241, 214, 0), rgba(255, 241, 214, .16) 45%, rgba(var(--you-rgb), .22) 55%, rgba(255, 241, 214, 0));
}
.m5-clip { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 2; }

/* ---------- the rest: a cooldown ring before "Rest" ---------- */
.wo-bar .wo-bar-txt > .rest-label.m5-label-row { display: flex; align-items: center; gap: 8px; overflow: visible; }
.m5-cool { width: 32px; height: 32px; margin: -8px 0 -4px; flex: none; display: block; overflow: visible; }
.m5-cool circle { fill: none; stroke-width: 3; }
.m5-cool .m5-cool-track { stroke: color-mix(in srgb, var(--you-ink) 20%, transparent); }
.m5-cool .m5-cool-charge { stroke: var(--you-ink); stroke-linecap: round; }
.m5-cool .m5-cool-core { fill: color-mix(in srgb, var(--you-ink) 12%, transparent); stroke: none; }
.m5-cool path { fill: var(--you-ink); }

/* ---------- rest over: the "ready" flash on the bar ---------- */
/* under the bar's text and button (they stay readable through the fade), over its background */
.wo-bar.m5-bar-host { isolation: isolate; }
.m5-bar-flash { inset: 0; z-index: -1; background: var(--you); opacity: 0; }
.wo-bar-btn.m5-ready { position: relative; overflow: hidden; isolation: isolate; }
.m5-sheen {
  top: -10%; bottom: -10%; left: 0; width: 45%; z-index: 1; opacity: 0;
  background: linear-gradient(100deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, .85) 50%, rgba(255, 255, 255, 0));
}
.m5-ring { z-index: 4; border-radius: 14px; opacity: 0; box-shadow: 0 0 0 2px var(--you-hot), 0 0 22px rgba(var(--you-rgb), .9); }
.m5-ring.is-round { inset: 0; border-radius: 50%; z-index: 0; }
.m5-word {
  z-index: 5; bottom: 100%; margin-bottom: 10px; opacity: 0; white-space: nowrap;
  font: 400 22px/1 var(--display); letter-spacing: .12em; color: var(--you);
  text-shadow: 0 0 16px rgba(var(--you-rgb), .8), 0 2px 0 #000;
}

/* Motion off: nothing that only moves ever shows. */
html[data-motion="off"] :is(.m5-flash, .m5-spark, .m5-wave, .m5-pop, .m5-wash, .m5-ring, .m5-sheen, .m5-word, .m5-bar-flash, .m5-sweep, .m5-head) { display: none; }
@media (prefers-reduced-motion: reduce) {
  :is(.m5-flash, .m5-spark, .m5-wave, .m5-pop, .m5-wash, .m5-ring, .m5-sheen, .m5-word, .m5-bar-flash, .m5-sweep, .m5-head) { display: none; }
}
`;

let styleEl = null;

export function useStyle() {
  if (styleEl && styleEl.isConnected) return;
  styleEl = document.createElement('style');
  styleEl.dataset.design = '5';
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);
}

export function dropStyle() {
  if (styleEl) styleEl.remove();
  styleEl = null;
}
