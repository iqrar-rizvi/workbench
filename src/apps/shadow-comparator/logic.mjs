// Compares the results of an old and a new version of a service that ran side by side on the same requests (shadow mode),
// and reports only the requests where they differ, grouped by the kind of difference: a changed result, a number that moved,
// a formatting-only difference, a request the new version never answered, and a request only the new version saw.
// Read-only and deterministic. Every example is mock data for a mock quote service.

export const META = {
  slug: 'shadow-mode-comparator',
  title: 'Shadow-Mode Comparator',
  sub: 'Run a new version beside the old one and see only where they differ.',
  intro: 'Paste or load what the old and the new version answered for the same requests, one request on each line, and see the requests that differ, grouped by the kind of difference, with the most common changes counted.',
  how: 'Requests are matched by their id, so the order of the lines does not matter. Results that are the same are counted and then left out, so a long run shows only what needs a person. It compares what was pasted and does not say which version is right.',
  source: { label: 'Repeated Claim Finder', href: 'https://iqrar-rizvi.github.io/apps/claim-finder/' },
};

export const LIMITS = { requests: 5000, shown: 100, cell: 120, bytes: 2_000_000 };
export const DEFAULT_TOLERANCE = '0';

// The kinds, worst first. A changed result matters most; a formatting-only difference matters least.
export const KINDS = [
  ['changed', 'Changed result', 'Both answered, with different results'],
  ['number', 'Number moved', 'Both gave a number, and it moved by more than the tolerance'],
  ['missing', 'Missing from the new version', 'The old version answered, the new one did not'],
  ['extra', 'Only in the new version', 'The new version answered a request the old one never saw'],
  ['format', 'Formatting only', 'The same words, apart from capitals, spaces or punctuation at the ends'],
];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = LIMITS.cell) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
// A number is digits with an optional decimal part; a comma counts only as a thousands separator (1,200.50), so 12,50 is text, not 1250.
const asNumber = (t) => { const x = clean(t).replace(/^[$\u20ac\u00a3]/, ''); return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(x) ? Number(x.replace(/,/g, '')) : null; };
// Ignores capitals, spaces and punctuation at the ends only. Letters of any script count, so two different results in Japanese or Russian are never equal.
const loose = (t) => clean(t).toLowerCase().replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, '');

// One request on each line: "request id | result". A tab works, and so does a comma when there is no bar.
// A first line that starts with Request is a heading and is skipped. A line with no id or no result is named and skipped.
export function parseResults(text) {
  const map = new Map(), order = [], skipped = [], repeats = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) return;
    const at = line.includes('|') ? line.indexOf('|') : line.includes('\t') ? line.indexOf('\t') : line.indexOf(',');
    if (at < 0) { skipped.push(i + 1); return; }
    const id = clean(line.slice(0, at)), result = clean(line.slice(at + 1));
    if (/^(request|id|req)/i.test(id) && /^(result|answer|response|output)/i.test(result) && !order.length && !skipped.length) return;
    if (!id || !result) { skipped.push(i + 1); return; }
    if (map.has(id)) { repeats.push(id); return; }
    map.set(id, { id: cut(id, 60), result, line: i + 1 });
    order.push(id);
  });
  return { map, order, skipped, repeats };
}

export function parseTolerance(text) {
  const t = clean(text).replace(/%$/, '');
  if (t === '') return { value: 0, bad: false };
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  return Number.isFinite(n) ? { value: Math.min(n, 1000), bad: false } : { value: 0, bad: true };
}

export function classify(oldResult, newResult, tolerance = 0) {
  if (oldResult === newResult) return { kind: 'same' };
  const a = asNumber(oldResult), b = asNumber(newResult);
  if (a !== null && b !== null) {
    const move = b - a;
    const within = a === 0 ? move === 0 : Math.abs(move) <= (Math.abs(a) * tolerance) / 100 + 1e-9;
    if (move === 0 || within) return { kind: 'same', tolerated: move !== 0 };
    const percent = a === 0 ? null : (move / Math.abs(a)) * 100;
    return { kind: 'number', note: `${signed(move)}${percent === null ? '' : ` (${signed(percent, 1)}%)`}` };
  }
  if (loose(oldResult) === loose(newResult) && loose(oldResult) !== '') return { kind: 'format' };
  return { kind: 'changed' };
}
const signed = (x, d = 2) => `${x > 0 ? '+' : x < 0 ? '\u2212' : ''}${Number(Math.abs(x).toFixed(d))}`;

const noted = (name, skipped, repeats, issues) => {
  if (skipped.length) issues.push(`${name}: ${skipped.length === 1 ? 'line' : 'lines'} ${skipped.slice(0, 10).join(', ')} ${skipped.length === 1 ? 'was' : 'were'} skipped: write each as request id | result.`);
  if (repeats.length) issues.push(`${name}: the request ${[...new Set(repeats)].slice(0, 5).join(', ')} appears more than once; only the first line of each was used.`);
};

export function compare(oldText, newText, toleranceText = DEFAULT_TOLERANCE, limits = LIMITS) {
  const issues = [];
  const o = parseResults(oldText), n = parseResults(newText);
  noted('Old version', o.skipped, o.repeats, issues);
  noted('New version', n.skipped, n.repeats, issues);
  const tol = parseTolerance(toleranceText);
  if (tol.bad) issues.push('The tolerance must be a plain number such as 0 or 1.5 (a percent), so 0 was used.');
  const empty = { state: 'empty', issues, groups: [], counts: { compared: 0, same: 0, different: 0, missing: 0, extra: 0 }, markdown: '' };
  if (!o.order.length || !n.order.length) {
    if (o.order.length || n.order.length) issues.push(`Paste results for both versions. ${o.order.length ? 'The new version' : 'The old version'} has none.`);
    return empty;
  }
  let oldIds = o.order, newIds = n.order;
  if (oldIds.length > limits.requests) { issues.push(`Only the first ${limits.requests} requests of the old version were used.`); oldIds = oldIds.slice(0, limits.requests); }
  if (newIds.length > limits.requests) { issues.push(`Only the first ${limits.requests} requests of the new version were used.`); newIds = newIds.slice(0, limits.requests); }
  // Requests are matched against the whole other list, so a list cut at the limit never turns an answered request into a missing one.
  const inNew = new Set(n.order), inOld = new Set(o.order);
  const found = Object.fromEntries(KINDS.map(([k]) => [k, []]));
  let same = 0, tolerated = 0, compared = 0;
  for (const id of oldIds) {
    const a = o.map.get(id);
    if (!inNew.has(id)) { found.missing.push({ id: a.id, old: cut(a.result), next: '', note: '' }); continue; }
    const b = n.map.get(id);
    compared++;
    const c = classify(a.result, b.result, tol.value);
    if (c.kind === 'same') { same++; if (c.tolerated) tolerated++; continue; }
    found[c.kind].push({ id: a.id, old: cut(a.result), next: cut(b.result), note: c.note || '' });
  }
  for (const id of newIds) if (!inOld.has(id)) { const b = n.map.get(id); found.extra.push({ id: b.id, old: '', next: cut(b.result), note: '' }); }
  const byId = (x, y) => x.id.localeCompare(y.id, 'en', { numeric: true });
  const groups = KINDS.map(([id, label, what]) => {
    const items = found[id].sort(byId);
    let patterns = [];
    if (id === 'changed' || id === 'format') {
      const tally = new Map();
      for (const it of items) { const k = `${it.old} \u2192 ${it.next}`; tally.set(k, (tally.get(k) || 0) + 1); }
      patterns = [...tally].map(([text, count]) => ({ text, count })).filter((p) => p.count > 1).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text)).slice(0, 5);
    }
    return { id, label, what, count: items.length, items: items.slice(0, limits.shown), hidden: Math.max(0, items.length - limits.shown), patterns };
  }).filter((g) => g.count);
  const different = found.changed.length + found.number.length + found.format.length;
  const counts = { compared, same, different, missing: found.missing.length, extra: found.extra.length, tolerated, rate: compared ? same / compared : 0 };
  return { state: 'ready', issues, groups, counts, tolerance: tol.value, markdown: toMarkdown(groups, counts, tol.value) };
}

export const ratePercent = (r) => `${Math.round(r * 100)}%`;

function toMarkdown(groups, counts, tol) {
  const out = ['# Shadow-Mode Comparator', '', `${counts.compared} ${counts.compared === 1 ? 'request was' : 'requests were'} answered by both versions: ${counts.same} matched (${ratePercent(counts.rate)}), ${counts.different} differ. ${counts.missing} missing from the new version, ${counts.extra} only in the new version.${tol ? ` Numbers within ${tol}% count as matching (${counts.tolerated} did).` : ''}`, ''];
  if (!groups.length) out.push('No differences: the two versions agree on every request.');
  for (const g of groups) {
    out.push(`## ${g.label} (${g.count})`, '');
    for (const p of g.patterns) out.push(`- ${p.count} times: ${p.text}`);
    if (g.patterns.length) out.push('');
    for (const it of g.items.slice(0, 50)) out.push(`- ${it.id}: ${g.id === 'missing' ? `old gave ${it.old}` : g.id === 'extra' ? `new gave ${it.next}` : `${it.old} \u2192 ${it.next}${it.note ? ` ${it.note}` : ''}`}`);
    if (g.items.length > 50 || g.hidden) out.push(`- and ${g.count - Math.min(50, g.items.length)} more`);
    out.push('');
  }
  return out.join('\n').trim();
}

// Mock requests to a mock shipping and approval quote service. The three examples cover a mix, a run that agrees, and one that mostly does not.
const HEAD = 'Request | Result';
export const EXAMPLES = [
  { name: 'Mixed', old: `${HEAD}
Q-1001 | 12.50
Q-1002 | 8.00
Q-1003 | approved
Q-1004 | declined
Q-1005 | Standard
Q-1006 | 15.00
Q-1007 | approved
Q-1008 | 20.00
Q-1009 | declined
Q-1010 | approved`, next: `${HEAD}
Q-1001 | 12.50
Q-1002 | 8.40
Q-1003 | declined
Q-1004 | declined
Q-1005 | standard
Q-1006 | 15.00
Q-1007 | approved
Q-1009 | declined
Q-1010 | declined
Q-1011 | approved
Q-1012 | 9.99` },
  { name: 'Agree', old: `${HEAD}
Q-2001 | approved
Q-2002 | 11.00
Q-2003 | declined
Q-2004 | Express
Q-2005 | 6.25
Q-2006 | approved`, next: `${HEAD}
Q-2006 | approved
Q-2005 | 6.25
Q-2004 | Express
Q-2003 | declined
Q-2002 | 11.00
Q-2001 | approved` },
  { name: 'Mostly different', old: `${HEAD}
Q-3001 | approved
Q-3002 | approved
Q-3003 | approved
Q-3004 | 14.00
Q-3005 | declined
Q-3006 | Standard`, next: `${HEAD}
Q-3001 | declined
Q-3002 | declined
Q-3003 | declined
Q-3004 | 16.80
Q-3005 | declined
Q-3007 | approved` },
];
