// The phone, built in code (no model file). Real proportions in millimetres:
// 71.5 wide, 147.6 tall, 8.25 deep. Titanium band with a rounded contour, black glass front,
// Dynamic Island, side buttons, antenna lines, frosted back glass and a three-lens camera bump.
// The screen is a shader that crossfades two screen textures and scrolls tall ones.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { STATUS_BAR } from './motion.js';

const DISPLAY_W = 65.6;
const DISPLAY_ASPECT = 2532 / 1170;

export const SIZE = Object.freeze({
  w: 71.5, h: 147.6, d: 8.25,
  r: 11.6,              // outline corner radius
  bevelT: 1.9,          // how far the band rounds front to back
  bevelS: 1.2,          // how far it rounds inward
  lip: 1.25,            // glass inset from the outline
  dispW: DISPLAY_W,
  dispH: DISPLAY_W * DISPLAY_ASPECT,
  displayAspect: DISPLAY_ASPECT,
});

const CORNER = 0.68;    // >0.5523 makes the corners slightly squarer than a circle, like the real one

export function squircleShape(w, h, r, c = CORNER) {
  const s = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, k = r * c;
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.bezierCurveTo(x1 - r + k, y0, x1, y0 + r - k, x1, y0 + r);
  s.lineTo(x1, y1 - r);
  s.bezierCurveTo(x1, y1 - r + k, x1 - r + k, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1);
  s.bezierCurveTo(x0 + r - k, y1, x0, y1 - r + k, x0, y1 - r);
  s.lineTo(x0, y0 + r);
  s.bezierCurveTo(x0, y0 + r - k, x0 + r - k, y0, x0 + r, y0);
  return s;
}

/** A flat shape whose UVs run 0..1 over its own bounds (ShapeGeometry uses raw positions). */
function flatShape(w, h, r, segments = 48, c = CORNER) {
  const geo = new THREE.ShapeGeometry(squircleShape(w, h, r, c), segments);
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) / w + 0.5;
    uv[i * 2 + 1] = pos.getY(i) / h + 0.5;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function smooth(geo) {
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const merged = mergeVertices(geo, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

function bodyGeometry() {
  const { w, h, d, r, bevelT, bevelS } = SIZE;
  const shape = squircleShape(w - 2 * bevelS, h - 2 * bevelS, r - bevelS);
  const depth = d - 2 * bevelT;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bevelT, bevelSize: bevelS, bevelSegments: 10, curveSegments: 40,
  });
  geo.translate(0, 0, -depth / 2);
  return smooth(geo);
}

function materials() {
  return {
    titanium: new THREE.MeshPhysicalMaterial({ color: 0x8e8c87, metalness: 1, roughness: 0.3, envMapIntensity: 1.05 }),
    titaniumDark: new THREE.MeshPhysicalMaterial({ color: 0x6f6e6a, metalness: 1, roughness: 0.42 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x020203, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 0.9,
    }),
    // adds only the reflection over the lit screen (black diffuse + additive blending)
    reflection: new THREE.MeshPhysicalMaterial({
      color: 0x000000, metalness: 0, roughness: 0.05, envMapIntensity: 0.5,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    island: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.25, clearcoat: 0.6 }),
    back: new THREE.MeshPhysicalMaterial({ color: 0x4a4a4c, metalness: 0.1, roughness: 0.62, clearcoat: 0.15, clearcoatRoughness: 0.6 }),
    bump: new THREE.MeshPhysicalMaterial({ color: 0x505053, metalness: 0.1, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }),
    lensGlass: new THREE.MeshPhysicalMaterial({ color: 0x07080c, metalness: 0.2, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }),
    lensCore: new THREE.MeshPhysicalMaterial({ color: 0x141a2a, metalness: 0.9, roughness: 0.2 }),
    flash: new THREE.MeshPhysicalMaterial({ color: 0xd9d2bf, roughness: 0.35, metalness: 0 }),
    seam: new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.7, metalness: 0.2 }),
    port: new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.9 }),
  };
}

const SCREEN_VERTEX = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SCREEN_FRAGMENT = /* glsl */`
  uniform sampler2D mapA;
  uniform sampler2D mapB;
  uniform vec3 winA;      // x: v of the window top, y: window height in v, z: width scale
  uniform vec3 winB;
  uniform float bar;      // share of the display kept black at the top for the status bar
  uniform float mixv;     // 0 shows A, 1 shows B
  uniform float lift;     // the incoming screen rises a little as it fades in
  uniform float bright;
  varying vec2 vUv;
  vec3 pick(sampler2D map, vec3 win, vec2 uv) {
    float down = (1.0 - uv.y - bar) / (1.0 - bar);
    if (down < 0.0) return vec3(0.0);
    float u = 0.5 + (uv.x - 0.5) / win.z;   // outside 0..1 the edge colour carries on
    return texture2D(map, vec2(u, win.x - down * win.y)).rgb;
  }
  void main() {
    vec3 a = pick(mapA, winA, vUv);
    vec2 uvB = vec2(vUv.x, vUv.y - lift * (1.0 - mixv));
    vec3 b = uvB.y < 0.0 ? vec3(0.0) : pick(mapB, winB, uvB);
    float m = smoothstep(0.0, 1.0, mixv);
    gl_FragColor = vec4(mix(a, b, m) * bright, 1.0);
    #include <colorspace_fragment>
  }
`;
const STREAK_FRAGMENT = /* glsl */`
  uniform float shift;
  uniform float strength;
  varying vec2 vUv;
  void main() {
    float d = (vUv.x * 0.55 + vUv.y) - (1.05 + shift);
    float band = exp(-d * d * 60.0) * 0.8 + exp(-pow(d + 0.16, 2.0) * 300.0) * 0.35;
    float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(0.0, 0.08, 1.0 - vUv.x);
    gl_FragColor = vec4(vec3(band * strength * edge), 1.0);
  }
`;

function blackTexture() {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addSideParts(group, m) {
  const { w, h, d } = SIZE;
  const button = (len, x, yTop) => {
    const geo = new RoundedBoxGeometry(1.3, len, 3.1, 3, 0.55);
    const mesh = new THREE.Mesh(geo, m.titanium);
    mesh.position.set(x, h / 2 - yTop - len / 2, 0);
    group.add(mesh);
  };
  const left = -w / 2 - 0.05, right = w / 2 + 0.05;
  button(7.2, left, 24);     // action button
  button(11.5, left, 36);    // volume up
  button(11.5, left, 50.5);  // volume down
  button(17, right, 38);     // side button

  const flat = d - 2 * SIZE.bevelT + 0.6;
  const seamSide = new THREE.BoxGeometry(0.14, 0.9, flat);
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sy]) => {
    const seam = new THREE.Mesh(seamSide, m.seam);
    seam.position.set(sx * (w / 2 + 0.02), sy * (h / 2 - 16.5), 0);
    group.add(seam);
  });
  const seamEnd = new THREE.BoxGeometry(0.9, 0.14, flat);
  [-1, 1].forEach((sx) => {
    const seam = new THREE.Mesh(seamEnd, m.seam);
    seam.position.set(sx * 15, -h / 2 - 0.02, 0);
    group.add(seam);
  });
  const port = new THREE.Mesh(new RoundedBoxGeometry(9, 0.3, 3.2, 2, 0.14), m.port);
  port.position.set(0, -h / 2 + 0.05, 0);
  group.add(port);
}

function addBack(group, m) {
  const { w, h, d, lip, r } = SIZE;
  const back = new THREE.Mesh(flatShape(w - 2 * lip, h - 2 * lip, r - lip, 40), m.back);
  back.rotation.y = Math.PI;
  back.position.z = -d / 2 - 0.02;
  group.add(back);

  // camera bump: seen from the back it is top-left, so from the front's axes it sits at +x
  const bumpSize = 37, bumpH = 1.2;
  const bump = new THREE.Group();
  const plate = new THREE.ExtrudeGeometry(squircleShape(bumpSize - 0.8, bumpSize - 0.8, 7.6), {
    depth: bumpH - 0.7, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.4, bevelSegments: 4, curveSegments: 24,
  });
  const plateMesh = new THREE.Mesh(smooth(plate), m.bump);
  plateMesh.rotation.y = Math.PI;
  bump.add(plateMesh);
  bump.position.set(w / 2 - 3.6 - bumpSize / 2, h / 2 - 3.6 - bumpSize / 2, -d / 2 - 0.02);
  group.add(bump);
  const plateTop = -(bumpH - 0.7 + 0.35);

  const lens = (x, y) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.6, 1.5, 56), m.titanium);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, y, plateTop - 0.65);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(6.5, 56), m.lensGlass);
    glass.rotation.y = Math.PI;
    glass.position.set(x, y, plateTop - 1.41);
    const core = new THREE.Mesh(new THREE.CircleGeometry(3.3, 40), m.lensCore);
    core.rotation.y = Math.PI;
    core.position.set(x, y, plateTop - 1.42);
    bump.add(ring, glass, core);
  };
  lens(8.4, 8.6);
  lens(8.4, -8.6);
  lens(-8.4, 0);
  const dot = (x, y, radius, mat) => {
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), mat);
    mesh.rotation.y = Math.PI;
    mesh.position.set(x, y, plateTop - 0.02);
    bump.add(mesh);
  };
  dot(-10.6, 11.2, 2.4, m.flash);
  dot(-10.6, -11.2, 2.0, m.lensGlass);
}

/** Builds the whole phone. Returns the group plus the handles the scene animates. */
export function buildPhone() {
  const { w, h, d, lip, r, dispW, dispH } = SIZE;
  const m = materials();
  const group = new THREE.Group();

  group.add(new THREE.Mesh(bodyGeometry(), m.titanium));

  const glass = new THREE.Mesh(flatShape(w - 2 * lip, h - 2 * lip, r - lip, 48), m.glass);
  glass.position.z = d / 2 + 0.02;
  group.add(glass);

  const black = blackTexture();
  const screenMaterial = new THREE.ShaderMaterial({
    uniforms: {
      mapA: { value: black }, mapB: { value: black },
      winA: { value: new THREE.Vector3(1, 1, 1) }, winB: { value: new THREE.Vector3(1, 1, 1) },
      bar: { value: STATUS_BAR },
      mixv: { value: 0 }, lift: { value: 0 }, bright: { value: 1 },
    },
    vertexShader: SCREEN_VERTEX,
    fragmentShader: SCREEN_FRAGMENT,
    toneMapped: false,
  });
  const dispR = r - lip - (w - 2 * lip - dispW) / 2 - 0.25;
  const screen = new THREE.Mesh(flatShape(dispW, dispH, dispR, 64), screenMaterial);
  screen.position.z = d / 2 + 0.04;
  group.add(screen);

  const islandW = 12.6, islandH = 3.7;
  const island = new THREE.Mesh(flatShape(islandW, islandH, islandH / 2, 24, 0.5523), m.island);
  island.position.set(0, dispH / 2 - 1.15 - islandH / 2, d / 2 + 0.06);
  group.add(island);
  const islandLens = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), m.lensCore);
  islandLens.position.set(islandW / 2 - 1.9, island.position.y, d / 2 + 0.065);
  group.add(islandLens);

  const reflection = new THREE.Mesh(flatShape(dispW, dispH, dispR, 64), m.reflection);
  reflection.position.z = d / 2 + 0.08;
  group.add(reflection);

  const streakMaterial = new THREE.ShaderMaterial({
    uniforms: { shift: { value: 0 }, strength: { value: 0.06 } },
    vertexShader: SCREEN_VERTEX,
    fragmentShader: STREAK_FRAGMENT,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const streak = new THREE.Mesh(flatShape(w - 2 * lip, h - 2 * lip, r - lip, 48), streakMaterial);
  streak.position.z = d / 2 + 0.09;
  group.add(streak);

  addSideParts(group, m);
  addBack(group, m);

  return { group, screenMaterial, streakMaterial };
}
