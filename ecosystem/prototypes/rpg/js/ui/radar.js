// The character radar: baseline as a thin outline, the trained layer in amber,
// an optional later Stat Builder run as a blue ghost outline (comparison only).

import { esc } from './dom.js';

const ORDER = ['STR', 'END', 'MOB', 'AGI', 'REC', 'DIS', 'GRT', 'LOG', 'CHA', 'CRE'];
const SHORT = { STR: 'STR', END: 'END', MOB: 'MOB', AGI: 'AGI', REC: 'REC', DIS: 'DIS', GRT: 'GRT', LOG: 'LOG', CHA: 'CHA', CRE: 'CRE' };

function point(i, value, r, c) {
  const a = -Math.PI / 2 + (i / ORDER.length) * Math.PI * 2;
  const d = (Math.max(0, Math.min(100, value)) / 100) * r;
  return [c + Math.cos(a) * d, c + Math.sin(a) * d];
}
const poly = (vals, r, c) => ORDER.map((k, i) => point(i, vals[k] ?? 0, r, c).map((n) => n.toFixed(1)).join(',')).join(' ');

/**
 * stats = { KEY: { value, baseline, rated } }, ghost = { KEY: number } or null.
 */
export function radar(stats, { ghost = null, size = 300, labels = true, id = 'radar' } = {}) {
  const c = size / 2;
  const r = size / 2 - (labels ? 34 : 8);
  const rings = [25, 50, 75, 100].map((v) => `<polygon class="rd-ring" points="${poly(Object.fromEntries(ORDER.map((k) => [k, v])), r, c)}"/>`).join('');
  const spokes = ORDER.map((_, i) => { const [x, y] = point(i, 100, r, c); return `<line class="rd-spoke" x1="${c}" y1="${c}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('');
  const values = Object.fromEntries(ORDER.map((k) => [k, stats[k]?.value ?? 0]));
  const base = Object.fromEntries(ORDER.map((k) => [k, stats[k]?.baseline ?? 0]));
  const lbl = labels ? ORDER.map((k, i) => {
    const [x, y] = point(i, 122, r, c);
    const s = stats[k];
    const val = s && s.rated === false ? '?' : Math.round(s?.value ?? 0);
    const domain = i < 5 ? 'rd-body' : 'rd-life';
    return `<text class="rd-label ${domain}" x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle">${SHORT[k]}</text><text class="rd-val" x="${x.toFixed(1)}" y="${(y + 11).toFixed(1)}" text-anchor="middle">${esc(val)}</text>`;
  }).join('') : '';
  const ghostPoly = ghost ? `<polygon class="rd-ghost" points="${poly(ghost, r, c)}"/>` : '';
  const title = `Stat radar. ${ORDER.map((k) => `${k} ${stats[k]?.rated === false ? 'unrated' : Math.round(stats[k]?.value ?? 0)}`).join(', ')}.`;
  return `<svg class="radar" id="${esc(id)}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${esc(title)}">
    <path class="rd-divide" d="M${c} ${c - r}V${c + r}" />
    ${rings}${spokes}
    <polygon class="rd-trained" points="${poly(values, r, c)}"/>
    <polygon class="rd-base" points="${poly(base, r, c)}"/>
    ${ghostPoly}
    ${lbl}
  </svg>`;
}
