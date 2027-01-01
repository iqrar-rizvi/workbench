import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PARKED = ['rubric-calculator', 'release-issue-previewer', 'bug-ticket-checker'];

test('the hub shows no parked app, no card and no broken link', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('h1')).toHaveText('Workbench');
  await expect(page.locator('.cards li')).toHaveCount(17);
  await expect(page.getByTestId('hub-empty')).toHaveCount(0);
  for (const slug of PARKED) await expect(page.locator(`a[href*="${slug}"]`), slug).toHaveCount(0);
  await expect(page.getByText(/coming soon|\bwip\b|work in progress|\bdraft(?! a triage brief)/i)).toHaveCount(0);
  // The left panel holds the hub, the portfolio and the live apps only (Applecroft lives on the portfolio, not here).
  await expect(page.getByRole('navigation', { name: 'Workbench' }).locator('a')).toHaveText(['Portfolio', 'Workbench', 'Story Readiness', 'Release Triage', 'Release Gate', 'Release Test Plan', 'Test Evidence Pack', 'Duration-Balanced Shards', 'Tests as Diagrams', 'Shadow-Mode Comparator', 'Escalation Router', 'Repeated Claim Finder', 'Alert Enrichment', 'Omitted-Step Finder', 'Form Template Linter', 'Image and Icon Slot Audit', 'Workflow Hygiene Check', 'Sort-Option Comparison', 'AI Delivery Metrics']);
  await expect(page.getByRole('navigation', { name: 'Workbench' }).getByRole('link', { name: 'Workbench', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('the portfolio link goes to the portfolio home page', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.rail').getByRole('link', { name: 'Portfolio' })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/');
});

for (const slug of PARKED) {
  test(`${slug}: an old link shows a calm parked page with a way back`, async ({ page }) => {
    await page.goto(`./#/${slug}`);
    await expect(page.locator('h1')).toHaveText('Parked for Now');
    await expect(page).toHaveTitle('Parked for Now | Iqrar Rizvi');
    await expect(page.getByTestId('parked')).toContainText('Parked for now');
    await expect(page.getByTestId('not-found')).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to Workbench' }).click();
    await expect(page.locator('h1')).toHaveText('Workbench');
    await expect(page.locator('.cards li')).toHaveCount(17);
  });
}

test('a route that does not exist shows a way back instead of a blank page', async ({ page }) => {
  await page.goto('./#/no-such-app');
  await expect(page.getByTestId('not-found')).toContainText('That app does not exist');
  await expect(page.locator('h1')).toHaveText('App not found');
  await page.getByRole('link', { name: 'Back to Workbench' }).click();
  await expect(page.locator('h1')).toHaveText('Workbench');
});

test('the theme button says what it will do, for screen readers and as a tooltip', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  const b = page.locator('header .icon-btn').last();
  await expect(b).toHaveAttribute('aria-label', 'Switch to Dark Mode');
  await expect(b).toHaveAttribute('title', 'Switch to Dark Mode');
  await b.click();
  await expect(b).toHaveAttribute('aria-label', 'Switch to Light Mode');
  await expect(b).toHaveAttribute('title', 'Switch to Light Mode');
});
test('the theme choice is remembered between visits', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await page.getByRole('button', { name: 'Switch to Dark Mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('there is no info button in the header; the note and what the tool is sit on the page itself', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  await expect(page.getByRole('button', { name: /About/ })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const note = page.locator('main > .prov-note');
  await expect(note).toHaveText('Built with Claude and reviewed by me using mock examples; nothing you enter leaves this device. Small tools paired with my training, enablement, and QA work, each backed by rule tests.');
  await expect(page.getByText('About the Workbench')).toHaveCount(0);
  await expect(page.locator('footer.foot')).not.toContainText('Built with Claude');
  const y = async (l) => (await l.boundingBox()).y;
  expect(await y(page.locator('main > .sub-l'))).toBeLessThan(await y(note));
  expect(await y(note)).toBeLessThan(await y(page.locator('section.grp-hub').first()));
  // A tool page starts with what the tool does and links to the detail page and the page it is based on.
  await page.goto('./#/release-triage');
  await expect(page.getByRole('button', { name: /About/ })).toHaveCount(0);
  await expect(page.locator('.page-head h1')).toHaveText('Release Triage');
  await expect(page.locator('.page-head .sub')).toBeVisible();
  await expect(page.locator('.meta-row .live')).toHaveCount(0);
  await expect(page.locator('.page-head .intro')).toBeVisible();
  expect(await page.locator('.page-head .intro').evaluate((e) => e.getBoundingClientRect().width)).toBeGreaterThan(800);
  expect(await page.locator('.page-head').evaluate((e) => e.getBoundingClientRect().y)).toBeLessThan(await page.locator('.bar').evaluate((e) => e.getBoundingClientRect().y));
  await expect(page.getByRole('link', { name: /How it decides/ })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/apps/release-triage/');
  await expect(page.getByRole('link', { name: 'Release-to-Knowledge-Base Workflow' })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/enablement/release-to-kb/');
});

test('the left list and the hub group the apps under three headings, and each section has a subheader with a pill', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  // The same three groups, labels and order as the Workbench card on the portfolio's Projects section.
  const GROUPS = [
    ['Release', 'Check a story and a release, brief it, plan its tests, pack the proof, split the shards, draw the tests and compare versions.', 'Portfolio', ['Story Readiness', 'Release Triage', 'Release Gate', 'Release Test Plan', 'Test Evidence Pack', 'Duration-Balanced Shards', 'Tests as Diagrams', 'Shadow-Mode Comparator']],
    ['Support', 'Route support tickets and find repeated claims.', 'Portfolio', ['Escalation Router', 'Repeated Claim Finder']],
    ['Ops & AI', 'Enrich alerts, find missing steps, lint form templates, audit image slots, check workflow hygiene, compare sort orders, and compare delivery numbers.', 'Portfolio', ['Alert Enrichment', 'Omitted-Step Finder', 'Form Template Linter', 'Image and Icon Slot Audit', 'Workflow Hygiene Check', 'Sort-Option Comparison', 'AI Delivery Metrics']],
  ];
  await expect(page.locator('.rail .rail-h')).toHaveText(GROUPS.map((g) => g[0]));
  expect(GROUPS.flatMap((g) => g[3]).length, 'every tool is in exactly one section').toBe(await page.locator('.cards li').count());
  await expect(page.locator('main h2')).toHaveText(GROUPS.map((g) => g[0]));
  for (const [title, sub, pill, apps] of GROUPS) {
    const rail = page.locator('.rail').getByRole('group', { name: `${title} tools` });
    await expect(rail.locator('a')).toHaveText(apps);
    const sec = page.locator('section.grp-hub').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
    await expect(sec.locator('.sub-l span').first()).toHaveText(sub);
    await expect(sec.locator('.origin')).toHaveText(pill);
    await expect(sec.locator('.cards li b')).toHaveText(apps);
  }
  for (const [scheme, c] of [['dark', 'rgb(217, 119, 87)'], ['light', 'rgb(169, 77, 43)']]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    for (const o of await page.locator('main .grp-hub .origin').all()) expect(await o.evaluate((e) => getComputedStyle(e).color), scheme).toBe(c);
  }
});

test('the phone preview button is there as on the portfolio: it frames this page at phone, Android and tablet widths, and Escape goes back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/release-gate');
  const b = page.getByRole('button', { name: 'Preview on a phone' });
  await expect(b).toBeVisible();
  await b.click();
  await expect(page.getByRole('button', { name: 'Back to desktop view' })).toBeVisible();
  const frame = page.locator('#devpane iframe');
  expect(await frame.evaluate((e) => e.clientWidth)).toBe(390);
  await page.getByRole('button', { name: /^Tablet/ }).click();
  expect(await frame.evaluate((e) => e.clientWidth)).toBe(820);
  await page.keyboard.press('Escape');
  await expect(page.locator('#devpane')).toHaveCount(0);
  await expect(b).toBeFocused();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(b, 'a phone-sized window has nothing to preview').toBeHidden();
});

test('the footer is right-aligned and the header, left list and page start where the portfolio puts them', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  const f = await page.locator('footer.foot p').boundingBox();
  expect(Math.round(f.x + f.width), 'the copyright ends at the right edge of the 1160px column').toBe(1220 - 24);
  const box = async (sel) => page.locator(sel).first().boundingBox();
  expect(Math.round((await box('header.site')).height)).toBe(68);
  expect(Math.round((await box('.rail')).y), 'the list sits 90px from the top like the portfolio').toBe(90);
  expect(Math.round((await box('.rail .item')).y)).toBe(114);
});

test('the Workbench heading lines up with the first item in the left list, as on the portfolio', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  const mid = async (l) => { const b = await l.boundingBox(); return b.y + b.height / 2; };
  const h = await mid(page.locator('main h1'));
  const first = await mid(page.locator('.rail .item').first());
  expect(Math.abs(h - first), 'the heading and the first list item share a centre line').toBeLessThan(4);
});


test('a header and a flat left list like the portfolio, one title, and a footer with the copyright', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./#/release-triage');
  const header = await page.locator('header.site').boundingBox();
  // The name is as large as the portfolio's, so the bar is as tall as the portfolio's: 64px of icons plus the name's own padding.
  expect([header.x, header.y, Math.round(header.width)].map(Math.round)).toEqual([0, 0, 1280]);
  expect(header.height).toBeGreaterThanOrEqual(64);
  expect(header.height).toBeLessThan(76);
  // The name and the page sit together at the top left; the theme button is in the icon bar at the top right.
  const crumb = page.locator('header .brand');
  await expect(crumb).toHaveText('Iqrar Rizvi');
  await expect(crumb.getByRole('link', { name: 'Iqrar Rizvi' })).toHaveAttribute('href', 'https://iqrar-rizvi.github.io/');
  const brand = await crumb.boundingBox();
  const theme = await page.locator('header .icon-btn').last().boundingBox();
  expect(Math.abs((brand.y + brand.height / 2) - (theme.y + theme.height / 2))).toBeLessThan(6);
  expect(theme.x).toBeGreaterThan(brand.x + brand.width);
  expect(theme.x + theme.width, 'the icons end at the right of the 1160px column').toBeGreaterThan(1100);
  await expect(page.locator('.rail .icon-btn')).toHaveCount(0);
  // The list is flat text: no boxes and no icons.
  await expect(page.locator('.rail svg')).toHaveCount(0);
  const active = page.locator('.rail').getByRole('link', { name: 'Release Triage' });
  expect(await active.evaluate((e) => getComputedStyle(e).boxShadow), 'no box around the active item').toBe('none');
  // The column is 882px wide, the same as the portfolio, so the page does not shift when you switch.
  expect(Math.round((await page.locator('main').boundingBox()).width)).toBe(882);
  expect(Math.round((await page.locator('.rail').boundingBox()).width)).toBe(190);
  await expect(page.locator('.topnav, .side, .tabbar, .toolbar')).toHaveCount(0);
  // Portfolio comes first, then Workbench, then the apps; the rail has no About and no info button; its three group headings are checked in their own test.
  const y = async (name) => (await page.locator('.rail').getByText(name, { exact: true }).first().boundingBox()).y;
  expect(await y('Portfolio')).toBeLessThan(await y('Workbench'));
  expect(await y('Workbench')).toBeLessThan(await y('Release Triage'));
  await expect(page.locator('.rail').getByText('About')).toHaveCount(0);
  await expect(page.locator('h1')).toHaveCount(1);
  const shown = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.offsetParent !== null && !e.closest('.rail') && e.textContent.includes('Release Triage')).length);
  expect(shown).toBe(1);
  await expect(page.locator('.crumbs')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Saved on this device only');
  await expect(page.locator('.foot')).toContainText('© 2026 Iqrar Rizvi. All rights reserved.');
  const foot = await page.locator('.foot').boundingBox();
  expect(Math.round(foot.width)).toBeLessThanOrEqual(1160);
  expect(foot.height).toBeLessThan(80);
});

test('the active tool is coral and bold, with the same colour as the portfolio, in both themes', async ({ page }) => {
  for (const [scheme, coral] of [['dark', 'rgb(217, 119, 87)'], ['light', 'rgb(180, 83, 47)']]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('./');
    const a = page.locator('.rail').getByRole('link', { name: 'Workbench' });
    expect(await a.evaluate((e) => getComputedStyle(e).color), scheme).toBe(coral);
    expect(await a.evaluate((e) => Number(getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(600);
  }
});

test('the hub heading has the portfolio pattern: a heading, a one-line subheader and a green Runs locally dot instead of a pill', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  await expect(page.locator('h1')).toHaveText('Workbench');
  const sub = page.locator('main > .sub-l');
  await expect(sub.locator('span').first()).toHaveText('17 browser tools · zero data uploaded');
  await expect(sub.locator('.live')).toHaveText('Runs locally');
  await expect(sub.locator('.origin'), 'no pill under the Workbench heading').toHaveCount(0);
  const dot = sub.locator('.live i');
  for (const [scheme, c] of [['dark', 'rgb(74, 222, 128)'], ['light', 'rgb(21, 128, 61)']]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    expect(await page.locator('main > .sub-l .live i').evaluate((e) => getComputedStyle(e).backgroundColor), scheme).toBe(c);
  }
  await expect(dot).toHaveAttribute('aria-hidden', 'true');
});

test('the hub shows each app as a card: a name, one short line, a preview strip, what it gives out and an Open cue', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  const foot = await page.locator('.foot').boundingBox();
  // The footer never floats above the bottom of the screen. Up to four cards it sits exactly there; with more, the page scrolls and it is below.
  const scrolls = await page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
  if (scrolls) expect(foot.y + foot.height).toBeGreaterThan(800); else expect(Math.abs(800 - (foot.y + foot.height))).toBeLessThan(3);
  const cards = page.locator('.cards li');
  const byName = (n) => cards.filter({ has: page.locator('b', { hasText: n }) });
  const tile = byName('Release Triage');
  await expect(tile.locator('svg')).toHaveCount(0);
  await expect(tile.locator('img')).toHaveCount(0);
  await expect(tile.locator('b')).toHaveText('Release Triage');
  await expect(tile.locator('.d')).toHaveText('Paste a changelog to draft a triage brief.');
  await expect(tile.locator('.strip')).toHaveText('Markdown·Prompt');
  await expect(byName('Release Gate').locator('.d')).toHaveText('Check smoke, contract, and a11y for a release call.');
  await expect(byName('Release Gate').locator('.strip')).toHaveText('Smoke·Contract·a11y→GO');
  await expect(tile.locator('.out')).toHaveText('Exports: .md + prompt');
  await expect(byName('Release Gate').locator('.out')).toHaveText('Verdict: GO / NO-GO');
  await expect(page.locator('.cards .local'), 'the subheader already says it runs locally').toHaveCount(0);
  await expect(tile.locator('.go')).toHaveText('Open →');
  await expect(page.locator('.lead')).toHaveCount(0);
  await expect(byName('Story Readiness').locator('.d')).toHaveText('Score a ticket on nine things before the team starts.');
  // One line each, so the two preview strips sit on the same row.
  const top = async (n) => Math.round((await byName(n).locator('.strip').boundingBox()).y);
  expect(await top('Story Readiness')).toBe(await top('Release Triage')); // the first two cards of a section share a row in two columns and in three
  const row = async (n) => { const m = await byName(n).locator('.meta').boundingBox(); return [Math.round(m.y), Math.round(m.height)]; };
  expect(await row('Story Readiness')).toEqual(await row('Release Triage'));
});

test('on a phone the panel becomes a strip at the top, and nothing sticks out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./');
  await expect(page.locator('.side, .tabbar, .topnav')).toHaveCount(0);
  await page.locator('.rail').getByRole('link', { name: 'Release Triage' }).click();
  await expect(page.locator('h1')).toHaveText('Release Triage');
  expect((await page.locator('header.site').boundingBox()).y).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const scheme of ['light', 'dark']) {
  for (const hash of ['', PARKED[0], 'no-such-app']) {
    test(`no serious accessibility problems at #/${hash} (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`./#/${hash}`);
      await expect(page.locator('h1')).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(r.violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
    });
  }
}

test('the app can be installed: a manifest with icons that exist', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const m = await (await request.get(href)).json();
  expect(m.display).toBe('standalone');
  expect(m.start_url).toBe('/workbench/');
  for (const icon of m.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  expect((await request.get('/workbench/sw.js')).status()).toBe(200);
});

test('the apps use the portfolio look: Roboto, near-black page, #15181d cards, a coral accent and no blue', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('./');
  const s = await page.evaluate(() => {
    const css = (el, p) => getComputedStyle(el)[p];
    const card = document.querySelector('.cards a'), go = document.querySelector('.cards .go');
    return { font: css(document.body, 'fontFamily'), page: css(document.body, 'backgroundColor'), card: css(card, 'backgroundColor'), hair: css(card, 'borderTopColor'), go: css(go, 'color') };
  });
  expect(s.font).toContain('Roboto');
  expect(s.page).toBe('rgb(14, 16, 19)');
  expect(s.card).toBe('rgb(21, 24, 29)');
  expect(s.hair).toBe('rgb(35, 40, 50)');
  expect(s.go).toBe('rgb(217, 119, 87)');
  await page.goto('./#/release-triage');
  const btn = await page.locator('.btn:not(.ghost)').first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const [r, g, b] = btn.match(/\d+/g).map(Number);
  expect(b > r + 40 && b > g + 40, 'the primary button is not blue: ' + btn).toBe(false);
});

test('on a wide screen the content column stays 882px, like the portfolio', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto('./');
  expect(Math.round((await page.locator('main').boundingBox()).width)).toBe(882);
  expect(Math.round((await page.locator('.cards').first().boundingBox()).width)).toBe(882);
});

test('no address still points at the old small-apps path', async ({ request }) => {
  const html = await (await request.get('/workbench/')).text();
  const bundle = html.match(/src="([^"]+\.js)"/)[1];
  for (const [name, url] of [['index.html', '/workbench/'], ['manifest', '/workbench/manifest.webmanifest'], ['service worker', '/workbench/sw.js'], ['script bundle', bundle]]) {
    expect(await (await request.get(url)).text(), name).not.toContain('/small-apps/');
  }
});

test('both tools put the copy buttons in the same slot with the privacy line right under them', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  const slot = {};
  for (const [id, first] of [['release-triage', 'Copy Markdown'], ['release-gate', 'Copy Markdown']]) {
    await page.goto(`./#/${id}`);
    const head = await page.locator('.pane.out h2').boundingBox();
    const strip = await page.locator('.copystrip').boundingBox();
    const btn = await page.locator('.copystrip').getByRole('button', { name: first }).boundingBox();
    const note = await page.getByTestId('copy-note').boundingBox();
    expect(strip.y, `${id}: strip sits under the heading`).toBeGreaterThan(head.y + head.height - 1);
    expect(note.y, `${id}: the note is under the buttons`).toBeGreaterThanOrEqual(btn.y + btn.height - 1);
    expect(note.y - (btn.y + btn.height), `${id}: and close to them`).toBeLessThan(24);
    await expect(page.getByTestId('copy-note')).toHaveText('Only copies text. Nothing is sent anywhere.');
    slot[id] = { top: Math.round(strip.y - head.y), left: Math.round(btn.x - strip.x) };
  }
  expect(slot['release-gate'], 'same slot in both tools').toEqual(slot['release-triage']);
});

test('after Clear both tools say what to type, in the input and in the result panel', async ({ page }) => {
  await page.goto('./#/release-triage');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByLabel('Release summary')).toHaveAttribute('placeholder', /Invoices can now be exported/);
  await expect(page.getByTestId('triage-status')).toHaveText('Write a release summary to see what it needs.');
  await page.goto('./#/release-gate');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByLabel('Release version')).toHaveAttribute('placeholder', /2\.3\.0/);
  await expect(page.getByTestId('gate-status')).toHaveText('Enter the check results to see go or no-go.');
});

test('every card in the hub opens an app in this tab; nothing in the cards leaves Workbench', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('.cards a')).toHaveCount(17);
  await expect(page.locator('.cards a[target]')).toHaveCount(0);
  await expect(page.locator('.rail ul a[target]'), 'the Tools list in the left panel stays inside Workbench too').toHaveCount(0);
  const hrefs = await page.locator('.cards a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
  expect(hrefs.every((h) => /^#\//.test(h)), hrefs.join(' ')).toBe(true);
});

test('the header has the same icons as the portfolio: email behind a sum, four links, the phone preview, and the theme (no info button)', async ({ page }) => {
  await page.goto('./');
  const icons = page.locator('header .icon-btn');
  await expect(icons).toHaveCount(7);
  for (const [name, href] of [['LinkedIn', 'https://www.linkedin.com/in/iqrar-rizvi'], ['Instagram', 'https://www.instagram.com/iqrar.rizvi.ai/'], ['X', 'https://x.com/iqrar_rizvi_ai'], ['GitHub', 'https://github.com/rizvihiqrar']]) {
    const a = page.locator('header').getByRole('link', { name: new RegExp(`^${name}`) });
    await expect(a, name).toHaveAttribute('href', href);
    await expect(a, name).toHaveAttribute('target', '_blank');
  }
  for (let i = 0; i < 7; i += 1) { const b = await icons.nth(i).boundingBox(); expect(b.width, `icon ${i}`).toBeGreaterThanOrEqual(40); }
  await expect(page.locator('body')).not.toContainText('@gmail.com');
  await page.getByRole('button', { name: 'Show email address' }).click();
  const q = await page.getByLabel(/What is/).evaluate((e) => e.labels[0].textContent);
  const [, a, b] = q.match(/(\d+) \+ (\d+)/);
  await page.getByLabel(/What is/).fill(String(Number(a) + Number(b) + 1));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Not quite' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('@gmail.com');
  await page.getByLabel(/What is/).fill(String(Number(a) + Number(b)));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.locator('.mailbox .addr')).toContainText('@gmail.com');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.mailbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Show email address' }), 'focus goes back to the email button').toBeFocused();
  await page.getByRole('button', { name: 'Show email address' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.mailbox'), 'Escape closes the email panel').toHaveCount(0);
});

for (const [slug, name] of [['claim-finder', 'Repeated Claim Finder'], ['omitted-steps', 'Omitted-Step Finder'], ['escalation-router', 'Escalation Router'], ['alert-enrichment', 'Alert Enrichment']]) {
  test(`${name}: Clear and Undo leave the page where it is, so the Undo button never moves away from the pointer`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 420 });
    await page.goto(`./#/${slug}`);
    const clear = page.getByRole('button', { name: 'Clear' });
    await clear.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    const before = await page.evaluate(() => scrollY);
    await clear.click();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => scrollY), 'smooth scrolling to the focused box used to carry the page away from the Undo button').toBe(before);
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });
}

test('the page does not scroll smoothly: a button that is still gliding when it is pressed loses the click', async ({ page }) => {
  await page.goto('./');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
});

test('the note under the heading runs the full width of the column, in two lines on a desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('./');
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.locator('main > .prov-note').evaluate((e) => ({ w: Math.round(e.getBoundingClientRect().width), lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)) }))).toEqual({ w: 882, lines: 2 });
});

test('the hub grid: three columns for the three-tool sections on a wide screen, the two-tool section keeps the same card width, two columns below that', async ({ page }) => {
  const box = async (n) => page.locator('.cards li').filter({ has: page.locator('b', { hasText: n }) }).boundingBox();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('./');
  const [a, b, c, d, e, s0] = [await box('Release Triage'), await box('Release Gate'), await box('Release Test Plan'), await box('Escalation Router'), await box('Repeated Claim Finder'), await box('Story Readiness')];
  // four tools in three columns: the first three share a row, the fourth wraps to the next row at the same width
  expect([Math.round(s0.y), Math.round(a.y)]).toEqual([Math.round(b.y), Math.round(b.y)]);
  expect(c.y).toBeGreaterThan(a.y + a.height - 1);
  expect(Math.round(c.width)).toBe(Math.round(a.width));
  expect(Math.round(d.width)).toBe(Math.round(a.width));
  expect(Math.round(e.width)).toBe(Math.round(a.width));
  expect(Math.round(d.y)).toBe(Math.round(e.y));
  await page.setViewportSize({ width: 1100, height: 900 });
  const [f, g, h] = [await box('Story Readiness'), await box('Release Triage'), await box('Release Gate')];
  expect(Math.round(f.y)).toBe(Math.round(g.y));
  expect(h.y).toBeGreaterThan(f.y + f.height - 1);
});
