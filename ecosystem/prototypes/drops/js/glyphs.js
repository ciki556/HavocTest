/* Subject glyphs for the card faces. Flat SVG shapes on a 48 x 48 grid, drawn in
   currentColor, so each card style colours them itself. No emoji anywhere. */

const G = {
  squat: '<rect x="4" y="14" width="40" height="3" rx="1.5"/><rect x="7" y="8" width="5" height="15" rx="1.5"/><rect x="36" y="8" width="5" height="15" rx="1.5"/><rect x="12" y="20" width="3" height="22"/><rect x="33" y="20" width="3" height="22"/><rect x="9" y="41" width="9" height="3" rx="1"/><rect x="30" y="41" width="9" height="3" rx="1"/>',
  hinge: '<path d="M17 14a7 7 0 0 1 14 0v3h-4v-3a3 3 0 0 0-6 0v3h-4z"/><path d="M12 22c0-3 2-5 5-5h14c3 0 5 2 5 5l2 14c.6 4-2 8-6 8H16c-4 0-6.6-4-6-8z"/>',
  press: '<rect x="4" y="12" width="40" height="3" rx="1.5"/><rect x="6" y="6" width="5" height="15" rx="1.5"/><rect x="37" y="6" width="5" height="15" rx="1.5"/><rect x="9" y="30" width="30" height="5" rx="2"/><rect x="13" y="35" width="3" height="9"/><rect x="32" y="35" width="3" height="9"/>',
  pull: '<rect x="4" y="6" width="40" height="3" rx="1.5"/><rect x="6" y="9" width="3" height="35"/><rect x="39" y="9" width="3" height="35"/><circle cx="24" cy="17" r="4"/><path d="M18 11h3v8h6v-8h3v10l-2 3v14h-3v-10h-2v10h-3V24l-2-3z"/>',
  carry: '<rect x="8" y="10" width="4" height="8" rx="1"/><rect x="36" y="10" width="4" height="8" rx="1"/><rect x="5" y="18" width="10" height="24" rx="3"/><rect x="33" y="18" width="10" height="24" rx="3"/><rect x="20" y="8" width="8" height="34" rx="4"/>',
  core: '<circle cx="9" cy="24" r="4"/><path d="M13 23l26 2v4l-26-2z"/><rect x="38" y="25" width="4" height="13" rx="1.5"/><rect x="11" y="27" width="3" height="11" rx="1.2"/><rect x="4" y="38" width="40" height="3" rx="1"/>',
  sleep: '<path d="M30 6a18 18 0 1 0 12 30A15 15 0 0 1 30 6z"/>',
  water: '<path d="M24 4C24 4 10 20 10 30a14 14 0 0 0 28 0C38 20 24 4 24 4z"/>',
  steps: '<path d="M14 6c4 0 6 5 6 11s-2 9-6 9-6-3-6-9 2-11 6-11z"/><rect x="8" y="28" width="11" height="7" rx="3.5"/><path d="M34 14c4 0 6 5 6 11s-2 9-6 9-6-3-6-9 2-11 6-11z"/><rect x="28" y="36" width="11" height="7" rx="3.5"/>',
  meals: '<path d="M6 22h36a18 16 0 0 1-36 0z"/><rect x="4" y="19" width="40" height="3" rx="1.5"/><rect x="20" y="38" width="8" height="4" rx="1"/><rect x="16" y="6" width="3" height="11" rx="1.5"/><rect x="23" y="4" width="3" height="13" rx="1.5"/><rect x="30" y="6" width="3" height="11" rx="1.5"/>',
  stretch: '<circle cx="24" cy="8" r="4"/><path d="M22 13h4l12 9-2 3-10-6v9l8 15-3 2-7-13-7 13-3-2 8-15v-9l-10 6-2-3z"/>',
  read: '<path d="M4 10c7-2 14-1 19 3v29c-5-4-12-5-19-3z"/><path d="M44 10c-7-2-14-1-19 3v29c5-4 12-5 19-3z"/>',
  moment: '<path d="M24 4l5 13h13l-10 8 4 14-12-8-12 8 4-14L6 17h13z"/>',
  rival: '<path d="M8 6l10 2 14 18-4 4L10 12zM40 6l-10 2-14 18 4 4 18-18z"/><rect x="6" y="34" width="12" height="4" rx="1" transform="rotate(-45 12 36)"/><rect x="30" y="34" width="12" height="4" rx="1" transform="rotate(45 36 36)"/>'
};

export function glyph(name) {
  const body = G[name] || G.moment;
  return '<svg class="glyph" viewBox="0 0 48 48" aria-hidden="true" fill="currentColor">' + body + '</svg>';
}
