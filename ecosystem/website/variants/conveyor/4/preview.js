import { mount } from './index.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  || new URLSearchParams(window.location.search).has('still');
mount(document.getElementById('conveyor'), { reducedMotion, base: '../../..' });
