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
  vec3 warm = mix(uKey, vec3(1.0, 0.94, 0.82), 0.5);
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
export const SHARD_VS = `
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

export const SHARD_FS = `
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
  col += vec3(1.0, 0.93, 0.8) * uFlash * exp(-vHit * vHit / 9000.0) * (1.0 - isSide);
  float band = dot(vPos.xy / uView, uSheenDir) - uSheen;
  col += vec3(1.0, 0.94, 0.84) * 0.34 * exp(-band * band * 140.0) * (1.0 - isSide);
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
export const RAYS_VS = `
attribute vec2 aPos;
uniform vec2 uView;
varying vec2 vScr;
void main() {
  vScr = (aPos * vec2(0.5, -0.5) + 0.5) * uView;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const RAYS_FS = `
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
  vec3 col = tint * beams * fall * uRays + vec3(1.0, 0.9, 0.74) * exp(-r * r / 7000.0) * uCore
    + uKey * 0.05 * fall * uRays;
  gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)) * 0.85);
}
`;

/* ---------- glass dust: points, bokeh when close ---------- */
export const DUST_VS = `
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
  vec3 tint = aInfo.y < 0.5 ? vec3(1.0, 0.95, 0.86) : (aInfo.y < 1.5 ? uKey : uFill);
  vSoft = clamp((s - 1.2) * 1.2, 0.0, 1.0);
  float size = aInfo.x * s * (1.0 + vSoft * 5.0);
  vec4 bm = beamAt(gl_Position.xy * vec2(0.5, -0.5) * uView + uView * 0.5);
  tint = mix(tint, bm.rgb * 1.6, bm.a * 0.7);
  float lifeLit = max(life, bm.a * 0.6 * step(0.0001, uTime - aInfo.w) * clamp(1.6 - pt / aLife, 0.0, 1.0));
  vCol = tint * lifeLit * tw * (1.0 + bm.a * 0.8) * (1.0 - vSoft * 0.75) * (1.0 - smoothstep(0.55, 0.8, p.z / uF));
  gl_PointSize = clamp(size * uDpr, 1.0, 64.0);
}
`;

export const DUST_FS = `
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
