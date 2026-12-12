/* HAVOC icons (ported from zz-havoc/concept-11/icons.js and the page kit extras).
   window.FL_ICON(name, extraClass) returns an inline SVG string (class "ic", aria-hidden);
   window.FL_ICON_NAMES lists the names. Phosphor (<i class="ph ph-...">) stays for old markup. */
/* Floodlight icon set: filled glyphs drawn for this concept in the spirit of
   Phosphor Fill (the Phosphor web font is not on cdnjs, and the brief allows
   only Google Fonts and cdnjs). 24 x 24 grid, evenodd fill, currentColor. */
(function () {
  'use strict';

  var PATHS = {
    house: 'M12 3 2.5 11H5v9.5h5.5v-6h3v6H19V11h2.5z',
    barbell: 'M2 10h1.5v4H2zM4 6.5h3v11H4zM7.5 9H9v6H7.5zM9 11h6v2H9zM15 9h1.5v6H15zM17 6.5h3v11h-3zM20.5 10H22v4h-1.5z',
    trophy: 'M7 3h10v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 8.4 12H8a4 4 0 0 1-4-4V5h3zM6 7v1a2 2 0 0 0 1 1.7V7zm12 0v2.7A2 2 0 0 0 19 8V7z',
    swords: 'M3 3h4l9 9-2 2-9-9zM21 3h-4l-9 9 2 2 9-9zM5.5 15.5l3 3-2.5 2.5-3-3zM18.5 15.5l-3 3 2.5 2.5 3-3zM8 13.5l2.5 2.5-1.5 1.5L6.5 15zM16 13.5 13.5 16l1.5 1.5 2.5-2.5z',
    chats: 'M4 3.5h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H9l-4 3.5v-3.5H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM20 8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H11a2 2 0 0 1-1.8-1.5H16a4 4 0 0 0 4-4z',
    user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5z',
    calendar: 'M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v10h14V9z',
    calendarStar: 'M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v10h14V9zm7 1.2 1.3 2.6 2.8.4-2 2 .5 2.8-2.6-1.3-2.6 1.3.5-2.8-2-2 2.8-.4z',
    toolbox: 'M9 3h6a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v3H2V9a2 2 0 0 1 2-2h3V5a2 2 0 0 1 2-2zm0 2v2h6V5zM2 13.5h7V15h6v-1.5h7V19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z',
    play: 'M7.5 4.6v14.8a1 1 0 0 0 1.5.9l11.8-7.4a1 1 0 0 0 0-1.8L9 3.7a1 1 0 0 0-1.5.9z',
    check: 'M9.5 16.2 4.8 11.5l-1.6 1.6 6.3 6.3L21 7.9l-1.6-1.6z',
    x: 'M6.4 4.9 12 10.6l5.6-5.7 1.5 1.5-5.7 5.6 5.7 5.6-1.5 1.5-5.6-5.7-5.6 5.7-1.5-1.5 5.7-5.6-5.7-5.6z',
    caretDown: 'M5.6 8.3 12 14.7l6.4-6.4 1.5 1.5L12 17.7 4.1 9.8z',
    caretUp: 'M5.6 15.7 12 9.3l6.4 6.4 1.5-1.5L12 6.3l-7.9 7.9z',
    caretRight: 'M8.3 5.6 14.7 12l-6.4 6.4 1.5 1.5 7.9-7.9-7.9-7.9z',
    caretLeft: 'M15.7 5.6 9.3 12l6.4 6.4-1.5 1.5L6.3 12l7.9-7.9z',
    bell: 'M12 2a6 6 0 0 0-6 6v4.5L4 16v1.5h16V16l-2-3.5V8a6 6 0 0 0-6-6zm-2.5 17a2.5 2.5 0 0 0 5 0z',
    flame: 'M12 2c.5 3.5 5.5 6 5.5 11.5A5.5 5.5 0 0 1 12 22a5.5 5.5 0 0 1-5.5-5.5c0-2.6 1.4-4.3 2.5-5.3 0 1.8.8 3 2 3.3C10.5 11 11.5 6.5 12 2z',
    shield: 'M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z',
    lightning: 'M13.5 2 4 13.5h6.5L9 22l11-12.5h-6.5z',
    lock: 'M7 10V7.5a5 5 0 0 1 10 0V10h1.5a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 20.5v-9A1.5 1.5 0 0 1 5.5 10zm2 0h6V7.5a3 3 0 0 0-6 0z',
    info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 8h2v7h-2zm0-4h2v2h-2z',
    heart: 'M12 21s-8.5-5.2-8.5-11.2A4.8 4.8 0 0 1 12 7a4.8 4.8 0 0 1 8.5 2.8C20.5 15.8 12 21 12 21z',
    comment: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    flag: 'M5 2h2v1h12l-3 5 3 5H7v9H5z',
    plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
    gear: 'M10 2h4l.6 2.6 2.3 1 2.3-1.4 2.8 2.8-1.4 2.3 1 2.3L22 12v2l-2.6.6-1 2.3 1.4 2.3-2.8 2.8-2.3-1.4-2.3 1L14 22h-4l-.6-2.6-2.3-1-2.3 1.4-2.8-2.8 1.4-2.3-1-2.3L2 14v-4l2.6-.6 1-2.3-1.4-2.3L7 2l2.3 1.4zm2 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    camera: 'M8 5l1.5-2h5L16 5h3.5A2.5 2.5 0 0 1 22 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5v-10A2.5 2.5 0 0 1 4.5 5zm4 3.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
    pencil: 'M16.5 3 21 7.5 9 19.5 3 21l1.5-6z',
    target: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    book: 'M3 4.5C5.5 3.5 9 3.5 11 5v15c-2-1.5-5.5-1.5-8-.5zM21 4.5c-2.5-1-6-1-8 .5v15c2-1.5 5.5-1.5 8-.5z',
    swap: 'M17 3l4 4-4 4V8H7V6h10zM7 13v3h10v2H7v3l-4-4z',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 5h2v5.4l3.5 2.1-1 1.7-4.5-2.7z',
    skip: 'M5 5v14l10-7zM16 5h2.5v14H16z',
    trendUp: 'M4 17.5 9.5 12l3.5 3.5 5-5V14h2V7h-7v2h3.6L13 12.6 9.5 9 2.6 16z',
    smiley: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM8.5 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm7 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM7.5 14h9a4.5 4.5 0 0 1-9 0z',
    mapPin: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
    calculator: 'M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm1 3v4h10V5zm0 7v2h2v-2zm4 0v2h2v-2zm4 0v2h2v-2zm-8 4v2h2v-2zm4 0v2h2v-2zm4 0v2h2v-2z',
    forkKnife: 'M5 2h1.5v6H8V2h1.5v6H11V2h1v7a3 3 0 0 1-2.5 3v10h-2V12A3 3 0 0 1 5 9zM16 2c2 1 3.5 3.5 3.5 7v4H18v9h-2z',
    storefront: 'M3 3h18l1 6a3 3 0 0 1-5 2.2A3 3 0 0 1 12 11a3 3 0 0 1-5 .2A3 3 0 0 1 2 9zM4 13.5a4.6 4.6 0 0 0 3 0 4.8 4.8 0 0 0 5 .3 4.8 4.8 0 0 0 5-.3 4.6 4.6 0 0 0 3 0V21H14v-5h-4v5H4z',
    userPlus: 'M9.5 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM2 21c0-4.4 3.3-7.5 7.5-7.5S17 16.6 17 21zM18 7h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
    eye: 'M12 5c5 0 8.6 3.6 10 7-1.4 3.4-5 7-10 7S3.4 15.4 2 12c1.4-3.4 5-7 10-7zm0 3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    star: 'M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.6L12 17.1l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z',
    moon: 'M14.5 2.5A9.5 9.5 0 1 0 21.5 15 7.5 7.5 0 0 1 14.5 2.5z',
    question: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-1 14h2v2h-2zm1-10a3.5 3.5 0 0 1 3.5 3.5c0 1.6-1 2.4-1.8 3-.5.4-.7.6-.7 1.2V14h-2v-.8c0-1.4.8-2.1 1.5-2.6.6-.5 1-.8 1-1.6A1.5 1.5 0 0 0 12 8a1.5 1.5 0 0 0-1.5 1.5h-2A3.5 3.5 0 0 1 12 6z',
    minus: 'M4 11h16v2H4z',
    hourglass: 'M5 2h14v2h-1.5c0 3.5-2 5.5-4 8 2 2.5 4 4.5 4 8H19v2H5v-2h1.5c0-3.5 2-5.5 4-8-2-2.5-4-4.5-4-8H5z',
    /* the page kit extras */
    search: 'M10.5 3a7.5 7.5 0 0 1 6 12l4.8 4.8-1.5 1.5-4.8-4.8A7.5 7.5 0 1 1 10.5 3zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z',
    warning: 'M12 2.5 22.5 21h-21zM11 9v6h2V9zm0 7.5v2h2v-2z',
    trash: 'M9 2h6l1 2h4v2H4V4h4zM5 8h14l-1 13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zm4 3v8h2v-8zm4 0v8h2v-8z',
    gift: 'M3 8h8v4H3zM13 8h8v4h-8zM4 13h7v9H4zM13 13h7v9h-7zM11.5 7.5C9 3 5.5 3.5 6 6c.3 1.4 2.5 1.8 5.5 1.5zm1 0C15 3 18.5 3.5 18 6c-.3 1.4-2.5 1.8-5.5 1.5z',
    medal: 'M6 2h4.5l2 5h-4.5zM13.5 2H18l-2 5h-1.5zM12 8a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm0 3.5-1.2 2.4-2.6.4 1.9 1.8-.5 2.6 2.4-1.2 2.4 1.2-.5-2.6 1.9-1.8-2.6-.4z',
    envelope: 'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2.4v.9l8 5 8-5v-.9l-8 5z',
    signOut: 'M4 3h9v2H6v14h7v2H4zM16 7l5 5-5 5v-4h-7v-2h7z',
    sliders: 'M3 6h10v2H3zM17 6h4v2h-4zM13 4h4v6h-4zM3 16h4v2H3zM11 16h10v2H11zM7 14h4v6H7z',
    share: 'M12 2l5 5-1.4 1.4L13 5.8V15h-2V5.8L8.4 8.4 7 7zM4 12h2v8h12v-8h2v10H4z',
    dots: 'M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
    minus: 'M4 11h16v2H4z',
    crown: 'M3 7l5 4 4-6 4 6 5-4-2 12H5z',
    download: 'M11 3h2v9.2l3.6-3.6L18 10l-6 6-6-6 1.4-1.4 3.6 3.6zM4 18h16v3H4z'
  };

  /** Returns an inline SVG icon string. Decorative by default (aria-hidden). */
  function icon(name, extraClass) {
    var d = PATHS[name];
    if (!d) {
      if (window.console) console.warn('HAVOC: no icon named ' + name);
      return '';
    }
    var cls = 'ic' + (extraClass ? ' ' + extraClass : '');
    return '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="' + d + '"/></svg>';
  }

  window.FL_ICON = icon;
  window.FL_ICON_NAMES = Object.keys(PATHS);
})();
