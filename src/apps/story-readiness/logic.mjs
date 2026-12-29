// Scores a ticket or user story on nine things a team needs before it starts: who it is for (actor), what they want (goal),
// how you know it is done (acceptance criteria), what is in and out (scope), what starts it (triggers), what data it touches,
// what happens when it goes wrong (errors), what it talks to (integrations), and who may do it (security). Plain word rules,
// read-only: the same story always gives the same score. Every example is invented.

export const META = {
  slug: 'story-readiness',
  title: 'Story Readiness',
  sub: 'Score a ticket on nine things a team needs before it starts.',
  intro: 'Paste a ticket or user story and see which of nine things it says and which it leaves out, with the question to ask for each gap.',
  how: 'Each of the nine has a few plain word rules, such as the words given, when, then for acceptance criteria. A story is Ready at 7 of 9 or more when it also names an actor, a goal and acceptance criteria. Words, not meaning: a rule can be fooled, so read the matched line it shows.',
  source: { label: 'Success Enablement Playbook', href: 'https://iqrar-rizvi.github.io/enablement/playbook/' },
};

export const LIMITS = { stories: 30, chars: 4000 };

// Each dimension: a name, the question to ask when it is missing, and the word rule (tested against one line at a time).
export const DIMENSIONS = [
  { id: 'actor', name: 'Actor', ask: 'Who is this for? Name the role, such as a support agent or an account admin.', rule: /^as an? \w|\b(the |a |an )?(user|customer|admin|administrator|agent|manager|technician|dispatcher|reviewer|owner|member|operator|clerk|accountant|student|teacher)s? (can|could|should|must|may|will|sees?|gets?|wants?|needs?|clicks?|opens?|receives?|submits?)\b/i },
  { id: 'goal', name: 'Goal', ask: 'What do they want to do, and why? Write it as I want to and so that.', rule: /\b(i want|i need|i would like|wants? to|needs? to|so that|in order to|goal)\b/i },
  { id: 'acceptance', name: 'Acceptance criteria', ask: 'How will we know it is done? Write two or three checks, such as given, when, then.', rule: /^(given|when|then|and)\b|\bgiven\b.*\bthen\b|\bwhen\b.*\bthen\b|\bdone when\b|^\[[ xX]\]/i, count: 2 },
  { id: 'scope', name: 'Scope', ask: 'What is in and what is out? Name one thing this story will not do.', rule: /\b(out of scope|not included|does not include|will not|won'?t|only|limited to|scope|excludes?|not part of)\b/i },
  { id: 'triggers', name: 'Triggers', ask: 'What starts it? A click, a schedule, a status change, an incoming message?', rule: /\bwhenever\b|\bon (click|submit|save|login|upload)\b|\btriggers?\b|\btriggered\b|\bschedule[ds]?\b|\bevery (day|week|month|hour|\w+day)\b|\bclicks?\b|\bsubmits?\b|^when\b|\bwhen (a|an|the|i|it|they|he|she|there)\b/i },
  { id: 'data', name: 'Data', ask: 'Which fields or records does it read or change, and in what format or limit?', rule: /\b(fields?|records?|format|limits?|maximum|minimum|required|csv|columns?|attachments?)\b/i },
  { id: 'errors', name: 'Errors', ask: 'What happens when it goes wrong? Name the message, the retry, or the empty state.', rule: /\b(errors?|invalid|fail(s|ed|ure)?|empty state|timeouts?|retry|retries|rejects?|rejected|not found|unavailable|cannot|can't|unable|warning)\b/i },
  { id: 'integrations', name: 'Integrations', ask: 'What other systems does it touch, such as an API, an email, a file import, or a sign-in service?', rule: /\b(api|integrations?|webhooks?|sync|imports?|exports?|third-party|external|email|emails|sso|payments?|database|endpoints?)\b/i },
  { id: 'security', name: 'Security', ask: 'Who is allowed to do it, and is any private data involved? Name the permission or the audit trail.', rule: /\b(permission|permissions|role|roles|access|authenticat\w*|authori[sz]\w*|private|encrypt\w*|audit\w*|pii|password|token|consent|privacy|gdpr|confidential|restricted)\b/i },
];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// One box holds every story. A line like === Story name === starts a story; text before the first such line is Story 1.
export function splitStories(text) {
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const out = [];
  let cur = null;
  for (const line of t.split('\n')) {
    const m = line.match(/^={3,}\s*(\S.*?)\s*={3,}\s*$/);
    if (m) { cur = { name: m[1], lines: [] }; out.push(cur); continue; }
    if (!cur) { cur = { name: '', lines: [] }; out.push(cur); }
    cur.lines.push(line);
  }
  return out.map((s, i) => ({ name: s.name || `Story ${i + 1}`, text: s.lines.join('\n').trim() })).filter((s) => s.text);
}
export const toText = (stories) => stories.map((s) => `=== ${s.name} ===\n${s.text}`).join('\n\n');

// Heading and list marks come off, so "- [ ] Given a thing" is read as a line of words.
const linesOf = (text) => String(text).split('\n').map((l) => l.replace(/^\s*(#{1,6}\s+|[-*]\s+|\d+\.\s+|>\s+)/, '').trim()).filter(Boolean);

export function scoreStory(story) {
  const lines = linesOf(story.text);
  const dims = DIMENSIONS.map((d) => {
    const hits = lines.filter((l) => d.rule.test(l));
    const need = d.count || 1;
    // An Acceptance criteria heading counts only when at least one line follows it.
    const heading = d.id === 'acceptance' && lines.findIndex((l) => /^(acceptance criteria|definition of done)\b/i.test(l));
    const found = hits.length >= need || (heading !== false && heading >= 0 && heading < lines.length - 1);
    return { id: d.id, name: d.name, found, evidence: found ? clean(hits[0]).slice(0, 140) : '', ask: d.ask };
  });
  const score = dims.filter((d) => d.found).length;
  const core = ['actor', 'goal', 'acceptance'].every((id) => dims.find((d) => d.id === id).found);
  const verdict = score >= 7 && core ? 'Ready' : score >= 5 ? 'Almost ready' : 'Not ready';
  return { name: story.name, score, core, verdict, dims, missing: dims.filter((d) => !d.found) };
}

export function check(stories, limits = LIMITS) {
  const list = (Array.isArray(stories) ? stories : []).filter((s) => s && clean(s.text));
  if (!list.length) return { state: 'empty', issues: [], stories: [], counts: { stories: 0, ready: 0, almost: 0, not: 0 }, markdown: '' };
  const issues = [];
  let use = list;
  if (use.length > limits.stories) { issues.push(`Only the first ${limits.stories} stories were checked.`); use = use.slice(0, limits.stories); }
  use = use.map((s) => {
    if (s.text.length > limits.chars) { issues.push(`"${s.name}" is longer than ${limits.chars} characters, so only the first ${limits.chars} were read.`); return { ...s, text: s.text.slice(0, limits.chars) }; }
    return s;
  });
  const scored = use.map(scoreStory).sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
  const counts = { stories: scored.length, ready: scored.filter((s) => s.verdict === 'Ready').length, almost: scored.filter((s) => s.verdict === 'Almost ready').length, not: scored.filter((s) => s.verdict === 'Not ready').length };
  return { state: 'ready', issues, stories: scored, counts, markdown: toMarkdown(scored, counts) };
}

function toMarkdown(scored, counts) {
  const out = ['# Story Readiness', '', `${counts.stories} ${counts.stories === 1 ? 'story' : 'stories'}: ${counts.ready} ready, ${counts.almost} almost ready, ${counts.not} not ready.`, ''];
  for (const s of scored) {
    out.push(`## ${s.name}: ${s.score} of 9, ${s.verdict}`, '');
    for (const d of s.dims) out.push(d.found ? `- [x] ${d.name}: ${d.evidence}` : `- [ ] ${d.name}: ${d.ask}`);
    out.push('');
  }
  return out.join('\n').trim();
}

export const EXAMPLES = [
  { name: 'Mixed', stories: [
    { name: 'Export invoices', text: 'As a finance clerk, I want to export last month\'s invoices to a CSV file so that I can send them to the accountant.\nWhen I click Export, the file is built from the invoice records for the chosen month.\nAcceptance criteria:\n- Given a month with invoices, when I click Export, then I get one CSV file with a row for each invoice.\n- Given a month with no invoices, when I click Export, then I see the message "No invoices for this month".\nOnly users with the Finance role can export; each export is written to the audit log.\nOut of scope: exporting payments.\nIf the file cannot be built, the user sees an error with a Retry button.' },
    { name: 'Faster search', text: 'Make the search faster. Users complain it is slow.' },
    { name: 'Password reset', text: 'As a customer, I want to reset my password so that I can get back into my account.\nWhen I click Forgot password, an email with a link is sent to my address.\nA reset link arrives within a minute and works once.\nIf the email is not found, the page shows the same message, so nobody can learn who has an account.' },
  ] },
  { name: 'All ready', stories: [
    { name: 'Weekly digest', text: 'As an account admin, I want a weekly email that lists the tickets still open so that I can chase them on Monday.\nEvery Monday at 8 a.m. the system sends the email through the notification service.\nAcceptance criteria:\n- Given open tickets, when it is Monday 8 a.m., then the admin gets one email with a row for each ticket.\n- Given no open tickets, then no email is sent.\nThe email shows the ticket number, title, age and owner fields. Maximum 200 rows.\nOnly admins get it; the list never includes private notes.\nIf the notification service is unavailable, the send is retried three times and then logged as an error.\nOut of scope: a daily version.' },
  ] },
  { name: 'Nothing clear', stories: [
    { name: 'Improve dashboard', text: 'Improve the dashboard. Make it nicer.' },
    { name: 'Fix the thing', text: 'The thing is broken sometimes.' },
  ] },
];
