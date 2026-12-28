// Finds the steps a docs page leaves out. A small claims list says what each outcome needs ("When: the key turns on the
// listing", "Needs: the domain must state the key"). Every page that makes the claim must say each step on one line, or link
// to a page that does. Pages that do not are listed with the step they leave out. Plain rules, read-only: the same pages and
// claims always give the same findings. Every example is invented.
// The same algorithm is in success-enablement-playbook/scripts/omitted-steps.js; both run the same saved cases.

export const META = {
  slug: 'omitted-steps',
  title: 'Omitted-Step Finder',
  sub: 'Find the pages that promise an outcome but leave out a step.',
  intro: 'Say what each outcome needs, paste your docs pages, and see which pages promise the outcome but leave out a step.',
  how: 'A claim is a When line and one or more Needs lines. A page makes the claim when one line of it has all the words of the When line. It covers a step when one of its lines has all the words of the Needs line, or when it links to a page that does. Nothing is sent anywhere.',
  source: { label: 'Success Enablement Playbook', href: 'https://iqrar-rizvi.github.io/enablement/playbook/' },
};

export const LIMITS = { pages: 30, chars: 60000, claims: 20, steps: 10, phraseChars: 200 };

const MARKS = /[*_`~]/g;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// Small words that carry no meaning of their own, so "the domain must state the key" is found in "The domain states the key."
const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'on', 'in', 'is', 'are', 'it', 'be', 'and', 'or', 'for', 'must', 'should', 'will', 'can', 'you', 'your', 'that', 'this', 'with']);

export function words(s) {
  return clean(s).toLowerCase().replace(MARKS, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
export const keyWords = (s) => words(s).filter((w) => !STOP.has(w));
// Two words match when they are equal, or the longer is the shorter (4 or more letters) plus an ordinary ending: s, es, d, ed, ing, er, ers
// (state, states; list, listing). So "user" is not "username", and "time" is not "timeout".
const ENDINGS = ['s', 'es', 'd', 'ed', 'ing', 'er', 'ers'];
const same = (a, b) => {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && long.startsWith(short) && ENDINGS.includes(long.slice(short.length));
};
const covers = (lineWords, need) => need.every((n) => lineWords.some((w) => same(w, n)));

// One box holds every page. A line like === Setup guide === starts a page; text before the first such line is Page 1.
export function splitPages(text) {
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const pages = [];
  let cur = null;
  for (const line of t.split('\n')) {
    const m = line.match(/^={3,}\s*(\S.*?)\s*={3,}\s*$/);
    if (m) { cur = { name: m[1], lines: [] }; pages.push(cur); continue; }
    if (!cur) { cur = { name: '', lines: [] }; pages.push(cur); }
    cur.lines.push(line);
  }
  return pages.map((p) => ({ name: p.name, text: p.lines.join('\n') }));
}
export const toText = (pages) => pages.map((p) => `=== ${p.name} ===\n${p.text}`).join('\n\n');

// A page as lines. Front matter and table rules are skipped; list marks come off; a link keeps its text and its target is noted.
export function linesOf(text) {
  let t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  t = t.replace(/^---\n[\s\S]*?\n---\n/, '');
  const out = [];
  for (const raw of t.split('\n')) {
    const line = raw.trim();
    if (!line || /^(```|~~~)/.test(line) || /^\|?[\s:|-]+\|?$/.test(line) || /^(-{3,}|={3,}|\*{3,})$/.test(line)) continue;
    const links = [];
    let body = line.replace(/^(>\s*)+/, '').replace(/^#{1,6}\s+/, '').replace(/^([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '');
    body = body.replace(/!?\[([^\]]*)\]\(([^)]*)\)/g, (_, label, target) => { links.push(target); return label; }).replace(/<[^>]+>/g, ' ');
    const c = clean(body.replaceAll('|', ' '));
    if (c) out.push({ text: c, w: words(c), links });
  }
  return out;
}

// "[text](sign-in.md#top)" points at the page called "Sign in" or "sign-in": last part of the path, no hash, no extension.
const slug = (s) => words(s).join('-');
function targetKey(target) {
  const t = String(target).split('#')[0].split('?')[0].replace(/\/+$/, '').split('/').pop() ?? '';
  return slug(t.replace(/\.(md|html?)$/i, ''));
}

// The claims list. When starts a claim, Needs adds a step to it. Anything else is ignored, and said so.
export function parseClaims(text) {
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const claims = [];
  const issues = [];
  let cur = null;
  let n = 0;
  for (const raw of t.split('\n')) {
    n += 1;
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(when|needs?)\s*:\s*(.*)$/i);
    if (!m) { issues.push(`Line ${n} is not a When or Needs line, so it was ignored.`); continue; }
    const phrase = clean(m[2]).slice(0, LIMITS.phraseChars);
    if (m[1].toLowerCase() === 'when') {
      if (claims.length >= LIMITS.claims) { issues.push(`Only the first ${LIMITS.claims} claims were read.`); break; }
      cur = { when: phrase, steps: [], line: n };
      claims.push(cur);
    } else if (!cur) issues.push(`Line ${n} is a Needs line before any When line, so it was ignored.`);
    else if (cur.steps.length >= LIMITS.steps) issues.push(`Line ${n}: only the first ${LIMITS.steps} steps of a claim are read.`);
    else cur.steps.push(phrase);
  }
  return { claims, issues };
}

export function check(pagesIn, claimsText) {
  const issues = [];
  const src = Array.isArray(pagesIn) ? pagesIn : [];
  const pages = [];
  for (const p of src) {
    if (!p || typeof p !== 'object') continue;
    const name = clean(p.name).slice(0, 80) || `Page ${pages.length + 1}`;
    const text = typeof p.text === 'string' ? p.text : '';
    if (!clean(text)) continue;
    if (pages.length >= LIMITS.pages) { issues.push(`Only the first ${LIMITS.pages} pages were read.`); break; }
    if (text.length > LIMITS.chars) issues.push(`Only the first ${LIMITS.chars.toLocaleString('en-CA')} characters of ${name} were read.`);
    pages.push({ name, text: text.slice(0, LIMITS.chars) });
  }
  const used = new Set();
  for (const p of pages) { // two pages with one name stay apart, and a new name is never one another page already has
    let name = p.name;
    for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${p.name} (${n})`;
    used.add(name.toLowerCase());
    p.name = name;
  }
  const parsed = parseClaims(claimsText);
  issues.push(...parsed.issues);
  const claims = [];
  for (const c of parsed.claims) {
    const when = keyWords(c.when);
    const steps = c.steps.map((s) => ({ text: s, w: keyWords(s) })).filter((s) => { if (!s.w.length) { issues.push(`A Needs line under "${c.when}" has no usable words, so it was ignored.`); return false; } return true; });
    if (!when.length) { issues.push('A When line has no usable words, so its claim was ignored.'); continue; }
    if (!steps.length) { issues.push(`"${c.when}" has no Needs line, so there is nothing to check.`); continue; }
    claims.push({ when: c.when, w: when, steps });
  }
  if (!pages.length) return { state: 'no-pages', issues };
  if (!claims.length) return { state: 'no-claims', issues };

  for (const p of pages) p.lines = linesOf(p.text);
  const keys = new Map(); // page link key -> page
  for (const p of pages) { if (!keys.has(slug(p.name))) keys.set(slug(p.name), p); } // names that slug alike: a link finds the first
  const direct = (p, step) => p.lines.some((l) => covers(l.w, step.w));
  const linkedPages = (p) => {
    const out = [];
    for (const l of p.lines) for (const t of l.links) { const q = keys.get(targetKey(t)); if (q && q !== p && !out.includes(q)) out.push(q); }
    return out;
  };

  const out = [];
  let gaps = 0;
  let making = 0;
  const gapPages = new Set();
  for (const c of claims) {
    const makers = pages.filter((p) => p.lines.some((l) => covers(l.w, c.w)));
    const rows = makers.map((p) => {
      const linked = linkedPages(p);
      const steps = c.steps.map((s) => {
        if (direct(p, s)) return { step: s.text, state: 'here' };
        const via = linked.find((q) => direct(q, s));
        return via ? { step: s.text, state: 'link', via: via.name } : { step: s.text, state: 'missing' };
      });
      const missing = steps.filter((s) => s.state === 'missing').length;
      gaps += missing; making += 1;
      if (missing) gapPages.add(p.name);
      return { page: p.name, steps, missing };
    }).sort((a, b) => b.missing - a.missing || a.page.localeCompare(b.page));
    out.push({ when: c.when, steps: c.steps.map((s) => s.text), pages: rows });
  }
  const counts = { pages: pages.length, claims: claims.length, making, gaps, gapPages: gapPages.size, unmade: out.filter((c) => !c.pages.length).length };
  const r = { state: 'ready', claims: out, counts, issues };
  r.markdown = markdown(r);
  return r;
}

function markdown(r) {
  const k = r.counts;
  const md = ['# Omitted Steps', '', `${k.pages} pages · ${k.claims} ${k.claims === 1 ? 'claim' : 'claims'} · ${k.gaps} ${k.gaps === 1 ? 'step' : 'steps'} left out on ${k.gapPages} ${k.gapPages === 1 ? 'page' : 'pages'}`];
  if (r.issues.length) md.push('', ...r.issues.map((i) => `> ${i}`));
  for (const c of r.claims) {
    md.push('', `## When ${c.when}`, `Needs: ${c.steps.join('; ')}`);
    if (!c.pages.length) md.push('', 'No page makes this claim.');
    for (const p of c.pages) {
      md.push('', `### ${p.page}`);
      for (const s of p.steps) md.push(`- ${s.state === 'missing' ? 'Missing' : s.state === 'link' ? `Covered by a link to ${s.via}` : 'Covered'}: ${s.step}`);
    }
  }
  return md.join('\n');
}

// Invented pages and claims. Each set is one made-up product, Tasklane, and its docs.
const REPORT_CLAIM = 'When: a report can be scheduled\nNeeds: choose a recipient list\nNeeds: set the time zone';
export const EXAMPLES = [
  { label: 'A scheduled report with a step left out', claims: REPORT_CLAIM, pages: [
    { name: 'Reports guide', text: '# Reports\n\nA report can be scheduled to run every week.\n1. Choose a recipient list on the Schedule tab.\n2. Set the time zone so it arrives at the right hour.' },
    { name: 'Quick start', text: '# Quick start\n\nWith one click a report can be scheduled for Monday morning.\nChoose a recipient list first.' },
    { name: 'Release notes', text: 'This release means a report can be scheduled from the mobile app too.' },
  ] },
  { label: 'Every step covered, one by a link', claims: REPORT_CLAIM, pages: [
    { name: 'Reports guide', text: 'A report can be scheduled to run every week.\nChoose a recipient list on the Schedule tab.\nSet the time zone so it arrives at the right hour.' },
    { name: 'Quick start', text: 'A report can be scheduled for Monday morning.\nChoose a recipient list first.\nFor the time zone, see the [Reports guide](reports-guide.md).' },
  ] },
  { label: 'No page makes the claim', claims: REPORT_CLAIM, pages: [
    { name: 'Billing', text: 'Invoices are issued on the first day of each month.' },
    { name: 'Export', text: 'Exports are limited to 10,000 rows at a time.' },
  ] },
];
