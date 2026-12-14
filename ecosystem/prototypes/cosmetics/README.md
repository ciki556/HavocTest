# HAVOC Looks: the cosmetics prototype

A phone mockup of profile looks: customise, inventory, skin preview, the shop, a fake
purchase, an earned unlock, and five finished profiles to compare. Design:
`ecosystem/docs/v2/cosmetics.md`. Where the Council verdict
(`ecosystem/docs/council/v2-ecosystem.md`) says something else, the verdict wins.

Everything is sample data. Nothing is sent anywhere. There is no payment, no card field,
no account and no network call except the fonts. Your clicks are saved in this browser only.

## How to open it

1. In the BroteinSite folder: `python3 -m http.server 8123 --bind 127.0.0.1`
2. Open http://127.0.0.1:8123/ecosystem/prototypes/cosmetics/
3. The start screen lists every screen. "Reset the sample" starts again.

Screens (hash links):

| Screen | Link |
|---|---|
| Start (your public look, sample account) | `#/` |
| Customise with live preview | `#/customise` (tabs: `/background`, `/frame`, `/nameStyle`, `/title`, `/effect`, `/badge`) |
| Inventory (looks and cards) | `#/inventory` |
| Skin preview, full screen | `#/item/<item id>`, e.g. `#/item/fx-ember` |
| Shop (mockup) with the Archive | `#/shop` |
| Purchase confirmation (fake) | `#/buy/<offer id>`, e.g. `#/buy/col-night-shift` |
| Earned unlock (THE TITAN) | `#/unlock` |
| Five looks side by side | `#/looks` |
| Purchases: refund, chargeback | `#/purchases` |

## How to test it on a phone

This prototype uses no camera, motion or GPS, so plain HTTP on your own network works. It
also works over HTTPS (a self-signed local server, as for the other prototypes). Do not use a
public tunnel: it puts the whole repo folder on the internet. Steps on an iPhone:

1. Mac and phone on the same Wi-Fi. Start the server with `--bind 0.0.0.0` instead of 127.0.0.1.
   This shares the repo folder with your Wi-Fi while it runs. Stop it (Ctrl+C) when done.
2. On the phone open `http://<your Mac's local IP>:8123/ecosystem/prototypes/cosmetics/`.
3. Try: Customise, change the frame; Shop, open Night Shift, tick 18+, Buy (simulated);
   Inventory, filter Shop; Earned unlock, Type 10 squats (the crack plays); Purchases, Refund.
4. To see the trial rule: start screen, plan Trial, then Customise > Frame > Brass, then
   "See it as others do".

There is no sensor here, so there is no Simulate switch. The unlock screen simulates days
with buttons instead.

## Rules it shows (and tests)

- Five slots in v1: background, frame, title, name style, one effect (Council decision 21).
  The nameplate colour from drops Rank cards lives inside the Name slot. Badges are app
  achievements, pinned (3 at most), never a slot and never sold.
- The Earned mark comes only from a server grant of an earned item. A purchase can never
  set it, even with forged fields.
- Earned-only items (titles, badges, colours, event, boss and Mythic items) cannot be bought.
- Paid items never change stats, RP, rank, streak, duels, drop odds or boss hits. The shop
  says so at the top. Nothing is random.
- No countdowns, no end dates. After a year an item moves to the Archive and stays buyable
  at the same price.
- Trial users may try Premium looks on, but others never see them (Council decision 22).
- The mock purchase works like the future webhook: the same event id twice grants once;
  the price comes from the catalogue, never the client; a collection never costs more than
  its missing parts.
- One no-questions refund per 90 days. A chargeback revokes the items and pauses purchases.
- THE TITAN looks come from days with a counted move, never from rep totals. Moves use the
  Council's words (decision 2): `logged`, `sensor` (active minutes), `camera`,
  `self-entered`. An adapted move typed in counts. Rally taps do not count for looks.
  A camera day gives its own look ("Lens line") and nothing more.
- Flagged moves are "counted for you" (decision 15, same as the bosses mock). A look reached
  only with flagged days arrives **held**: you can wear it, others do not see it, no Earned
  mark, no crack. One more clean day makes it active (same grant, not a second one).
- Boards (the tiny size) draw only the frame, the name colour and the rank emblem. No name
  style, so paid looks never make a name stand out there (cosmetics.md section 3).

Run the checks from the BroteinSite folder: `node --test ecosystem/prototypes/cosmetics/tests/`
(55 checks: entitlements, shop, unlocks, and the card renderer in `tests/profile.test.mjs`).

## How it is built

- `js/engine/`: pure logic, no DOM. `rules.js` (every number), `entitlements.js` (own,
  wear, equip, pins, public view), `shop.js` (offers, Archive, quote, simulated buy,
  refund, chargeback, catalogue check), `unlocks.js` (boss days to grants).
- `data/items.js`: the catalogue. `data/sample.js`: Maya's sample account and the five looks.
- `js/profile.js`: the profile card at three sizes (profile, feed row, board) and thumbnails.
  It asks `partsForSize()` in the engine what each size may draw.
- `js/screens/`: one file per screen. `js/app.js`: hash router. `js/store.js`: localStorage.
- `css/looks.css`: card, frames, backgrounds, name styles, effects, marks.
  `css/cosmetics.css`: the screens.

## What is reused (not duplicated)

- **App kit**: the copy in `ecosystem/stat-builder/app/kit/` (see its SOURCE.md) is linked,
  not copied again: `havoc.css`, `havoc-motion.css`, icons, scenes, motion, the crack and
  `havoc-ui.js`. The top bar, buttons, chips, switches, lists, toasts, dialogs and the crack
  are the kit's. In the app these point at `/css` and `/js`.
- **Logo and rank emblems**: the app's own files in `photos/`, unchanged.
- **Drops mock** (`ecosystem/prototypes/drops/`), read-only:
  - `data/catalogue.js`: `SET_REWARDS`, `MYTHICS`, `NAMEPLATES`, `RANK_NAMES` become the
    frames, set titles, Mythic banners (as backgrounds) and name colours here.
  - `js/rules.js` `RANKS`, `data/people.js` `ME` (Maya), `data/sample.js` `buildSample`
    and the engine's `unlocks()`: Maya's earned frames, titles and colours are worked out
    by the drops engine from her drops season, not typed by hand.
  - `js/cards.js` `renderCard` and `css/cards.css`: the Cards part of the one inventory.
  - The idea and the effective-loadout check of `customise.js` and `profile-preview.js`.
    Their code is tied to the drops app object, so `js/profile.js` is a new renderer that
    follows the same structure. The four drops frame styles are adapted in `css/looks.css`.

## What is fake

All people (Maya, Ines, Kofi, Lena, Theo), items, prices, dates (the sample "today" is
17/03/2027, as in the drops mock), grants, purchases and THE TITAN days. The "server" that
grants earned items is a function in this folder. The purchase writes a line in
localStorage only. The 18+ tick is not stored. Share on the crack card does nothing.
Restore purchases is shown greyed (native app only). This is not legal advice.

## Open decisions (made here so the mock works; Andrija decides)

1. **Prices**: singles at $2.99, collections at $5.99 and $6.99 (Council open decision 4:
   nothing under about $2.99, bundles preferred). This replaces the lower prices in
   `cosmetics.md` section 7.
2. **Refunds**: one per 90 days (Council decision 23), not the 14 days in `cosmetics.md` 9.
3. **18+ rule**: the mock asks for a tick. How strong the real check must be is open.
4. **Premium looks after Premium ends**: hidden from the inventory here (only shown while
   Premium or a trial is on). The Council said two ownership models confuse; not settled.
5. **Mythic banners and the nameplate colour**: folded into Background and Name, so the
   loadout stays at five slots.
6. **The camera look** is a name style ("Lens line"); the Council only said "its own look".
7. **Held items** (under review) are shown to you, hidden from others, without the Earned mark.
8. **Gifting**: cut (Council). **Season pass**: none.
9. **Held looks from flagged days**: shown to you, hidden from others, until clean days are
   enough. The Council only gave the words for reps ("Counted for you"); this applies the same
   idea to looks.
10. **A chargeback after a refund**: still pauses purchases, and the refund keeps counting for
    the 90 days, so a chargeback cannot reset the refund window.
