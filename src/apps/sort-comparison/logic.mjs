// Compares two sort orders of the same items, using clicks or ratings, and says whether the gap is bigger than noise.
// The test is the usual two-group one (a z-test): how far apart the two results are, measured in units of how much
// they would wobble by chance alone. It runs on the numbers you paste and never reads the clock or a random number, so
// the same numbers always give the same answer. Every example is mock data for a mock shop.

export const META = {
  slug: 'sort-option-comparison',
  title: 'Sort-Option Comparison',
  sub: 'Did one sort order really do better, or is the gap just noise?',
  intro: 'Paste how many people saw each sort order and how many clicked (or the ratings they gave) and see the two results side by side, the size of the gap, and a plain answer: bigger than noise, could be noise, or too little data.',
  how: 'It compares two groups who saw the same items in two orders. It says how surprising the gap would be if the two orders were really equal. It does not say why one order did better, and it cannot fix a test where the two groups were different kinds of people.',
  source: { label: 'AI Delivery Metrics', href: 'https://iqrar-rizvi.github.io/apps/delivery-metrics/' },
};

export const LIMITS = { lines: 2000, minShown: 100, minClicks: 10, minRatings: 30 };
export const MODES = [['clicks', 'Clicks (shown and clicked)'], ['ratings', 'Ratings (one number for each)']];
// 0.05 is the usual bar: a gap that would happen by chance less than 1 time in 20 if the orders were equal.
export const ALPHA = 0.05;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 60) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const num = (t) => { const x = clean(t).replace(/,/g, ''); return /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : null; };

// The normal curve. erfc is the Numerical Recipes version (relative error under 1.2e-7), plenty for a p-value shown to three places.
function erfc(x) {
  const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
  const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? r : 2 - r;
}
export const twoSidedP = (z) => (Number.isFinite(z) ? Math.min(1, erfc(Math.abs(z) / Math.SQRT2)) : 0);

export const pct = (x) => `${(x * 100).toFixed(1)}%`;
// Below 0.05 it rounds down, so a gap called bigger than noise never shows as 0.050.
export const pText = (p) => (p < 0.001 ? 'under 0.001' : p < ALPHA ? (Math.floor(p * 1000) / 1000).toFixed(3) : p.toFixed(3));

// Clicks: one line for each option (and day), "option | shown | clicked". Lines for the same option are added up.
export function parseClicks(text) {
  const groups = new Map(), skipped = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) return;
    const cells = (line.includes('|') ? line.split('|') : line.includes('\t') ? line.split('\t') : line.split(',')).map(clean);
    if (/^(option|sort|order)/i.test(cells[0]) && /^(shown|views|seen|impressions)/i.test(cells[1] || '')) return;
    const shown = num(cells[1]), clicked = num(cells[2]);
    if (!cells[0] || cells.length < 3 || shown === null || clicked === null || shown <= 0 || clicked < 0 || !Number.isInteger(shown) || !Number.isInteger(clicked) || clicked > shown) { skipped.push(i + 1); return; }
    const key = cells[0].toLowerCase();
    const g = groups.get(key) || { name: cut(cells[0]), shown: 0, clicked: 0 };
    g.shown += shown; g.clicked += clicked; groups.set(key, g);
  });
  return { groups: [...groups.values()], skipped };
}

// Ratings: one line for each rating, "option | rating". A rating is any number.
export function parseRatings(text) {
  const groups = new Map(), skipped = [];
  String(text ?? '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) return;
    const cells = (line.includes('|') ? line.split('|') : line.includes('\t') ? line.split('\t') : line.split(',')).map(clean);
    while (cells.length > 2 && cells[cells.length - 1] === '') cells.pop();
    if (/^(option|sort|order)/i.test(cells[0]) && /^(rating|score|stars)/i.test(cells[1] || '')) return;
    const v = num(cells[1]);
    // A line with a third cell is clicks (option | shown | clicked), not a rating.
    if (!cells[0] || cells.length !== 2 || v === null) { skipped.push(i + 1); return; }
    const key = cells[0].toLowerCase();
    const g = groups.get(key) || { name: cut(cells[0]), values: [] };
    g.values.push(v); groups.set(key, g);
  });
  return { groups: [...groups.values()], skipped };
}

// Clicks. B is the second option listed, A the first, so "B minus A" is what the second did beyond the first.
export function compareClicks(a, b) {
  const pa = a.clicked / a.shown, pb = b.clicked / b.shown, diff = pb - pa;
  const pool = (a.clicked + b.clicked) / (a.shown + b.shown);
  const se0 = Math.sqrt(pool * (1 - pool) * (1 / a.shown + 1 / b.shown));
  const z = se0 === 0 ? (diff === 0 ? 0 : Infinity * Math.sign(diff)) : diff / se0;
  const se = Math.sqrt((pa * (1 - pa)) / a.shown + (pb * (1 - pb)) / b.shown);
  const little = [a, b].some((g) => g.shown < LIMITS.minShown || g.clicked < LIMITS.minClicks || g.shown - g.clicked < LIMITS.minClicks);
  // How many people would each option need to show, for a gap this size to stand out? (80 in 100 chance to see it; the usual rule of thumb.)
  const need = diff === 0 ? null : Math.ceil(((1.959964 + 0.841621) ** 2 * (pa * (1 - pa) + pb * (1 - pb))) / (diff * diff));
  return { rateA: pa, rateB: pb, diff, low: diff - 1.959964 * se, high: diff + 1.959964 * se, z, p: twoSidedP(z), little, need };
}

// Ratings: the means, and a two-group z-test with each group's own spread (Welch's form; with 30 or more each the normal curve is a fair guide).
export function compareRatings(a, b) {
  const stat = (v) => { const n = v.length, mean = v.reduce((x, y) => x + y, 0) / n; const varc = n > 1 ? v.reduce((x, y) => x + (y - mean) ** 2, 0) / (n - 1) : 0; return { n, mean, varc }; };
  const sa = stat(a.values), sb = stat(b.values);
  const diff = sb.mean - sa.mean;
  const se = Math.sqrt(sa.varc / sa.n + sb.varc / sb.n);
  const z = se === 0 ? (diff === 0 ? 0 : Infinity * Math.sign(diff)) : diff / se;
  const little = sa.n < LIMITS.minRatings || sb.n < LIMITS.minRatings;
  return { meanA: sa.mean, meanB: sb.mean, nA: sa.n, nB: sb.n, diff, low: diff - 1.959964 * se, high: diff + 1.959964 * se, z, p: twoSidedP(z), little };
}

const fix = (x, d = 2) => (Math.abs(x) < 0.005 && d === 2 ? '0.00' : x.toFixed(d));
const signed = (x, f) => `${x > 0 ? '+' : x < 0 ? '\u2212' : ''}${f(Math.abs(x))}`;

export function compare(textIn, mode = 'clicks') {
  const issues = [];
  const ratings = mode === 'ratings';
  const parsed = ratings ? parseRatings(textIn) : parseClicks(textIn);
  if (parsed.skipped.length) issues.push(`${parsed.skipped.length === 1 ? 'Line' : 'Lines'} ${parsed.skipped.slice(0, 10).join(', ')} ${parsed.skipped.length === 1 ? 'was' : 'were'} skipped: ${ratings ? 'write each one as option | rating, with a number' : 'write each one as option | shown | clicked, with whole numbers and clicked no bigger than shown'}.`);
  const empty = { state: 'empty', issues, markdown: '' };
  if (parsed.groups.length === 0) return empty;
  if (parsed.groups.length === 1) { issues.push(`Only one sort order (${parsed.groups[0].name}) was found. Add lines for a second one to compare.`); return empty; }
  if (parsed.groups.length > 2) { issues.push(`${parsed.groups.length} sort orders were found (${parsed.groups.map((g) => g.name).slice(0, 5).join(', ')}). This page compares exactly two; remove the others, or compare them two at a time.`); return empty; }
  const [a, b] = parsed.groups;
  if (ratings && (a.values.length > LIMITS.lines || b.values.length > LIMITS.lines)) issues.push(`Only the first ${LIMITS.lines} ratings of each order were used.`);
  const ra = ratings ? { ...a, values: a.values.slice(0, LIMITS.lines) } : a, rb = ratings ? { ...b, values: b.values.slice(0, LIMITS.lines) } : b;
  const res = ratings ? compareRatings(ra, rb) : compareClicks(ra, rb);
  const verdict = res.little ? 'little' : res.p < ALPHA ? 'real' : 'noise';
  const higher = res.diff > 0 ? b.name : a.name;
  const lead = ratings
    ? `${a.name}: average ${fix(res.meanA)} from ${res.nA} ratings. ${b.name}: average ${fix(res.meanB)} from ${res.nB} ratings.`
    : `${a.name}: ${pct(res.rateA)} clicked (${ra.clicked} of ${ra.shown}). ${b.name}: ${pct(res.rateB)} clicked (${rb.clicked} of ${rb.shown}).`;
  const gap = ratings ? `${signed(res.diff, (x) => fix(x))} points for ${b.name} compared with ${a.name} (95% range ${signed(res.low, (x) => fix(x))} to ${signed(res.high, (x) => fix(x))})` : `${signed(res.diff * 100, (x) => x.toFixed(1))} percentage points for ${b.name} compared with ${a.name} (95% range ${signed(res.low * 100, (x) => x.toFixed(1))} to ${signed(res.high * 100, (x) => x.toFixed(1))})`;
  const minWhy = ratings ? `each order needs at least ${LIMITS.minRatings} ratings` : `each order needs at least ${LIMITS.minShown} views, ${LIMITS.minClicks} clicks and ${LIMITS.minClicks} views without a click`;
  let answer;
  if (verdict === 'little') answer = `Too little data to say: ${minWhy}, and one of them has less. The numbers above are what you pasted, but a gap this size could easily be chance.`;
  else if (verdict === 'real') answer = `Bigger than noise: ${higher} did better. If the two orders were really equal, a gap this big would show up by chance about ${res.p < 0.001 ? 'less than 1 time in 1,000' : `${Math.round(res.p * 1000)} ${Math.round(res.p * 1000) === 1 ? 'time' : 'times'} in 1,000`}.`;
  else answer = `Could be noise: the gap is smaller than the wobble you would expect by chance, so this does not show that ${res.diff === 0 ? 'either order' : higher} is better.`;
  const more = !ratings && verdict === 'noise' && res.need ? (res.need > 10_000_000 ? 'A gap this small would need more than 10 million views for each order to stand out.' : `To be fairly sure about a gap this size, each order would need about ${res.need.toLocaleString('en-US')} views.`) : '';
  const out = { state: 'ready', issues, mode, verdict, a: ratings ? { name: a.name, n: res.nA, value: res.meanA } : { name: a.name, n: ra.shown, clicked: ra.clicked, value: res.rateA }, b: ratings ? { name: b.name, n: res.nB, value: res.meanB } : { name: b.name, n: rb.shown, clicked: rb.clicked, value: res.rateB }, diff: res.diff, low: res.low, high: res.high, z: res.z, p: res.p, lead, gap, answer, more };
  out.markdown = ['# Sort-Option Comparison', '', `**${verdict === 'real' ? 'Bigger than noise' : verdict === 'noise' ? 'Could be noise' : 'Too little data'}**`, '', lead, '', `Gap: ${gap}.`, `Chance of a gap this big if the orders were equal: ${pText(res.p)} (z = ${Number.isFinite(res.z) ? res.z.toFixed(2) : 'very large'}).`, '', answer, ...(more ? ['', more] : [])].join('\n');
  return out;
}

// Mock numbers for a mock shop. The three examples cover a clear difference, a gap that could be noise, and ratings with too few answers.
export const EXAMPLES = [
  { name: 'Clear difference', mode: 'clicks', text: `Option | Shown | Clicked
Newest first | 2400 | 312
Most relevant first | 2400 | 384` },
  { name: 'Could be noise', mode: 'clicks', text: `Option | Shown | Clicked
Price low to high | 1800 | 198
Best sellers first | 1800 | 213` },
  { name: 'Too few ratings', mode: 'ratings', text: `Option | Rating
A to Z | 4
A to Z | 5
A to Z | 3
A to Z | 4
A to Z | 4
A to Z | 5
Top rated first | 5
Top rated first | 4
Top rated first | 5
Top rated first | 5
Top rated first | 4
Top rated first | 5` },
];
