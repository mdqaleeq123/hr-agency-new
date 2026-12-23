// Small building blocks for the 3D pictures, used by office.js and hello.js.
import { CanvasTexture, CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SRGBColorSpace, SphereGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const mats = new Map();
export const mat = (color, more = {}) => { const k = color + JSON.stringify(more); if (!mats.has(k)) mats.set(k, new MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...more })); return mats.get(k); };
const geos = new Map();
export const geo = (Type, ...a) => { const k = Type.name + a.join(); if (!geos.has(k)) geos.set(k, new Type(...a)); return geos.get(k); };
export function put(parent, g, m, x = 0, y = 0, z = 0, set = {}) {
  const o = new Mesh(g, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); if (set.r) o.rotation.set(...set.r); if (set.s) o.scale.set(...set.s); o.castShadow = set.shadow !== false; o.receiveShadow = true; parent.add(o); return o;
}
export const box = (p, w, h, d, m, x, y, z, set) => put(p, geo(RoundedBoxGeometry, w, h, d, 2, Math.min(w, h, d) * 0.22), m, x, y, z, set);
export const ball = (p, r, m, x, y, z, set) => put(p, geo(SphereGeometry, r, 20, 14), m, x, y, z, set);
export const tube = (p, a, b, h, m, x, y, z, set) => put(p, geo(CylinderGeometry, a, b, h, 20), m, x, y, z, set);
export const pill = (p, r, l, m, x, y, z, set) => put(p, geo(CapsuleGeometry, r, l, 5, 12), m, x, y, z, set);
export const group = (p, x = 0, y = 0, z = 0) => { const g = new Group(); g.position.set(x, y, z); p.add(g); return g; };
/** Things that never move become one mesh for each material. That keeps the picture fast. */
export function bake(root) {
  root.updateMatrixWorld(true); const by = new Map(); const out = new Group();
  root.traverse((o) => { if (!o.isMesh) return; const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); const k = o.material.uuid + o.castShadow; if (!by.has(k)) by.set(k, { m: o.material, cast: o.castShadow, list: [] }); by.get(k).list.push(g); });
  for (const { m, cast, list } of by.values()) { const o = new Mesh(mergeGeometries(list), m); o.castShadow = cast; o.receiveShadow = true; out.add(o); }
  return out;
}
export function picture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t; }
