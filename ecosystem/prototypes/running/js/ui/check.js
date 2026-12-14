// Sensor check: is motion, GPS and keep-awake there, with a live readout for phone tests.

import { esc, icon, topBar, section, sensorLine } from './dom.js';
import { support, motionLine, gpsLine, wakeLine, askMotion, listenMotion, watchGps, createWakeLock } from '../sensors.js';

let stops = [];
const stopAll = () => { stops.forEach((s) => s()); stops = []; };

export function leaveCheck() { stopAll(); }

const yesNo = (on) => (on ? '<b class="is-you">Yes</b>' : 'No');

export function renderCheck() {
  const sup = support();
  const li = (title, end, sub = '') => `<li><div class="k-row"><span class="k-row-text"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</span><span class="k-row-end">${end}</span></div></li>`;
  return `${topBar('Sensor check', { back: '#/' })}
    <div class="k-title"><h1>Sensors</h1><p>What this phone and browser allow. Steps and GPS need HTTPS and this page open with the screen on.</p></div>
    ${section('This browser', `<ul class="k-list is-surface">
      ${li('Secure page (HTTPS)', yesNo(sup.secure), esc(location.protocol + '//' + location.host))}
      ${li('Motion sensor access', yesNo(sup.motion), sup.motionPrompt ? 'iPhone: asks on a tap' : '')}
      ${li('GPS access', yesNo(sup.gps))}
      ${li('Keep the screen on', yesNo(sup.wakeLock))}
    </ul>${sensorLine(motionLine(sup), 'warn')}${sensorLine(gpsLine(sup), 'warn')}${sensorLine(wakeLine(sup))}`)}
    ${section('Try them', `<div class="k-stack">
      <button class="k-btn is-block" type="button" data-action="check-motion">${icon('lightning')}Test motion</button>
      <p class="k-small" id="ck-motion">Tap, then move the phone. You should see numbers change.</p>
      <button class="k-btn is-block" type="button" data-action="check-gps">${icon('mapPin')}Test GPS</button>
      <p class="k-small" id="ck-gps">Tap, then wait outside. Good fixes are ±25 m or better.</p>
      <button class="k-btn is-block" type="button" data-action="check-wake">${icon('eye')}Test keep-awake</button>
      <p class="k-small" id="ck-wake">Tap, then leave the phone. The screen should stay on.</p>
    </div>`)}
    ${section('If motion was refused', `<p class="k-body">iPhone keeps a "Cancel" until the site data is cleared. Go to Settings › Apps › Safari › Advanced › Website Data, delete this site, then open the page again and tap Start.</p>`)}`;
}

const put = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

export async function checkMotion() {
  stopAll();
  const answer = await askMotion();
  if (answer !== 'granted') {
    put('ck-motion', answer === 'insecure' ? 'Not on HTTPS, so the browser gives no motion.' : answer === 'denied' ? 'Motion was refused. See "If motion was refused" below.' : 'This browser has no motion access.');
    return;
  }
  let count = 0;
  const t0 = performance.now();
  stops.push(listenMotion((s) => {
    count += 1;
    if (count % 6) return;
    const hz = Math.round((count / (performance.now() - t0)) * 1000);
    put('ck-motion', `x ${s.x.toFixed(2)} · y ${s.y.toFixed(2)} · z ${s.z.toFixed(2)} m/s² · ${hz} a second · interval ${s.interval ?? '–'}`);
  }, { onNoData: () => put('ck-motion', 'No motion data arrived. A laptop or desktop has no sensor: use Simulate.') }));
}

export function checkGps() {
  stopAll();
  put('ck-gps', 'Waiting for a fix…');
  stops.push(watchGps(
    (f) => put('ck-gps', `±${Math.round(f.accuracy)} m ${f.accuracy > 25 ? '(too rough for runs: check that Precise Location is on)' : '(good)'}`),
    (line) => put('ck-gps', line),
  ));
}

export async function checkWake() {
  stopAll();
  const lock = createWakeLock((on) => put('ck-wake', on ? 'The screen stays on while this page is open.' : 'Keep-awake is off.'));
  await lock.start();
  if (!lock.on()) put('ck-wake', 'Keep-awake was refused or is not there. Turn off Auto-Lock while you test.');
  stops.push(() => lock.stop());
}
