// Mounts the variant on its preview page. Not used by the real site.
import { mount } from './index.js';

const slot = document.getElementById('conveyor');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const start = () => mount(slot, { reducedMotion, base: '../../..' });
// Wait for Anton so the first crate measure uses the real font (crate width is set in CSS anyway).
(document.fonts ? document.fonts.ready : Promise.resolve()).then(start, start);
