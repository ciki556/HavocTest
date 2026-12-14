// Mounts the variant on its preview page. Not used by the real site.
import { mount } from './index.js';

const slot = document.getElementById('ranked-climb');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const start = () => mount(slot, { reducedMotion, base: '../../..' });
(document.fonts ? document.fonts.ready : Promise.resolve()).then(start, start);
