import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { splitTemplates, toText, parseFields, placeholders, fontFamilies, lintTemplate, check, CHECKS, EXAMPLES, LIMITS } from '../src/apps/form-linter/logic.mjs';

const T = (name, text) => ({ name, text });
const KNOWN = ['customer', 'total', 'invoice_id'];
const one = (text, id, known = KNOWN) => lintTemplate(T('x', text), known).checks.find((c) => c.id === id);
const LOGO = '<img class="logo" src="a.svg" alt="Logo">';

// ---- the box, the field list and the readers ----
test('FL-01 templates are split on === Name === lines, text before the first line is Template 1, and empty ones are dropped', () => {
  expect(splitTemplates('<p>a</p>\n=== A ===\n<p>b</p>\n=== B ===\n\n=== C ===\n<p>c</p>')).toEqual([T('Template 1', '<p>a</p>'), T('A', '<p>b</p>'), T('C', '<p>c</p>')]);
  expect(splitTemplates(toText(EXAMPLES[0].templates)).map((s) => s.name)).toEqual(EXAMPLES[0].templates.map((s) => s.name));
  expect(splitTemplates(null)).toEqual([]);
});
test('FL-02 the field list takes one name on each line or after a comma, drops braces, spaces and repeats, and keeps the case', () => {
  expect(parseFields(' customer \n{{total}}, Total\n\ncustomer')).toEqual(['customer', 'total', 'Total']);
  expect(parseFields(null)).toEqual([]);
});
test('FL-03 a placeholder is the field name without its marks: !, :width, :>width and |filter; block marks are not fields', () => {
  const names = placeholders('{{a!}} {{b:20}} {{c:>10}} {{d|money}} {{e!:8|upper}}\n{{#items}}\n{{f}}\n{{/items}}').map((p) => p.name);
  expect(names).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  expect(placeholders('x\n{{late}}')[0]).toEqual({ name: 'late', line: 2 });
});
test('FL-04 font families: the first name of each list, quotes off, generic names alone ignored, a font tag counts', () => {
  expect(fontFamilies('p{font-family:"Times New Roman",serif}\nspan{font-family: Roboto, sans-serif;}\n<font face="Arial">').map((f) => f.family)).toEqual(['Times New Roman', 'Roboto', 'Arial']);
  expect(fontFamilies('p{font-family:sans-serif}\nb{font-family:inherit}')).toEqual([]);
  expect(fontFamilies('<p style="font-family:\'Courier New\', monospace">x</p>').map((f) => f.family)).toEqual(['Courier New']);
});

// ---- the four checks ----
test('FL-10 logo: an img or svg that says logo in its alt, class, id or file name, or the {{logo}} placeholder; a picture with no such name is not a logo', () => {
  for (const ok of ['<img src="a.png" alt="Company logo">', '<svg class="brand-logo"></svg>', '<img src="logo.png">', '<img id="logo" src="x">', 'Hello {{logo}}']) expect(one(ok, 'logo').state, ok).toBe('pass');
  for (const no of ['<img src="photo.png" alt="A boiler">', '<p>Our logo is great</p>', '<p>Company</p>']) expect(one(no, 'logo').state, no).toBe('fail');
  expect(one('<p>x</p>', 'logo').detail).toBe(CHECKS[0].ask);
});
test('FL-11 fields: a placeholder that is not in the data fails and is named with its line; built-in page and pages are never unknown', () => {
  const c = one(`${LOGO}\n{{customer}} {{nope}}\n{{total|money}} {{nope}} {{page}}/{{pages}}`, 'fields');
  expect(c.state).toBe('fail');
  expect(c.items).toEqual(['nope']);
  expect(c.detail).toBe('This field is not in your data: nope (line 2).');
  expect(one('{{customer}} {{page}} {{pages}}', 'fields').state).toBe('pass');
});
test('FL-12 fields: the case must match, a block mark is not a field, and fields inside a block are checked', () => {
  expect(one('{{Customer}}', 'fields').state).toBe('fail');
  expect(one('{{#lines}}\n{{customer}}\n{{/lines}}', 'fields').state).toBe('pass');
  expect(one('{{#lines}}\n{{price}}\n{{/lines}}', 'fields').items).toEqual(['price']);
});
test('FL-13 fields: no field list or no placeholders is Not Applicable, never a pass', () => {
  expect(one('{{customer}}', 'fields', []).state).toBe('na');
  expect(one('<p>plain</p>', 'fields').state).toBe('na');
});
test('FL-14 fonts: one family passes (however it is written), two families fail and are named, none is Not Applicable', () => {
  expect(one('p{font-family:Roboto, sans-serif}\nb{font-family:"roboto"}', 'fonts').state).toBe('pass');
  const two = one('p{font-family:Roboto}\nh1{font-family:Georgia, serif}', 'fonts');
  expect(two.state).toBe('fail');
  expect(two.items).toEqual(['Roboto', 'Georgia']);
  expect(one('<p>x</p>', 'fonts').state).toBe('na');
});
test('FL-15 page number: {{page}}, {{pages}} or counter(page) passes; "Page 1 of 2" written out fails and says why; nothing at all fails', () => {
  for (const ok of ['Page {{page}}', 'of {{pages}}', '@page { @bottom-right { content: counter(page); } }']) expect(one(ok, 'page').state, ok).toBe('pass');
  const fixed = one('<p>Page 1 of 2</p>', 'page');
  expect(fixed.state).toBe('fail');
  expect(fixed.detail).toContain('writes the page number out');
  expect(one('<p>nothing</p>', 'page').detail).toBe(CHECKS[3].ask);
});

test('FL-16 a tag written over several lines is still read: a logo, a font tag, and the line numbers are those of the tag', () => {
  const split = 'p{margin:0}\n<img\n  class="company-logo"\n  src="a.svg">\n<font\n face="Arial">x</font>';
  expect(one(split, 'logo')).toMatchObject({ state: 'pass', detail: expect.stringContaining('Line 2:') });
  expect(fontFamilies(split)).toEqual([{ family: 'Arial', line: 5 }]);
  expect(one('<p>\n{{logo}}</p>', 'logo').detail.startsWith('Line 2:')).toBe(true);
});
test('FL-17 built-in placeholders are matched without regard to capitals, and a template with only built-ins and a logo has no field to check', () => {
  expect(one('{{Page}} of {{Pages}}', 'fields').state).toBe('na');
  expect(one('{{page}} {{LOGO}}', 'fields').state).toBe('na');
  expect(one('{{customer}} {{page}}', 'fields').detail).toBe('The one field exists in your data.');
  expect(one('{{customer}} {{total}} {{page}}', 'fields').detail).toBe('All 2 fields exist in your data.');
  expect(one('{{Page}}', 'page').state).toBe('pass');
});

// ---- the report ----
test('FL-20 the worked examples give exactly the written results: Mixed has one clean form and two that need fixes, with the right checks failing', () => {
  const r = check(EXAMPLES[0].templates, parseFields(EXAMPLES[0].fields));
  expect(r.counts).toEqual({ templates: 3, clean: 1, fixes: 2 });
  const fails = (n) => r.templates.find((t) => t.name === n).checks.filter((c) => c.state === 'fail').map((c) => c.id);
  expect(fails('Work Order Sheet')).toEqual(['logo', 'fields']);
  expect(fails('Contract Letter')).toEqual(['fonts', 'page']);
  expect(fails('Invoice')).toEqual([]);
  expect(check(EXAMPLES[1].templates, parseFields(EXAMPLES[1].fields)).counts).toEqual({ templates: 2, clean: 2, fixes: 0 });
  expect(check(EXAMPLES[2].templates, parseFields(EXAMPLES[2].fields)).templates[0].fails).toBe(4);
});
test('FL-21 the worst template comes first, and equal ones are in name order', () => {
  const r = check([T('B', LOGO), T('A', LOGO), T('C', `${LOGO}\n{{page}}`)], KNOWN);
  expect(r.templates.map((t) => t.name)).toEqual(['A', 'B', 'C']);
  const w = check([T('Good', `${LOGO}\n{{page}}\np{font-family:A}`), T('Bad', 'x')], KNOWN);
  expect(w.templates.map((t) => t.name)).toEqual(['Bad', 'Good']);
});
test('FL-22 no templates gives the empty state and no markdown', () => {
  expect(check([], KNOWN)).toMatchObject({ state: 'empty', markdown: '' });
  expect(check(null, KNOWN).state).toBe('empty');
  expect(check([T('x', '  ')], KNOWN).state).toBe('empty');
});
test('FL-23 too many templates, a template that is too long and too many fields are said out loud, and only the allowed part is used', () => {
  const many = Array.from({ length: LIMITS.templates + 2 }, (_, i) => T(`T${i}`, LOGO));
  expect(check(many, KNOWN).templates).toHaveLength(LIMITS.templates);
  expect(check(many, KNOWN).issues[0]).toBe(`Only the first ${LIMITS.templates} templates were checked.`);
  expect(check([T('Long', 'x'.repeat(LIMITS.chars + 5))], KNOWN).issues[0]).toBe(`"Long" is longer than ${LIMITS.chars} characters, so only the first ${LIMITS.chars} were read.`);
  const names = Array.from({ length: LIMITS.fields + 3 }, (_, i) => `f${i}`);
  expect(check([T('x', LOGO)], names).issues[0]).toBe(`Only the first ${LIMITS.fields} fields were used.`);
});
test('FL-24 the markdown has the summary and a box for each check: ticked for pass, empty for fail, a dash for not applicable', () => {
  const md = check(EXAMPLES[0].templates, parseFields(EXAMPLES[0].fields)).markdown;
  expect(md.startsWith('# Form Template Linter\n\n3 templates: 1 clean, 2 need fixes.')).toBe(true);
  expect(md).toContain('## Work Order Sheet: Needs fixes');
  expect(md).toMatch(/- \[ \] Fields: This field is not in your data: tech_name \(line 4\)\./);
  expect(md).toMatch(/- \[x\] Fonts: One font family: Roboto\./);
  expect(check([T('x', '<p>plain</p>')], []).markdown).toContain('- [-] Fields (not applicable):');
});
test('FL-25 the same templates always give the same report, whatever the order or repeats', () => {
  const a = check(EXAMPLES[0].templates, KNOWN).markdown;
  expect(check([...EXAMPLES[0].templates].reverse(), KNOWN).markdown).toBe(a);
  expect(check(EXAMPLES[0].templates, KNOWN).markdown).toBe(a);
});

// ---- the screen ----
test.describe('the Form Template Linter screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/form-template-linter'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('FL-40 it opens on a worked example: one of three templates clean, the worst first', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Form Template Linter');
    await expect(page.getByTestId('lint-verdict')).toContainText('1 of 3 templates are clean');
    await expect(page.getByTestId('lint-card')).toHaveCount(3);
    await expect(page.getByTestId('lint-card').last()).toContainText('Invoice: 4 of 4');
  });
  test('FL-40b the Clean tag is on screen beside the template name, not hidden', async ({ page }) => {
    const clean = page.getByTestId('lint-card').last().locator('h3 em');
    await expect(clean).toHaveText('Clean');
    const b = await clean.boundingBox();
    expect(b.x).toBeGreaterThan(300);
    expect(b.y).toBeGreaterThan(0);
  });
  test('FL-41 each check says Pass, Fail or Not Applicable in words, with a mark hidden from screen readers, and a fail says what to do', async ({ page }) => {
    const card = page.getByTestId('lint-card').nth(1);
    await expect(card.getByTestId('lint-check')).toHaveCount(4);
    const fails = card.locator('[data-testid=lint-check][data-state=fail]');
    await expect(fails).toHaveCount(2);
    await expect(fails.first()).toContainText('Fail · Logo:');
    await expect(fails.first().locator('.mark')).toHaveAttribute('aria-hidden', 'true');
  });
  test('FL-42 editing the templates or the field list re-checks at once', async ({ page }) => {
    await page.locator('#templates').fill('=== One ===\n<p>{{zzz}}</p>');
    await expect(page.getByTestId('lint-verdict')).toContainText('0 of 1 template is clean');
    await expect(page.getByTestId('lint-check').filter({ hasText: 'Fields' })).toContainText('zzz (line 1)');
    await page.locator('#fields').fill('zzz');
    await expect(page.getByTestId('lint-check').filter({ hasText: 'Fields' })).toContainText('Pass');
  });
  test('FL-43 no templates shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#templates').fill('');
    await expect(page.getByTestId('lint-status')).toHaveText('Paste at least one template to check.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('FL-44 Try Another Example cycles the three, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('lint-verdict')).toContainText('2 of 2 templates are clean');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('lint-verdict')).toContainText('0 of 1 template is clean');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('lint-verdict')).toContainText('1 of 3 templates are clean');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#templates')).toHaveValue(/Work Order Sheet/);
  });
  test('FL-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/form-template-linter'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Form Template Linter')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('form-template-linter.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('FL-46 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#templates').fill('=== Kept ===\n<p>kept</p>');
    await page.reload();
    await expect(page.locator('#templates')).toHaveValue('=== Kept ===\n<p>kept</p>');
    expect(sent).toEqual([]);
    for (const bad of ['{"text":5,"fields":null,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:formlint.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Form Template Linter');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`FL-47.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('FL-47.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('FL-48 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('lint-verdict')).toContainText('2 of 2 templates are clean');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
