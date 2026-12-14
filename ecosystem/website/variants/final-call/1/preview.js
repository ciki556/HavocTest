// Mounts the variant on its preview page. Not used by the real site.
import { mount } from './index.js';

const slot = document.getElementById('final-call');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
mount(slot, { reducedMotion, base: '../../..' });
