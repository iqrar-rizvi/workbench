// Every tool's "Based on" link must point at a page that exists. On 2026-12-31 Test Evidence Pack linked to
// https://iqrar-rizvi.github.io/qa-automation-platform/, which is a 404: the platform's pages live under
// rizvihiqrar.github.io and its code under github.com/rizvihiqrar. The portfolio site (iqrar-rizvi.github.io)
// only has the apps, enablement and applecroft sections, so those are the only paths allowed on that host.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const APPS = new URL('../src/apps/', import.meta.url);
const sources = fs.readdirSync(APPS, { withFileTypes: true }).filter((e) => e.isDirectory()).flatMap((e) => {
  const file = new URL(`${e.name}/logic.mjs`, APPS);
  if (!fs.existsSync(file)) return [];
  const m = /source:\s*\{\s*label:\s*'([^']*)',\s*href:\s*'([^']*)'/.exec(fs.readFileSync(file, 'utf8'));
  return m ? [{ tool: e.name, label: m[1], href: m[2] }] : [];
});

test('there is a Based on link for every tool that has one', () => {
  expect(sources.length).toBeGreaterThanOrEqual(14);
});

for (const s of sources) {
  test(`${s.tool}: the Based on link points at an address that exists`, () => {
    const u = new URL(s.href);
    expect(u.protocol).toBe('https:');
    if (u.host === 'iqrar-rizvi.github.io') expect(u.pathname, s.href).toMatch(/^\/(apps|enablement|applecroft)\/[a-z0-9-/]+$/);
    else if (u.host === 'github.com') expect(u.pathname, s.href).toMatch(/^\/rizvihiqrar\/[a-z0-9-]+/);
    else throw new Error(`${s.tool}: ${s.href} is on a host this check does not know`);
  });
}
