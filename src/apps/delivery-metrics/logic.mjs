// Four plain delivery numbers for finished changes, side by side for the ones that used AI help and the ones that did not:
// how many, the middle days to merge, review rounds and lines changed, and the share fixed within 7 days. Plain rules, no
// guessing: the same table always gives the same numbers. The page never says AI is the cause. Every example is invented.

export const META = {
  slug: 'delivery-metrics',
  title: 'AI Delivery Metrics',
  sub: 'Four plain numbers for changes with and without AI help.',
  intro: 'Paste a table of finished changes and see four delivery numbers side by side for the changes that used AI help and the ones that did not.',
  how: 'Each row is one change. The middle (median) is used for days to merge, review rounds and lines changed, and the share of changes fixed within 7 days is counted. A group with fewer than 5 changes is shown but not compared. Nothing is sent anywhere.',
  source: { label: 'Release Gate', href: 'https://iqrar-rizvi.github.io/apps/release-gate/' },
};

export const LIMITS = { rows: 500, minGroup: 5, same: 0.1 };

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const YES = new Set(['yes', 'y', 'true', '1']);
const NO = new Set(['no', 'n', 'false', '0']);
const flag = (v) => { const t = clean(v).toLowerCase(); return YES.has(t) ? true : NO.has(t) ? false : null; };
const num = (v) => { const t = clean(v); return t !== '' && /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// A header is matched by its words: "AI-assisted?", "Days to merge", "Review rounds", "Lines changed", "Fixed within 7 days".
// The most particular words are claimed first, so "Fixed within 7 days" is never taken as the days to merge. A column is used once.
const COLUMNS = [
  ['fixed', /\bfixed\b/i, false], ['rounds', /\b(review|rounds?)\b/i, false], ['lines', /\blines?\b/i, false],
  ['ai', /\bai\b/i, true], ['days', /\b(days|merged?)\b/i, true],
];
export const METRICS = [
  { key: 'days', label: 'Days to Merge', unit: 'days' },
  { key: 'rounds', label: 'Review Rounds', unit: 'rounds' },
  { key: 'lines', label: 'Lines Changed', unit: 'lines' },
  { key: 'fixed', label: 'Fixed Within 7 Days', unit: '%' },
];

export function parseTable(text) {
  const t = (typeof text === 'string' ? text : '').replace(/^\uFEFF/, '').replaceAll('\r\n', '\n').split('\n').filter((l) => l.trim());
  if (!t.length) return { header: [], rows: [] };
  const sep = t[0].includes('\t') ? '\t' : ',';
  const cut = (l) => l.split(sep).map((c) => clean(c).replace(/^"(.*)"$/, '$1'));
  return { header: cut(t[0]), rows: t.slice(1).map(cut) };
}

const fmt = (m, v) => (v === null ? 'none' : m.key === 'fixed' ? `${Math.round(v * 100)}%` : Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10));
// Lower, Higher or About the same (within 10%, or both zero).
function wordFor(a, b) {
  if (a === null || b === null) return '';
  if (a === b) return 'About the same';
  const base = Math.max(Math.abs(a), Math.abs(b));
  if (Math.abs(a - b) / base <= LIMITS.same) return 'About the same';
  return a < b ? 'Lower' : 'Higher';
}

export function measure(text) {
  const { header, rows } = parseTable(text);
  const issues = [];
  if (!header.length) return { state: 'empty', issues };
  const at = {};
  for (const [key, re] of COLUMNS) { const i = header.findIndex((h, j) => re.test(h) && !Object.values(at).includes(j)); if (i >= 0) at[key] = i; }
  const missing = COLUMNS.filter(([k, , need]) => need && at[k] === undefined).map(([k]) => (k === 'ai' ? 'AI-assisted' : 'days to merge'));
  if (missing.length) return { state: 'no-columns', issues: [`The header needs a column for ${missing.join(' and ')}.`], header };
  for (const [k, , need] of COLUMNS) if (!need && at[k] === undefined) issues.push(`There is no ${k === 'rounds' ? 'review rounds' : k === 'lines' ? 'lines changed' : 'fixed within 7 days'} column, so that number is not shown.`);
  let src = rows;
  if (src.length > LIMITS.rows) { issues.push(`Only the first ${LIMITS.rows} rows were read.`); src = src.slice(0, LIMITS.rows); }
  const groups = { ai: [], other: [] };
  const unreadable = { rounds: 0, lines: 0, fixed: 0 };
  let ignored = 0;
  for (const r of src) {
    const ai = flag(r[at.ai]);
    const days = num(r[at.days]);
    if (ai === null || days === null) { ignored += 1; continue; }
    const row = { days, rounds: at.rounds === undefined ? null : num(r[at.rounds]), lines: at.lines === undefined ? null : num(r[at.lines]), fixed: at.fixed === undefined ? null : flag(r[at.fixed]) };
    for (const [k, raw] of [['rounds', r[at.rounds]], ['lines', r[at.lines]], ['fixed', r[at.fixed]]]) if (at[k] !== undefined && row[k] === null && clean(raw) !== '') unreadable[k] += 1;
    groups[ai ? 'ai' : 'other'].push(row);
  }
  if (ignored) issues.push(`${ignored} ${ignored === 1 ? 'row was' : 'rows were'} ignored: AI-assisted must be yes or no, and days to merge a number.`);
  const total = groups.ai.length + groups.other.length;
  if (!total) return { state: 'no-rows', issues };
  for (const [k, n] of Object.entries(unreadable)) if (n) issues.push(`${n} ${k === 'rounds' ? 'review rounds' : k === 'lines' ? 'lines changed' : 'fixed within 7 days'} ${n === 1 ? 'cell was' : 'cells were'} not readable (a plain number${k === 'fixed' ? ', or yes or no' : ''} is needed), so ${n === 1 ? 'it is' : 'they are'} left out of that number.`);
  // The value of a number, and how many rows it rests on.
  const stat = (g, m) => {
    if (m.key === 'fixed') { const known = g.filter((r) => r.fixed !== null); return { v: known.length ? known.filter((r) => r.fixed).length / known.length : null, n: known.length }; }
    const vals = g.map((r) => r[m.key]).filter((v) => v !== null);
    return { v: median(vals), n: vals.length };
  };
  const comparable = groups.ai.length >= LIMITS.minGroup && groups.other.length >= LIMITS.minGroup;
  const shown = METRICS.filter((m) => m.key === 'days' || at[m.key] !== undefined);
  const metrics = shown.map((m) => {
    const A = stat(groups.ai, m); const O = stat(groups.other, m);
    // A number is compared only when each group has enough rows that actually have it.
    const enough = comparable && A.n >= LIMITS.minGroup && O.n >= LIMITS.minGroup;
    return { ...m, ai: A.v, other: O.v, aiN: A.n, otherN: O.n, aiText: fmt(m, A.v), otherText: fmt(m, O.v), word: enough ? wordFor(A.v, O.v) : '' };
  });
  const small = [];
  if (groups.ai.length < LIMITS.minGroup) small.push(`AI-assisted (${groups.ai.length})`);
  if (groups.other.length < LIMITS.minGroup) small.push(`Not AI-assisted (${groups.other.length})`);
  if (small.length) issues.push(`Fewer than ${LIMITS.minGroup} changes in ${small.join(' and ')}, so the groups are shown but not compared.`);
  const r = { state: 'ready', counts: { ai: groups.ai.length, other: groups.other.length, ignored }, comparable, metrics, issues };
  r.markdown = markdown(r);
  return r;
}

function markdown(r) {
  const md = ['# AI Delivery Metrics', '', `${r.counts.ai} AI-assisted · ${r.counts.other} not AI-assisted${r.counts.ignored ? ` · ${r.counts.ignored} rows ignored` : ''}`, '', '| Number | AI-assisted | Not AI-assisted | Compared |', '|---|---:|---:|---|'];
  for (const m of r.metrics) md.push(`| ${m.label} | ${m.aiText} | ${m.otherText} | ${m.word || 'Not compared'} |`);
  md.push('', 'These numbers describe the changes pasted here. They do not show why the groups differ.');
  if (r.issues.length) md.push('', ...r.issues.map((i) => `> ${i}`));
  return md.join('\n');
}

const HEAD = 'Change,AI-assisted,Days to merge,Review rounds,Lines changed,Fixed within 7 days';
const rowsOf = (list) => list.map((r, i) => `C-${100 + i},${r.join(',')}`).join('\n');
export const EXAMPLES = [
  { label: 'AI-assisted changes: slower to merge, fixed less often', table: `${HEAD}\n${rowsOf([
    ['yes', 4, 3, 220, 'no'], ['yes', 5, 2, 180, 'no'], ['yes', 3, 3, 340, 'yes'], ['yes', 6, 4, 150, 'no'], ['yes', 4, 2, 90, 'no'], ['yes', 5, 3, 260, 'no'],
    ['no', 2, 1, 140, 'no'], ['no', 3, 2, 200, 'yes'], ['no', 1, 1, 60, 'no'], ['no', 2, 1, 110, 'yes'], ['no', 3, 2, 300, 'no'], ['no', 2, 1, 80, 'no'],
  ])}` },
  { label: 'About the same', table: `${HEAD}\n${rowsOf([
    ['yes', 2, 1, 100, 'no'], ['yes', 3, 2, 120, 'no'], ['yes', 2, 1, 140, 'yes'], ['yes', 3, 2, 90, 'no'], ['yes', 2, 1, 160, 'no'],
    ['no', 2, 1, 110, 'no'], ['no', 3, 2, 130, 'no'], ['no', 2, 1, 150, 'yes'], ['no', 3, 2, 95, 'no'], ['no', 2, 1, 170, 'no'],
  ])}` },
  { label: 'Too few AI-assisted changes to compare', table: `${HEAD}\n${rowsOf([
    ['yes', 4, 2, 120, 'no'], ['yes', 3, 1, 80, 'no'],
    ['no', 2, 1, 100, 'no'], ['no', 3, 2, 140, 'yes'], ['no', 2, 1, 90, 'no'], ['no', 4, 2, 160, 'no'], ['no', 3, 1, 70, 'no'], ['no', 2, 1, 120, 'no'],
  ])}` },
];
