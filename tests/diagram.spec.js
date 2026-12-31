import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { wrap, readMode, draw, LIMITS, EXAMPLES } from '../src/apps/test-diagram/logic.mjs';

const kinds = (r) => r.nodes.map((n) => n.kind);
const labels = (r) => r.nodes.map((n) => n.label);
const edge = (r, from, to) => r.edges.find((e) => e.from === from && e.to === to);
// The pictures are read back with the browser's own XML parser, so a broken tag or a loose character fails here.
const parse = async (page, svg) => { await page.goto('./'); return page.evaluate((x) => { const d = new DOMParser().parseFromString(x, 'image/svg+xml'); const n = (q) => d.querySelectorAll(q).length; return { err: n('parsererror'), role: d.documentElement.getAttribute('role'), title: d.querySelector('title')?.textContent, groups: n('g[data-node]'), paths: n('path.dg-edge'), diamonds: n('polygon.dg-dec'), ends: n('rect.dg-end'), tests: n('rect.dg-test'), boxes: n('rect.dg-node'), labels: [...d.querySelectorAll('text.dg-lbl')].map((t) => t.textContent), injected: n('img, b, script') }; }, svg); };

// ---- the readers ----
test('TD-01 a list is read as titles when a line has > (or a chevron) between words, and as steps otherwise; bullets and numbers are not part of the text', () => {
  expect(readMode('Open the page\nPress Sign in')).toBe('steps');
  expect(readMode('Sign in > accepts a valid account')).toBe('titles');
  expect(readMode('Sign in \u203a rejects a wrong password')).toBe('titles');
  expect(readMode('Press the > button')).toBe('titles');
  expect(readMode('Is a>b true?')).toBe('steps');
  expect(labels(draw('1. Open the page\n- Press Sign in\n2) Done'))).toEqual(['Open the page', 'Press Sign in', 'Done']);
});
test('TD-01b one step with > in it does not turn a list of steps into titles, but half the lines or more do', () => {
  const r = draw('Open Settings > Profile\nDid the name save?\nNo: Show the error');
  expect(r.mode).toBe('steps');
  expect(kinds(r)).toEqual(['step', 'decision', 'branch']);
  expect(readMode('A > b\nplain')).toBe('titles');
  expect(readMode('')).toBe('steps');
});
test('TD-02 a label is wrapped at word breaks into lines no longer than the width, a long word is broken, and too many lines end with an ellipsis', () => {
  expect(wrap('Open the sign-in page and type a valid email', 20)).toEqual(['Open the sign-in', 'page and type a', 'valid email']);
  expect(wrap('abcdefghijklmnopqrstuvwxyz', 10)).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz']);
  const long = wrap('one two three four five six seven eight nine ten', 8, 3);
  expect(long).toHaveLength(3);
  expect(long[2].endsWith('\u2026')).toBe(true);
  expect(wrap('', 10)).toEqual([]);
});

// ---- steps ----
test('TD-10 plain steps are boxes joined in the order written, with no labels on the arrows', () => {
  const r = draw('Open the page\nType a name\nPress Save');
  expect(kinds(r)).toEqual(['step', 'step', 'step']);
  expect(r.edges).toEqual([{ from: 'n1', to: 'n2', label: '' }, { from: 'n2', to: 'n3', label: '' }]);
  expect(r.summary).toBe('3 steps, 0 decisions');
});
test('TD-11 a line ending in ? is a decision: the next step is its yes arrow, and a No: line is its no branch', () => {
  const r = draw('Press Sign in\nDid sign-in succeed?\nNo: Show the sign-in error\nCheck the dashboard');
  expect(kinds(r)).toEqual(['step', 'decision', 'branch', 'step']);
  expect(edge(r, 'n2', 'n4').label).toBe('yes');
  expect(edge(r, 'n2', 'n3').label).toBe('no');
  expect(r.summary).toBe('3 steps, 1 decision');
});
test('TD-12 Else: and Otherwise: work like No:, in any case, and a second No: line right after the first carries on from it', () => {
  for (const word of ['No', 'else', 'OTHERWISE']) expect(kinds(draw(`Ready?\n${word}: Stop\nGo on`)), word).toEqual(['decision', 'branch', 'step']);
  const r = draw('Paid?\nNo: Show an error\nNo: Keep the cart\nFinish');
  expect(edge(r, 'n1', 'n2').label).toBe('no');
  expect(edge(r, 'n2', 'n3')).toEqual({ from: 'n2', to: 'n3', label: '' });
  expect(edge(r, 'n1', 'n4').label).toBe('yes');
});
test('TD-13 a No: line with no question before it is drawn as a normal step and the page says so; a No: with nothing after it is a normal step too', () => {
  const r = draw('Open\nNo: Close it');
  expect(kinds(r)).toEqual(['step', 'step']);
  expect(r.issues).toEqual(['Line 2 starts with No: but no question comes before it, so it is drawn as a normal step.']);
  expect(kinds(draw('Ready?\nNo:'))).toEqual(['decision', 'step']);
  expect(kinds(draw('Ready?\nSomething\nNo: Stop'))).toEqual(['decision', 'step', 'step']);
});
test('TD-14 blank lines and # comment lines are skipped, and a label longer than 120 characters is cut with an ellipsis', () => {
  const r = draw(`# note\n\nOpen\n${'x'.repeat(200)}`);
  expect(r.nodes).toHaveLength(2);
  expect(r.nodes[1].label).toHaveLength(LIMITS.label);
  expect(r.nodes[1].label.endsWith('\u2026')).toBe(true);
});
test('TD-15 more than 60 steps are cut and the page says so', () => {
  const r = draw(Array.from({ length: LIMITS.steps + 5 }, (_, i) => `Step number ${i}`).join('\n'));
  expect(r.nodes).toHaveLength(LIMITS.steps);
  expect(r.issues).toEqual([`Only the first ${LIMITS.steps} steps were drawn.`]);
});

// ---- titles ----
test('TD-20 titles with > become a tree: shared first parts are one suite, a title with no > is a test on its own, and the counts say so', () => {
  const r = draw('Sign in > works\nSign in > fails\nCheckout > Card > visa\nCheckout > Card > expired\nCheckout > Coupon > valid\nHistory loads');
  expect(r.mode).toBe('titles');
  expect(labels(r)).toEqual(['Sign in', 'works', 'fails', 'Checkout', 'Card', 'visa', 'expired', 'Coupon', 'valid', 'History loads']);
  expect(r.counts).toEqual({ suites: 4, tests: 6 });
  expect(r.summary).toBe('6 tests in 4 suites');
});
test('TD-21 suite names are matched without regard to capitals, a repeated title is drawn once and said, and the text version counts the tests under each suite', () => {
  const r = draw('Login > ok\nlogin > bad\nLogin > ok');
  expect(labels(r)).toEqual(['Login', 'ok', 'bad']);
  expect(r.issues).toEqual(['1 repeated title was drawn once.']);
  expect(r.outline.map((o) => o.text)).toEqual(['Login (2 tests)', 'ok', 'bad']);
  expect(draw('Login > ok\nLOGIN > OK').issues).toEqual(['1 repeated title was drawn once.']);
  expect(r.outline.map((o) => o.depth)).toEqual([0, 1, 1]);
});
test('TD-22 more than six levels are joined into the last box, and more than 200 titles are cut and said', () => {
  const deep = draw('a > b > c > d > e > f > g > h');
  expect(Math.max(...deep.nodes.map((n) => n.depth))).toBe(LIMITS.depth - 1);
  expect(deep.nodes.at(-1).label).toBe('f > g > h');
  const many = draw(Array.from({ length: LIMITS.titles + 3 }, (_, i) => `S > t${i}`).join('\n'));
  expect(many.issues).toEqual([`Only the first ${LIMITS.titles} titles were drawn.`]);
  expect(many.counts.tests).toBe(LIMITS.titles);
});

// ---- the drawing ----
test('TD-29 the text of a decision is wrapped narrower than the diamond, so no line is wider than 14 characters', () => {
  const r = draw('Was the payment accepted by the card network today?');
  expect(r.nodes[0].lines.length).toBeGreaterThan(2);
  for (const l of r.nodes[0].lines) expect(l.length).toBeLessThanOrEqual(14);
});
test('TD-30 the SVG is valid XML with a title, one group for each box and one path for each arrow, all inside its own size', async ({ page }) => {
  for (const e of EXAMPLES) {
    const r = draw(e.text);
    const d = await parse(page, r.svg);
    expect(d.err, e.name).toBe(0);
    expect(d.role).toBe('img');
    expect(d.title).toBe(r.title);
    expect(d.groups).toBe(r.nodes.length);
    expect(d.paths).toBe(r.edges.length);
    for (const n of r.nodes) { expect(n.x, n.label).toBeGreaterThanOrEqual(0); expect(n.x + n.w, n.label).toBeLessThanOrEqual(r.width); expect(n.y + n.h, n.label).toBeLessThanOrEqual(r.height); }
  }
});
test('TD-31 no two boxes overlap, in steps or in titles', () => {
  for (const e of EXAMPLES) {
    const { nodes } = draw(e.text);
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart, `${a.label} and ${b.label}`).toBe(true);
    }
  }
});
test('TD-32 text is escaped: a label with markup, quotes and an ampersand cannot add an element to the picture or break the Mermaid line', async ({ page }) => {
  const r = draw('Click <b>Save</b> & "close"\nIs <img src=x onerror=alert(1)> shown?');
  expect(r.svg).not.toContain('<b>');
  expect(r.svg).not.toContain('<img');
  const d = await parse(page, r.svg);
  expect(d.err).toBe(0);
  expect(d.injected).toBe(0);
  expect(r.mermaid).toContain('#quot;close#quot;');
  expect(r.mermaid).not.toMatch(/"close"/);
});
test('TD-33 a decision is a diamond, a no branch is a box with its own colour, a test is a rounded box, and the arrows say yes and no', async ({ page }) => {
  const s = await parse(page, draw(EXAMPLES[0].text).svg);
  expect([s.diamonds, s.ends, s.labels]).toEqual([1, 1, ['no', 'yes']]);
  const t = await parse(page, draw(EXAMPLES[1].text).svg);
  expect([t.tests, t.boxes]).toEqual([10, 5]);
});
test('TD-34 the Mermaid text starts with the direction (top down for steps, left to right for titles), shapes follow the kind, and every arrow is listed', () => {
  const s = draw(EXAMPLES[0].text);
  expect(s.mermaid.split('\n')[0]).toBe('flowchart TD');
  expect(s.mermaid).toContain('n4{"Did sign-in succeed?"}');
  expect(s.mermaid).toContain('n4 -->|no| n5');
  expect(s.mermaid).toContain('n4 -->|yes| n6');
  const t = draw(EXAMPLES[1].text);
  expect(t.mermaid.split('\n')[0]).toBe('flowchart LR');
  expect(t.mermaid).toContain('n10("accepts a visa")');
  expect(t.mermaid.split('\n').filter((l) => l.includes('-->'))).toHaveLength(t.edges.length);
});
test('TD-35 the written version says every step in order, with the decision, its yes step and its no branch, so nothing is only in the picture', () => {
  const r = draw(EXAMPLES[2].text);
  expect(r.outline.map((o) => o.text)).toEqual([
    'Step 1: Add a product to the cart',
    'Step 2: Open the cart',
    'Step 3, a decision: Does the cart have items? if yes, go to step 4; if no: Show the empty cart message.',
    'Step 4: Press Checkout',
    'Step 5: Pay with a test card',
    'Step 6, a decision: Was the payment accepted? if yes, go to step 7; if no: Show the card error, then Keep the cart so the person can retry.',
    'Step 7: Check the order confirmation appears',
  ]);
  expect(draw('Ready?').outline[0].text).toBe('Step 1, a decision: Ready? if yes, the test ends.');
});
test('TD-36 the markdown holds the title, the Mermaid block and the written version, and is the same every time', () => {
  const r = draw(EXAMPLES[1].text);
  expect(r.markdown.startsWith('# Tests as Diagrams\n\nTest titles: 10 tests in 5 suites.\n\n```mermaid\nflowchart LR')).toBe(true);
  expect(r.markdown).toContain('## Written version\n\n- Sign in (3 tests)\n  - accepts a valid account');
  expect(draw(EXAMPLES[1].text).markdown).toBe(r.markdown);
});
test('TD-37 nothing gives the empty state, and the worked examples read as written', () => {
  expect(draw('')).toMatchObject({ state: 'empty', markdown: '' });
  expect(draw(null).state).toBe('empty');
  expect(draw('# only a comment').state).toBe('empty');
  expect(EXAMPLES.map((e) => draw(e.text).summary)).toEqual(['6 steps, 1 decision', '10 tests in 5 suites', '7 steps, 2 decisions']);
});

// ---- the screen ----
test.describe('the Tests as Diagrams screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/tests-as-diagrams'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('TD-40 it opens on a worked example: read as steps, a picture and the same content as a list', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Tests as Diagrams');
    await expect(page.getByTestId('diagram-verdict')).toContainText('Read as test steps · 6 steps, 1 decision');
    await expect(page.getByTestId('diagram').locator('svg g[data-node]')).toHaveCount(7);
    await expect(page.getByTestId('diagram-outline').locator('li')).toHaveCount(6);
    await expect(page.getByTestId('diagram-outline').locator('li').nth(3)).toContainText('a decision: Did sign-in succeed?');
  });
  test('TD-41 the picture is a labelled image, scrolls from the keyboard when wide, and its text is on screen', async ({ page }) => {
    await expect(page.getByTestId('diagram').locator('svg')).toHaveAttribute('role', 'img');
    await expect(page.getByTestId('diagram')).toHaveAttribute('tabindex', '0');
    await expect(page.getByTestId('diagram').locator('svg text.dg-t').first()).toBeVisible();
    await expect(page.getByRole('region', { name: /Flow diagram/ })).toBeVisible();
    const b = await page.getByTestId('diagram').locator('svg g[data-kind=decision]').boundingBox();
    expect(b.width).toBeGreaterThan(100);
  });
  test('TD-42 editing the box redraws at once, and a list with > switches to titles', async ({ page }) => {
    await page.locator('#steps').fill('Checkout > Card > visa\nCheckout > Card > expired');
    await expect(page.getByTestId('diagram-verdict')).toContainText('Read as test titles · 2 tests in 2 suites');
    await expect(page.getByTestId('diagram').locator('svg')).toHaveAttribute('data-mode', 'titles');
    await page.locator('#steps').fill('One\nTwo');
    await expect(page.getByTestId('diagram-verdict')).toContainText('Read as test steps · 2 steps, 0 decisions');
  });
  test('TD-43 nothing in the box shows a plain message and nothing to copy or save', async ({ page }) => {
    await page.locator('#steps').fill('');
    await expect(page.getByTestId('diagram-status')).toHaveText('Type or paste at least one step or test title.');
    for (const name of ['Copy Mermaid', 'Copy Markdown', 'Download .svg', 'Download .md']) await expect(page.getByRole('button', { name })).toBeDisabled();
  });
  test('TD-44 Try Another Example cycles the three, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('diagram-verdict')).toContainText('10 tests in 5 suites');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('diagram-verdict')).toContainText('7 steps, 2 decisions');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('diagram-verdict')).toContainText('6 steps, 1 decision');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#steps')).toHaveValue(/Open the sign-in page/);
  });
  test('TD-45 Copy Mermaid and Copy Markdown copy exactly their text; Download saves the SVG and the .md', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/tests-as-diagrams'); await page.reload();
    await page.getByRole('button', { name: 'Copy Mermaid' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    expect((await page.evaluate(() => window.__copied)).startsWith('flowchart TD\n')).toBe(true);
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    const md = await page.evaluate(() => window.__copied);
    expect(md.startsWith('# Tests as Diagrams')).toBe(true);
    const fs = await import('node:fs');
    const [svg] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .svg' }).click()]);
    expect(svg.suggestedFilename()).toBe('tests-as-diagrams.svg');
    const text = await fs.promises.readFile(await svg.path(), 'utf8');
    expect(text.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(text).toContain('var(--card,#f6f7f9)');
    const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(file.suggestedFilename()).toBe('tests-as-diagrams.md');
    expect(await fs.promises.readFile(await file.path(), 'utf8')).toBe(md + '\n');
  });
  test('TD-46 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#steps').fill('Kept one\nKept two');
    await page.reload();
    await expect(page.locator('#steps')).toHaveValue('Kept one\nKept two');
    expect(sent).toEqual([]);
    for (const bad of ['{"text":5,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:testdiagram.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Tests as Diagrams');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`TD-47.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('TD-47.4 the picture follows the theme: the box fill changes between light and dark', async ({ page }) => {
    const fill = async (t) => { await page.evaluate((x) => document.documentElement.setAttribute('data-theme', x), t); return page.getByTestId('diagram').locator('rect.dg-node').first().evaluate((e) => getComputedStyle(e).fill); };
    expect(await fill('light')).not.toBe(await fill('dark'));
  });
  test('TD-47.5 buttons are at least 40px high, and nothing but the diagram scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('TD-48 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('diagram-verdict')).toContainText('10 tests in 5 suites');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
