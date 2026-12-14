# HAVOC website

The public HAVOC site. The first screen on a computer: the logo, Contact and Download on top,
the headline on the left, and a 3D phone in the middle that shows the real app, one part after
another. Below it, a HAVOC band and deeper looks at each feature. It is separate from the app.
It loads no app code, no Supabase and no sign-in.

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

## The entry

When the page opens, the phone glides in from the right edge of the window, turned a little,
and settles in its place. It does not spin. The headline, the strip and the notes come in just
after it. The phone waits up to 0.9 s for the 3D phone, so the slide shows one phone, not a
swap half-way. If the visitor asks for less motion, everything only fades in.

## Below the hero

The page now scrolls. The hero is still one screen on a computer. Right under it runs a HAVOC
band (the conveyor). Its top peeks 28 px into the first screen on a computer (about 30 px on a
phone, with Download still on screen), as the sign that there is more. Then come the feature
blocks, in the order of the app's own loop:

1. Log it, break it (01): log a workout, tick the sets, break a record.
2. Ranked climb (02): the nine ranks and how RP comes and goes.
3. Duel week (03): you v them for one week.
4. Streak flames (04): the five flames and the savers.
5. More in the app (05): exercise forms, plans, food plan, calendar, achievements.
6. Final call: Download once more, Contact, and the bottom line (Privacy, Terms, Credits).

The hero also gets two small additions on a computer (hidden on phones): three rule facts under
Download, and the real rank badge or flame next to the callout. Every number is a real rule from
the app's code or is read off a real screen of the test member Alex Mora. The plan and the
reasons for what was left out are in `docs/v3-plan.md`.

A whole-page picture with the default designs, 1440 wide and 390 wide side by side, is
`docs/shots/v3-overview.png`.

## The designs

Each new part has 3 designs, the conveyor has 5. They live in `variants/<part>/<n>/`. The
address key of each part is in brackets.

**Rule facts** (`rule-facts`, hero, computer only)
1. Spec row: three big numbers with small labels and thin dividers; they count up once.
2. Stacked ledger: three receipt lines with dotted leaders that tick in one after another.
3. Linked facts: the fact that matches the phone's part lights amber and draws a line to the phone.
   Rule facts in the hero go past the council's "no more hero text" line: Andrija should OK it.

**Chapter badge** (`chapter-badge`, hero, computer only)
1. Pinned left: the Gold badge (Ranked) or Blaze flame (Profile) hangs left of the callout text.
2. Edge stamp: a large badge or flame stamps down low on the right, half cut by the window edge.
3. Spec tag: a small dark tag with the badge and two real facts hangs from the callout on a thin line.

**Conveyor** (`conveyor`, the HAVOC band)
1. Industrial belt: a rubber belt on steel rollers carries crates stamped HAVOC.
2. Hazard tape: two crossing tapes, amber and blue, run opposite ways (HAVOC on one, the rank ladder on the other).
3. Floodlight marquee: outlined HAVOC letters fill amber under a lamp; scrolling speeds it up or runs it back.
4. Arena LED ticker: a dotted LED board like a stadium ribbon, HAVOC then the rank ladder and short rules.
5. Cracked steel: a steel band carries HAVOC; every few seconds one letter takes the app's crack and reforms.

**Log it, break it** (`log-and-break`, 01)
1. Set row zoom: one huge set row (bench press 75 kg x 7), the tick lands, +8 RP floats up, the row cracks open onto the back squat record.
2. Pinned phone: the phone stays put while three short lines scroll past (Push day, logging, the record with the real crack).
3. Glass pane: a dark pane shows the logging screen; the tick lands and the pane cracks and slides away to show the workout day.

**Ranked climb** (`ranked-climb`, 02)
1. The tower: the nine ranks as floors, a light climbs to Gold (test member, 1,258 RP); tap a floor to read it.
2. Season track: a sideways track like a season pass, from the day-7 gate and placement to Olympian; swipe, drag or arrow keys.
3. Orbit: a big Gold badge in the middle of a 0 to 4,000 RP dial, the other ranks around it, the RP rules beside it.

**Duel week** (`duel-week`, 03)
1. Split stage: amber left, blue right, two bars grow from the seam to 311 and 384 as you scroll.
2. Week board: Mon to Sun columns fill day by day for both sides; Fri to Sun stay empty under "3 days left".
3. VS card: two tall frames slide in from both edges and lock on the real Duels screen; the three rules below.

**Streak flames** (`streak-flames`, 04)
1. Evolution row: a counter runs 1 to 32 and the flames light up to Blaze; Inferno and Eternal stay dark.
2. Day slider: drag a real 0 to 365 day slider and the flame changes live; it starts at 32.
3. Film strip: the real ten-day chain runs across the page; one frame shows a saver covering a missed day.

**More in the app** (`more-in-app`, 05)
1. Bento: mixed-size tiles, each a crop of a real screen with one line.
2. Tabs: one phone and five tabs (Forms, Plans, Food, Calendar, Achievements) that step through the screens.
3. Shelf: a sideways row of small phones with labels; swipe on a phone, arrows on a computer.

**Final call** (`final-call`)
1. Lamp poster: a lamp switches on; logo, headline and Download sit in its cone; a pull cord turns it off and on.
2. Belt stop: a reversed conveyor rolls in and brakes with HAVOC under the lamp; then the headline and Download.
3. Split end: headline and Download left; the real Gold badge turns slowly on the right (drag to spin), the ladder under it.

## How to compare them

- **The Designs picker on the page.** A small "Designs" button bottom-left opens a list of every
  part and its designs. A click switches at once and writes the pick into the address, so a
  copied link shows the same mix. "Hide picker" hides the button on this browser; add
  `?designs=1` to the address to get it back.
- **The address.** Use the keys above, for example
  `index.html?conveyor=3&ranked-climb=2&final-call=3`. Design 1 needs no key. A wrong number is
  ignored. The pick comes from the address, then from the last pick on this browser, then design 1.
  Add `&flat=1` or `&still=1` for quick checks.
- **The gallery.** `variants/index.html` shows every design side by side at phone and computer
  width. Each design also has its own page, `variants/<part>/<n>/preview.html`.
- **The contact sheets.** `docs/shots/v3-<part>.png` (for example `v3-conveyor.png`) show every
  design of one part next to each other.

## Before launch: lock in the picks and remove the picker

1. Pick one design per part.
2. Make each pick the default. The simplest way: in `js/variants.js`, put the picked design's
   name first in its `THINGS` list and move its folder to `variants/<part>/1/` (swap folder
   numbers, and change `n` in its `meta`). Or copy the picked design's `index.js` and `style.css`
   into the page and stop loading `js/variants.js`.
3. Set `showDesignPicker: false` in `js/config.js`. The picker then does not load. Its files,
   `js/design-picker.js` and `css/design-picker.css`, can then be taken out, along with the
   designs that were not picked.
4. Run the tests (below), then open the page at 390 wide and 1440 wide once more.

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
- `js/intro.js`: the entry (the phone slides in from the right, the rest follows)
- `js/variants.js`: picks and mounts the design of each new part
- `js/design-picker.js`, `css/design-picker.css`: the review-only design picker
- `variants/`: every design of every new part, each with its own preview page; `variants/index.html` shows them side by side
- `assets/`: logo, icons and the app screens (with `manifest.json` captions)
- `docs/shots/`: test pictures; `v3-overview.png` is the whole page, `v3-<part>.png` the contact sheets
- `docs/v3-plan.md`: what goes on the page, and what was left out and why
- `explore/`: the three early look studies and the pick (`DECISION.md`)

## Tests

From the repo folder run `node --test ecosystem/website/tests/`. It checks the timing maths,
the Download links, that every screen picture exists at the right size, that no words say
"handicap" or show an email address, and that the site imports nothing from the other engines.
