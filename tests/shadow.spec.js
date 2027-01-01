import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseResults, parseTolerance, classify, compare, LIMITS, KINDS, EXAMPLES } from '../src/apps/shadow-comparator/logic.mjs';

const lines = (pairs) => pairs.map(([id, r]) => `${id} | ${r}`).join('\n');
const run = (o, n, tol = '0') => compare(lines(o), lines(n), tol);
const group = (r, id) => r.groups.find((g) => g.id === id);

// ---- the readers ----
test('SM-01 a line is request id | result, split at the first bar, so the result may hold bars; a tab or a comma works when there is no bar', () => {
  const r = parseResults('Q-1 | a | b\nQ-2\tx y\nQ-3,approved, with a note');
  expect([...r.map.values()].map((v) => [v.id, v.result])).toEqual([['Q-1', 'a | b'], ['Q-2', 'x y'], ['Q-3', 'approved, with a note']]);
});
test('SM-02 a heading line, a comment and blank lines are skipped; a line with no separator, no id or no result is named and skipped', () => {
  const r = parseResults('Request | Result\n# note\n\nQ-1 | ok\nno separator\n | orphan\nQ-2 |');
  expect(r.order).toEqual(['Q-1']);
  expect(r.skipped).toEqual([5, 6, 7]);
});
test('SM-03 a request that is a heading-like word later in the list is still a request, and the same id twice keeps the first and is said', () => {
  const r = parseResults('Q-1 | ok\nrequest | result\nQ-1 | different');
  expect(r.order).toEqual(['Q-1', 'request']);
  expect(r.map.get('Q-1').result).toBe('ok');
  expect(r.repeats).toEqual(['Q-1']);
});
test('SM-04 the tolerance is a plain number of percent, empty means 0, and anything else is said and treated as 0', () => {
  expect(parseTolerance('')).toEqual({ value: 0, bad: false });
  expect(parseTolerance(' 1.5% ')).toEqual({ value: 1.5, bad: false });
  expect(parseTolerance('abc')).toEqual({ value: 0, bad: true });
  expect(parseTolerance('-2')).toEqual({ value: 0, bad: true });
});

// ---- the kinds of difference ----
test('SM-10 the same text is the same; text that differs only by capitals, spaces or punctuation at the ends is formatting only; other text is changed', () => {
  expect(classify('approved', 'approved')).toEqual({ kind: 'same' });
  expect(classify('Standard', 'standard')).toEqual({ kind: 'format' });
  expect(classify('approved', 'approved.')).toEqual({ kind: 'format' });
  expect(classify('"ok"', 'OK  ')).toEqual({ kind: 'format' });
  expect(classify('approved', 'declined')).toEqual({ kind: 'changed' });
  expect(classify('approved', 'not approved')).toEqual({ kind: 'changed' });
  // Other scripts and symbols are compared as they are: two different results are never filed as formatting only.
  expect(classify('\u627f\u8a8d', '\u5374\u4e0b')).toEqual({ kind: 'changed' });
  expect(classify('\u041e\u0434\u043e\u0431\u0440\u0435\u043d\u043e', '\u041e\u0442\u043a\u0430\u0437')).toEqual({ kind: 'changed' });
  expect(classify('+', '-')).toEqual({ kind: 'changed' });
  expect(classify('N/A', '?')).toEqual({ kind: 'changed' });
  expect(classify('\u00c9t\u00e9', '\u00e9t\u00e9')).toEqual({ kind: 'format' });
});
test('SM-11 two numbers that differ are a number that moved, with the move and the percent, and a dollar sign, a comma or a trailing zero alone is not a difference', () => {
  expect(classify('8.00', '8.40')).toEqual({ kind: 'number', note: '+0.4 (+5%)' });
  expect(classify('20', '15')).toEqual({ kind: 'number', note: '\u22125 (\u221225%)' });
  expect(classify('0', '0.5')).toEqual({ kind: 'number', note: '+0.5' });
  expect(classify('$1,200.00', '1200')).toEqual({ kind: 'same', tolerated: false });
  expect(classify('12', 'twelve')).toEqual({ kind: 'changed' });
  // A comma is a thousands separator only: 12,50 is text, not 1250.
  expect(classify('12.50', '12,50')).toEqual({ kind: 'changed' });
  expect(classify('1,200', '1200')).toEqual({ kind: 'same', tolerated: false });
});
test('SM-12 the tolerance counts a move of that percent of the old number, or less, as matching; one hundredth over is a difference', () => {
  expect(classify('8.00', '8.40', 5)).toEqual({ kind: 'same', tolerated: true });
  expect(classify('8.00', '8.41', 5).kind).toBe('number');
  expect(classify('8.00', '7.60', 5)).toEqual({ kind: 'same', tolerated: true });
  expect(classify('0', '0.01', 50).kind).toBe('number');
});

// ---- the report ----
test('SM-20 the worked examples give exactly the written results', () => {
  const m = compare(EXAMPLES[0].old, EXAMPLES[0].next);
  expect(m.counts).toMatchObject({ compared: 9, same: 5, different: 4, missing: 1, extra: 2, tolerated: 0 });
  expect(m.counts.rate).toBeCloseTo(5 / 9, 10);
  expect(m.groups.map((g) => [g.id, g.count])).toEqual([['changed', 2], ['number', 1], ['missing', 1], ['extra', 2], ['format', 1]]);
  expect(group(m, 'changed').patterns).toEqual([{ text: 'approved \u2192 declined', count: 2 }]);
  expect(group(m, 'number').items[0]).toEqual({ id: 'Q-1002', old: '8.00', next: '8.40', note: '+0.4 (+5%)' });
  expect(group(m, 'missing').items[0]).toMatchObject({ id: 'Q-1008', old: '20.00' });
  const a = compare(EXAMPLES[1].old, EXAMPLES[1].next);
  expect(a.groups).toEqual([]);
  expect(a.counts).toMatchObject({ compared: 6, same: 6, different: 0, missing: 0, extra: 0 });
  const n = compare(EXAMPLES[2].old, EXAMPLES[2].next);
  expect(n.counts).toMatchObject({ compared: 5, same: 1, different: 4, missing: 1, extra: 1 });
  expect(group(n, 'changed').patterns).toEqual([{ text: 'approved \u2192 declined', count: 3 }]);
  expect(group(n, 'number').items[0].note).toBe('+2.8 (+20%)');
});
test('SM-21 the kinds are listed worst first and only the kinds that occurred are shown; each group is in request order, with numbers in number order', () => {
  expect(KINDS.map((k) => k[0])).toEqual(['changed', 'number', 'missing', 'extra', 'format']);
  const r = run([['Q-10', 'a'], ['Q-9', 'a'], ['Q-100', 'a']], [['Q-100', 'b'], ['Q-10', 'b'], ['Q-9', 'b']]);
  expect(r.groups.map((g) => g.id)).toEqual(['changed']);
  expect(r.groups[0].items.map((i) => i.id)).toEqual(['Q-9', 'Q-10', 'Q-100']);
});
test('SM-22 the order of the lines does not matter: the same two lists in another order give the same report', () => {
  const o = EXAMPLES[0].old.split('\n'), n = EXAMPLES[0].next.split('\n');
  const a = compare(EXAMPLES[0].old, EXAMPLES[0].next).markdown;
  expect(compare([o[0], ...o.slice(1).reverse()].join('\n'), [n[0], ...n.slice(1).reverse()].join('\n')).markdown).toBe(a);
});
test('SM-23 a request only the old version answered is missing, a request only the new version answered is extra, and neither counts as compared', () => {
  const r = run([['A', '1'], ['B', '2']], [['B', '2'], ['C', '3']]);
  expect(r.counts).toMatchObject({ compared: 1, same: 1, different: 0, missing: 1, extra: 1 });
  expect(group(r, 'missing').items).toEqual([{ id: 'A', old: '1', next: '', note: '' }]);
  expect(group(r, 'extra').items).toEqual([{ id: 'C', old: '', next: '3', note: '' }]);
});
test('SM-24 the tolerance moves small number differences to matching, and says how many it did', () => {
  const n = compare(EXAMPLES[0].old, EXAMPLES[0].next, '5');
  expect(n.counts).toMatchObject({ same: 6, different: 3, tolerated: 1 });
  expect(group(n, 'number')).toBeUndefined();
  expect(n.markdown).toContain('Numbers within 5% count as matching (1 did).');
  expect(compare(EXAMPLES[0].old, EXAMPLES[0].next, 'lots').issues).toEqual(['The tolerance must be a plain number such as 0 or 1.5 (a percent), so 0 was used.']);
});
test('SM-25 the common changes are counted: a change that happened more than once is a pattern, most often first, at most five', () => {
  const o = [], nn = [];
  for (let i = 0; i < 12; i++) { o.push([`R${i}`, i < 5 ? 'yes' : i < 9 ? 'maybe' : 'no']); nn.push([`R${i}`, i < 5 ? 'no' : i < 9 ? 'yes' : 'maybe']); }
  o.push(['Z', 'once']); nn.push(['Z', 'twice']);
  const g = group(run(o, nn), 'changed');
  expect(g.patterns).toEqual([{ text: 'yes \u2192 no', count: 5 }, { text: 'maybe \u2192 yes', count: 4 }, { text: 'no \u2192 maybe', count: 3 }]);
});
test('SM-26 a long group shows the first 100 and says how many more, while the counts stay complete', () => {
  const o = Array.from({ length: 160 }, (_, i) => [`R${i}`, 'a']), n = Array.from({ length: 160 }, (_, i) => [`R${i}`, 'b']);
  const r = run(o, n);
  expect(r.counts.different).toBe(160);
  expect(r.groups[0]).toMatchObject({ count: 160, hidden: 60 });
  expect(r.groups[0].items).toHaveLength(LIMITS.shown);
  expect(r.markdown).toContain('- and 110 more');
});
test('SM-27 one list empty, both empty and a skipped line are said; too many requests are cut and said', () => {
  expect(compare('Q-1 | a', '').issues).toEqual(['Paste results for both versions. The new version has none.']);
  expect(compare('', 'Q-1 | a').issues).toEqual(['Paste results for both versions. The old version has none.']);
  expect(compare('', '')).toMatchObject({ state: 'empty', markdown: '' });
  expect(compare(null, null).state).toBe('empty');
  expect(compare('Q-1 | a\nbad', 'Q-1 | a').issues).toEqual(['Old version: line 2 was skipped: write each as request id | result.']);
  const many = Array.from({ length: 4 }, (_, i) => `R${i} | a`).join('\n');
  expect(compare(many, many, '0', { ...LIMITS, requests: 3 }).issues).toEqual(['Only the first 3 requests of the old version were used.', 'Only the first 3 requests of the new version were used.']);
  expect(compare('Q-1 | a\nQ-1 | b', 'Q-1 | a').issues).toEqual(['Old version: the request Q-1 appears more than once; only the first line of each was used.']);
});
test('SM-27b a list cut at the limit is matched against the whole other list, so a request both versions answered is never reported as missing or extra', () => {
  const a = ['A', 'B', 'C', 'D', 'E'].map((id) => `${id} | 1`).join('\n'), b = ['E', 'D', 'C', 'B', 'A'].map((id) => `${id} | 1`).join('\n');
  const r = compare(a, b, '0', { ...LIMITS, requests: 3 });
  expect(r.counts).toMatchObject({ compared: 3, same: 3, missing: 0, extra: 0 });
});
test('SM-28 the markdown has the summary, each kind with its count, the common changes, and a line for each request', () => {
  const md = compare(EXAMPLES[0].old, EXAMPLES[0].next).markdown;
  expect(md.startsWith('# Shadow-Mode Comparator\n\n9 requests were answered by both versions: 5 matched (56%), 4 differ. 1 missing from the new version, 2 only in the new version.')).toBe(true);
  expect(md).toContain('## Changed result (2)\n\n- 2 times: approved \u2192 declined\n\n- Q-1003: approved \u2192 declined');
  expect(md).toContain('- Q-1002: 8.00 \u2192 8.40 +0.4 (+5%)');
  expect(md).toContain('- Q-1008: old gave 20.00');
  expect(md).toContain('- Q-1011: new gave approved');
  expect(compare(EXAMPLES[1].old, EXAMPLES[1].next).markdown).toContain('No differences: the two versions agree on every request.');
});

// ---- the screen ----
test.describe('the Shadow-Mode Comparator screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/shadow-mode-comparator'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('SM-40 it opens on a worked example: 5 of 9 match, and only the differences are listed, in five groups', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Shadow-Mode Comparator');
    await expect(page.getByTestId('shadow-verdict')).toContainText('5 of 9 requests match (56%)');
    await expect(page.getByTestId('shadow-group')).toHaveCount(5);
    await expect(page.getByTestId('shadow-group').first().locator('h3')).toContainText('Changed result');
    await expect(page.getByTestId('shadow-row')).toHaveCount(7);
    await expect(page.getByTestId('shadow-row').first()).toContainText('Q-1003: approved \u2192 declined');
    await expect(page.getByTestId('shadow-patterns')).toContainText('approved \u2192 declined');
  });
  test('SM-41 a request that matches is not listed, and each row says what changed, and the kind is the group heading', async ({ page }) => {
    await expect(page.getByTestId('shadow-result').getByText('Q-1001')).toHaveCount(0);
    await expect(page.locator('[data-id="missing"] [data-testid="shadow-row"]')).toHaveText(/Q-1008: the old version gave 20.00/);
    await expect(page.locator('[data-id="extra"] [data-testid="shadow-row"]').first()).toContainText('the new version gave approved');
    await expect(page.locator('.mark').first()).toHaveAttribute('aria-hidden', 'true');
  });
  test('SM-42 editing either list or the tolerance re-checks at once', async ({ page }) => {
    await page.locator('#tol').fill('5');
    await expect(page.getByTestId('shadow-verdict')).toContainText('6 of 9 requests match (67%)');
    await page.locator('#next').fill('Q-1001 | 12.50');
    await expect(page.getByTestId('shadow-verdict')).toContainText('1 of 1 request matches (100%)');
    await page.locator('#old').fill('Q-1001 | 99');
    await expect(page.getByTestId('shadow-group')).toHaveCount(1);
    await expect(page.getByTestId('shadow-row')).toContainText('Q-1001: 99 \u2192 12.50');
  });
  test('SM-43 no results shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#old').fill('');
    await expect(page.getByTestId('shadow-status')).toHaveText('Paste the results of both versions to compare them.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('SM-44 Try Another Example cycles the three, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shadow-verdict')).toContainText('6 of 6 requests match (100%)');
    await expect(page.getByTestId('shadow-none')).toBeVisible();
    await expect(page.getByTestId('shadow-group')).toHaveCount(0);
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shadow-verdict')).toContainText('1 of 5 requests match (20%)');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('shadow-verdict')).toContainText('5 of 9 requests match (56%)');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#old')).toHaveValue(/Q-1001/);
  });
  test('SM-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/shadow-mode-comparator'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Shadow-Mode Comparator')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('shadow-mode-comparison.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('SM-46 a result file can be loaded for each version, and a file over the size limit is refused with a plain message', async ({ page }) => {
    await page.getByTestId('file-old').setInputFiles({ name: 'old.csv', mimeType: 'text/csv', buffer: Buffer.from('Z-1,approved\nZ-2,declined\n') });
    await expect(page.getByTestId('shadow-note')).toHaveText('Loaded old.csv as the old version results.');
    await page.getByTestId('file-new').setInputFiles({ name: 'new.csv', mimeType: 'text/csv', buffer: Buffer.from('Z-1,approved\nZ-2,approved\n') });
    await expect(page.getByTestId('shadow-note')).toHaveText('Loaded new.csv as the new version results.');
    await expect(page.getByTestId('shadow-verdict')).toContainText('1 of 2 requests match (50%)');
    await expect(page.getByTestId('shadow-row')).toContainText('Z-2: declined \u2192 approved');
    await page.getByTestId('file-old').setInputFiles({ name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.alloc(LIMITS.bytes + 10, 97) });
    await expect(page.getByTestId('shadow-note')).toContainText('is larger than 2 MB');
    await expect(page.locator('#old')).toHaveValue(/Z-1,approved/);
  });
  test('SM-47 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#old').fill('K-1 | yes');
    await page.reload();
    await expect(page.locator('#old')).toHaveValue('K-1 | yes');
    expect(sent).toEqual([]);
    for (const bad of ['{"old":5,"next":null,"tol":3,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:shadow.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Shadow-Mode Comparator');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`SM-48.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('SM-48.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('SM-49 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('shadow-verdict')).toContainText('6 of 6 requests match');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
