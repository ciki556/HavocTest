// Preview only: mounts the block the way the site's assembler will.
import { mount } from './index.js';

const still = new URLSearchParams(window.location.search).has('still');
const reducedMotion = still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
mount(document.getElementById('lb1Slot'), { reducedMotion, base: '../../..' });
