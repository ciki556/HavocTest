// THE TITAN, drawn for this prototype: a giant of stone and old iron in the blue "them" family,
// with amber cracks where the community has hit it. Four poses, one per phase.
// titanSvg(opts) returns markup; playHit(host, hits) runs the hit reaction.

const CRACKS = [
  'M150 140 l-8 14 l6 10 l-10 16',
  'M118 150 l10 12 l-4 14',
  'M182 148 l-6 12 l9 10 l-3 14',
  'M150 82 l4 10 l-5 8',
  'M132 200 l12 6 l-2 14 l10 8',
  'M172 196 l-10 10 l6 12',
  'M92 140 l-8 22 l6 16',
  'M208 140 l8 22 l-6 16',
  'M112 262 l6 18 l-8 20',
  'M190 262 l-6 18 l8 20',
  'M100 128 l22 4 l16 -6',
  'M200 128 l-22 4 l-16 -6',
  'M150 222 l-14 12 l4 10'
];

const STONE = 'var(--them-av-mid)';
const DEEP = 'var(--them-av-dark)';
const EDGE = 'var(--them)';

function limb(d, w = 30) {
  return `<path d="${d}" fill="none" stroke="${EDGE}" stroke-width="${w + 3}" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>
    <path d="${d}" fill="none" stroke="${STONE}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${d}" fill="none" stroke="var(--them-deep)" stroke-width="${Math.round(w / 5)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="14 10" transform="translate(-${Math.round(w / 5)} 0)" opacity=".9"/>`;
}

function legs(phase) {
  if (phase === 4) {
    // Down on one knee: the left shin lies on the ground.
    return limb('M118 266 L104 338 L50 350', 34) + limb('M186 266 L226 296 L222 346', 34)
      + `<rect x="200" y="340" width="46" height="18" rx="4" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>`;
  }
  const wide = phase === 2 ? 10 : 0;
  return limb(`M118 236 L${110 - wide} 296 L${104 - wide} 346`, 34) + limb(`M184 236 L${192 + wide} 296 L${198 + wide} 346`, 34)
    + `<rect x="${80 - wide}" y="340" width="46" height="18" rx="4" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>
       <rect x="${176 + wide}" y="340" width="46" height="18" rx="4" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>`;
}

function roots() {
  const r = 'fill="none" stroke="var(--them-soft)" stroke-width="3" stroke-linecap="round" opacity=".7"';
  return `<g class="tt-roots">
    <path d="M88 358 q-20 6 -40 2 q-14 -2 -24 6" ${r}/><path d="M104 358 q4 10 -6 18" ${r}/>
    <path d="M214 358 q22 6 40 0 q14 -4 26 6" ${r}/><path d="M198 358 q-4 10 6 18" ${r}/>
  </g>`;
}

function arms(phase) {
  if (phase === 3) {
    // Iron Guard: forearms crossed in front of the chest.
    return limb('M86 132 L60 178 L170 168', 26) + limb('M214 132 L240 178 L130 186', 26)
      + `<circle cx="170" cy="168" r="17" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>
         <circle cx="130" cy="186" r="17" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>`;
  }
  const lift = phase === 4 ? 30 : 0;
  return limb(`M86 132 L62 ${196 - lift / 2} L54 ${256 - lift}`, 28) + limb(`M214 132 L238 196 L246 256`, 28)
    + `<circle cx="54" cy="${262 - lift}" r="19" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>
       <circle cx="246" cy="262" r="19" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5"/>`;
}

function torso() {
  return `<path d="M74 118 L226 118 L206 244 L94 244 Z" fill="${STONE}" stroke="${EDGE}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M100 136 L200 136 L190 196 L110 196 Z" fill="${DEEP}" opacity=".55"/>
    <path d="M150 136 V244 M104 214 H196" stroke="var(--them-deep)" stroke-width="2"/>
    <path d="M60 112 L72 92 L88 100 L100 88 L112 104 L114 136 L70 144 Z M240 112 L228 92 L212 100 L200 88 L188 104 L186 136 L230 144 Z" fill="${DEEP}" stroke="${EDGE}" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M86 160 l14 -6 l6 12 l-12 6 Z M196 170 l12 4 l-2 12 l-14 -4 Z M120 222 l12 -4 l4 10 l-12 4 Z" fill="var(--them-deep)" opacity=".8"/>`;
}

function head() {
  return `<path d="M128 64 L172 64 L178 112 L122 112 Z" fill="${STONE}" stroke="${EDGE}" stroke-width="1.5" stroke-linejoin="round"/>
    <rect class="tt-eyes" x="133" y="82" width="34" height="6" rx="3" fill="var(--them-pale)"/>
    <path d="M128 64 L150 50 L172 64" fill="none" stroke="${EDGE}" stroke-width="1.5"/>`;
}

// opts: { phase 1-4, lost (0..1), size: 'full' | 'small', label }
export function titanSvg({ phase = 1, lost = 0, size = 'full', label = 'The Titan' } = {}) {
  const shown = Math.min(CRACKS.length, Math.floor(lost * (CRACKS.length + 1)));
  const cracks = CRACKS.slice(0, shown).map((d) =>
    `<path d="${d}" class="tt-crack" fill="none" stroke="var(--you)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
     <path d="${d}" fill="none" stroke="var(--you-glint)" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  const tilt = phase === 4 ? 'translate(0 30) rotate(4 150 250)' : '';
  return `<svg class="tt-svg is-${size} is-phase-${phase}" viewBox="0 0 300 380" role="img" aria-label="${label}, phase ${phase}">
    <defs><radialGradient id="tt-glow-${size}" cx="50%" cy="48%" r="50%">
      <stop offset="0" stop-color="var(--them)" stop-opacity=".28"/><stop offset="1" stop-color="var(--them)" stop-opacity="0"/>
    </radialGradient></defs>
    <ellipse cx="150" cy="190" rx="150" ry="180" fill="url(#tt-glow-${size})"/>
    <ellipse cx="150" cy="360" rx="120" ry="10" fill="#000" opacity=".6"/>
    <g class="tt-body">
      ${phase === 2 ? roots() : ''}
      ${legs(phase)}
      <g transform="${tilt}">${torso()}${arms(phase)}${head()}<g class="tt-cracks">${cracks}</g></g>
    </g>
    <g class="tt-sparks" aria-hidden="true"></g>
  </svg>`;
}

const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The hit reaction: a shake, a short flash, sparks and the hits floating up.
export function playHit(host, hits) {
  if (!host) return;
  const svg = host.querySelector('.tt-svg');
  const num = document.createElement('span');
  num.className = 'tt-hitnum';
  num.textContent = `-${hits}`;
  host.appendChild(num);
  setTimeout(() => num.remove(), 1400);
  if (!svg || reduced()) return;
  svg.classList.remove('is-hit');
  void svg.getBoundingClientRect();
  svg.classList.add('is-hit');
  const sparks = svg.querySelector('.tt-sparks');
  if (sparks) {
    sparks.innerHTML = Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      const x = 150 + Math.cos(a) * 20, y = 170 + Math.sin(a) * 20;
      return `<line x1="${x}" y1="${y}" x2="${150 + Math.cos(a) * 70}" y2="${170 + Math.sin(a) * 70}" stroke="var(--you)" stroke-width="3" stroke-linecap="round"/>`;
    }).join('');
  }
  setTimeout(() => { svg.classList.remove('is-hit'); if (sparks) sparks.innerHTML = ''; }, 700);
}
