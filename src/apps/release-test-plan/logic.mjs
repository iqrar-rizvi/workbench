// A regression checklist from release notes. Plain rules, no guessing: the same notes and the same area list always give
// the same plan. A line that matches no area is never dropped; it is listed for a person. Every example is invented.
import { kindOf } from '../release-triage/logic.mjs';

export const META = {
  slug: 'release-test-plan',
  title: 'Release Test Plan',
  sub: 'Turn release notes into a regression checklist.',
  intro: 'Paste release notes and get a regression checklist: which areas of the product changed, and what to check in each one.',
  how: 'Each line of the notes is matched to an area by its keywords, then given checks for its kind of change. A line that matches no area is listed for a person to read. Nothing is sent anywhere.',
  source: { label: 'Release Triage', href: 'https://iqrar-rizvi.github.io/apps/release-triage/' },
};

// Limits keep one paste from freezing the page, and each one is said out loud in the plan when it applies.
export const LIMITS = { chars: 20000, lines: 60, lineChars: 300, areas: 20, words: 20, wordChars: 40, nameChars: 40 };

export const LABEL = { new: 'New feature', change: 'Change', fix: 'Fix', removal: 'Removal' };

// The areas a team tests. Each has keywords; a keyword matches the start of a word, so "report" finds "reports" and
// "reporting" but not "support". The area's own name is always a keyword too.
export const STARTER_AREAS = [
  { id: 'a1', name: 'Login', words: 'sign in, log in, password, passkey, sso, session' },
  { id: 'a2', name: 'Search', words: 'filter, saved filter, sort' },
  { id: 'a3', name: 'Reports', words: 'report, dashboard, chart' },
  { id: 'a4', name: 'Export', words: 'csv, pdf, download' },
  { id: 'a5', name: 'Billing', words: 'invoice, payment, plan, tax' },
  { id: 'a6', name: 'Notifications', words: 'reminder, snooze, email, alert' },
  { id: 'a7', name: 'Sync', words: 'nightly, import, schedule' },
  { id: 'a8', name: 'Settings', words: 'preference, profile, account' },
];

export const EXAMPLES = [
  { label: 'A release with headings', notes: [
    '## Tasklane 2.4.0',
    '### Added',
    '- Reminders can now be snoozed for 10 minutes, 1 hour or until tomorrow.',
    '- Invoices can be exported as PDF from the billing page.',
    '### Changed',
    '- The nightly sync runs at 2 a.m. instead of midnight, so overnight reports arrive later.',
    '- Saved filters now also apply to the Reports page.',
    '### Fixed',
    '- Saved filters were lost after signing out.',
    '### Removed',
    '- The old CSV export button is gone. Use the new Reports page instead.',
  ].join('\n') },
  { label: 'Plain bullets, no headings', notes: [
    'Release 1.9.2',
    '- Fixed a bug where the password reset email arrived twice.',
    '- Added a way to retire old tags from Settings.',
    '- The profile page now shows the time zone.',
  ].join('\n') },
  { label: 'A line that fits no area', notes: [
    '## Tasklane 2.5.0',
    '### Added',
    '- Passkey sign-in for the mobile app.',
    '- A new onboarding tour for first-time users.',
    '### Fixed',
    '- Chart labels overlapped on narrow screens.',
  ].join('\n') },
];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Area rows from a saved draft or a hand edit: drop what is unusable, never throw.
export function cleanAreas(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];
  const seen = new Set();
  for (const a of rows) {
    if (out.length >= LIMITS.areas) break;
    if (!a || typeof a !== 'object') continue;
    const name = clean(a.name).slice(0, LIMITS.nameChars);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const own = name.toLowerCase();
    const typed = String(a.words ?? '').split(/[,;\n]/).map((w) => clean(w).toLowerCase()).filter((w) => w.length >= 2 && w.length <= LIMITS.wordChars);
    const words = [own, ...new Set(typed.filter((w) => w !== own))].slice(0, LIMITS.words + 1);
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map((w) => escape(w).replace(/ /g, '\\s+')).join('|')})`, 'iu');
    out.push({ name, words, re });
  }
  return { areas: out, ignored: rows.length - out.length };
}

// A Map, so a heading called constructor or __proto__ is just a heading and never a kind.
const HEADING_KIND = new Map(Object.entries({ added: 'new', new: 'new', changed: 'change', changes: 'change', security: 'change', fixed: 'fix', fixes: 'fix', 'bug fixes': 'fix', removed: 'removal', deprecated: 'removal' }));

// Release notes as lines. A heading such as "### Fixed" sets the kind for the lines under it; a heading or a line that
// names a version sets the title. Bullets, numbers and Markdown marks are taken off. Anything else is one change per line.
export function parseNotes(text) {
  // Only text is notes. A number or an object pasted in by a broken caller is nothing, not the word it prints as.
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const tooLong = t.length > LIMITS.chars;
  const changes = [];
  let version = '';
  let section = null;
  let tooMany = false;
  for (const raw of t.slice(0, LIMITS.chars).split('\n')) {
    const line = raw.trim();
    if (!line || /^(-{3,}|={3,}|\*{3,})$/.test(line)) continue;
    // A heading is hashes, then a space (or nothing): `#1234 Fixed login` is a change that starts with an issue number.
    const h = line.match(/^#{1,6}(?:\s+(.*?))?\s*#*$/);
    if (h) {
      const head = clean((h[1] ?? '').replace(/[[\]`*]/g, '')).replace(/:$/, '');
      const key = head.toLowerCase();
      if (HEADING_KIND.has(key)) { section = HEADING_KIND.get(key); continue; }
      section = null;
      if (!version && /\bv?\d+\.\d+/i.test(head)) version = head;
      continue;
    }
    const text1 = clean(line.replace(/^([-*+\u2022]|\d+[.)])\s+/, '').replace(/\*\*|`/g, ''));
    if (!text1) continue;
    // A line like "Release 1.9.2" or "Version 3.0 - 2026-12-01" is a title. "Version 3 of the report is out." is a change.
    if (!/^([-*+\u2022]|\d+[.)])\s/.test(line) && text1.length <= 60 && /^(release|version)\s+v?\d[\w.+-]*(\s*[-:(\u2013].{0,40})?$/i.test(text1)) { if (!version) version = text1; continue; }
    if (changes.length >= LIMITS.lines) { tooMany = true; break; }
    const kind = section ?? kindOf(text1).id;
    changes.push({ line: text1.slice(0, LIMITS.lineChars), kind });
  }
  return { changes, version, tooLong, tooMany };
}

// What to check for each kind of change, and why. The order is the order a tester would work in.
const CHECKS = {
  new: [
    { key: 'happy', text: 'Use it the way the note describes, from start to finish.', why: 'A new thing has had no real use yet.' },
    { key: 'bad', text: 'Try empty, very long and wrong-type input.', why: 'New input fails on the odd cases first.' },
  ],
  change: [
    { key: 'before', text: 'Do the same task as before the release and compare with the old behaviour.', why: 'A change can break what already worked.' },
    { key: 'saved', text: 'Open something saved before the release; it should still load and behave.', why: 'Old data meets the new rule for the first time.' },
  ],
  fix: [
    { key: 'repeat', text: 'Follow the original steps that caused the bug; it should no longer happen.', why: 'A fix is only proven by repeating the failure.' },
    { key: 'near', text: 'Try the closest neighbouring feature in the same area.', why: 'Fixes sometimes shift what sits next to them.' },
  ],
  removal: [
    { key: 'gone', text: 'Check the old item is gone from the screen, the menus and any links.', why: 'A half-removed feature leaves dead ends.' },
    { key: 'replace', text: 'Use the replacement the notes name and confirm it does the same job.', why: 'People lose a way to do their work if the replacement falls short.' },
    { key: 'old', text: 'Open something made with the old item; it should open or say clearly what happened.', why: 'Old data can outlive the feature.' },
  ],
};

export function plan(notes, areaRows) {
  const { areas, ignored } = cleanAreas(areaRows);
  const parsed = parseNotes(notes);
  const issues = [];
  if (parsed.tooLong) issues.push(`Only the first ${LIMITS.chars.toLocaleString('en-CA')} characters were read. Split the notes to plan the rest.`);
  if (parsed.tooMany) issues.push(`Only the first ${LIMITS.lines} changes are planned. Split the notes to plan the rest.`);
  if (ignored) issues.push(`${ignored} area ${ignored === 1 ? 'row was' : 'rows were'} ignored: no name, a name already used, or more than ${LIMITS.areas} areas.`);
  if (!parsed.changes.length) return { state: 'empty', issues };
  if (!areas.length) return { state: 'no-areas', issues };

  const byArea = areas.map((a) => ({ name: a.name, changes: [] }));
  const unmatched = [];
  parsed.changes.forEach((c, n) => {
    const found = areas.map((a, i) => ({ i, m: a.re.exec(c.line) })).filter((x) => x.m);
    const hits = found.map((x) => x.i);
    const item = { id: `${n}`, line: c.line, kind: c.kind, label: LABEL[c.kind] };
    if (!hits.length) { unmatched.push({ ...item, id: `person::${n}::${c.line}` }); return; }
    for (const i of hits) {
      byArea[i].changes.push({ ...item, matched: String(found.find((x) => x.i === i).m[2]).toLowerCase().replace(/\s+/g, ' '), id: `${byArea[i].name}::${n}::${c.line}`, checks: CHECKS[c.kind].map((k) => ({ id: `${byArea[i].name}::${n}::${c.line}::${k.key}`, text: k.text, why: k.why })) });
    }
  });
  const used = byArea.filter((a) => a.changes.length).map((a) => ({
    ...a,
    smoke: { id: `${a.name}::smoke`, text: `Open ${a.name} and use its main task once.`, why: 'A quick pass catches a break that no single note mentions.' },
  }));

  const counts = {
    changes: parsed.changes.length - unmatched.length,
    lines: parsed.changes.length,
    areas: used.length,
    checks: used.reduce((n, a) => n + 1 + a.changes.reduce((m, c) => m + c.checks.length, 0), 0),
    person: unmatched.length,
  };
  counts.todo = counts.checks + counts.person;

  const md = [`# Test Plan: ${parsed.version || 'release notes'}`, '', `${parsed.changes.length} ${parsed.changes.length === 1 ? 'change' : 'changes'} · ${counts.areas} ${counts.areas === 1 ? 'area' : 'areas'} · ${counts.checks} checks · ${counts.person} need${counts.person === 1 ? 's' : ''} a person`];
  for (const a of used) {
    md.push('', `## ${a.name}`, `- [ ] **Smoke:** ${a.smoke.text}`, `  Why: ${a.smoke.why}`);
    for (const c of a.changes) {
      md.push('', `### ${c.label}: ${c.line}`);
      for (const k of c.checks) md.push(`- [ ] ${k.text}`, `  Why: ${k.why}`);
    }
  }
  if (unmatched.length) {
    md.push('', '## Needs a Person');
    for (const u of unmatched) md.push(`- [ ] ${u.label}: ${u.line}`, '  No area matched. Read it, then add a keyword to an area or test it by hand.');
  }
  return { state: 'ready', version: parsed.version, areas: used, unmatched, counts, issues, markdown: md.join('\n') };
}
