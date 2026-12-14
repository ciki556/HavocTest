# Research: camera rep counter, live boss events, cosmetic purchases

Written 2026-12-14 for the second brief (`docs/BRIEF-2.md`, Feature 6 and Feature 7).
All web sources were read on 2026-12-14 unless a line says otherwise.
Facts I checked myself (package versions, file sizes, code inside packages) say "checked".
Nothing here was run against Supabase, Stripe or Apple. No SQL was run.

## 0. The short version

- Use **MediaPipe Tasks Vision, Pose Landmarker, lite model**, in the browser, on the phone.
  No video and no pictures leave the phone.
- **Pin version `0.10.35`**, not the newest `1.4.0`. Every `1.x` version has a built-in usage
  logger that sends metrics to Google. `0.10.35` does not (checked, section 1.3).
- Count reps with **joint angles + two thresholds (hysteresis) + a small smoothing filter +
  visibility checks**. This is the common, proven method. Accuracy is good in a good camera
  position and drops fast in a bad one (section 2.4).
- Camera reps can be faked. Call them **"camera-counted"**, never "verified". Use liveness
  prompts, plausibility limits and server-side caps. Give camera reps a fair weight, not the
  final word (section 3).
- The **boss health bar** is worked out on the server. Clients send small rep summaries to a
  database function with caps. The server sends the health number to everyone every few
  seconds through Supabase Realtime Broadcast (section 5).
- **Cosmetics on the web:** Stripe Checkout, the same pattern the app already uses for the
  week saver. **Native later:** Apple In-App Purchase is required for digital cosmetics
  (guideline 3.1.1). On the US storefront the app may also link to the web shop
  (section 6).
- **Two blockers in the live app** before the camera can ever work there (section 7):
  the app's headers say `camera=()` and its CSP has no `'wasm-unsafe-eval'`.

---

## 1. Pose estimation in the browser

### 1.1 MediaPipe Tasks Vision, Pose Landmarker (the pick)

- Google's current web pose library. Package `@mediapipe/tasks-vision`, licence Apache-2.0.
- Finds 33 body points per person. Each point has `x`, `y`, `z`, `visibility` and `presence`
  (both 0 to 1). It also gives "world" points in metres around the hip centre.
- Points we need: shoulders 11/12, elbows 13/14, wrists 15/16, hips 23/24, knees 25/26,
  ankles 27/28. Left and right are the **person's** left and right, not the screen's.
- Options: `numPoses` (default 1), `minPoseDetectionConfidence`, `minPosePresenceConfidence`,
  `minTrackingConfidence` (all default 0.5), `delegate: "CPU" | "GPU"`,
  `runningMode: "IMAGE" | "VIDEO"` (checked in `vision.d.ts`).
- Live camera use: `runningMode: "VIDEO"` and `detectForVideo(video, performance.now())`
  once per frame. The docs say it can run in a web worker so the page stays smooth.

**Versions on npm / jsDelivr (checked against the npm registry):**

| Version | Released | Usage logger to Google | WASM file size |
|---|---|---|---|
| 0.10.35 | 2026-04-27 | none found | 11.2 MB (also a no-SIMD build) |
| 1.0.1 | 2026-07-31 | yes | — |
| 1.3.0 | 2026-12-03 | yes | — |
| 1.4.0 (latest) | 2026-12-11 | yes | 14.8 MB (no no-SIMD build) |

Nightly builds (`1.4.0-rc.2026121x`) come out almost every day. Never use `@latest`.
Google's own guide uses `@latest` in its example. We should not copy that.

**Models (checked: all three URLs answer HTTP 200, sizes from the server):**

| Model | Size | URL |
|---|---|---|
| lite | 5.8 MB | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` |
| full | 9.4 MB | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task` |
| heavy | 30.7 MB | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task` |

- The files were last changed in April 2023. They are stable.
- Google's pose page now links copies on Hugging Face
  (`huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite/...`). The Google Storage
  links still work. For the real app we should **copy the model and WASM into our own site**
  so no third party sees the request at all.
- Heavy (30 MB) is too big and too slow for phones. Full is a fallback for good phones if
  lite misses points. Lite is the default.

### 1.2 GPU and WASM on iPhone Safari

- `delegate: "GPU"` uses WebGL2 in Safari. `delegate: "CPU"` uses WebAssembly with SIMD.
- Known problems found:
  - WebKit bug 321693 (filed 2026-08-13): on an iOS 27 beta, the Safari GPU process crashed
    when a camera video was hidden while an MP4 started. The test case was PoseLandmarker
    0.10.32 with the GPU delegate. Marked fixed (duplicate of 321571).
    https://bugs.webkit.org/show_bug.cgi?id=321693
  - MediaPipe issue 6142: GPU results were wrong on iOS Safari for the image segmenter, while
    CPU was right. Not pose, but the same GPU path. https://github.com/google-ai-edge/mediapipe/issues/6142
  - Apple forum and WebKit reports describe GPU-process crashes on iOS 26.x for heavy WebGL/
    WebGPU pages. https://developer.apple.com/forums/thread/822200
  - A developer write-up says a native iPhone 12 dropped from about 30 to 18 fps after about
    8 minutes on GPU because of heat. Native, not Safari, not independently checked.
    https://dev.to/diyoraharshit52/mediapipe-on-ios-what-the-docs-leave-out-22bl
- **What this means for us:** try GPU first. If creating the task fails, or the page crashes
  and reloads, or the speed is poor, fall back to CPU and remember the choice on the device.
  Never hide the `<video>` with `display:none` while the camera runs (use opacity or move it
  off screen). Keep sessions short (a set is 30 s to 2 min anyway).
- Camera rules in Safari: `getUserMedia` only works on HTTPS or `localhost`. It works in a
  home-screen app too. The video element needs `playsinline` and `muted`, or iPhone opens it
  full screen.

### 1.3 Privacy note: the 1.x usage logger (important)

- I read the code of `vision_bundle.mjs` in 1.4.0. When a task is created it starts a logger.
  The logger collects task type, running mode and timing numbers. Every 60 seconds it POSTs
  them to `https://odml.pa.googleapis.com/v1/log` with an API key that is built into the WASM.
  It does not appear to send pictures. I found no switch to turn it off.
- The same code exists in 1.0.1 and 1.2.3. It does not exist in 0.10.34 or 0.10.35 (checked
  by searching each bundle for that address).
- Google's MediaPipe privacy page (last updated 2026-06-05) says the Tasks APIs "send metrics
  about the performance and utilization" to Google. It says input images and video stay on
  the device. It puts the job on the app maker: we must get "informed consent" from users
  where the law asks for it. https://developers.google.com/edge/mediapipe/solutions/privacy
- **Decision for the prototype:** pin `0.10.35`. Also add a CSP meta tag whose `connect-src`
  only allows jsDelivr and Google Storage, so nothing else can be called even by mistake.
  For the real app: self-host the files, keep `connect-src` tight, and only move to 1.x after
  a privacy decision (open decision 2).

### 1.4 TensorFlow.js MoveNet and BlazePose

- Package `@tensorflow-models/pose-detection` 2.1.3, last release 2023-08-29.
  TF.js `@tensorflow/tfjs` 4.22.0, last release 2024-10-21 (checked on npm).
  It still works, but it has had no release for over two years.
- MoveNet: 17 points (no hands or feet detail), very fast. The maintainers say "50+ fps on
  modern laptops and phones" (their claim). Two sizes: Lightning (fast) and Thunder (better).
  https://www.npmjs.com/package/@tensorflow-models/pose-detection
- BlazePose in TF.js: the same 33 points as MediaPipe. Google's 2021 table: iPhone 11 with
  TF.js WebGL ran lite at 34 fps and full at 30 fps. The MediaPipe runtime had no iOS Safari
  support then. Old numbers, older library.
  https://blog.tensorflow.org/2021/05/high-fidelity-pose-tracking-with-mediapipe-blazepose-and-tfjs.html
- Known iOS problem: TF.js issue 8733 reports failures on iOS 26.3 Safari that do not happen
  on desktop. https://github.com/tensorflow/tfjs/issues/8733
- **Verdict:** the backup plan if MediaPipe fails on some iPhones. MoveNet Lightning is a good
  "slow phone" option. Not the first pick, because it is not maintained.

### 1.5 Other options

- **Apple Vision framework** (`VNDetectHumanBodyPoseRequest`, native iOS only): fast, no
  download, on device. The best choice once HAVOC is native. Not usable in Safari.
- **ML Kit Pose Detection** (Google, native Android/iOS): native only.
- **ONNX Runtime Web / YOLO-pose models:** possible, but larger, and licences vary
  (Ultralytics YOLO is AGPL, which we should avoid). Not worth it now.
- **Third-party SDKs:** see section 4.

### 1.6 Speed on iPhones

- I found **no current, trustworthy Safari benchmark** for Pose Landmarker on iPhones.
  The numbers above are old (2021) or native.
- Reasonable expectation (my estimate, to be measured): lite runs at 20 to 30 detections per
  second on a recent iPhone, slower on old ones and after heat.
- Rep counting does not need 30 fps. Push-ups and squats take about 1 to 3 seconds each.
  **12 detections per second is enough** to count them. Under 10 it starts to miss fast reps.
- The prototype must **measure and show** its own speed (section 8), so Andrija can test on
  real phones.

---

## 2. Rep counting methods

### 2.1 The standard method: angles + state machine

1. Read the points each frame.
2. Work out one or two joint angles from three points (for example shoulder-elbow-wrist).
3. Smooth the angle.
4. Move through states with two thresholds: `UP` → `DOWN` when the angle goes below the
   "down" line, `DOWN` → `UP` when it goes above the "up" line. One full cycle is one rep.
5. The gap between the two lines (hysteresis) stops jitter from counting extra reps.

Almost every open-source counter works this way. Google's own BlazePose write-up shows
push-up and squat counters built on it.

### 2.2 Exercise rules for the prototype (starting values, to be tuned)

| Exercise | Main angle | Down when | Up when | Form check (rep counts only if true) |
|---|---|---|---|---|
| Push-up | elbow (shoulder-elbow-wrist) | < 95° | > 155° | body line shoulder-hip-ankle > 150°; shoulders moved down by at least 15% of torso length |
| Squat | knee (hip-knee-ankle), plus hip angle | knee < 105° | knee > 160° | hips moved down by at least 20% of thigh length; both feet visible |
| Plank (hold) | body line shoulder-hip-ankle | — | — | line 160°–195° and elbows under shoulders; time runs only while true |

- Use the side of the body with the higher `visibility`. If both are good, average them.
- Plank: the timer pauses if form breaks for more than 0.5 s, and resumes when it returns.
- These numbers are starting points only. They must be tested and tuned on real people.

### 2.3 Smoothing and visibility

- **Smoothing:** a One Euro filter (good for live tracking: smooth when still, fast when
  moving) or a simple moving average over 3 to 5 frames. Smooth the angle, not every point.
- **Visibility gate:** only use a point when `visibility` > 0.6 (start value). If a needed
  point is missing for more than about 0.5 s, pause counting and show "Move so we can see your
  whole body".
- **Timing gate:** a rep shorter than 0.5 s (push-up) or 0.7 s (squat) is not counted. This
  stops jitter and bouncing. `rep-counter` style projects use a 300 ms debounce for the same
  reason.
- **Partial reps:** because a rep needs both the down line and the up line, a half rep never
  counts. Show "Go a bit lower" when the angle turns around above the down line.

### 2.4 Accuracy reported

- **JMIR mHealth 2026 (camera position study):** push-ups and squats filmed from 12 phone
  positions, about 1,320 reps per exercise. Push-ups were counted best from a **diagonal view
  at 90 to 180 cm** (up to 85.7% detected, mean error 0.28 reps) and worst from the front at
  360 cm. For squats, **front views were clearly better than side views** at every distance.
  https://mhealth.jmir.org/2026/1/e82412 (abstract read through search; the full page did not
  load for me)
- **Scientific Reports 2025 (Essex):** an angle-based MediaPipe counter; reports high accuracy
  and better results than RepNet, a video model. Exact numbers not read.
  https://repository.essex.ac.uk/42394/1/s41598-025-29062-7.pdf
- **arXiv 2411.11548 (2024):** BlazePose-based system, over 99% accuracy for *which exercise*
  it is. That is classification, not counting. https://arxiv.org/abs/2411.11548
- **PoseRAC (arXiv 2308.08632):** on the mixed RepCount benchmark, only 0.599 "off by one"
  accuracy. Shows that general video counting is hard; one known exercise with a known camera
  position is much easier. https://arxiv.org/abs/2308.08632
- **Takeaway:** good results need a guided camera position per exercise. Expect errors of
  about one rep in a set in good conditions, and much worse in bad ones.

### 2.5 Open-source rep counters

| Project | What | Licence | Notes |
|---|---|---|---|
| reevald/ai-workout-assistant | Browser app, TF.js MoveNet, push-ups and squats, angle stages + a small classifier | MIT | 237 stars, last push 2023-05-25 (checked via GitHub API). https://github.com/reevald/ai-workout-assistant |
| rep-counter (cybertroniankelvin.github.io/rep-counter) | Zero-dependency JS, angle state machine, 300 ms debounce, many exercises | page says MIT | The GitHub repo the page names (`fjogeleit/rep-counter`) returned "Not Found" today. Do not depend on it. Ideas only. |
| rootstrap-org/mediapipe-pose-demo (Hugging Face Space) | MediaPipe web demo with up/down angle stages | not checked | Useful reference for the loop. https://huggingface.co/spaces/rootstrap-org/mediapipe-pose-demo |
| quickpose/FitCount | iOS sample using the QuickPose SDK | not checked | Native, needs their SDK key. https://github.com/quickpose/FitCount |

**Decision:** write our own small counter (one file, about 200 lines). The logic is simple, and
copying unmaintained code is not worth the licence and quality risk.

---

## 3. Failure cases and anti-cheat

### 3.1 Failure cases and what we do

| Problem | What happens | What we do |
|---|---|---|
| Bad camera angle | Elbow or knee hidden behind the body; angles wrong | Per-exercise setup screen: push-up = phone on the floor, diagonal, 1 to 2 m; squat = front view, whole body in frame. A "body found" check before the set starts. |
| Partial reps | Half reps | Two-line rule (2.2). Count only full reps. Show a hint, never a penalty. |
| Several people in frame | Points may jump between people | `numPoses: 2`. If two bodies are found, pause and say "One person in the frame, please". Track the biggest body near the centre. |
| Low light | Lower confidence, jitter | If average visibility stays low, show "Find more light". Do not count in that state. |
| Body proportions | Long arms, short legs, wide body, wheelchair users | Use angles (they do not depend on size) and movement relative to the person's own torso or thigh length. Offer a short calibration rep. Offer other ways to take part (manual log with lower weight) so nobody is shut out. |
| Loose clothes, mirrors, posters | Wrong points, a second "person" | Hint on the setup screen. The two-person pause covers mirrors. |
| Slow phone | Missed fast reps | Show fps. Under 12 fps: switch GPU↔CPU, then suggest "slower reps count better". Never block an old phone. |
| Phone heats up | Speed drops after minutes | Short sets. Pause the camera between sets. |

### 3.2 Cheating and what we can (and cannot) do

We cannot make camera reps cheat-proof in a browser. A browser cannot prove the camera feed is
real. The goal is to make cheating more work than doing push-ups, and to keep one cheater from
hurting the event.

| Cheat | Defence |
|---|---|
| Upload a saved video | The counter only takes a live `getUserMedia` stream. No file input. (A virtual camera on a computer can still fake it; phones make this harder.) |
| Hold a screen or a second phone to the camera | Liveness prompts (below). A screen has a fixed frame and size; real people move closer and further. Research uses moiré patterns and screen glare to find screens, but that needs an extra trained model; not for the prototype. |
| Replay the same video again and again | Random liveness prompts at the start and once in a long set. A replay cannot answer a prompt it has not seen. |
| Shake the phone or wave arms to trigger reps | Form checks (body line, movement depth relative to body size) and the timing gate. |
| Bot-like submissions | Server caps (below). Rep times that are too regular (almost no spread) are a flag. |
| Edit the page code to send fake counts | Nothing on the client can be trusted. The server applies caps, and camera reps are labelled `camera` with their own weight. |

**Liveness prompts:** before counting, show one random prompt from a list, for example "Raise
your left hand", "Touch your head with your right hand", "Step back one step". Check it with
the points within 5 seconds. Remember the mirror: the person's left hand is on the right of a
mirrored selfie preview. Use the landmark's own left/right label, not screen sides. A fail
only means "try again". It never accuses anyone.

**Plausibility limits (server side, starting values):**

- Rep speed: push-ups no faster than about 1 rep per 0.6 s on average across a submission;
  squats about 0.8 s.
- One submission covers at most 10 minutes and at most 200 reps.
- Boss damage cap per person per day (for example 300 push-ups' worth). Reps over the cap
  still count for the person's own log, just not for the boss. This also protects people from
  overdoing it, which fits the brief ("without forcing excessive exercise").
- A sudden jump far above a person's own history is a soft flag for review, never an
  automatic ban (brief: "do not punish real users on weak signals").

**What the client sends:** per rep only start time, duration, lowest angle and average
visibility. Never video, never pictures, never the full point stream. That is enough for the
server checks and has almost no privacy cost.

**Wording:** say "camera-counted reps". Never "verified", "perfect" or "accurate" (brief).

---

## 4. Third-party APIs and their privacy cost

| Option | Where it runs | Privacy cost | Verdict |
|---|---|---|---|
| MediaPipe 0.10.35, self-hosted | Phone | None beyond our own server | **Use** |
| MediaPipe 1.x | Phone | Usage metrics to Google every 60 s; consent needed where the law asks (1.3) | Only after a privacy decision |
| MediaPipe from jsDelivr / Google Storage | Phone | The CDN sees the IP address and that the file was loaded | OK for the prototype; self-host for the app |
| QuickPose SDK (iOS) | Phone, says the vendor | SDK key, device counting by the vendor; free tier about 100 devices per month (third-party listing); paid prices not public | Not now. Native only. https://github.com/quickpose/quickpose-ios-sdk |
| PoseTracker | Phone, says the vendor | Rep counting add-on needs their API key | Not now |
| Cloud pose APIs (send frames to a server) | Their server | **Video of people's bodies, often at home, leaves the phone.** Health-like data, GDPR special care, cost per frame, lag | **Never.** It breaks Andrija's rule "No video leaves the phone". |

Note on HAVOC's own servers: we should not record or upload camera frames either. Only the
small rep summary in 3.2.

---

## 5. Real-time shared events (the boss health bar)

### 5.1 Supabase Realtime: what it offers and its limits

Three tools (https://supabase.com/docs/guides/realtime):

- **Broadcast:** send small messages to everyone on a channel. Can be sent **from the
  database** with `realtime.send(...)` or `realtime.broadcast_changes(...)`. Database
  broadcasts are private by default; clients need a policy on `realtime.messages` to receive.
  https://supabase.com/docs/guides/realtime/broadcast
- **Presence:** who is online. Per client only **5 presence calls per 30 seconds**; going over
  closes the channel. Use it only for "who is in the arena", never per rep.
- **Postgres Changes:** listen to table changes. Runs on **one thread** and checks every change
  against every subscriber's RLS. Supabase says to use Broadcast instead above about 3,000
  subscribers on the same changes. https://supabase.com/docs/guides/realtime/postgres-changes

Limits per plan (https://supabase.com/docs/guides/realtime/limits, read today):

| Limit | Free | Pro / Team |
|---|---|---|
| Concurrent connections | 200 | 10,000 |
| Messages per second | 100 | 2,500 |
| Channel joins per second | 100 | 2,500 |
| Presence messages per second | 20 | 1,000 |
| Broadcast payload | 256 KB | 3,000 KB |

Notes: limits can be raised on paid plans by asking support. Broadcast is billed per
recipient (one message to 4 listeners = 5 messages). Over the limit, clients get
disconnected and reconnect later. Another Supabase page (quotas) showed older, lower Pro
numbers (500 connections); check the dashboard before planning a real event.

### 5.2 How the boss health bar should work

1. **Client** finishes a set. It calls one database function, for example
   `submit_boss_reps(event_id, session_id, exercise, reps[])`, with the per-rep summaries.
2. **The function (server)** checks: the event is live; the person is signed in; the
   `session_id` was not used before (unique key, so a retry never counts twice); the rate
   (for example one submission per 20 s per person); the plausibility limits (3.2); the daily
   cap. It writes one row to a contributions table with `credited_reps`, `source = camera`,
   and the reason for any reduction.
3. **The total:** a small `boss_state` row keeps `damage_total`. The function adds to it in
   the same transaction. If that single row ever becomes a bottleneck, split it into 10 rows
   and add them up (a common Postgres trick), or let a timer job add up new rows every few
   seconds.
4. **The broadcast:** a timer job (pg_cron, every 3 to 5 seconds) reads `boss_state` and
   sends **one** Broadcast message with health, phase and top guilds to the event channel.
   Clients never send to the channel themselves.
5. **The client** animates the bar smoothly between updates. Its own just-submitted reps show
   at once as "pending", then join the shared bar when the next update arrives.

**Why a timer and not one message per rep:** message cost is listeners × updates. With 1,000
people watching and one update every 3 s, that is about 333 messages per second. That is over
the Free limit (100) and fine on Pro (2,500). One message per rep would be thousands per
second.

**Rate limiting contributions:** done inside the database function (per person per time
window, per submission size, per day). Supabase Auth also has its own rate limits, but those
do not cover our own functions. All boss numbers are worked out on the server, matching
`docs/ARCHITECTURE.md` ("Anything that counts against other people is worked out on the
server").

**Not decided here:** exact caps, phase rules and reward tiers belong to the boss design doc.

---

## 6. Secure purchases for cosmetics

### 6.1 Web: Stripe Checkout (what the app already does)

- The app already has `supabase/functions/checkout` and `supabase/functions/stripe-webhook`
  (for the week saver). The webhook checks the Stripe signature, handles each event once, and
  listens to `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.expired`, `charge.refunded` and `charge.dispute.created`. Cosmetics should
  reuse this, not build a second payment path.
- Stripe's own guide (https://docs.stripe.com/checkout/fulfillment, read today):
  - Webhooks are **required**. Do not grant items only from the success page: the buyer may
    lose the connection before it loads.
  - The grant function must be safe to run **many times, even at the same time**, for the
    same Checkout Session.
  - Handle `checkout.session.async_payment_succeeded` for slow payment methods.
  - Checkout waits up to 10 s for the webhook answer before sending the buyer back.
- Rules for us:
  - The client sends only an item id. The **server** looks up the Stripe price id. Never
    trust a price from the client.
  - **Receipts:** turn on Stripe receipt emails (Stripe sends them). We never invent emails.
  - **Refunds and disputes:** on `charge.refunded` or a lost dispute, set the entitlement to
    `revoked`. The item leaves the profile but stays in the history.
  - **Never sell random items for money.** Mystery drops stay earned only. Apple also demands
    published odds for paid random items (3.1.1), and some countries treat paid loot boxes as
    gambling.

**Entitlements table (plan only, no SQL run):**

| Column | Meaning |
|---|---|
| `id` | row id |
| `user_id` | owner |
| `item_id` | cosmetic id from the catalogue |
| `source` | `earned`, `stripe`, `apple`, `gift`, `admin` |
| `source_ref` | Stripe Checkout Session id or Apple transaction id, **unique** (stops double grants) |
| `status` | `active`, `revoked`, `refunded` |
| `granted_at`, `revoked_at` | times |
| `price_paid`, `currency` | for receipts and support |

- Clients can **read** their own rows (RLS). Only the server can write.
- Earned and paid items live in the same table, so the inventory has one source of truth.
  The UI shows "Earned" or "Bought" clearly (brief: paid clearly different from earned).

### 6.2 Native iOS later: Apple rules

- **Guideline 3.1.1:** to unlock features or content in the app (the guideline names
  in-game currencies, premium content and more) "you must use in-app purchase". Digital
  cosmetics are digital content used in the app, so **In-App Purchase is required**.
  3.1.3(g) says the same for content "experienced or consumed in an app".
- Paid random items must show the odds before purchase (3.1.1). Bought credits may not expire,
  and restorable purchases need a restore button.
- **US storefront (since 2025-04-30):** after the Epic v. Apple contempt order, Apple's
  guidelines (3.1.1(a), 3.1.3) say apps on the **US storefront** may include buttons and
  links to outside purchase methods without an entitlement. Other storefronts may not.
  https://developer.apple.com/app-store/review/guidelines/ ,
  https://www.macrumors.com/2025/05/01/apple-updates-u-s-app-review-guidelines-epic/
- **Commission on US link-outs (status as of today, from news, not legal advice):**
  - 2025-12-11: the Ninth Circuit kept the contempt finding but said Apple may charge a fee
    based on real costs, to be set by the district court.
    https://www.macrumors.com/2025/12/11/apple-app-store-fees-external-payment-links/
  - 2026-04-28: the Ninth Circuit lifted Apple's temporary stay.
    https://www.macrumors.com/2026/04/29/epic-games-wins-reversal-app-store-fee-battle/
  - 2026-08: Apple proposed about 15% on linked-out purchases. No final fee was found.
    https://www.macrumors.com/2026/08/13/app-store-fees-apple-link-outs/
  - A search summary said the Supreme Court agreed on 2026-06-30 to review the contempt
    finding. I could not confirm this on a primary source. Check again before launch.
  - So today: Apple collects no fee on US link-outs, but this may change.
- Andrija lives in Germany. EU rules (Digital Markets Act) give other options there; not
  researched in this run (open decision 6).
- **Native refunds:** Apple handles refunds itself. App Store Server Notifications V2 send a
  `REFUND` (and `REFUND_REVERSED`) message to our server; it should set the entitlement to
  `refunded` / back to `active`. (Notification names from Apple's docs as I know them; the
  Apple page did not load as text today, so check before building.)
  https://developer.apple.com/documentation/appstoreservernotifications/notificationtype
- One entitlements table for Stripe and Apple, with `source` telling them apart. A cosmetic
  bought on the web shows on the iPhone and the other way round.

---

## 7. Works now / needs a backend / needs native

| Part | Works now in Safari | Needs a backend | Needs native iOS later |
|---|---|---|---|
| Pose detection, rep counting, liveness prompts | Yes (prototype) | — | Better with Apple Vision (faster, no download, no heat issues) |
| Boss health bar, caps, leaderboards | Fake data in the prototype | Yes: tables, a database function, pg_cron, Realtime Broadcast | — |
| Cosmetic shop | Mockup only | Yes: reuse checkout + stripe-webhook, entitlements table | Yes: StoreKit + server notifications |

**Two blockers in the live app (found in `security-headers-worker.js`, not changed):**

1. Line 11: `Permissions-Policy: camera=()` turns the camera off on every page of the live
   site. The camera page would need `camera=(self)`.
2. The CSP `script-src` has no `'wasm-unsafe-eval'`. Browsers that follow CSP will refuse to
   compile WebAssembly, so MediaPipe would fail on the live site. `connect-src 'self' https:`
   is also wide; it would allow the 1.x usage logger.

The prototype runs outside this worker (local server), so it is not affected. These two lines
must change only when Andrija approves the feature for the app.

---

## 8. Concrete prototype plan

**Where:** `ecosystem/prototypes/boss/` (or wherever the boss build lands), plain HTML + one
ES module. App look from `stat-builder/app/kit/` and copied tokens from `css/havoc.css`.

**Library, exact:**

```js
import { FilesetResolver, PoseLandmarker }
  from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/vision_bundle.mjs";

const vision = await FilesetResolver.forVisionTasks(
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm");

const pose = await PoseLandmarker.createFromOptions(vision, {
  baseOptions: {
    modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    delegate: "GPU"            // on failure: create again with "CPU"
  },
  runningMode: "VIDEO",
  numPoses: 2,                 // only to notice a second person
  minPoseDetectionConfidence: 0.5,
  minPosePresenceConfidence: 0.5,
  minTrackingConfidence: 0.5
});
```

**Page CSP (meta tag in the prototype):**

```
default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval';
connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com;
img-src 'self' blob: data:; media-src 'self' blob: mediastream:; worker-src 'self' blob:
```

(To be tested on the phone; MediaPipe may need small changes here.)

**Camera:** `getUserMedia({ video: { facingMode: "user", width: { ideal: 640 },
height: { ideal: 480 }, frameRate: { ideal: 30 } }, audio: false })`. `<video playsinline
muted autoplay>`. Stop every track when the set ends or the page is hidden.

**Frame rate target:** run detection on every new video frame (use
`requestVideoFrameCallback` where it exists, else `requestAnimationFrame`, and skip a frame if
the last detection is still busy). **Target 24 detections per second, minimum 12.** If it
stays under 12 for 3 seconds, try the other delegate once. Draw at screen speed; detect at
what the phone can do.

**What the user sees, step by step (matches the brief's flow):**

1. Event screen → "Join the fight" → pick exercise (push-up, squat, plank).
2. A short note before the camera prompt: "The camera runs only on your phone. No video
   is saved or sent." Then Safari's own permission prompt.
3. Setup screen: a drawing of where to put the phone for this exercise. A body outline on the
   live preview. Status line: "Looking for you…" → "Whole body found".
4. One liveness prompt ("Raise your left hand"). Tick when done.
5. 3-2-1, then counting. On screen: a big rep number, a simple skeleton over the video (thin
   lines, app accent colour), a depth bar that fills as you go down, short hints ("Go a bit
   lower", "Keep your body straight", "One person in the frame, please", "Find more light").
   Plank: a hold timer that pauses with a reason.
6. A small corner chip with fps and CPU/GPU, for testing (can hide later).
7. "Done" → summary: reps counted, reps not counted with plain reasons (for example "3 half
   reps"), then "Send to the boss" → the health bar drops (fake backend in the prototype),
   personal contribution and a reward tease.
8. If the camera is refused or fails: a clear message and a manual entry option (marked as
   manual, lower weight in real events).

**Files (plan):** `pose.js` (load model, camera loop, delegate fallback), `counter.js` (pure:
angles, filter, state machine per exercise; easy to unit test with recorded point data),
`liveness.js`, `screens.js`, `fake-boss.js`. `counter.js` should get tests in the same style as
`stat-builder/tests/`.

**How Andrija tests on the phone:** camera needs HTTPS (or localhost). A phone opening
`http://<mac-ip>:8123` will not get the camera. Options: a self-signed local HTTPS server with
a certificate trusted on the phone, or a private test deploy. Open decision 5.

---

## 9. Open decisions

1. **Version:** prototype pins `@mediapipe/tasks-vision@0.10.35` (no usage logger). Moving to
   1.x later needs a privacy decision and maybe a consent line.
2. **Self-hosting:** for the app, copy the WASM (about 11 MB) and lite model (5.8 MB) into the
   site, and cache them in `sw.js` (with a version bump). Not done now; app files are
   read-only in this run.
3. **Weight of camera reps** vs manual logs in boss damage and in ranked items. Suggestion:
   camera reps count fully for bosses (co-op), with caps; nothing camera-only decides ranked
   placements until more testing.
4. **Daily boss cap** value (suggested start: 300 push-up equivalents per person per day).
5. **Phone testing over HTTPS:** local certificate or a private test deploy (needs Andrija's
   OK; this run did not deploy anything).
6. **EU / Germany purchase rules** for the native app (DMA options) were not researched.
7. **Supabase plan:** a real world boss with many live viewers needs Pro limits (section 5.1).
8. **Live app headers:** `camera=()` and the missing `'wasm-unsafe-eval'` must change before
   the feature ships in the app.

## Sources (read 2026-12-14)

- npm registry and jsDelivr data API for `@mediapipe/tasks-vision`,
  `@tensorflow-models/pose-detection`, `@tensorflow/tfjs` (versions and dates checked).
- Google Storage model files (HEAD requests: sizes and dates checked).
- MediaPipe Pose Landmarker: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
- MediaPipe web guide: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js
- MediaPipe privacy notice (updated 2026-06-05): https://developers.google.com/edge/mediapipe/solutions/privacy
- WebKit bug 321693: https://bugs.webkit.org/show_bug.cgi?id=321693
- MediaPipe issue 6142: https://github.com/google-ai-edge/mediapipe/issues/6142
- TF.js issue 8733: https://github.com/tensorflow/tfjs/issues/8733
- Apple forum thread 822200: https://developer.apple.com/forums/thread/822200
- Dev write-up on MediaPipe iOS (native): https://dev.to/diyoraharshit52/mediapipe-on-ios-what-the-docs-leave-out-22bl
- TF.js BlazePose blog (2021): https://blog.tensorflow.org/2021/05/high-fidelity-pose-tracking-with-mediapipe-blazepose-and-tfjs.html
- pose-detection on npm: https://www.npmjs.com/package/@tensorflow-models/pose-detection
- JMIR mHealth 2026 camera study: https://mhealth.jmir.org/2026/1/e82412
- Essex / Scientific Reports 2025: https://repository.essex.ac.uk/42394/1/s41598-025-29062-7.pdf
- arXiv 2411.11548: https://arxiv.org/abs/2411.11548
- PoseRAC arXiv 2308.08632: https://arxiv.org/abs/2308.08632
- ai-workout-assistant: https://github.com/reevald/ai-workout-assistant
- rep-counter page: https://cybertroniankelvin.github.io/rep-counter
- QuickPose: https://github.com/quickpose/quickpose-ios-sdk , https://github.com/quickpose/FitCount
- Screen-replay detection research (moiré, screen glare), seen through search only, not read in
  full: https://arxiv.org/pdf/2212.06958.pdf , https://www.eurecom.fr/publication/7153/download/sec-publi-7153.pdf
- Supabase Realtime limits: https://supabase.com/docs/guides/realtime/limits
- Supabase Postgres Changes: https://supabase.com/docs/guides/realtime/postgres-changes
- Supabase Broadcast: https://supabase.com/docs/guides/realtime/broadcast
- Stripe Checkout fulfilment: https://docs.stripe.com/checkout/fulfillment
- Apple App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple server notification types: https://developer.apple.com/documentation/appstoreservernotifications/notificationtype
- MacRumors 2025-05-01, 2025-12-11, 2026-04-29, 2026-08-13 (links in section 6.2)
