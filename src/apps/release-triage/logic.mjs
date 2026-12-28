// The documentation and enablement handoff a release needs. Plain rules, no guessing: the same summary and
// the same audiences always give the same checklist. Every example is invented.
export const META = {
  slug: 'release-triage',
  title: 'Release Triage',
  sub: 'Decide which release notes, guides, and replies a change needs.',
  intro: 'Paste a short release summary, pick who is affected, and get the release note, KB update, support macro, and training note it needs.',
  how: 'The checklist follows who is affected and what kind of change it is. Nothing is sent anywhere.',
  source: { label: 'Release-to-Knowledge-Base Workflow', href: 'https://iqrar-rizvi.github.io/enablement/release-to-kb/' },
};

export const AUDIENCES = [
  { id: 'customers', label: 'Customers' },
  { id: 'support', label: 'Support' },
  { id: 'ops', label: 'Internal operations' },
];

export const EXAMPLES = [
  { summary: 'Reminders can now be snoozed for 10 minutes, 1 hour or until tomorrow. Snooze is off by default for shared inboxes.', audiences: ['customers', 'support'] },
  { summary: 'The old CSV export is removed. Use the new Reports page instead, which exports the same columns with filters.', audiences: ['customers', 'support', 'ops'] },
  { summary: 'Fixed a bug where saved filters were lost after signing out. No change to how filters are used.', audiences: ['support'] },
  { summary: 'The nightly sync now runs at 2 a.m. instead of midnight, so overnight reports arrive later.', audiences: ['ops'] },
];

// What kind of change this is. A summary that opens with its verb ("Fixed a bug where removed items came back", "Added a way to retire old tags")
// is read by that verb. Otherwise the first rule that matches wins, so a removal is never read as a fix.
const KINDS = [
  { id: 'removal', label: 'Removal', re: /\b(remov\w*|deprecat\w*|retir\w*|no longer|discontinu\w*|sunset\w*)\b/i, say: 'Say what to use instead, and by when.' },
  { id: 'fix', label: 'Fix', re: /\b(fix(ed|es)?|bug|resolv\w*|patch(ed)?)\b/i, say: 'Say what was wrong and that it is now fixed, without blame.' },
  { id: 'new', label: 'New feature', re: /\b(new|add(ed|s)?|introduc\w*|can now|launch\w*)\b/i, say: 'Say where to find it and what it does.' },
  { id: 'change', label: 'Change', re: /./, say: 'Say what is different now, and what the reader has to do, if anything.' },
];

const clean = (s) => String(s ?? '').replaceAll('\r\n', '\n').replace(/\s+/g, ' ').trim();

const OPENING = [
  ['fix', /^(fix(ed|es)?|resolved?|patch(ed|es)?)\b/i],
  ['new', /^(add(ed|s)?|introduc\w*|launch\w*|new)\b/i],
  ['removal', /^(remov\w*|deprecat\w*|retir\w*|discontinu\w*|sunset\w*)\b/i],
];

const ALSO_REMOVES = /(\band\b|[,;])\s*(also\s+)?(removed|removes|deprecated|retired|discontinued|sunset)\b/i;

export function kindOf(summary) {
  const t = clean(summary);
  const lead = OPENING.find(([, re]) => re.test(t));
  // "Added a new export and removed the old button": a second clause that removes something still makes it a removal.
  if (lead && lead[0] !== 'removal' && ALSO_REMOVES.test(t)) return KINDS.find((k) => k.id === 'removal');
  if (lead) return KINDS.find((k) => k.id === lead[0]);
  return KINDS.find((k) => k.re.test(t));
}

function firstSentence(t) {
  const m = t.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : t).trim();
}

// Who needs which piece of writing. Customers read the note and the KB; support needs the KB, a macro and training;
// operations need the training note (what changes in their routine). Each rule says why.
const PIECES = [
  { id: 'note', title: 'Release note', who: (a) => a.has('customers'), why: 'Customers see this change, so they should read it in the release notes.', does: (k) => `Keep it to one sentence. ${k.say}`, skip: 'Customers are not affected.' },
  { id: 'kb', title: 'KB article update', who: (a) => a.has('customers') || a.has('support'), why: 'Guides that mention this area must match the product, or people follow old steps.', does: () => 'Update every guide that mentions this area, then set its review date.', skip: 'Neither customers nor support use the guides for this change.' },
  { id: 'macro', title: 'Support macro', who: (a) => a.has('support'), why: 'Support will get questions about this and should answer the same way every time.', does: () => 'Write a reply in three sentences: what changed, what to do, where to read more.', skip: 'Support is not affected.' },
  { id: 'training', title: 'Training note', who: (a) => a.has('support') || a.has('ops'), why: 'The people who run or support this need to know what changes in their work.', does: () => 'Add a short note to the next team update, with one worked example.', skip: 'Support and operations are not affected.' },
];

export function triage(summary, audiences) {
  const text = clean(summary);
  const set = new Set(audiences ?? []);
  if (!text) return { state: 'empty' };
  if (!set.size) return { state: 'no-audience', text };
  const kind = kindOf(text);
  const lead = firstSentence(text);
  const picked = AUDIENCES.filter((a) => set.has(a.id)).map((a) => a.label);
  const items = PIECES.map((p) => {
    const needed = p.who(set);
    return { id: p.id, title: p.title, needed, reason: needed ? p.why : p.skip, start: needed ? p.does(kind) : '' };
  });
  const todo = items.filter((i) => i.needed);
  const lines = [
    `# Release Triage: ${lead.length > 80 ? `${lead.slice(0, 77)}...` : lead}`,
    '',
    `Type: ${kind.label} · Affects: ${picked.join(', ')}`,
    '',
    '## To Do',
    ...todo.map((i) => `- [ ] **${i.title}**: ${i.reason}\n  Do: ${i.start}`),
    '',
    '## Skip',
    ...(todo.length < items.length ? items.filter((i) => !i.needed).map((i) => `- ${i.title}: ${i.reason}`) : ['- Nothing to skip.']),
  ];
  const ask = [
    'You are helping a training and support team. Write the pieces listed below for this product release.',
    '',
    `Release summary: ${text}`,
    `Type of change: ${kind.label}`,
    `Who is affected: ${picked.join(', ')}`,
    '',
    'Write only these pieces:',
    ...todo.map((i, n) => `${n + 1}. ${i.title}. ${i.start}`),
    '',
    'Rules:',
    '- Use plain words and short sentences.',
    '- Use only the facts in the release summary. If a fact is missing, list it as a question at the end instead of guessing.',
    '- Put a clear heading above each piece.',
  ];
  return { state: 'ready', text, kind, picked, items, todo, markdown: lines.join('\n'), prompt: ask.join('\n') };
}
