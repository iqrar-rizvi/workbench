// Can this release ship? The rules are the ones in the release-gate package of the QA automation platform: a required check
// with no result blocks, more failed or flaky tests than the policy allows blocks, a test run with zero tests blocks,
// a missed performance threshold blocks, and any other check that reports a failure blocks. Plain rules, no guessing:
// the same results always give the same answer. Every example is invented.
export const META = {
  slug: 'release-gate',
  title: 'Release Gate',
  sub: 'Decide if a release can ship, and say why not.',
  intro: 'Enter the results of the smoke tests, the API contract check, and the performance run, and see whether the release can ship, and why not if it cannot.',
  how: 'Each result is judged against the limits in the policy, not "any failure", so a team that allows one known failure can say so. Result files are read in your browser. Nothing is sent anywhere.',
  source: { label: 'release-gate package of the QA automation platform', href: 'https://github.com/rizvihiqrar/qa-automation-platform/tree/main/packages/release-gate' },
};

export const STATES = [
  { id: 'pass', label: 'Passed' },
  { id: 'fail', label: 'Failed' },
  { id: 'none', label: 'Did not run' },
];
export const PERF_STATES = [
  { id: 'pass', label: 'All thresholds met' },
  { id: 'fail', label: 'A threshold was missed' },
  { id: 'none', label: 'Did not run' },
];

const BASE = { version: '', ran: '', failed: '', flaky: '', contract: 'none', perf: 'none', maxFailed: '0', maxFlaky: '1' };

export const EXAMPLES = [
  { ...BASE, version: '2.3.0', ran: '24', failed: '0', flaky: '1', contract: 'pass', perf: 'pass' },
  { ...BASE, version: '2.4.0', ran: '24', failed: '0', flaky: '0', contract: 'fail', perf: 'pass' },
  { ...BASE, version: '2.5.0', ran: '24', failed: '0', flaky: '2', contract: 'pass', perf: 'pass' },
  { ...BASE, version: '2.6.0', ran: '24', failed: '0', flaky: '0', contract: 'pass', perf: 'none' },
  { ...BASE, version: '2.7.0', ran: '24', failed: '1', flaky: '0', contract: 'pass', perf: 'pass', maxFailed: '1' },
];
export const BLANK = { ...BASE };

// A blank box means "no value". A value must be a whole number, zero or more.
const whole = (v) => {
  const t = String(v ?? '').trim();
  if (t === '') return { blank: true };
  if (!/^\d+$/.test(t)) return { bad: true };
  return t.length > 6 ? { big: true } : { n: Number(t) };
};
const word = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export function gate(s) {
  // One plain line, so a pasted newline, link or backtick cannot change the Markdown heading.
  const version = String(s.version ?? '').replace(/[`\[\]<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  const ran = whole(s.ran), failed = whole(s.failed), flaky = whole(s.flaky);
  const maxF = whole(s.maxFailed), maxK = whole(s.maxFlaky);
  const anything = version || !ran.blank || !failed.blank || !flaky.blank || s.contract !== 'none' || s.perf !== 'none';
  if (!anything) return { state: 'empty' };
  for (const [name, v, field] of [['Tests run', ran, 'ran'], ['Failed tests', failed, 'failed'], ['Flaky tests', flaky, 'flaky'], ['Allowed failed tests', maxF, 'maxFailed'], ['Allowed flaky tests', maxK, 'maxFlaky']]) {
    if (v.bad) return { state: 'invalid', field, message: `${name} must be a whole number, zero or more.` };
    if (v.big) return { state: 'invalid', field, message: `${name} can be at most 999999.` };
  }
  // Counts typed without a run count would be dropped silently, so say so instead.
  if (ran.blank && ((failed.n ?? 0) > 0 || (flaky.n ?? 0) > 0)) return { state: 'invalid', field: 'ran', message: 'Enter the tests run too: failed or flaky tests need a run count to be judged.' };
  // Blank counts mean none were seen; the limits fall back to the usual policy (none failed, one flaky allowed).
  const nFailed = failed.n ?? 0, nFlaky = flaky.n ?? 0;
  const limitF = maxF.n ?? 0, limitK = maxK.n ?? 1;
  if (!ran.blank && nFailed + nFlaky > ran.n) return { state: 'invalid', field: 'failed', message: 'Failed and flaky tests together cannot be more than the tests run.' };

  const blocking = [];
  const rows = [];

  // Smoke tests: a test run.
  let smoke;
  if (ran.blank) {
    smoke = { id: 'smoke', name: 'Smoke tests', result: 'none', detail: 'No result' };
    blocking.push('Smoke tests: did not run, and the policy requires it.');
  } else if (ran.n === 0) {
    smoke = { id: 'smoke', name: 'Smoke tests', result: 'fail', detail: 'Ran zero tests' };
    blocking.push('Smoke tests: ran zero tests, so nothing was checked.');
  } else {
    const bad = [];
    if (nFailed > limitF) bad.push(`${word(nFailed, 'test', 'tests')} failed, ${limitF} allowed`);
    if (nFlaky > limitK) bad.push(`${word(nFlaky, 'test', 'tests')} passed only on retry, ${limitK} allowed`);
    smoke = { id: 'smoke', name: 'Smoke tests', result: bad.length ? 'fail' : 'pass', detail: `${ran.n - nFailed}/${ran.n} passed, ${nFailed} failed, ${nFlaky} flaky (passed only on retry)` };
    for (const b of bad) blocking.push(`Smoke tests: ${b}.`);
  }
  rows.push(smoke);

  // API contract: any other check that reports passed or failed.
  const contract = s.contract === 'pass' ? { result: 'pass', detail: 'Responses match the spec' }
    : s.contract === 'fail' ? { result: 'fail', detail: 'Reported a failure' } : { result: 'none', detail: 'No result' };
  rows.push({ id: 'contract', name: 'API contract', ...contract });
  if (contract.result === 'fail') blocking.push('API contract: the check reported a failure.');
  if (contract.result === 'none') blocking.push('API contract: did not run, and the policy requires it.');

  // Performance: a missed threshold blocks.
  const perf = s.perf === 'pass' ? { result: 'pass', detail: 'All thresholds met' }
    : s.perf === 'fail' ? { result: 'fail', detail: 'A threshold was missed' } : { result: 'none', detail: 'No result' };
  rows.push({ id: 'perf', name: 'Performance', ...perf });
  if (perf.result === 'fail') blocking.push('Performance: a threshold was missed.');
  if (perf.result === 'none') blocking.push('Performance: did not run, and the policy requires it.');

  const go = blocking.length === 0;
  const label = version || 'this release';
  const word2 = { pass: 'pass', fail: 'fail', none: 'did not run' };
  const lines = [
    `## Release Gate for ${label}: ${go ? 'GO' : 'NO-GO'}`,
    '',
    '| Check | Result | Detail |',
    '|---|---|---|',
    ...rows.map((r) => `| ${r.name} | ${word2[r.result]} | ${r.detail} |`),
    '',
    `Policy: ${word(limitF, 'failed test', 'failed tests')} allowed, ${word(limitK, 'flaky test', 'flaky tests')} allowed.`,
    ...(go ? [] : ['', '**Blocking:**', ...blocking.map((b) => `- ${b}`)]),
  ];
  return { state: 'ready', go, version: label, rows, blocking, limits: { failed: limitF, flaky: limitK }, markdown: lines.join('\n') };
}
