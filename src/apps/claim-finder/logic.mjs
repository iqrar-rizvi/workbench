// Finds the same claim repeated on several docs pages, and the copies that drifted: a page that says the same thing but
// adds a condition the others leave out ("Reset links stop working after 24 hours." against "Reset links stop working.").
// Plain rules, read-only: the same pages always give the same findings. Every example is invented.
// The same algorithm is in success-enablement-playbook/scripts/repeated-claims.js; both run the same saved cases.

export const META = {
  slug: 'claim-finder',
  title: 'Repeated Claim Finder',
  sub: 'Find the claims your docs repeat, and the copies that drifted.',
  intro: 'Paste several docs pages and find the sentences that appear on more than one page, and the copies where one page adds a condition the others leave out.',
  how: 'Each page is split into sentences. Two sentences are the same claim when their words match after capitals, punctuation and spacing are ignored. A longer copy that contains a shorter claim plus a condition word (if, unless, only, after, when, within and similar) is a drifted copy. Nothing is sent anywhere.',
  source: { label: 'Success Enablement Playbook', href: 'https://iqrar-rizvi.github.io/enablement/playbook/' },
};

export const LIMITS = { pages: 30, chars: 60000, sentences: 800, minWords: 4, maxAdded: 8 };

// Words that put a limit or a requirement on a claim. A copy that adds one of these has changed what the claim promises.
export const CONDITION_WORDS = ['if', 'unless', 'only', 'after', 'before', 'when', 'once', 'until', 'within', 'except', 'provided', 'while', 'never', 'always', 'at least', 'at most', 'no more than', 'no longer'];

const MARKS = /[*_`~]/g;
const ABBREVIATION = /\b(e\.g|i\.e|dr|mr|mrs|approx)\./gi;
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// Words of a sentence, for comparing: lower case, no Markdown, no punctuation. A letter or digit in any language is a word character.
export function words(sentence) {
  return clean(sentence).toLowerCase().replace(MARKS, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// A page as sentences. Front matter, headings, code fences and table rules are skipped; list marks come off; a table row
// is read cell by cell; a link keeps its text.
export function sentencesOf(text) {
  let t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  t = t.replace(/^---\n[\s\S]*?\n---\n/, '');
  const out = [];
  let fence = false;
  for (const raw of t.split('\n')) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence || !line || /^#{1,6}(\s|$)/.test(line) || /^\|?[\s:|-]+\|?$/.test(line) || /^(-{3,}|={3,}|\*{3,})$/.test(line)) continue;
    let body = line.replace(/^(>\s*)+/, '').replace(/^([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, '');
    body = body.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, ' ');
    // A table row is its cells, each read on its own.
    const parts = body.startsWith('|') ? body.split('|') : [body];
    // A full stop after an abbreviation (e.g. i.e. etc. vs. Dr.) is not the end of a sentence.
    for (const part of parts) for (const s of part.replace(ABBREVIATION, '$1\u0001').split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}"'(\[])/u)) {
      const c = clean(s.replaceAll('\u0001', '.'));
      if (words(c).length >= LIMITS.minWords) out.push(c);
    }
  }
  return out;
}

// Are all the words of `a` in `b`, in the same order? Returns the words of `b` that `a` does not have, or null.
function extraWords(a, b) {
  const added = [];
  let i = 0;
  for (const w of b) {
    if (i < a.length && w === a[i]) i += 1; else added.push(w);
  }
  return i === a.length ? added : null;
}
const hasCondition = (added) => {
  const phrase = ` ${added.join(' ')} `;
  return CONDITION_WORDS.some((c) => phrase.includes(` ${c} `));
};

// One box holds every page. A line like === Sign-in guide === starts a page; text before the first such line is Page 1.
export function splitPages(text) {
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const pages = [];
  let cur = null;
  for (const line of t.split('\n')) {
    const m = line.match(/^={3,}\s*(\S.*?)\s*={3,}\s*$/); // a name between the marks; a bare ====== underline is not a page
    if (m) { cur = { name: m[1], lines: [] }; pages.push(cur); continue; }
    if (!cur) { cur = { name: '', lines: [] }; pages.push(cur); }
    cur.lines.push(line);
  }
  return pages.map((p) => ({ name: p.name, text: p.lines.join('\n') }));
}
export const toText = (pages) => pages.map((p) => `=== ${p.name} ===\n${p.text}`).join('\n\n');

export function find(pagesIn) {
  const src = Array.isArray(pagesIn) ? pagesIn : [];
  const issues = [];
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
  const seenNames = new Map();
  for (const p of pages) { // two pages with one name stay apart
    const k = p.name.toLowerCase();
    const n = (seenNames.get(k) ?? 0) + 1;
    seenNames.set(k, n);
    if (n > 1) p.name = `${p.name} (${n})`;
  }
  if (pages.length < 2) return { state: pages.length ? 'one-page' : 'empty', issues };

  // Every sentence once per page: the same sentence twice on one page is one claim on that page.
  let all = [];
  for (const p of pages) {
    const seen = new Set();
    for (const s of sentencesOf(p.text)) {
      const w = words(s);
      const key = w.join(' ');
      if (seen.has(key)) continue;
      seen.add(key);
      all.push({ page: p.name, text: s, w, key });
    }
  }
  if (all.length > LIMITS.sentences) { issues.push(`Only the first ${LIMITS.sentences} sentences were compared.`); all = all.slice(0, LIMITS.sentences); }

  // Exact claims: the same words on two or more pages.
  const groups = new Map();
  for (const s of all) { if (!groups.has(s.key)) groups.set(s.key, []); groups.get(s.key).push(s); }
  const claims = [];
  const used = new Set();
  for (const [key, list] of groups) {
    if (new Set(list.map((s) => s.page)).size < 2) continue;
    claims.push({ key, text: list[0].text, pages: list.map((s) => s.page), variants: [], w: list[0].w });
    used.add(key);
  }
  // Drifted copies: another page says the same claim and adds a condition. The shorter text is the base claim.
  const bases = new Map(); // base key -> claim (exact or one-page)
  for (const c of claims) bases.set(c.key, c);
  const drift = [];
  for (const a of all) {
    for (const b of all) {
      if (a.page === b.page || a.key === b.key || a.w.length >= b.w.length) continue;
      if (b.w.length - a.w.length > LIMITS.maxAdded) continue;
      const added = extraWords(a.w, b.w);
      if (!added || !hasCondition(added)) continue;
      drift.push({ base: a, copy: b, added: added.join(' ') });
    }
  }
  for (const d of drift) {
    let c = bases.get(d.base.key);
    if (!c) { c = { key: d.base.key, text: d.base.text, pages: groups.get(d.base.key).map((s) => s.page), variants: [], w: d.base.w }; bases.set(c.key, c); claims.push(c); }
    if (!c.variants.some((v) => v.page === d.copy.page && v.key === d.copy.key)) c.variants.push({ page: d.copy.page, text: d.copy.text, key: d.copy.key, added: d.added });
  }
  const out = claims
    .map((c) => ({ text: c.text, pages: [...new Set(c.pages)], variants: c.variants.map(({ page, text, added }) => ({ page, text, added })), drifted: c.variants.length > 0 }))
    .sort((x, y) => Number(y.drifted) - Number(x.drifted) || y.pages.length - x.pages.length || x.text.localeCompare(y.text));
  const counts = { pages: pages.length, sentences: all.length, repeated: out.filter((c) => !c.drifted).length, drifted: out.filter((c) => c.drifted).length };
  const r = { state: 'ready', claims: out, counts, issues, pageNames: pages.map((p) => p.name) };
  r.markdown = markdown(r);
  return r;
}

function markdown(r) {
  const md = ['# Repeated Claims', '', `${r.counts.pages} pages · ${r.counts.sentences} sentences · ${r.counts.drifted} drifted · ${r.counts.repeated} repeated word for word`];
  if (r.issues.length) md.push('', ...r.issues.map((i) => `> ${i}`));
  const drifted = r.claims.filter((c) => c.drifted);
  if (drifted.length) {
    md.push('', '## Drifted Copies', 'One page adds a condition that the claim elsewhere leaves out.');
    for (const c of drifted) {
      md.push('', `### ${c.text}`, `- Said plainly on: ${c.pages.join(', ') || 'no page (only the longer copy exists)'}`);
      for (const v of c.variants) md.push(`- ${v.page} adds "${v.added}": ${v.text}`);
    }
  }
  const same = r.claims.filter((c) => !c.drifted);
  if (same.length) {
    md.push('', '## Repeated Word for Word');
    for (const c of same) md.push(`- ${c.text} (${c.pages.join(', ')})`);
  }
  if (!r.claims.length) md.push('', 'No sentence is repeated across these pages.');
  return md.join('\n');
}

// Invented pages. Each set is one made-up product, Tasklane, and its docs.
export const EXAMPLES = [
  { label: 'A reset time that drifted', pages: [
    { name: 'Sign-in guide', text: '# Sign in\n\nIf you forget your password, choose Forgot password on the sign-in page.\nReset links stop working after 24 hours.\nAfter five wrong attempts the account is locked for 15 minutes.' },
    { name: 'Account FAQ', text: '# Account FAQ\n\n- Reset links stop working.\n- After five wrong attempts the account is locked for 15 minutes.\n- Team accounts sign in through the company page.' },
    { name: 'Support macro', text: 'Hello, please use Forgot password with the address you signed up with.\nReset links stop working after 24 hours, so use the newest email.' },
  ] },
  { label: 'Copied word for word', pages: [
    { name: 'Onboarding', text: '## Week 1\n\n- Create a free test workspace and add three team members.\n- Set a reminder and change who a task is assigned to.' },
    { name: 'Training deck notes', text: 'Create a free test workspace and add three team members.\nSet a reminder and change who a task is assigned to.\nSaved filters are private to the person who creates them.' },
  ] },
  { label: 'Nothing repeated', pages: [
    { name: 'Billing', text: 'Invoices are issued on the first day of each month.' },
    { name: 'Export', text: 'Exports are limited to 10,000 rows at a time.' },
  ] },
];
