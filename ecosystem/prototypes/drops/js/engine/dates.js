/* Calendar helpers for the drops engine. Pure. Days are 'YYYY-MM-DD' strings on the
   member's own calendar (member_today() in the app), so no time zones are involved here. */

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function isDay(value) {
  if (typeof value !== 'string' || !DAY_RE.test(value)) return false;
  const d = toDate(value);
  return !Number.isNaN(d.getTime()) && fromDate(d) === value;
}

function toDate(day) {
  return new Date(day + 'T00:00:00Z');
}

function fromDate(d) {
  return d.toISOString().slice(0, 10);
}

export function addDays(day, n) {
  return fromDate(new Date(toDate(day).getTime() + n * MS_PER_DAY));
}

/* 0 = Monday ... 6 = Sunday */
export function weekdayIndex(day) {
  return (toDate(day).getUTCDay() + 6) % 7;
}

/* A week is named by its Monday. */
export function weekOf(day) {
  return addDays(day, -weekdayIndex(day));
}

export function monthOf(day) {
  return day.slice(0, 7);
}

export function weekDays(monday) {
  return DAY_NAMES.map((name, i) => ({ name, day: addDays(monday, i) }));
}

export function dayName(day) {
  return DAY_NAMES[weekdayIndex(day)];
}

/* DD/MM/YYYY, the app's date style. */
export function formatDay(day) {
  if (!isDay(day)) return '';
  return day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4);
}
