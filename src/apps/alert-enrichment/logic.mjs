// An incoming alert, with what the first responder needs next to it: who the customer is, their plan and response time,
// their recent tickets, and a first step. Plain rules, no guessing: the same alert and the same tables always give the
// same card. A customer or a field that cannot be found is said out loud, never filled in. Every example is invented.

export const META = {
  slug: 'alert-enrichment',
  title: 'Alert Enrichment',
  sub: 'See who an alert is about, and what to do first.',
  intro: 'Paste an alert and see the customer, their plan and response time, their recent tickets and a first step, from two small tables you can edit.',
  how: 'The customer is found by account number first, then by name. Tickets from the last days you choose are listed, and any that share a word with the alert are marked related. The first step comes from the first rule that fits. Nothing is sent anywhere.',
  source: { label: 'Escalation Router', href: 'https://iqrar-rizvi.github.io/apps/escalation-router/' },
};

export const PLANS = ['Free', 'Standard', 'Business'];
export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
export const STATUSES = ['Open', 'Closed'];
export const LIMITS = { alertChars: 2000, customers: 30, tickets: 60, nameChars: 40, subjectChars: 80, window: 365, hours: 720 };
// A critical alert is answered within this many hours whatever the plan says, unless the plan is faster.
export const CRITICAL_HOURS = 1;

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BOUND = '(^|[^\\p{L}\\p{N}])';
const END = '(?![\\p{L}\\p{N}])';

export const STARTER_CUSTOMERS = [
  { id: 'c1', acct: '1042', name: 'Northwind Dental', plan: 'Business', hours: '4' },
  { id: 'c2', acct: '2210', name: 'Harbour Books', plan: 'Standard', hours: '8' },
  { id: 'c3', acct: '3307', name: 'Pine Street Bakery', plan: 'Free', hours: '24' },
];
export const STARTER_TICKETS = [
  { id: 't1', ref: 'T-501', acct: '1042', subject: 'Export to PDF fails on large reports', days: '3', status: 'Open' },
  { id: 't2', ref: 'T-488', acct: '1042', subject: 'Reminder arrives an hour late', days: '19', status: 'Closed' },
  { id: 't3', ref: 'T-402', acct: '1042', subject: 'Invoice total shows the wrong tax', days: '75', status: 'Closed' },
  { id: 't4', ref: 'T-497', acct: '2210', subject: 'Cannot sign in on the mobile app', days: '6', status: 'Open' },
  { id: 't5', ref: 'T-470', acct: '2210', subject: 'Saved filter disappeared', days: '28', status: 'Closed' },
];

export const EXAMPLES = [
  { label: 'A repeat problem for a Business customer', alert: '[CRITICAL] Export job failing with 500 errors for acct 1042 since 09:12.', window: '30', customers: STARTER_CUSTOMERS, tickets: STARTER_TICKETS },
  { label: 'Found by name, nothing related', alert: 'High: Harbour Books reports the dashboard is slow to load.', window: '30', customers: STARTER_CUSTOMERS, tickets: STARTER_TICKETS },
  { label: 'A customer that is not in the table', alert: 'Medium alert: sync delayed for acct 9999 (Lakeside Studio).', window: '30', customers: STARTER_CUSTOMERS, tickets: STARTER_TICKETS },
];

// Rows from a saved draft or a hand edit: keep what is usable, never throw.
export function cleanCustomers(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];
  let ignored = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || out.length >= LIMITS.customers) { ignored++; continue; }
    const acct = clean(r.acct).replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 20);
    const name = clean(r.name).slice(0, LIMITS.nameChars);
    if (!acct && !name) { ignored++; continue; }
    const hours = Number(String(r.hours ?? '').trim());
    out.push({ acct, name, plan: PLANS.includes(r.plan) ? r.plan : '', hours: Number.isFinite(hours) && String(r.hours ?? '').trim() !== '' && hours > 0 && hours <= LIMITS.hours ? hours : null });
  }
  return { customers: out, ignored };
}
export function cleanTickets(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];
  let ignored = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || out.length >= LIMITS.tickets) { ignored++; continue; }
    const subject = clean(r.subject).slice(0, LIMITS.subjectChars);
    const acct = clean(r.acct).replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 20);
    if (!subject || !acct) { ignored++; continue; }
    const days = Number(String(r.days ?? '').trim());
    out.push({ ref: clean(r.ref).slice(0, 12), acct, subject, days: Number.isFinite(days) && String(r.days ?? '').trim() !== '' && days >= 0 && days <= 3650 ? Math.floor(days) : null, status: STATUSES.includes(r.status) ? r.status : 'Open' });
  }
  return { tickets: out, ignored };
}

// "[CRITICAL]", "High:", "Medium alert", "severity: low", "sev1", "P2". A word counts only where it is written as a label: at the very start followed by a colon, dash or "alert",
// in brackets, or after "severity" or "priority". Codes (sev1 to sev4, p1 to p4) count anywhere. So "low disk space" is not a severity.
// Several are possible; the worst is taken. Not stated is its own answer.
const LEVELS = [['Critical', 'critical', '1'], ['High', 'high', '2'], ['Medium', 'medium', '3'], ['Low', 'low', '4']];
const sevRe = ([, w, n]) => new RegExp(`${BOUND}(sev ?${n}|p${n})${END}|^[\\s\\[(]*${w}(?=\\s*(?:[:\\-\u2013\\u2014|\\])]|alert|severity|priority))|[\\[(]\\s*${w}\\s*[\\])]|(severity|priority|sev)\\s*[:=-]?\\s*${w}${END}`, 'iu');
const SEV_WORDS = LEVELS.map((l) => [l[0], sevRe(l)]);
export const severityOf = (text) => (SEV_WORDS.find(([, re]) => re.test(text)) ?? [''])[0];

// Which customer is this alert about? An account number with its label (acct 1042, #1042, account: 1042) beats a name. A bare number is not read: "500 errors" is not an account.
export function findCustomer(alert, customers) {
  const CUE = '(?:acct|account|a/c|customer|cust|id)\\.?\\s*(?:no\\.?|number|#)?\\s*[:=#]?\\s*|#\\s*';
  const byAcct = customers.filter((c) => c.acct && new RegExp(`${BOUND}(?:${CUE})${escape(c.acct)}${END}`, 'iu').test(alert));
  const byName = customers.filter((c) => c.name && new RegExp(`${BOUND}${escape(c.name).replace(/\\? /g, '\\s+')}${END}`, 'iu').test(alert));
  const note = [];
  let hit = null;
  if (byAcct.length === 1) {
    hit = byAcct[0];
    const other = byName.filter((c) => c !== hit);
    if (other.length) note.push(`The alert also names ${other.map((c) => c.name).join(' and ')}, but the account number ${hit.acct} is used.`);
  } else if (byAcct.length > 1) return { found: null, ambiguous: byAcct, note };
  else if (byName.length === 1) hit = byName[0];
  else if (byName.length > 1) return { found: null, ambiguous: byName, note };
  return { found: hit, ambiguous: [], note };
}

const words = (s) => clean(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
const STOP = new Set(['with', 'from', 'this', 'that', 'when', 'have', 'been', 'into', 'after', 'since', 'alert', 'error', 'errors', 'failing', 'fails']);

export function enrich(input) {
  const i = input && typeof input === 'object' ? input : {};
  const alert = clean(typeof i.alert === 'string' ? i.alert : '').slice(0, LIMITS.alertChars);
  const { customers, ignored: ic } = cleanCustomers(i.customers);
  const { tickets, ignored: it } = cleanTickets(i.tickets);
  const w = Number(String(i.window ?? '').trim());
  const windowDays = Number.isInteger(w) && w >= 1 && w <= LIMITS.window ? w : 30;
  const issues = [];
  if (typeof i.alert === 'string' && clean(i.alert).length > LIMITS.alertChars) issues.push(`Only the first ${LIMITS.alertChars.toLocaleString('en-CA')} characters of the alert were read.`);
  if (ic) issues.push(`${ic} customer ${ic === 1 ? 'row was' : 'rows were'} ignored: no account number or name, or more than ${LIMITS.customers}.`);
  if (it) issues.push(`${it} ticket ${it === 1 ? 'row was' : 'rows were'} ignored: no account number or subject, or more than ${LIMITS.tickets}.`);
  if (String(i.window ?? '').trim() !== '' && !(Number.isInteger(w) && w >= 1 && w <= LIMITS.window)) issues.push(`The days to look back must be a whole number from 1 to ${LIMITS.window}, so 30 is used.`);
  if (!alert) return { state: 'empty', issues };

  const severity = severityOf(alert);
  const { found, ambiguous, note } = findCustomer(alert, customers);
  issues.push(...note);
  if (!severity) issues.push('The alert does not say how severe it is (critical, high, medium, low, sev1 to sev4, p1 to p4).');
  const r = { state: 'ready', alert, severity, customer: null, ambiguous, tickets: [], step: null, due: null, issues, windowDays, counts: { related: 0, open: 0, recent: 0 } };
  if (ambiguous.length) issues.push(`More than one customer fits: ${ambiguous.map((c) => c.name || c.acct).join(', ')}. ${new Set(ambiguous.map((c) => c.acct.toLowerCase())).size === 1 && ambiguous[0].acct ? 'They share one account number in the table, so fix the table.' : 'Add the account number to the alert.'}`);
  else if (!found) issues.push(customers.length ? 'No customer in the table matches the alert, so nothing was added. Check the account number or name, or add the customer.' : 'The customer table is empty, so nothing was added.');

  if (found) {
    r.customer = found;
    if (!found.plan) issues.push(`${found.name || found.acct} has no plan in the table.`);
    if (found.hours === null) issues.push(`${found.name || found.acct} has no usable response time in the table.`);
    // Response time: the customer's own, or the critical limit when that is faster.
    const own = found.hours;
    if (severity === 'Critical') r.due = { hours: own === null ? CRITICAL_HOURS : Math.min(own, CRITICAL_HOURS), why: own !== null && own < CRITICAL_HOURS ? `the plan is faster than the ${CRITICAL_HOURS}-hour limit for critical alerts` : `a critical alert is answered within ${CRITICAL_HOURS} hour whatever the plan says` };
    else if (own !== null) r.due = { hours: own, why: `${found.plan ? `${found.plan} plan` : 'the customer row'}` };
    // Their recent tickets, newest first. A ticket with no usable age cannot be placed in time, so it is listed apart.
    const mine = tickets.filter((t) => t.acct.toLowerCase() === found.acct.toLowerCase());
    const skip = new Set([...words(found.name), ...words(found.acct), 'critical', 'high', 'medium', 'severity', 'priority']);
    const alertWords = new Set(words(alert).filter((x) => !STOP.has(x) && !skip.has(x)));
    const mark = (t) => ({ ...t, related: words(t.subject).filter((x) => !STOP.has(x)).some((x) => [...alertWords].some((a) => a.startsWith(x) || x.startsWith(a))) });
    const recent = mine.filter((t) => t.days !== null && t.days <= windowDays).sort((a, b) => a.days - b.days || a.ref.localeCompare(b.ref)).map(mark);
    const unknown = mine.filter((t) => t.days === null).map(mark);
    r.tickets = [...recent, ...unknown];
    if (unknown.length) issues.push(`${unknown.length} ticket ${unknown.length === 1 ? 'has' : 'have'} no usable age, so ${unknown.length === 1 ? 'it is' : 'they are'} listed at the end whatever the days to look back.`);
    r.counts = { related: r.tickets.filter((t) => t.related).length, open: r.tickets.filter((t) => t.status === 'Open').length, recent: r.tickets.length };
    // The first step: the first rule that fits.
    const openRelated = r.tickets.find((t) => t.related && t.status === 'Open');
    const closedRelated = r.tickets.find((t) => t.related && t.status === 'Closed' && t.days !== null);
    if (openRelated) r.step = { n: 1, text: `Link this alert to ${openRelated.ref || 'the open ticket'} (${openRelated.subject}) instead of opening a new one.`, why: 'A related ticket is already open for this customer.' };
    else if (closedRelated) r.step = { n: 2, text: `Reopen or link ${closedRelated.ref || 'the closed ticket'} (${closedRelated.subject}): the problem has come back.`, why: 'A related ticket was closed in the last days and the alert looks like the same problem.' };
    else if (r.counts.open >= 3) r.step = { n: 3, text: `Check for a wider problem: ${r.counts.open} tickets are open for this customer.`, why: 'Three or more open tickets at once is more than a single issue.' };
    else if (found.plan === 'Free' && (severity === 'Low' || severity === 'Medium')) r.step = { n: 4, text: 'Handle in the standard queue.', why: 'Free plan and the alert is low or medium.' };
    else r.step = { n: 5, text: 'Start with the guide for this kind of alert, then reply to the customer.', why: 'No related ticket and nothing unusual in their history.' };
  }
  r.markdown = markdown(r);
  return r;
}

function markdown(r) {
  const c = r.customer;
  const md = ['# Enriched Alert', '', `**Alert:** ${r.alert}`, `**Severity:** ${r.severity || 'not stated'}`];
  md.push(c ? `**Customer:** ${c.name || c.acct} (account ${c.acct || 'not listed'}) · ${c.plan || 'no plan listed'}` : '**Customer:** not found');
  if (r.due) md.push(`**Respond within:** ${r.due.hours} ${r.due.hours === 1 ? 'hour' : 'hours'} (${r.due.why})`);
  if (c) {
    md.push('', `## Recent Tickets (last ${r.windowDays} days)`);
    if (!r.tickets.length) md.push('- None.');
    for (const t of r.tickets) md.push(`- ${t.ref || '(no ref)'} · ${t.subject} · ${t.days === null ? 'age unknown' : `${t.days} ${t.days === 1 ? 'day' : 'days'} ago`} · ${t.status}${t.related ? ' · related' : ''}`);
    md.push('', '## First Step', `${r.step.text}`, '', `Why: ${r.step.why}`);
  }
  if (r.issues.length) md.push('', '## Notes', ...r.issues.map((x) => `- ${x}`));
  return md.join('\n');
}
