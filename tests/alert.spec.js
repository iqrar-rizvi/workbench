import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { enrich, severityOf, findCustomer, cleanCustomers, cleanTickets, EXAMPLES, STARTER_CUSTOMERS, STARTER_TICKETS, LIMITS } from '../src/apps/alert-enrichment/logic.mjs';

const C = (acct, name, plan = 'Business', hours = '4') => ({ acct, name, plan, hours });
const T = (ref, acct, subject, days, status = 'Open') => ({ ref, acct, subject, days, status });
const run = (alert, customers = STARTER_CUSTOMERS, tickets = STARTER_TICKETS, window = '30') => enrich({ alert, customers, tickets, window });

// ---- severity ----
test('AE-01 severity words, sev1 to sev4 and p1 to p4 are read, in any case', () => {
  expect(severityOf('[CRITICAL] db down')).toBe('Critical');
  expect(severityOf('Sev 2 outage')).toBe('High');
  expect(severityOf('p3: slow page')).toBe('Medium');
  expect(severityOf('low priority, sev4')).toBe('Low');
});
test('AE-02 the worst severity wins, and a word inside another word is not a severity', () => {
  expect(severityOf('low impact but p1 for billing')).toBe('Critical');
  expect(severityOf('The highway is closed and p10 is fine')).toBe('');
});
test('AE-04 a severity word counts only as a label: ordinary words like low disk space or high CPU are not a severity', () => {
  expect(severityOf('Low disk space on acct 3307')).toBe('');
  expect(severityOf('Medium: high latency on the API')).toBe('Medium');
  expect(severityOf('Export is failing. Severity: High')).toBe('High');
  expect(severityOf('Sync delayed (critical) for acct 5')).toBe('Critical');
});
test('AE-03 a severity that is not stated is said out loud, never guessed', () => {
  const r = run('Export job failing for acct 1042');
  expect(r.severity).toBe('');
  expect(r.issues.join(' ')).toContain('does not say how severe');
});

// ---- the customer ----
test('AE-10 an account number found on its own beats a name, and the conflict is noted', () => {
  const r = run('High: Harbour Books says acct 1042 is slow');
  expect(r.customer.name).toBe('Northwind Dental');
  expect(r.issues.join(' ')).toContain('also names Harbour Books');
});
test('AE-11 a name is found when there is no account number, with any spacing and capitals', () => {
  expect(run('high: harbour   BOOKS dashboard slow').customer.acct).toBe('2210');
});
test('AE-12 part of an account number or part of a name is not a match', () => {
  expect(run('High: acct 10421 is slow').customer).toBeNull();
  expect(run('High: Harbour Bookshop is slow').customer).toBeNull();
});
test('AE-16 a bare number is not an account: 500 errors does not pick the customer whose account is 500', () => {
  const r = run('High: Harbour Books dashboard returns 500 errors', [C('500', 'Pine Street Bakery'), C('2210', 'Harbour Books')], []);
  expect(r.customer.name).toBe('Harbour Books');
  expect(run('Low: it returns 500 errors', [C('500', 'Pine Street Bakery')], []).customer).toBeNull();
});
test('AE-17 the account label can be acct, account:, a/c, customer or #', () => {
  for (const a of ['acct 1042', 'Account: 1042', 'a/c 1042', 'customer 1042', 'ticket for #1042', 'acct.1042']) expect(run(`High: ${a} slow`).customer?.acct, a).toBe('1042');
});
test('AE-13 two customers that fit are listed, and nothing is guessed', () => {
  const r = run('High: acct 1 and acct 1 again', [C('1', 'One'), C('1', 'Uno')], []);
  expect(r.customer).toBeNull();
  expect(r.ambiguous.map((c) => c.name)).toEqual(['One', 'Uno']);
  expect(r.step).toBeNull();
  expect(r.issues.join(' ')).toContain('More than one customer fits');
});
test('AE-18 two rows with the same account number say the table needs fixing, not the alert', () => {
  expect(run('High: acct 1', [C('1', 'One'), C('1', 'Uno')], []).issues.join(' ')).toContain('share one account number');
});
test('AE-14 no match says so, adds nothing, and gives no first step', () => {
  const r = run(EXAMPLES[2].alert);
  expect(r.customer).toBeNull();
  expect(r.step).toBeNull();
  expect(r.due).toBeNull();
  expect(r.issues.join(' ')).toContain('No customer in the table matches');
});
test('AE-15 an empty customer table has its own note', () => {
  expect(run('High: acct 1042', [], []).issues.join(' ')).toContain('table is empty');
});

// ---- response time ----
test('AE-20 a critical alert is answered within 1 hour even on a slower plan', () => {
  const r = run('CRITICAL: acct 1042');
  expect(r.due.hours).toBe(1);
  expect(r.due.why).toContain('whatever the plan says');
});
test('AE-21 a plan faster than the critical limit keeps its own time', () => {
  const r = run('CRITICAL: acct 5', [C('5', 'Fast Co', 'Business', '0.5')], []);
  expect(r.due.hours).toBe(0.5);
  expect(r.due.why).toContain('plan is faster');
});
test('AE-22 other severities use the plan time; none listed says so', () => {
  expect(run('High: acct 2210').due).toEqual({ hours: 8, why: 'Standard plan' });
  const r = run('High: acct 7', [C('7', 'No Time', 'Free', '')], []);
  expect(r.due).toBeNull();
  expect(r.issues.join(' ')).toContain('no usable response time');
});
test('AE-23 a customer with no plan is noted', () => {
  expect(run('High: acct 7', [C('7', 'No Plan', '', '8')], []).issues.join(' ')).toContain('has no plan');
});

// ---- tickets ----
test('AE-30 only tickets inside the days to look back are listed, newest first; the boundary day counts', () => {
  const r = run('High: acct 1042 slow', STARTER_CUSTOMERS, STARTER_TICKETS, '19');
  expect(r.tickets.map((t) => t.ref)).toEqual(['T-501', 'T-488']);
  expect(run('High: acct 1042 slow', STARTER_CUSTOMERS, STARTER_TICKETS, '18').tickets.map((t) => t.ref)).toEqual(['T-501']);
});
test('AE-31 another customer\u2019s tickets are never listed', () => {
  expect(run('High: acct 1042 slow').tickets.every((t) => t.acct === '1042')).toBe(true);
});
test('AE-32 a ticket with no usable age is listed at the end and says so', () => {
  const r = run('High: acct 1042 slow', STARTER_CUSTOMERS, [T('T-1', '1042', 'Other thing here', '', 'Open'), T('T-2', '1042', 'Another thing', '5', 'Open')]);
  expect(r.tickets.map((t) => t.ref)).toEqual(['T-2', 'T-1']);
  expect(r.issues.join(' ')).toContain('no usable age');
});
test('AE-33 a ticket is related when a word of 4 or more letters starts the same way; stop words never relate', () => {
  const r = run('High: acct 1042: exports are failing since 9', STARTER_CUSTOMERS, [T('A', '1042', 'Export to PDF fails', '2'), T('B', '1042', 'Error after login', '2')]);
  expect(r.tickets.find((t) => t.ref === 'A').related).toBe(true);
  expect(r.tickets.find((t) => t.ref === 'B').related).toBe(false);
});
test('AE-34 the window must be a whole number from 1 to 365, or 30 is used and it says so', () => {
  for (const bad of ['0', '366', '2.5', 'abc']) {
    const r = run('High: acct 1042', STARTER_CUSTOMERS, STARTER_TICKETS, bad);
    expect(r.windowDays, bad).toBe(30);
    expect(r.issues.join(' '), bad).toContain('days to look back');
  }
  expect(run('High: acct 1042', STARTER_CUSTOMERS, STARTER_TICKETS, '').issues.join(' ')).not.toContain('days to look back');
});

// ---- the first step ----
test('AE-40 rule 1: an open related ticket is linked, not duplicated', () => {
  expect(run(EXAMPLES[0].alert).step).toMatchObject({ n: 1 });
  expect(run(EXAMPLES[0].alert).step.text).toContain('T-501');
});
test('AE-41 rule 2: a closed related ticket is reopened or linked', () => {
  const r = run('High: acct 1042 reminder arrives late', STARTER_CUSTOMERS, [T('T-9', '1042', 'Reminder arrives late', '10', 'Closed')]);
  expect(r.step.n).toBe(2);
});
test('AE-42 rule 3: three open tickets point to a wider problem', () => {
  const r = run('High: acct 1042 quiet', STARTER_CUSTOMERS, [T('A', '1042', 'One thing', '1'), T('B', '1042', 'Two thing', '2'), T('C', '1042', 'Three thing', '3')]);
  expect(r.step.n).toBe(3);
});
test('AE-43 rule 4: a Free plan that is not high or critical goes to the standard queue; a high one does not', () => {
  expect(run('Medium: acct 3307 something', STARTER_CUSTOMERS, []).step.n).toBe(4);
  expect(run('Low: acct 3307 something', STARTER_CUSTOMERS, []).step.n).toBe(4);
  expect(run('High: acct 3307 something', STARTER_CUSTOMERS, []).step.n).toBe(5);
  expect(run('acct 3307 something', STARTER_CUSTOMERS, []).step.n).toBe(5); // severity not stated: never treated as not urgent
});
test('AE-46 rule 2 needs a known age: a closed related ticket with no age does not say the problem has come back', () => {
  expect(run('High: acct 1042 reminder arrives late', STARTER_CUSTOMERS, [T('T-9', '1042', 'Reminder arrives late', '', 'Closed')]).step.n).toBe(5);
});
test('AE-47 a word shared only through the customer name, or a severity word, does not relate a ticket', () => {
  const r = run('High: Harbour Books dashboard slow', STARTER_CUSTOMERS, [T('A', '2210', 'Books export blank', '2'), T('B', '2210', 'High contrast mode request', '2'), T('C', '2210', 'Dashboard is slow to open', '2')]);
  expect(r.tickets.map((t) => [t.ref, t.related])).toEqual([['A', false], ['B', false], ['C', true]]);
});
test('AE-44 rule 5 is the default', () => {
  expect(run(EXAMPLES[1].alert).step.n).toBe(5);
});
test('AE-45 the rules are read in order: an open related ticket beats three open tickets', () => {
  const r = run('High: acct 1042 export', STARTER_CUSTOMERS, [T('A', '1042', 'Export slow', '1'), T('B', '1042', 'Two', '2'), T('C', '1042', 'Three', '3')]);
  expect(r.step.n).toBe(1);
});

// ---- rows and odd input ----
test('AE-50 rows with nothing usable are ignored and counted; limits hold', () => {
  const { customers, ignored } = cleanCustomers([{ acct: '', name: '' }, null, 5, C('1', 'A')]);
  expect(customers).toHaveLength(1);
  expect(ignored).toBe(3);
  expect(cleanTickets([{ ref: 'x', acct: '', subject: 'no acct' }]).ignored).toBe(1);
  expect(cleanCustomers(Array.from({ length: 40 }, (_, i) => C(String(i + 1), `N${i}`))).customers).toHaveLength(LIMITS.customers);
  expect(cleanTickets(Array.from({ length: 80 }, (_, i) => T('r', '1', `Subject ${i}`, '1'))).tickets).toHaveLength(LIMITS.tickets);
});
test('AE-51 odd input never throws', () => {
  for (const x of [undefined, null, 5, 'x', [], {}, { alert: 5 }, { alert: 'a', customers: 'no', tickets: { a: 1 } }, { alert: 'High', customers: [null, { acct: {} }], tickets: [[]] }]) {
    expect(() => enrich(x)).not.toThrow();
  }
  expect(enrich(undefined).state).toBe('empty');
});
test('AE-52 names like constructor or __proto__ are only text', () => {
  const r = run('High: __proto__ and constructor are down', [C('9', '__proto__'), C('8', 'constructor')], []);
  expect(r.ambiguous.map((c) => c.name)).toEqual(['__proto__', 'constructor']);
  expect({}.polluted).toBeUndefined();
});
test('AE-53 an alert longer than the limit is read up to the limit and says so', () => {
  const r = run('High: acct 1042 ' + 'x'.repeat(2100));
  expect(r.alert.length).toBe(LIMITS.alertChars);
  expect(r.issues.join(' ')).toContain('first 2,000 characters');
});
test('AE-54 the Markdown has the alert, the customer, the time, the tickets and the first step', () => {
  const md = run(EXAMPLES[0].alert).markdown;
  expect(md.startsWith('# Enriched Alert')).toBe(true);
  expect(md).toContain('**Respond within:** 1 hour');
  expect(md).toContain('T-501 · Export to PDF fails on large reports · 3 days ago · Open · related');
  expect(md).toContain('## First Step');
});
test('AE-55 findCustomer is exported and the examples all work', () => {
  expect(findCustomer('acct 1042', STARTER_CUSTOMERS).found.name).toBe('Northwind Dental');
  for (const e of EXAMPLES) expect(enrich(e).state).toBe('ready');
});

test.describe('the Alert Enrichment screen', () => {
  test.beforeEach(async ({ page }) => { await page.goto('./#/alert-enrichment'); await page.evaluate(() => localStorage.clear()); await page.reload(); });
  const captureCopy = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });

  test('AE-60 it opens on a worked example: the customer, the 1-hour time, a related ticket and the first step', async ({ page }) => {
    await expect(page.locator('h1')).toHaveText('Alert Enrichment');
    await expect(page.getByTestId('enrich-verdict')).toContainText('Northwind Dental');
    await expect(page.getByTestId('enrich-verdict')).toContainText('Critical');
    await expect(page.getByTestId('enrich-due')).toContainText('Respond within 1 hour');
    await expect(page.getByTestId('enrich-ticket')).toHaveCount(2);
    await expect(page.getByTestId('enrich-ticket').first()).toContainText('Related');
    await expect(page.getByTestId('enrich-step')).toContainText('Link this alert to T-501');
  });
  test('AE-61 editing the alert re-enriches at once', async ({ page }) => {
    await page.locator('#alert-text').fill('High: Harbour Books reports a slow dashboard.');
    await expect(page.getByTestId('enrich-verdict')).toContainText('Harbour Books');
    await expect(page.getByTestId('enrich-due')).toContainText('8 hours');
  });
  test('AE-62 editing a table row changes the answer: Remove the open ticket and the step changes', async ({ page }) => {
    await page.getByRole('button', { name: 'Remove ticket 1' }).click();
    await expect(page.getByTestId('enrich-step')).not.toContainText('T-501');
    await expect(page.getByTestId('ticket-row')).toHaveCount(4);
  });
  test('AE-63 Add Customer and Add Ticket add a row and focus it; Reset Tables restores the starters', async ({ page }) => {
    await page.getByRole('button', { name: 'Add Customer' }).click();
    await expect(page.getByTestId('customer-row')).toHaveCount(4);
    await expect(page.getByTestId('customer-row').last().getByLabel('Account number')).toBeFocused();
    await page.getByRole('button', { name: 'Add Ticket' }).click();
    await expect(page.getByTestId('ticket-row')).toHaveCount(6);
    await page.getByRole('button', { name: 'Reset Tables' }).click();
    await expect(page.getByTestId('customer-row')).toHaveCount(3);
    await expect(page.getByTestId('ticket-row')).toHaveCount(5);
  });
  test('AE-64 an empty alert shows a plain message and nothing to copy', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(page.getByTestId('enrich-status')).toHaveText('Enter an alert to see who it is about.');
    await expect(page.getByRole('button', { name: 'Copy Markdown' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download .md' })).toBeDisabled();
  });
  test('AE-65 Try Another Example cycles the three, and the third says the customer is not found', async ({ page }) => {
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('enrich-verdict')).toContainText('Harbour Books');
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('enrich-verdict')).toContainText('Customer not found');
    await expect(page.getByTestId('enrich-issues')).toContainText('No customer in the table matches');
    await expect(page.getByTestId('enrich-step')).toHaveCount(0);
    await page.getByRole('button', { name: 'Try Another Example' }).click();
    await expect(page.getByTestId('enrich-verdict')).toContainText('Northwind Dental');
  });
  test('AE-66 Undo brings back the alert after Clear and the tables after a remove', async ({ page }) => {
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.locator('#alert-text')).toHaveValue(/Export job failing/);
    // Undo puts the alert and the tables back in two renders; wait for the tables before removing a row, or the click can land on the old table.
    await expect(page.getByTestId('customer-row')).toHaveCount(3);
    await page.getByRole('button', { name: 'Remove customer 1' }).click();
    await expect(page.getByTestId('customer-row')).toHaveCount(2);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('customer-row')).toHaveCount(3);
  });
  test('AE-67 Copy Markdown copies exactly the enriched alert, and Download saves it as a .md file', async ({ page }) => {
    await captureCopy(page); await page.goto('./#/alert-enrichment'); await page.reload();
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.getByRole('button', { name: 'Copied \u2713' })).toBeVisible();
    const copied = await page.evaluate(() => window.__copied);
    expect(copied.startsWith('# Enriched Alert')).toBe(true);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
    expect(dl.suggestedFilename()).toBe('enriched-alert.md');
    expect(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8')).toBe(copied + '\n');
  });
  test('AE-68 the alert and tables are kept in this browser, and nothing is sent anywhere', async ({ page }) => {
    const sent = [];
    page.on('request', (q) => { if (!/^(data:|blob:)/.test(q.url()) && new URL(q.url()).origin !== new URL(page.url()).origin) sent.push(q.url()); if (q.method() !== 'GET') sent.push(q.method() + q.url()); });
    await page.locator('#alert-text').fill('Low: acct 2210 kept.');
    await page.getByRole('button', { name: 'Remove ticket 1' }).click();
    await page.reload();
    await expect(page.locator('#alert-text')).toHaveValue('Low: acct 2210 kept.');
    await expect(page.getByTestId('ticket-row')).toHaveCount(4);
    expect(sent).toEqual([]);
  });
  test('AE-69 a hand-edited or broken saved draft still opens, and repeated ids do not make one row edit another', async ({ page }) => {
    for (const bad of ['{"alert":5,"customers":"x","tickets":{"a":1}}', '{"customers":null}', '[]', '"x"', '{']) {
      await page.evaluate((v) => localStorage.setItem('small-apps:enrich.draft', v), bad);
      await page.reload();
      await expect(page.locator('h1')).toHaveText('Alert Enrichment');
    }
    await page.evaluate(() => localStorage.setItem('small-apps:enrich.draft', JSON.stringify({ alert: 'High: acct 1', window: '30', customers: [{ id: 'a', acct: '1', name: 'One', plan: 'Free', hours: '8' }, { id: 'a', acct: '2', name: 'Two', plan: 'Free', hours: '8' }], tickets: [] })));
    await page.reload();
    await page.getByTestId('customer-row').first().getByLabel('Name').fill('Changed');
    await expect(page.getByTestId('customer-row').nth(1).getByLabel('Name')).toHaveValue('Two');
  });
  test('AE-70 no accessibility violations in either theme, with and without a customer, and no sideways scroll at phone width', async ({ page }) => {
    for (const round of ['found', 'none']) {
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
  test('AE-71 it works from the keyboard: the alert box, the days box and the buttons', async ({ page }) => {
    await page.locator('#alert-text').focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#window')).toBeFocused();
    await page.locator('#window').fill('3');
    await expect(page.getByTestId('enrich-ticket')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add Customer' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('customer-row')).toHaveCount(4);
  });
});
