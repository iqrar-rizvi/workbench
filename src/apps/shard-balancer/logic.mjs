// Splits a list of tests with known durations into N shards that finish at about the same time, and shows the saving
// against the usual split by test count. The method is "longest first": the longest test goes to the shard with the least
// time so far. It is a well-known rule of thumb, never worse than 4/3 of the best possible split, and the same list
// always gives the same shards. Every example is mock data.

export const META = {
  slug: 'duration-balanced-shards',
  title: 'Duration-Balanced Shards',
  sub: 'Split tests into shards that finish together, and see the time saved.',
  intro: 'Paste one test on each line with how long it takes, choose the number of shards, and see each shard\u2019s total time next to a plain split by test count, and how much wall-clock time the balanced split saves.',
  how: 'Longest first: each test, longest to shortest, goes to the shard with the least time so far. A run can never finish before its longest test, and the page says so when that is what limits it. Durations are the ones you paste, not measured here.',
  source: { label: 'Release Gate', href: 'https://iqrar-rizvi.github.io/apps/release-gate/' },
};

export const LIMITS = { tests: 1000, shards: 20, name: 160 };

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const UNIT = { ms: 1, s: 1000, sec: 1000, m: 60000, min: 60000, h: 3600000 };

// A duration is plain seconds (12.5), or numbers with units: 850ms, 12.5s, 2m, 1m 30s, 1m30s, 1h 2m. Returns milliseconds or null.
export function parseDuration(text) {
  const t = clean(text).toLowerCase();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t) * 1000);
  const re = /(\d+(?:\.\d+)?)\s*(ms|sec|min|s|m|h)(?![a-z])/g;
  let m, used = 0, total = 0;
  while ((m = re.exec(t))) { total += Number(m[1]) * UNIT[m[2]]; used += m[0].length; }
  if (!used || t.replace(re, '').replace(/\s+/g, '') !== '') return null;
  return Math.round(total);
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000, tenth = Math.round(s * 10) / 10;
  if (tenth < 60) return `${tenth} s`;
  const total = Math.round(s);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), sec = total % 60;
  if (h) return `${h} h ${m} min`;
  return sec ? `${m} min ${sec} s` : `${m} min`;
}

// One test on each line: "name | duration". A first line starting with Test is a heading and is skipped. Tabs work too.
export function parseTests(text) {
  const tests = [], skipped = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) return;
    const cut = line.includes('|') ? line.lastIndexOf('|') : line.lastIndexOf('\t');
    if (cut < 0) { skipped.push(i + 1); return; }
    const name = clean(line.slice(0, cut)), ms = parseDuration(line.slice(cut + 1));
    if (!name || ms === null) { if (!tests.length && /^test(\s+name)?$/i.test(name)) return; skipped.push(i + 1); return; }
    tests.push({ name: name.length > LIMITS.name ? `${name.slice(0, LIMITS.name - 1)}\u2026` : name, ms, line: i + 1 });
  });
  return { tests, skipped };
}

// Longest first. Ties break by name, then by position, and equal shards by the lowest number, so the answer never changes.
export function balance(tests, n) {
  const order = [...tests].sort((a, b) => b.ms - a.ms || a.name.localeCompare(b.name) || a.line - b.line);
  const shards = Array.from({ length: n }, (_, i) => ({ id: i + 1, ms: 0, tests: [] }));
  for (const t of order) {
    const to = shards.reduce((best, s) => (s.ms < best.ms ? s : best), shards[0]);
    to.tests.push(t); to.ms += t.ms;
  }
  return shards;
}

// The usual split: the tests in the order given, cut into N runs of about the same number of tests.
export function naive(tests, n) {
  const shards = Array.from({ length: n }, (_, i) => ({ id: i + 1, ms: 0, tests: [] }));
  const base = Math.floor(tests.length / n), extra = tests.length % n;
  let at = 0;
  shards.forEach((s, i) => {
    const size = base + (i < extra ? 1 : 0);
    s.tests = tests.slice(at, at + size); at += size;
    s.ms = s.tests.reduce((a, t) => a + t.ms, 0);
  });
  return shards;
}

const spread = (shards) => Math.max(...shards.map((s) => s.ms)) - Math.min(...shards.map((s) => s.ms));
const wall = (shards) => Math.max(...shards.map((s) => s.ms));

export function plan(input, count, limits = LIMITS) {
  const issues = [];
  const parsed = typeof input === 'string' ? parseTests(input) : { tests: Array.isArray(input) ? input : [], skipped: [] };
  let tests = parsed.tests;
  if (parsed.skipped.length) issues.push(`${parsed.skipped.length === 1 ? 'Line' : 'Lines'} ${parsed.skipped.slice(0, 10).join(', ')}${parsed.skipped.length > 10 ? ' and more' : ''} ${parsed.skipped.length === 1 ? 'was' : 'were'} skipped: write each as name | duration, such as Login works | 12.5s.`);
  let n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n < 1) n = 1;
  if (n > limits.shards) { issues.push(`Only up to ${limits.shards} shards are supported, so ${limits.shards} were used.`); n = limits.shards; }
  if (tests.length > limits.tests) { issues.push(`Only the first ${limits.tests} tests were used.`); tests = tests.slice(0, limits.tests); }
  if (!tests.length) return { state: 'empty', issues, n, markdown: '' };
  if (n > tests.length) { issues.push(`There are only ${tests.length} ${tests.length === 1 ? 'test' : 'tests'}, so ${tests.length} ${tests.length === 1 ? 'shard was' : 'shards were'} used.`); n = tests.length; }
  const total = tests.reduce((a, t) => a + t.ms, 0);
  const longest = tests.reduce((a, t) => (t.ms > a.ms ? t : a), tests[0]);
  const bal = balance(tests, n), nai = naive(tests, n);
  const best = Math.max(total / n, longest.ms);
  const r = {
    state: 'ready', issues, n, total, longest, tests: tests.length,
    balanced: { shards: bal, wall: wall(bal), spread: spread(bal) },
    naive: { shards: nai, wall: wall(nai), spread: spread(nai) },
    lowerBound: Math.round(best),
  };
  r.saved = r.naive.wall - r.balanced.wall;
  r.savedPct = r.naive.wall ? Math.round((r.saved / r.naive.wall) * 100) : 0;
  r.limitedBy = longest.ms >= total / n && n > 1 ? longest : null;
  r.verdict = r.saved > 0 ? 'faster' : r.saved === 0 ? 'same' : 'slower';
  r.markdown = toMarkdown(r);
  return r;
}

function toMarkdown(r) {
  const out = ['# Duration-Balanced Shards', '', `${r.tests} ${r.tests === 1 ? 'test' : 'tests'}, ${formatDuration(r.total)} in all, split into ${r.n} ${r.n === 1 ? 'shard' : 'shards'}.`, ''];
  out.push('| Split | Wall-clock time | Gap between slowest and fastest shard |', '|---|---|---|');
  out.push(`| By test count (the usual) | ${formatDuration(r.naive.wall)} | ${formatDuration(r.naive.spread)} |`);
  out.push(`| Balanced by time | ${formatDuration(r.balanced.wall)} | ${formatDuration(r.balanced.spread)} |`, '');
  out.push(r.saved > 0 ? `Saved ${formatDuration(r.saved)} of wall-clock time (${r.savedPct}%).` : r.saved === 0 ? 'The balanced split takes the same wall-clock time.' : `The balanced split is ${formatDuration(-r.saved)} slower than the split by count.`);
  if (r.limitedBy) out.push(`The longest test, ${r.limitedBy.name} (${formatDuration(r.limitedBy.ms)}), sets the floor: no split can finish sooner than that test.`);
  out.push('');
  for (const s of r.balanced.shards) {
    out.push(`## Shard ${s.id}: ${formatDuration(s.ms)} (${s.tests.length} ${s.tests.length === 1 ? 'test' : 'tests'})`, '');
    for (const t of s.tests) out.push(`- ${t.name}: ${formatDuration(t.ms)}`);
    out.push('');
  }
  return out.join('\n').trim();
}

// Mock suites. The first has a few slow tests at the end, which is where a split by count goes wrong.
const mk = (rows) => rows.map(([n, d]) => `${n} | ${d}`).join('\n');
export const EXAMPLES = [
  { name: 'Slow tests at the end', shards: 4, text: mk([
    ['Login with a valid account', '4.2s'], ['Login with a wrong password', '3.8s'], ['Password reset email', '6.5s'], ['Sign out clears the session', '2.1s'],
    ['Search finds a product', '5.0s'], ['Search with no results', '2.4s'], ['Filter by price', '3.3s'], ['Sort by name', '1.9s'],
    ['Add to cart', '4.6s'], ['Remove from cart', '3.1s'], ['Change quantity', '2.8s'], ['Apply a coupon', '5.4s'],
    ['Checkout with a card', '38s'], ['Checkout with a saved address', '31s'], ['Order history loads', '7.2s'], ['Download an invoice', '12s'],
    ['Full regression sweep', '1m 45s'], ['Export all orders', '1m 20s'], ['Import a product list', '58s'], ['Nightly report', '1m 5s'] ]) },
  { name: 'Already even', shards: 3, text: mk([
    ['Home page loads', '10s'], ['About page loads', '10s'], ['Contact form sends', '10s'],
    ['Pricing page loads', '10s'], ['FAQ opens', '10s'], ['Help centre search', '10s'] ]) },
  { name: 'One huge test', shards: 4, text: mk([
    ['Smoke: home', '8s'], ['Smoke: login', '9s'], ['Smoke: search', '7s'], ['Smoke: cart', '11s'], ['Smoke: checkout', '14s'],
    ['Full migration rehearsal', '9m'], ['Report spot check', '12s'], ['Profile update', '6s'] ]) },
];
