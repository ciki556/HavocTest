// UI helpers: escaping, local time, numbers and a small icon set. No engine logic here.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Marks trusted markup. It prints as itself inside html`` and turns into a string anywhere else. */
export const raw = (s) => ({ __raw: true, html: String(s), toString() { return this.html; } });

/** Tagged template that escapes every value unless it is markup from raw() or html``. */
export function html(strings, ...values) {
  return raw(strings.reduce((out, s, i) => {
    if (i >= values.length) return out + s;
    const v = values[i];
    const text = Array.isArray(v) ? v.map((x) => (x && x.__raw ? x.html : esc(x))).join('') : (v && v.__raw ? v.html : esc(v));
    return out + s + text;
  }, ''));
}

export const g1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
export const plus = (n) => `+${g1(n)}`;

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const fmtDay = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const fmtDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** All times are shown in the person's local time (rule 79). */
export const localDayTime = (iso) => `${fmtDay.format(new Date(iso))}, ${fmtTime.format(new Date(iso))}`;
export const localDate = (iso) => fmtDate.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
export const localDay = (iso) => fmtDay.format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
export const timeZoneName = () => TZ;

export function weekLabel(weekStart) {
  const start = new Date(`${weekStart}T12:00:00Z`);
  const end = new Date(start.getTime() + 6 * 86400000);
  const f = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  return `${f.format(start)} to ${f.format(end)}`;
}

const P = {
  character: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  quests: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  guild: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  war: '<path d="M4 4l9 9M20 4l-9 9M7 17l-3 3M17 17l3 3M5 14l5 5M19 14l-5 5"/>',
  boards: '<path d="M6 21V11M12 21V4M18 21v-7"/>',
  gift: '<rect x="3" y="9" width="18" height="12" rx="2"/><path d="M12 9v12M3 13h18M12 9c-3 0-5-1.5-5-3.2C7 4 9.5 3.6 12 9c2.5-5.4 5-5 5-3.2C17 7.5 15 9 12 9z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  flag: '<path d="M5 21V4M5 4h12l-3 4 3 4H5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  shieldCheck: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
};

export function icon(name, size = 20) {
  return raw(`<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`);
}

export const RANK_NAMES = Object.freeze({ unranked: 'Unranked', locked: 'Locked', bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum', emerald: 'Emerald', diamond: 'Diamond', master: 'Master', grandmaster: 'Grandmaster', universal: 'Universal', olympian: 'Olympian' });

export function rankBadge(key, size = 28) {
  if (!key || key === 'unranked' || key === 'locked') return raw(`<span class="rank-none" style="--s:${size}px" aria-hidden="true"></span>`);
  return raw(`<img class="rank-img" src="assets/ranks/${esc(key)}-sm.png" width="${size}" height="${size}" alt="" loading="lazy">`);
}

export function avatar(person, opts = {}) {
  const cls = opts.you ? 'av av-you' : opts.them ? 'av av-them' : 'av';
  const size = opts.size || 40;
  return raw(`<span class="${cls}" style="--av:${size}px" aria-hidden="true">${esc(person.initials || person.name?.slice(0, 2) || '?')}</span>`);
}

export const pct = (n) => `${Math.round(n * 100)}%`;
