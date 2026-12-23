// Everything that moves and needs a script: the living team map, counting numbers, the gliding menu, light under the mouse, confetti.
// The other animations are in motion.css. People who ask their computer for less movement get a still page.
import { EMPLOYEES } from './metrics.js';

const slow = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const still = () => Boolean(slow?.matches);
const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** The class with the colour of an employee: a1 to a8. */
export const tone = (id) => `a${EMPLOYEES.findIndex((e) => e.id === id) + 1}`;

// ---------- The team map: the Project Manager in the middle, the team around it, and work travelling between them ----------
/** Returns a function that takes the set of employees who are working now. */
export function teamMap(box, open = false) {
  const canvas = document.createElement('canvas'); const g = canvas.getContext('2d'); box.append(canvas);
  const nodes = EMPLOYEES.map((e, i) => {
    const el = document.createElement('span'); el.className = `node a${i + 1}`; el.textContent = e.short;
    if (open) Object.assign(el.dataset, { do: 'person', id: e.id, tip: `${e.name}|` });
    box.append(el); return { id: e.id, name: e.name, el, x: 0, y: 0, color: '', busy: false };
  });
  const dust = Array.from({ length: 34 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.5, v: 0.4 + Math.random() }));
  let w = 0; let h = 0; let begin = 0; let loop = 0;
  const draw = (now) => {
    if (!begin) begin = now;
    const t = still() ? 4000 : now - begin; const grow = still() ? 1 : ease(t / 1100); const size = nodes[0].el.offsetWidth || 46;
    const rx = (w / 2 - size * 0.62) * grow; const ry = (h / 2 - size * 0.62) * grow; const [boss, ...team] = nodes;
    boss.x = w / 2; boss.y = h / 2 + Math.sin(t / 1500) * 3;
    team.forEach((n, i) => { const a = (i / team.length) * Math.PI * 2 - Math.PI / 2 + t / 26000; n.x = w / 2 + Math.cos(a) * rx; n.y = h / 2 + Math.sin(a) * ry + Math.sin(t / 1100 + i * 1.7) * 4; });
    g.clearRect(0, 0, w, h);
    for (const d of dust) { const y = (d.y - (t / 90000) * d.v) % 1; g.globalAlpha = 0.16 + 0.16 * Math.sin(t / 900 + d.x * 9); g.fillStyle = '#d9fff2'; g.beginPath(); g.arc(d.x * w, (y < 0 ? y + 1 : y) * h, d.r, 0, 7); g.fill(); }
    team.forEach((n, i) => {
      const cx = (boss.x + n.x) / 2 - (n.y - boss.y) * 0.16; const cy = (boss.y + n.y) / 2 + (n.x - boss.x) * 0.16;
      g.globalAlpha = n.busy ? 0.85 : 0.34; g.lineWidth = n.busy ? 2.2 : 1.3; g.strokeStyle = n.busy ? n.color : '#a9d8ca'; g.beginPath(); g.moveTo(boss.x, boss.y); g.quadraticCurveTo(cx, cy, n.x, n.y); g.stroke();
      for (let k = 0; k < (n.busy ? 4 : 1); k++) { // a dot out with the task, and back with the result
        const p = (t / (n.busy ? 1500 : 4200) + i * 0.29 + k / 4) % 2; const s = p > 1 ? 2 - p : p; const r = 1 - s;
        const x = r * r * boss.x + 2 * r * s * cx + s * s * n.x; const y = r * r * boss.y + 2 * r * s * cy + s * s * n.y;
        g.fillStyle = n.color; g.globalAlpha = 0.28; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = '#fff'; g.globalAlpha = 0.95; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill();
      }
    });
    for (const n of nodes) n.el.style.transform = `translate(${n.x - size / 2}px, ${n.y - size / 2}px) scale(${0.4 + 0.6 * grow})`;
    loop = still() ? 0 : requestAnimationFrame(draw);
  };
  // The map has no size while its page is hidden. Then it also stops drawing.
  new ResizeObserver(() => {
    cancelAnimationFrame(loop); w = box.clientWidth; h = box.clientHeight; if (!w || !h) { begin = 0; return; }
    const sharp = Math.min(2, devicePixelRatio || 1); canvas.width = w * sharp; canvas.height = h * sharp; g.setTransform(sharp, 0, 0, sharp, 0, 0);
    for (const n of nodes) n.color = getComputedStyle(n.el).getPropertyValue('--glow').trim();
    loop = requestAnimationFrame(draw);
  }).observe(box);
  return (busy) => { for (const n of nodes) { n.busy = busy.has(n.id); n.el.classList.toggle('busy', n.busy); if (open) n.el.dataset.tip = `${n.name}|${n.busy ? 'is working now' : 'is ready'}`; } if (still() && w) requestAnimationFrame(draw); };
}

// ---------- The 3D office ----------
let room; let latest;
/** Loads the office when its block comes on the screen, and tells it what the ledger says. A computer without 3D does not show the block. */
export function showOffice(states, clock) {
  latest = states; if (room) return room.set?.(states); if (room === null) return; room = null;
  const box = document.getElementById('office');
  new IntersectionObserver(async (seen, watch) => {
    if (!seen.at(-1).isIntersecting) return; watch.disconnect();
    try { const { office } = await import('./office.js'); await document.fonts?.ready; room = office(document.getElementById('stage'), { names: Object.fromEntries(EMPLOYEES.map((e) => [e.id, e])), still: still(), clock, onReady: () => box.classList.add('ready') }); room.set(latest); } catch (err) { console.warn('No 3D on this computer', err); box.hidden = true; }
  }, { rootMargin: '200px' }).observe(box);
}

// ---------- The welcome page after the login ----------
/** Gets the 3D file ready while somebody types the password. */
export const prepareHello = () => { if (!still()) import('./office.js').catch(() => {}); };
/** Shows the waving Boss for 5 seconds. It ends by itself, with Skip or with Escape. Without 3D only the words are shown. */
export async function welcome() {
  const page = document.getElementById('hello'); const words = `Hello, ${page.dataset.name}`; const text = document.getElementById('helloText'); const app = document.getElementById('app'); const skip = document.getElementById('helloSkip');
  text.textContent = ''; document.getElementById('helloSaid').textContent = words; page.className = 'hellopage'; page.hidden = false; app.inert = true; skip.focus();
  let figure; let timers = []; const later = (ms, f) => timers.push(setTimeout(f, ms));
  await new Promise((done) => {
    const key = (e) => { if (e.key === 'Escape') end(); }; const end = () => { document.removeEventListener('keydown', key); timers.forEach(clearTimeout); done(); }; skip.onclick = end; document.addEventListener('keydown', key);
    let begun = false; const begin = () => { if (begun) return; begun = true; page.classList.add('greets'); if (still()) text.textContent = words; else [...words].forEach((_, i) => later(900 + i * 75, () => { text.textContent = words.slice(0, i + 1); })); later(still() ? 2500 : 5000, end); };
    later(3000, begin); // a slow internet line does not keep anybody waiting
    import('./office.js').then(({ hello }) => { if (!page.hidden && !begun) figure = hello(document.getElementById('helloFigure'), { still: still(), onReady: begin }); }).catch(begin);
  });
  app.inert = false; page.classList.add('bye'); setTimeout(() => { page.hidden = true; figure?.stop(); }, still() ? 0 : 650);
}

// ---------- Pages and numbers ----------
const ends = new WeakMap();
/** Plays the entrance of a page or of a part of it. */
export function enter(el) {
  if (still() || !el) return;
  clearTimeout(ends.get(el)); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
  ends.set(el, setTimeout(() => el.classList.remove('enter'), 1700)); // so a later redraw stays quiet
}
export const numbersIn = (box) => [...box.querySelectorAll('.tile b, .facts b')];
const counting = new Map();
/** Whole numbers count up from their old value. The right number always stands there at the end, also in a background tab. */
export function count(box, old = []) {
  if (still() || document.hidden || matchMedia('print').matches) return;
  numbersIn(box).forEach((el, i) => {
    const goal = counting.get(el)?.goal ?? el.textContent; const from = /^\d+$/.test(old[i] ?? '') ? +old[i] : 0;
    if (!/^\d+$/.test(goal) || +goal === from) return;
    const run = { goal }; counting.set(el, run); const start = performance.now(); const mine = () => counting.get(el) === run; const last = () => { if (mine()) { el.textContent = goal; counting.delete(el); } };
    const step = (now) => { if (!mine()) return; const p = (now - start) / 850; if (p >= 1) return last(); el.textContent = Math.round(from + (goal - from) * ease(p)); requestAnimationFrame(step); };
    el.textContent = from; requestAnimationFrame(step); setTimeout(last, 1000);
  });
}
/** Slides the light behind the menu to the open page. */
export function glide() {
  const on = document.querySelector('nav [aria-current]'); const bar = document.getElementById('glide'); if (!on || !on.offsetWidth) return;
  Object.assign(bar.style, { width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
  if (!bar.classList.contains('ready')) { void bar.offsetWidth; bar.classList.add('ready'); }
}

// ---------- Mouse ----------
const CARDS = '.tile, .member, .vacancy, .task'; let under = null;
function leave() { if (under) for (const k of ['--rx', '--ry']) under.style.removeProperty(k); under = null; }
function follow(e) {
  if (e.pointerType !== 'mouse' || still()) return;
  const el = e.target.closest?.(CARDS); if (el !== under) leave(); if (!el) return;
  under = el; const r = el.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
  el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`); el.style.setProperty('--ry', `${(x - 0.5) * 7}deg`); el.style.setProperty('--rx', `${(0.5 - y) * 7}deg`);
}
function ripple(e) {
  const b = e.target.closest?.('.primary, .mini, .new, .chips button, .seg button'); if (!b || b.disabled || still()) return;
  const r = b.getBoundingClientRect(); const s = document.createElement('span'); s.className = 'ripple'; s.style.left = `${e.clientX - r.left}px`; s.style.top = `${e.clientY - r.top}px`; s.onanimationend = () => s.remove(); b.append(s);
}
export function startMotion() {
  document.addEventListener('pointermove', follow, { passive: true }); document.addEventListener('pointerleave', leave); document.addEventListener('pointerdown', ripple, { passive: true });
  addEventListener('beforeprint', () => { for (const [el, { goal }] of counting) el.textContent = goal; counting.clear(); }); // paper gets the final numbers
  addEventListener('resize', glide); document.fonts?.ready.then(glide);
}

// ---------- Moments ----------
/** Light or dark spreads out from the button. */
export function reveal(el, change) {
  if (still() || !document.startViewTransition) return change();
  const r = el.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(change).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 700, easing: 'cubic-bezier(.3,.7,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
/** For finished work and new hires. */
export function confetti() {
  if (still() || document.hidden || document.querySelector('.confetti')) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight; document.body.append(c); const g = c.getContext('2d');
  const colors = ['#1fbf9c', '#ff7a59', '#ffc247', '#5b9bff', '#a87bff', '#ff72ae'];
  const bits = Array.from({ length: 130 }, (_, i) => { const left = i % 2; const a = (left ? -1.05 : -2.09) + (Math.random() - 0.5) * 0.9; const v = 11 + Math.random() * 13; return { x: left ? 0 : c.width, y: c.height * 0.86, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 6 + Math.random() * 7, r: Math.random() * 6, color: colors[i % 6] }; });
  const start = performance.now(); let last = start;
  const step = (now) => {
    const age = now - start; const f = Math.min(3, (now - last) / 16.7); last = now; if (age > 2600) return c.remove();
    g.clearRect(0, 0, c.width, c.height); g.globalAlpha = Math.min(1, (2600 - age) / 700);
    for (const b of bits) { b.vy += 0.34 * f; b.vx *= 0.99; b.x += b.vx * f; b.y += b.vy * f; b.r += 0.13 * f; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.r * 2)); g.fillStyle = b.color; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); g.restore(); }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step); setTimeout(() => c.remove(), 6000);
}
