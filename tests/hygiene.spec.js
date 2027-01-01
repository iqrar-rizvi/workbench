import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseTable, parseDate, parseRequired, readIssues, group, check, WEIGHT, LIMITS, EXAMPLES } from '../src/apps/workflow-hygiene/logic.mjs';

const HEAD = 'Key,Summary,Type,Status,Assignee,Priority,Created,Updated,Resolution';
const one = (row, opts = {}) => check(`${HEAD}\n${row}`, { asOf: '2026-12-30', ...opts });
const ids = (r, i = 0) => r.items[i].findings.map((f) => f.id);
const GOOD = 'A-1,Fix it,Bug,In Progress,Priya,High,2026-12-01,2026-12-28,';

// ---- the readers ----
test('WH-01 a CSV keeps commas, doubled quotes and line breaks inside quotes, and skips blank lines and a byte-order mark', () => {
  const t = parseTable('\uFEFFa,b,c\n"x, y","say ""hi""","two\nlines"\n\n1,2,3\r\n');
  expect(t.rows).toEqual([['a', 'b', 'c'], ['x, y', 'say "hi"', 'two\nlines'], ['1', '2', '3']]);
  expect(t.unclosed).toBe(false);
  expect(parseTable('a,b\n"open,cell').unclosed).toBe(true);
  expect(parseTable(null).rows).toEqual([]);
});
test('WH-02 a tab-separated paste from a spreadsheet is read the same way, and a comma inside a tab cell stays', () => {
  expect(parseTable('Key\tSummary\nA-1\tFix, then test').rows).toEqual([['Key', 'Summary'], ['A-1', 'Fix, then test']]);
});
test('WH-03 dates: 2026-12-28 with or without a time, and 28/Dec/26 or 28/Dec/2026; a day that does not exist or other text is not a date', () => {
  const d = parseDate('2026-12-28');
  expect(parseDate('2026-12-28T10:15:00Z')).toBe(d);
  expect(parseDate('2026-12-28 10:15')).toBe(d);
  expect(parseDate('28/Dec/26 10:15 AM')).toBe(d);
  expect(parseDate('28/dec/2026')).toBe(d);
  expect(parseDate('2026-12-29') - d).toBe(1);
  for (const bad of ['', 'soon', '2026-02-30', '2026-13-01', '31/Foo/26', '12/28/2026']) expect(parseDate(bad), bad).toBeNull();
});
test('WH-04 columns are found by name in any case, with the usual alternatives, and the issues are read from the rows below the heading', () => {
  const r = readIssues('Issue key,TITLE,Issue Type,Status,Owner,priority,Created,Last Updated,Resolution\nA-1,Fix,Bug,Done,Me,High,2026-12-01,2026-12-02,Done');
  expect(r.columns).toEqual({ key: 0, summary: 1, type: 2, status: 3, assignee: 4, priority: 5, created: 6, updated: 7, resolution: 8 });
  // A Jira Resolved column is a date, not a resolution, so it is not read as one.
  expect(readIssues('Key,Status,Resolved\nA-1,Done,2026-12-01').columns.resolution).toBeUndefined();
  expect(r.issues[0]).toMatchObject({ key: 'A-1', summary: 'Fix', assignee: 'Me', line: 2 });
});
test('WH-05 statuses sort into done, active or waiting by name, in any case, and an unknown status counts as waiting', () => {
  for (const s of ['Done', 'CLOSED', "Won't Do", 'Resolved']) expect(group(s), s).toBe('done');
  for (const s of ['In Progress', 'in review', 'Blocked']) expect(group(s), s).toBe('active');
  for (const s of ['To Do', 'Backlog', 'Open', 'Something new', '']) expect(group(s), s).toBe('waiting');
});
test('WH-06 required fields are a comma list with blanks and repeats removed', () => {
  expect(parseRequired(' Priority, Type ,, priority;Labels')).toEqual(['Priority', 'Type', 'priority', 'Labels']);
  expect(parseRequired(null)).toEqual([]);
});

// ---- the findings ----
test('WH-10 an issue that follows every rule has no findings', () => {
  const r = one(GOOD);
  expect(r.items[0].findings).toEqual([]);
  expect(r.counts).toEqual({ issues: 1, clean: 1, flagged: 0, findings: 0 });
});
test('WH-11 work in progress with nobody assigned is a finding; a to-do or done issue with nobody assigned is not', () => {
  expect(ids(one('A-1,Fix it,Bug,In Progress,,High,2026-12-01,2026-12-28,'))).toEqual(['owner']);
  expect(ids(one('A-1,Fix it,Bug,In Review,,High,2026-12-01,2026-12-28,'))).toEqual(['owner']);
  expect(ids(one('A-1,Fix it,Bug,To Do,,High,2026-12-01,2026-12-28,'))).toEqual([]);
  expect(ids(one('A-1,Fix it,Bug,Done,,High,2026-12-01,2026-12-28,Done'))).toEqual([]);
});
test('WH-12 stale means more days than the limit: exactly the limit passes, one more is a finding, and only work in progress can be stale', () => {
  const at = (u) => `A-1,Fix it,Bug,In Progress,Priya,High,2026-11-01,${u},`;
  expect(ids(one(at('2026-12-16')))).toEqual([]);
  expect(ids(one(at('2026-12-15')))).toEqual(['stale']);
  expect(one(at('2026-12-15')).items[0].findings[0].text).toBe('In Progress but last updated 15 days before 2026-12-30, more than the 14-day limit.');
  expect(ids(one(at('2026-12-15'), { staleDays: 20 }))).toEqual([]);
  expect(ids(one('A-1,Fix it,Bug,To Do,,High,2026-10-01,2026-10-02,'))).toEqual([]);
});
test('WH-13 done with no resolution is a finding, and a resolution on open work is a finding too', () => {
  expect(ids(one('A-1,Fix it,Bug,Done,Priya,High,2026-12-01,2026-12-02,'))).toEqual(['resolution']);
  expect(ids(one('A-1,Fix it,Bug,To Do,Priya,High,2026-12-01,2026-12-02,Fixed'))).toEqual(['reopened']);
  expect(ids(one('A-1,Fix it,Bug,In Progress,Priya,High,2026-12-01,2026-12-28,Done'))).toEqual(['reopened']);
});
test('WH-14 a required field that is empty is named; the default is Priority and Type, and the list can be changed', () => {
  expect(one('A-1,Fix it,,In Progress,Priya,,2026-12-01,2026-12-28,').items[0].findings[0].text).toBe('Empty required fields: Priority, Type.');
  expect(ids(one('A-1,Fix it,,In Progress,Priya,High,2026-12-01,2026-12-28,', { required: 'Summary' }))).toEqual([]);
  expect(ids(one('A-1,,Bug,In Progress,Priya,High,2026-12-01,2026-12-28,', { required: 'Summary' }))).toEqual(['fields']);
});
test('WH-15 a required field with no column is said once for the page, not once for each issue', () => {
  const r = one(GOOD, { required: 'Priority, Labels' });
  expect(r.items[0].findings).toEqual([]);
  expect(r.issues).toContain('There is no column called Labels, so that required field was not checked.');
});
test('WH-16 updated before created, and a date that cannot be read, are findings that say which', () => {
  expect(one('A-1,Fix it,Bug,To Do,Priya,High,2026-12-10,2026-12-01,').items[0].findings[0].text).toBe('Updated 2026-12-01 is before created 2026-12-10.');
  expect(one('A-1,Fix it,Bug,To Do,Priya,High,yesterday,2026-12-01,').items[0].findings[0].text).toBe('A date cannot be read: created "yesterday". Use 2026-12-28 or 28/Dec/26.');
});
test('WH-17 a key on two rows is a finding on both, naming the lines; capitals do not hide it', () => {
  const r = check(`${HEAD}\n${GOOD}\na-1,Copy,Bug,Done,Priya,High,2026-12-01,2026-12-02,Done`, { asOf: '2026-12-30' });
  expect(r.items.map((i) => i.findings.map((f) => f.id))).toEqual([['duplicate'], ['duplicate']]);
  expect(r.items.find((i) => i.name === 'A-1').findings[0].text).toBe('The key A-1 is on 2 rows (lines 2, 3).');
});
test('WH-18 the findings of an issue are worst first, and the score is the sum of their weights', () => {
  const r = one('A-1,Fix it,,In Progress,,,2026-10-01,2026-10-02,Done');
  expect(ids(r)).toEqual(['owner', 'stale', 'reopened', 'fields']);
  expect(r.items[0].score).toBe(WEIGHT.owner + WEIGHT.stale + WEIGHT.reopened + WEIGHT.fields);
});

// ---- the report ----
test('WH-20 the worked examples give exactly the written results', () => {
  const m = check(EXAMPLES[0].csv);
  expect(m.counts).toEqual({ issues: 12, clean: 2, flagged: 10, findings: 10 });
  expect(m.byCheck).toEqual({ owner: 1, stale: 1, resolution: 1, reopened: 1, fields: 3, dates: 1, duplicate: 2 });
  expect(m.asOf).toBe(parseDate('2026-12-30'));
  expect(check(EXAMPLES[1].csv).counts).toEqual({ issues: 6, clean: 6, flagged: 0, findings: 0 });
  const n = check(EXAMPLES[2].csv);
  expect(n.counts).toEqual({ issues: 5, clean: 0, flagged: 5, findings: 13 });
  expect(n.items[0].name).toBe('HD-301');
});
test('WH-21 with no as-of date the newest date in the export is today, and a date you give wins; one that cannot be read is said', () => {
  const csv = `${HEAD}\nA-1,Fix it,Bug,In Progress,Priya,High,2026-12-01,2026-12-20,`;
  expect(check(csv).asOf).toBe(parseDate('2026-12-20'));
  expect(check(csv).asOfText).toBe('2026-12-20');
  expect(check(csv).counts.flagged).toBe(0);
  expect(check(csv, { asOf: '2027-01-15' }).counts.flagged).toBe(1);
  const bad = check(csv, { asOf: 'soon' });
  expect(bad.asOf).toBe(parseDate('2026-12-20'));
  expect(bad.issues).toEqual(['The as-of date "soon" could not be read (write it like 2026-12-30), so the newest date in the export was used.']);
});
test('WH-22 the same export always gives the same report, whatever the order of the rows', () => {
  const lines = EXAMPLES[0].csv.split('\n');
  const a = check(EXAMPLES[0].csv).markdown;
  expect(check([lines[0], ...lines.slice(1).reverse()].join('\n')).markdown.replace(/lines \d+, \d+/g, 'lines x')).toBe(a.replace(/lines \d+, \d+/g, 'lines x'));
});
test('WH-23 a missing Assignee, Updated or Resolution column says which checks were not run, instead of passing them', () => {
  const r = check('Key,Status\nA-1,In Progress\nA-2,Done', {});
  expect(r.counts).toEqual({ issues: 2, clean: 2, flagged: 0, findings: 0 });
  expect(r.issues[0]).toBe('Not checked: No owner (no Assignee or Owner column); Stale (no Updated column); Resolution checks (no Resolution column).');
});
test('WH-24 no Key or Status column gives the empty state and names the headings it found', () => {
  const r = check('Title,Owner\nA,B');
  expect(r.state).toBe('empty');
  expect(r.issues).toEqual(['The first row must be a heading row with at least a Key and a Status column. It has: Title, Owner.']);
  expect(check('')).toMatchObject({ state: 'empty', markdown: '' });
  expect(check(null).state).toBe('empty');
});
test('WH-25 too many issues and an unclosed quote are said out loud, and only the allowed part is used', () => {
  const many = Array.from({ length: LIMITS.issues + 3 }, (_, i) => `K-${i},S,Bug,To Do,Me,High,2026-12-01,2026-12-02,`).join('\n');
  const r = check(`${HEAD}\n${many}`);
  expect(r.items).toHaveLength(LIMITS.issues);
  expect(r.issues).toEqual([`Only the first ${LIMITS.issues} issues were checked.`]);
  expect(check(`${HEAD}\nA-1,"open,Bug`).issues[0]).toBe('A quote was opened and never closed, so the last cell runs to the end of the text.');
});
test('WH-26 the markdown has the summary, the count for each check, an empty box with the findings of each flagged issue, and the clean keys', () => {
  const md = check(EXAMPLES[0].csv).markdown;
  expect(md.startsWith('# Workflow Hygiene Check\n\n12 issues: 2 clean, 10 with findings (10 in all). As of 2026-12-30, stale means more than 14 days.')).toBe(true);
  expect(md).toContain('- No owner: 1 issue\n');
  expect(md).toContain('- [ ] HD-102 Add audit log export (In Progress): 1 finding\n  - In Progress with nobody assigned.');
  expect(md.endsWith('Clean: HD-101, HD-105')).toBe(true);
});
test('WH-27 a heading that names the same column twice uses the first, and a cell is cut at a sensible length', () => {
  const r = readIssues(`Key,Key,Status,Summary\nA-1,B-1,Done,${'x'.repeat(200)}`);
  expect(r.issues[0].key).toBe('A-1');
  expect(r.issues[0].summary.length).toBeLessThanOrEqual(90);
});

// ---- the screen ----
test.describe('the Workflow Hygiene Check screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/workflow-hygiene-check'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('WH-40 it opens on a worked example: two of twelve issues clean, the worst first', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Workflow Hygiene Check');
    await expect(page.getByTestId('hygiene-verdict')).toContainText('2 of 12 issues are clean');
    await expect(page.getByTestId('hygiene-card')).toHaveCount(10);
    await expect(page.getByTestId('hygiene-card').first()).toContainText('HD-102');
    await expect(page.getByTestId('hygiene-clean')).toHaveText('Clean: HD-101, HD-105');
    await expect(page.locator('#asof-h')).toContainText('(2026-12-30 now)');
  });
  test('WH-41 each check has a count, and each finding says what is wrong in words with a mark hidden from screen readers', async ({ page }) => {
    await expect(page.getByTestId('hygiene-counts').locator('li')).toHaveCount(7);
    await expect(page.getByTestId('hygiene-counts').locator('li[data-id="fields"] b')).toHaveText('3');
    const f = page.getByTestId('hygiene-card').first().getByTestId('hygiene-finding');
    await expect(f).toContainText('No owner: In Progress with nobody assigned.');
    await expect(f.locator('.mark')).toHaveAttribute('aria-hidden', 'true');
  });
  test('WH-42 editing the export, the stale days, the as-of date or the required fields re-checks at once', async ({ page }) => {
    await page.locator('#days').fill('100');
    await expect(page.getByTestId('hygiene-counts').locator('li[data-id="stale"] b')).toHaveText('0');
    await page.locator('#days').fill('14');
    await page.locator('#asof').fill('2027-03-01');
    await expect(page.getByTestId('hygiene-counts').locator('li[data-id="stale"] b')).not.toHaveText('0');
    await page.locator('#required').fill('Summary');
    await expect(page.getByTestId('hygiene-counts').locator('li[data-id="fields"] b')).toHaveText('0');
    await page.locator('#csv').fill('Key,Status,Assignee\nA-1,In Progress,');
    await expect(page.getByTestId('hygiene-finding')).toContainText('nobody assigned');
  });
  test('WH-43 an empty box shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#csv').fill('');
    await expect(page.getByTestId('hygiene-status')).toHaveText('Paste an issue export with a heading row to check it.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('WH-44 Try Another Example cycles the three, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('hygiene-verdict')).toContainText('6 of 6 issues are clean');
    await expect(page.getByTestId('hygiene-card')).toHaveCount(0);
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('hygiene-verdict')).toContainText('0 of 5 issues are clean');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('hygiene-verdict')).toContainText('2 of 12 issues are clean');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#csv')).toHaveValue(/HD-101/);
  });
  test('WH-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/workflow-hygiene-check'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Workflow Hygiene Check')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('workflow-hygiene-check.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('WH-46 a CSV file can be loaded, and a file over the size limit is refused with a plain message', async ({ page }) => {
    await page.getByTestId('file-csv').setInputFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from('Key,Status,Assignee\nZ-9,In Progress,\n') });
    await expect(page.getByTestId('hygiene-note')).toHaveText('Loaded export.csv.');
    await expect(page.getByTestId('hygiene-card').first()).toContainText('Z-9');
    await page.getByTestId('file-csv').setInputFiles({ name: 'big.csv', mimeType: 'text/csv', buffer: Buffer.alloc(LIMITS.bytes + 10, 97) });
    await expect(page.getByTestId('hygiene-note')).toContainText('is larger than 2 MB');
    await expect(page.locator('#csv')).toHaveValue(/Z-9/);
  });
  test('WH-47 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#csv').fill('Key,Status\nK-1,Done');
    await page.reload();
    await expect(page.locator('#csv')).toHaveValue('Key,Status\nK-1,Done');
    expect(sent).toEqual([]);
    for (const bad of ['{"csv":5,"days":null,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:hygiene.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Workflow Hygiene Check');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`WH-48.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('WH-48.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('WH-49 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('hygiene-verdict')).toContainText('6 of 6 issues are clean');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
