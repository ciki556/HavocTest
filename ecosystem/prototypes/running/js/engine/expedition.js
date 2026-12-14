// Expedition (Council top 3, changed): the map moves PER SESSION, not per raw minute, and the
// first landmark comes in the first session. Social parts are simulated (made-up travellers).
// Pure, no DOM.

export const EXPEDITION_RULES = Object.freeze({
  legMinActive: 10,      // MOCK: a session with 10+ active minutes moves you one leg
  legsPerDay: 2,         // at most 2 legs a day, however much you move
  nearLegs: 3,           // travellers this close are "near you"
});

// A made-up route in the app's look (not a real street map). 30 legs, about a season of
// 3 sessions a week. Landmark 1 sits on leg 1, so the first session reaches it.
export const ROUTE = Object.freeze({
  name: 'The Long Road',
  legs: 30,
  landmarks: Object.freeze([
    { leg: 1, name: 'The Gate' }, { leg: 4, name: 'Salt Flats' }, { leg: 8, name: 'Iron Bridge' },
    { leg: 12, name: 'Red Canyon' }, { leg: 17, name: 'Old Lighthouse' }, { leg: 22, name: 'Glass Lake' },
    { leg: 26, name: 'High Pass' }, { leg: 30, name: 'The Summit' },
  ].map(Object.freeze)),
});

// Made-up travellers, clearly fake. They stand for other players until a backend exists.
export const FAKE_TRAVELLERS = Object.freeze([
  { name: 'Mila', country: 'Serbia', leg: 6 },
  { name: 'Jonas', country: 'Germany', leg: 3 },
  { name: 'Ava', country: 'USA', leg: 11 },
  { name: 'Kenji', country: 'Japan', leg: 1 },
].map(Object.freeze));

const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Which sessions moved you, in order. sessions: [{ id, startedAt, activeMinutes }]. */
export function legsFrom(sessions, rules = EXPEDITION_RULES) {
  const perDay = new Map();
  return sessions
    .filter((s) => s.activeMinutes >= rules.legMinActive)
    .sort((a, b) => a.startedAt - b.startedAt)
    .filter((s) => {
      const key = dayKey(s.startedAt);
      const used = perDay.get(key) || 0;
      if (used >= rules.legsPerDay) return false;
      perDay.set(key, used + 1);
      return true;
    })
    .map((s) => s.id);
}

/** Where you are on the route, and which landmarks (cards) you hold. */
export function expeditionState(sessions, route = ROUTE, rules = EXPEDITION_RULES) {
  const moved = legsFrom(sessions, rules);
  const leg = Math.min(route.legs, moved.length);
  const reached = route.landmarks.filter((l) => l.leg <= leg);
  const next = route.landmarks.find((l) => l.leg > leg) || null;
  const near = FAKE_TRAVELLERS.filter((t) => Math.abs(t.leg - leg) <= rules.nearLegs);
  return Object.freeze({
    leg, legs: route.legs, reached: Object.freeze(reached), next,
    legsToNext: next ? next.leg - leg : 0, finished: leg >= route.legs,
    movedBy: Object.freeze(moved), near: Object.freeze(near),
  });
}

/** What one new session would do on the map (for the live and summary screens). */
export function sessionEffect(before, after) {
  const newMarks = after.reached.filter((l) => !before.reached.some((b) => b.leg === l.leg));
  return Object.freeze({ moved: after.leg > before.leg, legs: after.leg - before.leg, landmarks: Object.freeze(newMarks) });
}
