// Mounts the variant on its preview page. Not used by the real site.
import { mount } from './index.js';

const slot = document.getElementById('finalCall');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || new URLSearchParams(location.search).has('still');
mount(slot, { reducedMotion, base: '../../..' });
