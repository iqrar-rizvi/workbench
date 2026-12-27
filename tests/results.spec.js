import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { parseResults, forCheck, cleanName, MAX_BYTES } from '../src/apps/release-gate/results.mjs';
import { decide, addRecord, MIN_REASON, MAX_RECORDS } from '../src/apps/release-gate/record.mjs';
import { gate, BLANK } from '../src/apps/release-gate/logic.mjs';

// Plain code on text, so none of these need a browser. The two sample files are real results from our own CI, trimmed.
const SMOKE = fs.readFileSync(new URL('../src/apps/release-gate/samples/playwright-smoke.json', import.meta.url), 'utf8');
const CONTRACT = fs.readFileSync(new URL('../src/apps/release-gate/samples/junit-contract.xml', import.meta.url), 'utf8');

const pw = (...tests) => JSON.stringify({ suites: [{ title: 'a.spec.ts', specs: [], suites: [{ title: 'inner', specs: tests.map((status, i) => ({ title: `t${i}`, tests: [{ status }] })) }] }] });
const ok = { ...BLANK, version: '1.0.0', ran: '10', failed: '0', flaky: '0', contract: 'pass', perf: 'pass' };
const NOW = new Date('2026-12-27T14:03:00Z');

test.describe('reading a result file', () => {
  test('RG-01 the real Playwright sample reads as 17 run, 0 failed, 0 flaky', () => {
    expect(parseResults(SMOKE)).toEqual({ kind: 'Playwright JSON', ran: 17, failed: 0, flaky: 0, skipped: 0 });
  });

  test('RG-02 the real JUnit sample reads as 21 run, 0 failed, and passed-on-retry is unknown, not zero', () => {
    expect(parseResults(CONTRACT)).toEqual({ kind: 'JUnit XML', ran: 21, failed: 0, flaky: null, skipped: 0 });
  });

  test('RG-03 Playwright statuses: failed and flaky tests are counted inside nested suites, and skipped tests are not "run"', () => {
    expect(parseResults(pw('expected', 'expected', 'unexpected', 'flaky', 'flaky', 'skipped'))).toEqual({ kind: 'Playwright JSON', ran: 5, failed: 1, flaky: 2, skipped: 1 });
  });

  test('RG-04 JUnit: a failure and an error both fail, a skipped test is not run, a self-closing test case counts, and nested suites are not counted twice', () => {
    const xml = `<testsuites><testsuite name="outer"><testsuite name="inner">
      <testcase name="a" classname="x"/>
      <testcase name="b"><failure message="boom">trace</failure></testcase>
      <testcase name="c"><error message="bad"/></testcase>
      <testcase name="d"><skipped/></testcase>
      <testcase name="e with > in it" classname="x"></testcase>
    </testsuite></testsuite></testsuites>`;
    expect(parseResults(xml)).toEqual({ kind: 'JUnit XML', ran: 4, failed: 2, flaky: null, skipped: 1 });
  });

  test('RG-05 an XML entity or doctype is not followed, and does not stop the read', () => {
    const xml = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "boom">]><testsuite><testcase name="&a;"/></testsuite>';
    expect(parseResults(xml).ran).toBe(1);
  });

  test('RG-06 what cannot be read is refused with a plain reason, never guessed', () => {
    const msg = (t) => { try { parseResults(t); return null; } catch (e) { return e.message; } };
    expect(msg('')).toMatch(/empty/);
    expect(msg('   \n')).toMatch(/empty/);
    expect(msg('hello')).toMatch(/not a Playwright JSON or JUnit XML/);
    expect(msg('{"suites": [')).toMatch(/not valid JSON/);
    expect(msg('{"hello": 1}')).toMatch(/no "suites"/);
    expect(msg('{"suites": []}')).toMatch(/no tests/);
    expect(msg(pw('expected', 'mystery'))).toMatch(/1 test with a status I do not know/);
    expect(msg('<testsuite></testsuite>')).toMatch(/no test cases/);
    expect(msg('x'.repeat(MAX_BYTES + 1))).toMatch(/larger than 5 MB/);
  });
});

test.describe('filling the form from a result', () => {
  test('RG-07 smoke fills tests run, failed and passed-on-retry; JUnit leaves passed-on-retry blank and says why', () => {
    const a = forCheck('smoke', parseResults(SMOKE));
    expect(a.patch).toEqual({ ran: '17', failed: '0', flaky: '0' });
    const b = forCheck('smoke', parseResults(CONTRACT));
    expect(b.patch).toEqual({ ran: '21', failed: '0', flaky: '' });
    expect(b.note).toContain('no retry information');
  });

  test('RG-08 contract and performance read pass or fail, any failure fails, and zero tests is "did not run"', () => {
    expect(forCheck('contract', parseResults(CONTRACT)).patch).toEqual({ contract: 'pass' });
    expect(forCheck('perf', parseResults(pw('expected', 'unexpected'))).patch).toEqual({ perf: 'fail' });
    expect(forCheck('contract', parseResults(pw('flaky', 'expected'))).patch).toEqual({ contract: 'pass' });
    expect(forCheck('contract', parseResults(pw('skipped'))).patch).toEqual({ contract: 'none' });
  });

  test('RG-09 the gate gives the same verdict from a file as from the same numbers typed by hand', () => {
    const fromFile = { ...ok, ...forCheck('smoke', parseResults(pw('expected', 'expected', 'unexpected', 'flaky'))).patch };
    expect(fromFile).toMatchObject({ ran: '4', failed: '1', flaky: '1' });
    expect(gate(fromFile).blocking).toEqual(['Smoke tests: 1 test failed, 0 allowed.']);
    expect(gate({ ...ok, ran: '4', failed: '1', flaky: '1' }).blocking).toEqual(gate(fromFile).blocking);
  });

  test('RG-10 a file name is one plain line before it goes into a record', () => {
    expect(cleanName('a`b[c]<d>|e\\f/g.json')).toBe('abcdefg.json');
    expect(cleanName('  \n ')).toBe('pasted text');
    expect(cleanName('x'.repeat(100))).toHaveLength(60);
  });
});

test.describe('the decision record', () => {
  const go = gate(ok);
  const nogo = gate({ ...ok, contract: 'fail' });

  test('RG-11 a person must be named, and Ship or Hold chosen, before anything is saved', () => {
    expect(decide({ result: go, by: '', decision: 'ship', now: NOW })).toMatchObject({ state: 'invalid', field: 'by' });
    expect(decide({ result: go, by: 'A', decision: 'ship', now: NOW })).toMatchObject({ state: 'invalid', field: 'by' });
    expect(decide({ result: go, by: 'Dana', decision: '', now: NOW })).toMatchObject({ state: 'invalid', field: 'decision' });
    expect(decide({ result: { state: 'empty' }, by: 'Dana', decision: 'ship', now: NOW })).toMatchObject({ state: 'invalid' });
  });

  test('RG-12 shipping on a GO, or holding on a NO-GO, needs no reason; the record names who, when and the verdict', () => {
    const a = decide({ result: go, by: 'Dana Lee', decision: 'ship', now: NOW });
    expect(a.state).toBe('ready');
    expect(a.record).toMatchObject({ outcome: 'SHIP', verdict: 'GO', override: false, by: 'Dana Lee', at: '2026-12-27T14:03:00.000Z' });
    expect(a.record.markdown).toContain('## Release decision for 1.0.0: SHIP');
    expect(a.record.markdown).toContain('Gate verdict: **GO**. Decided by **Dana Lee** on 2026-12-27 14:03 UTC.');
    const b = decide({ result: nogo, by: 'Dana Lee', decision: 'hold', now: NOW });
    expect(b.record).toMatchObject({ outcome: 'HOLD', verdict: 'NO-GO', override: false });
    expect(b.record.markdown).not.toContain('Override');
  });

  test('RG-13 shipping against a NO-GO needs a reason, and the record says it is an override', () => {
    expect(decide({ result: nogo, by: 'Dana', decision: 'ship', reason: 'too short', now: NOW })).toMatchObject({ state: 'invalid', field: 'reason' });
    expect(decide({ result: nogo, by: 'Dana', decision: 'ship', reason: '', now: NOW })).toMatchObject({ state: 'invalid', field: 'reason' });
    const exactly = 'x'.repeat(MIN_REASON);
    const r = decide({ result: nogo, by: 'Dana', decision: 'ship', reason: exactly, now: NOW });
    expect(r.state).toBe('ready');
    expect(r.record.override).toBe(true);
    expect(r.record.markdown).toContain(`**Override:** shipped against a NO-GO. Reason: ${exactly}`);
    expect(r.record.markdown).toContain('API contract: the check reported a failure.');
    expect(decide({ result: nogo, by: 'Dana', decision: 'ship', reason: 'x'.repeat(MIN_REASON - 1), now: NOW }).state).toBe('invalid');
  });

  test('RG-14 a name, a reason or a file name with a newline, link, pipe or backtick cannot change the Markdown around it', () => {
    const r = decide({ result: nogo, by: 'Dana\n## Fake heading', decision: 'ship', reason: 'ok\n\n| a | b |\n[x](http://evil) `code` <b>', now: NOW, sources: [{ check: 'Smoke tests', name: 'a|b`c.json', kind: 'Playwright JSON', edited: false }] }).record;
    expect(r.markdown.split('\n').filter((l) => l.startsWith('## ')).length).toBe(1);
    expect(r.by).toBe('Dana ## Fake heading');
    expect(r.reason).not.toMatch(/[|`<>\[\]\n]/);
    expect(r.markdown).toContain('- Smoke tests: abc.json (Playwright JSON)');
  });

  test('RG-15 the record says which results were read from files, and when they were then changed by hand', () => {
    const src = [{ check: 'Smoke tests', name: 'smoke.json', kind: 'Playwright JSON', edited: false }, { check: 'API contract', name: 'c.xml', kind: 'JUnit XML', edited: true }];
    const md = decide({ result: go, by: 'Dana', decision: 'ship', now: NOW, sources: src }).record.markdown;
    expect(md).toContain('- Smoke tests: smoke.json (Playwright JSON)');
    expect(md).toContain('- API contract: c.xml (JUnit XML, then changed by hand)');
    expect(decide({ result: go, by: 'Dana', decision: 'ship', now: NOW }).record.markdown).toContain('All results were typed by hand.');
  });

  test('RG-16 the history is newest first, keeps 50, and one decision is never listed twice', () => {
    const rec = (i) => decide({ result: go, by: 'Dana', decision: 'ship', now: new Date(NOW.getTime() + i * 60000) }).record;
    let list = [];
    for (let i = 0; i < MAX_RECORDS + 5; i++) list = addRecord(list, rec(i));
    expect(list).toHaveLength(MAX_RECORDS);
    expect(list[0].at).toBe(rec(MAX_RECORDS + 4).at);
    expect(addRecord(list, rec(MAX_RECORDS + 4))).toHaveLength(MAX_RECORDS);
  });
});

test.describe('review fixes', () => {
  test('RG-17 words inside a passing JUnit test case\'s log output, a comment or a CDATA block do not make it fail', () => {
    const xml = `<testsuite>
      <testcase name="a"><system-out><![CDATA[ saw <error code=5> and <failure> in the log ]]></system-out></testcase>
      <testcase name="b"><!-- <failure message="old"/> --></testcase>
      <testcase name="c"><system-err>boom <error/></system-err></testcase>
      <testcase name="d"><failure message="real"/></testcase>
    </testsuite>`;
    expect(parseResults(xml)).toMatchObject({ ran: 4, failed: 1 });
  });

  test('RG-18 the same decision saved twice in one minute (a double click) is one record, and a later one is a new record', () => {
    const go = gate(ok);
    const at = (s) => new Date(NOW.getTime() + s * 1000);
    const one = decide({ result: go, by: 'Dana', decision: 'ship', now: at(0) }).record;
    const two = decide({ result: go, by: 'Dana', decision: 'ship', now: at(2) }).record;
    const later = decide({ result: go, by: 'Dana', decision: 'ship', now: at(120) }).record;
    expect(addRecord(addRecord([], one), two)).toHaveLength(1);
    expect(addRecord(addRecord([], one), later)).toHaveLength(2);
    expect(decide({ result: go, by: 'Sam', decision: 'ship', now: at(2) }).record.id).not.toBe(one.id);
  });
});
