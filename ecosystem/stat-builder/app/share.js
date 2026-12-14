/* HAVOC Stat Builder screens: the share card (window.HavocSBShare).
 * A 1080 x 1350 PNG drawn on a canvas, saved to this device. Nothing is uploaded.
 * Scores and grades only: no answers, no sleep, no lifts (council decision 38). */
(function (root) {
  'use strict';

  const W = 1080;
  const H = 1350;
  const PAD = 88;
  const LOGO = 'assets/havoc-logo.png';

  function cssVar(name, fallback) {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }

  function loadImage(src) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function fonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([
      document.fonts.load('120px Anton'),
      document.fonts.load('600 32px "Hanken Grotesk"'),
      document.fonts.load('400 28px "Hanken Grotesk"')
    ]).catch(function () {});
  }

  // Shrinks a line of Anton until it fits the width.
  function fitText(ctx, text, maxW, size, family) {
    let s = size;
    ctx.font = s + 'px ' + family;
    while (ctx.measureText(text).width > maxW && s > 40) { s -= 4; ctx.font = s + 'px ' + family; }
    return s;
  }

  function draw(result, bank, date) {
    const you = cssVar('--you', '#FFB547');
    const youRgb = cssVar('--you-rgb', '255, 181, 71');
    const text = cssVar('--text', '#F3F1EC');
    const muted = cssVar('--muted', '#B4B6BC');
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    return Promise.all([fonts(), loadImage(LOGO)]).then(function (out) {
      const logo = out[1];
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      // One lamp from above, like the app's scenes.
      const lamp = ctx.createRadialGradient(W * 0.62, -40, 10, W * 0.62, -40, 900);
      lamp.addColorStop(0, 'rgba(' + youRgb + ', .34)');
      lamp.addColorStop(1, 'rgba(' + youRgb + ', 0)');
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, W, H);

      if (logo) ctx.drawImage(logo, PAD, PAD, 96, 96);
      ctx.fillStyle = muted;
      ctx.font = '600 30px "Hanken Grotesk", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(date, W - PAD, PAD + 48);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = you;
      ctx.font = '600 32px "Hanken Grotesk", system-ui, sans-serif';
      ctx.fillText('Starting character', PAD, 300);
      ctx.fillStyle = text;
      const name = result.class.name.toUpperCase();
      fitText(ctx, name, W - PAD * 2, 132, 'Anton, Impact, sans-serif');
      ctx.fillText(name, PAD, 440);
      ctx.fillStyle = muted;
      ctx.font = '400 32px "Hanken Grotesk", system-ui, sans-serif';
      ctx.fillText(result.class.line, PAD, 500);

      ctx.fillStyle = text;
      ctx.font = '72px Anton, Impact, sans-serif';
      const show = function (v) { return v === null ? '?' : String(v); };
      ctx.fillText('BODY ' + show(result.body), PAD, 610);
      ctx.fillText('LIFE ' + show(result.life), PAD + 380, 610);

      const rows = bank.stats.map(function (s) { return { key: s.key, score: result.stats[s.key].score }; });
      root.HavocSBRadar.drawCanvas(ctx, rows, { x: 270, y: 622, size: 540 }, {
        fill: 'rgba(' + youRgb + ', .32)', line: you, text: text
      });

      // 10 keys with grades, in two rows of five.
      ctx.textBaseline = 'alphabetic';
      bank.stats.forEach(function (s, i) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const x = PAD + col * ((W - PAD * 2) / 5);
        const y = 1212 + row * 60;
        const st = result.stats[s.key];
        ctx.fillStyle = muted;
        ctx.font = '600 26px "Hanken Grotesk", system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(s.key, x, y);
        ctx.fillStyle = st.grade === 'S' || st.grade === 'A' ? you : text;
        ctx.font = '44px Anton, Impact, sans-serif';
        ctx.fillText(st.grade, x + 72, y + 4);
      });

      ctx.fillStyle = muted;
      ctx.font = '400 24px "Hanken Grotesk", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(result.disclaimer, PAD, H - 30);
      return canvas;
    });
  }

  function toBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('The card could not be drawn.')); }, 'image/png');
    });
  }

  // Draws the card and saves it as a PNG on this device.
  function save(result, bank, date) {
    return draw(result, bank, date).then(toBlob).then(function (blob) {
      root.HavocSBDom.download(blob, 'havoc-character-' + result.completedAt.slice(0, 10) + '.png');
      return blob;
    });
  }

  root.HavocSBShare = Object.freeze({ draw: draw, save: save });
})(window);
