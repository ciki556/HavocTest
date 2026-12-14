# HAVOC website

The public HAVOC site. One screen on a computer: the logo, Contact and Download on top, the
headline on the left, and a 3D phone in the middle that shows the real app, one part after
another. It is separate from the app. It loads no app code, no Supabase and no sign-in.

## How to open it

1. In the BroteinSite folder, start the local server:
   `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/website/

It needs the internet for two things only: the fonts (Google Fonts) and the 3D library
(three.js 0.170.0 from cdn.jsdelivr.net). Without them the site still works, with a flat phone.

## How to turn Download on

Open `js/config.js`. Put the store link in place of `null`, for example
`appStore: 'https://apps.apple.com/app/...'`. Save. That is all.

- No link set: Download stays switched off. Tapping it says "Not out yet. Store release is coming."
- One link set: both Download buttons open it.
- Two or three set: the big button turns into one button per store. The top button picks the
  right store for the visitor's phone.

Links must start with `https://`, or they are ignored.

## Contact

Contact opens a small panel marked PLACEHOLDER. It says contact is not set up yet. There is no
email address, on purpose. Change the text in `index.html` (the `contact` dialog) when there
is a real way to get in touch.

## What the phone shows

Five real app screens, captured from the app's test pages with a made-up member, Alex Mora:
Ranked, Workout, Duels, Profile, Home. Every number next to the phone is read off those screens.
Nothing that is not in the app is shown.

The sixth part is the Stat Builder. It is stamped "New" and says plainly that it is a
separate test, not in the app yet. Its screen is a real capture of the Stat Builder's
character sheet (`ecosystem/stat-builder`, test user "athlete"), saved as
`assets/screens/stat-builder-tall.webp`. To hide it, set `enabled: false` in `js/chapters.js`.

## Controls

- The parts change by themselves. The strip under the phone shows which one is on.
- Click a number in the strip to jump. The left and right arrow keys work too.
  On a phone, swipe the phone left or right.
- The round button pauses everything, including the phone's movement.
- If the visitor asks for less motion, the phone is flat and still and the screens just fade.

## Speed and memory

- The 3D phone only uploads the part of each screen it can show, sized for the visitor's
  screen. The five app screens take about 20 MB of graphics memory on a normal laptop screen and
  about 50 MB on a sharp (retina) one. Before this, they took about 95 MB everywhere.
- The 3D drawing area is just wide enough for the phone's movement and shadow.
- Nothing is drawn while the preview is paused, the tab is hidden, or the phone is off screen.
- If the 3D phone runs slower than about 20 frames a second, the flat phone takes over.
- The top of the phone's screen stays black, like the status bar on a real iPhone, so the
  camera cut-out never sits on the app's buttons.

## Test addresses

Add these to the address:
- `?chapter=duels` opens on one part (ranked, workout, duels, profile, home).
- `?still=1` freezes all movement, for pictures.
- `?flat=1` shows the flat phone.
- `?yaw=200` turns the 3D phone, to see the back and the cameras.
- `?force3d=1` keeps the 3D phone even on a slow computer.

## Files

- `index.html`: the page
- `css/site.css`: the look
- `js/config.js`: store and legal links (the only file to edit for launch)
- `js/chapters.js`: the six parts: screen, words, numbers
- `js/reel.js`: timing, strip, Pause, keys, swipe, notes
- `js/phone-model.js`: the 3D phone, built in code
- `js/phone3d.js`: light, shadow and movement of the 3D phone
- `js/phone-css.js`: the flat phone
- `js/ui.js`: Download, Contact and the bottom links
- `assets/`: logo, icons and the app screens (with `manifest.json` captions)
- `docs/shots/`: test pictures
- `explore/`: the three early look studies and the pick (`DECISION.md`)

## Tests

From the repo folder run `node --test ecosystem/website/tests/`. It checks the timing maths,
the Download links, that every screen picture exists at the right size, that no words say
"handicap" or show an email address, and that the site imports nothing from the other engines.
