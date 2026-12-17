/* Design 1: Forge strike. The tick is a hammer strike on hot metal (tick.js), the rest bar is an
   ingot that cools as the time drains (rest.js), and the end of the rest flashes white-hot with a
   ring of sparks: lift (end.js). Sparks are one small Canvas 2D each (sparks.js); everything else
   is DOM moved with Web Animations, transform and opacity only. Every part goes through a bag
   (bags.js), and destroy() releases them all. */
import { haptic } from '../../stage/lib.js';
import { playTick } from './tick.js';
import { startRest, tickRest, stopRest } from './rest.js';
import { playEnd } from './end.js';
import { releaseAll } from './bags.js';

export const meta = Object.freeze({
  n: 1,
  name: 'Forge strike',
  idea: 'The tick is a hammer strike: the check stamps in white-hot with a few sparks and heat runs along the row. The rest bar is a glowing ingot that cools as the time drains. When the rest is up it flashes white-hot with a ring of sparks: lift.'
});

const CSS_URL = new URL('./forge-strike.css', import.meta.url).href;
const TICK_BUZZ = 12;
const LAST_BUZZ = Object.freeze([14, 40, 22]);

let cssLink = null;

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
    haptic(ctx.last ? LAST_BUZZ.slice() : TICK_BUZZ);
    return playTick(row, ctx);
  },
  restStart(bar, info = {}) {
    useCss();
    startRest(bar, info);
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
    if (cssLink) cssLink.remove();
    cssLink = null;
  }
};
