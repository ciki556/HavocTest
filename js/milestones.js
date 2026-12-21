/* HavocMilestones: the big round numbers (25, 50, 75 ...) after a finished workout.
   HavocMilestones.take({ workouts, streakWas, streakNow, today }) -> the HavocCrack card for the
   milestone reached with this finish, or null. It marks what it returns as seen, so a milestone is
   celebrated once on this device:
     workouts  finished workouts in total. The highest multiple of 25 reached is kept in
               localStorage (havoc_ms_workouts); a higher one fires (also when it was passed by a
               day ticked from the calendar). The first time on a device nothing is stored yet:
               only an exact multiple fires, otherwise it is stored silently (a member with 60
               workouts does not get "50" on the first finish after the update).
     streak    fires when a multiple of 25 lies in (streakWas, streakNow]; once per number and day
               (HavocUI.once 'ms:streak:<n>:<date>'), so a new streak can reach 25 again.
   Both on one finish: one card, the workouts number with the streak line added.
   Call it only when the card can play (HavocCrack.load('milestone') was true).
   HavocMilestones.divisionUp(before, after) -> { title, note, key } for the small moment when a
   finish moved you up a division inside the same rank (Gold III to Gold II), or null. before and
   after are my_rank() answers; a whole rank up is the rank crack instead. Once per
   div:<season>:<rank>:<division> on this device. */
(function () {
  'use strict';

  var STEP = 25;
  var STORE_KEY = 'havoc_ms_workouts';

  function t(text) { return window.BroteinI18n ? window.BroteinI18n.t(text) : text; }
  function fill(template, n) { return t(template).replace(/\{n\}/g, String(n)); }
  function once(key) { return window.HavocUI && window.HavocUI.once ? window.HavocUI.once(key) : true; }
  function whole(v) { var n = Math.floor(Number(v)); return isFinite(n) && n > 0 ? n : 0; }
  function stepBelow(n) { return Math.floor(n / STEP) * STEP; }

  function readStored() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      return raw == null ? null : whole(raw);
    } catch (e) { return null; }
  }
  function store(n) {
    try { window.localStorage.setItem(STORE_KEY, String(n)); } catch (e) { /* no storage: once() still guards it */ }
  }

  /* the workouts multiple to celebrate now, or 0 */
  function workoutsReached(total) {
    var n = whole(total);
    var reached = stepBelow(n);
    if (reached < STEP) return 0;
    var last = readStored();
    if (last == null && n % STEP !== 0) { store(reached); return 0; }
    if (last != null && reached <= last) return 0;
    store(reached);
    return once('ms:workouts:' + reached) ? reached : 0;
  }

  /* the streak multiple crossed with this finish, or 0 */
  function streakReached(was, now, today) {
    var after = whole(now);
    var reached = stepBelow(after);
    if (reached < STEP || reached <= whole(was)) return 0;
    return once('ms:streak:' + reached + ':' + String(today || '')) ? reached : 0;
  }

  function workoutsCard(n, streakLine) {
    return Object.freeze({
      kind: 'milestone',
      kicker: t('Milestone'),
      title: fill('{n} workouts', n),
      value: String(n),
      line: [fill('{n} workouts finished on HAVOC.', n), streakLine].filter(Boolean).join(' '),
      shareText: fill('I have finished {n} workouts on HAVOC.', n)
    });
  }
  function streakCard(n) {
    return Object.freeze({
      kind: 'milestone',
      kicker: t('Milestone'),
      title: fill('{n}-day streak', n),
      value: String(n),
      line: fill('{n} days in a row.', n),
      shareText: fill('{n} days in a row on HAVOC.', n)
    });
  }

  function take(facts) {
    var f = facts || {};
    var workouts = f.workouts == null ? 0 : workoutsReached(f.workouts);
    var streak = streakReached(f.streakWas, f.streakNow, f.today);
    if (workouts) return workoutsCard(workouts, streak ? fill('{n} days in a row.', streak) : '');
    return streak ? streakCard(streak) : null;
  }

  function divisionUp(before, after) {
    var ranks = window.BroteinRanks;
    if (!ranks || !ranks.status || !before || !after) return null;
    var was = ranks.status(before);
    var now = ranks.status(after);
    if (!was || !now || was.state !== 'placed' || now.state !== 'placed' || was.rank !== now.rank) return null;
    if (!was.division || !now.division || !(now.division.index > was.division.index)) return null;
    var season = (after.season && after.season.year) || (before.season && before.season.year) || new Date().getFullYear();
    if (!once('div:' + season + ':' + now.rank + ':' + now.division.label)) return null;
    return { title: now.label, note: t('Division up'), key: '' };
  }

  window.HavocMilestones = Object.freeze({ STEP: STEP, take: take, divisionUp: divisionUp });
})();
