/* HAVOC Stat Builder screens: the stat web (window.HavocSBRadar).
 * An SVG radar with 10 axes, Body on the right half and Life on the left.
 * Rings sit on the grade lines (30, 50, 70, 85). The previous run is a rival-blue ghost.
 *
 *   const r = HavocSBRadar.create(rows, { ghost: previousRows, size: 340 })
 *   r.el            the <svg>
 *   r.play(ms)      draws axis by axis; resolves when done (instant with reduced motion)
 *   r.finish()      jumps to the end state
 *
 * rows: [{ key, name, score|null }] in radar order. Pure drawing: it never scores. */
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const VIEW = 360;
  const CENTER = VIEW / 2;
  const RADIUS = 118;
  const LABEL_GAP = 30;
  const RINGS = [30, 50, 70, 85, 100];
  const STEP_MS = 240;
  const AXIS_MS = 520;

  function svg(tag, attrs) {
    const el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, String(attrs[k])); });
    return el;
  }

  function angle(i, count) {
    // Start a half step right of the top, so Body (first half) sits right of the divide.
    return (-90 + (360 / count) * (i + 0.5)) * Math.PI / 180;
  }

  function point(i, count, value) {
    const a = angle(i, count);
    const r = RADIUS * Math.max(0, Math.min(100, value)) / 100;
    return [CENTER + r * Math.cos(a), CENTER + r * Math.sin(a)];
  }

  function ringPoints(count, value) {
    const pts = [];
    for (let i = 0; i < count; i += 1) pts.push(point(i, count, value).map(round).join(','));
    return pts.join(' ');
  }

  function round(n) { return Math.round(n * 10) / 10; }

  function shape(values) {
    return values.map(function (v, i) { return point(i, values.length, v).map(round).join(','); }).join(' ');
  }

  function scoreOf(row) { return row && row.score !== null && row.score !== undefined ? row.score : 0; }

  function create(rows, opts) {
    const o = opts || {};
    const count = rows.length;
    const el = svg('svg', { viewBox: '0 0 ' + VIEW + ' ' + VIEW, class: 'sb-radar', role: 'img', focusable: 'false' });
    el.setAttribute('aria-label', 'Stat web. ' + rows.map(function (r) {
      return r.name + ' ' + (r.score === null ? 'not rated' : r.score);
    }).join(', ') + '.');

    const grid = svg('g', { class: 'sb-radar-grid', 'aria-hidden': 'true' });
    RINGS.forEach(function (v) { grid.appendChild(svg('polygon', { points: ringPoints(count, v), class: v === 100 ? 'is-edge' : '' })); });
    for (let i = 0; i < count; i += 1) {
      const p = point(i, count, 100);
      grid.appendChild(svg('line', { x1: CENTER, y1: CENTER, x2: round(p[0]), y2: round(p[1]) }));
    }
    grid.appendChild(svg('line', { x1: CENTER, y1: 14, x2: CENTER, y2: VIEW - 14, class: 'sb-radar-divide' }));
    el.appendChild(grid);

    const sides = svg('g', { class: 'sb-radar-sides', 'aria-hidden': 'true' });
    const body = svg('text', { x: CENTER + 8, y: 20, 'text-anchor': 'start' }); body.textContent = 'BODY';
    const life = svg('text', { x: CENTER - 8, y: 20, 'text-anchor': 'end' }); life.textContent = 'LIFE';
    sides.appendChild(body); sides.appendChild(life);
    el.appendChild(sides);

    if (o.ghost) {
      const ghostVals = rows.map(function (r) {
        const g = o.ghost.filter(function (x) { return x.key === r.key; })[0];
        return scoreOf(g);
      });
      el.appendChild(svg('polygon', { points: shape(ghostVals), class: 'sb-radar-ghost', 'aria-hidden': 'true' }));
    }

    const fill = svg('polygon', { points: shape(rows.map(function () { return 0; })), class: 'sb-radar-fill', 'aria-hidden': 'true' });
    el.appendChild(fill);

    const dots = svg('g', { class: 'sb-radar-dots', 'aria-hidden': 'true' });
    const dotEls = rows.map(function () {
      const c = svg('circle', { cx: CENTER, cy: CENTER, r: 3.5 });
      dots.appendChild(c);
      return c;
    });
    el.appendChild(dots);

    const labels = svg('g', { class: 'sb-radar-labels', 'aria-hidden': 'true' });
    const labelEls = rows.map(function (r, i) {
      const a = angle(i, count);
      const x = CENTER + (RADIUS + LABEL_GAP) * Math.cos(a);
      const y = CENTER + (RADIUS + LABEL_GAP) * Math.sin(a);
      const anchor = Math.abs(Math.cos(a)) < 0.2 ? 'middle' : (Math.cos(a) > 0 ? 'start' : 'end');
      const g = svg('g', { class: 'sb-radar-label' + (r.score === null ? ' is-unrated' : '') });
      const key = svg('text', { x: round(x), y: round(y - 2), 'text-anchor': anchor, class: 'sb-radar-key' });
      key.textContent = r.key;
      const num = svg('text', { x: round(x), y: round(y + 15), 'text-anchor': anchor, class: 'sb-radar-num' });
      num.textContent = r.score === null ? '?' : '0';
      g.appendChild(key); g.appendChild(num);
      labels.appendChild(g);
      return { g: g, num: num };
    });
    el.appendChild(labels);

    const targets = rows.map(scoreOf);
    let frame = null;
    let resolveDone = null;

    function paint(values) {
      fill.setAttribute('points', shape(values));
      values.forEach(function (v, i) {
        const p = point(i, count, v);
        dotEls[i].setAttribute('cx', round(p[0]));
        dotEls[i].setAttribute('cy', round(p[1]));
        if (rows[i].score !== null) labelEls[i].num.textContent = String(Math.round(v));
      });
    }

    function finish() {
      if (frame) cancelAnimationFrame(frame);
      frame = null;
      paint(targets);
      labelEls.forEach(function (l) { l.g.classList.add('is-on'); });
      el.classList.add('is-drawn');
      if (resolveDone) { resolveDone(); resolveDone = null; }
    }

    function play(totalMs) {
      const reduced = root.HavocSBDom && root.HavocSBDom.reduced();
      if (reduced) { finish(); return Promise.resolve(); }
      const step = totalMs ? Math.max(80, (totalMs - AXIS_MS) / count) : STEP_MS;
      return new Promise(function (resolve) {
        resolveDone = resolve;
        let t0 = null;
        function tick(now) {
          if (t0 === null) t0 = now;
          const t = now - t0;
          const values = targets.map(function (target, i) {
            const p = Math.max(0, Math.min(1, (t - i * step) / AXIS_MS));
            if (p > 0) labelEls[i].g.classList.add('is-on');
            return target * (1 - Math.pow(1 - p, 3));
          });
          paint(values);
          if (t < (count - 1) * step + AXIS_MS) frame = requestAnimationFrame(tick);
          else finish();
        }
        frame = requestAnimationFrame(tick);
      });
    }

    return { el: el, play: play, finish: finish };
  }

  // The same web drawn on a canvas (for the share card).
  function drawCanvas(ctx, rows, box, colors) {
    const count = rows.length;
    const scale = box.size / VIEW;
    ctx.save();
    ctx.translate(box.x, box.y);
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    RINGS.forEach(function (v) {
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        const p = point(i, count, v);
        if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.closePath();
      ctx.strokeStyle = v === 100 ? 'rgba(243,241,236,.28)' : 'rgba(243,241,236,.12)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    ctx.beginPath();
    rows.forEach(function (r, i) {
      const p = point(i, count, scoreOf(r));
      if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.fillStyle = colors.fill;
    ctx.fill();
    ctx.strokeStyle = colors.line;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    rows.forEach(function (r, i) {
      const a = angle(i, count);
      const x = CENTER + (RADIUS + LABEL_GAP) * Math.cos(a);
      const y = CENTER + (RADIUS + LABEL_GAP) * Math.sin(a);
      ctx.textAlign = Math.abs(Math.cos(a)) < 0.2 ? 'center' : (Math.cos(a) > 0 ? 'left' : 'right');
      ctx.fillStyle = r.score === null ? 'rgba(243,241,236,.45)' : colors.text;
      ctx.font = '600 14px "Hanken Grotesk", system-ui, sans-serif';
      ctx.fillText(r.key, x, y);
    });
    ctx.restore();
  }

  root.HavocSBRadar = Object.freeze({ create: create, drawCanvas: drawCanvas });
})(window);
