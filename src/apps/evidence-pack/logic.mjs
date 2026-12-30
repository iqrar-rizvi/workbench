// Turns test results into the pages of an evidence pack: one page for each test with its status and the proof text, plus an
// optional screenshot. It reads Playwright JSON, JUnit XML, or plain lines (Status | Test name | proof). Plain code, read-only:
// the same results always give the same pack. Every example is mock.

export const META = {
  slug: 'test-evidence-pack',
  title: 'Test Evidence Pack',
  sub: 'Turn test results and screenshots into one PDF.',
  intro: 'Paste or load test results and add screenshots, and get one PDF with a page for each test: its name, a status tag and the proof text.',
  how: 'Results can be Playwright JSON, JUnit XML, or plain lines like Passed | Test name | proof. A screenshot goes on the page of the test whose name its file name contains. The PDF is built on this device and nothing is sent anywhere.',
  source: { label: 'QA Automation Platform', href: 'https://iqrar-rizvi.github.io/qa-automation-platform/' },
};

export const LIMITS = { tests: 200, proofChars: 1500, nameChars: 160, bytes: 5_000_000 };
export const STATUSES = ['Passed', 'Failed', 'Flaky', 'Skipped'];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// Colour codes from a terminal are noise in a proof page.
const plain = (s) => String(s ?? '').replace(/\u001b\[[0-9;]*m/g, '').replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();

const WORD = { pass: 'Passed', passed: 'Passed', ok: 'Passed', success: 'Passed', fail: 'Failed', failed: 'Failed', failure: 'Failed', error: 'Failed', flaky: 'Flaky', skip: 'Skipped', skipped: 'Skipped' };
export const asStatus = (w) => WORD[String(w ?? '').trim().toLowerCase()] ?? null;

function decode(s) {
  return String(s ?? '').replace(/&(#x?[0-9a-fA-F]+|lt|gt|amp|quot|apos);/g, (m, e) => {
    if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'amp') return '&'; if (e === 'quot') return '"'; if (e === 'apos') return "'";
    const c = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(c) && c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
  });
}

// ---- Playwright JSON ----
function walk(suites, path, out) {
  for (const s of suites ?? []) {
    const here = s.title && !/\.(spec|test)\.[cm]?[jt]sx?$/.test(s.title) ? [...path, s.title] : path;
    const file = s.file || (/\.(spec|test)\./.test(s.title ?? '') ? s.title : '');
    for (const spec of s.specs ?? []) for (const t of spec.tests ?? []) {
      const results = t.results ?? [];
      const last = results[results.length - 1] ?? {};
      const st = { expected: 'Passed', unexpected: 'Failed', flaky: 'Flaky', skipped: 'Skipped' }[t.status];
      const err = last.error?.message || (last.errors ?? [])[0]?.message || '';
      let proof;
      if (st === 'Failed') proof = plain(err) || 'The test failed. The report gives no message.';
      else if (st === 'Flaky') proof = `Passed on retry ${results.length - 1} after ${results.length - 1} ${results.length === 2 ? 'failure' : 'failures'}.${results[0]?.error?.message ? `\nFirst error: ${plain(results[0].error.message)}` : ''}`;
      else if (st === 'Skipped') proof = 'The test was skipped and did not run.';
      else proof = `Passed${last.duration != null ? ` in ${last.duration} ms` : ''}.`;
      out.push({ name: [...here, spec.title].join(' > '), status: st ?? 'Failed', proof, source: file || spec.file || '', unknown: st ? '' : String(t.status) });
    }
    walk(s.suites, here, out);
  }
}

// ---- JUnit XML ----
function fromJUnit(text) {
  const out = [];
  const re = /<testcase\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g;
  for (const m of text.matchAll(re)) {
    const attr = (n) => { const a = new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(m[1]); return a ? decode(a[2] ?? a[3]) : ''; };
    const body = (m[2] ?? '').replace(/<!--[\s\S]*?-->/g, '');
    const fail = /<(failure|error)\b((?:[^>"']|"[^"]*"|'[^']*')*)(?:\/>|>([\s\S]*?)<\/\1>)/.exec(body);
    const skipped = /<skipped\b/.test(body);
    const sysout = /<system-out\b[^>]*>([\s\S]*?)<\/system-out>/.exec(body);
    const cdata = (s) => decode(String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
    let status = 'Passed', proof;
    if (skipped) { status = 'Skipped'; proof = 'The test was skipped and did not run.'; }
    else if (fail) {
      status = 'Failed';
      const msg = /\bmessage\s*=\s*("([^"]*)"|'([^']*)')/.exec(fail[2] ?? '');
      proof = plain([msg ? decode(msg[2] ?? msg[3]) : '', cdata(fail[3])].filter((x) => x.trim()).join('\n')) || 'The test failed. The report gives no message.';
    } else {
      const t = attr('time');
      proof = `Passed${t ? ` in ${Math.round(parseFloat(t) * 1000)} ms` : ''}.`;
    }
    if (sysout && !fail && !skipped) { const o = plain(cdata(sysout[1])); if (o) proof += `\n${o}`; }
    out.push({ name: attr('name') || 'Unnamed test', status, proof, source: attr('classname'), unknown: '' });
  }
  return out;
}

// ---- plain lines: Status | Test name | proof (a line that starts with spaces continues the proof) ----
function fromLines(text) {
  const out = [], issues = [];
  let cur = null;
  text.split('\n').forEach((raw, i) => {
    if (!raw.trim()) return;
    if (/^\s/.test(raw) && cur) { cur.proof += `\n${raw.trim()}`; return; }
    const parts = raw.split('|');
    const st = asStatus(parts[0]);
    if (parts.length < 2 || !st) { issues.push(`Line ${i + 1} was skipped: it should start with Passed, Failed, Flaky or Skipped, then a bar and the test name.`); cur = null; return; }
    cur = { name: parts[1].trim() || 'Unnamed test', status: st, proof: parts.slice(2).join('|').trim(), source: '', unknown: '' };
    out.push(cur);
  });
  return { tests: out, issues };
}

/** Read the results. Returns { kind, tests, issues } or throws an Error with a plain message. */
export function parseEvidence(text) {
  const t = String(text ?? '');
  if (t.length > LIMITS.bytes) throw new Error(`That is larger than ${LIMITS.bytes / 1_000_000} MB, which is more than a test result should be.`);
  const s = t.trim();
  if (!s) throw new Error('Nothing to read: the box is empty.');
  if (s[0] === '{') {
    let data;
    try { data = JSON.parse(s); } catch { throw new Error('This looks like JSON, but it is not valid JSON (it may be cut off).'); }
    if (!Array.isArray(data.suites)) throw new Error('This looks like JSON, but not a Playwright report: it has no "suites".');
    const tests = [];
    walk(data.suites, [], tests);
    if (!tests.length) throw new Error('The Playwright report has no tests in it.');
    const bad = tests.filter((x) => x.unknown);
    if (bad.length) throw new Error(`The Playwright report has ${bad.length} test${bad.length === 1 ? '' : 's'} with a status I do not know, so I cannot tell what to write on the page.`);
    return { kind: 'Playwright JSON', tests, issues: [] };
  }
  if (s[0] === '<') {
    const tests = fromJUnit(s);
    if (!tests.length) throw new Error('This looks like XML, but it has no test cases in it, so it is not a JUnit result.');
    return { kind: 'JUnit XML', tests, issues: [] };
  }
  const r = fromLines(plain(t).replace(/^\s*\n/, ''));
  if (!r.tests.length) throw new Error('No tests found. Use lines like: Passed | Login works | status 200 in 120 ms');
  return { kind: 'Plain lines', ...r };
}

// ---- screenshots: a file belongs to the test whose name its file name contains ----
export const slug = (s) => String(s ?? '').toLowerCase().replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Returns { byTest: { testIndex: fileIndex }, unmatched: [fileIndex] }. A name that equals the file wins over one that is only contained in it; each file is used once. */
export function matchShots(tests, files) {
  const byTest = {}, used = new Set();
  const names = tests.map((t) => slug(t.name));
  const fs = files.map(slug);
  for (const pass of ['equal', 'contains']) {
    tests.forEach((_, ti) => {
      if (byTest[ti] !== undefined || names[ti].length < 3) return;
      const fi = fs.findIndex((f, i) => !used.has(i) && f.length >= 3 && (pass === 'equal' ? f === names[ti] : f.includes(names[ti]) || names[ti].includes(f)));
      if (fi >= 0) { byTest[ti] = fi; used.add(fi); }
    });
  }
  return { byTest, unmatched: fs.map((_, i) => i).filter((i) => !used.has(i)) };
}

export function check(text, fileNames = []) {
  const empty = { state: 'empty', kind: '', issues: [], tests: [], counts: { tests: 0, passed: 0, failed: 0, flaky: 0, skipped: 0 }, shots: { byTest: {}, unmatched: [] }, markdown: '' };
  if (!String(text ?? '').trim()) return empty;
  let r;
  try { r = parseEvidence(text); } catch (e) { return { ...empty, state: 'error', issues: [e.message] }; }
  const issues = [...r.issues];
  let tests = r.tests;
  if (tests.length > LIMITS.tests) { issues.push(`Only the first ${LIMITS.tests} tests were used.`); tests = tests.slice(0, LIMITS.tests); }
  let longProof = 0, longName = 0;
  tests = tests.map((t) => {
    let { name, proof } = t;
    if (name.length > LIMITS.nameChars) { name = `${name.slice(0, LIMITS.nameChars - 3)}...`; longName += 1; }
    if (proof.length > LIMITS.proofChars) { proof = `${proof.slice(0, LIMITS.proofChars)}\n(proof cut at ${LIMITS.proofChars} characters)`; longProof += 1; }
    return { name, status: t.status, proof, source: t.source };
  });
  if (longName) issues.push(`${longName} test ${longName === 1 ? 'name was' : 'names were'} longer than ${LIMITS.nameChars} characters and ${longName === 1 ? 'was' : 'were'} cut.`);
  if (longProof) issues.push(`${longProof} proof ${longProof === 1 ? 'text was' : 'texts were'} longer than ${LIMITS.proofChars} characters and ${longProof === 1 ? 'was' : 'were'} cut.`);
  const counts = { tests: tests.length, passed: 0, failed: 0, flaky: 0, skipped: 0 };
  for (const t of tests) counts[t.status.toLowerCase()] += 1;
  const shots = matchShots(tests, fileNames);
  if (shots.unmatched.length) issues.push(`${shots.unmatched.length} screenshot ${shots.unmatched.length === 1 ? 'file' : 'files'} matched no test and ${shots.unmatched.length === 1 ? 'is' : 'are'} left out: ${shots.unmatched.map((i) => fileNames[i]).join(', ')}.`);
  return { state: 'ready', kind: r.kind, issues, tests, counts, shots, markdown: toMarkdown(tests, counts, shots, fileNames) };
}

function toMarkdown(tests, counts, shots, files) {
  const out = ['# Test Evidence Pack', '', `${counts.tests} ${counts.tests === 1 ? 'test' : 'tests'}: ${counts.passed} passed, ${counts.failed} failed, ${counts.flaky} flaky, ${counts.skipped} skipped.`, ''];
  tests.forEach((t, i) => {
    out.push(`## ${i + 1}. ${t.name}: ${t.status}`, '');
    out.push(t.proof ? t.proof.split('\n').map((l) => `> ${l}`).join('\n') : '> No proof text was given.');
    if (shots.byTest[i] !== undefined) out.push('', `Screenshot: ${files[shots.byTest[i]]}`);
    out.push('');
  });
  return out.join('\n').trim();
}

/** The pack as the PDF writer wants it. `images` maps a file index to { jpeg, width, height }. */
export function toPack(result, images = {}) {
  return {
    title: 'Test Evidence Pack',
    note: `Built from ${result.kind} results in the browser. Nothing was uploaded.`,
    counts: result.counts,
    tests: result.tests.map((t, i) => ({ ...t, image: result.shots.byTest[i] !== undefined ? images[result.shots.byTest[i]] : undefined })),
  };
}

const PW = (suite, specs) => ({ title: suite, specs, suites: [] });
const spec = (title, status, results) => ({ title, tests: [{ status, results }] });

export const EXAMPLES = [
  { name: 'Plain lines', text: [
    'Passed | Sign in with a valid account | status 200 in 120 ms; the page shows the account name',
    'Failed | Reset a password with an expired link | expected status 410, got 200',
    '  The link was used 2 hours after it was sent.',
    '  Run 4821, step 7 of 9.',
    'Flaky | Export invoices to CSV | passed on the second try; first try timed out after 30000 ms',
    'Skipped | Print a work order on two pages | skipped: the printer is not in this environment',
    'Passed | Search finds a customer by city | 3 rows returned in 85 ms',
  ].join('\n') },
  { name: 'Playwright JSON', text: JSON.stringify({ suites: [
    { title: 'checkout.spec.ts', file: 'checkout.spec.ts', specs: [], suites: [
      PW('Cart', [spec('adds an item', 'expected', [{ duration: 412 }]), spec('removes an item', 'expected', [{ duration: 380 }])]),
      PW('Payment', [spec('shows an error for a declined card', 'unexpected', [{ duration: 905, error: { message: 'Expected: "Card declined"\nReceived: "Something went wrong"\n  at checkout.spec.ts:48' } }]), spec('saves a receipt', 'flaky', [{ duration: 1200, error: { message: 'Timeout 5000 ms waiting for the receipt link' } }, { duration: 640 }])]),
    ] },
  ] }, null, 1) },
  { name: 'JUnit XML', text: [
    '<testsuites>',
    '<testsuite name="orders" tests="3">',
    '<testcase classname="orders.api" name="creates an order" time="0.214"/>',
    '<testcase classname="orders.api" name="rejects a negative quantity" time="0.098"><failure message="expected 422 but got 201">Received an order with quantity -2.</failure></testcase>',
    '<testcase classname="orders.api" name="lists open orders" time="0.31"><skipped/></testcase>',
    '</testsuite>',
    '</testsuites>',
  ].join('\n') },
];
