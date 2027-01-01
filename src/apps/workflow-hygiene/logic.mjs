// Checks an issue export (a CSV pasted or loaded from Jira, Linear or a spreadsheet) against a few plain hygiene rules:
// work in progress with no owner, work in progress nobody has touched for a while, done work with no resolution,
// a resolution on work that is still open, missing required fields, dates that cannot be right, and a repeated key.
// Read-only and deterministic: "now" is never read from the clock, it is the as-of date you give or the newest date in the export.
// Every example is mock data for a mock team.

export const META = {
  slug: 'workflow-hygiene-check',
  title: 'Workflow Hygiene Check',
  sub: 'Find issues with no owner, stale work, a missing resolution or missing fields.',
  intro: 'Paste an issue export as CSV (or load the file) and see which issues have no owner while in progress, have not moved for too long, are done with no resolution, are open with a resolution, miss a required field, have impossible dates or repeat a key.',
  how: 'Each finding is a plain rule on the exported text: nothing is fetched from Jira or Linear, and the page never changes an issue. "Today" is the as-of date you give, or the newest date in the export, so the same export always gives the same report.',
  source: { label: 'Escalation Router', href: 'https://iqrar-rizvi.github.io/apps/escalation-router/' },
};

export const LIMITS = { issues: 2000, cell: 200, bytes: 2_000_000 };
export const DEFAULTS = { staleDays: 14, required: 'Priority, Type' };

// The weight of each finding, so the issue with the worst problems comes first. Work nobody owns hurts most.
export const WEIGHT = { owner: 4, stale: 3, resolution: 3, reopened: 2, fields: 2, dates: 2, duplicate: 2 };
export const CHECKS = [
  ['owner', 'No owner', 'In progress with nobody assigned'],
  ['stale', 'Stale', 'In progress but not updated for longer than the limit'],
  ['resolution', 'No resolution', 'Done with no resolution'],
  ['reopened', 'Resolution on open work', 'Not done, but a resolution is filled in'],
  ['fields', 'Missing field', 'A required field is empty'],
  ['dates', 'Dates', 'Updated before created, or a date that cannot be read'],
  ['duplicate', 'Repeated key', 'The same key on more than one row'],
];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 70) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };

// Statuses are sorted into three plain groups by name. Anything not listed counts as waiting (a backlog or to-do).
const DONE = /^(done|closed|resolved|complete|completed|cancelled|canceled|won'?t do|released|shipped)$/i;
const ACTIVE = /^(in progress|in review|in development|in test|in testing|in qa|doing|review|code review|blocked|testing|qa)$/i;
export const group = (status) => (DONE.test(clean(status)) ? 'done' : ACTIVE.test(clean(status)) ? 'active' : 'waiting');

const COLUMNS = {
  key: ['key', 'issue key', 'issue id', 'id', 'issue'],
  summary: ['summary', 'title', 'name'],
  type: ['type', 'issue type', 'issuetype'],
  status: ['status', 'state'],
  assignee: ['assignee', 'owner', 'assigned to'],
  priority: ['priority'],
  created: ['created', 'created date', 'date created'],
  updated: ['updated', 'last updated', 'modified', 'date updated'],
  resolution: ['resolution'], // a Resolved column holds a date in a Jira export, not a resolution, so it is not read as one
};

// A CSV reader: quoted cells, doubled quotes, commas and line breaks inside quotes. A tab-separated paste works too.
export function parseTable(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const sep = first.split('\t').length > first.split(',').length ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', q = false, any = false;
  const endCell = () => { row.push(cell); cell = ''; };
  const endRow = () => { endCell(); if (any || row.some((c) => c !== '')) rows.push(row); row = []; any = false; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === '') { q = true; any = true; }
    else if (c === sep) { endCell(); any = true; }
    else if (c === '\n') endRow();
    else if (c === '\r') { /* part of a line break */ }
    else { cell += c; any = true; }
  }
  if (cell !== '' || row.length) endRow();
  return { rows: rows.filter((r) => r.some((c) => clean(c) !== '')), unclosed: q };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dayNumber = (y, m, d) => {
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? Math.floor(t / 86400000) : null;
};
// 2026-12-28 (with or without a time), 28/Dec/26 or 28/Dec/2026 (the Jira export style). Anything else cannot be read.
export function parseDate(text) {
  const t = clean(text);
  if (!t) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(t);
  if (m) return dayNumber(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{2}|\d{4})(?:\s+\d{1,2}:\d{2}(?:\s*[AP]M)?)?$/i.exec(t);
  if (m) {
    const mo = MONTHS.indexOf(m[2].toLowerCase());
    if (mo < 0) return null;
    return dayNumber(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), mo + 1, Number(m[1]));
  }
  return null;
}
const dayText = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

export function parseRequired(text) {
  return [...new Set(String(text ?? '').split(/[,\n;]/).map(clean).filter(Boolean))].slice(0, 12);
}

// Turns the table into issues. The first row must be the header. Columns are found by name (Assignee or Owner, and so on).
export function readIssues(text) {
  const { rows, unclosed } = parseTable(text);
  const issues = [], notes = [];
  if (unclosed) notes.push('A quote was opened and never closed, so the last cell runs to the end of the text.');
  if (!rows.length) return { issues, columns: {}, headers: [], notes };
  const headers = rows[0].map(clean);
  const columns = {};
  for (const [id, names] of Object.entries(COLUMNS)) {
    const at = headers.findIndex((h) => names.includes(h.toLowerCase()));
    if (at >= 0) columns[id] = at;
  }
  rows.slice(1).forEach((r, i) => {
    const get = (id) => (columns[id] === undefined ? '' : clean(r[columns[id]]));
    issues.push({
      line: i + 2, key: cut(get('key'), 40), summary: cut(get('summary'), 90), type: get('type'), status: get('status'), assignee: get('assignee'),
      priority: get('priority'), created: get('created'), updated: get('updated'), resolution: get('resolution'),
      fields: Object.fromEntries(headers.map((h, j) => [h.toLowerCase(), clean(r[j])])),
    });
  });
  return { issues, columns, headers, notes };
}

export function checkIssue(it, ctx) {
  const found = [];
  const add = (id, text) => found.push({ id, weight: WEIGHT[id], text });
  const g = group(it.status);
  const { columns, asOf, staleDays, required, dupes } = ctx;
  const name = it.key || `line ${it.line}`;
  if (g === 'active' && columns.assignee !== undefined && !it.assignee) add('owner', `${it.status} with nobody assigned. Give it an owner, or move it back.`);
  if (g === 'active' && columns.updated !== undefined) {
    const u = parseDate(it.updated);
    if (u !== null && asOf !== null && asOf - u > staleDays) add('stale', `${it.status} but last updated ${asOf - u} days before ${dayText(asOf)}, more than the ${staleDays}-day limit.`);
  }
  if (g === 'done' && columns.resolution !== undefined && !it.resolution) add('resolution', `${it.status} with no resolution. Say how it ended (Done, Won't Do, Duplicate and so on).`);
  if (g !== 'done' && columns.resolution !== undefined && it.resolution) add('reopened', `${it.status} but the resolution is "${cut(it.resolution, 30)}". Clear it, or move the issue to done.`);
  const empty = required.filter((f) => ctx.headerSet.has(f.toLowerCase()) && !it.fields[f.toLowerCase()]);
  if (empty.length) add('fields', `Empty required ${empty.length === 1 ? 'field' : 'fields'}: ${empty.join(', ')}.`);
  const c = parseDate(it.created), u = parseDate(it.updated);
  const bad = [];
  if (it.created && c === null) bad.push(`created "${cut(it.created, 24)}"`);
  if (it.updated && u === null) bad.push(`updated "${cut(it.updated, 24)}"`);
  if (bad.length) add('dates', `A date cannot be read: ${bad.join(', ')}. Use 2026-12-28 or 28/Dec/26.`);
  else if (c !== null && u !== null && u < c) add('dates', `Updated ${dayText(u)} is before created ${dayText(c)}.`);
  const same = dupes.get(it.key.toLowerCase()) || [];
  if (it.key && same.length > 1) add('duplicate', `The key ${it.key} is on ${same.length} rows (lines ${same.map((x) => x.line).join(', ')}).`);
  found.sort((a, b) => b.weight - a.weight);
  return { ...it, name, findings: found, score: found.reduce((n, f) => n + f.weight, 0) };
}

export function check(textIn, opts = {}, limits = LIMITS) {
  const staleDays = Number.isFinite(Number(opts.staleDays)) && Number(opts.staleDays) >= 1 ? Math.floor(Number(opts.staleDays)) : DEFAULTS.staleDays;
  const required = parseRequired(opts.required ?? DEFAULTS.required);
  const { issues: all, columns, headers, notes } = readIssues(textIn);
  const issues = [...notes];
  const empty = { state: 'empty', issues, items: [], counts: { issues: 0, clean: 0, flagged: 0, findings: 0 }, byCheck: {}, markdown: '', asOf: null };
  if (!all.length) return empty;
  if (columns.key === undefined || columns.status === undefined) {
    issues.push(`The first row must be a heading row with at least a Key and a Status column. It has: ${headers.map((h) => cut(h, 20)).filter(Boolean).slice(0, 8).join(', ') || 'nothing'}.`);
    return empty;
  }
  let rows = all;
  if (rows.length > limits.issues) { issues.push(`Only the first ${limits.issues} issues were checked.`); rows = rows.slice(0, limits.issues); }
  const skippedChecks = [];
  if (columns.assignee === undefined) skippedChecks.push('No owner (no Assignee or Owner column)');
  if (columns.updated === undefined) skippedChecks.push('Stale (no Updated column)');
  if (columns.resolution === undefined) skippedChecks.push('Resolution checks (no Resolution column)');
  if (skippedChecks.length) issues.push(`Not checked: ${skippedChecks.join('; ')}.`);
  const headerSet = new Set(headers.map((h) => h.toLowerCase()));
  const missingCols = required.filter((f) => !headerSet.has(f.toLowerCase()));
  if (missingCols.length) issues.push(`There is no column called ${missingCols.join(' or ')}, so ${missingCols.length === 1 ? 'that required field was' : 'those required fields were'} not checked.`);
  // As-of: the date you give, or the newest date in the export.
  let asOf = null;
  const given = clean(opts.asOf);
  if (given) {
    asOf = parseDate(given);
    if (asOf === null) issues.push(`The as-of date "${cut(given, 24)}" could not be read (write it like 2026-12-30), so the newest date in the export was used.`);
  }
  if (asOf === null) {
    const days = rows.flatMap((r) => [parseDate(r.updated), parseDate(r.created)]).filter((d) => d !== null);
    asOf = days.length ? Math.max(...days) : null;
    if (asOf === null && columns.updated !== undefined) issues.push('No date in the export could be read, so nothing was checked for stale work.');
  }
  const dupes = new Map();
  for (const r of rows) if (r.key) { const k = r.key.toLowerCase(); dupes.set(k, [...(dupes.get(k) || []), r]); }
  const ctx = { columns, asOf, staleDays, required, dupes, headerSet };
  const items = rows.map((r) => checkIssue(r, ctx)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.summary.localeCompare(b.summary) || a.line - b.line);
  const flagged = items.filter((s) => s.findings.length).length;
  const counts = { issues: items.length, clean: items.length - flagged, flagged, findings: items.reduce((n, s) => n + s.findings.length, 0) };
  const byCheck = Object.fromEntries(CHECKS.map(([id]) => [id, items.filter((s) => s.findings.some((f) => f.id === id)).length]));
  return { state: 'ready', issues, items, counts, byCheck, asOf, asOfText: asOf === null ? '' : dayText(asOf), staleDays, markdown: toMarkdown(items, counts, byCheck, asOf, staleDays) };
}

function toMarkdown(items, counts, byCheck, asOf, staleDays) {
  const out = ['# Workflow Hygiene Check', '', `${counts.issues} ${counts.issues === 1 ? 'issue' : 'issues'}: ${counts.clean} clean, ${counts.flagged} with findings (${counts.findings} in all). As of ${asOf === null ? 'an unknown date' : dayText(asOf)}, stale means more than ${staleDays} days.`, ''];
  const lines = CHECKS.filter(([id]) => byCheck[id]).map(([id, label]) => `- ${label}: ${byCheck[id]} ${byCheck[id] === 1 ? 'issue' : 'issues'}`);
  if (lines.length) out.push(...lines, '');
  for (const s of items.filter((x) => x.findings.length)) {
    out.push(`- [ ] ${s.name}${s.summary ? ` ${s.summary}` : ''} (${s.status || 'no status'}): ${s.findings.length} ${s.findings.length === 1 ? 'finding' : 'findings'}`);
    for (const f of s.findings) out.push(`  - ${f.text}`);
  }
  const ok = items.filter((x) => !x.findings.length).map((x) => x.name);
  if (ok.length) out.push('', `Clean: ${ok.join(', ')}`);
  return out.join('\n').trim();
}

// Mock exports for a mock help desk team. The three examples cover a mix, a clean export, and an export where nearly everything is wrong.
const HEAD = 'Key,Summary,Type,Status,Assignee,Priority,Created,Updated,Resolution';
export const EXAMPLES = [
  { name: 'Mixed', csv: `${HEAD}
HD-101,Reset password link expires too early,Bug,In Progress,Priya N.,High,2026-12-01,2026-12-28,
HD-102,Add audit log export,Story,In Progress,,Medium,2026-11-20,2026-12-29,
HD-103,Update onboarding checklist,Task,In Progress,Sam T.,Medium,2026-10-02,2026-11-03,
HD-104,Fix duplicate email on invoices,Bug,Done,Priya N.,High,2026-11-10,2026-12-05,
HD-105,Review escalation macros,Task,Done,Lee K.,Low,2026-11-15,2026-12-02,Done
HD-106,Archive old knowledge base articles,Task,To Do,,,2026-12-10,2026-12-10,
HD-107,Clarify refund wording,Story,To Do,Sam T.,Medium,2026-12-12,2026-12-12,Won't Do
HD-108,Customer survey export fails,Bug,In Review,Lee K.,,2026-12-15,2026-12-27,
HD-109,Refresh training deck,Task,Done,Priya N.,Low,2026-12-08,2026-12-20,Done
HD-110,Set up shared inbox rules,,In Progress,Sam T.,High,2026-12-18,2026-12-30,
HD-111,Check SLA timer after holidays,Task,In Progress,Lee K.,Medium,2026-12-20,2026-12-19,
HD-109,Refresh training deck (copy),Task,Done,Priya N.,Low,2026-12-08,2026-12-20,Done` },
  { name: 'All clean', csv: `${HEAD}
HD-201,Write the refund macro,Task,Done,Lee K.,Medium,2026-12-01,2026-12-10,Done
HD-202,Update the phone script,Task,In Progress,Priya N.,Medium,2026-12-20,2026-12-29,
HD-203,Review chat tags,Story,In Review,Sam T.,Low,2026-12-22,2026-12-30,
HD-204,Plan January training,Story,To Do,,Medium,2026-12-23,2026-12-23,
HD-205,Fix broken help link,Bug,Done,Sam T.,High,2026-12-15,2026-12-18,Done
HD-206,Collect survey feedback,Task,In Progress,Lee K.,Low,2026-12-21,2026-12-30,` },
  { name: 'Nothing right', csv: `${HEAD}
HD-301,Old macro clean-up,,In Progress,,,2026-08-01,2026-08-15,Done
HD-302,Broken export,Bug,Done,,High,2026-12-01,2026-12-03,
HD-303,Slow search,Bug,In Review,,Medium,2026-09-10,2026-09-12,
HD-304,Help page typo,Task,To Do,Sam T.,,not a date,2026-12-30,Fixed
HD-301,Old macro clean-up again,,In Progress,Lee K.,,2026-08-01,2026-12-30,` },
];
