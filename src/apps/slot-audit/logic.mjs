// Audits a list of image and icon slots against a few plain rules: a label or alt text, a size inside the allowed range,
// the right shape, a file used once, and a slot that is actually used. Read-only: the same list always gives the same report.
// Every example is mock data for a mock website.

export const META = {
  slug: 'image-icon-slot-audit',
  title: 'Image and Icon Slot Audit',
  sub: 'Check a list of image and icon slots against your rules, worst first.',
  intro: 'Paste one line for each slot (name, kind, file, size, alt text or label, used) and your size rules, and see which slots have no label, the wrong size or shape, a file shared with another slot, or no use.',
  how: 'Each finding is a plain rule on the pasted text: nothing is opened, loaded or measured, so the sizes you paste are the sizes it trusts. A slot with the alt text decorative is allowed to have no description.',
  source: { label: 'Form Template Linter', href: 'https://iqrar-rizvi.github.io/apps/form-template-linter/' },
};

export const LIMITS = { slots: 300, rules: 20, cell: 200 };

// The weight of each finding, so the slot with the worst problems comes first. A missing label hurts a person most.
export const WEIGHT = { label: 4, size: 3, shape: 3, rule: 2, file: 2, duplicate: 2, unused: 1 };

export const DEFAULT_RULES = 'icon | 16x16 | 128x128 | 1:1\nimage | 320x180 | 2400x1600 | any';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 60) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const SIZE = /^(\d{1,5})\s*[x\u00d7]\s*(\d{1,5})$/i;
const RATIO = /^(\d{1,3}(?:\.\d+)?)\s*:\s*(\d{1,3}(?:\.\d+)?)$/;

export function parseSize(text) {
  const m = SIZE.exec(clean(text));
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}

// Rules: one line for each kind, "kind | smallest size | largest size | shape", where shape is a ratio like 1:1 or the word any.
export function parseRules(text) {
  const rules = [], problems = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const cells = line.split('|').map(clean);
    if (cells[0].toLowerCase() === 'kind' && /^(smallest|min)/i.test(cells[1] || '')) return;
    const [kind, lo, hi, shape = 'any'] = cells;
    const min = parseSize(lo), max = parseSize(hi);
    const ratio = RATIO.exec(shape);
    if (!kind || !min || !max || (!ratio && shape.toLowerCase() !== 'any') || (ratio && (Number(ratio[1]) <= 0 || Number(ratio[2]) <= 0))) { problems.push(`Rule line ${i + 1} was skipped: write it as kind | smallest 16x16 | largest 128x128 | 1:1 (or any).`); return; }
    if (min.w > max.w || min.h > max.h) { problems.push(`Rule line ${i + 1} was skipped: the smallest size is bigger than the largest.`); return; }
    if (rules.some((r) => r.kind.toLowerCase() === kind.toLowerCase())) { problems.push(`Rule line ${i + 1} was skipped: ${kind} already has a rule.`); return; }
    rules.push({ kind, min, max, ratio: ratio ? { a: Number(ratio[1]), b: Number(ratio[2]), text: `${ratio[1]}:${ratio[2]}` } : null });
  });
  return { rules, problems };
}

// Slots: "slot | kind | file | size | alt text or label | used". A first line that starts with Slot is a heading and is skipped.
// Tabs work too, so a pasted spreadsheet row is fine. Used is yes or no, and empty means yes.
export function parseSlots(text) {
  const slots = [], skipped = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) return;
    const cells = (line.includes('|') ? line.split('|') : line.split('\t')).map(clean);
    if (cells[0].toLowerCase() === 'slot' && /^kind$/i.test(cells[1] || '')) return;
    if (cells.length < 4 || !cells[0]) { skipped.push(i + 1); return; }
    const [name, kind, file, size, alt = '', used = ''] = cells;
    slots.push({ line: i + 1, name: cut(name, 80), kind, file, size, alt, used: !/^(no|n|false|0|unused)$/i.test(used) });
  });
  return { slots, skipped };
}

const norm = (f) => clean(f).toLowerCase().replace(/^\.?\//, '');
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export function auditSlot(slot, rules, dupes) {
  const found = [];
  const add = (id, text) => found.push({ id, weight: WEIGHT[id], text });
  const rule = rules.find((r) => r.kind.toLowerCase() === slot.kind.toLowerCase());
  const label = slot.kind.toLowerCase() === 'icon' ? 'label' : 'alt text';
  if (!slot.alt) add('label', `No ${label}. Add ${label === 'label' ? 'an accessible label that says what the icon does' : 'alt text that says what the picture shows, or write decorative if it adds nothing'}.`);
  else if (slot.alt.toLowerCase() === 'decorative' && label === 'label') add('label', 'An icon marked decorative has no label. Give it a label if it is a button or carries meaning.');
  const size = parseSize(slot.size);
  if (!size) add('size', `The size "${cut(slot.size, 30)}" could not be read. Write it like 64x64.`);
  if (!rule) add('rule', `No size rule for the kind "${cut(slot.kind, 30) || 'blank'}", so its size and shape were not checked.`);
  else if (size) {
    const { min, max } = rule;
    if (size.w < min.w || size.h < min.h) add('size', `${size.w}x${size.h} is smaller than the smallest allowed, ${min.w}x${min.h}.`);
    else if (size.w > max.w || size.h > max.h) add('size', `${size.w}x${size.h} is bigger than the largest allowed, ${max.w}x${max.h}.`);
    if (rule.ratio) {
      const want = rule.ratio.a / rule.ratio.b, have = size.w / size.h;
      if (Math.abs(have - want) / want > 0.02) { const g = gcd(size.w, size.h); add('shape', `${size.w}x${size.h} is ${size.w / g}:${size.h / g}, not the ${rule.ratio.text} this kind needs.`); }
    }
  }
  const others = dupes.get(norm(slot.file)) || [];
  if (slot.file && slot.used && others.length > 1) add('duplicate', `The file ${cut(slot.file, 50)} is also used by ${others.filter((o) => o !== slot).map((o) => `"${o.name}"`).join(', ')}.`);
  if (!slot.file) add('file', 'No file name is given for this slot.');
  if (!slot.used) add('unused', 'Marked as not used. Remove the slot or use it.');
  found.sort((a, b) => b.weight - a.weight);
  return { ...slot, findings: found, score: found.reduce((n, f) => n + f.weight, 0) };
}

export function audit(slotsIn, rulesIn, limits = LIMITS) {
  const issues = [];
  const parsedSlots = typeof slotsIn === 'string' ? parseSlots(slotsIn) : { slots: Array.isArray(slotsIn) ? slotsIn : [], skipped: [] };
  const parsedRules = typeof rulesIn === 'string' ? parseRules(rulesIn) : { rules: Array.isArray(rulesIn) ? rulesIn : [], problems: [] };
  let slots = parsedSlots.slots;
  if (parsedSlots.skipped.length) issues.push(`${parsedSlots.skipped.length === 1 ? 'Line' : 'Lines'} ${parsedSlots.skipped.slice(0, 10).join(', ')} ${parsedSlots.skipped.length === 1 ? 'was' : 'were'} skipped: a slot needs at least a name, kind, file and size.`);
  issues.push(...parsedRules.problems);
  let rules = parsedRules.rules;
  if (rules.length > limits.rules) { issues.push(`Only the first ${limits.rules} rules were used.`); rules = rules.slice(0, limits.rules); }
  if (slots.length > limits.slots) { issues.push(`Only the first ${limits.slots} slots were checked.`); slots = slots.slice(0, limits.slots); }
  if (!slots.length) return { state: 'empty', issues, slots: [], counts: { slots: 0, clean: 0, flagged: 0, findings: 0 }, markdown: '' };
  if (!rules.length) issues.push('There are no size rules, so no slot has its size or shape checked. Add one line for each kind.');
  const dupes = new Map();
  for (const s of slots) if (s.file && s.used) { const k = norm(s.file); dupes.set(k, [...(dupes.get(k) || []), s]); }
  const audited = slots.map((s) => auditSlot(s, rules, dupes)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.line - b.line);
  const flagged = audited.filter((s) => s.findings.length).length;
  const counts = { slots: audited.length, clean: audited.length - flagged, flagged, findings: audited.reduce((n, s) => n + s.findings.length, 0) };
  return { state: 'ready', issues, slots: audited, counts, markdown: toMarkdown(audited, counts) };
}

function toMarkdown(audited, counts) {
  const out = ['# Image and Icon Slot Audit', '', `${counts.slots} ${counts.slots === 1 ? 'slot' : 'slots'}: ${counts.clean} clean, ${counts.flagged} with findings (${counts.findings} in all).`, ''];
  for (const s of audited) {
    if (!s.findings.length) { out.push(`- [x] ${s.name} (${s.kind}): clean`); continue; }
    out.push(`- [ ] ${s.name} (${s.kind}, ${s.file || 'no file'}): ${s.findings.length} ${s.findings.length === 1 ? 'finding' : 'findings'}`);
    for (const f of s.findings) out.push(`  - ${f.text}`);
  }
  return out.join('\n').trim();
}

// Mock slots for a mock website. The three examples cover a mix, a clean list, and a list where nearly everything is wrong.
const HEAD = 'Slot | Kind | File | Size | Alt text or label | Used';
export const EXAMPLES = [
  { name: 'Mixed', rules: DEFAULT_RULES, slots: `${HEAD}
Home hero | image | hero-boiler.jpg | 1600x900 | A technician servicing a boiler | yes
Pricing banner | image | banner-plans.png | 1200x400 | Our three service plans | yes
Team photo | image | team.jpg | 640x360 | | yes
Search icon | icon | search.svg | 24x24 | Search | yes
Cart icon | icon | cart.svg | 32x24 | Shopping cart | yes
Menu icon | icon | menu.svg | 24x24 | | yes
Footer logo | image | hero-boiler.jpg | 480x270 | Company logo | yes
Old promo | image | promo-2024.jpg | 800x450 | Winter promotion | no
Divider | image | divider.png | 1200x40 | decorative | yes` },
  { name: 'All clean', rules: DEFAULT_RULES, slots: `${HEAD}
Home hero | image | hero-boiler.jpg | 1600x900 | A technician servicing a boiler | yes
Plans banner | image | banner-plans.jpg | 1280x720 | Our three service plans | yes
Search icon | icon | search.svg | 24x24 | Search | yes
Cart icon | icon | cart.svg | 24x24 | Shopping cart | yes
Account icon | icon | account.svg | 32x32 | Your account | yes` },
  { name: 'Nothing right', rules: DEFAULT_RULES, slots: `${HEAD}
Header mark | icon | mark.png | 8x8 | | no
Gallery 1 | image | photo.jpg | 300x300 | | yes
Gallery 2 | image | photo.jpg | 300x300 | | yes
Sidebar | video | clip.mp4 | 640x360 | Promo clip | yes
Badge | icon | badge.svg | big | Certified | yes` },
];
