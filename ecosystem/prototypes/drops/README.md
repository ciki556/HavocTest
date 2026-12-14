# HAVOC Drops: the prototype

A phone mockup of the Drop System. Everything is simulated. Nothing is real, nothing is sent anywhere, and nothing goes into the app.

## How to open it

1. In the BroteinSite folder, start the local server: `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/prototypes/drops/
3. Press **Try it** to simulate days: log a workout, log habits, rest, a 4th training day, a new best, a fake jump, a duel, a rank, the end of a week.
4. Press **Screens** to jump to any screen.

Other pages:
- `styles.html`: the three card styles side by side, every kind and every print, at full size, at 72 px and in greyscale.
- `tests.html`: the rule checks, run in the browser.

To run all the checks with Node, from the BroteinSite folder: `node --test ecosystem/prototypes/drops/tests/` (41 checks: 34 rule checks and 7 contract checks).

Your clicks are saved in this browser only. **Try it > Reset the sample** starts again.

## What is in it

The screens from the Drops verdict (docs/council/drops.md):

- Your profile, with the Vault row and the count on your face (no new dock place)
- Vault: sealed drops, the 10-bar, the shelf, this week
- Open and reveal: tap to crack, one beat per print, tap to skip, a plain fade with reduced motion
- Collection: four sets with meters, filters by set and print, duplicates, Set complete with Equip
- Card detail: flip to the back, where it came from, serial, copies, Fuse with a confirm sheet, Share preview on Moment cards
- Customise: frame, title, banner, nameplate colour, 3 shelf cards, live preview
- Drop history, newest first, with Report a problem (simulated)
- Swap, marked parked, with every guard rail
- Odds, in plain words

Sample people use made-up first names only. Maya's character stats are shown read-only. Cards never change them.

## How it is built

The rules and the screens are kept apart.

- `js/rules.js`: every number (odds, caps, the bar). It lists the input events Drops may read.
- `js/engine/`: the drops engine. Pure functions, no screen code. It earns drops, picks the card, rolls the print, opens, fuses and counts sets. It never changes anything it is given.
- `data/`: the sample catalogue, people, and Maya's season. Her season is made by feeding ten weeks of made-up activity through the real engine, so everything agrees with the rules.
- `js/cards.js`: one card renderer with the three styles.
- `js/screens/`: one file per screen.
- `js/engine/contract.js`: the only door to the other systems. It reads the shared activity events (`havoc.activity-event/1`) and the rank and season milestones from the character snapshot. It writes rewards in the shared reward shape (`havoc.ecosystem-reward/1`). Drops imports nothing from the Stat Builder or the RPG engine. The Try it buttons go through this door, the same way the app would.
- `tests/cases.js`: the rule checks. Node and `tests.html` both run this one list.
- `tests/contract.test.mjs`: the contract checks. Node only, because they read the schema files. They check that no file imports another engine, that the shared example events work, and that every reward from Maya's season passes the reward schema.

The verdict asked for a folder called `ecosystem/drops/` with `data.js` and one `rules.js`. This build lives in `ecosystem/prototypes/drops/` as asked by the build step, with the rules split into `js/rules.js` (numbers) and `js/engine/` (logic).

## Choices the verdict left open

- Moment cards print as Epic and Rival cards as Rare. The verdict gave them no print, but every card face needs one.
- Earned cards also arrive sealed, so they get a reveal. They never count toward the bar, the odds or the 7-a-week cap.
- If habits come first and a workout later the same day, the sealed drop turns into a Training drop. The print stays the same.
- Serials are given when a drop is opened.
- The reveal uses its own small crack, not the app's HavocCrack, so this folder runs on its own.

## Not real

Every event the mockup makes is marked simulated. The contract door refuses simulated events unless it is told it runs in the prototype. The roll is a plain hash, not the server secret. Swap moves cards only inside this mockup. Report a problem sends nothing. The share picture is a preview only. This is not legal advice.
