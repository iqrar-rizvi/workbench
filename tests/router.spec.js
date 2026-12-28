import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { route, cleanRules, checkRules, EXAMPLES, STARTER_RULES, LIMITS } from '../src/apps/escalation-router/logic.mjs';

const R = (...rows) => rows.map(([at, sev, plan, words, to], i) => ({ id: `r${i + 1}`, at, sev, plan, words, to }));
const T = (text, sev = '', plan = '', start = 'Tier 1') => ({ text, sev, plan, start });
const path = (r) => [r.start, ...r.hops.filter((h) => h.kind === 'move').map((h) => h.to)];

// ---- the rules ----
test('ER-01 the first rule that fits decides, reading from the top', () => {
  const r = route(T('refund please'), R(['Tier 1', '', '', 'refund', 'Billing'], ['Tier 1', '', '', 'refund', 'Tier 2']));
  expect(path(r)).toEqual(['Tier 1', 'Billing']);
  expect(r.hops[0].n).toBe(1);
});
test('ER-02 severity is "at least": the boundary fits, one below does not, higher fits', () => {
  const rules = R(['Tier 1', 'High', '', '', 'Tier 2']);
  expect(route(T('x', 'High'), rules).final).toBe('Tier 2');
  expect(route(T('x', 'Critical'), rules).final).toBe('Tier 2');
  expect(route(T('x', 'Medium'), rules).final).toBe('Tier 1');
  expect(route(T('x', 'Low'), rules).final).toBe('Tier 1');
});
test('ER-03 a plan rule fits only that plan', () => {
  const rules = R(['Tier 1', '', 'Business', '', 'Tier 2']);
  expect(route(T('x', '', 'Business'), rules).final).toBe('Tier 2');
  expect(route(T('x', '', 'Free'), rules).final).toBe('Tier 1');
});
test('ER-04 keywords match the start of a word, any one is enough, and case does not matter', () => {
  const rules = R(['Tier 1', '', '', 'invoice, refund', 'Billing']);
  expect(route(T('My INVOICES are wrong'), rules).final).toBe('Billing');
  expect(route(T('I want a Refund'), rules).final).toBe('Billing');
  expect(route(T('The preinvoice screen'), rules).final).toBe('Tier 1'); // not the start of a word
});
test('ER-05 a keyword is not matched inside a longer word, in any language', () => {
  const rules = R(['Tier 1', '', '', 'f\u00e9', 'X']);
  expect(route(T('un caf\u00e9'), rules).final).toBe('Tier 1');
  expect(route(T('F\u00e9 est nouveau'), rules).final).toBe('X');
});
test('ER-06 a ticket with no severity cannot fit a rule that needs one, and says so', () => {
  const r = route(T('outage', '', 'Business'), STARTER_RULES);
  expect(r.issues.join(' ')).toContain('The ticket has no severity.');
  expect(r.issues.join(' ')).toContain('cannot fit');
  expect(path(r)).toEqual(['Tier 1', 'Tier 2']); // the keyword rule still fits
});
test('ER-07 a ticket with no plan or severity is told which rules need them', () => {
  const r = route(T('hello'), STARTER_RULES);
  expect(r.issues[0]).toMatch(/no severity or plan/);
  expect(r.issues[0]).toContain('Rules 1, 3, 5');
});
test('ER-08 a ticket moves on tier by tier until no rule fits', () => {
  const r = route(T('The page crashes with an error', 'High', 'Standard'), STARTER_RULES);
  expect(path(r)).toEqual(['Tier 1', 'Tier 2', 'Engineering']);
  expect(r.ended).toBe('none');
  expect(r.final).toBe('Engineering');
});
test('ER-09 every other rule that also fits is listed, and says whether it would send the ticket somewhere else', () => {
  const r = route(T('I was charged twice and the invoice page crashes', 'Medium', 'Standard'), STARTER_RULES);
  expect(r.hops[0].also).toEqual([{ n: 4, to: 'Tier 2', differs: true, why: expect.any(String) }]);
  expect(r.issues.join(' ')).toContain('1 other rule that also fit would send it somewhere else');
  const same = route(T('x'), R(['Tier 1', '', '', '', 'Tier 2'], ['Tier 1', '', '', '', 'Tier 2']));
  expect(same.hops[0].also[0].differs).toBe(false);
  expect(same.issues.join(' ')).not.toContain('somewhere else');
});
test('ER-10 a loop between tiers stops the route, holds the ticket, and names the path', () => {
  const e = EXAMPLES[2];
  const r = route(e.ticket, e.rules);
  expect(r.ended).toBe('loop');
  expect(r.final).toBe('Tier 3');
  expect(r.issues.join(' ')).toContain('Tier 1 \u2192 Tier 2 \u2192 Tier 3 \u2192 Tier 1');
  expect(r.hops).toHaveLength(3);
});
test('ER-11 a rule that sends a ticket to the tier it is already at keeps it there', () => {
  const r = route(T('x'), R(['Tier 1', '', '', '', 'tier 1']));
  expect(r.ended).toBe('stays');
  expect(r.final).toBe('Tier 1');
});
test('ER-12 tier names match without regard to case or extra spaces', () => {
  const r = route(T('x', '', '', '  tier   1 '), R(['TIER 1', '', '', '', 'Tier  2'], ['tier 2', '', '', '', 'Engineering']));
  expect(path(r)).toEqual(['tier 1', 'Tier 2', 'Engineering']);
});
test('ER-13 no rule fits: the ticket stays at its starting tier, and it says so', () => {
  const r = route(T('hello', 'Low', 'Free'), R(['Tier 1', 'High', '', '', 'Tier 2']));
  expect(r.final).toBe('Tier 1');
  expect(r.hops).toEqual([]);
  expect(r.issues.join(' ')).toContain('No rule fits at Tier 1');
});
test('ER-14 a rule with no "at tier" applies at every tier', () => {
  const r = route(T('x', 'Critical'), R(['', 'Critical', '', '', 'Engineering']));
  expect(r.final).toBe('Engineering');
  expect(r.ended).toBe('stays'); // at Engineering the same rule keeps it there
});
test('ER-15 a rule with no place to send the ticket is never used and is reported', () => {
  const r = route(T('x'), R(['Tier 1', '', '', '', ''], ['Tier 1', '', '', '', 'Tier 2']));
  expect(r.final).toBe('Tier 2');
  expect(r.rulesIssues[0]).toContain('Rule 1 has no tier to send to');
});
test('ER-16 a rule hidden by an earlier one is reported; a narrower earlier rule hides nothing', () => {
  expect(checkRules(cleanRules(R(['Tier 1', '', '', '', 'A'], ['Tier 1', 'High', '', 'xx', 'B'])).rules)).toEqual(['Rule 2 is hidden by rule 1: everything it fits, rule 1 fits first.']);
  expect(checkRules(cleanRules(R(['Tier 1', 'High', '', '', 'A'], ['Tier 1', '', '', '', 'B'])).rules)).toEqual([]);
  expect(checkRules(cleanRules(R(['Tier 1', '', '', 'xx', 'A'], ['Tier 1', '', '', 'yy', 'B'])).rules)).toEqual([]);
});
test('ER-17 a loop written into the rules is reported even when no ticket walks it', () => {
  const issues = checkRules(cleanRules(R(['Tier 1', '', '', 'aa', 'Tier 2'], ['Tier 2', '', '', 'bb', 'Tier 1'])).rules);
  expect(issues).toEqual(['Possible loop in the rules: Tier 1 \u2192 Tier 2 \u2192 Tier 1.']);
  expect(checkRules(cleanRules(R(['Tier 1', '', '', 'aa', 'Tier 2'], ['Tier 2', '', '', 'bb', 'Tier 3'])).rules)).toEqual([]);
});
test('ER-18 empty, blank, odd and non-text input never throws', () => {
  for (const bad of [null, undefined, 42, 'text', [], {}, { text: null }, { text: 5 }, { text: '   ' }]) expect(route(bad, STARTER_RULES).state).toBe('empty');
  for (const rules of [null, undefined, 'x', 5, {}, [], [null, 3, 'a']]) expect(['no-rules', 'ready']).toContain(route(T('x'), rules).state);
  expect(route(T('x'), [null, 3]).state).toBe('no-rules');
  expect(route(T('x', 'Urgent', 'Gold'), STARTER_RULES).ticket).toMatchObject({ sev: '', plan: '' });
});
test('ER-19 a tier or keyword named like an object property is only a name', () => {
  for (const w of ['constructor', '__proto__', 'toString']) {
    const r = route(T(`about ${w}`, '', '', w), R([w, '', '', w, 'valueOf'], ['valueOf', '', '', '', 'hasOwnProperty']));
    expect(r.state, w).toBe('ready');
    expect(r.final, w).toBe('hasOwnProperty');
  }
});
test('ER-20 limits: 30 rules, 20 keywords, 30-character tier names, 2,000 characters of text; each says so', () => {
  const many = Array.from({ length: 35 }, (_, i) => ({ id: `r${i}`, at: 'Tier 1', words: `w${i}`, to: 'Tier 2' }));
  const r = route(T('w1'), many);
  expect(cleanRules(many).rules).toHaveLength(LIMITS.rules);
  expect(r.issues.join(' ')).toContain('5 rule rows were ignored');
  expect(cleanRules([{ to: 'x'.repeat(50) }]).rules[0].to).toHaveLength(LIMITS.tierChars);
  expect(route(T('a'.repeat(3000)), STARTER_RULES).issues.join(' ')).toContain('first 2,000 characters');
});
test('ER-21 the worked examples give the routes they are named for', () => {
  const [a, b, c] = EXAMPLES.map((e) => route(e.ticket, e.rules));
  expect(path(a)).toEqual(['Tier 1', 'Engineering']);
  expect(path(b)).toEqual(['Tier 1', 'Billing']);
  expect(c.ended).toBe('loop');
});
test('ER-22 the Markdown record names the route, each rule and every rule that also fit', () => {
  const r = route(EXAMPLES[1].ticket, EXAMPLES[1].rules);
  expect(r.markdown).toContain('# Routing Record');
  expect(r.markdown).toContain('**Result:** lands at Billing');
  expect(r.markdown).toContain('1. Tier 1 \u2192 Billing: rule 2');
  expect(r.markdown).toContain('Also fit: rule 4, would send to Tier 2 (different)');
});

test('ER-23 keywords typed but all unusable make a rule that never fits, and say so, instead of one that fits everything', () => {
  const rules = R(['Tier 1', '', '', 'x', 'Engineering'], ['Tier 1', '', '', '', 'Tier 2']);
  const r = route(T('anything at all'), rules);
  expect(r.final).toBe('Tier 2');
  expect(r.rulesIssues[0]).toContain('Rule 1 has keywords that cannot be used');
  expect(route(T('x'), R(['Tier 1', '', '', ' , ; ', 'Tier 2'])).final).toBe('Tier 2'); // only separators is no keywords: any ticket fits
});
test('ER-24 a shorter keyword that is a prefix of a later rule keyword hides it', () => {
  expect(checkRules(cleanRules(R(['Tier 1', '', '', 'err', 'A'], ['Tier 1', '', '', 'error', 'B'])).rules)).toEqual(['Rule 2 is hidden by rule 1: everything it fits, rule 1 fits first.']);
  expect(checkRules(cleanRules(R(['Tier 1', '', '', 'error', 'A'], ['Tier 1', '', '', 'err', 'B'])).rules)).toEqual([]);
});
test('ER-25 the starter rule for outages does not fire on a ticket about downloading', () => {
  expect(path(route(T('How do I download my invoice PDF?', 'Low', 'Free'), STARTER_RULES))).toEqual(['Tier 1', 'Billing']); // invoice, not down
  expect(path(route(T('How do I download my report?', 'Low', 'Free'), STARTER_RULES))).toEqual(['Tier 1']);
  expect(path(route(T('The site is down', 'Low', 'Free'), STARTER_RULES))).toEqual(['Tier 1', 'Tier 2']);
});

// ---- the screen ----
test.describe('the Escalation Router screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/escalation-router'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; } }, configurable: true }); });

  test('ER-30 it opens on a worked example: the route, why, and the rule that also fit', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Escalation Router');
    await expect(page.getByTestId('route-verdict')).toContainText('Lands at Engineering');
    await expect(page.getByTestId('route-node')).toHaveText([/Tier 1.*Starts here/, /Engineering.*Lands here/]);
    await expect(page.getByTestId('route-why')).toHaveCount(1);
    await expect(page.locator('.also summary')).toHaveText('1 other rule also fit');
  });
  test('ER-31 changing the severity re-routes at once', async ({ page }) => {
    await page.getByRole('radio', { name: 'Low' }).check();
    await expect(page.getByTestId('route-verdict')).toContainText('Stays at Tier 1');
    await page.getByRole('radio', { name: 'Critical' }).check();
    await expect(page.getByTestId('route-verdict')).toContainText('Lands at Engineering');
  });
  test('ER-32 "Not Set" is a choice, and the page says what a missing severity means', async ({ page }) => {
    await page.getByTestId('pick-sev').getByRole('radio', { name: 'Not Set' }).check();
    await expect(page.getByTestId('route-issues')).toContainText('The ticket has no severity.');
  });
  test('ER-33 the chosen severity and plan are marked by a tick as well as colour', async ({ page }) => {
    const chosen = page.getByTestId('pick-sev').locator('.pk:has(input:checked) span');
    await expect(chosen).toHaveText('Critical');
    expect(await chosen.evaluate((e) => getComputedStyle(e, '::before').content)).toContain('\u2713');
  });
  test('ER-34 editing a rule re-routes; removing it removes it from the route', async ({ page }) => {
    await page.getByLabel('Send to').first().fill('Security');
    await expect(page.getByTestId('route-verdict')).toContainText('Lands at Security');
    await page.getByRole('button', { name: 'Remove rule 1' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(4);
    await expect(page.getByTestId('route-verdict')).toContainText('Tier 2');
  });
  test('ER-35 Add Rule adds a blank row and focuses where it sends the ticket; Reset Rules restores the starter rules', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Rule' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(6);
    await expect(page.getByLabel('Send to').last()).toBeFocused();
    await page.getByRole('button', { name: 'Reset Rules' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(5);
  });
  test('ER-36 Undo brings back a removed rule, and Clear then Undo brings back the ticket', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove rule 2' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(4);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(5);
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByTestId('route-status')).toHaveText('Enter a ticket to see where it goes.');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#ticket-text')).toHaveValue(/sign in/);
  });
  test('ER-37 Try Another Example cycles through the three, and the third shows a loop with a dashed note and the rule check', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('route-verdict')).toContainText('Lands at Billing');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('route-verdict')).toContainText('Loop');
    await expect(page.getByTestId('route-loop')).toContainText('Loop \u00b7 rule 3 sends it back to Tier 1');
    await expect(page.getByTestId('rules-issues')).toContainText('Possible loop in the rules');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('route-verdict')).toContainText('Lands at Engineering');
  });
  test('ER-38 the other-rules list opens in place and names each rule', async ({ page }) => {
    const d = page.locator('.also').first();
    await expect(d).not.toHaveAttribute('open', '');
    await d.locator('summary').click();
    await expect(page.getByTestId('route-also')).toContainText('Rule 3');
    await expect(page.getByTestId('route-also')).toContainText('Different');
  });
  test('ER-39 no ticket or no rules shows a plain message and nothing to copy', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await page.locator('#ticket-text').fill('x');
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Remove rule 1' }).click();
    await expect(page.getByTestId('route-status')).toHaveText('Add at least one rule to route the ticket.');
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('ER-40 Copy Markdown copies exactly the record, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/escalation-router'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Routing Record')).toBe(true);
    expect(copied).toContain('**Result:** lands at Engineering');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('routing-record.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('ER-41 the ticket and rules are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#ticket-text').fill('Refund please');
    await page.getByLabel('Keywords').nth(1).fill('refund, chargeback');
    await page.reload();
    await expect(page.locator('#ticket-text')).toHaveValue('Refund please');
    await expect(page.getByLabel('Keywords').nth(1)).toHaveValue('refund, chargeback');
    expect(sent).toEqual([]);
  });
  test('ER-42 a hand-edited or broken saved draft still opens', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('small-apps:router.draft', JSON.stringify({ ticket: 7, rules: [null, 3, { to: 'Tier 2' }, { id: 4, at: ['x'], words: {} }], at: 'x' })));
    await page.reload();
    await expect(page.locator('h1')).toHaveText('Escalation Router');
    await expect(page.getByTestId('route-verdict').or(page.getByTestId('route-status'))).toBeVisible();
    await page.evaluate(() => localStorage.setItem('small-apps:router.draft', '{"ticket":null,"rules":"x"}'));
    await page.reload();
    await expect(page.locator('h1')).toHaveText('Escalation Router');
  });
  test('ER-43 rows with no id, or the same id, edit one row at a time', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('small-apps:router.draft', JSON.stringify({ ticket: { text: 'x', sev: '', plan: '', start: 'Tier 1' }, rules: [{ at: 'Tier 1', to: 'A' }, { id: 'x', at: 'Tier 1', to: 'B' }, { id: 'x', at: 'Tier 1', to: 'C' }], at: 0 })));
    await page.reload();
    await page.getByLabel('Send to').nth(1).fill('Bee');
    await expect(page.getByLabel('Send to').nth(2)).toHaveValue('C');
    await expect(page.getByLabel('Send to').first()).toHaveValue('A');
  });
  test('ER-47 saved rows whose ids collide with ones further down still edit one row at a time', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('small-apps:router.draft', JSON.stringify({ ticket: { text: 'x', sev: '', plan: '', start: 'Tier 1' }, rules: [{ id: '', at: 'Tier 1', to: 'A' }, { id: 'r1', at: 'Tier 1', to: 'B' }, { id: 'r1', at: 'Tier 1', to: 'C' }, { id: 'r2', at: 'Tier 1', to: 'D' }], at: 0 })));
    await page.reload();
    await page.getByLabel('Send to').nth(2).fill('See');
    for (const [i, v] of ['A', 'B', 'See', 'D'].entries()) await expect(page.getByLabel('Send to').nth(i)).toHaveValue(v);
    await page.getByRole('button', { name: 'Remove rule 4' }).click();
    await expect(page.getByTestId('rule-row')).toHaveCount(3);
  });
  test('ER-44 no accessibility violations in either theme, with and without a loop, and no sideways scroll at phone width', async ({ page }) => {
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), theme).toEqual([]);
    }
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      const r = await new AxeBuilder({ page }).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 80)}`), `${theme} loop`).toEqual([]);
    }
    await page.setViewportSize({ width: 390, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
  test('ER-45 it works from the keyboard: the choices, the rows and Add Rule', async ({ page }) => {
    await page.getByRole('radio', { name: 'Low' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Medium' })).toBeChecked();
    await page.getByRole('button', { name: 'Add Rule' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Send to').last()).toBeFocused();
  });
  test('ER-46 the loop note is dashed and words, not colour alone; reduced motion changes nothing because nothing moves', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    const pill = page.locator('.looppill');
    await expect(pill).toContainText('Loop');
    expect(await pill.evaluate((e) => getComputedStyle(e).borderTopStyle)).toBe('dashed');
  });
});
