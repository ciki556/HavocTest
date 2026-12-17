/* Design 6: Forge combo. Design 1's forge (the hammer strike, the cooling ingot, the white-hot
   LIFT) with design 5's combo forged into it: every set adds to a combo for the exercise (x1, x2,
   x3), the number is stamped beside the check like hot metal and glows hotter as the combo grows,
   the sparks grow with it, and a heated bar across the card fills one part per set. All sets
   done: FULL COMBO with a ring of sparks and a heat sweep over the card.
   tick.js (the strike and the stamp), meter.js (the heated bar), combo.js (the numbers, no DOM),
   rest.js (the ingot, landing as hot as the combo), end.js (LIFT), sparks.js (the canvas sparks).
   Every part goes through a bag; destroy() releases them all. */
import { playTick } from './tick.js';
import { startRest, tickRest, stopRest } from './rest.js';
import { playEnd } from './end.js';
import { releaseAll } from './bags.js';
import { createComboMeter } from './meter.js';

export const meta = Object.freeze({
  n: 6,
  name: 'Forge combo',
  idea: 'The forge strike with a combo: each set is stamped beside the check like hot metal (x1, x2, x3), hotter and with more sparks as the combo grows, and a heated bar across the card fills. The rest is the cooling ingot, the end flashes white-hot: lift.'
});

const CSS_URL = new URL('./forge-combo.css', import.meta.url).href;

const meter = createComboMeter();
let cssLink = null;
let lastHeat = 1;      // the heat of the last tick, for the rest that follows it

function useCss() {
  if (cssLink && cssLink.isConnected) return;
  cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = CSS_URL;
  document.head.appendChild(cssLink);
}

useCss();   // at load, so the first tick already has its styles

export default {
  tick(row, ctx = {}) {
    useCss();
    const played = playTick(row, ctx, meter);
    lastHeat = played.heat;
    return played.done;
  },
  restStart(bar, info = {}) {
    useCss();
    startRest(bar, info, lastHeat);
  },
  restTick(bar, info = {}) {
    tickRest(bar, info);
  },
  restEnd(bar, info = {}) {
    stopRest();
    return playEnd(bar, info);
  },
  destroy() {
    stopRest();
    releaseAll();
    meter.destroy();
    lastHeat = 1;
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
