import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { words, keyWords, splitPages, toText, linesOf, parseClaims, check, EXAMPLES, LIMITS } from '../src/apps/omitted-steps/logic.mjs';

const P = (...rows) => rows.map(([name, text]) => ({ name, text }));
const CLAIM = 'When: a report can be scheduled\nNeeds: choose a recipient list\nNeeds: set the time zone';
const by = (r, name) => r.claims[0].pages.find((p) => p.page === name);

// ---- words and reading a page ----
test('OS-01 words ignore capitals, Markdown marks and punctuation; key words also drop the small words', () => {
  expect(words('  **Choose** a Recipient-List! ')).toEqual(['choose', 'a', 'recipient', 'list']);
  expect(keyWords('The domain must state the key')).toEqual(['domain', 'state', 'key']);
});
test('OS-02 a page is read as lines: list marks, heading marks and quote marks come off; front matter and table rules are skipped', () => {
  const l = linesOf('---\nowner: me\n---\n# Setup\n- First item here\n1. Second item here\n> Quoted line here\n|---|---|\n| a | b |');
  expect(l.map((x) => x.text)).toEqual(['Setup', 'First item here', 'Second item here', 'Quoted line here', 'a b']);
});
test('OS-03 a link keeps its text and its target is noted', () => {
  const [l] = linesOf('See the [Reports guide](reports-guide.md#top) for more.');
  expect(l.text).toBe('See the Reports guide for more.');
  expect(l.links).toEqual(['reports-guide.md#top']);
});
test('OS-04 pages are split on === Name === lines, and text before the first line is a page of its own', () => {
  expect(splitPages('Intro words.\n=== A ===\nOne.\n=== B ===\nTwo.')).toEqual([{ name: '', text: 'Intro words.' }, { name: 'A', text: 'One.' }, { name: 'B', text: 'Two.' }]);
  expect(splitPages(toText(EXAMPLES[0].pages)).map((p) => p.name)).toEqual(EXAMPLES[0].pages.map((p) => p.name));
  expect(splitPages(null)).toEqual(splitPages(''));
});

// ---- the claims list ----
test('OS-10 When starts a claim and each Needs adds a step; capitals and spacing do not matter', () => {
  const { claims, issues } = parseClaims('WHEN :  a report can be scheduled\nneeds: one step\nNEED:  another step');
  expect(claims).toEqual([{ when: 'a report can be scheduled', steps: ['one step', 'another step'], line: 1 }]);
  expect(issues).toEqual([]);
});
test('OS-11 a line that is not When or Needs is ignored and named by its line number; a Needs before any When too', () => {
  const { claims, issues } = parseClaims('Needs: early step\nsome note\nWhen: a thing happens\nNeeds: a step');
  expect(claims).toHaveLength(1);
  expect(issues).toEqual(['Line 1 is a Needs line before any When line, so it was ignored.', 'Line 2 is not a When or Needs line, so it was ignored.']);
});
test('OS-12 a claim with no Needs line, and lines with no usable words, are said out loud', () => {
  const r = check(P(['A', 'Anything goes here.']), 'When: something happens\nWhen: other thing\nNeeds: the');
  expect(r.state).toBe('no-claims');
  expect(r.issues.join(' ')).toContain('"something happens" has no Needs line');
  expect(r.issues.join(' ')).toContain('has no usable words');
});
test('OS-13 limits: 20 claims and 10 steps a claim', () => {
  const many = Array.from({ length: 25 }, (_, i) => `When: claim number ${i}\nNeeds: step ${i}`).join('\n');
  expect(parseClaims(many).claims).toHaveLength(LIMITS.claims);
  const steps = 'When: big claim\n' + Array.from({ length: 14 }, (_, i) => `Needs: step ${i}`).join('\n');
  expect(parseClaims(steps).claims[0].steps).toHaveLength(LIMITS.steps);
});

// ---- the check ----
test('OS-20 a page that makes the claim and says each step on one line is complete', () => {
  const r = check(P(['Guide', 'A report can be scheduled weekly.\nChoose a recipient list first.\nSet the time zone too.']), CLAIM);
  expect(by(r, 'Guide')).toMatchObject({ missing: 0 });
  expect(r.counts).toMatchObject({ gaps: 0, making: 1 });
});
test('OS-21 a step the page leaves out is missing, and the page with more missing steps comes first', () => {
  const r = check(P(['Full', 'A report can be scheduled.\nChoose a recipient list.\nSet the time zone.'], ['Half', 'A report can be scheduled.\nChoose a recipient list.'], ['None', 'A report can be scheduled.']), CLAIM);
  expect(r.claims[0].pages.map((p) => [p.page, p.missing])).toEqual([['None', 2], ['Half', 1], ['Full', 0]]);
  expect(r.counts).toMatchObject({ gaps: 3, gapPages: 2 });
});
test('OS-22 all the words of a line must be on ONE line: words spread over two lines do not make a claim or cover a step', () => {
  const r = check(P(['A', 'A report\ncan be scheduled.']), CLAIM);
  expect(r.counts.making).toBe(0);
  const r2 = check(P(['A', 'A report can be scheduled.\nChoose a recipient.\nA list is nice.\nSet the time zone.']), CLAIM);
  expect(by(r2, 'A').steps.map((s) => s.state)).toEqual(['missing', 'here']);
});
test('OS-23 word order does not matter, and a word matches one that starts it when the shorter has 4 or more letters', () => {
  const r = check(P(['A', 'Report scheduling is possible: a report can be scheduled.\nLists of recipients you choose.\nThe zone for time is set.']), 'When: scheduled report\nNeeds: choose recipient list\nNeeds: time zone set');
  expect(by(r, 'A').steps.map((s) => s.state)).toEqual(['here', 'here']);
  const short = check(P(['A', 'The cat sat.\nTheir catalog.']), 'When: cat\nNeeds: catalog');
  expect(short.claims[0].pages[0].steps[0].state).toBe('here');
  const three = check(P(['A', 'Use the cats.']), 'When: use\nNeeds: cat');
  expect(three.claims[0].pages[0].steps[0].state).toBe('missing'); // cat is 3 letters, cats does not count
});
test('OS-23b only ordinary endings count: user is not username, time is not timeout, sign is not signature', () => {
  const r = check(P(['A', 'Create a username and password.\nCheck the timeout.\nAdd a signature.\nStart listing items.']), 'When: create\nNeeds: enable user\nNeeds: check time\nNeeds: add sign\nNeeds: start list');
  expect(by(r, 'A').steps.map((s) => s.state)).toEqual(['missing', 'missing', 'missing', 'here']);
});
test('OS-23c page names that collide are kept apart: Guide, Guide and Guide (2) become three pages', () => {
  const r = check(P(['Guide', 'A report can be scheduled.'], ['Guide', 'A report can be scheduled.'], ['Guide (2)', 'A report can be scheduled.']), CLAIM);
  expect(r.claims[0].pages.map((p) => p.page).sort()).toEqual(['Guide', 'Guide (2)', 'Guide (2) (2)']);
});
test('OS-24 a link to a page that covers the step covers it, by page name or by file name', () => {
  for (const link of ['reports-guide.md', './docs/reports-guide.md#top', 'Reports%20guide'.replace('%20', '-'), 'reports-guide.html?x=1']) {
    const r = check(P(['Reports guide', 'A report can be scheduled.\nChoose a recipient list.\nSet the time zone.'], ['Quick start', `A report can be scheduled.\nChoose a recipient list.\nTime zone: [see this](${link}).`]), CLAIM);
    expect(by(r, 'Quick start').steps[1], link).toEqual({ step: 'set the time zone', state: 'link', via: 'Reports guide' });
  }
});
test('OS-25 a link to a page that does not cover the step is not coverage; links go one hop only; a page linking to itself covers nothing', () => {
  const r = check(P(['A', 'A report can be scheduled.\nSee [B](b.md).'], ['B', 'Nothing useful.\nSee [C](c.md).'], ['C', 'Choose a recipient list.\nSet the time zone.']), CLAIM);
  expect(by(r, 'A').steps.map((s) => s.state)).toEqual(['missing', 'missing']);
  const self = check(P(['A', 'A report can be scheduled.\nSee [A](a.md).']), CLAIM);
  expect(by(self, 'A').missing).toBe(2);
});
test('OS-26 a page that covers a step itself is "here" even when it also links to a page that covers it', () => {
  const r = check(P(['A', 'A report can be scheduled.\nChoose a recipient list.\nSet the time zone, see [B](b.md).'], ['B', 'Choose a recipient list.\nSet the time zone.']), CLAIM);
  expect(by(r, 'A').steps.map((s) => s.state)).toEqual(['here', 'here']);
});
test('OS-27 a claim no page makes is listed as unmade, with no findings', () => {
  const r = check(EXAMPLES[2].pages, EXAMPLES[2].claims);
  expect(r.claims[0].pages).toEqual([]);
  expect(r.counts).toMatchObject({ unmade: 1, making: 0, gaps: 0 });
});
test('OS-28 a step with the same words as the claim on the same line is still its own step', () => {
  const r = check(P(['A', 'A report can be scheduled and a recipient list chosen.']), 'When: report scheduled\nNeeds: recipient list chosen\nNeeds: time zone');
  expect(by(r, 'A').steps.map((s) => s.state)).toEqual(['here', 'missing']);
});
test('OS-29 two claims are checked separately, and each lists only the pages that make it', () => {
  const r = check(P(['A', 'Export runs nightly.\nPick a folder.'], ['B', 'A report can be scheduled.\nChoose a recipient list.']), `${CLAIM}\n\nWhen: export runs nightly\nNeeds: pick a folder`);
  expect(r.claims.map((c) => c.pages.map((p) => p.page))).toEqual([['B'], ['A']]);
});

// ---- odd input ----
test('OS-30 pages with the same name stay apart; blank pages are skipped; limits hold', () => {
  const r = check(P(['A', 'A report can be scheduled.'], ['A', 'A report can be scheduled.'], ['Blank', '   ']), CLAIM);
  expect(r.claims[0].pages.map((p) => p.page).sort()).toEqual(['A', 'A (2)']);
  const many = check(Array.from({ length: 40 }, (_, i) => ({ name: `P${i}`, text: 'A report can be scheduled.' })), CLAIM);
  expect(many.counts.pages).toBe(LIMITS.pages);
  expect(many.issues.join(' ')).toContain('first 30 pages');
  const long = check(P(['L', 'A report can be scheduled.\n' + 'x'.repeat(LIMITS.chars)]), CLAIM);
  expect(long.issues.join(' ')).toContain('60,000 characters of L');
});
test('OS-31 odd input never throws; no pages and no claims are their own states', () => {
  for (const [p, c] of [[undefined, undefined], [null, null], [5, 5], ['x', ['y']], [[null, 5, []], {}], [[{ name: 5, text: 5 }], 'When: x\nNeeds: y']]) expect(() => check(p, c)).not.toThrow();
  expect(check([], CLAIM).state).toBe('no-pages');
  expect(check(P(['A', 'text here']), '').state).toBe('no-claims');
});
test('OS-32 names like constructor or __proto__ are only text', () => {
  const r = check(P(['__proto__', 'The constructor is down.\nUse toString.'], ['constructor', 'See [x](__proto__).']), 'When: constructor is down\nNeeds: use toString');
  expect(r.claims[0].pages[0]).toMatchObject({ page: '__proto__', missing: 0 });
  expect({}.polluted).toBeUndefined();
});
test('OS-33 the Markdown has the counts, each claim, each page and what is missing, covered or linked', () => {
  const md = check(EXAMPLES[1].pages, EXAMPLES[1].claims).markdown;
  expect(md.startsWith('# Omitted Steps\n\n2 pages · 1 claim · 0 steps left out on 0 pages')).toBe(true);
  expect(md).toContain('## When a report can be scheduled');
  expect(md).toContain('- Covered by a link to Reports guide: set the time zone');
  const gap = check(EXAMPLES[0].pages, EXAMPLES[0].claims).markdown;
  expect(gap).toContain('- Missing: set the time zone');
  expect(gap).toContain('3 pages · 1 claim · 3 steps left out on 2 pages');
});
test('OS-34 the three examples give the saved counts', () => {
  expect(EXAMPLES.map((e) => check(e.pages, e.claims).counts)).toEqual([
    { pages: 3, claims: 1, making: 3, gaps: 3, gapPages: 2, unmade: 0 },
    { pages: 2, claims: 1, making: 2, gaps: 0, gapPages: 0, unmade: 0 },
    { pages: 2, claims: 1, making: 0, gaps: 0, gapPages: 0, unmade: 1 },
  ]);
});

test.describe('the Omitted-Step Finder screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/omitted-steps'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('OS-40 it opens on a worked example: three steps left out on two pages, worst page first', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Omitted-Step Finder');
    await expect(page.getByTestId('omit-verdict')).toContainText('3 steps left out on 2 pages');
    await expect(page.getByTestId('omit-page')).toHaveCount(3);
    await expect(page.getByTestId('omit-page').first()).toContainText('Release notes');
    await expect(page.getByTestId('omit-page').first()).toContainText('2 steps left out');
    await expect(page.getByTestId('omit-page').last()).toContainText('Complete');
  });
  test('OS-41 each step says Missing or Covered in words, with a mark that is hidden from screen readers', async ({ page }) => {
    const missing = page.locator('[data-testid=omit-step][data-state=missing]');
    await expect(missing).toHaveCount(3);
    await expect(missing.first()).toContainText('Missing:');
    await expect(missing.first().locator('.mark')).toHaveAttribute('aria-hidden', 'true');
  });
  test('OS-42 fixing the page re-checks at once', async ({ page }) => {
    await page.locator('#pages').fill('=== Quick start ===\nA report can be scheduled.\nChoose a recipient list.\nSet the time zone.');
    await expect(page.getByTestId('omit-verdict')).toContainText('No step left out');
  });
  test('OS-43 editing the claims re-checks at once', async ({ page }) => {
    await page.locator('#claims').fill('When: a report can be scheduled\nNeeds: attach a file');
    await expect(page.getByTestId('omit-verdict')).toContainText('3 steps left out on 3 pages');
  });
  test('OS-44 no pages or no claims show a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#pages').fill('');
    await expect(page.getByTestId('omit-status')).toHaveText('Paste at least one page to check.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('#claims').fill('');
    await expect(page.getByTestId('omit-status')).toHaveText('Write at least one claim, with a When line and a Needs line.');
  });
  test('OS-45 Try Another Example cycles the three; the second is complete with a link, the third says no page makes the claim', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('omit-verdict')).toContainText('No step left out');
    await expect(page.locator('[data-testid=omit-step][data-state=link]')).toContainText('Covered by a link to Reports guide');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('omit-unmade')).toHaveText('No page makes this claim.');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('omit-verdict')).toContainText('3 steps left out');
  });
  test('OS-46 Undo brings back the claims and pages after Clear or a new example', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#claims')).toHaveValue(/a report can be scheduled/);
    await expect(page.locator('#pages')).toHaveValue(/Reports guide/);
  });
  test('OS-47 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/omitted-steps'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Omitted Steps')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('omitted-steps.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('OS-48 the claims and pages are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#claims').fill('When: kept claim here\nNeeds: kept step');
    await page.reload();
    await expect(page.locator('#claims')).toHaveValue('When: kept claim here\nNeeds: kept step');
    expect(sent).toEqual([]);
  });
  test('OS-49 a hand-edited or broken saved draft still opens', async ({ page }) => {
    for (const bad of ['{"claims":5,"text":null,"at":"x"}', '{"text":7}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:omitted.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Omitted-Step Finder');
    }
  });
  test('OS-50 lines that are not When or Needs are named in a note', async ({ page }) => {
    await page.locator('#claims').fill('Some note\nWhen: a report can be scheduled\nNeeds: choose a recipient list');
    await expect(page.getByTestId('omit-issues')).toContainText('Line 1 is not a When or Needs line');
  });
  test('OS-51 no accessibility violations in either theme, with and without findings, and no sideways scroll at phone width', async ({ page }) => {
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
  test('OS-52 it works from the keyboard: the two boxes and the buttons', async ({ page }) => {
    await page.locator('#claims').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#pages')).toBeFocused();
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('omit-verdict')).toContainText('No step left out');
  });
});
