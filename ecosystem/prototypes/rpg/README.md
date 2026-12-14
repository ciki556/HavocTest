# HAVOC RPG prototype

This is a click-through demo. Every number in it is made up.

## How to open it

1. Start the local server from the repo folder:
   `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/prototypes/rpg/index.html
3. On a phone-sized window, use the bottom tabs. On a big screen, use the left rail.

It needs the server. Opening the file straight from the folder will not work.

The slider button at the top right opens the demo controls:

- World: "Launch week" (every guild plays its Shadow) or "Busy".
- View as: you, a player under review, or a player under 16.
- Start over: wipes everything you clicked and goes back to the start.

## Journeys to try

1. Character: Level, stats, rank, standing, and the items you wear. Tap a slot to change it.
2. Quests: pick a daily quest, tick a task, claim a finished quest. The reward moment plays.
3. Guild: search and filter guilds, open Iron Lantern, join it. Then leave it: you wait 7 days.
4. Start a guild: fill in the form. With fewer than 3 members it sits the war out.
5. War: this week's score, who has kept their week, nudges, and how it is fair.
6. War with no guild: you watch Iron Lantern's war instead.
7. Boards: Friends, Guild, Region, Global and Guilds. Tap a person to inspect them.
8. Under review: Standing shows the review and lets you ask for a check.
9. Under 16: guild search only shows invite-only guilds.

## Links you can share

Each screen has its own address. For example:

- `#/character`, `#/quests`, `#/war`, `#/rewards`, `#/standing`
- `#/guild/find`, `#/guild/new`, `#/guild/g_lantern`, `#/guild/g_lantern/members`
- `#/boards/friends`, `#/boards/region`, `#/boards/guilds`

A wrong address opens Character. A guild or war that does not exist shows a short "not found" page.

The Back button works. If a sheet is open, Back closes the sheet first.

## What is simulated

- No account, no server, no Supabase, no payments. Nothing is sent anywhere.
- The people, guilds, wars and logs are made up.
- The "backend" is a fake one with a short delay.
- Your clicks are saved in this browser only. A reload keeps them.
- The clock is fixed at Thursday 18 February 2027.
- Stats are self-reported or logged. They are not a medical test.
- Fonts come from Google Fonts, the same way the app loads them.

## Checked

- Phone sizes 320 x 568, 375 x 667 and 390 x 844, tablet 768 x 1024, and desktop 1440 x 900.
- Every button on every main screen was pressed once. None caused an error.
- The leader journey works: start a guild, simulate invites, make an Officer, remove a member.
- Keyboard: Tab stays inside an open sheet. Escape closes it.
- Reduced motion: the reward moment shows at once, with no zoom.

## For developers

- `js/progression/` is the Progression engine (levels, growth, quests, standing).
- `js/ecosystem/` is the Ecosystem engine (guilds, wars, boards).
- `js/seed/` turns the sample assessment into the starting seed. It only reads it.
- `data/` holds the made-up people and the fake backend.
- `js/ui/` draws the screens.
- Tests: `node --test ecosystem/prototypes/rpg/tests/`
- `tests/boundaries.test.js` freezes the sample assessment and runs a whole session over it.
  It fails if anything writes into it.
  It also fails if Progression imports Ecosystem, or Ecosystem imports Progression.
- `tests/contracts.test.js` checks the seed, the snapshots, the events and the rewards
  against the JSON Schemas in `ecosystem/contracts/`, using the contracts' own checker.
