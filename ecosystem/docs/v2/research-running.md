# Running research: steps, GPS, health data, cheating

Written 2026-12-14 for the running ideas in `BRIEF-2.md` (Feature 5).
Sources were checked on 2026-12-14. Each fact has its source link.
Some facts come from forums or bug threads, not from Apple. These are marked "(forum)".
Things we must test on a real iPhone are marked "TEST".

Each section has three parts:

- **Works now in iPhone Safari**: we can build it today, with no server.
- **Needs a backend**: it needs our server (Supabase or similar) to be real or fair.
- **Needs a native app later**: only an App Store app can do it.

---

## 1. Step counting in a web app

### Works now in iPhone Safari

- Safari gives motion data through `devicemotion` events. iOS Safari has supported the
  permission call since 14.5 ([caniuse](https://caniuse.com/mdn-api_devicemotionevent_requestpermission_static)).
- We must call `DeviceMotionEvent.requestPermission()` from a tap. A button click is fine.
  Without a tap the call fails ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static)).
- The page must be on HTTPS. `localhost` also counts as secure for testing.
- The permission is kept only for the session ([W3C issue 74](https://github.com/w3c/deviceorientation/issues/74)).
  So we ask again on each new visit. If the user taps "Cancel", Safari may not show the prompt
  again until the site data is cleared (forum: [Apple Community](https://discussions.apple.com/thread/255598032)).
  We need a clear "how to turn motion back on" help screen.
- Motion events do not work well in a cross-origin iframe. A 2025 report says events never
  arrive in an iframe on iOS 26 even after permission ([WebKit bug 301294](https://bugs.webkit.org/show_bug.cgi?id=301294)).
  The step counter must run in the top page.
- Sample rate: `event.interval` tells the real rate. WebKit caps sensor events at about 60 Hz on
  iOS (comment in [WebKit bug 145814](https://bugs.webkit.org/show_bug.cgi?id=145814), 2015).
  60 Hz is plenty for steps (people take 1.5 to 3.5 steps a second). TEST: log `event.interval`.
- **Big limit:** JavaScript stops when the screen locks or the tab goes to the background.
  WebKit does not run web pages in the background on iOS
  (comment in [WebKit bug 193946](https://bugs.webkit.org/show_bug.cgi?id=193946)).
  So web step counting only works while the page is open and the screen is on.
  It cannot count steps all day. It is a "session" counter: start, walk or run, stop.
- **Screen Wake Lock** keeps the screen on during a session. It works in Safari, and since
  iOS 18.4 it also works in home-screen web apps ([Safari 18.4 release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes),
  [WebKit bug 254545](https://bugs.webkit.org/show_bug.cgi?id=254545),
  [MDN](https://developer.mozilla.org/docs/Web/API/Screen_Wake_Lock_API)).
  The app already uses it in `js/food-cook.js` (cook mode), so the pattern is known.
  The lock is lost when the page is hidden; we must ask for it again on `visibilitychange`.
  Cost: a screen that stays on drains the battery. A dark, still screen helps.
- **Generic Sensor API** (`Accelerometer`, `Gyroscope`) is Chrome only. WebKit's position is
  "opposed" ([WebKit standards-positions #347](https://github.com/WebKit/standards-positions/issues/347), opened 2024-05-14).
  Do not plan on it. Use `devicemotion`.

**Step algorithm (peak detection).** This is the common, simple method:

1. Take `accelerationIncludingGravity` (x, y, z) and compute the length: `sqrt(x²+y²+z²)`.
   This works in any phone position.
2. Smooth it with a low-pass filter (a moving average over about 0.1 to 0.2 s).
3. Remove gravity with a slow average (about 1 to 2 s), so the signal moves around zero.
4. Count a step when the signal crosses a peak above a threshold, and at least about 0.25 s
   (running) to 0.3 s (walking) after the last step.
5. Make the threshold adapt to the recent signal, so soft walkers and hard runners both work.
6. Only start counting after about 6 to 10 steps in a steady rhythm. This drops single bumps
   and most "shake the phone once" noise.

**Accuracy from studies.** Results depend a lot on where the phone is:

- Windowed peak detection: about 95% average accuracy on a set that includes running
  ([Oxford BDI](https://www.bdi.ox.ac.uk/publication/944600)).
- Error under 3% in most positions; the back trouser pocket undercounts
  ([Cambridge, Brajdic and Harle](https://www.cl.cam.ac.uk/~rkh23/site/publication/pub37)).
- Peak detection overcounted in a jacket pocket (233 counted for 200 real) ([Sensors 2015, PMC4610469](https://pmc.ncbi.nlm.nih.gov/articles/PMC4610469/table/sensors-15-24595-t002)).
- Front pocket overcounted at all speeds in one study ([Strathclyde](https://pureportal.strath.ac.uk/en/publications/accuracy-of-step-detection-using-a-customized-mobile-phone-app/)).
- Adding the gyroscope reached about 95.7% with the phone in any position ([PMC5796454](https://pmc.ncbi.nlm.nih.gov/articles/PMC5796454)).

Plain view: expect about 90 to 97% in a steady walk or run, worse at very slow speed,
on stairs, or with the phone loose in a bag. Good enough for a game. Not good enough to call it
"measured" in the Stat Builder sense: label web steps as "phone estimate".

### Needs a backend

- Saving sessions, weekly totals, leaderboards and duels.
- Sanity checks on the server (see section 4): steps per minute, session length, daily caps.

### Needs a native app later

- All-day steps, also with the screen off or the app closed. iPhone counts steps in its motion
  chip all the time; a native app reads them with Core Motion (`CMPedometer`) or HealthKit.
- Steps from an Apple Watch.

---

## 2. GPS in the browser

### Works now in iPhone Safari

- `navigator.geolocation.watchPosition()` gives a stream of points with `coords.accuracy`
  (metres), `speed` and `timestamp`. Use `enableHighAccuracy: true` for running.
- The user must allow location for Safari. If "Precise Location" is off in iOS settings, the
  points are rough (hundreds of metres) and useless for runs. We should detect large
  `accuracy` values and tell the user how to fix it. TEST on a phone.
- **Big limit:** like motion, location stops when the screen locks or Safari or the home-screen
  app goes to the background (comment in [WebKit bug 193946](https://bugs.webkit.org/show_bug.cgi?id=193946);
  forum: [Apple forums 16596](https://developer.apple.com/forums/thread/16596)).
  So a web run needs the screen on (wake lock) and the app in front. Running with the screen
  on in a pocket can cause stray taps. A "lock screen" overlay in the app (hold to unlock) helps.
- Battery: GPS plus a lit screen is heavy. Rough guide: plan for 10 to 20% battery per hour
  (my estimate, not a measured number; TEST on a phone).

**Cleaning the points (jitter).**

1. Drop points with `accuracy` worse than about 25 to 30 m.
2. Drop the first few points while the fix settles (often the first 5 to 15 s).
3. Drop points that imply a speed above a human limit (for example over 7 m/s, about
   2:23 min/km, for normal players).
4. Ignore moves smaller than the accuracy circle when the user is standing still, or the
   distance "creeps" while you wait at a traffic light.
5. Optional: a simple Kalman filter or a moving average on the points.

**Distance and pace.**

- Distance between two points: haversine formula (Earth radius 6,371 km). Sum over clean points.
- Pace: use a rolling window (last 20 to 30 s or the last 100 to 200 m), not point to point,
  or the pace jumps around.
- Steps and GPS together give cadence (steps per minute) and stride length. These are also good
  cheat checks (section 4).

### Needs a backend

- Storing routes, privacy zones around home, sharing.
- Server re-checks the distance from the raw points, not the number the phone sends.

### Needs a native app later

- Runs with the screen locked and the phone in a pocket. A native iOS app can keep location
  running in the background with the right background mode and permission
  (Core Location). Note even native apps get cut off if set up wrong (forum: [Apple forums 844579](https://developer.apple.com/forums/thread/844579)).
- Lock-screen controls, Live Activities, audio cues while the screen is off.

---

## 3. Health platforms and third-party services

### Apple Health / HealthKit

- **Works now in iPhone Safari:** nothing. There is no web API for HealthKit.
  A user could export a file by hand, but that is not useful and is easy to fake.
- **Needs a native app later:** a native app asks the user for read access per data type.
  What we would read:
  - `stepCount` (steps, also from Apple Watch)
  - `distanceWalkingRunning`
  - `HKWorkout` (type running or walking, time, distance, energy)
  - `HKWorkoutRoute` (the GPS route, read with `HKWorkoutRouteQuery`)
    ([Apple: reading route data](https://developer.apple.com/documentation/healthkit/reading-route-data))
  - each sample's source app and device (`sourceRevision`, `device`), for trust checks
  - `HKMetadataKeyWasUserEntered`, set on entries typed by hand. It is only reliable if the app
    that wrote the data sets it ([Apple forums 811153](https://developer.apple.com/forums/thread/811153), Dec 2025).
- Apps cannot change other apps' samples; they can only add or delete their own (same thread).
- **Needs a backend:** yes, to compare and rank across players.

### Health Connect (Android)

- **Works now in a browser:** nothing. It is an on-device Android API.
- **Needs a native app later:** Android app with Health Connect: steps, distance, exercise
  sessions and exercise routes. Every record has a "recording method": automatic, actively
  recorded, or manual entry ([Android: metadata](https://developer.android.com/health-and-fitness/health-connect/metadata)).
  We can rank only automatic and actively recorded data.

### Google Fit

- The Google Fit APIs, including the REST API, end in 2026. New sign-ups closed on
  2024-05-01 ([Android: Fit migration FAQ](https://developer.android.com/health-and-fitness/guides/health-connect/migrate/migration-faq)).
  No exact end date was published as of late August 2026 ([Sahha, 2026-08-26](https://sahha.ai/blog/google-fit-api-sunset-migration/)).
  **Do not build on Google Fit.** Use Health Connect (on device) or the new Google Health API
  (cloud) ([Android: comparison guide](https://developer.android.com/health-and-fitness/health-connect/comparison-guide)).
- The old Fitbit Web API is switched off on 2026-10-30 ([Fitbit developers](https://dev.fitbit.com/build/)).

### Strava API

- **Works now in a browser (with a backend):** Strava uses OAuth 2. The user signs in on
  Strava and we get a token. The token swap needs our client secret, so it must happen on
  the server. Not possible with no backend.
- **Rate limits** (default): 200 requests per 15 minutes and 2,000 a day; reads are 100 per
  15 minutes and 1,000 a day. A new app is in "Single Player Mode": only the developer can
  connect, capacity 1 athlete, until Strava approves more ([Strava: rate limits](https://developers.strava.com/docs/rate-limits/)).
  Increases are at Strava's choice ([Strava API policy](https://www.strava.com/legal/api_policy), effective 2026-06-01).
- **Webhooks:** one subscription per app. Events: activity created, updated, deleted, and
  athlete deauthorised. The event only has IDs, so we must fetch the activity. We must answer
  within 2 seconds ([Strava: webhooks](https://developers.strava.com/docs/webhooks/)).
- **Terms (this is the main problem):**
  - A user's Strava data may be shown only to that user. Not to other users, even if it is
    public on Strava ([Strava API agreement](https://www.strava.com/legal/api), effective 2026-06-01;
    [Strava support](https://support.strava.com/hc/en-us/articles/31798729397773-API-Agreement-Update-How-Data-Appears-on-3rd-Party-Apps); first announced Nov 2024,
    [DC Rainmaker](https://dcrainmaker.com/2024/11/stravas-changes-to-kill-off-apps.html)).
  - No use in AI models (Nov 2024 change, same sources).
  - No apps that "compete with Strava or replicate its functionality" (API agreement).
  - Apps routing data through third-party middlemen are no longer supported (June 2026,
    [TechRepublic](https://www.techrepublic.com/article/news-strava-api-scraping-crackdown/)).
- **Can Strava data be used in our competitions?** My reading: a public leaderboard, a duel,
  a guild war or a world boss that shows one player's Strava km to others breaks the
  "only that user" rule. Even a hidden sum could count as "disclosing" it. The agreement does
  not talk about contests at all. **Treat it as not allowed** unless Strava gives written
  permission. Safe use: show a player their own Strava runs, and maybe use them for private
  personal quests. This needs a lawyer's check before launch. (Open decision.)

### Garmin

- Garmin Connect Developer Program (Activity API, Health API) is free for approved businesses,
  but Garmin has **paused new access requests** while it "modernises" the program, with no
  reopening date (forum and vendor reports: [Garmin forums](https://forums.garmin.com/developer/connect-iq/f/discussion/434542/garmin-connect-developer-program---access-request-rejected-without-notification/2025653),
  [Terra](https://tryterra.co/blog/garmin-connect-developer-program-pause);
  [Garmin program overview](https://developer.garmin.com/gc-developer-program/overview)).
- Needs a backend (push or pull delivery to our server). Not possible now; re-check later.
- Easier route for Garmin users later: Garmin syncs to Apple Health and Health Connect,
  so a native app reading those covers many Garmin runs.

---

## 4. Cheating: risks and what we can detect

No check is perfect. Use them as signals that lower trust, and only block on strong signals.
Big rewards (events, ranks) need more trust than small daily ones. This matches the anti-cheat
rules in the first build (`prototypes/rpg/`).

| Cheat | What it looks like | What we can check |
|---|---|---|
| Phone shaker (hand, drill, washing machine, pet) | Steps with no GPS movement | Very even rhythm (real steps vary a little); cadence outside 60 to 220 steps/min; steps with no distance (for "run" sessions); long sessions with no breaks; daily caps |
| Treadmill | Steps, no GPS movement | Real and fine: allow as "indoor", give steps credit but no distance or route credit |
| Car, bus, bike, e-scooter | Distance with too few steps | Speed above human limits; distance per step (stride) too long, e.g. over 2.5 m; steps per km far too low; smooth fast speed with no cadence |
| GPS spoofing (fake location apps, GPX files) | Perfect route, no matching motion | Web: route with no matching step data; too-smooth speed; points too regular in time. Native iOS: `isSimulatedBySoftware` exists but forums say it often misses real spoof tools ([Apple docs](https://developer.apple.com/documentation/corelocation/cllocationsourceinformation), [Apple forums 803179](https://developer.apple.com/forums/thread/803179)) |
| Edited or uploaded files | Too-good times | Server keeps raw points; server re-computes distance; reject sessions sent long after they end; on native, check `WasUserEntered` and source app |
| Fake requests to our API | Made-up numbers | Rate limits, sessions must be started and ended on the server with time stamps, server checks the sums, audit log |
| Lending the phone to a faster friend | Real data, wrong person | Hard to detect. Compare with the player's own history; flag a sudden jump in pace for review only |

Strava itself flags unrealistic speeds and GPS errors and has removed millions of
activities, but does not publish its rules ([Cycling Weekly](https://cyclingweekly.com/news/strava-clamps-down-on-vehicle-cheats-in-new-update),
[Marathon Handbook](https://marathonhandbook.com/strava-deletes-over-4-million-cheating-activities/)).
Fake-route tools exist, and they often lack heart rate and cadence ([Canadian Running](https://runningmagazine.ca/?p=76330)).
So the strongest check we have is **steps and GPS must agree**: a real run has a cadence and a
stride length that fit the speed.

Split:

- **Works now in iPhone Safari:** all the checks on the phone (cadence, stride, speed caps,
  rhythm). They are easy to bypass by a skilled cheater, because the code runs on their phone.
- **Needs a backend:** the real checks. Server re-computes from raw data, caps, rate limits,
  trust score, review queue, appeals.
- **Needs a native app later:** stronger signals (HealthKit source and device, Apple Watch
  heart rate, Health Connect recording method, App Attest / Play Integrity to prove the app
  is genuine).

---

## 5. Recommendation

### Prototype now (Safari, no backend)

1. Build a **session step counter**: a big "Start" button that asks for motion permission,
   turns on wake lock, counts steps with peak detection, and shows steps, cadence and time.
   Label it "phone estimate".
2. Add an optional **GPS mode** for outdoor runs: `watchPosition`, the jitter filter above,
   distance, rolling pace. Steps and GPS together give cadence and stride, and a simple
   "this looks like a car" warning.
3. Add an in-app "pocket lock" overlay so taps in a pocket do nothing.
4. Keep data on the phone (localStorage), with made-up friends and bosses for the game parts.
5. Tell the user plainly: keep the app open and the screen on; it stops if you lock the phone.
6. Add a debug screen showing `event.interval`, GPS accuracy, and raw counts, so Andrija can
   test on their own iPhone. Test walking, running, phone in hand, front pocket, armband.

This is good enough to test whether the running ideas are fun. It is not good enough for
fair competition with prizes.

### Native path later

1. A native iOS app (Swift, or a wrapper such as Capacitor with a HealthKit plugin) that reads
   HealthKit steps, distance, workouts and routes, and records its own runs in the background.
2. An Android app with Health Connect. Skip Google Fit.
3. Server-side validation for anything that counts in ranks, duels, guild wars or bosses.
4. Strava: only "show my own runs" unless Strava agrees in writing. Do not build competitions
   on Strava data.
5. Garmin: wait for the program to reopen; until then, reach Garmin users through Apple Health
   and Health Connect.

### Open decisions

- Should web "phone estimate" steps count for ranked RP at all, or only for personal quests?
  My suggestion: personal quests and casual events only.
- Should treadmill runs (steps, no GPS) count for distance? Suggestion: steps only.
- Strava in competitions: needs legal advice or written Strava permission.
- Human speed cap for GPS (suggested 7 m/s) and stride cap (suggested 2.5 m) need real tests.
- Battery numbers are estimates; measure them on a real phone.
