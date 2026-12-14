// The phone's sensors, and Simulate mode. Motion (devicemotion), GPS (watchPosition) and the
// Screen Wake Lock. Each part says in one line why it is not available, so the screen can
// explain it and offer Simulate.

import { createMotionStream, createGpsStream } from './engine/traces.js';

const NO_DATA_MS = 1800;

export function support() {
  const secure = window.isSecureContext === true;
  const motion = 'DeviceMotionEvent' in window;
  return Object.freeze({
    secure,
    motion,
    motionPrompt: motion && typeof window.DeviceMotionEvent.requestPermission === 'function',
    gps: 'geolocation' in navigator,
    wakeLock: 'wakeLock' in navigator,
    inFrame: window.top !== window.self,
  });
}

/** One line for the screen about motion, or '' when it looks fine. */
export function motionLine(sup) {
  if (!sup.secure) return 'Motion needs HTTPS. This page is not secure, so use Simulate.';
  if (sup.inFrame) return 'Motion does not reach a page inside a frame. Open this page on its own.';
  if (!sup.motion) return 'This browser has no motion sensor access. Use Simulate.';
  return '';
}

export function gpsLine(sup) {
  if (!sup.secure) return 'GPS needs HTTPS. Simulate makes up a route instead.';
  if (!sup.gps) return 'This browser has no location access. Simulate makes up a route.';
  return '';
}

export function wakeLine(sup) {
  return sup.wakeLock ? '' : 'This browser cannot keep the screen on. Turn off Auto-Lock while you test.';
}

/**
 * Asks for motion access. MUST be called straight from a tap (iOS shows its prompt only then).
 * Returns 'granted', 'denied', 'insecure' or 'unsupported'.
 */
export async function askMotion() {
  const sup = support();
  if (!sup.secure) return 'insecure';
  if (!sup.motion) return 'unsupported';
  if (!sup.motionPrompt) return 'granted';
  try {
    const answer = await window.DeviceMotionEvent.requestPermission();
    return answer === 'granted' ? 'granted' : 'denied';
  } catch (err) {
    console.warn('Running mock: motion permission failed.', err);
    return 'denied';
  }
}

/** Listens to motion. onNoData() fires once if no real sample comes (a laptop, a desktop). */
export function listenMotion(onSample, { onNoData } = {}) {
  let got = false;
  const handler = (e) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    got = true;
    onSample({ t: e.timeStamp || performance.now(), x: a.x, y: a.y, z: a.z, interval: e.interval });
  };
  window.addEventListener('devicemotion', handler);
  const timer = setTimeout(() => { if (!got && onNoData) onNoData(); }, NO_DATA_MS);
  return () => { clearTimeout(timer); window.removeEventListener('devicemotion', handler); };
}

const GPS_ERRORS = Object.freeze({
  1: 'Location is off for this site. Allow it in Settings > Privacy > Location Services > Safari.',
  2: 'No GPS signal right now. Try outside, away from tall buildings.',
  3: 'GPS took too long. It will keep trying.',
});

/** Watches GPS. onError gets one plain line. Returns a stop function. */
export function watchGps(onFix, onError) {
  if (!('geolocation' in navigator)) { onError('This browser has no location access.'); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ t: p.timestamp, lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, speed: p.coords.speed }),
    (err) => onError(GPS_ERRORS[err.code] || 'GPS stopped.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Keeps the screen on while a session runs; asks again when the page comes back. */
export function createWakeLock(onChange = () => {}) {
  let sentinel = null;
  let wanted = false;
  async function request() {
    if (!wanted || sentinel || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      // stop() may have run while we waited: then let go at once, or the screen stays on.
      if (!wanted) { lock.release().catch(() => {}); return; }
      sentinel = lock;
      onChange(true);
      lock.addEventListener('release', () => { if (sentinel === lock) sentinel = null; onChange(false); });
    } catch (err) {
      console.warn('Running mock: wake lock refused.', err);
      onChange(false);
    }
  }
  const onVisible = () => { if (document.visibilityState === 'visible') request(); };
  return Object.freeze({
    start() { wanted = true; document.addEventListener('visibilitychange', onVisible); return request(); },
    stop() {
      wanted = false;
      document.removeEventListener('visibilitychange', onVisible);
      if (sentinel) sentinel.release().catch(() => {});
      sentinel = null;
    },
    on: () => sentinel !== null,
  });
}

const TICK_MS = 100;

/** Simulate mode: made-up motion (and GPS) in real time, or faster. */
export function simulate({ kind = 'walk', speed = 1, gps = false, seed = Date.now() % 100000 }, onSample, onFix) {
  const motion = createMotionStream({ kind, seed });
  const route = gps ? createGpsStream({ kind, seed: seed + 1 }) : null;
  let rate = speed;
  const timer = setInterval(() => {
    const ms = TICK_MS * rate;
    motion.take(ms).forEach((s) => onSample({ ...s, interval: 1000 / 60 }));
    if (route) route.take(ms).forEach(onFix);
  }, TICK_MS);
  return Object.freeze({
    setKind(next) { motion.setKind(next); if (route) route.setKind(next); },
    setSpeed(next) { rate = next; },
    kind: () => motion.kind(),
    truth: () => motion.truth(),
    stop: () => clearInterval(timer),
  });
}
