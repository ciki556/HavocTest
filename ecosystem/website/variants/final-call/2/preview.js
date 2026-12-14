import { mount } from './index.js';

const still = new URLSearchParams(location.search).get('still') === '1';
const reducedMotion = still || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
mount(document.getElementById('finalCall'), { reducedMotion, base: '../../..' });
