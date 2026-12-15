/* Design 4, the WebGL path: one canvas the size of the screen, three passes a frame
   (light through the hole, the glass shards, the dust). Everything it makes is released
   through the run's bag: buffers, programs, the texture and the context itself. */
import { SHARD_VS, SHARD_FS, RAYS_VS, RAYS_FS, DUST_VS, DUST_FS } from './shaders.js';
import { GRAVITY } from './geometry.js';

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

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); };

/* Returns { draw(u), lost } or throws (the caller falls back to 2D). */
export function createGl({ bag, canvas, shot, shards, dust, pattern, vw, vh, dpr, look }) {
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
  const key = rgb(look.key); const fill = rgb(look.fill);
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
    if (u.uGravity) gl.uniform1f(u.uGravity, GRAVITY);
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
