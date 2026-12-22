// Turns an employee's finished work (simple Markdown) into safe HTML. All text is escaped first,
// so nothing an employee, a job site or the Boss typed can run as code.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// A title as HTML. An ID such as REQ-201 stays on one line.
export const titleHtml = (s) => esc(s).replace(/\b[A-Z]{1,5}-\d+\b/g, '<span class="nowrap">$&</span>');

const URLS = /https?:\/\/[^\s<>&]+(?:&amp;[^\s<>&]+)*(?<![.,;:!?)])/g;
const short = (u) => { const s = u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); return s.length > 46 ? s.slice(0, 45).replace(/&[a-z#\d]*$/, '') + '…' : s; };
const link = (u, label = short(u)) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${label}</a>`;

/** One line of text: links, task numbers you can press, **bold** and `code`. */
export const inline = (s) => esc(s).replace(/\bTASK-\d{4,}\b/g, '<button type="button" class="go" data-do="task" data-id="$&">$&</button>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(URLS, (u) => link(u));

const cells = (line) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
function table([head, , ...rows]) {
  const right = head.map((_, i) => rows.length > 0 && rows.every((r) => /^[\d.,%-]+$/.test(r[i] || '')));
  const n = (i) => (right[i] ? ' class="n"' : '');
  const cell = (c) => (/^https?:\/\/\S+$/.test(c) ? link(esc(c), esc(URL.canParse(c) ? new URL(c).hostname.replace(/^www\./, '') : c)) : inline(c));
  return `<div class="scroll" tabindex="0" role="group" aria-label="Table"><table><thead><tr>${head.map((h, i) => `<th scope="col"${n(i)}>${inline(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, i) => `<td${n(i)}>${cell(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

const BLOCKS = [
  [/^(#{1,4})\s+(.+)/, (m) => { const h = Math.min(6, m[1].length + 2); return `<h${h} class="h${m[1].length}">${inline(m[2])}</h${h}>`; }],
  [/^\s*---+\s*$/, () => '<hr>'],
];
const LISTS = [
  ['ul', 'check', /^\s*- \[( |x)\]\s+(.*)/i, (m) => `<li class="${m[1].trim() ? 'on' : ''}">${inline(m[2])}</li>`],
  ['ul', '', /^\s*[-*]\s+(.*)/, (m) => `<li>${inline(m[1])}</li>`],
  ['ol', '', /^\s*\d+[.)]\s+(.*)/, (m) => `<li>${inline(m[1])}</li>`],
];

export function toHtml(text) {
  const out = []; let kind = ''; let part = [];
  const close = () => {
    if (kind === 'p' || kind === 'note') out.push(`<p${kind === 'note' ? ' class="hint"' : ''}>${part.map(inline).join('<br>')}</p>`);
    else if (kind === 'table') out.push(part.length > 1 ? table(part.map(cells)) : `<p>${inline(part[0])}</p>`);
    else if (kind) { const [tag, cls] = kind.split('.'); out.push(`<${tag}${cls ? ` class="${cls}"` : ''}>${part.join('')}</${tag}>`); }
    kind = ''; part = [];
  };
  const put = (k, item) => { if (kind !== k) close(); kind = k; part.push(item); };
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line.trim()) { close(); continue; }
    const block = BLOCKS.find(([re]) => re.test(line));
    if (block) { close(); out.push(block[1](line.match(block[0]))); continue; }
    if (/^\|.*\|\s*$/.test(line)) { put('table', line.trim()); continue; }
    if (/^> /.test(line)) { put('note', line.slice(2)); continue; } // a remark for the Boss, not part of the text to copy
    const list = LISTS.find(([, , re]) => re.test(line));
    if (list) put(`${list[0]}.${list[1]}`, list[3](line.match(list[2]))); else put('p', line.trimEnd());
  }
  close();
  return out.join('');
}
