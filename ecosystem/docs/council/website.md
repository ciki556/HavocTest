# Council verdict: Initiative 1, the HAVOC website

Chairman's verdict, 2026-12-14. Inputs: `website-0-proposal.md`, five advisors, one peer review,
`BRIEF.md`, `findings/app.md`, `findings/stat-check.md`. Facts checked in the repo by the Chairman
are marked (checked).

## Initial proposal (short)

A standalone site in `ecosystem/website/`. One desktop screen: logo, Contact and Download on top;
headline and a disabled Download button on the left; a Three.js phone built in code in the centre;
a 6-chapter rail on the right. The phone cycles real app screens taken from the `zz-violet-*`
harness pages, ending on a Stat Check screen stamped "NEW / COMING". Direction A "Floodlight
Stage" was picked over "Rival Split" and "Poster Type". Download reads store links from
`config.js`. Contact is a placeholder sheet.

## Where the council agrees

- Standalone static site. No app scripts, no Supabase, no `gate.js`, no build step.
- Three.js, pinned, from jsDelivr. CSS 3D cannot do metal, reflections or soft shadows.
- The phone is only a frame. The screens are the product, so they must be sharp and real.
- Floodlight Stage is the right base look.
- Download links live in one config file. Contact has no form and no email.
- No prices. No invented features. No "join 10k players" style claims.

## Where the council clashes (both sides)

1. **Stat Check on the phone.** Proposal: show it stamped "COMING". Contrarian, First Principles,
   Executor: it is not in the app, it is a personal claude.ai artifact, so an app-style screen of it
   misleads. Expansionist: fine as a picture. **Ruling:** no Stat Check screen. Chapter 6 shows the
   real Initiative 3 Stat Builder, captured from its own build, stamped NEW. If that build is not
   there yet, chapter 6 is left out.
2. **Headline.** Proposal: "TRAIN LIKE IT COUNTS." Contrarian, First Principles, Outsider: this
   reads as a gym logger and dies when HAVOC becomes a whole self-improvement RPG. **Ruling:**
   "LEVEL UP FOR REAL." It survives the pivot and is true today (ranks, RP, duels exist).
3. **Right-hand rail.** Proposal: keep it. First Principles and Executor: cut it, it is a second
   nav and makes a generic three-column grid. Outsider: keep labels, jargon needs words.
   **Ruling:** cut the rail. One clickable chapter strip sits under the phone, with the chapter
   name plus a 3-to-6-word plain line. The right side holds only callouts.
4. **Rival Split.** Proposal and Executor: tint in the Duels chapter only, or not at all.
   Expansionist: two phones facing off. **Ruling:** one phone always. In the Duels chapter the
   lamp turns half amber, half blue. It is one shader uniform, so it is cheap.
5. **Third direction.** Contrarian, First Principles, Outsider: B and C were set up to lose.
   **Ruling:** a real third direction, "Rank Ladder", is drawn and judged (see decision 4).
6. **Dust and pointer tilt.** Executor: cut both for v1. **Ruling:** cut dust, keep a small tilt
   (3 degrees, desktop only). Tilt is a few lines; dust is tuning time.
7. **Sway.** Proposal ±6 degrees. First Principles: ±3 or it reads as a screensaver. **Ruling:** ±3.
8. **Screenshot risk.** Executor: harness pages load `havoc.css`, so the risk is gone. Contrarian
   and peer review: `js/appearance.js` line 24 still sets `LOOK = 'violet'`. **Ruling:** the
   builder captures first and checks each picture by eye (black ground, Anton, amber). A page that
   does not show the Floodlight look is dropped. Concept-11 mockups are never used as screens.
9. **SRI.** Proposal: SRI on the import map. Contrarian: not reliable. Executor: the pin is
   enough. **Ruling:** no SRI claim. Pinned version plus a CSP with the import-map hash.
10. **Store-asset mode.** Expansionist: `?chapter=&still=1` for store screenshots. **Ruling:**
    keep `?chapter=` and `?still=1` only, because the test sweep needs frozen frames anyway.
    Transparent background and video export are postponed.

## Blind spots caught

- Rank names were never checked. (checked) The real ladder is Bronze, Silver, Gold, Platinum,
  Emerald, Diamond, Master, Grandmaster, Universal: nine ranks. Olympian is a place, not a rank.
  All callout values must be read from the captured screen, not made up.
- Do Ranked and Duels exist on this branch? (checked) Yes: `html/ranked.html`, `html/duels.html`
  and their harness pages `html/zz-violet-ranked.html`, `zz-violet-duels.html`.
- The reference image exists. (checked) `ecosystem/docs/ref/phone-reference.webp`.
- An auto-cycling reel needs a Pause control (WCAG 2.2.2), keyboard access and alt text.
- Fonts: there are no local font files in the repo (checked). The app loads Anton and Hanken
  Grotesk from Google Fonts. The site does the same, with fallbacks.
- First paint must not be blank while three.js loads: a still poster sits in the HTML.
- A texture atlas of six 1170x2532 screens would be 7020 px wide and break the 4096 px texture
  limit on many phones. Rejected.
- "Coming soon for phones" is wrong: the home-screen app exists today.
- Favicon and share picture: copy the app's HAVOC files into the site.
- Duels copy must say "pace bar" and "beat your own average". Never "handicap".

## Recommended solution

Floodlight Stage. One centred, realistic phone under a single lamp, cycling five real app screens
(six once the Stat Builder exists), led by Ranked. RPG-first headline that is true today. A
disabled, clearly-styled Download that turns live from `config.js`. A plain placeholder Contact.
Everything is checked first at 1280x720, then 375x667.

## FINAL DECISIONS

1. **Folder and files.** Everything in `ecosystem/website/`:
   - `index.html`, `site.css`
   - `config.js` (store links, legal links)
   - `chapters.js` (chapter data only)
   - `reel.js` (cycle, strip, pause, keyboard)
   - `phone.js` (Three.js scene)
   - `ui.js` (Download state, Contact sheet)
   - `screens/` (captured app screens), `assets/` (copied logo, icon, share picture, phone poster)
   - `directions/a-floodlight.html`, `b-rival-split.html`, `c-rank-ladder.html` (static stills)
   - `phone-test.html` (bare phone for the realism gate)
   - `tools/capture.py` (screen capture, uses `zz-part3-tools/chrome.py`)
   - `README.md` (plain English: how to open it, how to add store links)
   It never loads app JS, Supabase or `gate.js`. It does not link into the app's pages, except
   the legal links in decision 13.
2. **Brand.** Copy `photos/havoc-logo.png`, `photos/havoc.ico`, `photos/havoc-icon-180.png` and
   `photos/havoc-share.png` into `assets/` unchanged. Tokens copied by value from `css/havoc.css`:
   ground `#000`, surface `#16171B`, surface 2 `#202127`, text `#F3F1EC`, muted `#B4B6BC`,
   you `#FFB547`, them `#6E8BFF`. Display font Anton, body Hanken Grotesk, loaded with the same
   Google Fonts URL as the app (`family=Anton&family=Hanken+Grotesk:wght@400;500;600;700&display=swap`).
   Fallbacks: `Impact, "Arial Narrow", sans-serif` and `system-ui, sans-serif`. Bans: no glass blur,
   no coloured left-border cards, no emoji headings, no generic SaaS card grids, no glow beyond the
   lamp. No Apple logo and no word "iPhone" anywhere visible.
3. **Copy (exact).**
   - Headline: `LEVEL UP FOR REAL.`
   - Description: `Every workout earns rank. Climb from Bronze to Universal. Beat your own
     average in a 1v1 week against a friend.`
   - Button: `Download`, with the sub-line `Coming to the App Store and Google Play.`
   - No other marketing text in the hero.
4. **Visual directions.** Three are drawn as static stills in `directions/` (one 1440x900 frame
   each, same phone poster, same copy), so Andrija can see them.
   - **A. Floodlight Stage: chosen.** One overhead lamp cone, opacity at most 0.18. A soft floor
     pool under the phone. Black ground. It is the app's own scene language, scaled up.
   - **B. Rival Split: not the base.** The ground is amber-lit on the left, blue on the right. It
     makes the whole brand about duels. It is used only as the Duels chapter lamp (decision 7).
   - **C. Rank Ladder: not chosen.** A thin vertical light column behind the phone, marked with the
     nine rank names, lit up to the chapter. It is rejected for v1 because it reads as the visitor's
     own progress (which they do not have) and repeats the Ranked screen.
5. **Chapters.** Order, harness source, strip label and plain line:
   1. Ranked: `html/zz-violet-ranked.html`. "RANKED: nine ranks, one season a year"
   2. Workout: `html/zz-violet-workout.html`. "WORKOUT: every set saved, pre-filled"
   3. Duels: `html/zz-violet-duels.html` (a live-week state that shows both sides; use the
      harness flag that gives it, else the default). "DUELS: beat your own average"
   4. Profile: `html/zz-violet-dashboard.html`. "PROFILE: your streak and records"
   5. Home: `html/zz-violet-home.html`. "HOME: today's session, one tap"
   6. Stat Builder (only if `ecosystem/stat-builder/` has a working results screen): capture
      its results screen. "STAT BUILDER: NEW, find your starting stats". A `NEW` stamp sits on the
      strip label and in one callout. It is never called "in the app".
   Food plan, gym finder, chats and achievements are not in the reel. Chapter data lives only in
   `chapters.js`; adding a chapter is one entry plus one screen.
6. **Screen capture.**
   - `tools/capture.py` runs headless Chrome at a 390x844 viewport, device scale factor 3, giving
     1170x2532 pictures. The capture list is pinned in that one file, so recapturing is one command.
   - Hide the browser's scrollbar. Wait 1.5 s after load so motion settles, and use reduced motion
     if the page offers it.
   - Save as WebP (quality 86) if Pillow or `cwebp` is present, else JPEG (quality 88). All screens
     together must be at most 2.5 MB.
   - Each picture is checked by eye: black ground, Anton headings, amber accents. A page that fails
     is dropped from the reel. No concept-11 mockups, no hand-made screens.
   - The builder writes the real values shown on each screen (rank name, RP, duel score) into
     `chapters.js` for the callouts.
7. **Reel timing.**
   - Each chapter shows for 4.5 s, with a 600 ms change: the screen crossfades while the phone
     makes a 12 degree yaw turn and settles back.
   - Clicking or tapping a chapter jumps to it and pauses auto-advance for 12 s. The active tick
     shows a draining line while it is paused.
   - A Pause/Play button sits at the end of the strip.
   - Duels chapter: the lamp is split amber left, blue right, fading in and out over 600 ms.
   - Keyboard: Left and Right arrows move between chapters when the strip has focus.
   - Only chapter 1's screen loads before first paint; the rest load after the page is idle.
8. **Callouts (desktop only).** At most 2 at a time, on the right side, beside the phone.
   - Plain `#16171B` tiles, 1px `rgba(243,241,236,.08)` edge, 14px radius. No blur, no glow, no
     coloured left border.
   - Each callout quotes a real value from the current screen (for example the rank name and RP
     shown there), with one short plain line under it. No marketing claims.
   - They enter 300 ms after the screen change with an 8px rise. They are hidden on phones.
9. **3D phone (`phone.js`).**
   - Three.js `0.170.0` via an import map: `https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js`
     and addons from `.../three@0.170.0/examples/jsm/`. Nothing else external except fonts.
   - Built in code, no GLB file. Real proportions 71.5 x 147.6 x 8.25 mm. Body: an extruded
     rounded rectangle with a bevel. Frame: titanium `MeshPhysicalMaterial` (metalness 1,
     roughness about 0.35). Front: clearcoat glass. Also the Dynamic Island, a camera bump with
     three lenses, side buttons, and the antenna split lines on the band.
   - Screen: a rounded-rect `ShapeGeometry` matching the display corner radius, using
     `MeshBasicMaterial` with `toneMapped: false`, sRGB colour space and maximum anisotropy.
   - Light: `RoomEnvironment` plus one key spotlight from above. A faint blue rim light only in
     the Duels chapter. A contact shadow on the floor.
   - Motion: idle sway of ±3 degrees yaw and ±1.5 degrees pitch over a 6 s cycle. Pointer tilt of
     up to 3 degrees on desktop only.
   - Pixel ratio is capped at 2. Rendering pauses when the tab is hidden or the canvas is off
     screen. `?chapter=<id>` opens on a chapter and `?still=1` freezes all motion.
10. **Realism gate (before any layout work).**
    - Build `phone-test.html` first: the bare phone on black, showing the Ranked screen.
    - Screenshot it at 1440x900 and put it beside `ecosystem/docs/ref/phone-reference.webp`.
    - It passes when the silhouette, corner radius, band highlight and sharp screen read as a real
      phone. Screen sharpness and the corner mask come first, then the bevel, then materials.
    - Two tries are allowed. If it still looks like a toy, ship the poster-image fallback
      (decision 11) as the main phone and log it in the hand-off.
11. **Poster and fallback.**
    - `assets/phone-poster.webp` is a still render of the phone from `phone-test.html?still=1`,
      with a transparent screen area.
    - It sits in the HTML from the start, with an `<img>` of chapter 1 behind it. The canvas fades
      in over it when the first frame is ready.
    - If WebGL fails, the poster stays and the `<img>` screens crossfade on the same timing.
12. **Download (`config.js`).**
    - Holds `{ appStore: null, playStore: null }`. Two buttons read it: a compact one in the top bar
      and the big one in the hero.
    - While both links are null: amber outline, amber text, no fill, `aria-disabled="true"`, not
      focusable as a link. Tapping shows the line `Not out yet. Store release is coming.` under the
      hero button for 3 s. No toast.
    - When one link is set, both buttons become a filled amber link to it. When both are set, the
      hero shows two store buttons. No HTML edit is needed.
13. **Contact and legal.**
    - The top bar's `Contact` opens a bottom sheet with the title `Contact`, the text
      `Contact is not set up yet.` and a diagonal-striped `PLACEHOLDER` label. No form, no email,
      no phone number.
    - A small bottom line shows `© 2026 HAVOC`, plus `Privacy` and `Terms` links read from
      `config.js` (`legal: { privacy: '/html/privacy', terms: '/html/tos' }`).
14. **Desktop layout (one viewport, no scroll from 1280x720 up).**
    - Top bar: 64px high, logo 40px on the left, Contact and Download on the right.
    - Left column, 34% wide: headline in Anton at `clamp(56px, 6vw, 104px)`, line-height 0.92.
      Description at 18px with a 32ch max width. Hero button 56px high.
    - Centre: phone height `min(78vh, calc(100vh - 64px - 72px - 32px))`. The chapter strip
      (48px) sits under it.
    - Right side, 24% wide: callouts only.
    - Bottom line: 24px.
    - Checked at 1280x720 first, then 1440x900 and 1920x1080. A scrollbar at any of these is a fail.
15. **Phone layout.**
    - Top bar 56px. Headline 40px. Description at 15px, 2 lines max. Phone at about 52% of `100dvh`.
      Then the strip (ticks only, plus the active label), then the hero button.
    - Swiping on the phone changes chapter. Callouts are hidden. The 3D stays on if WebGL2 works.
    - Must fit 375x667 with no scroll. At 320x568 a vertical scroll is allowed, but no sideways
      overflow at 320px wide.
16. **Reduced motion.** No sway, no tilt, no yaw turn. Screens change by a 300 ms crossfade.
    Auto-advance still runs and the Pause button stays.
17. **Accessibility.**
    - Chapter ticks are real `<button>`s with `aria-current` on the active one. The canvas has
      `aria-hidden="true"`.
    - Each chapter has a hidden text description of its screen. The live region announces only
      after a user click, never on auto-advance.
    - Focus outlines are visible, in amber. Text contrast is at least 4.5:1.
18. **Security and privacy.**
    - A meta CSP: `default-src 'self'`; scripts `'self' https://cdn.jsdelivr.net` plus the sha256
      of the import map; styles `'self' https://fonts.googleapis.com`; fonts
      `https://fonts.gstatic.com`; images `'self' data:`; `connect-src 'self'`; `object-src 'none'`.
    - No inline event handlers. No cookies, no analytics, no forms, no tracking. No SRI claim.
19. **Budget.** First view at most 1.2 MB transferred (three.js included, gzip). 60 fps on an M1,
    at least 30 fps on a mid-range phone. First poster paint in under 1.5 s on a local server.
20. **Testing.**
    - `zz-part3-tools/sweep.py` at 1280x720, 1440x900, 1920x1080, 375x667 and 320x568.
    - Fail on any scrollbar where none is allowed, any sideways overflow, or any console error.
    - Also test: WebGL forced off (fallback), reduced motion, keyboard-only use, `?still=1` frames
      for every chapter, the Download state with a fake link set in a test copy of the config, and
      the Contact sheet open and close.
    - An fps trace via DevTools on desktop and on a phone-sized emulation.
21. **Engines.** The site touches none of the three engines. The Stat Builder chapter is a picture
    of the standalone build, nothing more. No scores, RP or data move through the site.

## Postponed

- Store-asset export: transparent background, 15 s preview video, App Store screenshot sizes. Do
  this when store links go live; the `?chapter`/`?still` hooks already exist.
- Slow dust particles over the lamp.
- Rank Ladder (direction C) as a chapter effect, once the RPG layer is bigger.
- A link to a hosted Stat Builder (for example an `/assess` page). Only once Initiative 3 is public,
  through its own page, never through site code.
- A `webApp` link to the home-screen app. Only once guests can sign up without an access code.
- Social proof (reviews, user counts). Only with real numbers, never placeholders in the hero.
- Events and Drops chapters. Only once they exist in the app.
- Self-hosting the fonts and three.js, if the site needs to work with no CDN.
- Translations (es/fr/de).

## Rejected (with reasons)

- **A Stat Check screen on the phone.** It is a personal artifact, not an app feature. Showing it
  as an app screen misrepresents the product, and a "COMING" stamp does not undo that.
- **Headline "TRAIN LIKE IT COUNTS."** Gym-logger framing that dies with the self-improvement pivot.
- **A right-hand chapter rail.** A second nav that makes a generic three-column grid; the strip
  under the phone does the job.
- **Two phones facing off in Duels.** Scope creep, and it splits the one hero object.
- **Poster Type (a giant word behind the phone).** It fights the headline and copies the app's
  poster style; the brief asks the site not to look like an enlarged app.
- **"Locker Room Night" (phone on a bench).** A lying-down phone hides the screens, which are the
  product.
- **A texture atlas of all screens.** It breaks the 4096 px texture limit on phones.
- **CSS 3D.** No metal, no reflections, no soft shadows; it looks cheap beside the reference.
- **A downloaded GLB phone model.** It adds a file download of unknown licence. The phone built in
  code passes or fails the realism gate.
- **SRI on the import map.** Browser support is unreliable. The CSP hash plus a pinned version is
  what is claimed instead.
- **A toast on the disabled Download button.** The inline line under the button is calmer and
  says the same.
- **"Coming soon for phones."** False: the home-screen app exists today.
- **Concept-11 mockups as screens.** They are design mockups, not the app.
- **Prices on the site.** There is no live billing.
