// Site settings. This is the only file to edit when the app goes live in the stores.
//
// Put a full link (starting with https://) in place of null. As soon as one link is set,
// the Download buttons turn on by themselves. Leave a link as null to keep it hidden.
//
//   appStore:   the App Store page       e.g. 'https://apps.apple.com/app/...'
//   googlePlay: the Google Play page     e.g. 'https://play.google.com/store/apps/details?id=...'
//   web:        the home-screen web app  e.g. 'https://brotein.net/'
//
// While all three are null, Download stays switched off and says it is not out yet.

export const CONFIG = Object.freeze({
  links: Object.freeze({
    appStore: null,
    googlePlay: null,
    web: null,
  }),
  // Small links in the bottom line. Set one to null to hide it.
  legal: Object.freeze({
    privacy: '/html/privacy',
    terms: '/html/tos',
  }),
  // DESIGN PICKER, for review only. The small "Designs" button bottom-left that switches
  // between the designs of each new part. Set to false before launch.
  showDesignPicker: true,
});
