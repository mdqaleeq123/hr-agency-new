// The charts, as HTML. Sizes are given as data-h, data-w and data-b (percent) and set by app.js after drawing.
import { esc } from './doc.js';

/** A round top for the scale, with 2 to 5 whole-number steps. */
export function scale(most) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => most / s <= 4) || Math.ceil(most / 4);
  const top = Math.max(1, Math.ceil(most / step)) * step;
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

/** Columns over time. items: { value, label, tip, on, go } */
export function columns(items, name) {
  const { top, ticks } = scale(Math.max(0, ...items.map((i) => i.value)));
  return `<div class="plot" role="group" aria-label="${esc(name)}"><div class="ticks" aria-hidden="true">${ticks.map((t) => `<span data-b="${(t / top) * 100}"><b>${t}</b></span>`).join('')}</div><div class="cols">${items.map((i) => `<button type="button" class="${i.on ? 'on' : ''}" data-do="day" data-id="${esc(i.go)}" data-tip="${esc(i.value)}|${esc(i.tip)}" aria-label="${esc(i.tip)}: ${esc(i.value)}"><i data-h="${(i.value / top) * 100}"></i><small>${esc(i.label)}</small></button>`).join('')}</div></div>`;
}

/** One bar per name, with the number at its end. */
export function bars(rows) {
  const most = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="bars">${rows.map((r) => `<div class="bar" data-tip="${esc(r.value)}|${esc(r.tip || r.name)}"><span>${esc(r.name)}</span><span class="track"><i data-w="${(r.value / most) * 100}"></i><b>${esc(r.value)}</b></span></div>`).join('')}</div>`;
}

/** A small trend without a scale. The last value is today. */
export const spark = (values) => { const top = Math.max(1, ...values); return `<span class="spark" aria-hidden="true">${values.map((v, i) => `<i class="${i === values.length - 1 ? 'on' : ''}" data-h="${v ? Math.max(12, (v / top) * 100) : 0}"></i>`).join('')}</span>`; };

/** One whole, split into parts. parts: { name, value, tone } */
export function split(parts) {
  const all = parts.reduce((n, p) => n + p.value, 0) || 1;
  return `<div class="split" role="img" aria-label="${esc(parts.map((p) => `${p.name}: ${p.value}`).join(', '))}">${parts.filter((p) => p.value).map((p) => `<i class="${p.tone}" data-w="${(p.value / all) * 100}" data-tip="${esc(p.value)}|${esc(p.name)}"></i>`).join('')}</div>`;
}
