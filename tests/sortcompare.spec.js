import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { twoSidedP, parseClicks, parseRatings, compareClicks, compareRatings, compare, pct, pText, ALPHA, LIMITS, EXAMPLES } from '../src/apps/sort-comparison/logic.mjs';

const clicks = (a, b) => compare(`A | ${a[0]} | ${a[1]}\nB | ${b[0]} | ${b[1]}`, 'clicks');
const rate = (name, values) => values.map((v) => `${name} | ${v}`).join('\n');
const even = (lo, hi, n) => Array.from({ length: n }, (_, i) => (i % 2 ? hi : lo));

// ---- the normal curve ----
test('SO-01 the chance for a z of 0, 1.96 and 2.576 is 1, 0.05 and 0.01, the same on either side, and a huge z is 0', () => {
  expect(twoSidedP(0)).toBeCloseTo(1, 6);
  expect(twoSidedP(1.959964)).toBeCloseTo(0.05, 4);
  expect(twoSidedP(2.575829)).toBeCloseTo(0.01, 4);
  expect(twoSidedP(-1.959964)).toBeCloseTo(twoSidedP(1.959964), 10);
  expect(twoSidedP(Infinity)).toBe(0);
  expect(twoSidedP(8)).toBeLessThan(1e-12);
});

// ---- the readers ----
test('SO-02 click lines take bars, tabs or commas, add up lines for the same option whatever the capitals, and skip a heading, a comment and blank lines', () => {
  const r = parseClicks('Option | Shown | Clicked\n# note\n\nNewest | 1,000 | 100\nnewest\t500\t50\nPopular,2000,300');
  expect(r.groups).toEqual([{ name: 'Newest', shown: 1500, clicked: 150 }, { name: 'Popular', shown: 2000, clicked: 300 }]);
  expect(r.skipped).toEqual([]);
});
test('SO-03 a click line with too few cells, a number that is not whole, zero shown, more clicks than views or a negative is named and skipped', () => {
  const r = parseClicks('A | 100\nA | 100.5 | 3\nA | 0 | 0\nA | 100 | 101\nA | 100 | -1\nA | x | 1\nA | 100 | 10');
  expect(r.skipped).toEqual([1, 2, 3, 4, 5, 6]);
  expect(r.groups).toEqual([{ name: 'A', shown: 100, clicked: 10 }]);
});
test('SO-04 rating lines are option | rating, any number, and a heading is skipped; a word is not a rating', () => {
  const r = parseRatings('Option | Rating\nA | 4\nA | 4.5\nB | -1\nB | good\nB');
  expect(r.groups).toEqual([{ name: 'A', values: [4, 4.5] }, { name: 'B', values: [-1] }]);
  expect(r.skipped).toEqual([5, 6]);
  expect(parseRatings('A | 4 |\nA | 100 | 5').groups).toEqual([{ name: 'A', values: [4] }]);
  expect(compare('Newest | 2400 | 312\nPopular | 2400 | 384', 'ratings').issues[0]).toMatch(/^Lines 1, 2 were skipped: write each one as option \| rating/);
});

// ---- the numbers ----
test('SO-10 the two click rates, the gap and the z-test match hand-worked numbers', () => {
  const c = compareClicks({ shown: 2400, clicked: 312 }, { shown: 2400, clicked: 384 });
  expect(c.rateA).toBeCloseTo(0.13, 10);
  expect(c.rateB).toBeCloseTo(0.16, 10);
  expect(c.diff).toBeCloseTo(0.03, 10);
  expect(c.z).toBeCloseTo(2.9515, 3);
  expect(c.p).toBeCloseTo(0.00316, 4);
  expect(c.low).toBeCloseTo(0.0102, 3);
  expect(c.high).toBeCloseTo(0.0498, 3);
  expect(c.little).toBe(false);
});
test('SO-11 the same rate in both orders has a gap of 0, a chance of 1, and is never more than noise', () => {
  const c = compareClicks({ shown: 1000, clicked: 100 }, { shown: 1000, clicked: 100 });
  expect([c.diff, c.z, c.p, c.need]).toEqual([0, 0, 1, null]);
  expect(clicks([1000, 100], [1000, 100]).verdict).toBe('noise');
});
test('SO-12 order matters for the sign only: swapping the two options flips the gap and z and keeps the chance', () => {
  const x = compareClicks({ shown: 2400, clicked: 312 }, { shown: 2400, clicked: 384 });
  const y = compareClicks({ shown: 2400, clicked: 384 }, { shown: 2400, clicked: 312 });
  expect(y.diff).toBeCloseTo(-x.diff, 12);
  expect(y.z).toBeCloseTo(-x.z, 10);
  expect(y.p).toBeCloseTo(x.p, 12);
});
test('SO-13 the verdict is real when the chance is under 0.05, noise when it is not, and the worse option is named when the second one is lower', () => {
  expect(ALPHA).toBe(0.05);
  const up = clicks([2400, 312], [2400, 384]);
  expect(up.verdict).toBe('real');
  expect(up.answer).toMatch(/^Bigger than noise: B did better\./);
  expect(up.answer).toContain('about 3 times in 1,000');
  const down = clicks([2400, 384], [2400, 312]);
  expect(down.verdict).toBe('real');
  expect(down.answer).toMatch(/^Bigger than noise: A did better\./);
  expect(clicks([1800, 198], [1800, 213]).verdict).toBe('noise');
});
test('SO-14 a very small chance says less than 1 time in 1,000, and pText shows it as under 0.001', () => {
  const r = clicks([20000, 2000], [20000, 2400]);
  expect(r.verdict).toBe('real');
  expect(r.answer).toContain('less than 1 time in 1,000');
  expect(pText(r.p)).toBe('under 0.001');
  expect(pText(0.0316)).toBe('0.031');
  expect(pText(0.04996)).toBe('0.049');
  expect(pText(0.0501)).toBe('0.050');
  expect(pText(0.432)).toBe('0.432');
  expect(pct(0.1304)).toBe('13.0%');
});
test('SO-15 too little data is said instead of a verdict: under 100 views, under 10 clicks or under 10 views without a click in either option', () => {
  expect(clicks([99, 20], [5000, 900]).verdict).toBe('little');
  expect(clicks([1000, 9], [1000, 90]).verdict).toBe('little');
  expect(clicks([1000, 991], [1000, 500]).verdict).toBe('little');
  expect(clicks([100, 10], [100, 30]).verdict).not.toBe('little');
  expect(clicks([99, 20], [5000, 900]).answer).toMatch(/^Too little data to say: each order needs at least 100 views, 10 clicks and 10 views without a click/);
});
test('SO-16 when the gap could be noise it says how many views each order would need, with the usual 80 in 100 rule, and not for a real gap', () => {
  const c = compareClicks({ shown: 1800, clicked: 198 }, { shown: 1800, clicked: 213 });
  expect(c.need).toBe(22857);
  expect(clicks([1800, 198], [1800, 213]).more).toBe('To be fairly sure about a gap this size, each order would need about 22,857 views.');
  expect(clicks([2400, 312], [2400, 384]).more).toBe('');
  expect(clicks([100000, 10000], [100000, 10001]).more).toBe('A gap this small would need more than 10 million views for each order to stand out.');
});
test('SO-17 ratings: the averages, the gap and the test match hand-worked numbers', () => {
  const a = { values: even(3, 4, 40) }, b = { values: even(4, 5, 40) };
  const c = compareRatings(a, b);
  expect([c.meanA, c.meanB, c.nA, c.nB]).toEqual([3.5, 4.5, 40, 40]);
  expect(c.diff).toBe(1);
  expect(c.z).toBeCloseTo(8.83, 1);
  expect(c.p).toBeLessThan(0.001);
  expect(c.little).toBe(false);
  const r = compare(`${rate('Old', a.values)}\n${rate('New', b.values)}`, 'ratings');
  expect(r.verdict).toBe('real');
  expect(r.lead).toBe('Old: average 3.50 from 40 ratings. New: average 4.50 from 40 ratings.');
  expect(r.gap).toBe('+1.00 points for New compared with Old (95% range +0.78 to +1.22)');
});
test('SO-18 ratings that are the same in both orders are noise, ratings with no spread at all but a different mean are real, and under 30 is too little data', () => {
  expect(compare(`${rate('A', even(3, 4, 40))}\n${rate('B', even(3, 4, 40))}`, 'ratings').verdict).toBe('noise');
  expect(compare(`${rate('A', Array(35).fill(3))}\n${rate('B', Array(35).fill(4))}`, 'ratings').verdict).toBe('real');
  expect(compare(`${rate('A', even(3, 4, 29))}\n${rate('B', even(4, 5, 40))}`, 'ratings').verdict).toBe('little');
  expect(compare(`${rate('A', even(3, 4, 30))}\n${rate('B', even(4, 5, 30))}`, 'ratings').verdict).toBe('real');
  expect(LIMITS.minRatings).toBe(30);
});

// ---- the report ----
test('SO-20 the worked examples give exactly the written results', () => {
  const [x, y, z] = EXAMPLES.map((e) => compare(e.text, e.mode));
  expect([x.verdict, y.verdict, z.verdict]).toEqual(['real', 'noise', 'little']);
  expect(x.lead).toBe('Newest first: 13.0% clicked (312 of 2400). Most relevant first: 16.0% clicked (384 of 2400).');
  expect(x.gap).toBe('+3.0 percentage points for Most relevant first compared with Newest first (95% range +1.0 to +5.0)');
  expect(pText(x.p)).toBe('0.003');
  expect(pText(y.p)).toBe('0.432');
  expect(z.lead).toBe('A to Z: average 4.17 from 6 ratings. Top rated first: average 4.67 from 6 ratings.');
});
test('SO-21 one sort order, or three, or no lines at all gives the empty state with a reason, and a skipped line is still said', () => {
  expect(compare('A | 100 | 10', 'clicks').issues).toEqual(['Only one sort order (A) was found. Add lines for a second one to compare.']);
  expect(compare('A | 100 | 10\nB | 100 | 10\nC | 100 | 10', 'clicks').issues[0]).toBe('3 sort orders were found (A, B, C). This page compares exactly two; remove the others, or compare them two at a time.');
  expect(compare('', 'clicks')).toMatchObject({ state: 'empty', markdown: '' });
  expect(compare(null, 'ratings').state).toBe('empty');
  expect(compare('junk', 'clicks').issues).toEqual(['Line 1 was skipped: write each one as option | shown | clicked, with whole numbers and clicked no bigger than shown.']);
});
test('SO-22 the same numbers always give the same report, whatever the order of the lines for each option', () => {
  const lines = ['A | 1000 | 100', 'A | 1400 | 212', 'B | 2400 | 300'];
  expect(compare(lines.join('\n'), 'clicks').markdown).toBe(compare([lines[1], lines[0], lines[2]].join('\n'), 'clicks').markdown);
  expect(compare(lines.join('\n'), 'clicks').a).toMatchObject({ n: 2400, clicked: 312 });
});
test('SO-23 the markdown has the verdict, both results, the gap, the chance, and what it means', () => {
  const md = compare(EXAMPLES[0].text, 'clicks').markdown;
  expect(md.startsWith('# Sort-Option Comparison\n\n**Bigger than noise**\n\nNewest first: 13.0% clicked')).toBe(true);
  expect(md).toContain('Chance of a gap this big if the orders were equal: 0.003 (z = 2.95).');
  expect(md).toContain('Bigger than noise: Most relevant first did better.');
});
test('SO-24 too many ratings are cut at the limit and said', () => {
  const r = compare(`${rate('A', even(3, 4, LIMITS.lines + 5))}\n${rate('B', even(4, 5, 40))}`, 'ratings');
  expect(r.issues).toEqual([`Only the first ${LIMITS.lines} ratings of each order were used.`]);
  expect(r.a.n).toBe(LIMITS.lines);
});

// ---- the screen ----
test.describe('the Sort-Option Comparison screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/sort-option-comparison'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('SO-40 it opens on a worked example: a gap bigger than noise, both rates in a table, and the chance', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Sort-Option Comparison');
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'real');
    await expect(page.getByTestId('sort-verdict')).toContainText('Bigger than noise');
    await expect(page.getByTestId('sort-row')).toHaveCount(2);
    await expect(page.getByTestId('sort-row').first()).toContainText('Newest first');
    await expect(page.getByTestId('sort-row').first()).toContainText('13.0%');
    await expect(page.getByTestId('sort-p')).toContainText('0.003');
    await expect(page.getByTestId('sort-gap')).toContainText('+3.0 percentage points');
  });
  test('SO-41 changing a number re-checks at once, and the answer can change from bigger than noise to could be noise', async ({ page }) => {
    await page.locator('#numbers').fill('A | 2400 | 312\nB | 2400 | 320');
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'noise');
    await expect(page.getByTestId('sort-more')).toContainText('views');
    await page.locator('#numbers').fill('A | 50 | 5\nB | 50 | 25');
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'little');
  });
  test('SO-42 switching to ratings changes the hint and the table, and the box keeps what was typed', async ({ page }) => {
    await page.locator('#mode').selectOption('ratings');
    await expect(page.locator('#numbers-h')).toContainText('One rating on each line');
    await expect(page.getByTestId('sort-status')).toBeVisible();
    await page.locator('#numbers').fill(`${rate('A', even(3, 4, 40))}\n${rate('B', even(4, 5, 40))}`);
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'real');
    await expect(page.getByTestId('sort-table').locator('th[scope="col"]')).toHaveText(['Sort order', 'Ratings', 'Average']);
    await expect(page.getByTestId('sort-row').last()).toContainText('4.50');
  });
  test('SO-43 no numbers shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#numbers').fill('');
    await expect(page.getByTestId('sort-status')).toHaveText('Paste the numbers for two sort orders to compare them.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('SO-44 Try Another Example cycles the three, switching the kind of numbers, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'noise');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'little');
    await expect(page.locator('#mode')).toHaveValue('ratings');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'real');
    await expect(page.locator('#mode')).toHaveValue('clicks');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#numbers')).toHaveValue(/Newest first/);
  });
  test('SO-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/sort-option-comparison'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Sort-Option Comparison')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('sort-option-comparison.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('SO-46 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#numbers').fill('A | 500 | 50\nB | 500 | 60');
    await page.reload();
    await expect(page.locator('#numbers')).toHaveValue('A | 500 | 50\nB | 500 | 60');
    expect(sent).toEqual([]);
    for (const bad of ['{"text":5,"mode":null,"at":"x"}', '{"mode":"other"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:sortcompare.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Sort-Option Comparison');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`SO-47.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('SO-47.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('SO-48 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sort-verdict')).toHaveAttribute('data-verdict', 'noise');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
