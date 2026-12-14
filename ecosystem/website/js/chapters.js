// The chapters the phone cycles through. Data only: no code reads the DOM here.
//
// Every value quoted below was read off the real captured screen (assets/screens, fake test
// member "Alex Mora"). Captions come from assets/screens/manifest.json. Nothing here may
// describe a feature the app does not have.
//
// screen:   the picture shown on the phone. A `tall` picture scrolls gently from `scroll.from`
//           to `scroll.to` (in the picture's own pixels, measured at its top edge).
// callout:  the value note beside the phone (desktop only).
// fragment: a real piece of the screen, cut from `src` at rect [x, y, w, h] in its pixels.
// isNew:    stamps the chapter "New". Only the Stat Builder uses it.

const SCREENS = 'assets/screens/';

export const CHAPTERS = Object.freeze([
  {
    id: 'ranked',
    name: 'Ranked',
    line: 'Bronze to Universal, one season a year',
    alt: 'The Ranked screen: Gold rank with 1,258 RP, 542 RP to Platinum, number 1,187 of 4,210. It scrolls on to this week: a duel +18 RP, a skipped day -8 RP, workouts +8 RP each.',
    screen: { src: SCREENS + 'ranked-tall.webp', width: 780, height: 4600, tall: true, scroll: { from: 0, to: 1180 } },
    duration: 7000,
    callout: { label: 'Rank this season', value: 'Gold', accent: '1,258 RP', line: '542 RP to Platinum.' },
    fragment: { src: SCREENS + 'ranked-tall.webp', width: 780, height: 4600, rect: [40, 2930, 700, 372], label: 'Gold on the rank ladder' },
  },
  {
    id: 'workout',
    name: 'Workout',
    line: 'every set saved, pre-filled',
    alt: 'Logging a workout: Push, day 1 of 4. Barbell bench press, 2 sets of 6 to 8 reps, pre-filled with 75 kg for 7 reps from last time. Plus 8 RP at the end.',
    screen: { src: SCREENS + 'workout-logging.webp', width: 1170, height: 2532 },
    duration: 5000,
    callout: { label: 'Last time, pre-filled', value: '75 kg', accent: '× 7', line: 'Barbell bench press, set 1 of 2.' },
    fragment: { src: SCREENS + 'workout-logging.webp', width: 1170, height: 2532, rect: [56, 1430, 1060, 404], label: 'Two sets, pre-filled from last time' },
  },
  {
    id: 'duels',
    name: 'Duels',
    line: 'beat your own average',
    alt: 'A duel week: you 311 points, Jelena 384 points, 3 days left. You score by beating your own 4-week average.',
    screen: { src: SCREENS + 'duels.webp', width: 1170, height: 2532 },
    duration: 5000,
    split: true,
    callout: { label: 'Points this week', value: '311', accent: 'v 384', accentSide: 'them', line: 'You score by beating your own 4‑week average.' },
    fragment: { src: SCREENS + 'home-tall.webp', width: 780, height: 5208, rect: [40, 2140, 700, 336], label: 'A duel request on Home' },
  },
  {
    id: 'profile',
    name: 'Profile',
    line: 'your streak and records',
    alt: 'Your profile: a 32-day streak with 1 saver, the last 10 days, then personal records such as back squat 100 kg for 4.',
    screen: { src: SCREENS + 'profile-tall.webp', width: 780, height: 5564, tall: true, scroll: { from: 0, to: 1240 } },
    duration: 7000,
    callout: { label: 'Day streak', value: '32', accent: 'days', line: '1 saver ready. 28 days to 60.' },
    fragment: { src: SCREENS + 'profile-tall.webp', width: 780, height: 5564, rect: [38, 1652, 704, 400], label: 'Personal records' },
  },
  {
    id: 'home',
    name: 'Home',
    line: "today's session, one tap",
    alt: "Home: today is Push, day 1 of 4, 6 exercises in 36 minutes, plus 8 RP. A Start Push button. It scrolls on to the 32-day streak and a live duel.",
    screen: { src: SCREENS + 'home-tall.webp', width: 780, height: 5208, tall: true, scroll: { from: 0, to: 1150 } },
    duration: 7000,
    callout: { label: 'Today', value: 'Push', accent: '+8 RP', line: '6 exercises, 36 minutes.' },
    fragment: { src: SCREENS + 'home-tall.webp', width: 780, height: 5208, rect: [40, 1182, 700, 466], label: 'Your streak on Home' },
  },
  // Stat Builder: a separate assessment in ecosystem/stat-builder, not part of the app. The
  // screen is a real capture of its character sheet (test user "athlete"), cut to the part shown.
  {
    id: 'stat-builder',
    enabled: true,
    isNew: true,
    name: 'Stat Builder',
    short: 'Stats',                     // name on the narrowest phones
    phoneLine: 'not in the app yet',    // phones hide the line, so this short one shows instead
    line: 'not in the app yet',
    alt: 'The Stat Builder character sheet, a separate test that is not in the app yet: class Strategist / Monk, Body 89, Life 82, a stat web, then each stat with a grade, such as Strength 89 S.',
    screen: { src: SCREENS + 'stat-builder-tall.webp', width: 780, height: 3000, tall: true, scroll: { from: 0, to: 1200 } },
    duration: 7000,
    callout: { label: 'Stat Builder, new', value: 'Body 89', accent: 'Life 82', line: 'A separate test. Not in the app yet.' },
    fragment: { src: SCREENS + 'stat-builder-tall.webp', width: 780, height: 3000, rect: [40, 800, 700, 640], label: 'The stat web' },
  },
].filter((chapter) => chapter.enabled !== false));

export const TIMING = Object.freeze({
  change: 600,          // ms for a screen change
  reducedChange: 300,   // ms crossfade when motion is reduced
  holdAfterJump: 12000, // ms auto-advance waits after a visitor picks a chapter
  scrollStart: 1300,    // ms into a tall chapter before it starts scrolling
  scrollLength: 4200,   // ms the gentle scroll takes
  calloutDelay: 300,    // ms after a change before the notes come in
});
