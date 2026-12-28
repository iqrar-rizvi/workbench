import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { triage, kindOf, EXAMPLES } from '../src/apps/release-triage/logic.mjs';

const needed = (r) => r.items.filter((i) => i.needed).map((i) => i.id);

// ---- the rules ----
test('who is affected decides which pieces are needed', () => {
  const s = 'Reminders can now be snoozed.';
  expect(needed(triage(s, ['customers']))).toEqual(['note', 'kb']);
  expect(needed(triage(s, ['support']))).toEqual(['kb', 'macro', 'training']);
  expect(needed(triage(s, ['ops']))).toEqual(['training']);
  expect(needed(triage(s, ['customers', 'support', 'ops']))).toEqual(['note', 'kb', 'macro', 'training']);
});
test('the kind of change is found, and a removal is never read as a fix', () => {
  expect(kindOf('The old export is removed. Fixed the new one.').id).toBe('removal');
  expect(kindOf('Fixed a bug with filters.').id).toBe('fix');
  expect(kindOf('Reminders can now be snoozed.').id).toBe('new');
  expect(kindOf('The sync runs at 2 a.m. instead of midnight.').id).toBe('change');
});
test('an empty summary or no audience gives no checklist', () => {
  expect(triage('   ', ['customers']).state).toBe('empty');
  expect(triage('Something changed.', []).state).toBe('no-audience');
});
test('the Markdown lists what to do with a box each, then what to skip and why', () => {
  const r = triage('Fixed a bug where filters were lost. No change to how they are used.', ['support']);
  expect(r.markdown).toContain('# Release Triage: Fixed a bug where filters were lost.');
  expect(r.markdown).toContain('Type: Fix · Affects: Support');
  expect(r.markdown).toContain('- [ ] **Support macro**');
  expect(r.markdown).toContain('- Release note: Customers are not affected.');
  expect(r.markdown).toContain('Do: Write a reply in three sentences');
  expect(triage('Fixed a bug.', ['customers']).markdown).toContain('Say what was wrong');
  expect(triage('New thing.', ['customers', 'support']).markdown).toMatch(/## Skip\n- Nothing to skip\.|## Skip\n- Training note/);
});
test('no Do line says the same thing twice, for any kind of change', () => {
  for (const s of ['Reminders can now be snoozed.', 'Fixed a bug.', 'The old export is removed.', 'Sync runs at 2 a.m.']) {
    for (const i of triage(s, ['customers', 'support', 'ops']).items) {
      expect(i.start.match(/one sentence/gi) ?? []).toHaveLength(i.id === 'note' ? 1 : 0);
    }
  }
  expect(triage('Reminders can now be snoozed.', ['customers']).markdown).toContain('Do: Keep it to one sentence. Say where to find it and what it does.');
});
test('a long first sentence is shortened in the title only', () => {
  const r = triage(`${'word '.repeat(40)}end.`, ['ops']);
  expect(r.markdown.split('\n')[0].length).toBeLessThanOrEqual(100);
  expect(r.markdown).toContain('...');
});
test('every example gives a checklist', () => {
  for (const e of EXAMPLES) expect(triage(e.summary, e.audiences).state).toBe('ready');
});

// ---- the screen ----
test('it opens with a worked example, not a blank page', async ({ page }) => {
  await page.goto('./#/release-triage');
  await expect(page.getByLabel('Release summary')).toHaveValue(EXAMPLES[0].summary);
  await expect(page.getByTestId('triage-result')).toBeVisible();
  await expect(page.getByTestId('triage-note')).toHaveAttribute('data-needed', 'true');
  await expect(page.getByTestId('triage-training')).toHaveAttribute('data-needed', 'true');
});
test('the boxes change the checklist at once, and Clear then Try Another Example work', async ({ page }) => {
  await page.goto('./#/release-triage');
  await page.getByLabel('Customers').uncheck();
  await expect(page.getByTestId('triage-note')).toHaveAttribute('data-needed', 'false');
  await page.getByLabel('Support', { exact: true }).uncheck();
  await expect(page.getByTestId('triage-status')).toHaveText('Select at least one affected group to build your checklist.');
  await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByLabel('Release summary')).toHaveValue('');
  await expect(page.getByLabel('Release summary')).toBeFocused();
  await expect(page.getByTestId('triage-status')).toHaveText('Write a release summary to see what it needs.');
  await page.getByRole('button', { name: 'Try Another Example' }).click();
  await expect(page.getByLabel('Release summary')).toHaveValue(EXAMPLES[1].summary);
  await page.getByRole('button', { name: 'Try Another Example' }).click();
  await expect(page.getByLabel('Release summary')).toHaveValue(EXAMPLES[2].summary);
});
test('one Copy Markdown button copies the checklist, and the work stays after a reload', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto('./#/release-triage');
  await page.getByLabel('Release summary').fill('The export is removed. Use Reports instead.');
  await page.reload();
  await expect(page.getByLabel('Release summary')).toHaveValue('The export is removed. Use Reports instead.');
  await page.getByRole('button', { name: 'Copy Markdown' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Copied|Select the text/ })).toBeVisible();
  const got = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (got) expect(got).toContain('Type: Removal');
});
test('the prompt holds the summary, who is affected, and only the pieces that are needed', () => {
  const r = triage('Fixed a bug where filters were lost.', ['support']);
  expect(r.prompt).toContain('Release summary: Fixed a bug where filters were lost.');
  expect(r.prompt).toContain('Who is affected: Support');
  expect(r.prompt).toContain('KB article update.');
  expect(r.prompt).toContain('Support macro. Write a reply in three sentences');
  expect(r.prompt).not.toContain('Release note.');
  expect(r.prompt).toContain('instead of guessing');
  expect(triage('', ['support']).prompt).toBeUndefined();
});
test('Copy Prompt copies text, shows only when there is a checklist, and sends nothing out', async ({ page, context }) => {
  const out = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) out.push(r.url()); });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.goto('./#/release-triage');
  const btn = page.getByRole('button', { name: 'Copy Prompt' });
  await expect(btn).toBeVisible();
  await expect(page.getByTestId('copy-note')).toHaveText('Only copies text. Nothing is sent anywhere.');
  await btn.click();
  await expect(page.getByRole('status').filter({ hasText: /Copied|Select the text/ })).toBeVisible();
  const got = await page.evaluate(() => navigator.clipboard.readText()).catch(() => null);
  if (got) expect(got).toContain('Write only these pieces:');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(btn).toHaveCount(0);
  expect(out).toEqual([]);
});
test('Preview prompt starts closed, shows exactly the text Copy Prompt copies, and follows the summary', async ({ page }) => {
  await page.goto('./#/release-triage');
  const view = page.getByTestId('prompt-preview');
  const text = view.getByLabel('Prompt text');
  await expect(view).toBeVisible();
  await expect(view).not.toHaveAttribute('open', /.*/);
  await expect(text).toBeHidden();
  await view.getByText('Preview prompt').click();
  await expect(text).toBeVisible();
  const summary = 'Fixed a bug where saved filters were lost after signing out.';
  await page.getByLabel('Release summary').fill(summary);
  const want = triage(summary, EXAMPLES[0].audiences).prompt;
  await expect(page.getByLabel('Release summary')).toHaveValue(summary);
  await expect(text).toContainText(summary);
  expect(await text.textContent()).toBe(want);
  await page.getByLabel('Release summary').fill('');
  await expect(view, 'hidden with no summary').toHaveCount(0);
  await page.getByLabel('Release summary').fill(summary);
  await expect(text, 'still open after the empty state').toBeVisible();
  const on = page.locator('.pill-toggle input:checked');
  while (await on.count()) await on.first().uncheck({ force: true });
  await expect(view, 'hidden with nobody selected').toHaveCount(0);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(view).toHaveCount(0);
});
test('the preview holds the same text as the rules build for the shown example', async ({ page }) => {
  await page.goto('./#/release-triage');
  const ex = EXAMPLES[0];
  const view = page.getByTestId('prompt-preview');
  await view.getByText('Preview prompt').click();
  expect(await view.getByLabel('Prompt text').textContent()).toBe(triage(ex.summary, ex.audiences).prompt);
});
test('needed pieces come first with real boxes, and skipped pieces sit below with no box', async ({ page }) => {
  await page.goto('./#/release-triage');
  await page.getByLabel('Release summary').fill('Reminders can now be snoozed.');
  await page.getByLabel('Customers').uncheck();
  await page.getByLabel('Support', { exact: true }).uncheck();
  await page.getByLabel('Internal operations').check();
  // Only operations is affected: one needed piece (the training note) at the top, three skipped below.
  await expect(page.locator('.tri li')).toHaveCount(1);
  await expect(page.locator('.tri li').first()).toHaveAttribute('data-testid', 'triage-training');
  const box = page.getByRole('checkbox', { name: 'Training note: mark as done' });
  await expect(box).toBeEnabled();
  await box.check();
  await expect(box).toBeChecked();
  await expect(page.getByRole('heading', { name: 'Skipped for This Change' })).toBeVisible();
  await expect(page.locator('.skipped li')).toHaveCount(3);
  await expect(page.locator('.skipped input')).toHaveCount(0);
  await expect(page.locator('.skipped li').first()).toContainText('Customers are not affected.');
  const needY = (await page.locator('.tri li').boundingBox()).y, skipY = (await page.locator('.skipped li').first().boundingBox()).y;
  expect(needY).toBeLessThan(skipY);
  // With everything needed there is no skipped list at all.
  await page.getByLabel('Customers').check();
  await page.getByLabel('Support', { exact: true }).check();
  await expect(page.locator('.skipped')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Skipped for This Change' })).toHaveCount(0);
});
test('both copy buttons show Copied for a moment, then go back', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  // A fake clock: the "Copied" moment lasts 1.5 seconds, and a busy machine could outlast it between two checks.
  await page.clock.install();
  await page.goto('./#/release-triage');
  await page.clock.pauseAt(Date.now() + 5000);
  const md = page.getByRole('button', { name: 'Copy Markdown' });
  const w = (await md.boundingBox()).width;
  await md.click();
  const done = page.getByRole('button', { name: 'Copied ✓' });
  await expect(done).toHaveCount(1);
  expect(Math.abs((await done.boundingBox()).width - w)).toBeLessThan(1);
  await page.clock.runFor(1000);
  await expect(done, 'still showing before 1.5 seconds').toHaveCount(1);
  await page.clock.runFor(600);
  await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeVisible();
  await page.getByRole('button', { name: 'Copy Prompt' }).click();
  await expect(page.getByRole('button', { name: 'Copied ✓' })).toHaveCount(1);
  await page.clock.runFor(1600);
  await expect(page.getByRole('button', { name: 'Copy Prompt' })).toBeVisible();
});
test('one h1, the Claude note, no sideways scroll at 390px, and nothing is sent out', async ({ page }) => {
  const out = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) out.push(r.url()); });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./#/release-triage');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(page.locator('.page-head')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(out).toEqual([]);
});
for (const scheme of ['light', 'dark']) {
  test(`no serious accessibility problems at the start and with nothing picked (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('./#/release-triage');
    const run = async () => { const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze(); expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]); };
    await run();
    await page.getByRole('button', { name: 'Clear' }).click();
    await run();
  });
}

test('one plain line under the title says what the app is for', async ({ page }) => {
  await page.goto('./#/release-triage');
  await expect(page.locator('.page-head .sub')).toHaveText('Decide which release notes, guides, and replies a change needs.');
});

// ---- the layout ----
test('two panes split about 41 and 59 with one hairline between, one copy strip, items as hairline rows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./#/release-triage');
  const box = (sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const a = await box('.pane.in'), b = await box('.pane.out'), main = await box('.split');
  expect(main.w).toBeLessThanOrEqual(1120);
  expect(a.w / (a.w + b.w)).toBeGreaterThan(0.39);
  expect(a.w / (a.w + b.w)).toBeLessThan(0.43);
  expect(Math.abs(a.y - b.y)).toBeLessThan(1);
  expect(Math.abs(a.h - b.h)).toBeLessThan(1);
  expect(parseFloat(await page.locator('.pane.out').evaluate((e) => getComputedStyle(e).borderLeftWidth))).toBeGreaterThan(0.5);
  expect(await page.locator('.pane.in').evaluate((e) => getComputedStyle(e).borderLeftWidth)).toBe('0px');
  const strip = await box('.copystrip'), md = await page.getByRole('button', { name: 'Copy Markdown' }).boundingBox(), gem = await page.getByRole('button', { name: 'Copy Prompt' }).boundingBox();
  expect(Math.abs(md.y - gem.y), 'both copy buttons sit in one strip').toBeLessThan(2);
  expect(md.y).toBeGreaterThanOrEqual(strip.y - 0.5);
  expect(gem.y + gem.height).toBeLessThanOrEqual(strip.y + strip.h + 0.5);
  expect(await page.locator('.pane-h h2').first().evaluate((e) => getComputedStyle(e).fontSize)).toBe(await page.locator('#out').evaluate((e) => getComputedStyle(e).fontSize));
  const lines = await page.locator('.tri li').evaluateAll((l) => l.map((e) => getComputedStyle(e).borderTopWidth));
  expect(lines.map(parseFloat).every((w) => w > 0.5 && w <= 1)).toBe(true);
  expect(lines).toHaveLength(4);
  expect(await page.locator('.card').count()).toBe(0);
});
test('on a phone the panes stack and Copy Markdown stays in reach while the checklist scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('./#/release-triage');
  const a = await page.locator('.pane.in').boundingBox(), b = await page.locator('.pane.out').boundingBox();
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  await page.getByTestId('triage-training').scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 400);
  const y = (await page.getByRole('button', { name: 'Copy Markdown' }).boundingBox()).y;
  expect(y).toBeGreaterThanOrEqual(0);
  expect(y).toBeLessThan(80);
});

test('the About strip links to the detail page on the portfolio and to the page the app is based on', async ({ page }) => {
  await page.goto('./#/release-triage');
  await expect(page.getByRole('link', { name: /How it decides/ })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/apps/release-triage/');
  await expect(page.getByRole('link', { name: 'Release-to-Knowledge-Base Workflow' })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/enablement/release-to-kb/');
});

test('Who is affected are toggle pills, each checklist row has a Needed or Skipped badge, and one strip holds both copy buttons', async ({ page }) => {
  await page.goto('./#/release-triage');
  const pill = page.getByRole('checkbox', { name: 'Internal operations' });
  await expect(pill).not.toBeChecked();
  await page.locator('.pill-toggle', { hasText: 'Internal operations' }).click();
  await expect(pill).toBeChecked();
  expect(await page.locator('.pill-toggle span').first().evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThan(20);
  await expect(page.locator('.tri .status.need').first()).toHaveText('Needed');
  await expect(page.locator('.copystrip').getByRole('button')).toHaveText(['Copy Markdown', 'Copy Prompt']);
  await page.getByRole('button', { name: 'Copy Prompt' }).click();
  await expect(page.getByRole('button', { name: 'Copied ✓' })).toBeVisible();
  const skipped = page.locator('.skipped .status.skip');
  if (await skipped.count()) await expect(skipped.first()).toHaveText('Skipped');
});

test('the opening verb decides the type, so a fix that mentions a removal is a fix', () => {
  const t = (s) => kindOf(s).id;
  expect(t('Fixed a bug where removed items came back.')).toBe('fix');
  expect(t('Added a way to retire old tags.')).toBe('new');
  expect(t('Removed the old export button.')).toBe('removal');
  expect(t('Retired the legacy login page.')).toBe('removal');
  expect(t('Resolved a debug flag left on.')).toBe('fix');
  // No opening verb: the old order still applies, so a removal is never read as a fix.
  expect(t('The old filters are removed and a bug was fixed.')).toBe('removal');
  expect(t('The nightly sync now runs at 2 a.m.')).toBe('change');
  expect(t('Users can now pin a tag.')).toBe('new');
  // A second clause that removes something still makes it a removal, so the reader is told what replaces it.
  expect(t('Added a new export and removed the old CSV button.')).toBe('removal');
  expect(t('Fixed the login error, and retired the old page.')).toBe('removal');
});

test('Needed is coral, not the green of a pass, and a progress line counts the ticks', async ({ page }) => {
  await page.goto('./#/release-triage');
  const need = page.locator('.status.need').first();
  const [text, border] = await need.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).borderTopColor]);
  const [r, g, b] = border.match(/\d+/g).map(Number);
  expect(r, `border ${border} should lean red, not green`).toBeGreaterThan(g);
  expect(text).toBe(border);
  const progress = page.getByTestId('triage-progress');
  await expect(progress).toHaveText(/^0 of \d+ done$/);
  await page.locator('ul.tri input[type=checkbox]').first().check();
  await expect(progress).toHaveText(/^1 of \d+ done$/);
});
test('ticks do not carry over to a new release, and Undo brings them back', async ({ page }) => {
  await page.goto('./#/release-triage');
  await page.locator('ul.tri input[type=checkbox]').first().check();
  await page.getByRole('button', { name: 'Try Another Example' }).click();
  await expect(page.locator('ul.tri input:checked')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('ul.tri input:checked')).toHaveCount(1);
});
test('a broken saved draft does not crash Release Triage: no audiences list, null, or the wrong kinds of value', async ({ page }) => {
  for (const bad of ['null', '{}', '{"summary":"x"}', '{"summary":5,"audiences":"support"}']) {
    await page.addInitScript((v) => localStorage.setItem('small-apps:triage.draft', v), bad);
    await page.goto('./#/release-triage');
    await expect(page.getByLabel('Release summary')).toBeVisible();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  }
});

test('the progress line is a status message', async ({ page }) => {
  await page.goto('./#/release-triage');
  await expect(page.getByTestId('triage-progress')).toHaveAttribute('role', 'status');
});

test('it shows the detected change type beside the inputs', async ({ page }) => {
  await page.goto('./#/release-triage');
  await expect(page.getByTestId('triage-kind')).toContainText(/Change type: \S+/);
});
