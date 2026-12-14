# Drops: initial proposal for the Council

Initiative 2, the HAVOC Drop System. Interactive mockups only. Nothing goes into the app.

## 1. In one line

You train and live well, the app hands you sealed **Crates**, and inside are cards and cosmetics for your profile. Nothing you collect makes you stronger in the game. It only shows what you did.

## 2. Where it lives

Drops belong to **System 3 (Ecosystem)**. It only listens to server-made events and never writes back: `workout_finished` (a day with real sets), `habit_day` (daily tasks), `week_kept`, `streak_stage_reached`, `rank_reached`, `duel_finished`, `season_ended`. It never reads the Stat Builder: a test result must not decide loot. Crates never pay RP, and RP never buys crates.

## 3. Rarity and odds

| Tier | Odds per card | Duplicate gives |
|---|---|---|
| Common | 62% | 5 Shards |
| Uncommon | 25% | 15 |
| Rare | 10% | 40 |
| Epic | 2.6% | 150 |
| Legendary | 0.4% | 500 |
| Mythic | never random | no duplicates |

- **Mythic is earned, never rolled:** 200 training days in a season, finishing a season at Diamond or higher, or completing every set in a season. Luck never beats effort at the top.
- **Pity:** an Epic by the 15th crate without one, a Legendary by the 50th. The counter is visible.
- **Odds are printed on the crate screen** in plain words.
- A crate holds 3 cards. The weekly crate holds 4, one of them Rare or better.

## 4. How you earn crates

| Source | Crate | Cap |
|---|---|---|
| Finish a workout with logged sets | Training | 1 a day, 5 a week |
| Any 3 habit days (rest days count) | Habit | 2 a week |
| Week kept (2+ training days, 4+ habit days) | Weekly | 1 a week |
| Streak stage, rank reached, duel finished | Milestone (one fixed card) | once each |

Health rules: a second workout in a day earns nothing. More sets earn nothing. Rest days logged with sleep and water count the same as training days toward habits. Hard cap of **8 crates a week**: 3 workouts plus good habits reaches 6 or 7, training every day reaches 8. Crates never expire, so a missed week loses nothing.

## 5. What drops

All cosmetic. Nothing touches RP, duel points, streak or rank.

- **Lift cards:** one per movement family (Squat, Hinge, Press, Pull, Carry). Only for movements you have logged.
- **Habit cards:** Sleep, Water, Steps, Reading, Focus, Kindness. The whole-person side, so someone who never lifts heavy can still fill a set.
- **Rank cards:** Bronze to Universal. Milestone only.
- **Season cards:** 12 per season. They drop only that season, then retire.
- **Moment cards:** a new personal best mints a one-off card with lift, weight and date. Never random, never traded. This is the card people share.
- **Accessories:** profile frames, titles, banners, nameplate colour, a shelf of 3 badges. Guild cosmetics wait for guilds.
- **Sets:** filling one gives a title and a frame. A meter shows "9 of 12".

## 6. Duplicates

Epic and Legendary never duplicate until you own that whole tier of the set. Other duplicates melt into **Shards** at once. Shards are the only new currency: you **craft** any card you have seen at 4x its melt value. Not Mythic, Moment, or a season card while its season is live. Shards cannot be bought or traded.

## 7. Trading

- **Friends only, 1 card for 1 card, same rarity.** Both confirm on a review screen showing both cards.
- No gifts, no Shards, no "card plus extra". This removes the value for real-money markets.
- Unlocks when the account is 30 days old and placed in Ranked. 3 trades a week. A traded card waits 24 hours before it can move again.
- **Off for anyone under 18**, and off when age is missing.
- Mythic, Moment, Rank and set-reward cards are bound to you.

## 8. Money and the law

**No paid crates, Shards or rerolls, ever.** Belgium treats paid random boxes as gambling. The Netherlands, the UK and EU consumer bodies keep tightening the rules. With nothing for sale and no cash-out, we stay clear. Premium may sell only direct cosmetics you see before paying (a frame style, a banner pack) and a second badge shelf. Effort beats spending.

## 9. Security

- Crates come from a server-only `drop_award()` with a unique key `(user, source, ref)`, the same pattern as `ranked_award()`. A replay pays once.
- The roll uses a server secret plus that key, so a crate always opens the same way. Closing the app cannot reroll it.
- Existing day guards (sets only on the day, 300 sets a day) protect the inputs.
- Every trade is logged. Pairs trading far more than usual get flagged.

## 10. Three card styles

1. **Floodlight:** a dark scene from `FL_SCENE`, the subject under one lamp, the name huge in Anton. Rarity is the lamp: wide and cool for Common, tight and amber for Legendary.
2. **Spec Sheet:** a black and off-white printed card like a race number. One big figure (the PB, the days, the rank). Rarity is a stamped code and a count of punched notches.
3. **Two-Ink Print:** amber and rival-blue halftone like a gig poster. Common one ink, Rare two inks, Legendary two inks plus a foil stamp on the name. Flat colour, no gradients, no glow.

## 11. Mockup screens

Vault, Collection with set meters, Card detail (flip, "where it came from"), Crate opening (tap to crack with `HavocCrack`), Rarity reveal (one beat per tier), Duplicate melt, Craft, Customise (equip on a live profile preview), Trade offer and review, Drop history, Set complete. Sample data, marked as sample.

## 12. Risks

- **Grind pressure:** held by the weekly cap and equal worth for rest.
- **Collection fatigue:** 12 season cards plus lifts and habits. Grow only if people finish sets.
- **Trading abuse:** if it still appears, switch trading off and keep crafting.
- **Fake habits:** self-reported, so capped at 2 crates a week and cosmetic only.
- **Scope:** mockups first. No SQL until the Council and Andrija pick a style.
