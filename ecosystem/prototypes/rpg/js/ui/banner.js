// Guild banners: 12 preset shapes, amber or blue (rule 34). No uploads.
import { esc } from './dom.js';

// Banner pieces (rule 40) and trophy pieces (rule 57) are drawn on top. Cosmetic only.

export const SHAPE_NAMES = Object.freeze(['Lantern', 'Peak', 'Beam', 'Kettle', 'Chevron', 'Moon', 'Wave', 'Tower', 'Sun', 'Anchor', 'Knot', 'Atlas']);

const SHAPES = [
  '<path d="M24 14h16l4 8v20l-6 8H26l-6-8V22z"/><path d="M28 10h8v4h-8z"/><path class="b-cut" d="M28 26h8v16h-8z"/>',
  '<path d="M8 50L26 18l8 12 6-8 16 28z"/><path class="b-cut" d="M26 18l5 9-5 3-4-4z"/>',
  '<path d="M30 8h4l10 42H20z"/><path class="b-cut" d="M31 16h2l5 26H26z"/>',
  '<path d="M22 22c0-6 4-10 10-10s10 4 10 10h-4c0-4-2-6-6-6s-6 2-6 6z"/><path d="M16 26h32l-4 24H20z"/>',
  '<path d="M10 20l22 14 22-14v10L32 44 10 30z"/><path d="M10 34l22 14 22-14v6L32 54 10 40z"/>',
  '<path d="M40 10a22 22 0 1 0 0 44a28 28 0 0 1 0-44z"/>',
  '<path d="M6 30c6-6 12-6 18 0s12 6 18 0 12-6 16-2v8c-4-4-10-4-16 2s-12 6-18 0-12-6-18 0z"/><path d="M6 44c6-6 12-6 18 0s12 6 18 0 12-6 16-2v6c-4-4-10-4-16 2s-12 6-18 0-12-6-18 0z"/>',
  '<path d="M20 54V20h-4V10h8v4h4v-4h8v4h4v-4h8v10h-4v34z"/><path class="b-cut" d="M28 40h8v14h-8z"/>',
  '<circle cx="32" cy="32" r="10"/><path d="M32 8v10M32 46v10M8 32h10M46 32h10M15 15l7 7M42 42l7 7M49 15l-7 7M22 42l-7 7" class="b-stroke"/>',
  '<circle cx="32" cy="14" r="5" class="b-stroke"/><path d="M32 19v33M22 28h20M12 38c2 10 10 15 20 15s18-5 20-15" class="b-stroke"/>',
  '<path d="M20 20h24v24H20z" class="b-stroke"/><path d="M12 32h40M32 12v40" class="b-stroke"/>',
  '<circle cx="32" cy="32" r="20" class="b-stroke"/><path d="M12 32h40M32 12c-8 6-8 34 0 40M32 12c8 6 8 34 0 40" class="b-stroke"/>',
];

const PIECES = {
  trim: '<rect x="3" y="3" width="58" height="58" rx="10" class="p-line"/>',
  studs: '<circle cx="10" cy="10" r="2.5"/><circle cx="54" cy="10" r="2.5"/><circle cx="10" cy="54" r="2.5"/><circle cx="54" cy="54" r="2.5"/>',
  stripe: '<path d="M0 58L58 0h6L6 64H0z" class="p-faint"/>',
  laurel: '<path d="M14 50c-6-8-6-20 2-28M50 50c6-8 6-20-2-28" class="p-line"/>',
  crown: '<path d="M22 6l4 5 6-6 6 6 4-5v7H22z"/>',
  trophy: '<path d="M27 56h10v-4h-3v-3c3-1 5-3 5-6h-14c0 3 2 5 5 6v3h-3z"/>',
};

/** shape 0-11, colour 'amber' | 'blue', pieces = ['trim', ...], trophies = number */
export function bannerSvg({ shape = 0, colour = 'amber' }, { pieces = [], trophies = 0, size = 64, label = '' } = {}) {
  const s = SHAPES[Math.max(0, Math.min(11, shape))];
  const extra = pieces.map((p) => PIECES[p] || '').join('') + (trophies > 0 ? PIECES.trophy : '');
  return `<svg class="banner banner-${colour === 'blue' ? 'blue' : 'amber'}" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="${esc(label ? `${label} banner` : `${SHAPE_NAMES[shape]} banner`)}"><rect class="b-ground" width="64" height="64" rx="12"/>${s}${extra}</svg>`;
}
