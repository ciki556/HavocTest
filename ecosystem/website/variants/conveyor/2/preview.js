import { mount } from './index.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = document.getElementById('conveyor');
mount(el, { reducedMotion, base: '../../..' });
