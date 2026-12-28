import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseTable, measure, EXAMPLES, LIMITS } from '../src/apps/delivery-metrics/logic.mjs';

const HEAD = 'Change,AI-assisted,Days to merge,Review rounds,Lines changed,Fixed within 7 days';
const T = (...rows) => [HEAD, ...rows.map((r, i) => `C-${i},${r.join(',')}`)].join('\n');
const many = (ai, n, days, extra = [1, 100, 'no']) => Array.from({ length: n }, () => [ai, days, ...extra]);
const row = (r, key) => r.metrics.find((m) => m.key === key);

// ---- reading the table ----
test('DM-01 commas or tabs, with or without quotes and CRLF, and blank lines are skipped', () => {
  const t = parseTable('A,B\r\n\r\n"x",y\r\n');
  expect(t).toEqual({ header: ['A', 'B'], rows: [['x', 'y']] });
  expect(parseTable('A\tB\n1\t2').rows).toEqual([['1', '2']]);
  expect(parseTable(null)).toEqual({ header: [], rows: [] });
});
test('DM-02 headers are matched by their words, in any order, and extra columns are ignored', () => {
  const r = measure('Notes,Merged after days,Used AI?,Size in lines\nx,3,yes,100\nx,3,no,100\nx,3,no,100\nx,3,no,100\nx,3,no,100\nx,3,yes,100\nx,3,yes,100\nx,3,yes,100\nx,3,yes,100');
  expect(r.state).toBe('ready');
  expect(r.counts).toMatchObject({ ai: 5, other: 4 });
  expect(r.metrics.map((m) => m.key)).toEqual(['days', 'lines']);
});
test('DM-03 a header without AI-assisted or days to merge is said out loud', () => {
  const r = measure('Change,Days to merge\nC-1,3');
  expect(r.state).toBe('no-columns');
  expect(r.issues[0]).toContain('AI-assisted');
  expect(measure('AI-assisted,Lines\nyes,3').issues[0]).toContain('days to merge');
});
test('DM-04 a missing optional column says which number is not shown', () => {
  const r = measure('AI-assisted,Days to merge\nyes,3\nno,2');
  expect(r.metrics.map((m) => m.key)).toEqual(['days']);
  expect(r.issues.join(' ')).toContain('no review rounds column');
  expect(r.issues.join(' ')).toContain('no fixed within 7 days column');
});
test('DM-05 yes and no are read in several spellings; anything else ignores the row and counts it', () => {
  const r = measure(T(['Y', 1, 1, 1, 'n'], ['TRUE', 2, 1, 1, '0'], ['no', 3, 1, 1, '1'], ['False', 4, 1, 1, 'yes'], ['maybe', 5, 1, 1, 'no'], ['yes', 'x', 1, 1, 'no'], ['yes', '-3', 1, 1, 'no']));
  expect(r.counts).toEqual({ ai: 2, other: 2, ignored: 3 });
  expect(r.issues.join(' ')).toContain('3 rows were ignored');
});
test('DM-06 a table with no readable row, and an empty box, have their own states', () => {
  expect(measure(T(['maybe', 'x', 1, 1, 'no'])).state).toBe('no-rows');
  expect(measure('').state).toBe('empty');
  expect(measure(undefined).state).toBe('empty');
});

// ---- the numbers ----
test('DM-10 the middle (median) is used: odd counts take the centre, even counts the mean of the two centres', () => {
  const r = measure(['AI-assisted,Days to merge', 'yes,1', 'yes,9', 'yes,2', 'no,4', 'no,6', 'no,100', 'no,8'].join('\n'));
  expect(row(r, 'days')).toMatchObject({ ai: 2, other: 7 });
});
test('DM-11 review rounds and lines changed use the median too; a blank optional cell is left out, not counted as zero', () => {
  const r = measure(['AI-assisted,Days to merge,Review rounds,Lines changed', 'yes,1,2,100', 'yes,1,,300', 'yes,1,4,200', 'no,1,1,10', 'no,1,1,20'].join('\n'));
  expect(row(r, 'rounds')).toMatchObject({ ai: 3, other: 1 });
  expect(row(r, 'lines')).toMatchObject({ ai: 200, other: 15 });
});
test('DM-12 the share fixed within 7 days counts yes among rows that say yes or no, and shows as a percentage', () => {
  const r = measure(['AI-assisted,Days to merge,Fixed within 7 days', 'yes,1,yes', 'yes,1,no', 'yes,1,', 'yes,1,no', 'yes,1,yes', 'no,1,no', 'no,1,no', 'no,1,no', 'no,1,no', 'no,1,yes'].join('\n'));
  const m = row(r, 'fixed');
  expect(m.ai).toBeCloseTo(0.5);
  expect(m.aiText).toBe('50%');
  expect(m.otherText).toBe('20%');
});
test('DM-13 a number with no data in a group shows none and has no word', () => {
  const r = measure(['AI-assisted,Days to merge,Fixed within 7 days', ...Array.from({ length: 5 }, () => 'yes,1,'), ...Array.from({ length: 5 }, () => 'no,1,no')].join('\n'));
  expect(row(r, 'fixed')).toMatchObject({ aiText: 'none', word: '' });
});
test('DM-14 Lower, Higher and About the same: within 10 percent counts as the same, equal and both zero too', () => {
  const at = (a, o) => row(measure(T(...many('yes', 5, a), ...many('no', 5, o))), 'days').word;
  expect(at(10, 10)).toBe('About the same');
  expect(at(11, 10)).toBe('About the same'); // exactly 10 percent of the larger is 9.1, so 1 of 11 is inside
  expect(at(12, 10)).toBe('Higher');
  expect(at(8, 10)).toBe('Lower');
  expect(at(0, 0)).toBe('About the same');
  expect(at(0, 3)).toBe('Lower');
});
test('DM-15 a group with fewer than 5 changes is shown but not compared, and the notes name the small group', () => {
  const r = measure(T(...many('yes', 4, 2), ...many('no', 5, 3)));
  expect(r.comparable).toBe(false);
  expect(r.metrics.every((m) => m.word === '')).toBe(true);
  expect(r.issues.join(' ')).toContain('AI-assisted (4)');
  const ok = measure(T(...many('yes', 5, 2), ...many('no', 5, 3)));
  expect(ok.comparable).toBe(true);
  expect(ok.issues).toEqual([]);
});
test('DM-16 both groups can be small, and a table with only one group still gives numbers', () => {
  const r = measure(T(...many('yes', 2, 2), ...many('no', 2, 3)));
  expect(r.issues.join(' ')).toContain('AI-assisted (2) and Not AI-assisted (2)');
  const one = measure(T(...many('yes', 6, 2)));
  expect(one.state).toBe('ready');
  expect(row(one, 'days')).toMatchObject({ otherText: 'none', word: '' });
});
test('DM-17 more than 500 rows are cut and said', () => {
  const rows = Array.from({ length: LIMITS.rows + 20 }, (_, i) => ['yes', 1 + (i % 3), 1, 1, 'no']);
  const r = measure(T(...rows));
  expect(r.counts.ai).toBe(LIMITS.rows);
  expect(r.issues.join(' ')).toContain('first 500 rows');
});
test('DM-18 the Markdown has the counts, the table, the not-the-cause line and the notes', () => {
  const md = measure(EXAMPLES[0].table).markdown;
  expect(md.startsWith('# AI Delivery Metrics\n\n6 AI-assisted · 6 not AI-assisted')).toBe(true);
  expect(md).toContain('| Days to Merge | 4.5 | 2 | Higher |');
  expect(md).toContain('| Fixed Within 7 Days | 17% | 33% | Lower |');
  expect(md).toContain('They do not show why the groups differ.');
  expect(measure(EXAMPLES[2].table).markdown).toContain('Not compared');
});
test('DM-21 a Fixed within 7 days header before Days to merge is not taken as the days column, in any column order', () => {
  const rows = [...Array.from({ length: 5 }, () => 'no,4,yes'), ...Array.from({ length: 5 }, () => 'yes,2,no')];
  const r = measure(['Fixed within 7 days,Days to merge,AI-assisted', ...rows].join('\n'));
  expect(r.state).toBe('ready');
  expect(r.counts).toMatchObject({ ai: 5, other: 5, ignored: 0 });
  expect(row(r, 'days')).toMatchObject({ ai: 4, other: 2 });
  expect(row(r, 'fixed')).toMatchObject({ aiText: '0%', otherText: '100%' });
});
test('DM-22 Reverted or Failed columns are not read as fixed within 7 days, and Team size is not lines changed', () => {
  const r = measure('AI-assisted,Days to merge,Reverted?,Team size\nyes,1,yes,5\nno,1,no,5');
  expect(r.metrics.map((m) => m.key)).toEqual(['days']);
});
test('DM-23 unreadable optional cells are counted in a note, and a number resting on fewer than 5 rows is not compared', () => {
  const rows = [...Array.from({ length: 5 }, (_, i) => `yes,2,${i === 0 ? '3' : 'n/a'}`), ...Array.from({ length: 5 }, () => 'no,2,3')];
  const r = measure(['AI-assisted,Days to merge,Review rounds', ...rows].join('\n'));
  expect(r.issues.join(' ')).toContain('4 review rounds cells were not readable');
  expect(row(r, 'rounds')).toMatchObject({ aiN: 1, word: '' });
  expect(row(r, 'days').word).toBe('About the same');
});
test('DM-24 a BOM before the header is ignored', () => {
  expect(measure('\uFEFFAI-assisted,Days to merge\nyes,1').state).toBe('ready');
});
test('DM-19 odd input never throws; prototype-like text is only text', () => {
  for (const x of [undefined, null, 5, [], {}, 'a', ',,,\n,,,', 'AI,days\n__proto__,constructor', 'AI-assisted,Days to merge\n__proto__,1']) expect(() => measure(x)).not.toThrow();
  expect({}.polluted).toBeUndefined();
});
test('DM-20 the three examples give the saved reading', () => {
  expect(EXAMPLES.map((e) => { const r = measure(e.table); return [r.counts.ai, r.counts.other, r.comparable, r.metrics.map((m) => m.word).join('/')]; })).toEqual([
    [6, 6, true, 'Higher/Higher/Higher/Lower'],
    [5, 5, true, 'About the same/About the same/About the same/About the same'],
    [2, 6, false, '///'],
  ]);
});

test.describe('the AI Delivery Metrics screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/delivery-metrics'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('DM-30 it opens on a worked example: six and six changes, four numbers, each with a word', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('AI Delivery Metrics');
    await expect(page.getByTestId('dm-verdict')).toContainText('6 AI-assisted');
    await expect(page.getByTestId('dm-row')).toHaveCount(4);
    await expect(page.getByTestId('dm-row').first()).toContainText('Days to Merge');
    await expect(page.getByTestId('dm-row').first()).toContainText('Higher');
    await expect(page.getByTestId('dm-row').last()).toContainText('Lower');
  });
  test('DM-31 the page never says AI is the cause', async ({ page }) => {
    await expect(page.getByTestId('dm-note')).toHaveText('These numbers describe the changes pasted here. They do not show why the groups differ.');
  });
  test('DM-32 editing the table re-measures at once', async ({ page }) => {
    await page.locator('#table').fill(['AI-assisted,Days to merge', ...Array.from({ length: 5 }, () => 'yes,2'), ...Array.from({ length: 5 }, () => 'no,2')].join('\n'));
    await expect(page.getByTestId('dm-row')).toHaveCount(1);
    await expect(page.getByTestId('dm-row')).toContainText('About the same');
    await expect(page.getByTestId('dm-issues')).toContainText('no review rounds column');
  });
  test('DM-33 an empty box and a bad header show a plain message and nothing to copy', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByTestId('dm-status')).toHaveText('Paste a table of changes to see the numbers.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await page.locator('#table').fill('Change,Days\nC-1,3');
    await expect(page.getByTestId('dm-issues')).toContainText('needs a column for AI-assisted');
  });
  test('DM-34 Try Another Example cycles the three; the third says the groups are not compared', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('dm-row').first()).toContainText('About the same');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('dm-verdict')).toContainText('not compared');
    await expect(page.getByTestId('dm-issues')).toContainText('Fewer than 5 changes');
    await expect(page.getByTestId('dm-row').first()).toContainText('Not compared');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('dm-row').first()).toContainText('Higher');
  });
  test('DM-35 Undo brings back the table after Clear or a new example', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#table')).toHaveValue(/Change,AI-assisted/);
  });
  test('DM-36 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/delivery-metrics'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# AI Delivery Metrics')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('ai-delivery-metrics.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('DM-37 the table is kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#table').fill('AI-assisted,Days to merge\nyes,3');
    await page.reload();
    await expect(page.locator('#table')).toHaveValue('AI-assisted,Days to merge\nyes,3');
    expect(sent).toEqual([]);
  });
  test('DM-38 a hand-edited or broken saved draft still opens', async ({ page }) => {
    for (const bad of ['{"table":5,"at":"x"}', '{"table":null}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:delivery.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('AI Delivery Metrics');
    }
  });
  test('DM-39 no accessibility violations in either theme, compared and not compared, and no sideways scroll at phone width', async ({ page }) => {
    for (const round of ['compared', 'small']) {
      if (round === 'small') { await page.getByRole('button', { name: 'Try Another Example' }).click(); await page.getByRole('button', { name: 'Try Another Example' }).click(); }
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('DM-40 it works from the keyboard: the box and the buttons', async ({ page }) => {
    await page.locator('#table').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeFocused();
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('dm-row').first()).toContainText('About the same');
  });
});
