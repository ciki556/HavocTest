// Tests for the website's pure code and chapter data. Run from the repo folder:
//   node --test ecosystem/website/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CHAPTERS, TIMING } from '../js/chapters.js';
import { scrollTop, screenWindow, windowHeight, STATUS_BAR, entryPose, easeOutSettle, ENTRY } from '../js/motion.js';
import { startOffset, slideKeyframes } from '../js/intro.js';
import { createClock, wrapIndex } from '../js/reel.js';
import { liveLinks, pickLink } from '../js/ui.js';
import { CONFIG } from '../js/config.js';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const DISPLAY_ASPECT = 2.17;   // close to SIZE.displayAspect in js/phone-model.js

/** Width and height of a WebP file (VP8, VP8L or VP8X). */
function webpSize(path) {
  const b = readFileSync(path);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

test('wrapIndex wraps both ways', () => {
  assert.equal(wrapIndex(-1, 6), 5);
  assert.equal(wrapIndex(6, 6), 0);
  assert.equal(wrapIndex(29, 5), 4);
});

test('the clock stops while frozen and goes on after', () => {
  let t = 0;
  const clock = createClock(() => t);
  t = 100; assert.equal(clock.elapsed(), 100);
  clock.freeze(); t = 5000; assert.equal(clock.elapsed(), 100);
  clock.thaw(); t = 5100; assert.equal(clock.elapsed(), 200);
  clock.reset(); assert.equal(clock.elapsed(), 0);
});

test('scrollTop holds, scrolls, then stops at the end', () => {
  const screen = { tall: true, height: 4000, scroll: { from: 0, to: 1000 } };
  assert.equal(scrollTop(screen, 0), 0);
  assert.equal(scrollTop(screen, TIMING.scrollStart + TIMING.scrollLength + 1), 1000);
  assert.equal(scrollTop(screen, 99999, true), 0);
  assert.equal(scrollTop({ tall: false, height: 10 }, 5000), 0);
});

test('a one-screen picture is shown whole, a little narrower', () => {
  const [, h, w] = screenWindow({ tall: false, width: 1170, height: 2532 }, 0, 2532, DISPLAY_ASPECT);
  assert.equal(h, 1);
  assert.ok(Math.abs(w - (1 - STATUS_BAR)) < 1e-9);
});

test('every chapter is complete and its pictures exist', () => {
  assert.ok(CHAPTERS.length >= 5);
  const ids = new Set();
  for (const c of CHAPTERS) {
    assert.ok(!ids.has(c.id), 'unique id ' + c.id); ids.add(c.id);
    for (const key of ['name', 'line', 'alt']) assert.ok(c[key] && c[key].length > 0, c.id + ' ' + key);
    assert.ok(c.callout && c.callout.label && c.callout.value && c.callout.line, c.id + ' callout');
    assert.ok(c.duration >= 3000, c.id + ' duration');
    const file = join(SITE, c.screen.src);
    assert.ok(existsSync(file), 'missing ' + c.screen.src);
    assert.deepEqual(webpSize(file), [c.screen.width, c.screen.height], c.id + ' screen size');
    if (c.screen.tall) {
      assert.ok(c.screen.scroll.to + windowHeight(c.screen, DISPLAY_ASPECT) <= c.screen.height + 1, c.id + ' scrolls past the picture');
    }
    if (c.fragment) {
      const [x, y, w, h] = c.fragment.rect;
      const [fw, fh] = webpSize(join(SITE, c.fragment.src));
      assert.deepEqual([fw, fh], [c.fragment.width, c.fragment.height], c.id + ' fragment size');
      assert.ok(x >= 0 && y >= 0 && x + w <= fw && y + h <= fh, c.id + ' fragment inside its picture');
    }
  }
});

test('only the Stat Builder is stamped new, and it says it is not in the app', () => {
  for (const c of CHAPTERS.filter((ch) => ch.isNew)) {
    assert.equal(c.id, 'stat-builder');
    assert.match(c.line + ' ' + c.callout.line, /not in the app/i);
  }
});

test('the words never use banned claims', () => {
  const words = [readFileSync(join(SITE, 'index.html'), 'utf8'), JSON.stringify(CHAPTERS), readFileSync(join(SITE, 'js/ui.js'), 'utf8')].join(' ');
  assert.doesNotMatch(words, /handicap/i);
  assert.doesNotMatch(words, /medical|clinically|scientifically/i);
  assert.doesNotMatch(words, /[a-z0-9._-]+@[a-z0-9-]+\.[a-z]{2,}/i, 'no email address');
});

test('only https links turn Download on', () => {
  assert.deepEqual(liveLinks(CONFIG.links), []);
  const live = liveLinks({ appStore: 'https://apps.apple.com/x', googlePlay: 'javascript:alert(1)', web: 'http://a.b' });
  assert.deepEqual(live.map((s) => s.key), ['appStore']);
  assert.deepEqual(liveLinks(null), []);
});

test('the top Download picks the visitor’s store', () => {
  const live = liveLinks({ appStore: 'https://a.example/1', googlePlay: 'https://b.example/2', web: 'https://c.example/3' });
  assert.equal(pickLink(live, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)').key, 'appStore');
  assert.equal(pickLink(live, 'Mozilla/5.0 (Linux; Android 14)').key, 'googlePlay');
  assert.equal(pickLink(live, 'Mozilla/5.0 (Windows NT 10.0)').key, 'web');
  assert.equal(pickLink(live.slice(0, 1), 'Android').key, 'appStore');
});

test('the website imports nothing from the other engines', () => {
  const files = readdirSync(join(SITE, 'js')).map((f) => join(SITE, 'js', f));
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(?:from\s*|import\(\s*)['"]([^'"]+)['"]/g)) {
      assert.ok(m[1] === 'three' || m[1].startsWith('three/') || m[1].startsWith('./'), f + ' imports ' + m[1]);
    }
  }
});

test('the phone slides in from the right and settles, with no spin', () => {
  const start = entryPose(0);
  const end = entryPose(1);
  assert.equal(start.x, 1);
  assert.equal(start.opacity, 0);
  assert.equal(start.yaw, ENTRY.yawDeg);
  assert.equal(end.x, 0);
  assert.equal(Math.abs(end.yaw), 0);
  assert.equal(end.opacity, 1);
  let lowest = 1;
  for (let i = 0; i <= 200; i++) {
    const pose = entryPose(i / 200);
    lowest = Math.min(lowest, pose.x);
    assert.ok(Math.abs(pose.yaw) <= Math.abs(ENTRY.yawDeg), 'the turn stays small, never a spin');
  }
  assert.ok(lowest < 0 && lowest > -0.03, 'a tiny settle past its place, under 3 percent');
  assert.equal(easeOutSettle(0), 0);
  assert.equal(easeOutSettle(1), 1);
});

test('the slide starts just off the right edge and ends at rest', () => {
  assert.equal(startOffset(650, 1440), 814);
  assert.equal(startOffset(2000, 1440), 0);
  const { slot, turn } = slideKeyframes(800, 10);
  assert.equal(slot.length, 11);
  assert.equal(slot[0].transform, 'translate3d(800.00px,0,0)');
  assert.equal(slot[0].opacity, 0);
  assert.match(slot[10].transform, /^translate3d\(-?0\.00px,0,0\)$/);
  assert.equal(slot[10].opacity, 1);
  assert.match(turn[0].transform, /rotateY\(-16\.000deg\)/);
  assert.match(turn[10].transform, /rotateY\(-?0\.000deg\)/);
});
