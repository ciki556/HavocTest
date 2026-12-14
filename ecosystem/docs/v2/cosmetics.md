# HAVOC cosmetics: profile skins, looks and the shop (v2 design)

Written 14/12/2026 for BRIEF-2 Feature 7. This is a design doc, not code. Nothing here is built
in the app. No SQL, no Stripe call, no Apple call. Prices are ideas for Andrija to pick.

Inputs read: `docs/v2/BRIEF-2.md`, `docs/v2/gap.md`, `docs/v2/research-pose.md` (section 6,
purchases), `docs/v2/research-running.md`, `docs/council/drops.md`, `docs/council/rpg.md`,
`docs/ARCHITECTURE.md`, `contracts/ecosystem-reward.schema.json`,
`prototypes/drops/js/screens/customise.js`, `profile-preview.js`, `data/catalogue.js`,
`prototypes/rpg/data/mock-backend.js`.

---

## 0. Short version

- Cosmetics are **one loadout** on the profile. The drops prototype already owns half of it
  (frame, title, banner, nameplate colour, 3-card shelf). This doc adds the other half
  (background, avatar look, name style, one animated effect, rank effect, 3 badges, guild crest).
- **Earned first.** The best-known looks are earned: rank effects, nameplate colours, Mythic
  banners, event and boss items, guild pieces. Money can never buy these.
- **Only earned items carry the Earned mark** (a small stamped notch, see section 4). Bought
  items never do. Anyone can tell at a glance what was earned.
- **Paid** = buy once, own forever, shown in full before paying, never random, never stats.
  Single items cost less than the $3.99 saved week. A full collection costs less than one
  Premium month ($7.99).
- **No paid season pass** (section 6.3). It clashes with the no-timer rule and turns a season
  into a grind.
- **No FOMO.** No countdowns, no "only X left", no expiry. Every sold item comes back later in
  the **Archive** (not "Vault": the drops Vault already uses that name).
- Refunds: 14 days on the web, Apple handles its own. A refund removes the item.
- Gifting: not in v1. A later "Gift a look" for shop items only is sketched.
- Native app later: Apple In-App Purchase is required for these items (guideline 3.1.1).

---

## 1. What already exists (do not rebuild)

| Thing | Where | Earned from |
|---|---|---|
| Frame | `prototypes/drops/js/screens/customise.js` | Completing a card set (Iron, Linen, Season 2027, Summit) |
| Title | same | Completing a card set (Full Rack, Well Kept, Season 2027, Universal); RPG titles (Path Walker 2027, Kept 10 war weeks) |
| Banner | same | Each Mythic card (Ever-Present, Summit, Full Season, Olympian) |
| Nameplate colour | same, colours in `data/catalogue.js` `NAMEPLATES` | Each Rank card |
| Shelf (3 cards) | same | Any owned card |
| Live profile preview | `prototypes/drops/js/screens/profile-preview.js` | — |
| Guild banner pieces, war trophy pieces, honours | `prototypes/rpg/` rewards screen | Guild weeks kept 1/4/12/26/52, wars |
| "4 Premium frames" line | `prototypes/rpg/data/mock-backend.js` | Premium (rpg rule 73: 6 banner shapes, 4 frames) |
| Custom profile pictures with reports and admin moderation | the app | Upload |
| Rank emblems `photos/ranks/`, streak flames `photos/streak-*.png` | the app | Rank, streak |
| Saved week $3.99 | `html/shop.html`, off until Stripe | Bought |

Rules already set that this doc keeps (from `gap.md` section 4): nothing that wins is sold;
no item has stats or effects; no random content for money; no timers, countdowns or expiry;
no trading in v1; no new currency; rarity is always a word plus notches, never colour alone;
reduced motion gets its own version; no sound by default; one headline number per screen;
no glass blur, no excess glow, no coloured left-border cards.

---

## 2. Categories and slots

A profile has fixed **slots**. Each slot holds one item (badges and shelf hold 3). Every slot
has a free default that looks finished, so a new profile never looks broken.

| # | Slot | What it is | Free paths | Paid? | Notes |
|---|---|---|---|---|---|
| 1 | **Background** | The scene behind the profile header. Uses the app's own scene art (`scenes.js` style: dark ground, one lamp) | Card sets (each set also unlocks its matching background), bosses, events, season path | Yes, shop and Premium | Preset art only. No uploads. The name always sits on a solid plate, so contrast is safe |
| 2 | **Frame** | Ring around the avatar | Card sets (exists), rank-up milestones, bosses | Yes (Premium has 4, rpg rule 73) | Exists in drops |
| 3 | **Avatar look** | A treatment on the picture: duotone, halftone two-ink, chalk sketch, or a preset silhouette for people with no photo | Starter set of 3 free; collections | Yes | Works on the moderated photo. Never changes the photo itself |
| 4 | **Name style** | How the name is set: stencil, offset print, chalk texture, underline mark | 2 free; events | Yes | Paid styles never use rank colours. Colour comes only from the earned nameplate |
| 5 | **Nameplate colour** | Name colour | Rank cards only (exists) | **Never sold** | The rank colour is a status signal |
| 6 | **Title** | Line under the name | Sets, RPG path, wars, bosses, events | **Never sold** | A title is a claim. Claims must be earned |
| 7 | **Animated effect** | One small motion layer: floodlight sweep, chalk dust, ember drift, ink bleed | Mythic and boss top-tier items; one per season from the free path | Yes | One animated item at a time. CSS only (transform and opacity). Static under reduced motion. Paused off screen |
| 8 | **Rank effect** | A lamp treatment on the rank emblem | Season peak rank: Diamond and up get a tier, Olympian gets the two-lamp light | **Never sold** | Shows the season's **peak** rank, so a skip week never takes it away mid-season |
| 9 | **Banner** | Strip over the background | Mythic cards (exists) | Premium banner **shapes** only (rpg rule 73), never the Mythic art | |
| 10 | **Badges (3 pinned)** | Small marks for milestones | App achievements (`profiles.achievements`) | **Never sold** | **Decision:** a badge means an app achievement. This fixes the clash in `gap.md` 5. The RPG mock's `badge.first_light` becomes an achievement |
| 11 | **Shelf (3 cards)** | Drop cards on show | Owned cards (exists) | Never sold. Premium extra shelf slots were postponed in drops; this doc keeps 3 for all | Equal for everyone |
| 12 | **Guild crest** | Small chip with the guild's preset banner and its pieces | Guild weeks kept, wars (exists in RPG) | **Never sold** | Guild-paid Premium stays postponed (rpg) |

Theme families (not slots):

- **Seasonal themes.** Each season has one look family (for 2027: cold metal and amber). Free:
  season set frame, season background from the free season path step 8. Paid: one seasonal
  collection (background, avatar look, name style) in the same family.
- **Event cosmetics.** Bosses and events (e.g. THE TITAN) give a background, a frame and a
  title, stamped with the year: "Titan 2027". A rerun gives "Titan 2028". Earned only.
- **Guild cosmetics.** Banner pieces, war trophies, crest. Earned by the guild, worn by members.

Never: hitboxes, auras that hide others, sounds, items that change a score, a bigger name on
leaderboards, anything that blocks another person's content.

---

## 3. What makes a profile recognisable

People see your profile at three sizes. Each size has a fixed short list of what shows, so
looks stay readable and fair.

| Size | Where | What shows |
|---|---|---|
| **Full** | Your profile, a friend's profile | Background, banner, avatar look + frame, name style + nameplate colour, title, rank emblem + rank effect, 3 badges, guild crest, shelf, Earned marks |
| **Row** (about 56 px tall) | Feed, guild roster, duel card | Avatar look + frame, name style + nameplate colour, rank emblem, one Earned mark if any |
| **Tiny** (about 40 px) | Leaderboards, boss board | Frame, nameplate colour, rank emblem. Nothing paid but the frame |

Rules:

1. Leaderboards stay plain. Paid looks never make a name bigger or brighter there.
2. The identity is built from **one signature item** you pick (any slot). It is shown first in
   rows and on share pictures. This is how people remember you without an overloaded profile.
3. At most one animated layer. The rest is still. This keeps iPhone Safari smooth and keeps
   the profile calm.
4. The earned layer (title, rank effect, nameplate colour, badges, crest) sits in the same
   place on every profile. Paid items change the scene, not the facts.

---

## 4. Earned vs bought: how you can tell

- **The Earned mark.** A small stamped notch with the word EARNED, like the print notches on
  cards. It is printed on the item in the inventory and next to it on the full profile.
  Readable without colour and at 72 px.
- **Only items granted through `havoc.ecosystem-reward/1` can carry it.** That contract already
  says "nothing buys it". Bought and Premium items live in a separate record (section 9), so
  the mark cannot be faked by a purchase, by code or by a refund trick.
- Tap any item on someone's profile: the detail sheet says where it came from.
  "Earned: Titan 2027, took part on 4 days" or "From the shop" or "Premium".
- **Earned-only slots:** title, nameplate colour, rank effect, badges, guild crest, Mythic
  banners, event and boss items. These carry status, so money never touches them.
- **Paid items look different on purpose.** Paid art uses its own style family ("Studio"):
  flat shapes, two inks, no lamp. Earned art uses the Floodlight lamp scenes. A paid item never
  copies an earned item's look.
- Free must be desirable. Every paid collection ships with a free sibling item in the same
  family, earned through the season path or an event. At least half of each season's new
  items are earnable.

---

## 5. Free paths

| Path | What it gives | Link to the rest of HAVOC |
|---|---|---|
| **Challenges** (RPG quests, season path) | Season background (step 8), name style (step 4), title "Path Walker 2027" (exists) | Progression growth, never RP |
| **Rank ups** | Nameplate colour (exists), rank effect at season peak Diamond, Master, Grandmaster, Universal, Olympian; a frame at Platinum | Ranked RP lines unchanged |
| **Bosses** | Participation tiers: take part on 1 day = name style, 3 days = background "Titan 2027", 5 days = frame; boss defeated = title "Titan Breaker 2027"; boss escapes = everyone keeps their tier items, only the title waits for the rerun | Tiers count days you showed up, not total reps (averages, not totals). Daily cap so nobody is pushed to overdo it |
| **Collections** (drops card sets) | Title + frame (exists) + the matching background (new) | `drops.md` rules 42-45 |
| **Events** (community, running) | Event-stamped items, e.g. a running event route background | Running doc decides the activity; cosmetics only receive the reward |
| **Guild achievements** | Banner pieces 1/4/12/26/52 (exists), war trophies, crest frame at 26 Guild weeks kept | `rpg.md` rules 39-40 |
| **Starter** | 3 avatar looks, 2 name styles, Plain frame, 2 backgrounds | So a new profile already looks good |

High-value earned items (boss top tier, Olympian, Mythics) follow the anti-cheat tiers in
`rpg.md` rules 62-66. A held item shows "Under review" with "Ask for a review". It is never
called a ban. If fraud is confirmed, the item is removed and a line stays in history.

---

## 6. Premium paths

### 6.1 Direct purchase (the shop)

- Buy once, own forever. One item or one collection. Shown in full (all slots, animated and
  reduced-motion versions, on your own profile) before paying.
- Never random. No mystery boxes for money. Odds pages are not needed because nothing is random.
- No currency. Prices are in real money only. No "gems". (Rule: no new currency.)

### 6.2 Premium collections (for subscribers)

- Premium already promises cosmetics (rpg rule 73: 6 banner shapes, 4 frames). This doc adds:
  one **Premium collection** each season (background, avatar look, name style, effect).
- Premium items can be worn while Premium is active. If Premium ends they stay in the
  inventory marked "Premium" and come back when you subscribe again. Nothing is deleted.
- Old seasons' Premium collections stay in Premium. A new subscriber gets all of them, so
  nobody is pushed to "subscribe now or miss it".
- During the 7-day trial, Premium items can be tried on in preview, and worn.

### 6.3 Season pass: recommendation **no**

A season pass is a paid track you must play through before the season ends. Problems:

1. It is a countdown. The councils banned timers, expiry and "every day of the season" goals.
2. It pays people to train more to finish the track. "Training more must never earn more."
3. It hides content behind grinding after paying, which feels bad when someone is ill or
   injured.
4. It would be a third paid thing next to Premium and the shop. Too much.

What we do instead: the **free season path already exists** (RPG, 8 steps). Premium adds the
season's Premium collection with no track. If Andrija still wants a pass later, it needs its own
Council and must at least: unlock everything on purchase or by kept weeks only, never expire,
and return in the Archive.

### 6.4 Limited editions

- "Limited" means **year-stamped**, not scarce. "Night Shift 2027" is sold in 2027. In 2028 it
  goes to the Archive and can be bought again, still stamped 2027.
- No numbered copies for paid items. No "only 500 made". Serial numbers stay on earned cards.
- Earned event items are different: they are not sold ever. A rerun gives a new year stamp, so
  the 2027 version keeps its story and newcomers still get their own.

---

## 7. Price ideas

Anchors: Premium $7.99 a month or $59.99 a year (7-day trial). Saved week $3.99, which buys a
real benefit (a paused week). Rule of thumb: **a look never costs more than the saved week, and
a full collection never costs more than one Premium month.**

| Item | Idea | Why |
|---|---|---|
| Name style | $1.49 | Small item |
| Avatar look | $1.99 | |
| Frame | $1.99 | |
| Background (still) | $2.49 | |
| Animated effect | $2.99 | Most work to make |
| Collection (background + avatar look + name style + frame) | $5.99 | Below one Premium month |
| Seasonal collection (adds an effect) | $6.99 | Still below $7.99 |
| Archive item | Same price as when new | No "last chance" pricing, no "back for a limited time" |

- Apple price points end in .99 or .49 in the US store, so these map directly.
- No discounts with timers. No bundles that only make sense with a timer.
- Premium subscribers get no shop discount in v1 (keep it simple). Open decision.
- A spending cap for safety: one purchase screen at a time, and a monthly total shown in
  Settings > Purchases. No streak of purchases is ever rewarded.

---

## 8. FOMO rules (all of them must hold)

1. No countdowns, "ends in", "only today", "only X left", or red dots on the shop.
2. No push messages about the shop. Never.
3. The shop is not on the dock and not on Home. It opens from Customise ("Shop" link) and from
   Profile. Drops rule 65 style: no new dock place.
4. Every sold item returns in the **Archive** after its year. The Archive is always open.
5. The shop shows "In the shop since DD/MM/YYYY", never an end date.
6. Earned event items are never sold, so money cannot replace showing up.
7. If you missed an event, its rerun gives you a chance at the next year's stamp.
8. No "complete the set" pressure for paid items. Paid collections have no set meter.
9. No paid item appears in drops reveals, the workout finish screen or the RP count-up.
10. Show a buyer only the item they tapped. No "people also bought".

---

## 9. Refunds, receipts and records

Plan only. Based on `research-pose.md` section 6. Not legal advice: a lawyer must check before
any paid cosmetic goes live (drops rule 50 already says this).

- **Two records, one inventory.**
  - Earned: `havoc.ecosystem-reward/1` (exists). Needs new `kind` values: `background`,
    `avatar_look`, `name_style`, `effect`, `rank_effect`, `crest`; and new `source.type`
    values: `boss_event`, `event`, `season_path`, `rank_peak`, `starter`. Adding values is
    allowed inside `/1` (contracts README). `effects` stays empty, `transferable` stays false.
  - Bought: a new contract `havoc.cosmetic-entitlement/1`, matching the entitlements table in
    `research-pose.md` 6.1: `item_id`, `source` (`stripe`, `apple`, `premium`, `gift`, `admin`),
    unique `source_ref`, `status` (`active`, `revoked`, `refunded`), times, price, currency.
    It can never set an Earned mark.
- **Web (Stripe Checkout).** Reuse the app's existing `checkout` and `stripe-webhook`
  functions (the saved week pattern). Grant only from the webhook. The client sends an item id,
  the server looks up the price. Stripe sends the receipt email. We never invent emails.
- **Refund policy idea:** ask in Settings > Purchases within 14 days for any reason; the item
  leaves the profile and stays in history as "Refunded". Chargebacks do the same. In the EU the
  14-day withdrawal right for digital content can end when delivery starts with the buyer's
  consent; we choose to be kinder than that. Lawyer to confirm.
- **Premium ending** is not a refund. Premium items just stop being worn.
- **Age.** Buying needs the buyer to confirm they are 18, or have a parent's permission. On iOS
  Apple's Ask to Buy handles family accounts. The age gate today is a typed number, which is
  weak; that is why no trading exists. Open decision.

---

## 10. Gifting

- **v1: no gifting.** Drops rejected gifts of cards (scams, minors, real-money markets). That
  stays.
- **Later, "Gift a look" (sketch, needs a Council):** buy a shop item for a friend.
  - Shop items only. Never earned items, never cards, never Premium time.
  - Mutual friends for 30+ days. Buyer 18+. At most 3 gifts a month.
  - The friend must accept. The detail sheet says "Gift from Sam". No Earned mark.
  - Cannot be passed on or sold. No cash value.
  - Web only at first: Apple's in-app purchase has no simple gift flow for non-consumables.

---

## 11. Apple In-App Purchase (native app later)

- Guideline 3.1.1: digital content used in the app must use In-App Purchase. Cosmetics are
  digital content, so the iOS app sells them with StoreKit.
- Each shop item is a **non-consumable** product. Premium is an **auto-renewable
  subscription** (the trial must auto-renew into the paid plan, as already decided).
- A **Restore purchases** button is required. It lives in Settings > Purchases.
- Same prices on web and iOS. Apple's cut comes from our side (15% under Apple's small
  business programme as we know it; check before launch).
- US storefront: since 30/04/2025 the app may link to the web shop. Fees for that are still
  in court (`research-pose.md` 6.2). EU options are not researched yet.
- Apple refunds come as server notifications (`REFUND`, `REFUND_REVERSED`) and set the
  entitlement to `refunded` or back to `active`.
- One entitlements table for both, so a look bought on the web shows on the iPhone and the
  other way round.

---

## 12. How this joins the drops prototype (no duplicate)

- **One loadout, one Customise screen.** The drops `customise.js` and `profile-preview.js`
  become the base. The new slots (background, avatar look, name style, effect, rank effect,
  badges, crest) are added to that same loadout object:
  `{ frame, title, banner, plate, shelf, background, avatarLook, nameStyle, effect, badges, crest, signature }`.
- **Drops keeps** cards, Vault, sets, fuse, odds, reveal. Cosmetics never adds to drops screens
  except one line on Set complete: "Also unlocked: Iron background".
- **Data reuse.** The cosmetics mock imports, read-only, from the drops prototype:
  `SET_REWARDS`, `MYTHICS`, `NAMEPLATES`, `RANK_NAMES` (`data/catalogue.js`) and the unlock
  list (`js/screens/common.js` `allUnlocks`). It never copies those lists. A new
  `cosmetics/data/catalogue.js` holds only the new items, each with `slot`, `family`
  (Floodlight or Studio), `acquire` (`earned`, `shop`, `premium`, `starter`), `how` and `price`.
- **The effective loadout check** in `profile-preview.js` (only unlocked items show) is kept and
  extended: an item shows only if an earned reward or an active entitlement backs it.
- **Look.** New screens use the app kit (`stat-builder/app/kit/`, copied, see its SOURCE.md),
  as BRIEF-2 answer 5 asks. The drops mock keeps its own copied tokens for now.
- **Later in the app:** one Customise screen reached from Profile. No new dock place.
- Suggested folder for the mock: `ecosystem/prototypes/cosmetics/`, with
  `js/rules.js` (every number in one place, like `drop_rules()`) and a tests page for the
  rules in section 4 and 8 (an Earned mark is impossible on a bought item; a sold item always
  has an Archive date; no item has effects).

---

## 13. Screen list for the mock

Every screen shows "Simulated" or "Sample data", uses made-up first names, dates DD/MM/YYYY,
the HAVOC logo unchanged, 430 px column, iPhone Safari first.

1. **Customise.** Live profile preview on top (full size), then a row of slot tabs
   (Background, Frame, Avatar, Name, Effect, Title, Badges, Shelf, Crest). Each option shows
   Earned mark, "Shop", "Premium" or a lock with how to get it. "Pick signature item" toggle.
   Line: "Cosmetic only. Nothing here changes RP, rank, streak, stats or duels."
2. **Inventory.** Everything you own, filter by slot and by source (Earned, Shop, Premium,
   Starter). Earned items carry the stamped mark. Refunded items show in history only.
   Cards are not repeated here: one row links to the drops Collection.
3. **Skin preview.** Full-screen try-on of one item or collection on your own profile, with a
   switch between the three sizes (full, row, tiny), a reduced-motion switch, light check on
   the name plate. Buttons: "Wear" if owned, "See in shop" if not. Never a timer.
4. **Shop.** Calm grid of this year's Studio items and collections, then "Archive" below.
   Each tile: name, slot, price, "In the shop since DD/MM/YYYY". Top line: "Looks only. Nothing
   here wins anything. Earned items are never sold." No red dots, no banners with dates.
5. **Purchase confirmation (fake).** Sheet with the item shown in full, price, "Yours to keep.
   Refund within 14 days in Settings > Purchases.", the 18+ / parent line, and a button
   "Buy (simulated)". No payment call, no card field, no Stripe. After the tap: "Simulated. No
   money moved." and the item appears in Inventory marked "From the shop".
6. **Earned unlock.** Quiet full-width moment after an earned grant (example: Titan 2027
   background after the 3rd day of the boss). The item, the Earned mark stamping on (plain fade
   with reduced motion), the line "Earned: took part on 3 days of THE TITAN", buttons "Wear"
   and "Later". Not shown over the RP count-up (drops rule 66); it waits for the next Profile
   visit.
7. **Item detail** (from any profile). Where it came from, date, family, and for shop items
   "From the shop" with no price shown to others.
8. **Four or more finished profile looks**, each fully dressed, shown side by side in a
   "Looks" gallery:
   - **Fresh start.** New account, starter items only (Plain frame, starter background,
     duotone avatar, Bronze plate). Proves the free baseline looks finished.
   - **Iron regular.** Earned only: Iron frame and background, "Full Rack" title, Gold plate,
     3 Lift cards on the shelf, 3 badges, Earned marks everywhere.
   - **Titan Breaker.** Event look: Titan 2027 background and frame, "Titan Breaker 2027"
     title, ember drift effect, Platinum plate.
   - **Olympian.** Olympian banner (Mythic), two-lamp rank effect, Olympian plate, Summit
     frame. The rarest earned look.
   - **Night Shift (bought).** Studio collection: background, halftone avatar, stencil name
     style, frame, at Silver rank. No Earned marks on the paid items. Shows the difference.
   - **Lantern guild.** Guild crest with 26-week banner pieces, war trophy, "Kept 10 war
     weeks" title.
9. **Settings > Purchases (small).** Purchase history, Ask for a refund (simulated), Restore
   purchases (shown greyed with "Native app only").

---

## 14. Performance and access

- Backgrounds: SVG or one WebP up to about 60 KB. Effects: CSS only, transform and opacity,
  one layer, paused when off screen or in a background tab.
- Reduced motion: every effect has a still frame.
- Name contrast: the name always sits on a solid plate (no blur), checked for WCAG AA.
- No sound. No vibration.
- Rarity or source is never shown by colour alone: a word plus a mark.

---

## 15. Open decisions for Andrija

1. **Prices** in section 7, or keep the shop off until billing for Premium exists.
2. **Season pass**: this doc says no. Confirm, or ask a Council.
3. **Premium shop discount**: none in v1 (proposed).
4. **Archive timing**: a sold item moves to the Archive after its year (proposed 12 months).
5. **Badges = app achievements** (proposed). The RPG mock's badge slot follows this.
6. **Rank effect uses season peak rank**, not current rank (proposed, so skips do not punish).
7. **Age rule for buying**: confirm 18+ or parent permission, and how strong the check must be.
8. **Refund window**: 14 days for any reason (proposed). A lawyer must check, also for the EU.
9. **Gifting**: none in v1; "Gift a look" later needs a Council.
10. **Contract change**: add the new kinds and sources to `ecosystem-reward/1`, and a new
    `cosmetic-entitlement/1` for bought items.
11. **Name**: "Archive" for returning items, because "Vault" is taken by drops.
12. **Mock folder**: `ecosystem/prototypes/cosmetics/`, importing drops data read-only.
