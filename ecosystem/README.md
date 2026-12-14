# HAVOC ecosystem

This folder holds the HAVOC ecosystem work: four projects from the first brief and three
prototypes from the second brief. None of them is part of the app yet.
The app build skips this folder, so nothing here reaches brotein.net.

Pictures: `docs/sheets/overview.png` (first brief) and `docs/sheets/overview-v2.png` (running,
bosses, cosmetics).

**Start here:** `docs/PROPOSAL.md` is the full proposal for the second brief (vision, the seven
features, the 10 running ideas, the Council, the 14 mockups, architecture, economy, anti-cheat,
roadmap and the open decisions).

## What was built

| Project | What it is | Finished? |
|---|---|---|
| Website (`website/`) | The public HAVOC site. One screen on a computer, a 3D phone showing the real app. | Working site. Download is off until there are store links. |
| Stat Builder (`stat-builder/`) | 50 questions that build your starting character: ten stats, a class, a character sheet. | Working app on its own. Ready to move into HAVOC. |
| Drops (`prototypes/drops/`) | Cards, drops, the Vault, Fuse, sets and cosmetics. | Click-through mockup with made-up data. |
| RPG (`prototypes/rpg/`) | Character, quests, guilds, guild wars, boards, rewards. | Click-through mockup with made-up data. |
| Running (`prototypes/running/`) | Ghost Run, First Run and Expedition on a real phone step counter, with optional GPS. | Working mock. Counts real steps on an iPhone; Simulate on a computer. |
| Bosses (`prototypes/bosses/`) | THE TITAN world boss, with a camera rep counter (squat, push-up, plank) that runs on the phone. | Working mock. The camera counter is real; the crowd is made up. |
| Cosmetics (`prototypes/cosmetics/`) | Profile looks: customise, inventory, preview, shop, a fake purchase, an earned unlock. | Click-through mockup. No payment code. |

## How to open them

1. Open Terminal in the BroteinSite folder.
2. Start the local server:
   `python3 -m http.server 8123 --bind 127.0.0.1`
3. Open these in your browser:
   - Website: http://127.0.0.1:8123/ecosystem/website/
   - Stat Builder: http://127.0.0.1:8123/ecosystem/stat-builder/
   - Drops: http://127.0.0.1:8123/ecosystem/prototypes/drops/
   - RPG: http://127.0.0.1:8123/ecosystem/prototypes/rpg/
   - Running: http://127.0.0.1:8123/ecosystem/prototypes/running/ (on a computer, pick **Simulate** before Start)
   - Bosses: http://127.0.0.1:8123/ecosystem/prototypes/bosses/ (on the camera screen, **Simulate (no camera)** works without a camera)
   - Cosmetics: http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/

Opening the files straight from the folder will not work. They need the server.
Each project folder has its own README with more detail.

## Testing on your phone

- The camera, the motion sensor and GPS only work on a secure page (HTTPS). `127.0.0.1` counts
  as secure, but only on the computer itself.
- So the server above works for the phone only for pages with no sensors (website, Stat Builder,
  drops, RPG, cosmetics), and only if it is started with `--bind 0.0.0.0` on the same Wi-Fi.
  That shares the repo folder with your Wi-Fi while it runs. Stop it with Ctrl+C when done.
- Realistic options for running and bosses:
  1. **Simulate mode on the computer.** Running and bosses both have it. It feeds the same
     counters with made-up movement. Nothing to set up.
  2. **HTTPS on your own Wi-Fi.** Each prototype has `tools/serve-https.py`, with a self-made
     certificate (see `prototypes/running/README.md` and `prototypes/bosses/README.md`). The phone
     shows a certificate warning that you accept or trust once.
  3. **A temporary HTTPS address.** For example the HavocTest Cloudflare Pages test site, if
     `ecosystem/` is ever deployed there. This needs Andrija's go-ahead. Nothing was deployed.
- Do not use a public tunnel to your computer: it would put the whole repo folder online.
- On the iPhone, open the page in Safari itself (not inside another app). Keep the screen on
  during a run: Safari stops counting steps when the screen locks.

## Where the code is

| Folder | What is inside |
|---|---|
| `website/` | `index.html`, `css/site.css`, `js/` (3D phone, chapters, Download links in `js/config.js`) |
| `stat-builder/` | The engine files at the top, the screens in `app/`, the tests in `tests/` |
| `prototypes/drops/` | `js/engine/` (the rules), `js/screens/`, `data/` (made-up people) |
| `prototypes/rpg/` | `js/progression/`, `js/ecosystem/`, `js/ui/`, `data/` (fake backend) |
| `prototypes/running/` | `js/engine/` (step counter, GPS, the three ideas, the economy), `js/ui/`, `js/sensors.js`, `kit/`, `tools/` |
| `prototypes/bosses/` | `js/engine/` (reps, hits, rules), `js/camera/` (MediaPipe, Simulate), `js/screens/`, `kit/`, `tools/` |
| `prototypes/cosmetics/` | `js/engine/` (rules, entitlements, shop, unlocks), `js/screens/`, `data/` |
| `contracts/` | The fixed shapes of data the engines hand to each other, with examples |
| `docs/` | The briefs, findings, council verdicts, the architecture, `PROPOSAL.md`, `v2/` designs and research, contact sheets |

## How the Stat Builder works

- You answer 50 screens, one at a time. Nothing tells you how many are left.
- 48 screens count toward a stat. 2 are honesty checks.
- The questions mix kinds: short at-home trials (push-ups, balance, chair stands),
  facts (how often, how long), situations, five logic puzzles and a few self-ratings.
- Every question has a way out, such as "Not possible for me". A way-out answer is left out.
  It never counts as zero.
- At the end you lock in, watch the reveal, and get a character sheet: ten stats, Body and Life
  scores, a class, strengths, weak spots with quests, notes, and "How this was worked out".
- You can share a card picture, copy your stats, or download the result. History keeps past runs.

**The ten stats:** Strength, Endurance, Mobility, Agility, Recovery (Body);
Discipline, Grit, Logic, Charisma, Creativity (Life).

## How the scoring works

- The questions are in `bank.js`. Every scoring number is in `scoring-config.js`.
  The maths is in `engine.js`. The words on the sheet are in `results-copy.js`.
  None of them touches the screen.
- Each answer gives points from 0 to 100 (a wrong puzzle gives -33, so guessing averages about
  zero). Hard facts and trials weigh more than self-ratings.
- A stat needs enough answers that count. Too few and it shows `?`, not a guess.
- **Stopping inflated answers:**
  - If your claims are much higher than your own trial results, the extra is halved.
  - Four pairs of answers that cannot both be true raise a flag. So do the two honesty checks.
  - Two or more flags make answers weigh less, and an S grade needs solid confidence.
- The same answers always give the same result. 72 tests check this.
- Every result says it is self-reported and not yet checked against real people. It is never
  a medical or fitness verdict.
- The Stat Builder never gives XP, levels, ranks or loot. It only makes the starting profile.

Moving it into the app: `stat-builder/INTEGRATION.md`.

## What the council decided

Each initiative went through the council. Each file has the first idea, the clashes, the final
decisions, and what was postponed or rejected.

| Initiative | Verdict | Main approvals | Main rejections |
|---|---|---|---|
| Website | `docs/council/website.md` | One lit phone, real app screens, Ranked first, Download off until links exist, a marked Contact placeholder | A Stat Check screen shown as an app feature, fake reviews, a downloaded phone model, prices |
| Stat Builder | `docs/council/stats.md`, review `docs/council/stats-review.md` | Ten stats half body half life, 48 + 2 screens, honesty checks, way-out answers, character sheet | Keeping Learning, a 28-day "official run", Overall shown as a Level, shuffled order, a "nearly done" hint |
| Drops | `docs/council/drops.md` | Effort picks the card and chance picks the print, one drop a day plus a weekly one, Fuse, earned cards never random | Paid drops, Shards, Uncommon tier, trading going live, daily login rewards, cards with effects |
| RPG | `docs/council/rpg.md` | Level from real growth, RP unchanged, guilds of 3 to 30, weekly wars with a Shadow opponent, three anti-cheat tiers | RP from wars, a second XP number, guild level, fingerprinting, silent flags |
| v2 ecosystem (running, bosses, cosmetics, the joined economy) | `docs/council/v2-ecosystem.md` | One rules file, one cap for all evidence, the camera as a fun mode, Crews first, running top 3 (Ghost Run, First Run, Expedition), 5 cosmetic slots, the saved week protects the streak only | Claim, Run Hour, hidden trust scores, a season pass, gifting, new currencies |

The councils sometimes disagreed with each other. The rulings are in `docs/ARCHITECTURE.md`
section 5. Some council files name old folders (`ecosystem/rpg/`, `ecosystem/drops/`).
The mockups now live in `prototypes/`.

## What to build next

1. Run the Ranked and Duels SQL on the live project. Wars and Progression depend on it.
2. Pilot the Stat Builder with 20 to 50 real people. Then set the scores against what they can do.
3. Move the Stat Builder into the app (`stat-builder/INTEGRATION.md`).
4. Check the website's 3D phone on a real laptop and a real phone (aim: 60 frames a second).
5. Pick a card style for Drops (Floodlight, Spec Sheet or Two-Ink, see `prototypes/drops/styles.html`).
6. Build Progression for real (stats that grow from logs, Level, quests) on the server.
7. Only then guilds, wars and drops.

## Known limits

- **Stat Builder:** scores are not checked against real people yet (`calibrated: false`).
  Fonts load from Google Fonts. When every score is low, the top two still show as "Strengths".
- **Website:** speed was only measured in a headless browser without a graphics card.
  Store links and real legal pages are missing. 320 px wide phones scroll down 24 px.
  It needs the internet for fonts and three.js; without it, it shows a flat phone.
- **Drops:** earned cards that are still sealed give no reward entry yet. Moment cards use the
  Epic print and Rival cards the Rare print; change this in `js/rules.js` if you want.
  Folder layout differs from the council file list.
- **RPG and Drops:** all data is made up. No server, no accounts, nothing is sent anywhere.
- **Running, Bosses, Cosmetics:** not tested on a real iPhone yet (only synthetic data, headless
  Chrome and a fake camera). Numbers live in each prototype's own rules files; the Council's
  one shared rules file is not written yet. The boss mock loads MediaPipe 0.10.35 from jsDelivr
  and Google Storage (about 17 MB once, only when the camera is used).
- **Not done yet:** your last request, "ask the questions again", needs the main session.

## Size

Lines of code, not counting test fixtures and the copied app kit: Stat Builder about 6,300,
website about 2,100 (plus 400 for the design studies), Drops about 4,200, RPG about 4,600,
contracts about 1,800 (mostly schemas and examples). The copied app kit in
`stat-builder/app/kit/` is another 5,200. The documents add about 3,500 lines.

## How to run the checks

From the BroteinSite folder (needs Node 20 or newer, nothing to install):

```
node --test ecosystem/stat-builder/tests/
node --test ecosystem/website/tests/
node --test ecosystem/prototypes/drops/tests/
node --test ecosystem/prototypes/rpg/tests/
node --test ecosystem/prototypes/running/tests/
node --test ecosystem/prototypes/bosses/tests/
node --test ecosystem/prototypes/cosmetics/tests/
node ecosystem/contracts/tools/validate.mjs
```
