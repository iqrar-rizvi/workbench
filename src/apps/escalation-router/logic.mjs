// Where a support ticket goes next. Plain rules, read top to bottom: the same ticket and the same rules always give the
// same route. The first rule that fits sends the ticket on; every other rule that also fits is listed, so an overlap is
// seen and not hidden. The route stops when no rule fits, or when a rule would send the ticket back to a tier it has
// already been to (a loop). Every example is invented.

export const META = {
  slug: 'escalation-router',
  title: 'Escalation Router',
  sub: 'Check where a ticket goes, and why.',
  intro: 'Test where support tickets go: write the routing rules as a table, enter a ticket, and see the route, the rule that decided each step, and any rule that also fit.',
  how: 'Rules are read from the top. A rule fits when the ticket is at its tier, at least as severe, on its plan, and mentions one of its keywords. The first rule that fits decides. Nothing is sent anywhere.',
  source: { label: 'Release Gate', href: 'https://iqrar-rizvi.github.io/apps/release-gate/' },
};

export const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
export const PLANS = ['Free', 'Standard', 'Business'];
export const LIMITS = { rules: 30, textChars: 2000, words: 20, wordChars: 40, tierChars: 30 };

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rank = (sev) => SEVERITIES.indexOf(sev) + 1; // 0 when not set or not one of the four

export const STARTER_RULES = [
  { id: 'r1', at: 'Tier 1', sev: 'Critical', plan: '', words: '', to: 'Engineering' },
  { id: 'r2', at: 'Tier 1', sev: '', plan: '', words: 'invoice, refund, charge, billing', to: 'Billing' },
  { id: 'r3', at: 'Tier 1', sev: 'High', plan: 'Business', words: '', to: 'Tier 2' },
  { id: 'r4', at: 'Tier 1', sev: '', plan: '', words: 'outage, is down, data loss, crash', to: 'Tier 2' },
  { id: 'r5', at: 'Tier 2', sev: 'High', plan: '', words: 'bug, error, crash, not saving', to: 'Engineering' },
];

export const EXAMPLES = [
  { label: 'A critical ticket goes straight to engineering', ticket: { text: 'Nobody on our team can sign in since this morning.', sev: 'Critical', plan: 'Business', start: 'Tier 1' }, rules: STARTER_RULES },
  { label: 'A billing question, with a bug on the way', ticket: { text: 'I was charged twice and the invoice page crashes.', sev: 'Medium', plan: 'Standard', start: 'Tier 1' }, rules: STARTER_RULES },
  { label: 'Two rules send a ticket back and forth', ticket: { text: 'The export keeps failing with an error.', sev: 'High', plan: 'Standard', start: 'Tier 1' }, rules: [
    { id: 'r1', at: 'Tier 1', sev: '', plan: '', words: 'export, error', to: 'Tier 2' },
    { id: 'r2', at: 'Tier 2', sev: 'High', plan: '', words: 'export', to: 'Tier 3' },
    { id: 'r3', at: 'Tier 3', sev: '', plan: '', words: 'error', to: 'Tier 1' },
  ] },
];

// Rules from a saved draft or a hand edit: keep what is usable, never throw. A rule needs a place to send the ticket.
export function cleanRules(raw) {
  const rows = Array.isArray(raw) ? raw : [];
  const out = [];
  let ignored = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object') { ignored++; continue; }
    if (out.length >= LIMITS.rules) { ignored++; continue; }
    const to = clean(r.to).slice(0, LIMITS.tierChars);
    const words = [...new Set(String(r.words ?? '').split(/[,;\n]/).map((w) => clean(w).toLowerCase()).filter((w) => w.length >= 2 && w.length <= LIMITS.wordChars))].slice(0, LIMITS.words);
    // Keywords were typed but none can be used (too short or too long): the rule must never fit, not fit everything.
    const unusable = !words.length && /[^\s,;]/.test(String(r.words ?? ''));
    out.push({
      n: out.length + 1,
      id: String(r.id ?? ''),
      at: clean(r.at).slice(0, LIMITS.tierChars),
      sev: SEVERITIES.includes(r.sev) ? r.sev : '',
      plan: PLANS.includes(r.plan) ? r.plan : '',
      words,
      to,
      unusable,
      re: words.length ? new RegExp(`(^|[^\\p{L}\\p{N}])(${words.map((w) => escape(w).replace(/ /g, '\\s+')).join('|')})`, 'iu') : null,
    });
  }
  return { rules: out, ignored };
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export const describe = (r) => {
  const parts = [r.at ? `at ${r.at}` : 'at any tier'];
  if (r.sev) parts.push(`${r.sev} or worse`);
  if (r.plan) parts.push(`${r.plan} plan`);
  if (r.words.length) parts.push(`mentions ${r.words.map((w) => `"${w}"`).join(' or ')}`);
  return parts.join(', ');
};

// Does one rule fit the ticket where it is now? A rule that asks for a severity or a plan does not fit a ticket that has none.
function fits(rule, ticket, where) {
  if (!rule.to || rule.unusable) return false;
  if (rule.at && !same(rule.at, where)) return false;
  if (rule.sev && (ticket.rank === 0 || ticket.rank < rank(rule.sev))) return false;
  if (rule.plan && ticket.plan !== rule.plan) return false;
  if (rule.re && !rule.re.test(ticket.text)) return false;
  return true;
}

// Problems in the rules themselves, whatever the ticket. Each says which rule number.
export function checkRules(rules) {
  const out = [];
  rules.forEach((r) => { if (!r.to) out.push(`Rule ${r.n} has no tier to send to, so it is never used.`); });
  rules.forEach((r) => { if (r.unusable) out.push(`Rule ${r.n} has keywords that cannot be used (each needs ${2} to ${LIMITS.wordChars} characters), so it never fits.`); });
  // A rule is hidden when an earlier rule fits everything it fits, so it can never be the one that decides.
  rules.forEach((b) => {
    if (!b.to || b.unusable) return;
    const a = rules.find((x) => x.n < b.n && x.to && !x.unusable && (!x.at || (b.at && same(x.at, b.at))) && (!x.sev || (b.sev && rank(x.sev) <= rank(b.sev))) && (!x.plan || x.plan === b.plan)
      && (!x.words.length || (b.words.length && b.words.every((w) => x.words.some((xw) => w.startsWith(xw))))));
    if (a) out.push(`Rule ${b.n} is hidden by rule ${a.n}: everything it fits, rule ${a.n} fits first.`);
  });
  // A loop in the rules: following the tiers they name leads back to where it started, whatever the ticket says.
  const edges = new Map();
  for (const r of rules) {
    if (!r.at || !r.to || same(r.at, r.to)) continue;
    const k = r.at.toLowerCase();
    if (!edges.has(k)) edges.set(k, new Map());
    edges.get(k).set(r.to.toLowerCase(), r.to);
  }
  const names = new Map(rules.filter((r) => r.at).map((r) => [r.at.toLowerCase(), r.at]));
  const reported = new Set();
  for (const start of edges.keys()) {
    const walk = (node, path) => {
      for (const [k, label] of edges.get(node) ?? []) {
        if (k === start) {
          const cycle = [...path, label];
          const key = [...cycle].map((c) => c.toLowerCase()).slice(0, -1).sort().join('>');
          if (!reported.has(key)) { reported.add(key); out.push(`Possible loop in the rules: ${cycle.join(' → ')}.`); }
        } else if (!path.some((p) => p.toLowerCase() === k) && path.length < 8) walk(k, [...path, label]);
      }
    };
    walk(start, [names.get(start) ?? start]);
  }
  return out;
}

export function route(ticketIn, rulesIn) {
  const { rules, ignored } = cleanRules(rulesIn);
  const t = ticketIn && typeof ticketIn === 'object' ? ticketIn : {};
  const ticket = {
    text: clean(typeof t.text === 'string' ? t.text : '').slice(0, LIMITS.textChars),
    sev: SEVERITIES.includes(t.sev) ? t.sev : '',
    plan: PLANS.includes(t.plan) ? t.plan : '',
  };
  ticket.rank = rank(ticket.sev);
  const start = clean(typeof t.start === 'string' ? t.start : '').slice(0, LIMITS.tierChars) || 'Tier 1';
  const issues = [];
  if (ignored) issues.push(`${ignored} rule ${ignored === 1 ? 'row was' : 'rows were'} ignored: not a rule, or more than ${LIMITS.rules} rules.`);
  if (typeof t.text === 'string' && clean(t.text).length > LIMITS.textChars) issues.push(`Only the first ${LIMITS.textChars.toLocaleString('en-CA')} characters of the ticket were read.`);
  if (!ticket.text && !ticket.sev && !ticket.plan) return { state: 'empty', issues };
  if (!rules.length) return { state: 'no-rules', issues };

  // What the ticket does not say, said out loud, because a rule that needs it cannot fit.
  const missing = [];
  if (!ticket.sev) missing.push('severity');
  if (!ticket.plan) missing.push('plan');
  if (missing.length) {
    const needs = rules.filter((r) => (!ticket.sev && r.sev) || (!ticket.plan && r.plan)).map((r) => r.n);
    issues.push(`The ticket has no ${missing.join(' or ')}.${needs.length ? ` Rule${needs.length === 1 ? '' : 's'} ${needs.join(', ')} ${needs.length === 1 ? 'needs' : 'need'} it, so ${needs.length === 1 ? 'it' : 'they'} cannot fit.` : ''}`);
  }

  const hops = [];
  const visited = [start.toLowerCase()];
  let where = start;
  let ended = 'none'; // none: no rule fit; stays: the rule keeps it here; loop: would go back
  let loopTo = '';
  for (;;) {
    const hits = rules.filter((r) => fits(r, ticket, where));
    if (!hits.length) break;
    const [won, ...rest] = hits;
    const also = rest.map((r) => ({ n: r.n, to: r.to, differs: !same(r.to, won.to), why: describe(r) }));
    if (same(won.to, where)) { hops.push({ from: where, to: won.to, n: won.n, why: describe(won), also, kind: 'stays' }); ended = 'stays'; break; }
    if (visited.includes(won.to.toLowerCase())) { hops.push({ from: where, to: won.to, n: won.n, why: describe(won), also, kind: 'loop' }); ended = 'loop'; loopTo = won.to; break; }
    hops.push({ from: where, to: won.to, n: won.n, why: describe(won), also, kind: 'move' });
    visited.push(won.to.toLowerCase());
    where = won.to;
  }
  const conflicts = hops.reduce((n, h) => n + h.also.filter((a) => a.differs).length, 0);
  if (ended === 'loop') issues.push(`Loop: rule ${hops[hops.length - 1].n} would send the ticket back to ${loopTo}. ${[start, ...hops.filter((h) => h.kind === 'move').map((h) => h.to), loopTo].join(' → ')}. The ticket is held at ${where}.`);
  if (!hops.length) issues.push(`No rule fits at ${start}, so the ticket stays there.`);
  if (conflicts) issues.push(`${conflicts} other ${conflicts === 1 ? 'rule' : 'rules'} that also fit would send it somewhere else. Only the first rule decides.`);

  const result = { state: 'ready', ticket, start, hops, final: where, ended, issues, rulesIssues: checkRules(rules), counts: { hops: hops.filter((h) => h.kind === 'move').length, also: hops.reduce((n, h) => n + h.also.length, 0), conflicts } };
  result.markdown = markdown(result);
  return result;
}

function markdown(r) {
  const md = ['# Routing Record', '', `**Ticket:** ${r.ticket.text || '(no text)'}`, `**Severity:** ${r.ticket.sev || 'not set'} · **Plan:** ${r.ticket.plan || 'not set'} · **Starts at:** ${r.start}`, ''];
  md.push(`**Result:** ${r.ended === 'loop' ? `held at ${r.final} (loop)` : `lands at ${r.final}`}`, '', '## Route');
  if (!r.hops.length) md.push(`- No rule fits at ${r.start}, so the ticket stays there.`);
  r.hops.forEach((h, i) => {
    const end = h.kind === 'stays' ? ' (the rule keeps it here)' : h.kind === 'loop' ? ' (back to a tier it has been to: stopped)' : '';
    md.push(`${i + 1}. ${h.from} → ${h.to}${end}: rule ${h.n}, ${h.why}`);
    for (const a of h.also) md.push(`   - Also fit: rule ${a.n}, would send to ${a.to}${a.differs ? ' (different)' : ' (same)'}`);
  });
  if (r.issues.length) md.push('', '## Notes', ...r.issues.map((i) => `- ${i}`));
  if (r.rulesIssues.length) md.push('', '## Problems in the Rules', ...r.rulesIssues.map((i) => `- ${i}`));
  return md.join('\n');
}
