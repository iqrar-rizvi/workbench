import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { parseSize, parseRules, parseSlots, audit, WEIGHT, DEFAULT_RULES, LIMITS, EXAMPLES } from '../src/apps/slot-audit/logic.mjs';

const RULES = parseRules(DEFAULT_RULES).rules;
const one = (line, rules = RULES) => audit(`Name | ${line}`, rules).slots[0];
const ids = (s) => s.findings.map((f) => f.id);
const GOOD = 'image | a.jpg | 640x360 | A boiler | yes';

// ---- the readers ----
test('SA-01 a size is width x height with x or the times sign, in digits only, and zero or text is not a size', () => {
  expect(parseSize('64x64')).toEqual({ w: 64, h: 64 });
  expect(parseSize(' 1600 \u00d7 900 ')).toEqual({ w: 1600, h: 900 });
  for (const bad of ['', 'big', '0x10', '10x', '64', '1,6x2']) expect(parseSize(bad), bad).toBeNull();
});
test('SA-02 rules are one kind a line (smallest, largest, shape); a heading, a comment and a blank line are skipped, and a bad line is named and skipped', () => {
  const r = parseRules('Kind | Smallest | Largest | Shape\n# note\n\nicon | 16x16 | 64x64 | 1:1\nimage|320x180|2400x1600|any\nlogo | 16x16 | 8x8 | 1:1\nicon | 1x1 | 2x2\nhero | 1x1 | 2x2 | wide');
  expect(r.rules.map((x) => x.kind)).toEqual(['icon', 'image']);
  expect(r.rules[0].ratio).toEqual({ a: 1, b: 1, text: '1:1' });
  expect(r.rules[1].ratio).toBeNull();
  expect(r.problems).toEqual([
    'Rule line 6 was skipped: the smallest size is bigger than the largest.',
    'Rule line 7 was skipped: icon already has a rule.',
    'Rule line 8 was skipped: write it as kind | smallest 16x16 | largest 128x128 | 1:1 (or any).',
  ]);
});
test('SA-03 slots take pipes or tabs, skip a heading line and blank lines, name the lines with too few cells, and treat an empty used cell as yes', () => {
  const r = parseSlots('Slot | Kind | File | Size | Alt | Used\nHero | image | h.jpg | 640x360 | A boiler\nbroken | image\n\nIcon\ticon\ti.svg\t24x24\tSearch\tno');
  expect(r.slots.map((s) => [s.name, s.used])).toEqual([['Hero', true], ['Icon', false]]);
  expect(r.skipped).toEqual([3]);
  expect(parseSlots(null)).toEqual({ slots: [], skipped: [] });
});
test('SA-03b a slot called Slot, or a kind called kind, is not mistaken for a heading line', () => {
  expect(parseSlots('Slot | Kind | File | Size | Alt | Used\nSlot | image | a.jpg | 1x1 | x').slots.map((s) => s.name)).toEqual(['Slot']);
  expect(parseRules('kind | 1x1 | 5x5 | any').rules.map((r) => r.kind)).toEqual(['kind']);
});
test('SA-04 used is no, n, false, 0 or unused in any case; anything else counts as used', () => {
  for (const no of ['no', 'NO', 'n', 'False', '0', 'unused']) expect(parseSlots(`a | image | f | 1x1 | x | ${no}`).slots[0].used, no).toBe(false);
  for (const yes of ['yes', '', 'in use']) expect(parseSlots(`a | image | f | 1x1 | x | ${yes}`).slots[0].used, yes).toBe(true);
});

// ---- the findings ----
test('SA-10 a slot that follows every rule has no findings', () => {
  expect(one(GOOD).findings).toEqual([]);
  expect(one(GOOD).score).toBe(0);
});
test('SA-11 no alt text is a label finding, worded for the kind: alt text for an image, a label for an icon', () => {
  expect(one('image | a.jpg | 640x360 |  | yes').findings[0].text).toMatch(/^No alt text\./);
  expect(one('icon | a.svg | 24x24 |  | yes').findings[0].text).toMatch(/^No label\./);
  expect(ids(one('icon | a.svg | 24x24 |  | yes'))).toEqual(['label']);
});
test('SA-12 the alt text decorative is allowed on an image and is a finding on an icon, in any case', () => {
  expect(one('image | a.jpg | 640x360 | Decorative | yes').findings).toEqual([]);
  expect(ids(one('icon | a.svg | 24x24 | decorative | yes'))).toEqual(['label']);
});
test('SA-13 a size under the smallest or over the largest fails on either side, and the limits themselves pass', () => {
  expect(one('image | a.jpg | 319x180 | x | yes').findings[0].text).toBe('319x180 is smaller than the smallest allowed, 320x180.');
  expect(one('image | a.jpg | 320x179 | x | yes').findings[0].id).toBe('size');
  expect(one('image | a.jpg | 2401x1600 | x | yes').findings[0].text).toBe('2401x1600 is bigger than the largest allowed, 2400x1600.');
  expect(one('image | a.jpg | 320x180 | x | yes').findings).toEqual([]);
  expect(one('image | a.jpg | 2400x1600 | x | yes').findings).toEqual([]);
});
test('SA-14 a shape rule allows 2 percent either way and names the shape it found, reduced', () => {
  expect(ids(one('icon | a.svg | 32x24 | Cart | yes'))).toEqual(['shape']);
  expect(one('icon | a.svg | 32x24 | Cart | yes').findings[0].text).toBe('32x24 is 4:3, not the 1:1 this kind needs.');
  expect(one('icon | a.svg | 100x99 | Cart | yes').findings).toEqual([]);
  expect(ids(one('icon | a.svg | 100x97 | Cart | yes'))).toEqual(['shape']);
  const wide = parseRules('banner | 100x50 | 4000x3000 | 16:9').rules;
  expect(one('banner | b.png | 1920x1080 | x | yes', wide).findings).toEqual([]);
  expect(ids(one('banner | b.png | 1000x1000 | x | yes', wide))).toEqual(['shape']);
});
test('SA-15 a size that cannot be read is a finding that says how to write it, and the shape is not guessed', () => {
  const s = one('image | a.jpg | big | x | yes');
  expect(ids(s)).toEqual(['size']);
  expect(s.findings[0].text).toBe('The size "big" could not be read. Write it like 64x64.');
});
test('SA-16 a kind with no rule says its size and shape were not checked, instead of passing', () => {
  const s = one('video | a.mp4 | 640x360 | Promo | yes');
  expect(ids(s)).toEqual(['rule']);
  expect(s.findings[0].text).toContain('"video"');
  expect(one('ICON | a.svg | 24x24 | Search | yes').findings, 'kinds match without regard to capitals').toEqual([]);
});
test('SA-16b a size that cannot be read is said even when the kind has no rule, and no rules at all is said once for the page', () => {
  expect(ids(one('video | a.mp4 | big | x | yes'))).toEqual(['size', 'rule']);
  expect(audit('a | image | f.jpg | 1x1 | x', '').issues).toEqual(['There are no size rules, so no slot has its size or shape checked. Add one line for each kind.']);
});
test('SA-17 two slots with the same file name each get a repeated-file finding naming the other; case, ./ and spaces do not hide it', () => {
  const r = audit(`A | image | Hero.JPG | 640x360 | x | yes\nB | image | ./hero.jpg | 640x360 | x | yes\nC | image | other.jpg | 640x360 | x | yes`, RULES);
  const by = (n) => r.slots.find((s) => s.name === n);
  expect(by('A').findings[0].text).toBe('The file Hero.JPG is also used by "B".');
  expect(by('B').findings[0].text).toBe('The file ./hero.jpg is also used by "A".');
  expect(by('C').findings).toEqual([]);
});
test('SA-17c a slot marked not used does not count as sharing a file, so the slot that is used is not flagged for it', () => {
  const r = audit('Old | image | h.jpg | 640x360 | x | no\nNew | image | h.jpg | 640x360 | x | yes', RULES);
  expect(ids(r.slots.find((s) => s.name === 'Old'))).toEqual(['unused']);
  expect(r.slots.find((s) => s.name === 'New').findings).toEqual([]);
});
test('SA-17b two slots with the same name and the same file do not name themselves', () => {
  const r = audit(`Same | image | a.jpg | 640x360 | x | yes\nSame | image | a.jpg | 640x360 | x | yes`, RULES);
  expect(r.slots[0].findings[0].text).toBe('The file a.jpg is also used by "Same".');
});
test('SA-18 a slot marked not used is a finding, and a missing file name is a finding', () => {
  expect(ids(one('image | a.jpg | 640x360 | x | no'))).toEqual(['unused']);
  expect(ids(one('image |  | 640x360 | x | yes'))).toEqual(['file']);
});
test('SA-19 the findings of a slot are worst first, and the score is the sum of their weights', () => {
  const s = one('icon | a.svg | 8x6 |  | no');
  expect(ids(s)).toEqual(['label', 'size', 'shape', 'unused']);
  expect(s.score).toBe(WEIGHT.label + WEIGHT.size + WEIGHT.shape + WEIGHT.unused);
});

// ---- the report ----
test('SA-20 the worked examples give exactly the written results', () => {
  const m = audit(EXAMPLES[0].slots, EXAMPLES[0].rules);
  expect(m.counts).toEqual({ slots: 9, clean: 2, flagged: 7, findings: 7 });
  expect(m.slots.map((s) => s.name)).toEqual(['Menu icon', 'Team photo', 'Cart icon', 'Divider', 'Footer logo', 'Home hero', 'Old promo', 'Pricing banner', 'Search icon']);
  expect(audit(EXAMPLES[1].slots, EXAMPLES[1].rules).counts).toEqual({ slots: 5, clean: 5, flagged: 0, findings: 0 });
  const n = audit(EXAMPLES[2].slots, EXAMPLES[2].rules);
  expect(n.counts).toEqual({ slots: 5, clean: 0, flagged: 5, findings: 11 });
  expect(n.slots[0].name).toBe('Gallery 1');
});
test('SA-21 the worst slot comes first, equal ones are in name order, and clean slots come last', () => {
  const r = audit(`Zed | image | z.jpg | 640x360 |  | yes\nAbe | image | a.jpg | 640x360 |  | yes\nFine | image | f.jpg | 640x360 | ok | yes\nWorse | image | w.jpg | 100x100 |  | no`, RULES);
  expect(r.slots.map((s) => s.name)).toEqual(['Worse', 'Abe', 'Zed', 'Fine']);
});
test('SA-22 no slots gives the empty state and no markdown, and rule problems are still said', () => {
  expect(audit('', RULES)).toMatchObject({ state: 'empty', markdown: '' });
  expect(audit(null, null).state).toBe('empty');
  expect(audit('   \n#x', 'junk').issues).toEqual(['Rule line 1 was skipped: write it as kind | smallest 16x16 | largest 128x128 | 1:1 (or any).']);
});
test('SA-23 skipped lines, too many slots and too many rules are said out loud, and only the allowed part is used', () => {
  const many = Array.from({ length: LIMITS.slots + 2 }, (_, i) => `S${i} | image | f${i}.jpg | 640x360 | x | yes`).join('\n');
  const r = audit(`bad line\n${many}`, RULES);
  expect(r.slots).toHaveLength(LIMITS.slots);
  expect(r.issues).toEqual(['Line 1 was skipped: a slot needs at least a name, kind, file and size.', `Only the first ${LIMITS.slots} slots were checked.`]);
  const rules = Array.from({ length: LIMITS.rules + 1 }, (_, i) => `k${i} | 1x1 | 9x9 | any`).join('\n');
  expect(audit(`a | k0 | f | 5x5 | x`, rules).issues).toEqual([`Only the first ${LIMITS.rules} rules were used.`]);
});
test('SA-24 the markdown has the summary, a ticked box for a clean slot, an empty box with its findings for the rest', () => {
  const md = audit(EXAMPLES[0].slots, EXAMPLES[0].rules).markdown;
  expect(md.startsWith('# Image and Icon Slot Audit\n\n9 slots: 2 clean, 7 with findings (7 in all).')).toBe(true);
  expect(md).toContain('- [x] Search icon (icon): clean');
  expect(md).toContain('- [ ] Cart icon (icon, cart.svg): 1 finding\n  - 32x24 is 4:3, not the 1:1 this kind needs.');
});
test('SA-25 the same list always gives the same report, whatever the order of the lines', () => {
  const lines = EXAMPLES[0].slots.split('\n');
  const a = audit(EXAMPLES[0].slots, EXAMPLES[0].rules).markdown;
  expect(audit([lines[0], ...lines.slice(1).reverse()].join('\n'), EXAMPLES[0].rules).markdown).toBe(a);
});

// ---- the screen ----
test.describe('the Image and Icon Slot Audit screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/image-icon-slot-audit'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('SA-40 it opens on a worked example: two of nine slots clean, the worst first', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Image and Icon Slot Audit');
    await expect(page.getByTestId('slot-verdict')).toContainText('2 of 9 slots are clean');
    await expect(page.getByTestId('slot-card')).toHaveCount(9);
    await expect(page.getByTestId('slot-card').first()).toContainText('Menu icon');
    await expect(page.getByTestId('slot-card').last().locator('h3 em')).toHaveText('Clean');
  });
  test('SA-40b the Clean tag is on screen beside the slot name, not hidden', async ({ page }) => {
    const b = await page.getByTestId('slot-card').last().locator('h3 em').boundingBox();
    expect(b.x).toBeGreaterThan(300);
    expect(b.height).toBeGreaterThan(10);
  });
  test('SA-41 each finding says what is wrong in words with a mark hidden from screen readers', async ({ page }) => {
    const f = page.getByTestId('slot-card').nth(2).getByTestId('slot-finding');
    await expect(f).toHaveCount(1);
    await expect(f).toContainText('Shape: 32x24 is 4:3, not the 1:1 this kind needs.');
    await expect(f.locator('.mark')).toHaveAttribute('aria-hidden', 'true');
  });
  test('SA-42 editing the slots or the rules re-checks at once', async ({ page }) => {
    await page.locator('#slots').fill('Hero | image | h.jpg | 100x100 | A boiler | yes');
    await expect(page.getByTestId('slot-finding')).toContainText('smaller than the smallest allowed, 320x180');
    await page.locator('#rules').fill('image | 50x50 | 500x500 | any');
    await expect(page.getByTestId('slot-verdict')).toContainText('1 of 1 slot is clean');
  });
  test('SA-43 no slots shows a plain message and nothing to copy', async ({ page }) => {
    await page.locator('#slots').fill('');
    await expect(page.getByTestId('slot-status')).toHaveText('Paste at least one slot to audit.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('SA-44 Try Another Example cycles the three, and Undo brings the first back', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('slot-verdict')).toContainText('5 of 5 slots are clean');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('slot-verdict')).toContainText('0 of 5 slots are clean');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('slot-verdict')).toContainText('2 of 9 slots are clean');
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#slots')).toHaveValue(/Home hero/);
  });
  test('SA-45 Copy Markdown copies exactly the report, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/image-icon-slot-audit'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Image and Icon Slot Audit')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('image-icon-slot-audit.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('SA-46 the draft is kept in this browser, nothing is sent anywhere, and a hand-edited draft still opens', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#slots').fill('Kept | image | k.jpg | 640x360 | x | yes');
    await page.reload();
    await expect(page.locator('#slots')).toHaveValue('Kept | image | k.jpg | 640x360 | x | yes');
    expect(sent).toEqual([]);
    for (const bad of ['{"slots":5,"rules":null,"at":"x"}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:slotaudit.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Image and Icon Slot Audit');
    }
  });
  for (const round of [0, 1, 2]) {
    test(`SA-47.${round + 1} no accessibility violations in either theme with example ${round + 1}`, async ({ page }) => {
      for (let i = 0; i < round; i++) await page.getByRole('button', { name: 'Try Another Example' }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
        const r = await new AxeBuilder({ page }).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} ${round}`).toEqual([]);
      }
    });
  }
  test('SA-47.4 buttons are at least 40px high, and nothing scrolls sideways at phone width', async ({ page }) => {
    for (const b of await page.locator('main button:visible').all()) expect(Math.round((await b.boundingBox()).height), await b.innerText()).toBeGreaterThanOrEqual(40);
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('SA-48 it works from the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('slot-verdict')).toContainText('5 of 5 slots are clean');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  });
});
