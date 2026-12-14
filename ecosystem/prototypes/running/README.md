# HAVOC Run: the running prototype

A working mock of the Council's top 3 running ideas, on one real phone step counter:

1. **Ghost Run**: race your own earlier session. The bar shows "ahead" or "behind" in active minutes.
2. **First Run**: 9 stages from walking to 30 minutes of easy running. Sound and screen say when to run and walk.
3. **Expedition**: each session of 10+ active minutes moves you one leg on a made-up route (at most 2 legs a day). The first session reaches the first landmark.

It counts real steps on an iPhone. It also has a Simulate mode, so you can try everything on a computer.
It is a test mock, not the app. Nothing is sent anywhere.

## How to open it

1. In the BroteinSite folder, start the local server: `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/prototypes/running/
3. On a computer, pick **Simulate** on the Start screen. Pick what the made-up person does (walk, run, shake the phone, sit in a car, stand still, a machine) and a speed (1×, 10×, 30×). You can change it during the run.

## How to test it on a phone

Motion and GPS only work on a secure page (HTTPS). `127.0.0.1` on the computer counts as secure, but the phone reaching the computer over plain `http://` does not. Two ways:

- **HTTPS on your own network (no install).** Run `python3 ecosystem/prototypes/running/tools/serve-https.py` from the BroteinSite folder. The first time, it prints one `openssl` line that makes a self-signed certificate in `tools/cert/` (it never runs it for you). It serves only `ecosystem/prototypes/` (the rest of the repo, git history and the cert folder answer 404). Then open `https://<your Mac's local IP>:8443/ecosystem/prototypes/running/` on the iPhone and accept the certificate warning. TEST: check the Sensor check screen says "Secure page: Yes".
- **Any HTTPS host you already use** for test builds. Only this folder is needed.

On the phone:

1. Open the page in Safari (not inside another app: motion does not reach frames).
2. Open **Sensor check** (the sliders icon) and tap **Test motion**. iPhone asks for motion access. Tap Allow.
3. Go back, tap **Start a run**, keep **Phone sensors**, tap **Start**. Keep the page open and the screen on.
4. Walk 50 steps while counting in your head, then look at the number. Try the phone in your hand, a front pocket, a jacket and an armband.
5. Open **Sensor details** at the bottom of the run screen. It shows the sample rate, `event.interval`, the peak needed, and why steps were not counted.
6. Optional: switch on **Use GPS for distance** before Start. Try it outside.

If you tapped "Cancel" on the motion prompt, iPhone may not ask again. Delete this site's data in Settings › Apps › Safari › Advanced › Website Data, then reload.

Things to check on a real phone (I could not test these here):
- the iOS prompt appears on the Start tap, and steps count within about 5 to 10% of what you counted
- the screen stays on (wake lock); if it locks, counting stops and starts again when you come back
- sound cues with the silent switch on and off; speech ("Run now") on iOS
- slow walkers still reach 60 steps a minute (the active-minute threshold)
- battery use over 30 minutes with GPS on

## What counts, and how (made-up numbers)

The run screen and the end screen show how each session counts. These rules come from `docs/v2/running-ideas.md` with the Council's changes (`docs/council/v2-ecosystem.md`):

- **Active minute**: a whole minute with 60+ phone steps. A brisk walk counts the same as a run.
- **Run minute**: an active minute 20+ steps a minute above your own walk (learnt from your sessions). Only for fun, never for ranking.
- At most **60 active minutes a day** count toward any reward.
- A day with a **20+ active-minute session** is a cardio day. 4 in a week keep the END habit: **+1.0 END**, inside the END cap of 2.0.
- **Beat a ghost twice in a week**: +0.5 END, inside the quest cap. A single win pays nothing.
- **Level** comes from growth only (Level n to n+1 costs 2 + 0.1 × n).
- A 20+ active-minute day is a **drop day**, inside the Training drop limit of 3 a week.
- A 20+ active-minute session counts as **one workout for the kept week**, at most 2 a week (Council mock decision 9; the app needs Andrija's yes).
- **RP: none.** Phone steps pay no RP.
- **Boss hits** are shown for later (The Strider, idea 4, is not built): 1 active minute = 1 hit, on the daily curve of `bosses.md` 4.1. Hits 1 to 40 count in full, 41 to 120 at half, so at most 80. With the Rally hit the cap is 90 a day. Runs share this cap with every other kind of evidence (Council decision 13). So 60 active minutes give 50 hits.

## What is fake

- The profile behind the numbers (Level 12, 1,840 RP, 1 logged workout this week, one Training drop already). See `FAKE_PROFILE` in `js/engine/economy.js`.
- Three sample sessions on first open, marked "Sample", so there are ghosts to race. **Reset the sample** brings them back; **Delete all sessions** removes them.
- The Expedition travellers (Mila, Jonas, Ava, Kenji) and the route. They are marked "(sample)".
- Everything in Simulate mode: the motion and the GPS route are generated (`js/engine/traces.js`). The start point is an open field, not anyone's home.
- The First Run plan is our own mock plan, not advice. The copy says "Go at an easy pace. Walk whenever you need to."

Your sessions are saved in this browser only (localStorage, key `havoc-running-proto-v1`): steps per 10 seconds, metres per 10 seconds, no route and no coordinates. Every session has a delete button.

## How it is built

No build step, no installs. Plain ES modules. The fonts come from Google Fonts like the app.

- `js/engine/`: the pure logic (no DOM). Every function returns new data and never changes what it is given.
  - `steps.js`: the step counter. Magnitude of `accelerationIncludingGravity`, low-pass filter (4 Hz), a slow average as gravity, peaks above a dynamic threshold, at least 250 ms apart, held until 8 steps are steady, cadence 60 to 220 a minute. Rejects: a hard knock or shake (over 40 m/s²), mostly sideways movement, energy mostly above the step band (a fast shake), a rhythm too even for too long (a machine), and no steady rhythm (a car, a bus).
  - `gps.js`: haversine distance, accuracy filter (25 m), settling (5 s and 3 good fixes), smoothing, a speed cap of 7 m/s (5 too-fast fixes in a row = "looks like a vehicle"), and no "creep" while standing. In a vehicle it starts again from where the vehicle is, so the ride is never added later. After Pause or a locked screen it settles again, so the gap adds no distance.
  - `session.js`: steps and metres in 10-second slots, active and run minutes, vehicle minutes (a stride over 2.5 m with GPS on).
  - `ghost.js`, `firstrun.js`, `expedition.js`: the three ideas.
  - `economy.js`: how a session counts (the rules above).
  - `traces.js`: seeded made-up motion and GPS streams, for Simulate and the tests.
- `js/sensors.js`: `devicemotion` with the iOS permission on a tap, `watchPosition`, Screen Wake Lock (asked inside the Start tap, asked again when the page comes back, let go at once if the run ended while it was asked), Simulate.
- Leaving the page (closing the tab) saves what was counted and stops motion, GPS and the wake lock.
- `js/run.js`: one live session (sensor samples in, engine state out). When no motion comes for 2 seconds (screen locked), that time is left out of the session.
- `js/ui/`: one file per screen. `js/app.js`: routes and taps. `js/cues.js`: sound and speech cues.
- `kit/`: exact copies of the app's kit (`kit/SOURCE.md`). The logo is the app's own file.

## Tests

From the BroteinSite folder: `node --test ecosystem/prototypes/running/tests/`

47 checks. The step tests feed made-up accelerometer traces (walking, slow walking, running, shaking the phone, sitting in a car, a still phone, a machine) on 6 seeds each:
walking and running within 5%, slow walking within 8%, shaking and a car at most 10 steps, a machine flagged "too even", and the screen keeps saying "shaking" while a shake goes on.
GPS tests cover haversine, settling, poor accuracy, a walk and a run within 10%, no creep while standing, a car named a vehicle, and one wild jump dropped.
The GPS tests also check that a car ride followed by a walk counts only the walk, and that a pause adds no distance.
The idea tests cover active minutes, ghosts (a finish inside 5 seconds is a draw), First Run stages and cards, Expedition legs, the economy caps and the boss curve.
The run tests check that a locked screen and a pause are left out of the time.
Dates in the tests use local time, so they pass in any time zone.

The traces are synthetic. Passing them shows the logic works; only a real phone shows the real accuracy.

## Known limits

- Safari counts only while the page is open and the screen is on. All-day steps need the native app (Core Motion or HealthKit).
- An up-and-down shake at a running rhythm can still pass. The caps make it worth little (no RP, 60 minutes a day, nothing competitive).
- A phone in a swinging hand may count less (the sideways check). TEST it.
- Motion permission is asked on each visit on iOS.

## Open decisions (calls I made)

1. **Thresholds are guesses**: 60 steps an active minute, the 1.2% "too even" line, the 0.3 up-and-down share and the 1.5 fast share. They need real phone tests, including slow walkers.
2. **Expedition legs**: a leg needs 10+ active minutes, at most 2 legs a day, 30 legs with 8 landmarks. Shorter first sessions do not move you.
3. **First Run**: a session counts toward a stage when you finish the plan with 70% of its minutes active. The 9 stages are my own plan.
4. **Ghost race**: you must last 90% of the ghost's time to finish the race; the cue sounds when you are 5 active seconds ahead or behind.
5. **Run sessions for the kept week** follow Council mock decision 9 (needs Andrija's yes for the app).
6. **HTTPS for phone tests**: a self-signed certificate on the local network. Andrija may prefer another test host.
7. **Evidence words**: new sessions are saved as `sensor` or `simulated` (Council decision 2). Older saves that say `simulate` still read as simulated.
8. **Ghost draw**: a finish within 5 active seconds of the ghost is a draw, not a win, so it does not count toward the quest.

## Not in this mock yet (from the Council verdict)

- **One shared rules file** (decision 1): the numbers here still live in `js/engine/*.js`. `ecosystem/contracts/` has no `economy-rules.js` yet. When it exists, the engines should read from it.
- **The 80% floor for "your usual"** (decision 7): this mock has no duels and no ranking, so it is not used. The learnt walk only changes run minutes, which pay nothing.
- **"Unwell or injured" pause** (decision 8): not shown here. Nothing in this mock can be lost, so nothing needs excusing yet.
- **Health data** (Council blind spot 3): step curves stay in this browser only. Before any of it reaches a server it needs consent, a privacy notice and deletion.
