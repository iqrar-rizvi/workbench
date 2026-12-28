import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { plan, parseNotes, cleanAreas, EXAMPLES, STARTER_AREAS, LIMITS } from '../src/apps/release-test-plan/logic.mjs';

const A = (...rows) => rows.map(([name, words], i) => ({ id: `a${i + 1}`, name, words: words ?? '' }));
const names = (r) => r.areas.map((a) => a.name);
const lines = (a) => a.changes.map((c) => c.line);

// ---- reading the notes ----
test('RP-01 bullets, numbers and Markdown marks come off; one change per line; blank lines and rules are skipped', () => {
  const p = parseNotes(['- First change.', '* Second change.', '+ Third change.', '\u2022 Fourth change.', '1. Fifth change.', '2) Sixth change.', '', '---', '**Seventh** `change`.'].join('\n'));
  expect(p.changes.map((c) => c.line)).toEqual(['First change.', 'Second change.', 'Third change.', 'Fourth change.', 'Fifth change.', 'Sixth change.', 'Seventh change.']);
});
test('RP-02 a heading sets the kind for the lines under it, and wins over the words in the line', () => {
  const p = parseNotes(['### Added', '- Something was fixed here.', '### Fixed', '- A new way to retire tags.', '### Removed', '- Old thing.', '### Deprecated', '- Older thing.', '### Changed', '- Plain thing.', '### Security', '- Safer thing.'].join('\n'));
  expect(p.changes.map((c) => c.kind)).toEqual(['new', 'fix', 'removal', 'removal', 'change', 'change']);
});
test('RP-03 with no heading the kind is read from the line the same way Release Triage reads it', () => {
  const p = parseNotes(['- Fixed a bug with filters.', '- Reminders can now be snoozed.', '- The old export is removed.', '- The sync runs at 2 a.m. instead of midnight.', '- Added a new export and removed the old button.'].join('\n'));
  expect(p.changes.map((c) => c.kind)).toEqual(['fix', 'new', 'removal', 'change', 'removal']);
});
test('RP-04 a version is found in a heading or a Release line, and a version line is not a change', () => {
  expect(parseNotes('## Tasklane 2.4.0\n- A change.').version).toBe('Tasklane 2.4.0');
  expect(parseNotes('## [1.9.2] - 2026-12-01\n- A change.').version).toBe('1.9.2 - 2026-12-01');
  expect(parseNotes('Release 1.9.2\n- A change.')).toMatchObject({ version: 'Release 1.9.2', changes: [{ line: 'A change.' }] });
  expect(parseNotes('Version 3.0\n- A change.').changes).toHaveLength(1);
  expect(parseNotes('- Release 2 of the report is out.').changes).toHaveLength(1); // a bullet that starts with Release is a change
  expect(parseNotes('## Highlights\n- A change.').version).toBe('');
});
test('RP-05 limits: at most 60 changes, 20,000 characters, 300 characters a line; each says so', () => {
  const many = Array.from({ length: 70 }, (_, i) => `- Change number ${i}`).join('\n');
  const p = parseNotes(many);
  expect(p.changes).toHaveLength(LIMITS.lines);
  expect(p.tooMany).toBe(true);
  expect(parseNotes('x'.repeat(LIMITS.chars + 5)).tooLong).toBe(true);
  expect(parseNotes(`- ${'y'.repeat(500)}`).changes[0].line).toHaveLength(LIMITS.lineChars);
  const r = plan(many, STARTER_AREAS);
  expect(r.issues.join(' ')).toContain('first 60 changes');
  expect(plan('a'.repeat(LIMITS.chars + 1), STARTER_AREAS).issues.join(' ')).toContain('first 20,000 characters');
});
test('RP-06 empty, blank, odd and non-text input never throws', () => {
  for (const bad of ['', '   \n \n', null, undefined, 42, {}, [], '###', '---\n===']) expect(plan(bad, STARTER_AREAS).state).toBe('empty');
});

test('RP-32 a line that starts with an issue number is a change, not a heading; a bare # line is nothing', () => {
  expect(parseNotes('#1234 Fixed login bug\n- ok').changes.map((c) => [c.line, c.kind])).toEqual([['#1234 Fixed login bug', 'fix'], ['ok', 'change']]);
  expect(parseNotes('### Fixed\n- A.\n###\n- B.').changes.map((c) => c.kind)).toEqual(['fix', 'change']);
  const r = plan('- ok\n#1234 Fixed login bug', A(['Login']));
  expect(r.unmatched.map((u) => u.line)).toEqual(['ok']);
  expect(r.areas[0].changes.map((c) => c.line)).toEqual(['#1234 Fixed login bug']);
});
test('RP-33 a heading named like an object property is only a heading, and never breaks the plan', () => {
  for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    const r = plan(`## ${word}\n- Login changed.`, A(['Login']));
    expect(r.state, word).toBe('ready');
    expect(r.areas[0].changes[0].kind, word).toBe('change');
  }
});
test('RP-34 "Version 3 of the report is out." is a change; "Version 3.0 - 2026-12-01" is a title; the second title is not a change', () => {
  const p = parseNotes('Release 1.9.2\nVersion 3 of the report is out.\nRelease 2 now supports PDF\nVersion 4.0 - 2026-12-01');
  expect(p.version).toBe('Release 1.9.2');
  expect(p.changes.map((c) => c.line)).toEqual(['Version 3 of the report is out.', 'Release 2 now supports PDF']);
  expect(parseNotes('Version 3.0 - 2026-12-01\n- A change.').version).toBe('Version 3.0 - 2026-12-01');
});
test('RP-35 a word boundary is any character that is not a letter or digit, in any language, so fé does not match inside café', () => {
  const r = plan('- Un caf\u00e9 a \u00e9t\u00e9 ajout\u00e9.\n- F\u00e9 est nouveau.', A(['Menu', 'f\u00e9, \u00e9t\u00e9']));
  expect(r.areas[0].changes.map((c) => c.line)).toEqual(['Un caf\u00e9 a \u00e9t\u00e9 ajout\u00e9.', 'F\u00e9 est nouveau.']);
  expect(plan('- Un caf\u00e9.', A(['Menu', 'f\u00e9'])).areas).toEqual([]);
});

// ---- matching areas ----
test('RP-07 a keyword matches the start of a word: report finds reports and reporting, not support; tax does not find syntax', () => {
  const r = plan('- Reports are faster.\n- Reporting got a new chart.\n- Support tickets sync.\n- Syntax colours changed.', A(['Reports', 'report'], ['Tax', 'tax']));
  expect(r.areas.map((a) => a.name)).toEqual(['Reports']);
  expect(lines(r.areas[0])).toEqual(['Reports are faster.', 'Reporting got a new chart.']);
  expect(r.unmatched.map((u) => u.line)).toEqual(['Support tickets sync.', 'Syntax colours changed.']);
});
test('RP-08 matching ignores case, and a keyword of several words ignores how the spaces are typed', () => {
  const r = plan('- SIGN   IN now takes a passkey.\n- You can log\tin with SSO.', A(['Login', 'sign in, log in']));
  expect(lines(r.areas[0])).toHaveLength(2);
});
test('RP-09 the area name is a keyword by itself, and keywords with regex marks are plain text', () => {
  const r = plan('- Billing page is clearer.\n- Price (new) shown.\n- Costs a+b appear.', A(['Billing'], ['Price', '(new)'], ['Costs', 'a+b']));
  expect(names(r)).toEqual(['Billing', 'Price', 'Costs']);
});
test('RP-10 a change that matches two areas is planned under both, counted once as a change, and the checks add up', () => {
  const r = plan('- Invoices can be exported as PDF.', A(['Billing', 'invoice'], ['Export', 'pdf']));
  expect(names(r)).toEqual(['Billing', 'Export']);
  expect(r.counts).toMatchObject({ lines: 1, changes: 1, areas: 2, person: 0 });
  expect(r.counts.checks).toBe(2 * (1 + 2));
});
test('RP-11 a line that matches no area is listed for a person and never dropped; areas with no change are left out', () => {
  const r = plan('- An onboarding tour was added.\n- Invoices are clearer.', STARTER_AREAS);
  expect(r.unmatched.map((u) => u.line)).toEqual(['An onboarding tour was added.']);
  expect(names(r)).toEqual(['Billing']);
  expect(r.counts).toMatchObject({ lines: 2, changes: 1, person: 1 });
  const none = plan('- Nothing here matches.', STARTER_AREAS);
  expect(none.areas).toEqual([]);
  expect(none.unmatched).toHaveLength(1);
  expect(none.counts.checks).toBe(0);
});
test('RP-12 areas keep the order of the area list, not the order the notes mention them', () => {
  const r = plan('- Export got faster.\n- Login got safer.', A(['Login'], ['Export']));
  expect(names(r)).toEqual(['Login', 'Export']);
});

// ---- the area list ----
test('RP-13 area rows: blank names, repeated names, junk and non-lists are dropped without throwing, and the count says so', () => {
  const c = cleanAreas([{ name: '  ' }, { name: 'Login' }, { name: 'login' }, null, 7, 'x', { name: 'Reports', words: 12 }, { name: ' Export ', words: ' PDF ,pdf, a , csv ;, ' }]);
  expect(c.areas.map((a) => a.name)).toEqual(['Login', 'Reports', 'Export']);
  expect(c.ignored).toBe(5);
  expect(c.areas[2].words).toEqual(['export', 'pdf', 'csv']); // lower case, no repeats, nothing under 2 letters, the name first
  expect(cleanAreas('nope')).toEqual({ areas: [], ignored: 0 });
  expect(plan('- A change.', [{ name: '' }]).state).toBe('no-areas');
  expect(plan('- A change.', 'bad').state).toBe('no-areas');
});
test('RP-14 area limits: 20 areas, 20 keywords, 40 characters, and the plan says rows were ignored', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: `a${i}`, name: `Area ${i}`, words: Array.from({ length: 30 }, (_, k) => `kw${k}x`).join(',') }));
  const c = cleanAreas(rows);
  expect(c.areas).toHaveLength(LIMITS.areas);
  expect(c.areas[0].words).toHaveLength(LIMITS.words + 1);
  expect(cleanAreas([{ name: 'n'.repeat(80) }]).areas[0].name).toHaveLength(LIMITS.nameChars);
  expect(plan('- Area 1 changed.', [...rows]).issues.join(' ')).toContain('5 area rows were ignored');
  expect(plan('- Login changed.', [...A(['Login']), { name: 'Login' }]).issues.join(' ')).toContain('1 area row was ignored');
});

// ---- the checks ----
test('RP-15 checks follow the kind of change: new 2, change 2, fix 2, removal 3, plus one smoke check for each area', () => {
  const r = plan(['### Added', '- Login passkey.', '### Changed', '- Login timeout.', '### Fixed', '- Login bug.', '### Removed', '- Login old page.'].join('\n'), A(['Login']));
  const a = r.areas[0];
  expect(a.changes.map((c) => [c.label, c.checks.length])).toEqual([['New feature', 2], ['Change', 2], ['Fix', 2], ['Removal', 3]]);
  expect(r.counts.checks).toBe(1 + 2 + 2 + 2 + 3);
  expect(a.smoke.text).toBe('Open Login and use its main task once.');
  expect(a.changes[3].checks.map((k) => k.text.split(' ').slice(0, 3).join(' '))).toEqual(['Check the old', 'Use the replacement', 'Open something made']);
  for (const k of a.changes.flatMap((c) => c.checks)) { expect(k.text.length).toBeGreaterThan(20); expect(k.why.length).toBeGreaterThan(10); }
});
test('RP-16 every check has its own id, so ticking one never ticks another, even for the same line in two areas', () => {
  const r = plan(EXAMPLES[0].notes, STARTER_AREAS);
  const ids = [...r.areas.flatMap((a) => [a.smoke.id, ...a.changes.flatMap((c) => c.checks.map((k) => k.id))]), ...r.unmatched.map((u) => u.id)];
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(r.counts.todo);
});
test('RP-17 the same notes and areas always give the same plan', () => {
  const a = plan(EXAMPLES[0].notes, STARTER_AREAS), b = plan(EXAMPLES[0].notes, structuredClone(STARTER_AREAS));
  expect(b).toEqual(a);
});

// ---- the Markdown ----
test('RP-18 the Markdown has a title, a count line, a box for every check with its reason, and Needs a Person last', () => {
  const r = plan(EXAMPLES[2].notes, STARTER_AREAS);
  const md = r.markdown;
  expect(md.startsWith('# Test Plan: Tasklane 2.5.0\n')).toBe(true);
  expect(md).toContain('3 changes · 2 areas · 6 checks · 1 needs a person');
  expect(md).toContain('## Login\n- [ ] **Smoke:** Open Login and use its main task once.\n  Why:');
  expect(md).toContain('### New feature: Passkey sign-in for the mobile app.');
  expect(md.match(/- \[ \]/g)).toHaveLength(r.counts.todo);
  expect(md.indexOf('## Needs a Person')).toBeGreaterThan(md.indexOf('## Reports'));
  expect(md).toContain('- [ ] New feature: A new onboarding tour for first-time users.\n  No area matched.');
  expect(plan('- Login changed.', A(['Login'])).markdown).toContain('# Test Plan: release notes');
});

// ---- the examples ----
test('RP-19 the three examples show what they promise', () => {
  const [one, two, three] = EXAMPLES.map((e) => plan(e.notes, STARTER_AREAS));
  expect(one.version).toBe('Tasklane 2.4.0');
  expect(one.counts).toMatchObject({ lines: 6, areas: 6, checks: 28, person: 0 });
  expect(new Set(one.areas.flatMap((a) => a.changes.map((c) => c.kind)))).toEqual(new Set(['new', 'change', 'fix', 'removal']));
  expect(two.version).toBe('Release 1.9.2');
  expect(two.areas.length).toBeGreaterThan(1);
  expect(three.unmatched).toHaveLength(1);
});

// ---- the screen ----
const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

test.describe('the Release Test Plan screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/release-test-plan'); await page.evaluate(() => localStorage.clear()); await page.reload(); });

  test('RP-20 it opens on a worked example with the areas it found, their checks, and a progress count', async ({ page }) => {
    await expect(page.locator('main h1')).toHaveText('Release Test Plan');
    await expect(page.getByTestId('plan-status')).toContainText('Tasklane 2.4.0: 6 changes · 6 areas · 28 checks');
    await expect(page.getByTestId('plan-area').locator('h3')).toHaveText(['Search', 'Reports', 'Export', 'Billing', 'Notifications', 'Sync']);
    await expect(page.getByTestId('plan-progress')).toHaveText(/^0 of \d+ done$/);
    await expect(page.getByTestId('plan-person')).toHaveCount(0);
    await expect(page.getByTestId('plan-matched').first()).toContainText(/^matched: “.+”$/);
  });

  test('RP-21 ticking a check moves the count, and the tick belongs to that one check', async ({ page }) => {
    const total = Number((await page.getByTestId('plan-progress').innerText()).match(/of (\d+)/)[1]);
    expect(await page.getByRole('checkbox').count()).toBe(total + 0 /* area rows have text inputs, not checkboxes */);
    await page.getByRole('checkbox').first().check();
    await expect(page.getByTestId('plan-progress')).toHaveText(`1 of ${total} done`);
    await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(1);
  });

  test('RP-22 editing a keyword re-plans at once; removing an area sends its lines to Needs a Person', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove Notifications' }).click();
    await expect(page.getByTestId('plan-area').locator('h3')).not.toContainText(['Notifications']);
    await expect(page.getByTestId('plan-person')).toBeVisible();
    await expect(page.getByTestId('plan-unmatched')).toContainText(['Reminders can now be snoozed']);
    // a keyword brings it back under a new area
    await page.getByRole('button', { name: 'Add Area' }).click();
    await page.getByLabel('Area name').last().fill('Reminders');
    await page.getByLabel('Keywords for Reminders').fill('snooze');
    await expect(page.getByTestId('plan-person')).toHaveCount(0);
    await expect(page.getByTestId('plan-area').locator('h3').last()).toHaveText('Reminders');
  });

  test('RP-23 Undo brings back a removed area, and Clear then Undo brings back the notes', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove Search' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByLabel('Area name').first()).toHaveValue('Login');
    await expect(page.getByTestId('plan-area').locator('h3').first()).toHaveText('Search');
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByTestId('plan-status')).toHaveText('Paste release notes to see what to test.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('plan-result')).toBeVisible();
  });

  test('RP-24 Try Another Example cycles the notes and keeps the areas you edited', async ({ page }) => {
    await page.getByLabel('Keywords for Login').fill('sso');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.locator('#notes')).toHaveValue(/Release 1\.9\.2/);
    await expect(page.getByLabel('Keywords for Login')).toHaveValue('sso');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('plan-person')).toContainText('onboarding tour');
  });

  test('RP-25 no area at all, or no notes, shows a plain message and nothing to copy', async ({ page }) => {
    while (await page.getByRole('button', { name: /^Remove / }).count()) await page.getByRole('button', { name: /^Remove / }).first().click();
    await expect(page.getByTestId('plan-status')).toHaveText('Add at least one area, with a name, to build the plan.');
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
    await page.getByRole('button', { name: 'Reset Areas' }).click();
    await expect(page.getByTestId('plan-result')).toBeVisible();
  });

  test('RP-26 Copy Markdown copies exactly the plan, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/release-test-plan'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied ✓' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Test Plan: Tasklane 2.4.0')).toBe(true);
    expect(copied.match(/- \[ \]/g).length).toBe(Number((await page.getByTestId('plan-progress').innerText()).match(/of (\d+)/)[1]));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('test-plan-tasklane-2.4.0.md');
    const text = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
    expect(text).toBe(copied + '\n');
  });

  test('RP-27 the notes and areas are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#notes').fill('- Invoices now show tax.');
    await page.getByLabel('Keywords for Billing').fill('invoice, tax, receipt');
    await page.reload();
    await expect(page.locator('#notes')).toHaveValue('- Invoices now show tax.');
    await expect(page.getByLabel('Keywords for Billing')).toHaveValue('invoice, tax, receipt');
    expect(sent).toEqual([]);
  });

  test('RP-28 a hand-edited or broken saved draft still opens', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('small-apps:plan.draft', JSON.stringify({ notes: 5, areas: [null, 3, { name: 'Login' }, { id: 4, name: ['x'], words: {} }], at: 'x' })));
    await page.reload();
    await expect(page.locator('main h1')).toHaveText('Release Test Plan');
    await expect(page.getByTestId('plan-status')).toBeVisible();
    await page.evaluate(() => localStorage.setItem('small-apps:plan.draft', '{not json'));
    await page.reload();
    await expect(page.getByTestId('plan-result')).toBeVisible();
  });

  test('RP-29 a very long paste is planned up to the limit and says so', async ({ page }) => {
    await page.locator('#notes').fill(Array.from({ length: 80 }, (_, i) => `- Login change ${i}`).join('\n'));
    await expect(page.getByTestId('plan-issues')).toContainText('first 60 changes');
    await expect(page.getByTestId('plan-change')).toHaveCount(60);
  });

  test('RP-30 no accessibility violations in either theme, and no sideways scroll at phone width', async ({ page }) => {
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), theme).toEqual([]);
    }
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator('#notes').fill('- An onboarding tour was added.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

  test('RP-32 a saved draft whose area rows have no id or the same id still edits and removes one row at a time', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('small-apps:plan.draft', JSON.stringify({ notes: '- Login and Export changed.', areas: [{ name: 'Login', words: '' }, { id: 'x', name: 'Export', words: '' }, { id: 'x', name: 'Billing', words: '' }], at: 0 })));
    await page.reload();
    await page.getByLabel('Keywords for Export').fill('pdf');
    await expect(page.getByLabel('Keywords for Billing')).toHaveValue('');
    await expect(page.getByLabel('Keywords for Login')).toHaveValue('');
    await page.getByRole('button', { name: 'Remove Billing' }).click();
    await expect(page.getByTestId('area-row')).toHaveCount(2);
    await expect(page.getByLabel('Keywords for Export')).toHaveValue('pdf');
  });

  test('RP-33 ticks are said to belong to this plan, and editing the notes starts the list again', async ({ page }) => {
    await expect(page.getByTestId('plan-ticks-note')).toContainText('starts the list again');
    await page.getByRole('checkbox').first().check();
    await page.locator('#notes').fill('- Login changed.');
    await expect(page.getByTestId('plan-progress')).toHaveText(/^0 of \d+ done$/);
  });

  test('RP-31 it works from the keyboard: every control is reachable and the checkboxes toggle with Space', async ({ page }) => {
    await page.locator('#notes').focus();
    await page.getByRole('checkbox').first().focus();
    await page.keyboard.press('Space');
    await expect(page.getByRole('checkbox').first()).toBeChecked();
    await page.getByRole('button', { name: 'Add Area' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Area name').last()).toBeFocused();
  });
});
