/* Design 1 particles: hot sparks at the punch, embers and glowing dust when the glass bursts,
   and a few big soft motes in front of the card. All seeded (the run's rng), all stepped by dt. */
import { range, clamp } from '../../stage/lib.js';

const TAU = Math.PI * 2;
const STREAK_MS = 22;          // a fast spark is drawn as a line this many ms of travel long
const ALPHA_STEPS = 4;         // streaks are batched into this many brightness steps per colour

export function createParticles(rnd, look, count) {
  const list = [];
  const motes = [];

  /* the punch: sparks spray out of the impact */
  function hit(c) {
    for (let i = 0; i < count.sparks; i += 1) {
      const a = rnd() * TAU; const v = range(rnd, 420, 1500);
      list.push({ x: c.x, y: c.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: range(rnd, 260, 620), age: 0,
        size: range(rnd, 1, 2.2), drag: 4.2, grav: 900, kind: 'spark', col: rnd() < 0.5 ? 0 : 1, flick: rnd() * TAU });
    }
  }

  /* the burst: embers come off every crack, dust hangs in the air and settles */
  function burst(c, edges, R) {
    for (let i = 0; i < count.embers; i += 1) {
      const e = edges[Math.floor(rnd() * edges.length)];
      const p = e.pts[Math.floor(rnd() * e.pts.length)];
      const dx = p.x - c.x; const dy = p.y - c.y; const d = Math.hypot(dx, dy) || 1;
      const v = range(rnd, 160, 760) * (1.1 - Math.min(1, d / R) * 0.6);
      const a = Math.atan2(dy, dx) + (rnd() - 0.5) * 0.9;
      list.push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v + look.rise * 0.4,
        life: range(rnd, 650, 1350), age: 0, size: range(rnd, 1.2, 3.4), drag: 2.6, grav: look.emberGrav,
        kind: 'ember', col: rnd() < look.coldShare ? 2 : (rnd() < 0.3 ? 0 : 1), flick: rnd() * TAU });
    }
    for (let i = 0; i < count.dust; i += 1) {
      const a = rnd() * TAU; const d = Math.sqrt(rnd()) * R * 0.55;
      const v = range(rnd, 40, 220);
      list.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: range(rnd, 1150, 1380), age: 0, size: range(rnd, 0.9, 2.2), drag: 3.2, grav: 46,
        kind: 'dust', col: 1, flick: rnd() * TAU });
    }
    for (let i = 0; i < count.motes; i += 1) {
      const a = rnd() * TAU; const d = range(rnd, 0.15, 0.6) * R;
      motes.push({ x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d, vx: Math.cos(a) * range(rnd, 20, 70),
        vy: Math.sin(a) * range(rnd, 20, 70) + 18, r: range(rnd, 14, 46), alpha: range(rnd, 0.06, 0.16), age: 0,
        life: range(rnd, 1000, 1300), col: rnd() < look.coldShare ? 2 : 1 });
    }
  }

  /* the card lands: the dust near it is blown outwards a little */
  function kick(x, y, power) {
    list.forEach((p) => {
      if (p.kind === 'spark') return;
      const dx = p.x - x; const dy = p.y - y; const d = Math.hypot(dx, dy) || 1;
      const f = power * clamp(1 - d / 420, 0, 1);
      p.vx += dx / d * f; p.vy += dy / d * f;
    });
  }

  function step(dt) {
    const s = dt / 1000;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) { list[i] = list[list.length - 1]; list.pop(); continue; }
      const k = Math.exp(-p.drag * s);
      p.vx *= k; p.vy = p.vy * k + p.grav * s;
      p.x += p.vx * s; p.y += p.vy * s;
    }
    motes.forEach((m) => { m.age += dt; m.x += m.vx * s; m.y += m.vy * s; });
  }

  /* sparks and fast embers as streaks (batched by colour and brightness), the rest as soft dots */
  function draw(g, dots) {
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const streaks = [];
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      const f = 1 - p.age / p.life;
      const fl = 0.75 + 0.25 * Math.sin(p.flick + p.age * 0.05);
      const alpha = clamp(Math.min(1, f * (p.kind === 'dust' ? 3 : 1.6)) * fl, 0, 1);
      const speed = Math.hypot(p.vx, p.vy);
      if (p.kind !== 'dust' && speed > 260) {
        const key = p.col * ALPHA_STEPS + Math.min(ALPHA_STEPS - 1, Math.floor(alpha * ALPHA_STEPS));
        (streaks[key] = streaks[key] || []).push(p, speed);
      }
      const r = p.size * 4;
      g.globalAlpha = alpha;
      g.drawImage(dots[p.col], p.x - r, p.y - r, r * 2, r * 2);
    }
    g.lineWidth = 1.7;
    streaks.forEach((group, key) => {
      if (!group) return;
      g.globalAlpha = ((key % ALPHA_STEPS) + 1) / ALPHA_STEPS;
      g.strokeStyle = look.streak[Math.floor(key / ALPHA_STEPS)];
      g.beginPath();
      for (let i = 0; i < group.length; i += 2) {
        const p = group[i]; const sp = group[i + 1]; const len = sp * STREAK_MS / 1000;
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx / sp * len, p.y - p.vy / sp * len);
      }
      g.stroke();
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /* big soft out-of-focus motes, in front of the card */
  function drawMotes(g, dots, fade) {
    g.globalCompositeOperation = 'lighter';
    motes.forEach((m) => {
      const inF = clamp(m.age / 180, 0, 1); const outF = clamp(1 - (m.age - m.life + 400) / 400, 0, 1);
      g.globalAlpha = m.alpha * inF * outF * fade;
      g.drawImage(dots[m.col], m.x - m.r, m.y - m.r, m.r * 2, m.r * 2);
    });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  return { hit, burst, kick, step, draw, drawMotes, get count() { return list.length; } };
}
