// The 3D office on the Overview page: 8 people at their desks who do what the ledger says they do.
// This is the source. The website loads the packed file dashboard/office.js. After a change here, pack it again:
//   npm i --no-save three@0.188.0 esbuild
//   npx esbuild office3d/office.js --bundle --minify --format=esm --outfile=dashboard/office.js
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Color, Vector2, Vector3, Raycaster, MathUtils, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, PMREMGenerator,
  HemisphereLight, DirectionalLight, PointLight, MeshStandardMaterial, MeshBasicMaterial, BoxGeometry, SphereGeometry, CapsuleGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, PlaneGeometry, IcosahedronGeometry, CircleGeometry, DoubleSide,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---------- Small tools ----------
const mats = new Map();
const mat = (color, more = {}) => { const k = color + JSON.stringify(more); if (!mats.has(k)) mats.set(k, new MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...more })); return mats.get(k); };
const geos = new Map();
const geo = (Type, ...a) => { const k = Type.name + a.join(); if (!geos.has(k)) geos.set(k, new Type(...a)); return geos.get(k); };
function put(parent, g, m, x = 0, y = 0, z = 0, set = {}) {
  const o = new Mesh(g, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); if (set.r) o.rotation.set(...set.r); if (set.s) o.scale.set(...set.s); o.castShadow = set.shadow !== false; o.receiveShadow = true; parent.add(o); return o;
}
const box = (p, w, h, d, m, x, y, z, set) => put(p, geo(RoundedBoxGeometry, w, h, d, 2, Math.min(w, h, d) * 0.22), m, x, y, z, set);
const ball = (p, r, m, x, y, z, set) => put(p, geo(SphereGeometry, r, 20, 14), m, x, y, z, set);
const tube = (p, a, b, h, m, x, y, z, set) => put(p, geo(CylinderGeometry, a, b, h, 20), m, x, y, z, set);
const pill = (p, r, l, m, x, y, z, set) => put(p, geo(CapsuleGeometry, r, l, 5, 12), m, x, y, z, set);
const group = (p, x = 0, y = 0, z = 0) => { const g = new Group(); g.position.set(x, y, z); p.add(g); return g; };
/** Things that never move become one mesh for each material. That keeps the picture fast. */
function bake(root) {
  root.updateMatrixWorld(true); const by = new Map(); const out = new Group();
  root.traverse((o) => { if (!o.isMesh) return; const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); const k = o.material.uuid + o.castShadow; if (!by.has(k)) by.set(k, { m: o.material, cast: o.castShadow, list: [] }); by.get(k).list.push(g); });
  for (const { m, cast, list } of by.values()) { const o = new Mesh(mergeGeometries(list), m); o.castShadow = cast; o.receiveShadow = true; out.add(o); }
  return out;
}
function picture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }
const mix = MathUtils.lerp; const wave = (t, speed, shift = 0) => Math.sin(t * speed + shift);

// ---------- The 8 employees: place, colour, looks, and the thing on the desk that shows their job ----------
const PM = 'hr-chief-of-staff';
const PEOPLE = [
  { id: PM, x: 4.75, z: 1.75, color: '#0d7363', glow: '#3fe0b8', skin: '#e3a982', hair: '#2b1d16', style: 'side', suit: '#1f2f38', glasses: true },
  { id: 'talent-sourcer', x: -4.75, z: -2.1, color: '#d2523a', glow: '#ff8a66', skin: '#f2c9a5', hair: '#8a4b22', style: 'tail' },
  { id: 'resume-parser', x: -1.6, z: -2.1, color: '#c98a12', glow: '#ffc247', skin: '#8d5a3b', hair: '#17110f', style: 'curly' },
  { id: 'jd-outreach-writer', x: 1.55, z: -2.1, color: '#3273cf', glow: '#6fa9ff', skin: '#f0c4a0', hair: '#d9a441', style: 'long' },
  { id: 'pipeline-manager', x: 4.7, z: -2.1, color: '#8258d0', glow: '#b48cff', skin: '#c98f66', hair: '#1d1714', style: 'short', beard: true },
  { id: 'onboarding-coordinator', x: -4.75, z: 1.75, color: '#cf4a85', glow: '#ff7db5', skin: '#6f4530', hair: '#120d0c', style: 'bun' },
  { id: 'hr-analyst', x: -1.6, z: 1.75, color: '#4f922c', glow: '#9be36a', skin: '#efc8a8', hair: '#5b3a22', style: 'short', glasses: true },
  { id: 'compliance-auditor', x: 1.55, z: 1.75, color: '#12849f', glow: '#5fd4f2', skin: '#d8a27c', hair: '#8f9499', style: 'side' },
];

// ---------- A person ----------
const HIP = 0.52; const ARM = 0.25; const LEG = 0.44;
function person(p) {
  const root = new Group(); const body = group(root, 0, HIP, 0); const skin = mat(p.skin, { roughness: 0.62 }); const hair = mat(p.hair, { roughness: 0.9 }); const top = mat(p.suit || p.color, { roughness: 0.85 }); const pants = mat('#2c3942');
  const chest = group(body);
  pill(chest, 0.175, 0.24, top, 0, 0.27, 0, { s: [1.12, 1, 0.8] }); pill(chest, 0.15, 0.07, pants, 0, 0.02, 0, { s: [1.15, 0.8, 0.9] });
  if (p.suit) { put(chest, geo(ConeGeometry, 0.075, 0.26, 3), '#f4f7f6', 0, 0.4, 0.122, { r: [Math.PI - 0.12, 0, 0], s: [1, 1, 0.3], shadow: false }); box(chest, 0.036, 0.2, 0.012, p.color, 0, 0.36, 0.152, { r: [-0.07, 0, 0] }); } else { put(chest, geo(TorusGeometry, 0.075, 0.018, 8, 20), '#f4f7f6', 0, 0.505, 0.012, { r: [Math.PI / 2 - 0.15, 0, 0] }); box(chest, 0.07, 0.09, 0.01, '#f7faf9', 0.07, 0.33, 0.142); }
  tube(chest, 0.052, 0.058, 0.1, skin, 0, 0.535, 0);
  // Head
  const head = group(chest, 0, 0.575, 0); ball(head, 0.152, skin, 0, 0.125, 0, { s: [0.94, 1.08, 0.96] });
  for (const s of [-1, 1]) ball(head, 0.032, skin, 0.142 * s, 0.12, 0, { s: [0.6, 1, 0.9] });
  const eyes = group(head, 0, 0.135, 0.135);
  for (const s of [-1, 1]) { ball(eyes, 0.026, '#ffffff', 0.054 * s, 0, 0, { s: [1, 1.1, 0.45], shadow: false }); ball(eyes, 0.0155, '#1c2326', 0.054 * s, 0, 0.0095, { s: [1, 1.15, 0.5], shadow: false }); box(head, 0.05, 0.012, 0.014, hair, 0.054 * s, 0.184, 0.136, { r: [0, 0, -0.12 * s], shadow: false }); }
  ball(head, 0.018, skin, 0, 0.103, 0.148, { s: [0.9, 1, 1], shadow: false });
  put(head, geo(TorusGeometry, 0.034, 0.0065, 6, 14, Math.PI), '#9b3f3a', 0, 0.075, 0.137, { r: [0.22, 0, Math.PI], shadow: false });
  if (p.glasses) { for (const s of [-1, 1]) put(head, geo(TorusGeometry, 0.036, 0.0055, 6, 20), '#20282c', 0.054 * s, 0.135, 0.153, { shadow: false }); box(head, 0.03, 0.007, 0.007, '#20282c', 0, 0.14, 0.158, { shadow: false }); }
  if (p.beard) ball(head, 0.13, hair, 0, 0.055, 0.022, { s: [0.95, 0.72, 0.9] });
  const cap = (a = 0.62) => put(head, geo(SphereGeometry, 0.166, 24, 14, 0, Math.PI * 2, 0, Math.PI * a), hair, 0, 0.142, -0.016, { r: [-0.42, 0, 0], s: [0.97, 1.03, 1] });
  cap(p.style === 'short' ? 0.5 : 0.56);
  if (p.style === 'side') ball(head, 0.09, hair, 0.045, 0.265, 0.07, { s: [1.35, 0.55, 0.85], r: [0, 0, -0.2] });
  if (p.style === 'short') ball(head, 0.1, hair, 0, 0.27, 0.03, { s: [1.15, 0.5, 1.05] });
  if (p.style === 'curly') for (let i = 0; i < 17; i++) { const a = i * 2.4; const r = Math.sqrt(i / 17); ball(head, 0.056, hair, Math.cos(a) * r * 0.15, 0.3 - r * r * 0.13, Math.sin(a) * r * 0.14 - 0.03); }
  if (p.style === 'bun') { ball(head, 0.082, hair, 0, 0.33, -0.05); put(head, geo(TorusGeometry, 0.05, 0.015, 8, 18), p.color, 0, 0.285, -0.04, { r: [Math.PI / 2, 0, 0] }); }
  const tail = group(head, 0, 0.2, -0.15);
  if (p.style === 'tail') { ball(tail, 0.045, p.color, 0, 0, -0.012); pill(tail, 0.05, 0.2, hair, 0, -0.13, -0.055, { r: [0.28, 0, 0] }); }
  if (p.style === 'long') { pill(head, 0.105, 0.17, hair, 0, 0.02, -0.085, { s: [1.38, 1, 0.68] }); for (const s of [-1, 1]) pill(head, 0.036, 0.17, hair, 0.136 * s, 0.03, 0.012); }
  // Arms and legs: a joint at the shoulder, elbow, hip and knee
  const limb = (s) => { const up = group(chest, 0.215 * s, 0.445, 0); pill(up, 0.054, ARM - 0.05, top, 0, -ARM / 2, 0); ball(up, 0.066, top, 0, 0, 0); const low = group(up, 0, -ARM, 0); pill(low, 0.045, ARM - 0.09, p.suit ? top : skin, 0, -ARM / 2 + 0.02, 0); const hand = group(low, 0, -ARM, 0); ball(hand, 0.05, skin, 0, 0, 0, { s: [0.85, 1.05, 0.7] }); return { up, low, hand }; };
  const leg = (s) => { const up = group(body, 0.09 * s, 0, 0); pill(up, 0.078, LEG - 0.12, pants, 0, -LEG / 2, 0); const low = group(up, 0, -LEG, 0); pill(low, 0.062, LEG - 0.12, pants, 0, -LEG / 2 + 0.05, 0); box(low, 0.11, 0.08, 0.23, '#f2f4f3', 0, -LEG + 0.02, 0.05); return { up, low }; };
  const rig = { root, body, chest, head, eyes, tail, L: limb(1), R: limb(-1), l: leg(1), r: leg(-1) };
  rig.mug = group(rig.R.hand, 0, -0.03, 0.055); tube(rig.mug, 0.042, 0.036, 0.09, p.color, 0, 0, 0, { r: [Math.PI / 2 + 0.2, 0, 0] });
  rig.pad = group(rig.L.hand, -0.05, -0.02, 0.05); box(rig.pad, 0.2, 0.27, 0.018, '#1d272b', 0, 0, 0, { r: [-0.5, 0, 0] }); box(rig.pad, 0.17, 0.23, 0.006, mat(p.glow, { emissive: p.glow, emissiveIntensity: 0.5 }), 0, 0.005, 0.012, { r: [-0.5, 0, 0], shadow: false });
  rig.mug.visible = rig.pad.visible = false;
  return rig;
}

// ---------- The thing on each desk. It wakes up while its employee works ----------
function tool(p) {
  const g = new Group(); const m = mat(p.glow, { emissive: p.glow, emissiveIntensity: 0.55, roughness: 0.4 }); const white = '#fbfdfc'; let move = () => {};
  if (p.id === 'talent-sourcer') { // a globe with places where jobs were found
    const globe = group(g, 0, 0.2, 0); ball(globe, 0.16, '#2f86b8'); for (let i = 0; i < 9; i++) { const v = new Vector3().setFromSphericalCoords(0.15, 0.7 + (i % 3) * 0.6, i * 1.9); put(globe, geo(IcosahedronGeometry, 0.062, 1), '#6bb35c', v.x, v.y, v.z, { s: [1, 0.8, 1] }); }
    const pins = [0.4, 2.2, 4.1].map((a, i) => { const v = new Vector3().setFromSphericalCoords(0.185, 1 + i * 0.25, a); return ball(globe, 0.024, m, v.x, v.y, v.z); }); tube(g, 0.07, 0.09, 0.03, '#39474d', 0, 0.015, 0);
    move = (t, w) => { globe.rotation.y = t * (0.25 + w * 1.6); pins.forEach((o, i) => o.scale.setScalar(1 + w * 0.7 * Math.max(0, wave(t, 5, i * 2)))); };
  } else if (p.id === 'resume-parser') { // resumes travel from one pile to the other
    for (const [x, n] of [[-0.15, 6], [0.15, 4]]) for (let i = 0; i < n; i++) box(g, 0.17, 0.012, 0.23, i % 2 ? white : '#e7eeeb', x, 0.008 + i * 0.013, 0, { r: [0, wave(i, 3) * 0.12, 0] });
    const pages = [0, 1, 2].map(() => { const q = group(g); box(q, 0.16, 0.008, 0.22, white); box(q, 0.1, 0.004, 0.03, m, 0, 0.007, -0.06, { shadow: false }); box(q, 0.11, 0.004, 0.012, '#9fb0ab', 0, 0.007, 0, { shadow: false }); box(q, 0.11, 0.004, 0.012, '#9fb0ab', 0, 0.007, 0.04, { shadow: false }); return q; });
    move = (t, w) => pages.forEach((q, i) => { const k = (t * 0.55 + i / 3) % 1; q.visible = w > 0.3; q.position.set(mix(-0.15, 0.15, k), 0.09 + Math.sin(k * Math.PI) * 0.34, 0); q.rotation.z = -Math.sin(k * Math.PI * 2) * 0.6; });
  } else if (p.id === 'jd-outreach-writer') { // posts pop up like messages
    tube(g, 0.045, 0.04, 0.11, p.color, 0, 0.055, 0); for (let i = 0; i < 3; i++) tube(g, 0.008, 0.008, 0.17, ['#ffc247', '#ff8a66', '#3fe0b8'][i], -0.015 + i * 0.015, 0.14, 0, { r: [wave(i, 2) * 0.25, 0, (i - 1) * 0.22] });
    const posts = [0, 1, 2].map((i) => { const q = group(g); box(q, 0.23, 0.14, 0.025, i % 2 ? white : m); put(q, geo(ConeGeometry, 0.03, 0.05, 3), i % 2 ? white : m, -0.06, -0.085, 0, { r: [0, 0, Math.PI] }); for (let k = 0; k < 2; k++) box(q, 0.15 - k * 0.05, 0.016, 0.008, i % 2 ? m : white, -k * 0.025, 0.022 - k * 0.04, 0.015, { shadow: false }); return q; });
    move = (t, w) => posts.forEach((q, i) => { const k = (t * 0.33 + i / 3) % 1; q.visible = w > 0.3; q.position.set(wave(t, 1.3, i * 2) * 0.06, 0.24 + k * 0.62, 0); q.scale.setScalar(Math.max(0.01, Math.min(1, k * 5) * Math.min(1, (1 - k) * 4))); q.rotation.y = wave(t, 1.1, i) * 0.35; });
  } else if (p.id === 'pipeline-manager') { // candidates move through three stages
    box(g, 0.5, 0.34, 0.02, '#f1efe9', 0, 0.21, -0.02); for (const x of [-0.083, 0.083]) box(g, 0.006, 0.3, 0.006, '#c9c5bb', x, 0.21, -0.006, { shadow: false }); for (const x of [-0.2, 0.2]) box(g, 0.02, 0.05, 0.12, '#39474d', x, 0.02, -0.02);
    const cards = [0, 1, 2, 3].map((i) => box(g, 0.115, 0.055, 0.014, mat(['#8258d0', '#3fbf9c', '#ff8a66', '#ffc247'][i]), 0, 0, 0));
    move = (t, w) => cards.forEach((c, i) => { const k = (t * 0.22 * w + i * 0.8) % 3; const col = Math.floor(k); const s = MathUtils.smoothstep(k - col, 0.7, 1); c.position.set(-0.165 + Math.min(2, col + (col < 2 ? s : 0)) * 0.165, 0.325 - i * 0.073, 0.006 + Math.sin(s * Math.PI) * 0.05); });
  } else if (p.id === 'onboarding-coordinator') { // a welcome gift
    const gift = group(g, 0, 0, 0); box(gift, 0.23, 0.17, 0.23, p.color, 0, 0.085, 0); box(gift, 0.235, 0.172, 0.05, m, 0, 0.0865, 0); const lid = group(gift, 0, 0.18, 0); box(lid, 0.255, 0.045, 0.255, p.color); box(lid, 0.26, 0.047, 0.05, m); for (const s of [-1, 1]) put(lid, geo(TorusGeometry, 0.037, 0.013, 8, 16), m, 0.034 * s, 0.05, 0, { r: [0, 0, 0.5 * s] });
    const stars = [0, 1, 2, 3].map((i) => put(g, geo(IcosahedronGeometry, 0.028, 0), i % 2 ? m : mat('#ffc247', { emissive: '#ffc247', emissiveIntensity: 0.4 }), 0, 0, 0));
    move = (t, w) => { lid.position.y = 0.18 + w * (0.09 + 0.05 * wave(t, 3)); lid.rotation.z = w * wave(t, 2) * 0.14; stars.forEach((s, i) => { const k = (t * 0.6 + i / 4) % 1; s.visible = w > 0.3; s.position.set(Math.cos(i * 1.6) * k * 0.23, 0.16 + k * 0.55, Math.sin(i * 1.6) * k * 0.2); s.scale.setScalar(1.05 - k); s.rotation.set(t * 2, t * 3, 0); }); };
  } else if (p.id === 'hr-analyst') { // a bar chart that grows
    box(g, 0.46, 0.022, 0.16, '#39474d', 0, 0.011, 0); const bars = [0.18, 0.3, 0.24, 0.42].map((h, i) => { const b = box(g, 0.075, 1, 0.075, i === 3 ? m : mat(p.color), -0.16 + i * 0.106, 0, 0); return [b, h]; });
    move = (t, w) => bars.forEach(([b, h], i) => { const k = h * (0.55 + w * (0.55 + 0.4 * wave(t, 2.4, i * 1.3))); b.scale.y = k; b.position.y = 0.02 + k / 2; });
  } else if (p.id === 'compliance-auditor') { // a magnifying glass over a paper
    box(g, 0.25, 0.022, 0.32, '#8b6a45', 0, 0.011, 0); box(g, 0.21, 0.008, 0.27, white, 0, 0.026, 0.005); for (let i = 0; i < 5; i++) box(g, 0.14, 0.004, 0.012, '#9fb0ab', -0.01, 0.032, -0.09 + i * 0.045, { shadow: false }); box(g, 0.09, 0.03, 0.03, '#b9c4c1', 0, 0.035, -0.15);
    const glass = group(g); put(glass, geo(TorusGeometry, 0.07, 0.013, 10, 26), m, 0, 0, 0, { r: [Math.PI / 2, 0, 0] }); put(glass, geo(CircleGeometry, 0.066, 24), mat('#dff6ff', { transparent: true, opacity: 0.4 }), 0, 0, 0, { r: [-Math.PI / 2, 0, 0], shadow: false }); tube(glass, 0.012, 0.015, 0.12, '#39474d', 0.1, 0, 0.08, { r: [Math.PI / 2, 0, -0.9] });
    const ok = group(g, 0, 0.3, 0); box(ok, 0.05, 0.02, 0.02, m, -0.037, -0.013, 0, { r: [0, 0, -0.8] }); box(ok, 0.12, 0.02, 0.02, m, 0.025, 0.013, 0, { r: [0, 0, 0.9] });
    move = (t, w) => { glass.position.set(wave(t, 1.7) * 0.07 * w, 0.06 + w * 0.07, wave(t, 1.1) * 0.09 * w); const k = (t * 0.5) % 1; ok.visible = w > 0.3; ok.scale.setScalar(Math.max(0.01, Math.sin(k * Math.PI) * 1.7)); ok.position.y = 0.28 + k * 0.22; };
  } else { // the Project Manager: the team in small, with work going round
    const hub = group(g, 0, 0.27, 0); ball(hub, 0.055, m); const dots = PEOPLE.slice(1).map((q, i) => ball(hub, 0.03, mat(q.glow, { emissive: q.glow, emissiveIntensity: 0.4 }), Math.cos(i * 0.9) * 0.18, 0, Math.sin(i * 0.9) * 0.18)); put(hub, geo(TorusGeometry, 0.18, 0.005, 6, 40), '#b7cbc5', 0, 0, 0, { r: [Math.PI / 2, 0, 0] }); tube(g, 0.012, 0.012, 0.2, '#39474d', 0, 0.12, 0); tube(g, 0.08, 0.09, 0.025, '#39474d', 0, 0.012, 0);
    move = (t, w) => { hub.rotation.y = t * (0.3 + w * 1.4); hub.rotation.x = 0.25; dots.forEach((d, i) => d.scale.setScalar(1 + w * 0.6 * Math.max(0, wave(t, 4, i)))); };
  }
  return { g, move };
}

// ---------- The room ----------
const W = 14.6; const D = 9.4; const BACK = -4.7; const LEFT = -7.3;
function room(sky) {
  const s = new Group(); const wood = '#c79a6b'; const wall = '#eef3ef';
  box(s, W + 0.3, 0.3, D + 0.3, '#b9c9c2', 0, -0.17, 0); const boards = ['#e3c7a3', '#dcbd97', '#e7ceac']; for (let i = 0; i < 16; i++) put(s, geo(BoxGeometry, W, 0.03, D / 16 - 0.012), boards[i % 3], 0, 0, BACK + (i + 0.5) * (D / 16), { shadow: false });
  // Back wall with a wide window, left wall
  const H = 3; const wx = 1.9; const ww = 7.4; const wy = 1.72; const wh = 1.7; const zb = BACK - 0.08; const half = (W - ww) / 2;
  box(s, half + wx, H, 0.16, wall, -W / 2 + (half + wx) / 2, H / 2, zb); box(s, half - wx, H, 0.16, wall, W / 2 - (half - wx) / 2, H / 2, zb); box(s, ww, wy - wh / 2, 0.16, wall, wx, (wy - wh / 2) / 2, zb); box(s, ww, H - wy - wh / 2, 0.16, wall, wx, H - (H - wy - wh / 2) / 2, zb);
  box(s, 0.16, H, D + 0.16, '#dfeae4', LEFT - 0.08, H / 2, 0); box(s, W, 0.12, 0.05, '#c3d3cb', 0, 0.09, BACK + 0.02); box(s, 0.05, 0.12, D, '#b8cac1', LEFT + 0.02, 0.09, 0);
  for (let i = 0; i <= 4; i++) box(s, 0.07, wh, 0.2, '#ffffff', wx - ww / 2 + (i * ww) / 4, wy, zb); for (const y of [-1, 1]) box(s, ww + 0.1, 0.08, 0.26, '#ffffff', wx, wy + (y * wh) / 2, zb);
  // Carpets
  put(s, geo(CylinderGeometry, 1.75, 1.75, 0.02, 48), '#0f6a5b', 4.75, 0.024, 1.35, { shadow: false }); put(s, geo(CylinderGeometry, 1.62, 1.62, 0.02, 48), '#15806d', 4.75, 0.028, 1.35, { shadow: false }); box(s, 9.4, 0.02, 1.15, '#cfe0d8', -1.6, 0.022, -0.45, { shadow: false });
  // Shelf with folders, plants, coffee corner
  const shelf = group(s, LEFT + 0.25, 0, -2.6); box(shelf, 0.42, 2.1, 1.9, wood, 0, 1.05, 0); for (let r = 0; r < 4; r++) { box(shelf, 0.4, 0.42, 1.76, '#8d673f', 0.03, 0.32 + r * 0.49, 0, { shadow: false }); for (let k = 0; k < 9; k++) if ((r * 7 + k * 3) % 8) box(shelf, 0.26, 0.28 + ((k * 5 + r) % 3) * 0.035, 0.12, PEOPLE[(k * 3 + r) % 8].color, 0.12, 0.29 + r * 0.49, -0.74 + k * 0.183, { shadow: false }); }
  const plant = (x, z, k = 1) => { const g = group(s, x, 0, z); g.scale.setScalar(k); tube(g, 0.24, 0.17, 0.42, '#e8eeeb', 0, 0.21, 0); for (let i = 0; i < 13; i++) { const a = i * 2.4; const up = 0.62 + (i % 4) * 0.2; ball(g, 0.16, i % 2 ? '#2f8f5b' : '#3fa86c', Math.cos(a) * 0.22, up, Math.sin(a) * 0.22, { s: [0.55, 1.5, 0.3], r: [Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5] }); } };
  plant(6.75, -4.05, 1.25); plant(-6.7, 4.05, 1.05); plant(-6.75, -4.1, 0.95); plant(6.85, 3.95, 0.8);
  const bar = group(s, LEFT + 0.38, 0, 1.25); box(bar, 0.62, 0.92, 1.7, '#f6f8f7', 0, 0.46, 0); box(bar, 0.68, 0.06, 1.78, wood, 0, 0.94, 0); box(bar, 0.36, 0.44, 0.36, '#2b363b', -0.05, 1.19, -0.45); box(bar, 0.05, 0.08, 0.14, '#ff8a66', 0.14, 1.28, -0.45); for (let i = 0; i < 4; i++) tube(bar, 0.05, 0.042, 0.1, PEOPLE[i + 1].color, 0.02, 1.02, 0.05 + i * 0.17);
  // Seen through the window: the sky and the towers of Riga
  put(s, geo(PlaneGeometry, 9.2, 2.5), sky, wx - 0.35, 1.4, BACK - 0.6, { shadow: false });
  const city = mat('#6d8794', { roughness: 1 }); const far = BACK - 0.52; [[-3.4, 0.9], [-2.7, 1.25], [-1.9, 1], [-1.1, 1.35], [0.9, 1.1], [1.6, 1.4], [2.5, 1], [3.3, 1.3]].forEach(([x, h]) => { put(s, geo(BoxGeometry, 0.72, h, 0.1), city, wx + x, 0.1 + h / 2, far, { shadow: false }); put(s, geo(ConeGeometry, 0.5, 0.3, 4), city, wx + x, 0.25 + h, far, { r: [0, Math.PI / 4, 0], s: [1, 1, 0.2], shadow: false }); });
  for (const [x, h] of [[-0.2, 1.65], [-2.3, 1.45], [2.05, 1.5]]) { put(s, geo(BoxGeometry, 0.26, h, 0.1), city, wx + x, 0.1 + h / 2, far + 0.05, { shadow: false }); put(s, geo(ConeGeometry, 0.17, 0.85, 8), city, wx + x, 0.5 + h, far + 0.05, { s: [1, 1, 0.4], shadow: false }); }
  // Desks and chairs
  for (const p of PEOPLE) {
    const boss = p.id === PM; const g = group(s, p.x, 0, p.z); const w = boss ? 2.05 : 1.85; box(g, w, 0.06, 0.82, boss ? '#8a5a38' : '#f7f4ee', 0, 0.72, 0); box(g, w - 0.1, 0.34, 0.035, boss ? '#754a2c' : p.color, 0, 0.5, 0.32); for (const x of [-1, 1]) box(g, 0.06, 0.7, 0.7, boss ? '#6a4328' : '#dfe6e2', x * (w / 2 - 0.08), 0.35, 0);
    const c = group(g, 0, 0, -0.68); box(c, 0.5, 0.09, 0.48, '#2f3b41', 0, 0.42, 0); tube(c, 0.03, 0.03, 0.34, '#8b999e', 0, 0.23, 0); for (let i = 0; i < 5; i++) box(c, 0.05, 0.035, 0.3, '#59666c', Math.sin(i * 1.257) * 0.13, 0.06, Math.cos(i * 1.257) * 0.13, { r: [0, i * 1.257, 0] }); box(c, 0.46, boss ? 0.72 : 0.5, 0.08, boss ? '#22333a' : '#3a474e', 0, boss ? 0.86 : 0.76, -0.25, { r: [-0.1, 0, 0] });
    box(g, 0.42, 0.016, 0.28, '#c7d0d3', 0, 0.758, -0.08); box(g, 0.36, 0.006, 0.13, '#56636a', 0, 0.768, -0.12, { shadow: false }); // the laptop
    if (boss) { box(g, 0.34, 0.1, 0.06, '#d9b45a', 0, 0.8, 0.34); }
  }
  // Boards on the walls
  const text = (w, h, draw, x, y, z, r = 0) => put(s, geo(PlaneGeometry, w, h), new MeshStandardMaterial({ map: picture(Math.round(w * 300), Math.round(h * 300), draw), roughness: 0.9 }), x, y, z, { r: [0, r, 0], shadow: false });
  box(s, 2.75, 1.35, 0.06, '#0b3b33', -4.35, 1.95, BACK + 0.03);
  text(2.6, 1.2, (c, w, h) => { c.fillStyle = '#0d5a4c'; c.fillRect(0, 0, w, h); c.fillStyle = '#f0f8f5'; c.textAlign = 'center'; c.font = '800 128px "Bricolage Grotesque", sans-serif'; c.fillText('HR Agency', w / 2, h * 0.52); c.font = '500 50px "IBM Plex Sans", sans-serif'; c.fillStyle = '#8fe0c8'; c.fillText('8 employees, 1 boss', w / 2, h * 0.77); }, -4.35, 1.95, BACK + 0.065);
  box(s, 0.05, 1.3, 2.3, '#ffffff', LEFT + 0.03, 1.95, 1.3);
  text(2.15, 1.15, (c, w, h) => { c.fillStyle = '#fbfdfc'; c.fillRect(0, 0, w, h); ['To do', 'Doing', 'Done'].forEach((n, i) => { c.fillStyle = '#33464a'; c.font = '600 40px "IBM Plex Sans", sans-serif'; c.fillText(n, 34 + (i * w) / 3, 56); for (let k = 0; k < 2 + i; k++) { c.fillStyle = PEOPLE[(i * 3 + k) % 8].glow; c.fillRect(30 + (i * w) / 3, 80 + k * 62, w / 3 - 60, 48); } }); }, LEFT + 0.065, 1.95, 1.3, Math.PI / 2);
  return bake(s);
}

// ---------- The office ----------
/** Draws the office in box. A click on a person opens the employee. names: id -> { name, short }. Returns { set(states) }. states: id -> { state: work | wait | block | idle, text, title, done } */
export function office(host, { names, still = false, onReady = () => {}, clock }) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const canvas = renderer.domElement; host.append(canvas);
  const scene = new Scene(); const pm = new PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  const camera = new PerspectiveCamera(27, 2, 0.5, 80); const sky = new MeshBasicMaterial({ toneMapped: false }); scene.add(room(sky));
  const hemi = new HemisphereLight('#ffffff', '#d8c3a6', 1); const sun = new DirectionalLight('#fff', 2); sun.position.set(5, 9, 6.5); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8, near: 1, far: 26 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4; scene.add(hemi, sun);
  const lamps = [-3.2, 3.2].map((x) => { const l = new PointLight('#ffd9a0', 0, 11, 1.6); l.position.set(x, 3, 0); scene.add(l); return l; });
  const hands = [0.2, 0.3].map((l, i) => { const g = group(scene, -2.45, 2.1, BACK + 0.09 + i * 0.012); box(g, 0.03, l, 0.01, '#20303a', 0, l / 2 - 0.02, 0, { shadow: false }); return g; }); tube(scene, 0.38, 0.38, 0.05, '#ffffff', -2.45, 2.1, BACK + 0.03, { r: [Math.PI / 2, 0, 0] }); put(scene, geo(TorusGeometry, 0.38, 0.03, 10, 40), '#0d5a4c', -2.45, 2.1, BACK + 0.05); for (let i = 0; i < 12; i++) box(scene, 0.02, 0.06, 0.01, '#6b7d7a', -2.45 + Math.sin(i * 0.5236) * 0.31, 2.1 + Math.cos(i * 0.5236) * 0.31, BACK + 0.06, { r: [0, 0, -i * 0.5236], shadow: false });

  const team = PEOPLE.map((p, i) => {
    const rig = person(p); const seat = new Vector3(p.x, 0, p.z - 0.66); rig.root.position.copy(seat); scene.add(rig.root);
    const t = tool(p); t.g.position.set(p.x + 0.6, 0.752, p.z + 0.05); t.g.scale.setScalar(p.id === 'pipeline-manager' ? 0.95 : 1.1); scene.add(t.g);
    const lid = group(scene, p.x, 0.765, p.z + 0.06); box(lid, 0.42, 0.27, 0.016, '#d5dcde', 0, 0.135, 0, { r: [0, 0, 0] }); lid.rotation.x = 0.3; const light = new MeshStandardMaterial({ color: p.glow, emissive: p.glow, emissiveIntensity: 0.1 }); put(lid, geo(CircleGeometry, 0.036, 20), light, 0, 0.14, 0.0095, { shadow: false });
    const mug = group(scene, p.x - 0.42, 0.8, p.z - 0.05); tube(mug, 0.042, 0.036, 0.09, p.color);
    const sign = group(scene, 0, 0, 0); box(sign, 0.055, 0.17, 0.05, mat('#e2483d', { emissive: '#e2483d', emissiveIntensity: 0.5 }), 0, 0.12, 0); ball(sign, 0.035, mat('#e2483d', { emissive: '#e2483d', emissiveIntensity: 0.5 }), 0, 0, 0); sign.visible = false;
    const hit = new Mesh(geo(BoxGeometry, 1.7, 1.75, 1.5), new MeshBasicMaterial({ visible: false })); hit.position.set(p.x, 0.88, p.z - 0.3); hit.userData.id = p.id; scene.add(hit);
    const label = document.createElement('span'); label.className = `who3d a${i + 1}`; label.dataset.do = 'person'; label.dataset.id = p.id; label.innerHTML = '<i></i><b></b><small></small>'; label.children[1].textContent = names[p.id].name; label.dataset.short = names[p.id].short; host.append(label);
    return { p, i, rig, seat, tool: t, light, mug, sign, hit, label, state: 'idle', w: 0, joy: -9, hover: 0, now: {}, spot: seat.clone(), face: 0, walk: 0, stand: 0 };
  });
  const byId = Object.fromEntries(team.map((a) => [a.p.id, a])); const boss = byId[PM];
  const mail = Array.from({ length: 5 }, () => { const g = group(scene); box(g, 0.24, 0.15, 0.02, '#ffffff'); put(g, geo(ConeGeometry, 0.1, 0.08, 3), '#ffc247', 0, 0.02, 0.008, { r: [0, 0, Math.PI], s: [1.05, 1, 0.08], shadow: false }); g.visible = false; return { g, start: 0 }; });

  // ---------- States: only what the ledger says ----------
  const SHOW = 5; let time = 0; // a task that takes one second is still shown for 5 seconds, otherwise nobody would see it
  function change(a, { state, text, title = '' }) {
    if (a.state === 'work' && state !== 'work' && state !== 'block' && !still) { a.joy = time; const m = mail.find((x) => !x.g.visible); if (m && a !== boss) { m.start = time + 0.4; m.from = a.rig.root.position.clone().setY(1.5); m.g.visible = true; m.g.scale.setScalar(0.01); m.g.position.copy(m.from); } }
    if (state === 'work' && a.state !== 'work') a.until = time + SHOW;
    a.state = state; a.label.dataset.state = state; a.label.dataset.tip = `${names[a.p.id].name}|${text}`; a.label.lastChild.textContent = title;
  }
  /** done: the task that was finished in the last 2 minutes. If nobody saw it running, it is shown now. */
  function tell(a, s) {
    const missed = s.done && s.done.id !== a.seen && a.state !== 'work' && s.state !== 'work'; if (s.done) a.seen = s.done.id; a.next = null;
    if (missed && !still) { change(a, { state: 'work', text: `just did: ${s.done.title}`, title: s.done.title }); a.next = s; } else if (a.state === 'work' && s.state !== 'work' && time < a.until && !still) a.next = s; else change(a, s);
  }

  // ---------- Bodies ----------
  /** Moves every joint softly to its goal. */
  function ease(a, goal, dt) { const f = still ? 1 : 1 - Math.exp(-dt * 9); for (const k in goal) a.now[k] = mix(a.now[k] ?? goal[k], goal[k], f); return a.now; }
  function live(a, t, dt) {
    const { rig, p } = a; const s = a.i * 1.73; const work = a.state === 'work'; a.w = still ? +work : mix(a.w, +work, 1 - Math.exp(-dt * 3)); a.tool.move(t, a.w); a.light.emissiveIntensity = 0.12 + a.w * (1.1 + 0.25 * wave(t, 7, s));
    const g = { hipY: HIP, lean: 0.06, turn: 0, hx: 0.12, hy: 0, hz: 0, Lx: -0.5, Lz: 0.12, Le: -1.12, Ly: 0, Rx: -0.5, Rz: -0.12, Re: -1.12, Ry: 0, lu: -1.5, ll: 1.45, ru: -1.5, rl: 1.45 };
    let cup = false; const joy = t - a.joy;
    if (a.stand > 0.5) { // walking, or standing next to a desk with the tablet
      const st = Math.sin(t * 8.5) * a.walk; Object.assign(g, { hipY: 2 * LEG + 0.02 + Math.abs(Math.cos(t * 8.5)) * 0.02 * a.walk, lean: 0.03, lu: st * 0.55, ll: Math.max(0, -Math.cos(t * 8.5)) * 0.7 * a.walk, ru: -st * 0.55, rl: Math.max(0, Math.cos(t * 8.5)) * 0.7 * a.walk, Lx: -0.55, Le: -1.15, Lz: 0.05, Ly: -0.35, Rx: a.walk > 0.5 ? st * 0.5 : -0.75 + 0.1 * wave(t, 3), Re: a.walk > 0.5 ? -0.3 : -1.25 + 0.25 * wave(t, 3), Rz: -0.05, hx: 0.22 + 0.06 * wave(t, 1.4), hy: 0.15 * wave(t, 0.9) });
    } else if (joy > 0 && joy < 2.2) Object.assign(g, { lean: -0.08, Lx: -2.85 + 0.2 * wave(t, 11), Rx: -2.85 - 0.2 * wave(t, 11), Le: -0.35, Re: -0.35, Lz: 0.35, Rz: -0.35, hx: -0.15, hz: 0.08 * wave(t, 9) });
    else if (work) { // typing, eyes on the screen, now and then a look at the thing on the desk
      const look = wave(t, 0.55, s) > 0.72; Object.assign(g, { lean: 0.13 + 0.015 * wave(t, 2, s), Lx: -0.66 + 0.05 * wave(t, 15, s), Le: -0.92 + 0.12 * wave(t, 17, s), Rx: -0.66 + 0.05 * wave(t, 16, s + 2), Re: -0.92 + 0.12 * wave(t, 18.5, s + 1), Lz: -0.06, Rz: 0.06, Ly: -0.35, Ry: 0.35, hx: 0.24 + 0.03 * wave(t, 3.1, s), hy: look ? 0.6 : 0.07 * wave(t, 1.1, s), hz: 0.03 * wave(t, 1.7, s) });
      if (look) Object.assign(g, { Lx: -0.95, Le: -0.45, Ly: 0.35, Lz: 0.25 });
    } else if (a.hover > 0.5) Object.assign(g, { Rx: -2.5, Re: -0.55, Rz: -0.45 - 0.35 * wave(t, 9), hx: -0.05, hz: 0.1, lean: 0 }); // hello
    else if (a.state === 'block') Object.assign(g, { Rx: -2.05, Re: -2.05 + 0.12 * wave(t, 7), Rz: -0.25, hz: 0.14 * wave(t, 0.8, s), hx: 0.2, lean: 0.1 }); // thinking, hand at the head
    else { // a quiet moment: coffee, a stretch, a look around, a little reading
      const k = (t * 0.075 + a.i * 0.37) % 1;
      if (k < 0.24) { const sip = Math.sin(Math.min(1, k / 0.24) * Math.PI * 2 - 1.2) > 0; cup = true; Object.assign(g, sip ? { Rx: -1.15, Re: -1.95, Ry: 0.45, Rz: -0.1, hx: -0.12 } : { Rx: -0.6, Re: -1.35, Ry: 0.15, hx: 0.05, hy: -0.2 }); }
      else if (k < 0.5) Object.assign(g, { hy: 0.55 * wave(t, 0.7, s), hx: 0.03, turn: 0.12 * wave(t, 0.7, s) });
      else if (k < 0.62) Object.assign(g, { Lx: -2.7, Rx: -2.7, Le: -0.7, Re: -0.7, Lz: 0.45, Rz: -0.45, lean: -0.14, hx: -0.25 });
      else Object.assign(g, { hx: 0.27, hy: 0.09 * wave(t, 0.8, s), Rx: -0.62 + 0.04 * Math.max(0, wave(t, 2.2, s)), Re: -1, Ry: 0.3 });
    }
    const n = ease(a, g, dt); rig.body.position.y = n.hipY; rig.chest.rotation.set(n.lean, n.turn, 0); rig.chest.scale.y = 1 + 0.008 * wave(t, 1.9, s); rig.head.rotation.set(n.hx, n.hy, n.hz); rig.tail.rotation.x = 0.1 * wave(t, 2.3, s) + n.hz;
    rig.L.up.rotation.set(n.Lx, n.Ly, n.Lz); rig.L.low.rotation.x = n.Le; rig.R.up.rotation.set(n.Rx, n.Ry, n.Rz); rig.R.low.rotation.x = n.Re; rig.l.up.rotation.x = n.lu; rig.l.low.rotation.x = n.ll; rig.r.up.rotation.x = n.ru; rig.r.low.rotation.x = n.rl;
    rig.eyes.scale.y = (t * 0.31 + a.i * 0.21) % 1 > 0.965 && !still ? 0.1 : 1; rig.mug.visible = cup; a.mug.visible = !cup; rig.pad.visible = a.stand > 0.5;
    a.sign.visible = a.state === 'block'; a.sign.position.set(rig.root.position.x + 0.33, 1.42 + 0.03 * wave(t, 3), rig.root.position.z);
  }
  /** While others work, the Project Manager walks from desk to desk and looks at the work. */
  let path = []; let visit = null; let rest = 0;
  const via = (to, home) => { const at = boss.rig.root.position; const lane = -0.45; const out = []; if (at.distanceTo(boss.seat) < 0.05) out.push([boss.seat.x + 0.72, boss.seat.z]); const x = out.length ? out[0][0] : at.x; if (!home || Math.abs(at.z - lane) > 0.05) out.push([x, lane]); if (home) out.push([boss.seat.x + 0.72, lane], [boss.seat.x + 0.72, boss.seat.z], [boss.seat.x, boss.seat.z]); else out.push([to[0], lane], to); return out; };
  function rounds(t, dt) {
    const busy = team.filter((a) => a !== boss && a.state === 'work'); const at = boss.rig.root.position; const home = at.distanceTo(boss.seat) < 0.05;
    if (!path.length && (t > rest || boss.state === 'work')) {
      if (busy.length && boss.state !== 'work') { const next = busy[(busy.indexOf(visit) + 1) % busy.length]; if (next !== visit || home) { visit = next; path = via([next.p.x + 1.25, next.p.z < 0 ? -1.75 : 0.95]); } } else if (!home) { visit = null; path = via(null, true); }
    }
    const go = path[0]; let face = 0;
    if (go) { const dx = go[0] - at.x; const dz = go[1] - at.z; const far = Math.hypot(dx, dz); const step = dt * 1.7; face = Math.atan2(dx, dz); if (far <= step) { at.x = go[0]; at.z = go[1]; path.shift(); if (!path.length) rest = t + 4; } else { at.x += (dx / far) * step; at.z += (dz / far) * step; } } else if (!home && visit) face = Math.atan2(visit.seat.x - at.x, visit.seat.z - at.z);
    boss.walk = mix(boss.walk, go ? 1 : 0, 1 - Math.exp(-dt * 8)); boss.stand = home && !go ? 0 : 1; const turn = MathUtils.euclideanModulo(face - boss.face + Math.PI, Math.PI * 2) - Math.PI; boss.face += turn * (1 - Math.exp(-dt * 9)); boss.rig.root.rotation.y = boss.face;
  }

  // ---------- Time of day in Riga, on the clock and in the window ----------
  let minute = -1;
  function daylight() {
    const [h, m] = clock().split(':').map(Number); if (h * 60 + m === minute) return; minute = h * 60 + m; const x = h + m / 60;
    const day = MathUtils.clamp((Math.cos(((x - 12.6) / 24) * Math.PI * 2) + 0.3) * 2.2, 0, 1); const dusk = 1 - Math.abs(day * 2 - 1);
    sky.color.set('#1b2a4a').lerp(new Color('#a9d8f2'), day).lerp(new Color('#ffb48a'), dusk * 0.65);
    hemi.intensity = 0.55 + day * 0.65; hemi.color.set('#b9c8ff').lerp(new Color('#ffffff'), day); sun.intensity = 0.75 + day * 1.65; sun.color.set('#aebfff').lerp(new Color('#fff3df'), day); scene.environmentIntensity = 0.3 + day * 0.22; for (const l of lamps) l.intensity = (1 - day) * 26;
    hands[0].rotation.z = -((x % 12) / 12) * Math.PI * 2; hands[1].rotation.z = -(m / 60) * Math.PI * 2;
  }

  // ---------- Camera, mouse and finger ----------
  let w = 0; let h = 0; let yaw = 0.42; let aim = 0.42; let drag = null; let moved = false; const ray = new Raycaster(); const mouse = new Vector2(); const v = new Vector3();
  function view(t) {
    yaw = still ? aim : mix(yaw, aim + (drag ? 0 : 0.07 * wave(t, 0.23)), 0.08); const narrow = w < 620; const wide = narrow ? 12.6 : 13.3; const tan = Math.tan(MathUtils.degToRad(camera.fov / 2)); const dist = Math.max(wide / 2 / (tan * camera.aspect), 6.5 / 2 / tan) + 1.4; const tilt = narrow ? 0.62 : 0.5;
    camera.position.set(Math.sin(yaw) * Math.cos(tilt) * dist, 0.75 + Math.sin(tilt) * dist, Math.cos(yaw) * Math.cos(tilt) * dist - 0.3); camera.lookAt(0, 0.8, -0.35);
  }
  const hitAt = (e) => { const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera); return ray.intersectObjects(team.map((a) => a.hit))[0]?.object.userData.id; };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, aim }; moved = false; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag) { const d = e.clientX - drag.x; if (Math.abs(d) > 5) moved = true; aim = MathUtils.clamp(drag.aim - d * 0.004, -0.3, 0.95); once(); return; } const id = e.pointerType === 'mouse' ? hitAt(e) : ''; for (const a of team) { a.hover = +(a.p.id === id); a.label.classList.toggle('on', a.p.id === id); } canvas.style.cursor = id ? 'pointer' : 'grab'; });
  canvas.addEventListener('pointerup', (e) => { drag = null; if (!moved) byId[hitAt(e)]?.label.click(); }); canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { for (const a of team) { a.hover = 0; a.label.classList.remove('on'); } });

  // ---------- Drawing ----------
  let loop = 0; let last = 0; let shown = false; let ready = false; let sharp = Math.min(devicePixelRatio || 1, 1.5); let slow = 0; let odd = false; renderer.shadowMap.autoUpdate = false;
  const size = () => { renderer.setPixelRatio(sharp); renderer.setSize(w, h, false); };
  function frame(dt) {
    for (const a of team) if (a.next && time >= a.until) { const n = a.next; a.next = null; change(a, n); } daylight(); if (!still) rounds(time, dt); for (const a of team) live(a, time, dt); view(time);
    for (const m of mail) if (m.g.visible) { const k = (time - m.start) / 1.7; if (k >= 1) { m.g.visible = false; continue; } if (k > 0) { m.g.position.lerpVectors(m.from, v.set(boss.p.x - 0.45, 0.85, boss.p.z), k); m.g.position.y += Math.sin(k * Math.PI) * 1.5; m.g.scale.setScalar(Math.min(1, k * 6) * Math.min(1, (1 - k) * 5) + 0.01); m.g.rotation.set(0.2, k * 7, wave(time, 5) * 0.2); } }
    odd = !odd; renderer.shadowMap.needsUpdate = odd || still; renderer.render(scene, camera);
    for (const a of team) { const q = a.rig.root.position; v.set(q.x, (a.stand > 0.5 ? 1.86 : 1.5) + (a.joy > 0 && time - a.joy < 2.2 ? 0.2 : 0), q.z).project(camera); a.label.style.transform = `translate(-50%, -100%) translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px)`; }
    if (!ready) { ready = true; onReady(); }
  }
  function tick(now) { const dt = Math.min(0.05, (now - last) / 1000 || 0.016); slow = mix(slow, now - last, 0.03); last = now; if (slow > 27 && sharp > 0.8 && time > 2) { sharp = Math.max(0.8, sharp * 0.8); slow = 16; size(); } time += dt; frame(dt); // a slow computer gets a softer picture, not a jerky one
    loop = requestAnimationFrame(tick); }
  function once() { if (still && w) { time = 5.4; frame(0.016); } }
  const run = () => { cancelAnimationFrame(loop); loop = 0; if (!shown || !w || document.hidden) return; if (still) return once(); last = performance.now(); loop = requestAnimationFrame(tick); };
  new ResizeObserver(() => { w = host.clientWidth; h = host.clientHeight; if (w && h) { size(); camera.aspect = w / h; camera.updateProjectionMatrix(); } run(); }).observe(host);
  new IntersectionObserver((e) => { shown = e.at(-1).isIntersecting; run(); }).observe(host); document.addEventListener('visibilitychange', run);
  return {
    set(states) { for (const a of team) tell(a, states.get(a.p.id)); once(); },
  };
}
