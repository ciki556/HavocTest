/* The orange look (2026-12): from zz-havoc/orange-mocks/motion/shatter-floodlight-gl.js.
   Copied as it is; only colour literals changed, amber/cream -> orange/peach:
     GLSL warm whites: :37 vec3(1.0, 0.94, 0.82) -> vec3(1.0, 0.88, 0.82); :163 vec3(1.0, 0.93, 0.8) ->
     vec3(1.0, 0.86, 0.8); :165 vec3(1.0, 0.94, 0.84) -> vec3(1.0, 0.89, 0.84); :214 vec3(1.0, 0.9, 0.74) ->
     vec3(1.0, 0.82, 0.74); :240 vec3(1.0, 0.95, 0.86) -> vec3(1.0, 0.9, 0.86) (Floodlight II line numbers) */
/* HAVOC shatter, Floodlight glass: the WebGL path (WebGL 1, GLSL ES 1.00). One canvas the size of
   the screen, three passes a frame (light through the hole, the glass shards, the dust). Every
   shard and speck moves in the vertex shader from one time uniform, so a frame costs the CPU
   almost nothing. Everything it makes is released through the run's bag: buffers, programs, the
   texture and the context itself (WEBGL_lose_context).
   warm(): every program draws once before the first shown frame, then the canvas is cleared (the
   prototype's fix for the long first frame at the release).
   Ported from ecosystem/prototypes/shatter/designs/4 (shaders.js + gl.js). Classic script, loaded
   by js/motion/shatter-glass.js before shatter-floodlight.js only when the browser has WebGL.
   Exposes window.HAVOC_FLOODLIGHT_GL = { createGl } (frozen); createGl throws when WebGL does not
   start, and shatter-floodlight.js then draws in 2D. */
(function () {
  'use strict';

  if (window.HAVOC_FLOODLIGHT_GL) return;

  /* ======== from designs/4/shaders.js ======== */

  /* Design 4 shaders (WebGL 1, GLSL ES 1.00). Every shard and every speck of dust moves in the
     vertex shader from one time uniform, so a frame costs the CPU almost nothing.
     World space is viewport px: x right, y down, z toward you. The eye sits at (vw/2, vh/2, F). */

  const COMMON = `
  uniform vec2 uView;
  uniform float uF;
  uniform vec3 uBeam;      // the floodlight: strength, apex y (px), slope (half width per px down)
  uniform float uSplit;    // duel: amber on the left of the beam, blue on the right
  uniform vec3 uKey;
  uniform vec3 uFill;
  /* how much of the floodlight's cone (the CSS .fl4-cone) a screen point sits in, and its colour */
  vec4 beamAt(vec2 q) {
    if (uBeam.x <= 0.0) return vec4(0.0);
    float down = q.y - uBeam.y;
    float hw = max(down * uBeam.z, 1.0);
    float dx = abs(q.x - uView.x * 0.5);
    float m = (1.0 - smoothstep(hw * 0.35, hw, dx)) * step(0.0, down) * (1.0 - smoothstep(0.55, 0.9, q.y / uView.y));
    vec3 warm = mix(uKey, vec3(1.0, 0.88, 0.82), 0.5);
    vec3 tint = mix(warm, mix(warm, uFill, step(uView.x * 0.5, q.x)), uSplit);
    return vec4(tint, m * uBeam.x);
  }
  vec3 rot(vec3 v, vec3 a, float t) {
    float c = cos(t); float s = sin(t);
    return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c);
  }
  vec4 project(vec3 p, out float scale) {
    scale = uF / max(uF - p.z, 1.0);
    vec2 eye = uView * 0.5;
    vec2 s = eye + (p.xy - eye) * scale;
    return vec4(s.x / uView.x * 2.0 - 1.0, 1.0 - s.y / uView.y * 2.0, 0.0, 1.0);
  }
  `;

  /* the same beam for a fragment shader (no rot / project there) */
  const COMMON_FS = COMMON.slice(0, COMMON.indexOf('vec3 rot('));

  /* ---------- the shards: thin glass slabs, front + back + three sides ---------- */
  const SHARD_VS = `
  attribute vec3 aLocal;   // corner from the shard's middle; z is +1 front, -1 back
  attribute vec3 aNormal;  // the face's normal at rest
  attribute vec2 aCenter;  // the shard's middle at rest
  attribute vec2 aUv;
  attribute vec3 aEdge;    // the corner's height to each side (soft edges, crack lines)
  attribute float aFace;   // 0 front, 1 back, 2 side
  attribute vec4 aMotion;  // vx, vy, vz (px/s), delay (s)
  attribute vec4 aSpin;    // axis xyz, spin (rad/s)
  uniform float uTime;     // s since the pane let go (negative before)
  uniform float uThick;    // glass thickness px
  uniform float uGravity;
  uniform vec2 uImpact;
  uniform float uDent;     // px the pane bows in at the hit, before it lets go
  varying vec2 vUv;
  varying vec3 vEdge;
  varying vec3 vN;
  varying vec3 vPos;
  varying float vFace;
  varying float vBlur;
  varying float vFade;
  varying float vHit;
  varying vec2 vScr;
  ${COMMON}
  void main() {
    float pt = max(uTime - aMotion.w, 0.0);
    float ang = aSpin.w * pt * (1.0 + 0.6 * exp(-pt * 6.0));
    vec3 local = vec3(aLocal.xy, aLocal.z * uThick * 0.5);
    vec3 c = vec3(aCenter, 0.0) + aMotion.xyz * pt + vec3(0.0, 0.5 * uGravity * pt * pt, 0.0);
    vec2 rest = aCenter + aLocal.xy;
    float r2 = dot(rest - uImpact, rest - uImpact);
    float bow = uDent * exp(-r2 / 26000.0);
    vec3 n = aNormal;
    n.xy += (rest - uImpact) * (bow / 13000.0) * step(aFace, 0.5);
    vec3 p = c + rot(local, aSpin.xyz, ang) - vec3(0.0, 0.0, bow);
    n = rot(normalize(n), aSpin.xyz, ang);
    vec3 eye = vec3(uView * 0.5, uF);
    float facing = dot(n, normalize(eye - c));
    float s;
    gl_Position = project(p, s);
    if (facing < -0.002 || (aFace > 1.5 && uThick < 0.05)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    vUv = aUv; vEdge = aEdge; vN = n; vPos = p; vFace = aFace;
    vBlur = clamp((s - 1.22) * 1.5, 0.0, 1.0) + clamp((0.86 - s) * 1.6, 0.0, 0.4);
    vFade = 1.0 - smoothstep(0.5, 0.78, p.z / uF);
    vHit = sqrt(r2);
    vScr = (gl_Position.xy * vec2(0.5, -0.5) + 0.5) * uView;
  }
  `;

  const SHARD_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform sampler2D uTex;
  uniform vec3 uKeyDir;    // uKey: the floodlight, amber, from above; uFill: the rim, blue, from below right
  uniform vec3 uFillDir;
  uniform float uCrack;   // crack lines 0..1
  uniform float uCrackR;  // how far the cracks have run, px
  uniform float uFlash;   // the hit's white flash
  uniform float uDim;     // the screen picture's brightness
  uniform float uSheen;   // a glint that runs over the pane before the hit (-1..2 across)
  uniform vec2 uSheenDir;
  varying vec2 vUv;
  varying vec3 vEdge;
  varying vec3 vN;
  varying vec3 vPos;
  varying float vFace;
  varying float vBlur;
  varying float vFade;
  varying float vHit;
  varying vec2 vScr;
  uniform vec4 uClear;    // the card's box (px): once it lands, glass behind it goes clear
  uniform float uClearK;
  ${COMMON_FS}
  void main() {
    if (vUv.x < 0.0 || vUv.y < 0.0 || vUv.x > 1.0 || vUv.y > 1.0) discard;
    vec3 n = normalize(vN);
    vec3 V = normalize(vec3(uView * 0.5, uF) - vPos);
    float edge = min(min(vEdge.x, vEdge.y), vEdge.z);
    float isSide = step(1.5, vFace);
    float a = mix(smoothstep(0.0, 0.7 + vBlur * 16.0, edge), 1.0, isSide);
    vec3 base = texture2D(uTex, vUv, vBlur * 4.5).rgb;
    base *= mix(uDim, 0.32, step(0.5, vFace));
    base = mix(base, vec3(0.06, 0.07, 0.08), isSide);
    float kd = max(dot(n, uKeyDir), 0.0);
    float fd = max(dot(n, uFillDir), 0.0);
    float sk = pow(max(dot(n, normalize(uKeyDir + V)), 0.0), 160.0);
    float sf = pow(max(dot(n, normalize(uFillDir + V)), 0.0), 36.0);
    float fres = pow(1.0 - abs(dot(n, V)), 3.0);
    float soft = 1.0 - vBlur * 0.55;   // a shard right at the lens glints less: it is out of focus
    vec3 col = base + uKey * (sk * 1.8 * soft + fres * kd * 0.4) + uFill * (sf * 1.1 * soft + fres * fd * 0.35);
    /* the cut edges glow only where they face a light: no outline on every piece */
    col += isSide * soft * (uKey * (0.04 + kd * kd * 1.0) + uFill * (0.02 + fd * fd * 0.8));
    /* in the floodlight's beam the glass lights up: a broad sheet glint, edges flare */
    vec4 bm = beamAt(vPos.xy);
    if (bm.a > 0.002) {
      vec3 up = normalize(vec3(0.0, -1.0, 0.35));
      float lit = pow(max(dot(reflect(-V, n), up), 0.0), 6.0);
      col += bm.rgb * bm.a * (0.10 + lit * 1.4 + isSide * 0.9 + fres * 0.5);
    }
    float line = (1.0 - smoothstep(0.0, 1.1, edge)) * (1.0 - isSide) * (0.18 + 0.82 * exp(-vHit / 260.0));
    float run = 1.0 - smoothstep(uCrackR * 0.8, uCrackR, vHit);
    float tip = smoothstep(uCrackR * 0.6, uCrackR * 0.95, vHit) * run;
    col += mix(uKey, vec3(1.0), 0.55) * line * uCrack * run * (1.15 + tip * 1.5);
    col += vec3(1.0, 0.86, 0.8) * uFlash * exp(-vHit * vHit / 9000.0) * (1.0 - isSide);
    float band = dot(vPos.xy / uView, uSheenDir) - uSheen;
    col += vec3(1.0, 0.89, 0.84) * 0.34 * exp(-band * band * 140.0) * (1.0 - isSide);
    /* hot glints go white like real glass, instead of clipping to flat yellow */
    float hot = max(col.r, max(col.g, col.b));
    col = mix(col, vec3(hot), smoothstep(0.9, 2.4, hot) * 0.65);
    col = min(col, vec3(1.0));
    a *= vFade * (1.0 - vBlur * mix(0.3, 1.0, isSide));
    if (uClearK > 0.0) {
      vec2 out2 = max(uClear.xy - vScr, vScr - uClear.zw);
      a *= 1.0 - uClearK * 0.88 * (1.0 - smoothstep(-24.0, 56.0, max(out2.x, out2.y)));
    }
    gl_FragColor = vec4(col * a, a);
  }
  `;

  /* ---------- light through the hole: god rays and the hot core ---------- */
  const RAYS_VS = `
  attribute vec2 aPos;
  uniform vec2 uView;
  varying vec2 vScr;
  void main() {
    vScr = (aPos * vec2(0.5, -0.5) + 0.5) * uView;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
  `;

  const RAYS_FS = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  uniform vec2 uImpact;
  uniform float uRays;     // beam strength
  uniform float uReach;    // px the beams reach
  uniform float uCore;     // the hot core
  uniform float uTurn;     // the beams turn slowly (rad)
  uniform vec3 uPhase;
  uniform vec3 uKey;
  uniform vec3 uFill;
  varying vec2 vScr;
  void main() {
    vec2 d = vScr - uImpact;
    float r = length(d);
    float ang = atan(d.y, d.x) + uTurn;
    float b = (0.5 + 0.5 * sin(ang * 7.0 + uPhase.x)) * (0.5 + 0.5 * sin(ang * 11.0 + uPhase.y));
    b += 0.7 * pow(0.5 + 0.5 * sin(ang * 23.0 + uPhase.z), 8.0);
    float beams = pow(b, 1.4) * smoothstep(8.0, 60.0, r);
    float fall = 1.0 / (1.0 + r * r / (uReach * uReach));
    vec3 tint = mix(uFill, uKey, smoothstep(-0.7, 0.2, sin(ang * 2.0 + uPhase.x)));
    vec3 col = tint * beams * fall * uRays + vec3(1.0, 0.82, 0.74) * exp(-r * r / 7000.0) * uCore
      + uKey * 0.05 * fall * uRays;
    gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)) * 0.85);
  }
  `;

  /* ---------- glass dust: points, bokeh when close ---------- */
  const DUST_VS = `
  attribute vec3 aOrigin;
  attribute vec3 aVel;
  attribute vec4 aInfo;    // size, tint (0 white, 1 amber, 2 blue), twinkle phase, delay
  attribute float aLife;
  uniform float uTime;
  uniform float uGravity;
  uniform float uDpr;
  varying vec3 vCol;
  varying float vSoft;
  ${COMMON}
  void main() {
    float pt = max(uTime - aInfo.w, 0.0);
    float k = 2.4;
    vec3 p = aOrigin + aVel * (1.0 - exp(-k * pt)) / k + vec3(0.0, 0.35 * uGravity * pt * pt, 0.0);
    float s;
    gl_Position = project(p, s);
    float life = clamp(1.0 - pt / aLife, 0.0, 1.0) * step(0.0001, uTime - aInfo.w);
    float tw = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(pt * 38.0 + aInfo.z), 3.0);
    vec3 tint = aInfo.y < 0.5 ? vec3(1.0, 0.9, 0.86) : (aInfo.y < 1.5 ? uKey : uFill);
    vSoft = clamp((s - 1.2) * 1.2, 0.0, 1.0);
    float size = aInfo.x * s * (1.0 + vSoft * 5.0);
    vec4 bm = beamAt(gl_Position.xy * vec2(0.5, -0.5) * uView + uView * 0.5);
    tint = mix(tint, bm.rgb * 1.6, bm.a * 0.7);
    float lifeLit = max(life, bm.a * 0.6 * step(0.0001, uTime - aInfo.w) * clamp(1.6 - pt / aLife, 0.0, 1.0));
    vCol = tint * lifeLit * tw * (1.0 + bm.a * 0.8) * (1.0 - vSoft * 0.75) * (1.0 - smoothstep(0.55, 0.8, p.z / uF));
    gl_PointSize = clamp(size * uDpr, 1.0, 64.0);
  }
  `;

  const DUST_FS = `
  precision mediump float;
  varying vec3 vCol;
  varying float vSoft;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d = dot(q, q);
    if (d > 1.0) discard;
    float a = mix(exp(-d * 3.5), 1.0 - smoothstep(0.6, 1.0, d) * 0.8, vSoft);
    gl_FragColor = vec4(vCol * a, max(vCol.r, max(vCol.g, vCol.b)) * a * 0.9);
  }
  `;

  /* ======== from designs/4/gl.js ======== */

  /* Design 4, the WebGL path: one canvas the size of the screen, three passes a frame
     (light through the hole, the glass shards, the dust). Everything it makes is released
     through the run's bag: buffers, programs, the texture and the context itself. */

  const MAX_TEX = 2048;
  const SHARD_LAYOUT = [['aLocal', 3], ['aNormal', 3], ['aCenter', 2], ['aUv', 2], ['aEdge', 3], ['aFace', 1], ['aMotion', 4], ['aSpin', 4]];
  const DUST_LAYOUT = [['aOrigin', 3], ['aVel', 3], ['aInfo', 4], ['aLife', 1]];
  const NO_EDGE = [999, 999, 999];
  const WARM = 0.002;   // the warm-up draw's rays, core and dust time: enough to run each pass, too small to see

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('shader: ' + log);
    }
    return sh;
  }

  function program(gl, vs, fs) {
    const p = gl.createProgram();
    const a = compile(gl, gl.VERTEX_SHADER, vs);
    const b = compile(gl, gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, a);
    gl.attachShader(p, b);
    gl.linkProgram(p);
    gl.deleteShader(a);
    gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(p);
      gl.deleteProgram(p);
      throw new Error('program: ' + log);
    }
    const uni = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i += 1) {
      const info = gl.getActiveUniform(p, i);
      uni[info.name] = gl.getUniformLocation(p, info.name);
    }
    return { p, uni };
  }

  function pushVertex(out, local, normal, s, uv, edge, face) {
    const f = s.f;
    out.push(local[0], local[1], local[2], normal[0], normal[1], normal[2], s.cx, s.cy, uv[0], uv[1],
      edge[0], edge[1], edge[2], face, f.vx, f.vy, f.vz, f.delay, f.axis[0], f.axis[1], f.axis[2], f.spin);
  }

  /* 24 corners a shard: front, back, and the three sides as quads */
  function shardVertices(shards) {
    const out = [];
    shards.forEach((s) => {
      const edges = [[s.heights[0], 0, 0], [0, s.heights[1], 0], [0, 0, s.heights[2]]];
      [0, 1, 2].forEach((i) => pushVertex(out, [s.pts[i][0], s.pts[i][1], 1], [0, 0, 1], s, s.uvs[i], edges[i], 0));
      [0, 2, 1].forEach((i) => pushVertex(out, [s.pts[i][0], s.pts[i][1], -1], [0, 0, -1], s, s.uvs[i], edges[i], 1));
      [0, 1, 2].forEach((i) => {
        const j = (i + 1) % 3;
        const P = s.pts[i]; const Q = s.pts[j];
        let nx = Q[1] - P[1]; let ny = -(Q[0] - P[0]);
        if (nx * (P[0] + Q[0]) + ny * (P[1] + Q[1]) < 0) { nx = -nx; ny = -ny; }
        const len = Math.hypot(nx, ny) || 1;
        const n = [nx / len, ny / len, 0];
        const c = [[P, 1, i], [Q, 1, j], [Q, -1, j], [P, 1, i], [Q, -1, j], [P, -1, i]];
        c.forEach(([pt, z, k]) => pushVertex(out, [pt[0], pt[1], z], n, s, s.uvs[k], NO_EDGE, 2));
      });
    });
    return new Float32Array(out);
  }

  function dustVertices(dust) {
    const out = [];
    dust.forEach((d) => out.push(d.x, d.y, 0, d.vx, d.vy, d.vz, d.size, d.tint, d.phase, d.delay, d.life));
    return new Float32Array(out);
  }

  function upload(gl, data) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  /* looks up a program's attributes once; bind() then costs no lookups and makes nothing per frame */
  function attribs(gl, prog, buffer, layout) {
    const stride = layout.reduce((n, l) => n + l[1], 0) * 4;
    const slots = [];
    let offset = 0;
    layout.forEach(([name, size]) => {
      const loc = gl.getAttribLocation(prog.p, name);
      if (loc >= 0) slots.push([loc, size, offset]);
      offset += size * 4;
    });
    return {
      bind() {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        for (let i = 0; i < slots.length; i += 1) {
          const [loc, size, at] = slots[i];
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, at);
        }
      },
      unbind() { for (let i = 0; i < slots.length; i += 1) gl.disableVertexAttribArray(slots[i][0]); }
    };
  }

  /* the screen picture in a power-of-two texture, so the blur can read its smaller mip levels */
  function screenTexture(gl, bag, shot) {
    const limit = Math.min(MAX_TEX, gl.getParameter(gl.MAX_TEXTURE_SIZE) || MAX_TEX);
    const pot = (n) => Math.min(limit, Math.pow(2, Math.ceil(Math.log2(Math.max(2, n)))));
    const c = document.createElement('canvas');
    c.width = pot(shot.width);
    c.height = pot(shot.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(shot, 0, 0, c.width, c.height);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    c.width = 0; c.height = 0;
    bag.add(() => gl.deleteTexture(tex));
    return tex;
  }

  const rgb = (text) => String(text).split(',').slice(0, 3).map((x) => (Number(x) || 0) / 255);   // 'r, g, b' -> 0..1
  const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };

  /* Returns { draw(u), lost } or throws (the caller falls back to 2D). */
  function createGl({ bag, canvas, shot, shards, dust, pattern, vw, vh, dpr, look, gravity }) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl');
    const state = { lost: false };
    bag.on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); state.lost = true; });
    bag.add(() => {
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose && !state.lost) lose.loseContext();
    });
    const progs = [program(gl, SHARD_VS, SHARD_FS), program(gl, RAYS_VS, RAYS_FS), program(gl, DUST_VS, DUST_FS)];
    progs.forEach((pr) => bag.add(() => gl.deleteProgram(pr.p)));
    const [shardP, raysP, dustP] = progs;
    const shardBuf = upload(gl, shardVertices(shards));
    const quadBuf = upload(gl, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]));
    const dustBuf = upload(gl, dustVertices(dust));
    [shardBuf, quadBuf, dustBuf].forEach((b) => bag.add(() => gl.deleteBuffer(b)));
    const tex = screenTexture(gl, bag, shot);
    const shardCount = shards.length * 24;
    const shardAttr = attribs(gl, shardP, shardBuf, SHARD_LAYOUT);
    const raysAttr = attribs(gl, raysP, quadBuf, [['aPos', 2]]);
    const dustAttr = attribs(gl, dustP, dustBuf, DUST_LAYOUT);
    const key = rgb(look.keyGl); const fill = rgb(look.fillGl);
    const keyDir = unit([-0.25, -0.85, 0.75]); const fillDir = unit([0.7, 0.55, 0.45]);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);

    function common(pr, f) {
      gl.useProgram(pr.p);
      const u = pr.uni;
      if (u.uBeam) gl.uniform3f(u.uBeam, f.beam, f.beamApex, f.beamSlope);
      if (u.uSplit) gl.uniform1f(u.uSplit, f.split);
      if (u.uView) gl.uniform2f(u.uView, vw, vh);
      if (u.uF) gl.uniform1f(u.uF, look.focal);
      if (u.uKey) gl.uniform3fv(u.uKey, key);
      if (u.uFill) gl.uniform3fv(u.uFill, fill);
      if (u.uGravity) gl.uniform1f(u.uGravity, gravity);
      return u;
    }

    function drawRays(f) {
      if (f.rays <= 0.001 && f.core <= 0.001) return;
      const u = common(raysP, f);
      gl.uniform2f(u.uImpact, f.impact.x, f.impact.y);
      gl.uniform1f(u.uRays, f.rays);
      gl.uniform1f(u.uReach, f.reach);
      gl.uniform1f(u.uCore, f.core);
      gl.uniform1f(u.uTurn, f.turn);
      gl.uniform3fv(u.uPhase, pattern.phase);
      gl.blendFunc(gl.ONE, gl.ONE);
      raysAttr.bind();
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raysAttr.unbind();
    }

    function drawShards(f) {
      const u = common(shardP, f);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u.uTex, 0);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uThick, f.thick);
      gl.uniform2f(u.uImpact, f.impact.x, f.impact.y);
      gl.uniform1f(u.uDent, f.dent);
      gl.uniform3fv(u.uKeyDir, keyDir);
      gl.uniform3fv(u.uFillDir, fillDir);
      gl.uniform1f(u.uCrack, f.crack);
      gl.uniform1f(u.uCrackR, f.crackR);
      gl.uniform1f(u.uFlash, f.flash);
      gl.uniform1f(u.uDim, f.dim);
      gl.uniform1f(u.uSheen, f.sheen);
      gl.uniform2f(u.uSheenDir, 0.62, 0.78);
      gl.uniform4f(u.uClear, f.clear[0], f.clear[1], f.clear[2], f.clear[3]);
      gl.uniform1f(u.uClearK, f.clearK);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      shardAttr.bind();
      gl.drawArrays(gl.TRIANGLES, 0, shardCount);
      shardAttr.unbind();
    }

    function drawDust(f) {
      if (f.time <= 0) return;
      const u = common(dustP, f);
      gl.uniform1f(u.uTime, f.time);
      gl.uniform1f(u.uDpr, dpr);
      gl.blendFunc(gl.ONE, gl.ONE);
      dustAttr.bind();
      gl.drawArrays(gl.POINTS, 0, dust.length);
      dustAttr.unbind();
    }

    return {
      get lost() { return state.lost; },
      /* every program draws once before the first shown frame, then the canvas is cleared:
         the rays and dust are not used until the release, and a first use there cost a long frame */
      warm(f) {
        if (state.lost) return;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        drawRays(Object.assign({}, f, { rays: WARM, core: WARM }));
        drawShards(f);
        drawDust(Object.assign({}, f, { time: WARM }));
        gl.clear(gl.COLOR_BUFFER_BIT);
        drawShards(f);
      },
      draw(f) {
        if (state.lost) return false;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        drawRays(f);
        drawShards(f);
        drawDust(f);
        return true;
      }
    };
  }

  window.HAVOC_FLOODLIGHT_GL = Object.freeze({ createGl });
})();
