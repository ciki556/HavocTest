// GPS checks: haversine, the accuracy filter, settling, the speed cap and still "creep".
import test from 'node:test';
import assert from 'node:assert/strict';
import { haversineM, createGpsState, addFix, runFixes, restartFixes, rollingSpeed, paceText, GPS_RULES } from '../js/engine/gps.js';
import { createGpsStream, FAKE_START } from '../js/engine/traces.js';

test('haversine: one degree of latitude is about 111.2 km', () => {
  const d = haversineM({ lat: 0, lon: 0 }, { lat: 1, lon: 0 });
  assert.ok(Math.abs(d - 111195) < 50, `got ${d}`);
});

test('haversine: the same point is 0 and the order does not matter', () => {
  const a = { lat: 48.1, lon: 11.5 };
  const b = { lat: 48.11, lon: 11.52 };
  assert.equal(haversineM(a, a), 0);
  assert.ok(Math.abs(haversineM(a, b) - haversineM(b, a)) < 1e-6);
});

const metresNorth = (m) => m / 111195;
const fix = (t, north, accuracy = 5) => ({ t, lat: FAKE_START.lat + metresNorth(north), lon: FAKE_START.lon, accuracy });

test('fixes while the GPS settles and fixes with poor accuracy add nothing', () => {
  let st = createGpsState();
  st = addFix(st, fix(0, 0, 80)).state;
  assert.equal(st.lastVerdict, 'inaccurate');
  [1000, 2000, 3000].forEach((t, i) => { st = addFix(st, fix(t, i * 1.4)).state; });
  assert.equal(st.settled, false, 'not settled before 5 seconds');
  assert.equal(st.distanceM, 0);
});

test('a steady walk adds up to the real distance within 10%', () => {
  [3, 7, 11].forEach((seed) => {
    const stream = createGpsStream({ kind: 'walk', seed });
    const st = runFixes(stream.take(600000));
    const real = stream.travelled();
    assert.ok(Math.abs(st.distanceM - real) <= real * 0.1, `seed ${seed}: ${Math.round(st.distanceM)} m, real ${Math.round(real)} m`);
    assert.equal(st.vehicle, false);
  });
});

test('a run adds up within 10% and its rolling pace is about 5:33 a km', () => {
  const stream = createGpsStream({ kind: 'run', seed: 5 });
  const fixes = stream.take(300000);
  const st = runFixes(fixes);
  assert.ok(Math.abs(st.distanceM - stream.travelled()) <= stream.travelled() * 0.1);
  const speed = rollingSpeed(st, fixes[fixes.length - 1].t);
  assert.ok(speed > 2.4 && speed < 3.6, `speed ${speed}`);
  assert.match(paceText(speed), /^\d:\d\d$/);
});

test('standing still for 5 minutes does not creep', () => {
  const stream = createGpsStream({ kind: 'still', seed: 2 });
  const st = runFixes(stream.take(300000));
  assert.ok(st.distanceM < 20, `crept ${st.distanceM} m`);
});

test('a car is too fast: no distance and it is named a vehicle', () => {
  const stream = createGpsStream({ kind: 'car', seed: 4 });
  const st = runFixes(stream.take(120000));
  assert.equal(st.vehicle, true);
  assert.ok(st.distanceM < 100, `added ${st.distanceM} m`);
  assert.ok(st.counts.too_fast > GPS_RULES.vehicleFixes);
});

test('one wild jump is dropped and the walk goes on', () => {
  let st = createGpsState();
  for (let i = 0; i <= 10; i += 1) st = addFix(st, fix(i * 1000, i * 1.4 * 5)).state;
  const before = st.distanceM;
  const jump = addFix(st, fix(11000, 500));
  assert.equal(jump.verdict, 'too_fast');
  st = addFix(jump.state, fix(12000, 12 * 7)).state;
  assert.ok(st.distanceM - before < 20, 'the jump added nothing');
});

test('broken fixes are ignored', () => {
  const st = createGpsState();
  assert.equal(addFix(st, { t: 1, lat: 200, lon: 0, accuracy: 5 }).verdict, 'bad');
  assert.equal(addFix(st, null).verdict, 'bad');
  assert.equal(paceText(0), '');
});

test('a car ride, then a walk: the ride never leaks in later as one big jump', () => {
  // Arrange: 2 minutes in a car (about 1.7 km), then 15 minutes on foot
  const stream = createGpsStream({ kind: 'car', seed: 8 });
  const car = stream.take(120000);
  const rideEnd = stream.travelled();
  stream.setKind('walk');
  const walk = stream.take(900000);
  const walked = stream.travelled() - rideEnd;
  // Act
  const st = runFixes([...car, ...walk]);
  // Assert
  assert.equal(st.vehicle, true);
  assert.ok(Math.abs(st.distanceM - walked) <= walked * 0.15, `counted ${Math.round(st.distanceM)} m, walked ${Math.round(walked)} m`);
});

test('after a pause the GPS settles again and the gap adds no distance', () => {
  let st = createGpsState();
  for (let i = 0; i <= 10; i += 1) st = addFix(st, fix(i * 1000, i * 1.4)).state;
  const before = st.distanceM;
  st = restartFixes(st);
  assert.equal(st.distanceM, before, 'the distance so far is kept');
  // 10 minutes later and 600 m away: a person could walk that, but it was not counted live
  const later = [0, 1, 2, 3, 4, 5, 6].map((k) => fix(600000 + k * 1000, 600 + k * 1.4));
  st = later.reduce((s, f) => addFix(s, f).state, st);
  assert.ok(st.distanceM - before < 15, `added ${st.distanceM - before} m`);
});
