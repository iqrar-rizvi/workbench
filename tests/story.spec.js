import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { splitStories, toText, scoreStory, check, DIMENSIONS, EXAMPLES, LIMITS } from '../src/apps/story-readiness/logic.mjs';

const S = (name, text) => ({ name, text });
const dim = (text, id) => scoreStory(S('x', text)).dims.find((d) => d.id === id);

// ---- the box and the nine rules ----
test('SR-01 stories are split on === Name === lines, text before the first line is Story 1, and empty stories are dropped', () => {
  expect(splitStories('Intro words here.\n=== A ===\nOne.\n=== B ===\n\n=== C ===\nThree.')).toEqual([S('Story 1', 'Intro words here.'), S('A', 'One.'), S('C', 'Three.')]);
  expect(splitStories(toText(EXAMPLES[0].stories)).map((s) => s.name)).toEqual(EXAMPLES[0].stories.map((s) => s.name));
  expect(splitStories(null)).toEqual([]);
});
test('SR-02 there are nine dimensions, each with a question to ask', () => {
  expect(DIMENSIONS.map((d) => d.id)).toEqual(['actor', 'goal', 'acceptance', 'scope', 'triggers', 'data', 'errors', 'integrations', 'security']);
  expect(DIMENSIONS.every((d) => d.ask.endsWith('.') || d.ask.endsWith('?'))).toBe(true);
});
test('SR-03 actor: "As a" or a role word; a story with neither has no actor', () => {
  expect(dim('As a finance clerk I do things.', 'actor').found).toBe(true);
  expect(dim('The agent sees a list.', 'actor').found).toBe(true);
  expect(dim('Make it better.', 'actor').found).toBe(false);
  // a role word alone, or "as a" in the middle of a sentence, is not an actor
  expect(dim('Users complain it is slow.', 'actor').found).toBe(false);
  expect(dim('It works as a fallback.', 'actor').found).toBe(false);
});
test('SR-04 goal: "I want", "so that" or "wants to"; and a bare wish for speed is not a goal', () => {
  expect(dim('I want to export a file so that I can share it.', 'goal').found).toBe(true);
  expect(dim('The admin wants to see all users.', 'goal').found).toBe(true);
  expect(dim('Make the search faster.', 'goal').found).toBe(false);
});
test('SR-05 acceptance criteria: two given/when/then lines, two boxes (ticked or not), or an Acceptance criteria heading with something under it; prose with the word then is not enough', () => {
  expect(dim('Given a month, when I click, then a file downloads.\nGiven none, when I click, then I see a message.', 'acceptance').found).toBe(true);
  expect(dim('- [ ] File downloads\n- [ ] Message shows', 'acceptance').found).toBe(true);
  expect(dim('- [x] File downloads\n- [x] Message shows', 'acceptance').found).toBe(true);
  expect(dim('Acceptance criteria:\nIt works.', 'acceptance').found).toBe(true);
  expect(dim('Acceptance criteria:', 'acceptance').found, 'a heading with nothing under it').toBe(false);
  expect(dim('Open the page, then click Save.\nWait, then check the list.', 'acceptance').found).toBe(false);
});
test('SR-05b common words do not pad the score: table, date, number, service, call, after, once', () => {
  const s = scoreStory(S('x', 'Fix the table after the service call.\nChange the date once.\nShow the number.'));
  expect(s.dims.filter((d) => d.found).map((d) => d.id)).toEqual([]);
});
test('SR-06 scope, triggers, data, errors, integrations and security each have a plain word rule', () => {
  expect(dim('Out of scope: payments.', 'scope').found).toBe(true);
  expect(dim('Every week it runs.', 'triggers').found).toBe(true);
  expect(dim('It adds three fields to the record.', 'data').found).toBe(true);
  expect(dim('If it fails, show an error and retry.', 'errors').found).toBe(true);
  expect(dim('It calls the payment API.', 'integrations').found).toBe(true);
  expect(dim('Only users with the Admin role, and every change is audited.', 'security').found).toBe(true);
  for (const id of ['scope', 'triggers', 'data', 'errors', 'integrations', 'security']) expect(dim('Nice and smooth.', id).found, id).toBe(false);
});
test('SR-07 a found dimension shows the line it matched, cut to 140 characters; a missing one shows its question', () => {
  const long = 'As a ' + 'very '.repeat(60) + 'busy clerk.';
  const a = dim(long, 'actor');
  expect(a.evidence.length).toBeLessThanOrEqual(140);
  expect(dim('Make it better.', 'actor').ask).toBe(DIMENSIONS[0].ask);
});
test('SR-08 list and heading marks do not hide a line from the rules', () => {
  expect(dim('## Notes\n- Out of scope: payments.', 'scope').found).toBe(true);
  expect(dim('1. If it fails, show an error.', 'errors').found).toBe(true);
});

// ---- the score and the verdict ----
test('SR-10 the worked examples score exactly as written: 9 Ready, 6 Almost ready, 1 Not ready; the all-ready one is 9; the vague ones are 0', () => {
  const r = check(EXAMPLES[0].stories);
  expect(r.stories.map((s) => [s.name, s.score, s.verdict])).toEqual([['Faster search', 0, 'Not ready'], ['Password reset', 6, 'Almost ready'], ['Export invoices', 9, 'Ready']]);
  expect(r.stories[1].missing.map((d) => d.id)).toEqual(['acceptance', 'scope', 'data']);
  expect(r.counts).toEqual({ stories: 3, ready: 1, almost: 1, not: 1 });
  expect(check(EXAMPLES[1].stories).stories[0]).toMatchObject({ score: 9, verdict: 'Ready' });
  expect(check(EXAMPLES[2].stories).stories.map((s) => s.score)).toEqual([0, 0]);
});
test('SR-11 Ready needs 7 of 9 and an actor, a goal and acceptance criteria; 7 without the core is only Almost ready', () => {
  const noCore = 'The agent can see it. Out of scope: payments. Every week it runs through the API. Fields in the record. If it fails there is an error. Only the Admin role has permission.';
  const s = scoreStory(S('x', noCore.replaceAll('. ', '.\n')));
  expect(s.score).toBeGreaterThanOrEqual(7);
  expect(s.core).toBe(false);
  expect(s.verdict).toBe('Almost ready');
});
test('SR-12 the worst story comes first, and equal scores are in name order', () => {
  const r = check([S('B', 'Make it nice.'), S('A', 'Make it neat.'), S('C', 'As a clerk I want a file so that I can send it.')]);
  expect(r.stories.map((s) => s.name)).toEqual(['A', 'B', 'C']);
});
test('SR-13 no stories gives the empty state and no markdown', () => {
  expect(check([])).toMatchObject({ state: 'empty', markdown: '' });
  expect(check(null).state).toBe('empty');
  expect(check([S('x', '   ')]).state).toBe('empty');
});
test('SR-14 too many stories or a story that is too long is said out loud, and only the allowed part is scored', () => {
  const many = Array.from({ length: LIMITS.stories + 2 }, (_, i) => S(`S${i}`, 'As a clerk I want a file.'));
  const r = check(many);
  expect(r.stories).toHaveLength(LIMITS.stories);
  expect(r.issues[0]).toBe(`Only the first ${LIMITS.stories} stories were checked.`);
  expect(check([S('Long', 'x'.repeat(LIMITS.chars + 5))]).issues[0]).toBe(`"Long" is longer than ${LIMITS.chars} characters, so only the first ${LIMITS.chars} were read.`);
});
test('SR-15 the markdown has the summary, each story with its score, and a checked box for what was found', () => {
  const md = check(EXAMPLES[0].stories).markdown;
  expect(md.startsWith('# Story Readiness\n\n3 stories: 1 ready, 1 almost ready, 1 not ready.')).toBe(true);
  expect(md).toContain('## Password reset: 6 of 9, Almost ready');
  expect(md).toMatch(/- \[x\] Actor: As a customer/);
  expect(md).toMatch(/- \[ \] Acceptance criteria: How will we know it is done\?/);
});
test('SR-16 the same stories always give the same report, whatever the object order or repeats', () => {
  const a = check(EXAMPLES[0].stories).markdown;
  expect(check([...EXAMPLES[0].stories].reverse()).markdown).toBe(a);
  expect(check(EXAMPLES[0].stories).markdown).toBe(a);
});

// ---- the screen ----
test.describe('the Story Readiness screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/story-readiness'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('SR-40 it opens on a worked example: one of three ready, the worst story first', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Story Readiness');
    await expect(page.getByTestId('story-verdict')).toContainText('1 of 3 stories are ready');
    await expect(page.getByTestId('story-card')).toHaveCount(3);
    await expect(page.getByTestId('story-card').first()).toContainText('Faster search: 0 of 9');
    await expect(page.getByTestId('story-card').last()).toContainText('Export invoices: 9 of 9');
  });
  test('SR-41 each dimension says Found or Missing in words, with a mark hidden from screen readers, and a missing one asks its question', async ({ page }) => {
    const card = page.getByTestId('story-card').nth(1);
    await expect(card.locator('[data-testid=story-dim]')).toHaveCount(9);
    const missing = card.locator('[data-testid=story-dim][data-state=missing]');
    await expect(missing).toHaveCount(3);
    await expect(missing.first()).toContainText('Missing · Acceptance criteria:');
    await expect(missing.first()).toContainText('How will we know it is done?');
    await expect(missing.first().locator('.mark')).toHaveAttribute('aria-hidden', 'true');
  });
  test('SR-42 editing the stories re-scores at once', async ({ page }) => {
    await page.locator('#stories').fill('=== One ===\nMake it nice.');
    await expect(page.getByTestId('story-verdict')).toContainText('0 of 1 story is ready');
    await expect(page.getByTestId('story-card')).toHaveCount(1);
  });
  test('SR-43 no stories shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#stories').fill('');
    await expect(page.getByTestId('story-status')).toHaveText('Paste at least one story to score.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('SR-44 Try Another Example cycles the three: all ready, then nothing clear, then the mixed one again', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('story-verdict')).toContainText('1 of 1 story is ready');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('story-verdict')).toContainText('0 of 2 stories are ready');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('story-verdict')).toContainText('1 of 3 stories are ready');
  });
  test('SR-45 Undo brings the stories back after Clear or a new example', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#stories')).toHaveValue(/Export invoices/);
  });
  test('SR-46 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/story-readiness'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Story Readiness')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('story-readiness.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('SR-47 the stories are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#stories').fill('=== Kept ===\nAs a clerk I want a kept story.');
    await page.reload();
    await expect(page.locator('#stories')).toHaveValue('=== Kept ===\nAs a clerk I want a kept story.');
    expect(sent).toEqual([]);
  });
  test('SR-48 a hand-edited or broken saved draft still opens', async ({ page }) => {
    for (const bad of ['{"text":5,"at":"x"}', '{"text":null}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:story.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Story Readiness');
    }
  });
  test('SR-49 no accessibility violations in either theme, with and without gaps, and no sideways scroll at phone width', async ({ page }) => {
    for (const round of ['gaps', 'none']) {
      if (round === 'none') await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('SR-50 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('story-verdict')).toContainText('1 of 1 story is ready');
  });
});

test('SR-51 the Ready tag is visible beside the story name: the skip-link class no longer moves it off screen', async ({ page }) => {
  await page.goto('./#/story-readiness');
  const tag = page.getByTestId('story-card').last().locator('h3 em');
  await expect(tag).toHaveText('Ready');
  const b = await tag.boundingBox();
  expect(b.x).toBeGreaterThan(300);
  expect(b.y).toBeGreaterThan(0);
  await expect(page.locator('a.skip')).toHaveCount(1);
});
