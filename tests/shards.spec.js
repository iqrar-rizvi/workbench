import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseDuration, formatDuration, parseTests, balance, naive, plan, LIMITS, EXAMPLES } from '../src/apps/shard-balancer/logic.mjs';

const T = (name, ms, line = 1) => ({ name, ms, line });
const rows = (...pairs) => pairs.map(([n, d]) => `${n} | ${d}`).join('\n');
const totals = (shards) => shards.map((s) => s.ms);

// ---- the readers ----
test('SH-01 a duration is plain seconds, or numbers with units (ms, s, sec, m, min, h), joined or spaced; anything else is not a duration', () => {
  const ok = { '12.5': 12500, '850ms': 850, '12.5s': 12500, '1m 30s': 90000, '1m30s': 90000, '1h 2m': 3720000, '2min': 120000, '45 sec': 45000, '0': 0 };
  for (const [text, ms] of Object.entries(ok)) expect(parseDuration(text), text).toBe(ms);
  for (const bad of ['', 'abc', '5 apples', '3 s, 4 s', '-4', '1:30', '12s extra']) expect(parseDuration(bad), bad).toBeNull();
});
test('SH-02 durations are shown in the largest sensible unit: ms under a second, seconds under a minute, then minutes and seconds, then hours', () => {
  const cases = [[59949, '59.9 s'], [59960, '1 min'], [850, '850 ms'], [12500, '12.5 s'], [60000, '1 min'], [90000, '1 min 30 s'], [3720000, '1 h 2 min'], [0, '0 ms']];
  for (const [ms, text] of cases) expect(formatDuration(ms), String(ms)).toBe(text);
});
test('SH-03 tests are name | duration on each line, the last bar or tab splits so a name may hold a bar; a heading, comments and blank lines are skipped; bad lines are numbered', () => {
  const r = parseTests('Test | Duration\n# note\n\nLogin | 4s\nA | B | 2s\nno duration\nOdd | soon\n\tx\t5s');
  expect(r.tests.map((t) => [t.name, t.ms])).toEqual([['Login', 4000], ['A | B', 2000], ['x', 5000]]);
  expect(r.skipped).toEqual([6, 7]);
  expect(parseTests(null)).toEqual({ tests: [], skipped: [] });
  expect(parseTests('\n# c\nTest | Duration\nLogin | 4s').skipped, 'a heading after a blank line or a comment is still a heading').toEqual([]);
  expect(parseTests('Login | 4s\nTest | Duration').skipped, 'a heading after a test is a bad line').toEqual([2]);
});

// ---- the split ----
test('SH-10 longest first: each test goes to the shard with the least time so far, and the shards add up to the total', () => {
  const tests = [T('a', 7), T('b', 6), T('c', 5), T('d', 4), T('e', 3), T('f', 2), T('g', 1)];
  const s = balance(tests, 3);
  expect(totals(s)).toEqual([10, 9, 9]);
  expect(s.flatMap((x) => x.tests).map((t) => t.name).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  expect(totals(s).reduce((a, b) => a + b)).toBe(28);
});
test('SH-11 equal durations and equal shards break ties by name and by shard number, so the answer never changes', () => {
  const s = balance([T('b', 5), T('a', 5), T('c', 5)], 2);
  expect(s.map((x) => x.tests.map((t) => t.name))).toEqual([['a', 'c'], ['b']]);
  expect(JSON.stringify(balance([T('b', 5), T('a', 5), T('c', 5)].reverse(), 2))).toBe(JSON.stringify(s));
});
test('SH-12 the usual split cuts the tests in the order given into runs with the same number of tests, the extra ones going to the first shards', () => {
  const tests = ['a', 'b', 'c', 'd', 'e'].map((n, i) => T(n, (i + 1) * 10, i + 1));
  const s = naive(tests, 2);
  expect(s.map((x) => x.tests.map((t) => t.name))).toEqual([['a', 'b', 'c'], ['d', 'e']]);
  expect(totals(s)).toEqual([60, 90]);
  expect(naive(tests, 5).map((x) => x.tests.length)).toEqual([1, 1, 1, 1, 1]);
});
test('SH-13 one shard puts every test in it, and both splits agree', () => {
  const tests = [T('a', 1000), T('b', 2000)];
  expect(totals(balance(tests, 1))).toEqual([3000]);
  expect(plan(rows(['a', '1s'], ['b', '2s']), 1).saved).toBe(0);
});

// ---- the plan ----
test('SH-20 the worked examples give exactly the written numbers', () => {
  const a = plan(EXAMPLES[0].text, EXAMPLES[0].shards);
  expect([a.naive.wall, a.balanced.wall, a.saved, a.savedPct]).toEqual([320000, 111000, 209000, 65]);
  expect(a.tests).toBe(20);
  expect(a.total).toBe(totals(a.balanced.shards).reduce((x, y) => x + y));
  const b = plan(EXAMPLES[1].text, EXAMPLES[1].shards);
  expect([b.naive.wall, b.balanced.wall, b.saved, b.verdict]).toEqual([20000, 20000, 0, 'same']);
  const c = plan(EXAMPLES[2].text, EXAMPLES[2].shards);
  expect([c.naive.wall, c.balanced.wall, c.limitedBy.name]).toEqual([554000, 540000, 'Full migration rehearsal']);
});
test('SH-21 the saving is the difference of the slowest shards of the two splits, as a whole percent of the usual split', () => {
  const r = plan(rows(['a', '10s'], ['b', '10s'], ['c', '1s'], ['d', '1s']), 2);
  expect([r.naive.wall, r.balanced.wall]).toEqual([20000, 11000]);
  expect([r.saved, r.savedPct, r.verdict]).toEqual([9000, 45, 'faster']);
  expect([r.naive.spread, r.balanced.spread]).toEqual([18000, 0]);
});
test('SH-21b the percent is rounded to the nearest whole number, not cut off', () => {
  const r = plan(rows(['a', '1s'], ['b', '1s'], ['c', '1s'], ['d', '1s'], ['e', '5s']), 2);
  expect([r.naive.wall, r.balanced.wall, r.saved, r.savedPct]).toEqual([6000, 5000, 1000, 17]);
});
test('SH-22 when the longest test is longer than an even share it sets the floor, and the page says so; otherwise it does not', () => {
  const big = plan(rows(['huge', '100s'], ['a', '1s'], ['b', '1s']), 2);
  expect(big.limitedBy.name).toBe('huge');
  expect(big.markdown).toContain('The longest test, huge (1 min 40 s), sets the floor');
  const even = plan(rows(['a', '5s'], ['b', '5s'], ['c', '5s'], ['d', '5s']), 2);
  expect(even.limitedBy).toBeNull();
  expect(even.markdown).not.toContain('sets the floor');
});
test('SH-23 for 200 mock lists the balanced split is never under the lower bound and never over 4/3 of it, and both splits add up to the total', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < 200; k++) {
    const count = 2 + Math.floor(rnd() * 40), n = 1 + Math.floor(rnd() * 8);
    const text = Array.from({ length: count }, (_, i) => `t${i} | ${Math.ceil(rnd() * 600)}s`).join('\n');
    const r = plan(text, n);
    expect(r.balanced.wall, text).toBeGreaterThanOrEqual(r.lowerBound);
    expect(r.balanced.wall, text).toBeLessThanOrEqual(Math.ceil((r.lowerBound * 4) / 3) + 1);
    expect(r.balanced.shards.reduce((a, s) => a + s.ms, 0)).toBe(r.total);
    expect(r.naive.shards.reduce((a, s) => a + s.ms, 0)).toBe(r.total);
  }
});
test('SH-24 a shard count over the tests, below one or over the limit is changed and said out loud', () => {
  expect(plan(rows(['a', '1s'], ['b', '1s']), 5)).toMatchObject({ n: 2, issues: ['There are only 2 tests, so 2 shards were used.'] });
  expect(plan(rows(['a', '1s'], ['b', '1s']), 0).n).toBe(1);
  expect(plan(rows(['a', '1s'], ['b', '1s']), 'x').n).toBe(1);
  const many = Array.from({ length: 30 }, (_, i) => `t${i} | 1s`).join('\n');
  expect(plan(many, 99)).toMatchObject({ n: LIMITS.shards, issues: [`Only up to ${LIMITS.shards} shards are supported, so ${LIMITS.shards} were used.`] });
});
test('SH-25 no tests gives the empty state, skipped lines are named, and too many tests are cut and said', () => {
  expect(plan('', 3)).toMatchObject({ state: 'empty', markdown: '' });
  expect(plan('no duration here', 3)).toMatchObject({ state: 'empty', issues: ['Line 1 was skipped: write each as name | duration, such as Login works | 12.5s.'] });
  const lots = Array.from({ length: LIMITS.tests + 3 }, (_, i) => `t${i} | 1s`).join('\n');
  const r = plan(lots, 4);
  expect(r.tests).toBe(LIMITS.tests);
  expect(r.issues).toEqual([`Only the first ${LIMITS.tests} tests were used.`]);
});
test('SH-26 the markdown has the totals, a table of the two splits, the saving and every shard with its tests', () => {
  const md = plan(EXAMPLES[0].text, EXAMPLES[0].shards).markdown;
  expect(md.startsWith('# Duration-Balanced Shards\n\n20 tests, 7 min 21 s in all, split into 4 shards.')).toBe(true);
  expect(md).toContain('| By test count (the usual) | 5 min 20 s | 5 min 5 s |');
  expect(md).toContain('Saved 3 min 29 s of wall-clock time (65%).');
  expect(md).toContain('## Shard 1:');
  expect(md).toContain('- Full regression sweep: 1 min 45 s');
});
test('SH-27 the same tests always give the same shards, whatever their order in the list', () => {
  const a = plan(EXAMPLES[0].text, 4).balanced.shards.map((s) => s.tests.map((t) => t.name));
  const flipped = EXAMPLES[0].text.split('\n').reverse().join('\n');
  expect(plan(flipped, 4).balanced.shards.map((s) => s.tests.map((t) => t.name))).toEqual(a);
});

// ---- the screen ----
test.describe('the Duration-Balanced Shards screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/duration-balanced-shards'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('SH-40 it opens on a worked example: four shards, the time saved in words and in a table', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Duration-Balanced Shards');
    await expect(page.getByTestId('shard-verdict')).toContainText('Saves 3 min 29 s (65%) of wall-clock time: 1 min 51 s instead of 5 min 20 s');
    await expect(page.getByTestId('row-naive')).toContainText('5 min 20 s');
    await expect(page.getByTestId('row-balanced')).toContainText('1 min 51 s');
    await expect(page.getByTestId('shard-card')).toHaveCount(4);
    await expect(page.getByTestId('naive-shard')).toHaveCount(4);
    await expect(page.getByTestId('balanced-shard')).toHaveCount(4);
    await expect(page.getByTestId('shard-test')).toHaveCount(20);
  });
  test('SH-41 the bars are drawn in proportion, the longest at full width, and each has its time in words beside it', async ({ page }) => {
    const bars = page.locator('[data-testid=naive] .sbar i');
    const widths = await bars.evaluateAll((l) => l.map((i) => i.getBoundingClientRect().width));
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(5);
    await expect(page.getByTestId('naive-shard').last()).toContainText('5 min');
    await expect(page.locator('.sbar').first()).toHaveAttribute('aria-hidden', 'true');
  });
  test('SH-42 changing the number of shards or the tests re-plans at once', async ({ page }) => {
    await page.getByLabel('Number of shards').selectOption('2');
    await expect(page.getByTestId('shard-card')).toHaveCount(2);
    await page.locator('#tests').fill('Only | 5s\nTwo | 5s');
    await expect(page.getByTestId('shard-verdict')).toContainText('No time saved');
    await expect(page.getByTestId('shard-issues')).toHaveCount(0);
    await page.getByLabel('Number of shards').selectOption('4');
    await expect(page.getByTestId('shard-issues')).toContainText('There are only 2 tests, so 2 shards were used.');
  });
  test('SH-43 a test that sets the floor says so; no tests shows a plain message and nothing to copy', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shard-floor')).toContainText('Full migration rehearsal');
    await page.locator('#tests').fill('');
    await expect(page.getByTestId('shard-status')).toHaveText('Paste at least one test with its duration.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('SH-44 Try Another Example cycles the three and sets their shard counts, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shard-verdict')).toContainText('No time saved');
    await expect(page.getByLabel('Number of shards')).toHaveValue('3');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByLabel('Number of shards')).toHaveValue('4');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shard-verdict')).toContainText('Saves 3 min 29 s');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#tests')).toHaveValue(/Full regression sweep/);
  });
  test('SH-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/duration-balanced-shards'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Duration-Balanced Shards')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('duration-balanced-shards.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('SH-46 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#tests').fill('Kept | 5s\nAlso kept | 7s');
    await page.getByLabel('Number of shards').selectOption('2');
    await page.reload();
    await expect(page.locator('#tests')).toHaveValue('Kept | 5s\nAlso kept | 7s');
    await expect(page.getByLabel('Number of shards')).toHaveValue('2');
    expect(sent).toEqual([]);
    for (const bad of ['{"text":5,"n":"zzz","at":"x"}', '{"text":"a | 1s","n":9999}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:shards.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Duration-Balanced Shards');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`SH-47.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('SH-47.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('SH-48 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('shard-verdict')).toContainText('No time saved');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
