import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import { parseEvidence, check, matchShots, slug, toPack, EXAMPLES, LIMITS } from '../src/apps/evidence-pack/logic.mjs';
import { buildPdf, wrap, latin1, NAME_WIDTH, PROOF_WIDTH, MAX_PROOF_LINES, ROWS_PER_SUMMARY } from '../src/apps/evidence-pack/pdf.mjs';

// A 1 x 1 PNG, enough to prove a picture reaches the PDF.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const text = (u8) => Buffer.from(u8).toString('latin1');
const pdfOf = (t, files = [], images = {}) => buildPdf(toPack(check(t, files), images));

// Read the PDF back with plain code: every cross-reference entry must point at its own object, and the page count must agree everywhere.
function inspect(u8) {
  const s = text(u8);
  expect(s.startsWith('%PDF-1.4\n')).toBe(true);
  expect(s.endsWith('%%EOF\n')).toBe(true);
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)[1]);
  expect(s.slice(start, start + 4)).toBe('xref');
  const m = /xref\n0 (\d+)\n([\s\S]*?)trailer/.exec(s.slice(start));
  const entries = m[2].trim().split('\n').slice(1);
  expect(entries).toHaveLength(Number(m[1]) - 1);
  entries.forEach((e, i) => {
    const off = Number(e.slice(0, 10));
    expect(s.slice(off, off + `${i + 1} 0 obj`.length), `object ${i + 1}`).toBe(`${i + 1} 0 obj`);
  });
  const pages = [...s.matchAll(/\/Type \/Page \//g)].length;
  expect(Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(s)[1])).toBe(pages);
  return { s, pages, images: [...s.matchAll(/\/Subtype \/Image/g)].length };
}

// ---- reading results ----
test('EP-01 plain lines: status, name and proof; a line that starts with spaces adds to the proof above it; a bad line is skipped and said', () => {
  const r = parseEvidence('Passed | A | ok\nFailed | B | bad\n  more\n  and more\nnonsense line\nSKIP | C |');
  expect(r.kind).toBe('Plain lines');
  expect(r.tests.map((t) => [t.name, t.status, t.proof])).toEqual([['A', 'Passed', 'ok'], ['B', 'Failed', 'bad\nmore\nand more'], ['C', 'Skipped', '']]);
  expect(r.issues).toEqual(['Line 5 was skipped: it should start with Passed, Failed, Flaky or Skipped, then a bar and the test name.']);
  expect(parseEvidence('pass | A | has | bars | inside').tests[0].proof).toBe('has | bars | inside');
});
test('EP-02 Playwright JSON: passed, failed (with its error, colour codes removed), flaky (with the retry) and skipped, nested suites joined in the name', () => {
  const r = parseEvidence(EXAMPLES[1].text);
  expect(r.kind).toBe('Playwright JSON');
  expect(r.tests.map((t) => [t.name, t.status])).toEqual([['Cart > adds an item', 'Passed'], ['Cart > removes an item', 'Passed'], ['Payment > shows an error for a declined card', 'Failed'], ['Payment > saves a receipt', 'Flaky']]);
  expect(r.tests[0].proof).toBe('Passed in 412 ms.');
  expect(r.tests[2].proof).toContain('Expected: "Card declined"');
  expect(r.tests[3].proof).toContain('Passed on retry 1 after 1 failure.');
  expect(r.tests[3].proof).toContain('First error: Timeout 5000 ms');
  const colour = JSON.stringify({ suites: [{ title: 's', specs: [{ title: 't', tests: [{ status: 'unexpected', results: [{ error: { message: '\u001b[31mred words\u001b[0m' } }] }] }, { title: 'u', tests: [{ status: 'skipped', results: [] }] }], suites: [] }] });
  expect(parseEvidence(colour).tests.map((t) => t.proof)).toEqual(['red words', 'The test was skipped and did not run.']);
});
test('EP-03 JUnit XML: a failure or error fails with its message and text, skipped is skipped, the time becomes the proof, and entities are read', () => {
  const r = parseEvidence(EXAMPLES[2].text);
  expect(r.kind).toBe('JUnit XML');
  expect(r.tests.map((t) => [t.name, t.status, t.source])).toEqual([['creates an order', 'Passed', 'orders.api'], ['rejects a negative quantity', 'Failed', 'orders.api'], ['lists open orders', 'Skipped', 'orders.api']]);
  expect(r.tests[0].proof).toBe('Passed in 214 ms.');
  expect(r.tests[1].proof).toBe('expected 422 but got 201\nReceived an order with quantity -2.');
  const e = parseEvidence('<testsuite><testcase name="it&apos;s &lt;ok&gt;"><error message="boom"/></testcase></testsuite>');
  expect(e.tests[0]).toMatchObject({ name: "it's <ok>", status: 'Failed', proof: 'boom' });
});
test('EP-04 bad input is refused with a plain message: empty, cut-off JSON, JSON that is not Playwright, XML with no test cases, text with no tests, an unknown status, and a huge file', () => {
  const msg = (t) => { try { parseEvidence(t); return 'no error'; } catch (e) { return e.message; } };
  expect(msg('   ')).toBe('Nothing to read: the box is empty.');
  expect(msg('{"suites":[')).toContain('not valid JSON');
  expect(msg('{"a":1}')).toContain('no "suites"');
  expect(msg('<a/>')).toContain('no test cases');
  expect(msg('hello there')).toContain('No tests found');
  expect(msg(JSON.stringify({ suites: [{ title: 's', specs: [{ title: 't', tests: [{ status: 'weird', results: [] }] }] }] }))).toContain('status I do not know');
  expect(msg('x'.repeat(LIMITS.bytes + 1))).toContain('larger than 5 MB');
});
test('EP-05 the counts add up, and the worked examples read as written', () => {
  expect(check(EXAMPLES[0].text).counts).toEqual({ tests: 5, passed: 2, failed: 1, flaky: 1, skipped: 1 });
  expect(check(EXAMPLES[1].text).counts).toEqual({ tests: 4, passed: 2, failed: 1, flaky: 1, skipped: 0 });
  expect(check(EXAMPLES[2].text).counts).toEqual({ tests: 3, passed: 1, failed: 1, flaky: 0, skipped: 1 });
  expect(check('').state).toBe('empty');
  expect(check('<nope').state).toBe('error');
  expect(check('<nope').issues[0]).toContain('no test cases');
});
test('EP-06 limits are said out loud: too many tests, a long name and a long proof are cut and counted', () => {
  const many = Array.from({ length: LIMITS.tests + 3 }, (_, i) => `Passed | T${i} | ok`).join('\n');
  const r = check(many);
  expect(r.tests).toHaveLength(LIMITS.tests);
  expect(r.issues[0]).toBe(`Only the first ${LIMITS.tests} tests were used.`);
  const long = check(`Failed | ${'n'.repeat(LIMITS.nameChars + 10)} | ${'p'.repeat(LIMITS.proofChars + 10)}`);
  expect(long.tests[0].name).toHaveLength(LIMITS.nameChars);
  expect(long.tests[0].proof.endsWith(`(proof cut at ${LIMITS.proofChars} characters)`)).toBe(true);
  expect(long.issues).toEqual(['1 test name was longer than 160 characters and was cut.', '1 proof text was longer than 1500 characters and was cut.']);
});

// ---- screenshots ----
test('EP-10 a screenshot goes to the test whose name its file name contains; an exact name beats a partial one; each file is used once; extras are said', () => {
  expect(slug('Sign-in with a Valid Account.PNG')).toBe('sign-in-with-a-valid-account');
  const tests = [{ name: 'Sign in' }, { name: 'Sign in with a valid account' }, { name: 'Export CSV' }];
  const m = matchShots(tests, ['sign-in-with-a-valid-account.png', 'sign-in.png', 'export-csv-failure.jpg', 'stray.png']);
  expect(m.byTest).toEqual({ 0: 1, 1: 0, 2: 2 });
  expect(m.unmatched).toEqual([3]);
  const r = check('Passed | Sign in | ok\nFailed | Export CSV | bad', ['stray.png', 'x.png']);
  expect(r.issues).toEqual(['2 screenshot files matched no test and are left out: stray.png, x.png.']);
  expect(matchShots([{ name: 'ab' }], ['ab.png']).byTest).toEqual({});
  // a short file name is not matched to a longer test name that merely contains it
  expect(matchShots([{ name: 'Reset a password after login expires' }], ['login.png'])).toEqual({ byTest: {}, unmatched: [0] });
});

// ---- the PDF ----
test('EP-20 the PDF is well formed: every cross-reference entry points at its object, and the page count is one summary page plus one for each test', () => {
  const pdf = pdfOf(EXAMPLES[0].text);
  const { pages, s } = inspect(pdf);
  expect(pages).toBe(1 + 5);
  expect(s).toContain('Page 6 of 6');
  expect(s).toContain('/Title (Test Evidence Pack)');
});
test('EP-21 each test page says its name, a status word and its proof; the summary page lists every test with its page number', () => {
  const s = text(pdfOf(EXAMPLES[0].text));
  expect(s).toContain('(5 tests: 2 passed, 1 failed, 1 flaky, 1 skipped.)');
  expect(s).toContain('(FAILED)');
  expect(s).toContain('(Reset a password with an expired link)');
  expect(s).toContain('(expected status 410, got 200)');
  expect(s).toContain('(The link was used 2 hours after it was sent.)');
  expect(s).toContain('(Test 3 of 5)');
  expect(s).toContain('(6) Tj');
});
test('EP-22 many tests continue the summary onto more pages: the page count follows the rule', () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `Passed | T${i + 1} | ok`).join('\n');
  expect(inspect(pdfOf(lines(ROWS_PER_SUMMARY))).pages).toBe(1 + ROWS_PER_SUMMARY);
  expect(inspect(pdfOf(lines(ROWS_PER_SUMMARY + 1))).pages).toBe(2 + ROWS_PER_SUMMARY + 1);
  expect(inspect(pdfOf(lines(LIMITS.tests))).pages).toBe(Math.ceil(LIMITS.tests / ROWS_PER_SUMMARY) + LIMITS.tests);
});
test('EP-23 the same results always give the same bytes, with no date or random number inside', () => {
  const a = pdfOf(EXAMPLES[1].text), b = pdfOf(EXAMPLES[1].text);
  expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0);
  expect(text(a)).not.toMatch(/CreationDate|ModDate/);
});
test('EP-24 text is made safe: brackets and backslashes are escaped, curly quotes and dashes become plain ones, anything outside Latin-1 becomes a question mark', () => {
  expect(latin1('\u201cHi\u201d \u2013 \u00e9 \u4e2d \ud83d\ude00')).toBe('"Hi" - \u00e9 ? ?');
  const s = text(pdfOf('Failed | a (b) \\ c | x) Tj ET (y'));
  expect(s).toContain('a \\(b\\) \\\\ c');
  expect(s).toContain('x\\) Tj ET \\(y');
  expect(s).not.toContain('(x) Tj ET (y)');
});
test('EP-25 long lines are wrapped at the width of the page, a word longer than a line is broken, and proof beyond 24 lines is cut with a note', () => {
  expect(wrap('aaa bbb ccc', 7)).toEqual(['aaa bbb', 'ccc']);
  expect(wrap('x'.repeat(25), 10)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
  expect(wrap('one\n\ntwo', 20)).toEqual(['one', '', 'two']);
  expect(NAME_WIDTH).toBeLessThan(PROOF_WIDTH);
  const proof = Array.from({ length: MAX_PROOF_LINES + 5 }, (_, i) => `line ${i + 1}`).join('\n');
  const s = text(pdfOf(`Failed | big | ${proof}`.replace(/\n/g, '\n  ')));
  expect(s).toContain('(line 24)');
  expect(s).not.toContain('(line 25)');
  expect(s).toContain('(\\(5 more lines not shown\\))');
});
test('EP-28 a long test name is cut on the summary page with three dots, and a short one is not', () => {
  const long = 'word '.repeat(20).trim();
  const s = text(pdfOf(`Passed | ${long} | x\nPassed | Short name | x`));
  expect(wrap(long, 66).length).toBeGreaterThan(1);
  expect(s).toContain(`(${wrap(long, 66)[0]}...) Tj`);
  expect(s).toContain('(Short name) Tj');
});
test('EP-26 a screenshot becomes a picture on its test page, and only that page', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const r = check('Passed | Sign in | ok\nFailed | Export CSV | bad', ['export-csv.png']);
  const { images, s } = inspect(buildPdf(toPack(r, { 0: { jpeg, width: 10, height: 5 } })));
  expect(images).toBe(1);
  expect(s).toContain('/Width 10 /Height 5 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length 4');
  expect(s).toContain('(Screenshot)');
  expect(inspect(pdfOf('Passed | Sign in | ok')).images).toBe(0);
});
test('EP-27 the status tag is a word as well as a colour, and the four colours are dark enough for white text', () => {
  const s = text(pdfOf('Passed | a | x\nFailed | b | x\nFlaky | c | x\nSkipped | d | x'));
  for (const w of ['PASSED', 'FAILED', 'FLAKY', 'SKIPPED']) expect(s).toContain(`(${w}) Tj`);
  const lum = (c) => { const f = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  for (const m of s.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg [\d.]+ [\d.]+ [\d.]+ 22 re f\n/g)) {
    const c = [Number(m[1]), Number(m[2]), Number(m[3])];
    expect(1.05 / (lum(c) + 0.05), c.join(',')).toBeGreaterThanOrEqual(4.5);
  }
});

// ---- the screen ----
test.describe('the Test Evidence Pack screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/test-evidence-pack'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('EP-40 it opens on a worked example: five tests, a page for each with its status word and proof', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Test Evidence Pack');
    await expect(page.getByTestId('pack-verdict')).toContainText('5 tests · 2 passed · 1 failed · 1 flaky · 1 skipped · read as Plain lines');
    await expect(page.getByTestId('pack-page')).toHaveCount(5);
    await expect(page.getByTestId('pack-page').nth(1)).toContainText('Failed');
    await expect(page.getByTestId('pack-page').nth(1)).toContainText('expected status 410, got 200');
  });
  test('EP-40b every status tag is a visible word beside its test name, in both themes (a passing test is not hidden)', async ({ page }) => {
    const tags = page.locator('[data-testid=pack-page] h3 em');
    await expect(tags).toHaveText(['Passed', 'Failed', 'Flaky', 'Skipped', 'Passed']);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      for (const t of await tags.all()) {
        const b = await t.boundingBox();
        expect(b.x, 'on the page, not moved away').toBeGreaterThan(300);
        expect(b.y).toBeGreaterThan(0);
        const c = await t.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(document.body).backgroundColor]);
        const lum = (rgb) => { const [r, g, bl] = rgb.match(/[\d.]+/g).slice(0, 3).map((v) => { v = Number(v) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
        const [hi, lo] = [lum(c[0]), lum(c[1])].sort((x, y) => y - x);
        expect((hi + 0.05) / (lo + 0.05), `${theme} ${await t.innerText()}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  test('EP-41 Download PDF saves a real PDF with one summary page and a page for each test', async ({ page }) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    expect(dl.suggestedFilename()).toBe('test-evidence-pack.pdf');
    const { pages } = inspect(fs.readFileSync(await dl.path()));
    expect(pages).toBe(6);
    await expect(page.getByTestId('pack-note')).toHaveText('Saved test-evidence-pack.pdf with 6 pages.');
  });
  test('EP-42 a screenshot is matched by file name, shown on its page, and put in the PDF as a picture', async ({ page }) => {
    await page.getByTestId('file-shots').setInputFiles([{ name: 'sign-in-with-a-valid-account.png', mimeType: 'image/png', buffer: PNG }, { name: 'stray.png', mimeType: 'image/png', buffer: PNG }]);
    await expect(page.getByTestId('shot-list')).toContainText('stray.png');
    await expect(page.getByTestId('pack-shot')).toHaveText('Screenshot: sign-in-with-a-valid-account.png');
    await expect(page.getByTestId('pack-issues')).toContainText('1 screenshot file matched no test and is left out: stray.png.');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    const { images, pages } = inspect(fs.readFileSync(await dl.path()));
    expect(images).toBe(1);
    expect(pages).toBe(6);
    await page.getByRole('button', { name: 'Remove All Screenshots' }).click();
    await expect(page.getByTestId('pack-shot')).toHaveCount(0);
  });
  test('EP-43 Load Result File reads a Playwright JSON file in the browser, and Undo brings the old text back', async ({ page }) => {
    await page.getByTestId('file-results').setInputFiles({ name: 'results.json', mimeType: 'application/json', buffer: Buffer.from(EXAMPLES[1].text) });
    await expect(page.getByTestId('pack-verdict')).toContainText('4 tests · 2 passed · 1 failed · 1 flaky · 0 skipped · read as Playwright JSON');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('pack-verdict')).toContainText('read as Plain lines');
  });
  test('EP-44 text that cannot be read says why in words, and nothing can be built', async ({ page }) => {
    await page.locator('#results').fill('{"a":1}');
    await expect(page.getByTestId('pack-issues')).toContainText('no "suites"');
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
    await page.locator('#results').fill('');
    await expect(page.getByTestId('pack-status')).toHaveText('Paste or load test results to build a pack.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
  });
  test('EP-45 Try Another Example cycles plain lines, Playwright JSON and JUnit XML', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('pack-verdict')).toContainText('read as Playwright JSON');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('pack-verdict')).toContainText('read as JUnit XML');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('pack-verdict')).toContainText('read as Plain lines');
  });
  test('EP-46 Copy Markdown copies exactly the summary', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/test-evidence-pack'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied).toBe(check(EXAMPLES[0].text).markdown);
    expect(copied).toContain('## 2. Reset a password with an expired link: Failed');
  });
  test('EP-47 nothing is sent anywhere, even while a PDF is built, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#results').fill('Passed | Kept | ok');
    await page.reload();
    await expect(page.locator('#results')).toHaveValue('Passed | Kept | ok');
    await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
    expect(sent).toEqual([]);
    for (const bad of ['{"text":5,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:evidence.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Test Evidence Pack');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`EP-48.${round + 1} no accessibility violations in either theme with example ${round + 1} and a screenshot`, async ({ page }) => {
      await page.getByTestId('file-shots').setInputFiles({ name: 'sign-in-with-a-valid-account.png', mimeType: 'image/png', buffer: PNG });
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('EP-48.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('EP-49 it works from the keyboard: Enter on Download PDF saves the file', async ({ page }) => {
    await page.getByRole('button', { name: 'Download PDF' }).focus();
    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    expect(dl.suggestedFilename()).toBe('test-evidence-pack.pdf');
  });
});
