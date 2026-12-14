# HAVOC world boss prototype (THE TITAN)

A working mock of a community boss event, in the app's own look.
The camera rep counter really works: it runs MediaPipe Pose on the device.
Everything else (the other fighters, guilds, the shared health bar) is made up.

Design: `../../docs/v2/bosses.md`. Research: `../../docs/v2/research-pose.md`.
The Council decisions in `../../docs/council/v2-ecosystem.md` override both where they differ.

## What is in it

| Screen | Address | What you can do |
|---|---|---|
| Event home | `#/` | The boss, the shared health bar (updates every 10 s), today's 3 objectives, "Resting today", the community goal, the feed |
| Boss | `#/boss` | The Titan in full, its 4 phases (tap to preview each pose), the hit reaction |
| You | `#/me` | Your hits (the one number), 7 day dots, 5 milestones, today's curve, how you added hits, your sets |
| Fight | `#/fight` | Pick squat, push-up, plank or "A move I can do". Count with the camera, type it in, or "log a set" (simulated). Your own move is typed in only |
| Camera | `#/camera/squat`, `#/camera/pushup`, `#/camera/plank` | Setup drawing, camera permission, body found, 3-2-1, live count, skeleton, set summary, liveness prompt, send |
| Rewards | `#/rewards` | Tier ladder, event card print, looks, and the end result (defeated or escaped) |
| Board | `#/board` | People (by days shown up), Guilds (score out of 100 by size band), Friends |

The slider button at the top right opens **Demo controls**: move the event day, jump the boss
to a phase, change your account (counted, new, under review), end the event with each result,
start over.

## How to open it on a computer

1. From the repo folder: `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/prototypes/bosses/
3. The camera works on `127.0.0.1` (it counts as a secure page). On a computer with no camera,
   or to try it without moving, press **Simulate (no camera)** on the camera screen.

Simulate mode shows a made-up stick person and feeds the same rep counter. Buttons let you add
a full rep, a half rep, a too-fast rep, sagging hips, a second person, dim light or hidden feet,
and answer the "raise your hand" check.

## How to test it on a phone (camera needs HTTPS)

Safari only gives the camera to HTTPS pages (or localhost). `http://<your-mac>:8123` will show
the line "The camera needs a secure page" and offer Simulate. To use the real camera:

1. Make a certificate for your Mac's Wi-Fi address once (replace 192.168.1.20 with yours,
   from System Settings > Wi-Fi > Details):

   ```
   openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout ~/havoc-key.pem -out ~/havoc-cert.pem \
     -subj "/CN=192.168.1.20" -addext "subjectAltName=IP:192.168.1.20"
   ```

2. From the repo folder:
   `python3 ecosystem/prototypes/bosses/tools/serve-https.py --cert ~/havoc-cert.pem --key ~/havoc-key.pem`
   It prints the address to open, for example `https://192.168.1.20:8443/`.
   It serves only this prototype folder, not the whole repo. Anyone on the same Wi-Fi can
   reach it while it runs. Stop it with Ctrl+C.
3. On the iPhone, open that address in Safari. Safari warns that the certificate is not
   trusted. To trust it: AirDrop `havoc-cert.pem` to the phone, install the profile
   (Settings > General > VPN & Device Management), then turn it on in
   Settings > General > About > Certificate Trust Settings. Remove the profile when done.
4. Squats first: phone at hip height, 2 to 3 m away, side-on or at a slight angle.
   Push-ups and plank: phone on the floor, 1.5 to 2 m away, at your side.

Another way is a private test deploy on HTTPS. That needs Andrija's OK; nothing was deployed.

## How the camera counter works

- MediaPipe Tasks Vision **0.10.35** (pinned; the 1.x builds send usage numbers to Google),
  loaded from jsDelivr, with the **lite** pose model from Google Storage (about 17 MB in all,
  once). GPU first, CPU if the GPU fails. If it stays under 12 detections a second for 3 s it
  tries the other one once, then suggests typing the reps in.
- The video and the points never leave the page. A Content-Security-Policy in `index.html`
  only allows this server, jsDelivr, Google Storage and Google Fonts, so nothing can be sent.
  For the real app the files should be self-hosted (Council decision 15).
- `js/engine/reps.js` is pure: landmark frames in, events out. Joint angles, a 3-frame
  smoothing, two thresholds (down and up lines), a top-position start, visibility checks,
  a minimum rep time, a movement check (the whole body must move), and a form check.
  - Squat: knee angle under 105° and back over 160°, hips drop 20% of thigh length.
  - Push-up: elbow angle under 95° and back over 155°, shoulder-hip-knee line over 150°
    (so knee push-ups count the same), body closer to flat than upright.
  - Plank: shoulder-hip-ankle line over 160°, hips within 6% of the line, forearms or hands
    under the shoulders. The clock pauses after 0.5 s of bad form and says why.
- Every counted rep gets a quality score (depth, how well you were seen, body line, tempo).
  Half reps show "Not counted: go lower". Too fast, two people, low light and a body out of
  view are shown on screen and pause counting.
- Before sending: a random "raise your left/right hand" check (person's own side). Skipping
  it sends the set as "typed in" with the same hits.
- Counts are labelled **camera-counted**. They are a good guess, never proof.
- The screen stays on during a set (screen wake lock, where Safari has it).
- Leaving the screen, hiding the tab or closing the page stops every camera track, the
  detection loop, the timers and the wake lock. A set already counted stays on the summary
  and can still be sent as typed in.
- If the page crashed or reloaded while the GPU model was starting, the next visit uses CPU
  on that device (research-pose.md 1.2).

Starting values, to be tuned on real people. The counter was only tested on synthetic
landmark streams and on a fake camera with no person in it (see "Checked").

## The boss rules used (from the Council)

- Health = 160 x fighters x 0.9, rounded: 40 test fighters = 5,800.
- Daily curve: 40 hits at full, the next 80 at half (at most 80 volume hits). One daily cap of
  90 hits with the Rally hit, the same for camera, logged and typed. Typed reps are not halved.
- A weakness (x1.5) is applied before the curve. Rally is 10, x2 in the Last Stand.
- Rest taps count as showing up (2 per event without a plan) and for the shared card print.
  Looks and titles (also the Fair Share title) need 3 days with a counted move.
- "A move I can do": an adapted move, typed in. 15 reps of it does the first objective in
  every phase, it counts as a day with a move, and on 3 days it earns the All Three card.
  So ability never blocks a reward. It gets no weakness bonus.
- Shield Wall makes Rally 15 (bosses.md 2.6). The cap of 90 still holds.
- New accounts (under 7 days, demo control "New"): volume up to 40 a day, Rally on top
  (bosses.md 5.2). They see "First week: your part is smaller while we get to know you."
- Under review: "Counted for you. Waiting to join the world bar." The shared bar waits.
- The camera gives a "camera-counted" mark and one earned look ("Lens Spark"), never more hits.
- The board ranks days shown up, never hits, and only lists linked accounts 7+ days old.
- The bar is polled every 10 s; your hits show as "pending" until the next poll.
- The stumble cut reads how many fighters joined (after day 2, under 75% of the forecast).

## What is fake

- All people, guilds, friends, the feed and the community damage. The crowd hits 0 to 5 every
  10 s while the page is open (at most 10 minutes of catch-up) and leaves the last 2% to you.
- "Log a set" is simulated. There is no account, no server, no Supabase, no payments.
- Your state is saved in this browser's localStorage (`havoc-boss-proto-v1`) only.
- The event starts on the day you first open it. Dates are DD/MM/YYYY.
- Fonts come from Google Fonts, like the app.

## Tests

From the repo folder: `node --test ecosystem/prototypes/bosses/tests/`
(67 tests: reps on synthetic streams with full reps, half reps, too fast, jitter, missing
landmarks, two people, low light, knee push-ups, plank holds and a hidden tab; boss maths;
the Council fairness rules in `tests/fair.test.js` (one cap for logged, typed and camera,
the adapted move, titles need 3 days, Shield Wall, new accounts); liveness; the fake
community.) No packages needed.

## Files

- `index.html`, `css/bosses.css`, `css/camera.css`, `kit/` (exact copies of the app kit, see `kit/SOURCE.md`)
- `js/engine/` pure logic: `rules.js` (every number), `geometry.js`, `moves.js`, `reps.js`,
  `liveness.js`, `hits.js`, `community.js`, `synth.js` (synthetic landmarks)
- `js/camera/` `pose.js` (camera + MediaPipe), `sim.js`, `overlay.js`, `view.js`
- `js/screens/` one file per screen; `js/app.js` routes; `js/store.js` localStorage; `js/actions.js`
- `data/fake.js` made-up people; `tools/serve-https.py` HTTPS for phone tests

## Checked

- Every screen loaded in headless Chrome at 390 x 844 and 1440 x 900: no console errors,
  no page errors, no horizontal scroll, only the allowed hosts asked.
- Simulate flow: count squats, second person, dim light, done, liveness, send, the bar takes
  the pending hits at the next poll. Push-up and plank simulate. Rewards (defeated, escaped),
  board tabs, boss phase preview and hit reaction.
- Real MediaPipe in headless Chrome with a fake camera and software WebGL: the model loaded on
  GPU, ran at about 13 to 14 detections a second, no CSP problems; with no person it stays on
  "Looking for you…". With no WebGL at all the setup screen says so in one line and offers
  Simulate (if WebGL fails later, it stops after 20 failed frames and offers the same).
- Test run of 14/12/2026 (headless Chrome, 320 x 568, 375 x 812, 390 x 844, 1440 x 900):
  every screen and state (100 loads), no console or page errors, no sideways scroll, every tap
  target 44 px or more, no text under 11 px. Simulate ran end to end for squat, push-up and plank
  (count, half and fast reps, second person, dim light, Done, hand check, send, bar update).
  Real camera with Chrome's fake camera: the pinned model loaded from the CDN on GPU (13 to 14
  detections a second), stayed on "Looking for you…" with no person, no errors, and the camera
  track ended on leaving. Refused permission shows its own screen and Simulate still works.
  Contact sheet: `../../docs/sheets/bosses.png`.
- Fixed in that run: the Simulate toggles showed the opposite of their state (the kit also
  flipped `aria-pressed`); the ability chips on Event home and Boss changed look when tapped;
  "1 hits", "1 days" and "0 over your full part" wording; the Board tabs were 40 px tall; some
  dates and card labels were 10 px. With WebGL turned off the camera button now says so in one
  line before loading 17 MB, instead of failing after the model loaded.
- **Not checked:** a real person on a real iPhone. That is the next test.

## Open decisions

1. The angle thresholds and quality weights are starting values. Tune them with real people.
2. Squats are counted from the side or a slight angle. The research found front views better
   for squats; the 3D "world" points are used for angles to soften the camera angle, but this
   needs a real test.
3. Liveness is one hand prompt before sending. A random prompt in the middle of long sets was
   left out to keep it simple.
4. Simulated sets are sent as camera-counted (marked "simulated" in the saved details) so the
   whole flow can be tried. A real engine refuses simulated data.
5. The phone HTTPS test uses a self-made certificate on the local Wi-Fi. A private test deploy
   is the other way and needs Andrija's OK.
6. Council decision 15 says to self-host MediaPipe already in the mock. The mock still loads
   the pinned 0.10.35 files from jsDelivr, because downloading the files into the repo
   needs Andrija's OK. The CSP limits the page to those hosts.
7. "Many Hands" (10 countries) never unlocks in the mock: the fake crowd has no countries.
8. The new-account cap of 40 a day comes from bosses.md 5.2. The Council only says "smaller".
9. Self-hosting MediaPipe (about 11 MB WASM + 5.8 MB model) for the app, with a `sw.js`
   version bump, and the app header changes (`camera=()`, `'wasm-unsafe-eval'`) are not done.
