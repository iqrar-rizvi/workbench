// Read a real CI result file, so Release Gate does not have to be typed by hand. Two formats:
//   Playwright JSON (the "json" reporter): each test has a status, "expected", "unexpected", "flaky" or "skipped".
//   JUnit XML (the "junit" reporter, and most other test tools): each testcase holds a failure, an error or a skipped mark, or nothing.
// Plain code, no libraries, and nothing is ever sent anywhere. The XML is read with a pattern, not a parser, so there are
// no external entities to follow.
export const MAX_BYTES = 5_000_000;

const OPEN_TAG = String.raw`<testcase\b(?:[^>"']|"[^"]*"|'[^']*')*?(?:/>|>([\s\S]*?)</testcase>)`;

function walkPlaywright(suites, tally) {
  for (const s of suites ?? []) {
    for (const spec of s.specs ?? []) for (const t of spec.tests ?? []) {
      const st = t.status;
      if (st === 'skipped') tally.skipped += 1;
      else if (st === 'expected') tally.ran += 1;
      else if (st === 'unexpected') { tally.ran += 1; tally.failed += 1; }
      else if (st === 'flaky') { tally.ran += 1; tally.flaky += 1; }
      else tally.unknown += 1;
    }
    walkPlaywright(s.suites, tally);
  }
}

function fromPlaywright(data) {
  if (!Array.isArray(data.suites)) throw new Error('This looks like JSON, but not a Playwright report: it has no "suites".');
  const t = { ran: 0, failed: 0, flaky: 0, skipped: 0, unknown: 0 };
  walkPlaywright(data.suites, t);
  if (t.ran + t.skipped + t.unknown === 0) throw new Error('The Playwright report has no tests in it.');
  if (t.unknown) throw new Error(`The Playwright report has ${t.unknown} test${t.unknown === 1 ? '' : 's'} with a status I do not know, so it cannot be judged.`);
  return { kind: 'Playwright JSON', ran: t.ran, failed: t.failed, flaky: t.flaky, skipped: t.skipped };
}

function fromJUnit(text) {
  const t = { ran: 0, failed: 0, skipped: 0 };
  let found = 0;
  for (const m of text.matchAll(new RegExp(OPEN_TAG, 'g'))) {
    found += 1;
    // Only the test case's own marks count, not words inside its log output, a comment or a CDATA block.
    const body = (m[1] ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<(system-out|system-err)\b[\s\S]*?<\/\1>/g, '');
    if (/<skipped\b/.test(body)) { t.skipped += 1; continue; }
    t.ran += 1;
    if (/<(failure|error)\b/.test(body)) t.failed += 1;
  }
  if (!found) throw new Error('This looks like XML, but it has no test cases in it, so it is not a JUnit result.');
  // JUnit has no retry information, so "passed only on retry" is unknown, not zero.
  return { kind: 'JUnit XML', ran: t.ran, failed: t.failed, flaky: null, skipped: t.skipped };
}

/** Read the text of a result file. Returns { kind, ran, failed, flaky (a number, or null when the format cannot say), skipped }. Throws an Error with a plain message. */
export function parseResults(text) {
  const t = String(text ?? '');
  if (t.length > MAX_BYTES) throw new Error(`That file is larger than ${MAX_BYTES / 1_000_000} MB, which is more than a test result should be.`);
  const s = t.trim();
  if (!s) throw new Error('Nothing to read: the file or the pasted text is empty.');
  if (s[0] === '{') {
    let data;
    try { data = JSON.parse(s); } catch { throw new Error('This looks like JSON, but it is not valid JSON (it may be cut off).'); }
    return fromPlaywright(data);
  }
  if (s[0] === '<') return fromJUnit(s);
  throw new Error('This is not a Playwright JSON or JUnit XML result.');
}

/**
 * Turn a read result into what the form needs for one of the three checks.
 *  smoke: tests run, failed, and passed-on-retry. contract and perf: pass or fail.
 * Returns { patch, note } where patch is the form values to set.
 */
export function forCheck(check, r) {
  const counts = `${r.ran} run, ${r.failed} failed${r.flaky === null ? '' : `, ${r.flaky} passed only on retry`}${r.skipped ? `, ${r.skipped} skipped (not counted)` : ''}`;
  if (check === 'smoke') {
    return {
      patch: { ran: String(r.ran), failed: String(r.failed), flaky: r.flaky === null ? '' : String(r.flaky) },
      note: `${r.kind}: ${counts}.${r.flaky === null ? ' JUnit has no retry information, so passed-on-retry is left blank.' : ''}`,
    };
  }
  const key = check === 'contract' ? 'contract' : 'perf';
  if (r.ran === 0) return { patch: { [key]: 'none' }, note: `${r.kind}: no tests ran, so this counts as did not run.` };
  return { patch: { [key]: r.failed > 0 ? 'fail' : 'pass' }, note: `${r.kind}: ${counts}. ${r.failed > 0 ? 'Any failure counts as failed.' : 'None failed.'}` };
}

/** A file name safe to print on one line in the record. */
export const cleanName = (n) => String(n ?? '').replace(/[`\[\]<>|\\/]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'pasted text';
