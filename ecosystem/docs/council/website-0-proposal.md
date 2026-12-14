# Website: initial proposal for the Council (round 0)

Initiative 1: the HAVOC official website. Spec: `ecosystem/docs/BRIEF.md` 1.1 to 1.5.
Facts used: `findings/app.md` (what exists), `findings/stat-check.md` (Stat Check today).

## What to build

One standalone site in `ecosystem/website/`. Plain HTML, CSS and ES modules. No build step.
Runs from `http://127.0.0.1:8123/ecosystem/website/`. It never loads app scripts, Supabase or `gate.js`.

Files: `index.html`, `site.css`, `phone.js` (3D), `reel.js` (screen cycle, no 3D code), `config.js` (store links, contact state), `screens/*.webp` (captured app screens), `models/` (phone geometry built in code, no downloaded model).

## The one-viewport desktop composition (1280x720 up to 2560x1440)

- **Top bar, 64px:** logo `photos/havoc-logo.png` (copied, untouched) left. `Contact` text link and `Download` button right.
- **Left third:** headline in Anton, two lines, about 88px at 1440 wide: "TRAIN LIKE IT COUNTS." A 2-line Hanken Grotesk description: "Log every set. Climb a real ladder from Bronze to Universal. Beat your own average in 1v1 duels." Big amber Download button. Under it one small line: "Coming soon for phones."
- **Centre:** the 3D iPhone, about 78% of viewport height. This is the hero.
- **Right third:** a vertical "chapter rail" of 6 feature names (Home, Workout, Ranked, Duels, Profile, Stat Check). The active one is amber and has a thin progress line. Clicking one jumps the phone there. This is the scroll-free navigation.
- **Floating callouts:** at most 2 at a time, beside the phone, tied to the current screen. Example on Ranked: "10 ranks. Top 100 become Olympian." Plain dark tiles (`#16171B`), 1px hairline, no blur, no glow.
- Nothing below the fold on desktop except a 40px footer line: credits, privacy, "Placeholder" contact note.

## The screen reel (what the phone shows)

Only real features. Screens are screenshots from the fake-data harness pages (`html/zz-violet-*.html`) at 390x844, captured with `zz-part3-tools/chrome.py`, after checking they render the HAVOC Floodlight look. Six chapters, 4.5 s each, 600 ms transition (screen slides inside the glass while the phone eases 8 degrees):

1. Home: today's session at poster size, streak chain, duel card.
2. Workout: weight x reps sets, pre-filled from last time, a set tick.
3. Ranked: rank badge, RP, top 100 board.
4. Duels: you (amber) vs rival (blue) bars.
5. Profile: calendar, streak grid, trends.
6. Stat Check: a radar of the 10 stats with a clear "NEW / COMING" stamp on the screen and in the rail. It is not in the app yet, so it must never look shipped.

Food plan, gym finder and achievements stay out of the reel. They can appear as one callout each later. Six beats is the limit before it feels like a slideshow.

## Three visual directions (judged)

**A. Floodlight Stage (recommended).** Black ground. One warm overhead lamp cone above the phone, a soft floor pool under it, slow dust. It reuses the app's floodlight "photography" idea at a bigger, cinematic scale. The phone looks lit on a gym floor at night. Strong brand tie, one light source makes realistic shading easy, almost no clutter.
*Risk:* the haze can drift into "excess glow". Cap the cone at 18% opacity and keep it amber-warm white, not amber.

**B. Rival Split.** The screen is split down the middle: amber you on the left, blue rival on the right, the phone standing on the seam. Very ownable, says "competition" instantly.
*Against:* it over-sells duels, which are one feature, and the two colour fields fight the headline. Keep it for the Duels chapter only: the split tints in for those 4.5 s.

**C. Poster Type.** Giant Anton word ("HAVOC" or the chapter name) set huge behind the phone, cropped by the viewport, changing per chapter.
*Against:* bold, but it echoes the app's poster-size session name too closely (brief: do not look like an enlarged app) and hurts headline legibility. Keep only one idea: a faint outline chapter number (01 to 06) behind the phone.

Decision proposed: A as the base, B's tint for the Duels chapter, C's outline number.

## 3D approach

**Three.js r170, pinned, via import map from jsDelivr.** No React Three Fiber (needs a build). No downloaded GLB model (rule: nothing downloaded to disk, and licences are unclear). The phone is built in code: a rounded-rectangle extruded body with bevel, `MeshPhysicalMaterial` titanium frame (metalness 1, roughness 0.35), a glass front (clearcoat 1), the Dynamic Island as a black capsule, side buttons, a camera bump on the back. Screen = plane with the current screenshot as a texture, emissive so it reads bright. Lighting: one key spotlight from above (the floodlight), a dim blue rim from behind-right, a soft environment from a small generated `RoomEnvironment`. Contact shadow under the phone from a blurred plane.

Idle: plus or minus 6 degrees yaw, 2 degrees pitch, 4 s sine. Pointer gives up to 5 degrees of tilt on desktop. Reduced motion: no idle, fades instead of slides.

**Why not CSS 3D:** it cannot do real metal, reflections or soft shadows; it would look like a flat card. **Fallback:** if WebGL fails, or the device reports low memory, show a pre-rendered still of the phone (a PNG captured from the 3D page itself) with the screen as a normal `<img>` cycling on top. The reel module drives both, so the content stays the same.

Budget: under 1.2 MB first load, 60 fps on an M1 laptop, 30 fps minimum on a mid phone, pixel ratio capped at 2, render paused when the tab is hidden.

## Phone layout (designed first)

Top bar 56px: logo and Download. Headline 44px, one line of text. Phone at about 58% of screen height, centred, with idle motion but no pointer tilt. Chapter rail becomes 6 dots under the phone plus the chapter name; swipe on the phone changes chapter. Callouts hide. Contact moves into a small sheet from the top bar. Must fit 375x667 without scroll; no horizontal overflow at 320.

## Download and Contact

`config.js` holds `{ appStore: null, playStore: null }`. When a link is null the button shows the disabled state: visible, full amber outline, label "Download", small "Coming soon" under it, `aria-disabled="true"`, a tap gives a short toast. When a link is set, it becomes a real link with the store badge. One change, no HTML edits.

Contact opens a small sheet: "Contact is not set up yet." plus a striped "PLACEHOLDER" label. No form, no email, nothing sent anywhere.

## Lenses, briefly

- **Product strategy:** the site sells today's fitness core (log, rank, duel). The RPG future gets one honest beat (Stat Check, marked coming). No guilds, drops or classes shown.
- **Game design / retention:** the reel's order mirrors the loop: train, earn RP, climb, beat a rival, see your profile grow.
- **Monetisation:** no prices on the site yet (no live billing). Premium can be added later as one callout.
- **Security:** static site, no inputs, no third parties except jsDelivr and Google Fonts. Strict CSP meta; Three.js loaded with a pinned version and SRI hash if jsDelivr gives one.
- **Engines:** the site touches none of the three engines. The Stat Check screen is a picture, not a link into the assessment code.
- **Scalability:** new chapters are one entry in `reel.js` plus one screenshot.

## Risks

1. Harness screens may still show the old violet look; recapture or recreate faithfully, never invent.
2. A code-built phone can look toy-like. Mitigate with bevel detail, real-proportion numbers (71.5 x 147.6 x 8.25 mm ratio) and a side-by-side check with the reference image.
3. Do not copy Apple's logo or exact product name in marketing copy ("iPhone" stays out of visible text).
4. Social proof: none shown. If added later, it must be stamped as a placeholder.
