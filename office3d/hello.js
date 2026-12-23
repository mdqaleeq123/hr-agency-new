// The welcome page after the login: a 3D cartoon of the Boss who waves. app.js shows it, office.js packs it.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Shape, Path, ExtrudeGeometry, ShapeGeometry, TubeGeometry, CatmullRomCurve3, LatheGeometry, SphereGeometry, CapsuleGeometry, TorusGeometry, CylinderGeometry, PlaneGeometry,
  Vector2, Vector3, MathUtils, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, DoubleSide, RepeatWrapping, SRGBColorSpace, ACESFilmicToneMapping, PCFShadowMap, PMREMGenerator, HemisphereLight, DirectionalLight,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mat, put, box, ball, tube, pill, group, picture } from './tools.js';

const SKIN = '#7b5440'; const HAIR = '#1d1512'; const { smoothstep, lerp } = MathUtils; const rad = MathUtils.degToRad;
const curve = (points) => new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
const rope = (p, points, r, m, set) => put(p, new TubeGeometry(curve(points), 40, r, 12), m, 0, 0, 0, set);

const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2)); const LIP = -0.262;
/** How far the face stands out at a place seen from the front: nose, brows, cheeks, lips and chin in one soft surface. open: 0 to 1, the mouth. */
function relief(x, y, open) {
  const s = Math.abs(x); const smile = y - x * x * 0.85; const nose = smoothstep(-y, -0.09, 0.115) * smoothstep(y, -0.186, -0.14); const lip = Math.sqrt(Math.max(0, 1 - (s / 0.152) ** 2));
  return nose * 0.112 * Math.exp(-((s / lerp(0.034, 0.05, smoothstep(-y, -0.05, 0.13))) ** 2.4)) + bump(x, y, 0, -0.126, 0.05, 0.036) * 0.022 + bump(s, y, 0.068, -0.14, 0.031, 0.027) * 0.062 - bump(s, y, 0.103, -0.142, 0.012, 0.03) * 0.007
    + bump(s, y, 0.17, 0.155, 0.14, 0.04) * 0.02 + bump(s, y, 0.26, -0.07, 0.1, 0.085) * 0.026 - bump(s, y, 0.2, -0.19, 0.03, 0.08) * 0.008
    + bump(x, y, 0, -0.25, 0.17, 0.09) * 0.026 - bump(x, y, 0, -0.205, 0.011, 0.024) * 0.006 + lip * (Math.exp(-(((smile + 0.243) / 0.015) ** 2)) * 0.017 + Math.exp(-(((smile + 0.287) / 0.019) ** 2)) * 0.024 - Math.exp(-(((smile - LIP) / 0.006) ** 2)) * (0.012 + open * 0.05)) - bump(s, y, 0.16, -0.243, 0.017, 0.017) * 0.01
    - bump(x, y, 0, -0.342, 0.085, 0.022) * 0.013 + bump(x, y, 0, -0.45, 0.13, 0.075) * 0.034;
}
/** The shape of the head: a wide face with full cheeks, a broad jaw and a round chin. Works on any ball around the origin. */
function shape(v, grow = 1, face = 1, open = 0) {
  const { x, y, z } = v; const low = smoothstep(-y, 0.1, 0.95); const jaw = y < 0 ? Math.max(0.08, 1 - y * y) ** -0.11 : 1; const cheek = Math.exp(-(((y + 0.22) / 0.3) ** 2)); const top = smoothstep(y, 0.2, 1);
  const px = Math.sign(x) * Math.abs(x) ** 0.88 * 0.468 * jaw * (1 + cheek * 0.035 - low * 0.05 - top * 0.05); let py = y * (y > 0 ? 0.6 : 0.625); let pz = z * 0.5 * jaw * (1 - low * 0.09 * (z > 0 ? 0.5 : 2));
  if (z > 0 && face) { const front = smoothstep(z, 0, 0.35); pz *= 1 - 0.05 * Math.exp(-((px / 0.3) ** 2) - (((py - 0.06) / 0.09) ** 2)); pz += relief(px, py, open) * front; const under = LIP - py + px * px * 0.85; if (open && under > 0) py -= open * front * Math.exp(-((px / 0.19) ** 2)) * lerp(0.07, 0.03, smoothstep(under, 0.05, 0.3)) * smoothstep(under, 0, 0.006); }
  return new Vector3(px, py, pz).multiplyScalar(grow);
}
function formed(g, grow = 1, face = 0, open = 0) { const p = g.attributes.position; const v = new Vector3(); for (let i = 0; i < p.count; i++) { const q = shape(v.fromBufferAttribute(p, i).normalize(), grow, face, open); p.setXYZ(i, q.x, q.y, q.z); } g.computeVertexNormals(); return g; }
/** The head in two forms, closed and open mouth. The drawing goes smoothly from one to the other. */
function headForm() { const make = (open) => formed(new SphereGeometry(1, 300, 230), 1, 1, open); const g = make(0); const o = make(1); g.morphAttributes.position = [o.attributes.position]; g.morphAttributes.normal = [o.attributes.normal]; return g; }
/** A place on the face, in degrees to the side and up. */
const onFace = (side, up, out = 0) => { const a = rad(side); const b = rad(up); const q = shape(new Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))); return q.multiplyScalar(1 + out); };

/** The cap: rounder than the head. */
const crown = ({ x, y, z }) => new Vector3(Math.sign(x) * Math.abs(x) ** 0.88 * 0.482, Math.sign(y) * Math.abs(y) ** 0.8 * 0.565, z * 0.548);
function crowned(g) { const p = g.attributes.position; const v = new Vector3(); for (let i = 0; i < p.count; i++) { const q = crown(v.fromBufferAttribute(p, i)); p.setXYZ(i, q.x, q.y, q.z); } g.computeVertexNormals(); return g; }

/** The skin with the short beard, painted hair by hair. */
function skin() {
  return picture(2048, 1024, (c, w, h) => {
    const X = (side) => w * 0.25 + (side / 360) * w; const Y = (up) => h / 2 - (up / 180) * h; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    c.fillStyle = SKIN; c.fillRect(0, 0, w, h);
    const glow = (side, up, r, color) => { const g = c.createRadialGradient(X(side), Y(up), 0, X(side), Y(up), r); g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(X(side) - r, Y(up) - r, r * 2, r * 2); };
    for (const s of [-1, 1]) { glow(s * 33, -9, 120, 'rgba(150,84,62,.34)'); glow(s * 70, 4, 170, 'rgba(58,32,24,.3)'); glow(s * 21, 6, 110, 'rgba(52,28,22,.4)'); } glow(0, 30, 230, 'rgba(164,112,84,.34)'); glow(0, -12, 60, 'rgba(158,94,70,.34)');
    for (let i = 0; i < 9000; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(40,20,14,.05)' : 'rgba(226,170,136,.045)'; c.beginPath(); c.arc(X((rnd() - 0.5) * 200), Y(60 - rnd() * 120), 1 + rnd() * 3, 0, 7); c.fill(); }
    const hair = (x, y, d, l, a) => { c.strokeStyle = `rgba(${6 + rnd() * 16},${5 + rnd() * 10},${5 + rnd() * 9},${a})`; c.lineWidth = 0.9 + rnd() * 1.1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(d) * l, y + Math.sin(d) * l); c.stroke(); }; c.lineCap = 'round';
    const soft = (path, color, blur) => { c.save(); c.shadowColor = color; c.shadowBlur = blur; c.shadowOffsetX = w * 2; c.translate(-w * 2, 0); c.fillStyle = '#000'; c.fill(path); c.restore(); };
    // The beard: from the hair at the ear along the jaw, up to the moustache, the same on the other side. Thin at the edge, full on the jaw
    const line = [[92, 40], [81, 34], [79, 8], [72, -8], [61, -20], [48, -26], [36, -26], [27, -21], [20, -16.5], [11, -16.5], [4, -18], [0, -18.5]]; const beard = new Path2D(); beard.moveTo(X(-92), Y(40)); for (const [a, b] of line) beard.lineTo(X(-a), Y(b)); for (const [a, b] of [...line].reverse()) beard.lineTo(X(a), Y(b)); beard.lineTo(X(96), Y(-70)); beard.lineTo(X(-96), Y(-70)); beard.closePath();
    const mouth = (gx, gy) => { const m = new Path2D(); m.moveTo(X(-15.5 - gx), Y(-22.2)); m.quadraticCurveTo(X(-7), Y(-21.6 + gy), X(-2.4), Y(-20.6 + gy)); m.quadraticCurveTo(X(0), Y(-21.4 + gy), X(2.4), Y(-20.6 + gy)); m.quadraticCurveTo(X(7), Y(-21.6 + gy), X(15.5 + gx), Y(-22.2)); m.quadraticCurveTo(X(8), Y(-29.6 - gy), X(0), Y(-29.8 - gy)); m.quadraticCurveTo(X(-8), Y(-29.6 - gy), X(-15.5 - gx), Y(-22.2)); m.closePath(); return m; };
    const lips = mouth(1.5, 0.6); const bare = new Path2D(); for (const s of [-1, 1]) bare.ellipse(X(s * 11), Y(-34.5), 34, 11, s * -0.2, 0, 7);
    soft(beard, 'rgba(18,11,9,.6)', 34);
    for (let i = 0; i < 46000; i++) { const a = (rnd() - 0.5) * 196; const b = 38 - rnd() * 104; const x = X(a); const y = Y(b); if (!c.isPointInPath(beard, x, y) || c.isPointInPath(lips, x, y) || (c.isPointInPath(bare, x, y) && rnd() < 0.7)) continue; hair(x, y, Math.PI / 2 + (a / 90) * 0.5 + (rnd() - 0.5) * 1.1, 3 + rnd() * 5, 0.25 + rnd() * 0.45); }
    soft(lips, SKIN, 8); soft(mouth(0, 0), '#6e3d36', 7); c.save(); c.clip(mouth(0, 0)); glow(0, -27, 60, 'rgba(176,104,90,.5)'); c.strokeStyle = 'rgba(38,14,12,.75)'; c.lineWidth = 4; c.beginPath(); c.moveTo(X(-15.5), Y(-22.6)); c.quadraticCurveTo(X(0), Y(-26.8), X(15.5), Y(-22.6)); c.stroke(); c.restore();
    for (const s of [-1, 1]) { const n = new Path2D(); n.ellipse(X(s * 3.6), Y(-15.9), 13, 6, s * 0.25, 0, 7); soft(n, 'rgba(24,10,8,.9)', 6); // under the nose, and the brows
      for (let i = 0; i < 1500; i++) { const t = rnd(); const a = 9 + t * 33; const b = 15.2 + Math.sin(t * 2.5) * 3.4 - t * 1.8 + (rnd() - 0.5) * lerp(4.6, 1.6, t); hair(X(s * a), Y(b), s > 0 ? -0.35 + t * 0.6 : Math.PI + 0.35 - t * 0.6, 7 + rnd() * 8, 0.4 + rnd() * 0.4); } }
  });
}
/** Dark checked cloth with thin white lines. */
function cloth(rx, ry) {
  const t = picture(512, 512, (c, w) => {
    c.fillStyle = '#33272a'; c.fillRect(0, 0, w, w); const band = (x, b, color) => { c.fillStyle = color; c.fillRect(x, 0, b, w); c.fillRect(0, x, w, b); };
    band(40, 120, 'rgba(12,9,11,.55)'); band(300, 120, 'rgba(12,9,11,.55)'); band(196, 66, 'rgba(196,192,200,.3)'); band(455, 40, 'rgba(196,192,200,.24)');
    for (const [x, b, a] of [[22, 6, 0.85], [176, 5, 0.8], [190, 3, 0.6], [228, 7, 0.75], [268, 5, 0.8], [282, 3, 0.6], [100, 3, 0.4], [360, 3, 0.42], [440, 6, 0.85], [500, 4, 0.7]]) band(x, b, `rgba(238,234,236,${a})`);
    c.globalAlpha = 0.07; for (let i = 0; i < w; i += 4) { c.fillStyle = i % 8 ? '#fff' : '#000'; c.fillRect(0, i, w, 2); c.fillRect(i, 0, 2, w); }
  }); t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rx, ry); return new MeshStandardMaterial({ map: t, roughness: 0.92, side: DoubleSide });
}

function hand(p, m, side) { // side 1: the thumb points to +x
  const g = group(p); for (const [x, y, k] of [[0, 0.125, 1], [-0.045, 0.16, 0.72], [0.045, 0.16, 0.72], [0.035 * side, 0.075, 0.78], [-0.03 * side, 0.07, 0.72]]) ball(g, 0.108 * k, m, x, y, 0, { s: [0.96, 1.05, 0.44 / k ** 0.6] }); pill(g, 0.062, 0.06, m, 0, 0.01, 0, { s: [1, 1, 0.78] }); const fingers = [];
  [[-0.074, 0.15], [-0.025, 0.185], [0.025, 0.19], [0.074, 0.165]].forEach(([x, l], i) => { const f = group(g, x * side, 0.215, 0); pill(f, 0.0265, l - 0.05, m, 0, l / 2, 0); ball(f, 0.019, mat('#b98270', { roughness: 0.35 }), 0, l - 0.012, -0.013, { s: [0.9, 1.15, 0.7], shadow: false }); f.rotation.z = -(i - 1.5) * 0.085 * side; fingers.push(f); });
  const th = group(g, 0.085 * side, 0.06, 0.012); pill(th, 0.031, 0.1, m, 0, 0.075, 0); th.rotation.z = -0.75 * side; fingers.push(th); return { g, fingers };
}

/** The cartoon himself. Returns the joints that move. */
function abdul() {
  const root = new Group(); const flesh = mat(SKIN, { roughness: 0.58 }); const plaid = cloth(4.6, 3.6); const sleeve = cloth(1.5, 0.85); const black = mat('#15161a', { roughness: 0.75 }); const white = mat('#d9d4cf', { roughness: 0.95, side: DoubleSide });
  // Body
  const body = group(root); const line = [[0.001, 0.93], [0.2, 0.93], [0.34, 0.885], [0.54, 0.8], [0.665, 0.67], [0.7, 0.5], [0.69, 0.2], [0.675, -0.2], [0.68, -2.2]].map(([x, y]) => new Vector2(x, y)); put(body, new LatheGeometry(new CatmullRomCurve3(line.map((q) => new Vector3(q.x, q.y, 0))).getPoints(48).map((q) => new Vector2(Math.max(0.001, q.x), q.y)), 72), plaid, 0, 0, 0, { s: [1, 1, 0.62], r: [0, Math.PI, 0] });
  const front = (x, y) => { const r = y > 0.67 ? lerp(0.665, 0.34, (y - 0.67) / 0.215) : 0.695; return 0.62 * Math.sqrt(Math.max(0, r * r - x * x)); };
  // Open collar, the row of buttons, the pocket with the small sign
  const vee = new Shape(); vee.moveTo(-0.155, 0.13); vee.lineTo(0.155, 0.13); vee.lineTo(0.012, -0.2); vee.lineTo(-0.012, -0.2); put(body, new ShapeGeometry(vee), mat('#5f3c2d'), 0, 0.83, 0.334, { r: [-0.5, 0, 0], shadow: false });
  for (const s of [-1, 1]) { const flap = new Shape(); flap.moveTo(0, 0); flap.quadraticCurveTo(s * 0.1, 0.06, s * 0.2, 0.05); flap.lineTo(s * 0.2, -0.1); flap.lineTo(s * 0.055, -0.27); flap.lineTo(-s * 0.01, -0.08); put(body, new ExtrudeGeometry(flap, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 }), sleeve, s * 0.085, 0.93, 0.285, { r: [-0.5, s * 0.42, s * 0.05] }); }
  box(body, 0.075, 1.5, 0.016, '#2a2124', 0, -0.1, front(0, 0) + 0.004, { shadow: false }); for (const y of [0.52, 0.24, -0.04, -0.32]) put(body, new CylinderGeometry(0.02, 0.02, 0.012, 18), mat('#8fb1bd', { roughness: 0.3 }), 0, y, front(0, 0) + 0.018, { r: [Math.PI / 2, 0, 0], shadow: false });
  const pocket = group(body, 0.3, 0.3, front(0.3, 0.3) + 0.004); pocket.rotation.y = 0.3; box(pocket, 0.25, 0.25, 0.012, sleeve, 0, 0, 0, { shadow: false }); const sign = picture(96, 96, (c) => { c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; for (const k of [-1, 1]) { c.beginPath(); c.arc(48 + k * 17, 44, 17, k > 0 ? -2.4 : -0.7, k > 0 ? 2.2 : 0.95 + Math.PI, k < 0); c.stroke(); } c.beginPath(); c.moveTo(24, 78); c.lineTo(72, 58); c.moveTo(72, 78); c.lineTo(24, 58); c.stroke(); }); put(pocket, new PlaneGeometry(0.062, 0.062), new MeshBasicMaterial({ map: sign, transparent: true }), 0, 0.065, 0.0075, { shadow: false });
  // Backpack
  box(body, 0.92, 1.15, 0.34, black, 0, 0.28, -0.56); for (const s of [-1, 1]) { const band = new Shape(); band.moveTo(-0.07, -0.014); band.lineTo(0.07, -0.014); band.lineTo(0.07, 0.014); band.lineTo(-0.07, 0.014); put(body, new ExtrudeGeometry(band, { steps: 60, bevelEnabled: false, extrudePath: curve([[s * 0.36, 0.72, -0.42], [s * 0.38, 0.9, -0.16], [s * 0.41, 0.885, 0.12], [s * 0.45, 0.7, 0.305], [s * 0.48, 0.42, 0.325], [s * 0.535, 0.12, 0.27], [s * 0.6, -0.1, 0.02], [s * 0.5, -0.2, -0.1]]) }), black);  }
  // Neck and head
  tube(body, 0.2, 0.235, 0.36, flesh, 0, 0.98, -0.02); const head = group(body, 0, 1.4, 0.03); head.scale.setScalar(0.74);
  const faceMesh = put(head, headForm(), new MeshPhysicalMaterial({ map: skin(), roughness: 0.6, sheen: 0.35, sheenRoughness: 0.5, sheenColor: '#a8553c' })); faceMesh.morphTargetInfluences = [0];
  for (const s of [-1, 1]) { const ear = group(head, s * 0.488, -0.03, -0.02); ball(ear, 0.1, flesh, 0, 0, 0, { s: [0.42, 1.2, 0.8] }); put(ear, new TorusGeometry(0.062, 0.014, 8, 20, 4.4), mat('#573529'), s * 0.032, 0.01, 0.012, { r: [0, s * 1.35, 0.8], s: [0.8, 1.2, 1], shadow: false }); }
  // Inside of the mouth: only seen when he speaks
  const mouth = group(head, 0, LIP, onFace(0, -24.8).z + 0.012); const bend = (g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -(p.getX(i) ** 2) * 1.9); return g; };
  const open = new Shape(); open.moveTo(-0.115, 0.012); open.quadraticCurveTo(0, -0.004, 0.115, 0.012); open.quadraticCurveTo(0.08, -0.07, 0, -0.074); open.quadraticCurveTo(-0.08, -0.07, -0.115, 0.012); const gap = put(mouth, bend(new ShapeGeometry(open, 24)), new MeshBasicMaterial({ color: '#2c0f0e' }), 0, 0, 0, { shadow: false }); const smile = new Shape(); smile.moveTo(-0.1, 0.009); smile.quadraticCurveTo(0, -0.005, 0.1, 0.009); smile.quadraticCurveTo(0.075, -0.026, 0, -0.033); smile.quadraticCurveTo(-0.075, -0.026, -0.1, 0.009); const teeth = put(mouth, bend(new ShapeGeometry(smile, 20)), mat('#f4efe6', { roughness: 0.35 }), 0, 0, 0.003, { shadow: false });
  // Sunglasses, brows
  const face = group(head, 0, 0.075, onFace(0, 7).z + 0.052); const frame = mat('#0e0f12', { roughness: 0.28 }); const lens = picture(256, 256, (c, w) => { const g = c.createLinearGradient(0, 0, 0, w); g.addColorStop(0, '#120c10'); g.addColorStop(0.55, '#33222a'); g.addColorStop(1, '#6b4a48'); c.fillStyle = g; c.fillRect(0, 0, w, w); c.fillStyle = 'rgba(255,226,214,.13)'; c.beginPath(); c.moveTo(40, 256); c.lineTo(150, 0); c.lineTo(196, 0); c.lineTo(86, 256); c.fill(); c.beginPath(); c.moveTo(104, 256); c.lineTo(214, 0); c.lineTo(226, 0); c.lineTo(116, 256); c.fill(); }); const glass = new MeshPhysicalMaterial({ map: lens, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 });
  const rim = (k, hx, hy, r) => { const q = k; q.moveTo(-hx + r, hy); q.lineTo(hx - r, hy); q.quadraticCurveTo(hx, hy, hx, hy - r); q.lineTo(hx - 0.014, -hy + r * 2); q.quadraticCurveTo(hx - 0.022, -hy, hx - r * 2.3, -hy); q.lineTo(-hx + r * 2.3, -hy); q.quadraticCurveTo(-hx + 0.022, -hy, -hx + 0.014, -hy + r * 2); q.lineTo(-hx, hy - r); q.quadraticCurveTo(-hx, hy, -hx + r, hy); return q; };
  for (const s of [-1, 1]) {
    const eye = group(face, s * 0.19, 0, -0.012); eye.rotation.y = s * 0.2; const outer = rim(new Shape(), 0.176, 0.118, 0.046); outer.holes.push(rim(new Path(), 0.16, 0.101, 0.041)); put(eye, new ExtrudeGeometry(outer, { depth: 0.02, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.006, bevelSegments: 3, curveSegments: 16 }), frame); const pane = new ShapeGeometry(rim(new Shape(), 0.164, 0.105, 0.041), 16); { const p = pane.attributes.position; const u = pane.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 0.33 + 0.5, p.getY(i) / 0.21 + 0.5); } put(eye, pane, glass, 0, 0, 0.014, { shadow: false });
    box(eye, 0.028, 0.012, 0.006, mat('#e8ebee', { metalness: 1, roughness: 0.2 }), s * 0.16, 0.084, 0.026, { shadow: false });
    const from = new Vector3(s * 0.362, 0.075, -0.045); const to = new Vector3(s * 0.478, 0.045, -0.56); const arm = box(face, 0.024, 0.05, from.distanceTo(to), frame, 0, 0, 0); arm.position.copy(from).lerp(to, 0.5); arm.lookAt(0, 0, 0); arm.rotation.set(-0.05, Math.atan2(from.x - to.x, from.z - to.z), 0);
  }
  rope(face, [[-0.03, 0.045, 0.012], [0, 0.056, 0.02], [0.03, 0.045, 0.012]], 0.016, frame);
  // White cap, worn backwards
  const cap = group(head); cap.rotation.x = -0.46; cap.position.set(0, 0.1, -0.02); const dome = crowned(new SphereGeometry(1, 72, 40, 0, Math.PI * 2, 0, Math.PI * 0.47)); put(cap, dome, white); put(cap, formed(new SphereGeometry(1, 72, 36, 0, Math.PI * 2, 0, Math.PI * 0.485), 1.035), mat(HAIR, { roughness: 1 }), 0, -0.03, 0, { shadow: false }); // the short hair under the cap
  const edge = []; const e = Math.PI * 0.47; for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2; edge.push(crown(new Vector3(Math.sin(a) * Math.sin(e), Math.cos(e), Math.cos(a) * Math.sin(e)))); } put(cap, new TubeGeometry(new CatmullRomCurve3(edge, true), 90, 0.014, 8, true), mat('#bdb6ae', { roughness: 1 }));
  for (let k = 0; k < 3; k++) { const a0 = (k / 3) * Math.PI + Math.PI / 2; const seam = []; for (let i = -12; i <= 12; i++) { const t = (i / 12) * e; seam.push(crown(new Vector3(Math.sin(a0) * Math.sin(t), Math.cos(t), Math.cos(a0) * Math.sin(t))).multiplyScalar(1.004)); } put(cap, new TubeGeometry(new CatmullRomCurve3(seam), 50, 0.0045, 6), mat('#aaa39b', { roughness: 1 }), 0, 0, 0, { shadow: false }); } ball(cap, 0.03, white, 0, 0.568, 0, { s: [1, 0.5, 1] });
  const peak = new Shape(); peak.moveTo(-0.36, 0); peak.quadraticCurveTo(-0.38, 0.36, 0, 0.42); peak.quadraticCurveTo(0.38, 0.36, 0.36, 0); peak.quadraticCurveTo(0, 0.17, -0.36, 0); put(cap, new ExtrudeGeometry(peak, { depth: 0.02, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 24 }), white, 0, 0.13, -0.36, { r: [-Math.PI / 2 - 0.85, 0, 0] });
  // Arms: his right arm waves, his left hand holds the strap and shows the watch
  const arm = (s) => { const top = group(body, s * 0.57, 0.65, -0.02); ball(top, 0.182, sleeve, 0, -0.03, 0); pill(top, 0.168, 0.34, sleeve, 0, -0.25, 0); const lower = group(top, 0, -0.5, 0); ball(lower, 0.16, sleeve, 0, 0, 0); tube(lower, 0.168, 0.16, 0.13, sleeve, 0, 0.12, 0); put(lower, new TorusGeometry(0.146, 0.03, 10, 30), sleeve, 0, 0.18, 0, { r: [Math.PI / 2, 0, 0] }); put(lower, new CylinderGeometry(0.083, 0.128, 0.42, 24), flesh, 0, 0.36, 0); const wrist = group(lower, 0, 0.58, 0); ball(wrist, 0.084, flesh, 0, -0.01, 0); const h = hand(wrist, flesh, s > 0 ? -1 : 1); return { top, lower, wrist, h }; };
  const R = arm(-1); const L = arm(1); const wrist = group(L.lower, 0, 0.5, 0); put(wrist, new CylinderGeometry(0.098, 0.103, 0.075, 28), '#1b1c20'); put(wrist, new CylinderGeometry(0.075, 0.075, 0.03, 30), mat('#c9ced2', { metalness: 1, roughness: 0.25 }), 0, 0, 0.105, { r: [Math.PI / 2, 0, 0] }); put(wrist, new CylinderGeometry(0.063, 0.063, 0.034, 30), black, 0, 0, 0.107, { r: [Math.PI / 2, 0, 0] });
  return { root, body, head, faceMesh, gap, teeth, R, L };
}

/** Draws him in host. pose: a fixed moment in seconds, for a still picture. Returns { stop() }. */
export function hello(host, { still = false, at = null, turn = 0, onReady = () => {} } = {}) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true }); renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%' }); host.append(renderer.domElement);
  const scene = new Scene(); const pm = new PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose(); scene.environmentIntensity = 0.5;
  const key = new DirectionalLight('#fff7ee', 2.3); key.position.set(-2.4, 4.4, 4.2); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -2, near: 1, far: 12 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 5; const rim = new DirectionalLight('#ffffff', 1.2); rim.position.set(3.4, 2.4, -2.6); const rim2 = new DirectionalLight('#ffffff', 0.9); rim2.position.set(-3.4, 1.6, -2.4); scene.add(key, rim, rim2, new HemisphereLight('#ffffff', '#8d8480', 0.6));
  const me = abdul(); scene.add(me.root); const camera = new PerspectiveCamera(26, 1, 0.1, 40); let w = 0; let h = 0; let loop = 0; let begin = 0; let ready = false;
  function draw(t) {
    const wave = smoothstep(t, 0.35, 0.95) * (1 - smoothstep(t, 4.3, 5)); const swing = Math.sin((t - 0.6) * 9.5) * wave; const talk = smoothstep(t, 0.7, 0.95) * (1 - smoothstep(t, 2.9, 3.4)); const say = talk * (0.55 + 0.45 * Math.sin(t * 13) * Math.sin(t * 5.3)); const rise = smoothstep(t, 0, 0.55);
    me.root.position.y = (1 - rise) * -1.5 + Math.sin(t * 1.9) * 0.008; me.body.rotation.set(0.01, turn + Math.sin(t * 1.1) * 0.035, 0.02 * wave + swing * 0.008); me.body.scale.set(1, 1 + Math.sin(t * 1.9) * 0.004, 1);
    me.head.rotation.set(-0.02 + Math.sin(t * 2.4) * 0.018 + talk * Math.sin(t * 7) * 0.012, 0.05 * Math.sin(t * 0.9), 0.075 * wave + Math.sin(t * 2.1) * 0.02);
    const { R, L } = me; R.top.rotation.set(lerp(0.05, -0.28, wave), 0, lerp(-0.14, -1.18, wave)); R.lower.rotation.set(lerp(2.75, 0.06, wave), 0, lerp(0, 0.98 + swing * 0.3, wave)); R.wrist.rotation.set(0, lerp(0, 0, wave), swing * 0.28); R.h.fingers.forEach((f, i) => { f.rotation.x = lerp(0.5, 0.03 + 0.05 * Math.sin(t * 9.5 + i), wave); });
    L.top.rotation.set(0.05, 0, 0.16 + 0.02 * Math.sin(t * 1.4)); L.lower.rotation.set(2.55, 0.35, 0.1); L.wrist.rotation.set(0, 0, 0); L.h.fingers.forEach((f, i) => { f.rotation.x = 0.55; });
    me.faceMesh.morphTargetInfluences[0] = say; me.gap.scale.y = me.teeth.scale.y = Math.max(0.001, say); me.gap.visible = me.teeth.visible = say > 0.05;
    renderer.render(scene, camera); if (!ready) { ready = true; onReady(); }
  }
  const tick = (now) => { begin ||= now; draw((now - begin) / 1000); loop = requestAnimationFrame(tick); };
  const watch = new ResizeObserver(() => { w = host.clientWidth; h = host.clientHeight; if (!w || !h) return; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; const dist = Math.max(2.3, 2.55 / camera.aspect) / 2 / Math.tan(rad(13)); camera.position.set(-0.14, 1.15, dist); camera.lookAt(-0.14, 0.86, 0); camera.updateProjectionMatrix(); cancelAnimationFrame(loop); if (at !== null || still) draw(at ?? 2); else loop = requestAnimationFrame(tick); }); watch.observe(host);
  return { stop() { cancelAnimationFrame(loop); watch.disconnect(); scene.traverse((o) => { o.geometry?.dispose(); }); renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove(); } };
}
