import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { find, sentencesOf, words, splitPages, toText, EXAMPLES, LIMITS } from '../src/apps/claim-finder/logic.mjs';

const P = (...rows) => rows.map(([name, text]) => ({ name, text }));

// ---- reading a page ----
test('CF-01 words ignore capitals, punctuation, Markdown marks and spacing, in any language', () => {
  expect(words('  **Reset** links, STOP   working! ')).toEqual(['reset', 'links', 'stop', 'working']);
  expect(words('Un caf\u00e9 \u00e9t\u00e9 ajout\u00e9.')).toEqual(['un', 'caf\u00e9', '\u00e9t\u00e9', 'ajout\u00e9']);
});
test('CF-02 front matter, headings, fenced code and table rules are skipped; a table row is read cell by cell', () => {
  const t = ['---', 'owner: me', '---', '# A heading with many words here', '', '```', 'const a = this is code with many words;', '```', '| a | b |', '|---|---|', '| Some table cell words here | more words |', '---', 'A real sentence with enough words.'].join('\n');
  expect(sentencesOf(t)).toEqual(['Some table cell words here', 'A real sentence with enough words.']);
});
test('CF-03 list marks, numbers, checkboxes and quote marks come off; links keep their text', () => {
  expect(sentencesOf('- Plain bullet sentence goes here.\n1. Numbered sentence goes here too.\n- [ ] A checkbox sentence goes here.\n> A quoted sentence goes here now.\nSee [the guide for details](x.md) before you start.')).toEqual(['Plain bullet sentence goes here.', 'Numbered sentence goes here too.', 'A checkbox sentence goes here.', 'A quoted sentence goes here now.', 'See the guide for details before you start.']);
});
test('CF-04 a line with two sentences is two sentences; a sentence under 4 words is ignored', () => {
  expect(sentencesOf('First sentence has words. Second one has words too. No.')).toEqual(['First sentence has words.', 'Second one has words too.']);
});
test('CF-05 pages are split on === Name === lines, and text before the first line is a page of its own', () => {
  expect(splitPages('Intro words here now.\n=== A ===\nOne.\n=== B ===\nTwo.')).toEqual([{ name: '', text: 'Intro words here now.' }, { name: 'A', text: 'One.' }, { name: 'B', text: 'Two.' }]);
  expect(splitPages(toText(EXAMPLES[0].pages)).map((p) => p.name)).toEqual(EXAMPLES[0].pages.map((p) => p.name));
  expect(splitPages(null)).toEqual(splitPages(''));
});

// ---- the findings ----
test('CF-10 the same words on two pages are one repeated claim; capitals and punctuation do not matter', () => {
  const r = find(P(['A', 'Reset links stop working soon.'], ['B', 'reset LINKS stop working soon']));
  expect(r.claims).toHaveLength(1);
  expect(r.claims[0]).toMatchObject({ pages: ['A', 'B'], drifted: false });
});
test('CF-11 the same sentence twice on one page is one claim on that page, not a repeat across pages', () => {
  const r = find(P(['A', 'Reset links stop working soon. Reset links stop working soon.'], ['B', 'Something entirely different is written here.']));
  expect(r.claims).toEqual([]);
  expect(r.counts.sentences).toBe(2); // the repeat on page A is not counted twice
});
test('CF-12 a longer copy with a condition word is a drifted copy, and says which words it adds, in order', () => {
  const r = find(P(['Guide', 'Reset links stop working after 24 hours.'], ['FAQ', 'Reset links stop working.']));
  expect(r.counts.drifted).toBe(1);
  expect(r.claims[0].variants).toEqual([{ page: 'Guide', text: 'Reset links stop working after 24 hours.', added: 'after 24 hours' }]);
  expect(r.claims[0].pages).toEqual(['FAQ']);
});
test('CF-13 extra words with no condition word are not drift', () => {
  expect(find(P(['A', 'Reset links stop working quickly today.'], ['B', 'Reset links stop working.'])).claims).toEqual([]);
});
test('CF-14 eight added words can drift; nine cannot (a different sentence)', () => {
  const base = 'Reset links stop working.';
  expect(find(P(['A', `Reset links stop working if one two three four five six seven.`], ['B', base])).counts.drifted).toBe(1);
  expect(find(P(['A', `Reset links stop working if one two three four five six seven eight.`], ['B', base])).counts.drifted).toBe(0);
});
test('CF-15 condition phrases of more than one word count (at least, no more than)', () => {
  expect(find(P(['A', 'Export files are kept for at least 30 days.'], ['B', 'Export files are kept.'])).counts.drifted).toBe(1);
});
test('CF-16 a condition word inside another word is not a condition (only ~ lonely)', () => {
  expect(find(P(['A', 'Reset links stop working lonely today.'], ['B', 'Reset links stop working.'])).claims).toEqual([]);
});
test('CF-17 the words must be in the same order: a reordered sentence is not a copy', () => {
  expect(find(P(['A', 'Working stop links reset if wanted.'], ['B', 'Reset links stop working.'])).claims).toEqual([]);
});
test('CF-18 two pages with one name are kept apart', () => {
  const r = find(P(['Guide', 'Copied claim sentence goes here now.'], ['Guide', 'Copied claim sentence goes here now.']));
  expect(r.claims[0].pages).toEqual(['Guide', 'Guide (2)']);
});
test('CF-19 fewer than two pages gives a plain state, and odd input never throws', () => {
  expect(find(P(['A', 'Only one page with enough words.'])).state).toBe('one-page');
  for (const bad of [null, undefined, 5, 'text', {}, [], [null, 3, 'x'], [{ name: 5, text: 5 }], [{ text: {} }]]) expect(['empty', 'one-page']).toContain(find(bad).state);
  expect(find(P(['A', '   '], ['B', ''])).state).toBe('empty');
});
test('CF-20 limits: 30 pages, 60,000 characters a page, 800 sentences; each says so', () => {
  const many = Array.from({ length: 35 }, (_, i) => ({ name: `P${i}`, text: `Sentence number ${i} has enough words.` }));
  expect(find(many).issues.join(' ')).toContain(`first ${LIMITS.pages} pages`);
  const long = [{ name: 'A', text: 'x'.repeat(LIMITS.chars + 5) }, { name: 'B', text: 'Some other words go here now.' }];
  expect(find(long).issues.join(' ')).toContain('first 60,000 characters of A');
  const lines = Array.from({ length: 900 }, (_, i) => `Line number ${i} says something new here.`).join('\n');
  expect(find([{ name: 'A', text: lines }, { name: 'B', text: 'Other words go here too.' }]).issues.join(' ')).toContain('first 800 sentences');
});
test('CF-21 the same pages in the same order always give the same findings', () => {
  const a = find(EXAMPLES[0].pages), b = find(EXAMPLES[0].pages);
  expect(JSON.stringify(a)).toBe(JSON.stringify(b));
});
test('CF-22 the three saved examples give the findings they are named for', () => {
  const [a, b, c] = EXAMPLES.map((e) => find(e.pages));
  expect(a.counts).toEqual({ pages: 3, sentences: 8, repeated: 1, drifted: 1 });
  expect(a.claims[0].variants.map((v) => v.page)).toEqual(['Sign-in guide', 'Support macro']);
  expect(b.counts).toMatchObject({ repeated: 2, drifted: 0 });
  expect(c.claims).toEqual([]);
});
test('CF-23 the Markdown report names drifted copies first and what each page adds', () => {
  const { markdown } = find(EXAMPLES[0].pages);
  expect(markdown.startsWith('# Repeated Claims')).toBe(true);
  expect(markdown.indexOf('## Drifted Copies')).toBeLessThan(markdown.indexOf('## Repeated Word for Word'));
  expect(markdown).toContain('Sign-in guide adds "after 24 hours": Reset links stop working after 24 hours.');
});
test('CF-24 a name or word like constructor or __proto__ is only text', () => {
  const r = find(P(['__proto__', 'The constructor is called with words.'], ['constructor', 'The constructor is called with words.']));
  expect(r.claims[0].pages).toEqual(['__proto__', 'constructor']);
});

// ---- the screen ----
test.describe('the Repeated Claim Finder screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/claim-finder'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('CF-30 it opens on a worked example: one drifted claim with its copies, and one repeated word for word', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Repeated Claim Finder');
    await expect(page.getByTestId('claim-verdict')).toContainText('1 drifted');
    await expect(page.getByTestId('claim-drifted').getByTestId('claim-card')).toHaveCount(1);
    await expect(page.getByTestId('claim-variant')).toHaveText(['Sign-in guide adds \u201cafter 24 hours\u201d: Reset links stop working after 24 hours.', 'Support macro adds \u201cafter 24 hours so use the newest email\u201d: Reset links stop working after 24 hours, so use the newest email.']);
    await expect(page.getByTestId('claim-same').getByTestId('claim-card')).toHaveCount(1);
  });
  test('CF-31 editing a page re-checks at once: removing the condition clears the drift', async ({ page }) => {
    const box = page.locator('#pages');
    await box.fill('=== A ===\nReset links stop working.\n=== B ===\nReset links stop working.');
    await expect(page.getByTestId('claim-verdict')).toContainText('Nothing drifted');
    await expect(page.getByTestId('claim-verdict')).toContainText('1 repeated word for word');
    await box.fill('=== A ===\nReset links stop working after 24 hours.\n=== B ===\nReset links stop working.');
    await expect(page.getByTestId('claim-verdict')).toContainText('1 drifted');
  });
  test('CF-32 one page, or none, shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#pages').fill('=== A ===\nOnly one page with enough words.');
    await expect(page.getByTestId('claim-status')).toHaveText('Add a second page. A claim can only repeat across pages.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByTestId('claim-status')).toHaveText('Paste two or more pages to compare them.');
  });
  test('CF-33 Try Another Example cycles the three, and the third says nothing is repeated', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('claim-verdict')).toContainText('2 repeated word for word');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('claim-none')).toBeVisible();
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('claim-verdict')).toContainText('1 drifted');
  });
  test('CF-34 Undo brings back the pages after Clear or a new example', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#pages')).toHaveValue(/Sign-in guide/);
  });
  test('CF-35 the copies of a drifted claim are open and can be closed in place', async ({ page }) => {
    const d = page.locator('.also').first();
    await expect(d).toHaveAttribute('open', '');
    await d.locator('summary').click();
    await expect(d).not.toHaveAttribute('open', '');
  });
  test('CF-36 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/claim-finder'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Repeated Claims')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('repeated-claims.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('CF-37 the pages are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#pages').fill('=== A ===\nKept sentence with enough words.');
    await page.reload();
    await expect(page.locator('#pages')).toHaveValue('=== A ===\nKept sentence with enough words.');
    expect(sent).toEqual([]);
  });
  test('CF-38 a hand-edited or broken saved draft still opens', async ({ page }) => {
    for (const bad of ['{"text":5,"at":"x"}', '{"text":null}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:claims.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Repeated Claim Finder');
    }
  });
  test('CF-39 a very long paste is compared up to the limit and says so', async ({ page }) => {
    const lines = Array.from({ length: 900 }, (_, i) => `Line number ${i} says something new here.`).join('\n');
    await page.locator('#pages').fill(`=== A ===\n${lines}\n=== B ===\nOther words go here too.`);
    await expect(page.getByTestId('claim-issues')).toContainText('first 800 sentences');
  });
  test('CF-40 no accessibility violations in either theme, with and without a drifted claim, and no sideways scroll at phone width', async ({ page }) => {
    for (const round of ['drift', 'none']) {
      if (round === 'none') { await page.getByRole('button', { name: 'Try Another Example' }).click(); await page.getByRole('button', { name: 'Try Another Example' }).click(); }
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('CF-41 it works from the keyboard: the box, the buttons and the summary', async ({ page }) => {
    await page.locator('#pages').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Copy Markdown' }).or(page.locator('summary').first()).first()).toBeVisible();
    await page.locator('.also summary').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.also').first()).not.toHaveAttribute('open', '');
  });
});
test('CF-25 a bare ====== underline is not a page; a named line is', () => {
  expect(splitPages('=== Guide ===\nSign in\n======\nReset links stop working.').map((p) => p.name)).toEqual(['Guide']);
});
test('CF-26 a full stop after an abbreviation does not end a sentence', () => {
  expect(sentencesOf('Visit e.g. Google for the best results today. Dr. Smith agrees with the plan now.')).toEqual(['Visit e.g. Google for the best results today.', 'Dr. Smith agrees with the plan now.']);
  expect(find([{ name: 'A', text: 'Visit e.g. Google for the best results today.' }, { name: 'B', text: 'Visit e.g. Google for the best results today.' }]).claims).toHaveLength(1);
});
test('CF-27 ordinary words that look like abbreviations (ms, no, vs, etc) still end a sentence', () => {
  expect(sentencesOf('One request takes 500 ms. Do not guess a cause here.')).toEqual(['One request takes 500 ms.', 'Do not guess a cause here.']);
});
