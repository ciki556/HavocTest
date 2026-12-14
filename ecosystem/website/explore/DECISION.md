# Website look: which direction

Three quick studies of the HAVOC website hero. Each one is a real page. Each one fits one
screen on a computer (1440x900) and on a phone (390x844). They all use the same copy, the
same real Ranked screen and the same flat stand-in phone. The real site swaps that phone for
the 3D one.

Open them on the local server:
- `ecosystem/website/explore/direction-1.html`: Night Edition (editorial)
- `ecosystem/website/explore/direction-2.html`: Floodlight Stage (monumental stage)
- `ecosystem/website/explore/direction-3.html`: Spec Sheet (technical)

Pictures are in `explore/shots/`. `sheet-desktop.png` and `sheet-phone.png` show all three side by side.

## The three

**1. Night Edition.** A printed night paper. Warm near-black ground, thin column lines,
an "issue" line in the top bar. A serif in italics (Instrument Serif) is the quiet second voice
beside Anton. Callouts are "Fig. 1, Fig. 2" with lines, not tiles.
- Good: it looks the least like the app. It feels calm and grown-up. The chapter line
  "01 Ranked, nine ranks..." in italics reads well.
- Bad: a third font family. The column lines cut through the phone and fight it. The
  warm ground turns the black logo square into a visible box. On the phone it reads like a blog.

**2. Floodlight Stage.** The app's own floodlight, made the size of a room. One lamp cone from
the top (at most 0.18 strength), a soft pool on the floor under the phone, pure black elsewhere.
Only Anton and Hanken. "FOR REAL." in amber. Two plain tiles on the right with real values
from the screen.
- Good: the phone is the brightest, biggest thing; the light points at it. It is the HAVOC
  scene language, not the app's layout. It reads as a premium product page. It matches the
  council's choice (direction A).
- Bad: the plain tiles are the most "card-like" part of all three. With no texture the
  ground can feel empty at large sizes. The strip label is small.

**3. Spec Sheet.** The phone as a specimen on a measuring plate. A faint 24px grid, crop marks,
a "147.6 mm" size line, mono labels (JetBrains Mono), callouts with thin lines that point at
the phone, a numbered chapter index.
- Good: the index "01 RANKED, 02 WORKOUT..." is the clearest way to show there is more to see.
  The pointer lines tie each number to the phone, which is what the reference picture does.
  The mono labels feel precise and technical.
- Bad: the full grid looks like a dev tool or a blueprint, not a fitness brand. The size line
  and crop marks are clever but cold. A third font family again.

## Pick: 2, Floodlight Stage

It is the strongest product page and the closest to the HAVOC brand. It keeps the app's two
fonts, so the site and the app feel like one family without the site looking like a big app.
It is also the council's choice, so nothing in the plan has to change.

## Ideas taken from the other two

From 3, Spec Sheet:
- **Numbered chapter strip.** Each tick gets a small number and name, "01 RANKED", with the
  active one in amber. On the phone only the active name shows.
- **Pointer line on each callout.** A thin 1px line with a small ring points from the
  callout toward the phone. It goes on the plain tile, at 40% amber. No glow.
- **Small uppercase labels** over the callout value ("RANK / SEASON"), set in Hanken
  Grotesk 600 at 11px with wide letter spacing, not a mono font. No third font family.

From 1, Night Edition:
- **One line per chapter** under the strip: the plain line from the chapter list
  ("nine ranks, one season a year"), in Hanken, muted.
- **A thin top rule** under the top bar (1px, 8% white). No column lines.

Not taken: the serif, the mono font, the full grid, the size line and crop marks, the warm ground.

## Fixes for the build (seen in the studies)

- The Pause button must stay on the phone too. Study 2 hid it; that is wrong.
- Contact must stay in the phone top bar. Study 1 hid it; that is wrong.
- On the phone the order is: headline, text, phone, strip, Download. All three now follow it
  and fit 390x844 with no scroll.
- The callout tiles are the weak spot. Keep them small (max 240px), offset from each other,
  with the pointer line, so they read as notes on the phone, not as a card grid.
- The logo is a black square picture. Keep the ground pure black (#000) so its edge never shows.

## Checks done

- All three load with no console errors.
- No scroll and no sideways overflow at 1440x900, 1280x720 and 390x844.
- Anton loads in all three.
- Values in the callouts are real ones from the Ranked screen: Gold, 1,258 RP,
  542 RP to Platinum, #1,187 of 4,210.
