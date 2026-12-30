// Checks a print form template for four slips that are easy to miss: no logo, a field that does not exist, more than one
// font family, and no page number. Plain word and pattern rules, read-only: the same template always gives the same result.
// The templates are HTML with {{placeholders}}, the same style as the Applecroft print-form previewer. Every example is mock.

export const META = {
  slug: 'form-template-linter',
  title: 'Form Template Linter',
  sub: 'Check a print form template for the four usual slips.',
  intro: 'Paste a form template and the list of fields your data really has, and see whether it has a logo, only real fields, one font family and a page number.',
  how: 'Each check is a plain pattern, such as an image or SVG whose name says logo, or {{page}} for the page number. Patterns, not looks: a template can pass and still print badly, so open a test print.',
  source: { label: 'Applecroft Print-Form Previewer', href: 'https://iqrar-rizvi.github.io/applecroft/printform/' },
};

export const LIMITS = { templates: 20, chars: 8000, fields: 200 };

// Placeholders the printer fills in on its own, so they never need to be in the data.
export const BUILT_IN = ['page', 'pages'];

export const CHECKS = [
  { id: 'logo', name: 'Logo', ask: 'Add the company logo at the top, such as an img or svg with logo in its name or alt text.' },
  { id: 'fields', name: 'Fields', ask: 'Use only fields that exist in your data. Fix or remove each unknown one.' },
  { id: 'fonts', name: 'Fonts', ask: 'Use one font family on the whole form. Remove the extra families.' },
  { id: 'page', name: 'Page number', ask: 'Add {{page}} (and {{pages}}) so each printed page says where it is.' },
];

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = 100) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// One box holds every template. A line like === Name === starts a template; text before the first such line is Template 1.
export function splitTemplates(text) {
  const t = (typeof text === 'string' ? text : '').replaceAll('\r\n', '\n');
  const out = [];
  let cur = null;
  for (const line of t.split('\n')) {
    const m = line.match(/^={3,}\s*(\S.*?)\s*={3,}\s*$/);
    if (m) { cur = { name: m[1], lines: [] }; out.push(cur); continue; }
    if (!cur) { cur = { name: '', lines: [] }; out.push(cur); }
    cur.lines.push(line);
  }
  return out.map((s, i) => ({ name: s.name || `Template ${i + 1}`, text: s.lines.join('\n').replace(/^\n+|\s+$/g, '') })).filter((s) => s.text.trim());
}
export const toText = (templates) => templates.map((s) => `=== ${s.name} ===\n${s.text}`).join('\n\n');

// The known fields: one for each line or comma, spaces and a leading {{ or trailing }} taken off, repeats dropped, case kept (a field called Total is not total).
export function parseFields(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text ?? '').split(/[\n,]/)) {
    const f = raw.trim().replace(/^\{\{\s*|\s*\}\}$/g, '').trim();
    if (f && !seen.has(f)) { seen.add(f); out.push(f); }
  }
  return out;
}

// {{name}}, {{name!}}, {{name:20}}, {{name:>10}} and {{name|money}} are all the field "name". {{#list}} and {{/list}} are block marks, not fields.
const TOKEN = /\{\{([^{}]*)\}\}/g;
const FIELD = /^\s*([A-Za-z_][A-Za-z0-9_.]*)/;

export function placeholders(text) {
  const out = [];
  String(text).split('\n').forEach((line, i) => {
    for (const m of line.matchAll(TOKEN)) {
      const inner = m[1].trim();
      if (/^[#/]/.test(inner)) continue;
      const f = FIELD.exec(inner);
      if (f) out.push({ name: f[1], line: i + 1 });
    }
  });
  return out;
}

// A logo is an img or svg whose alt, class, id, src, title or aria-label says logo; or the {{logo}} placeholder.
const lineAt = (text, index) => String(text).slice(0, index).split('\n').length;
function findLogo(text) {
  const t = String(text);
  for (const m of t.matchAll(/<(img|svg)\b[^>]*>/gi)) if (/logo/i.test(m[0])) return { line: lineAt(t, m.index), text: cut(m[0]) };
  const p = /\{\{\s*logo\b/i.exec(t);
  return p ? { line: lineAt(t, p.index), text: cut(t.split('\n')[lineAt(t, p.index) - 1]) } : null;
}

// Every font-family set in a style block, a style attribute or a font tag. The first name in each list is the family; generic names alone are ignored.
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'inherit', 'initial', 'unset']);
export function fontFamilies(text) {
  const t = String(text), out = [];
  for (const m of t.matchAll(/font-family\s*:\s*([^;}"'\n]*(?:"[^"]*"|'[^']*')?[^;}\n"']*)/gi)) {
    const first = m[1].split(',')[0].trim().replace(/^["']|["']$/g, '').trim();
    if (first && !GENERIC.has(first.toLowerCase())) out.push({ family: first, line: lineAt(t, m.index) });
  }
  for (const m of t.matchAll(/<font\b[^>]*?\bface\s*=\s*["']?([^"'>,]+)/gi)) out.push({ family: m[1].trim(), line: lineAt(t, m.index) });
  return out.sort((x, y) => x.line - y.line);
}

// A page number is {{page}} or {{pages}}, or the CSS counter(page). A written-out "Page 1 of 2" is not one: it prints the same on every page.
function findPageNumber(text) {
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/\{\{\s*pages?\b/i.test(lines[i]) || /counter\(\s*pages?\s*\)/i.test(lines[i])) return { line: i + 1, text: cut(lines[i]) };
  }
  return null;
}
function findFixedPageText(text) {
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) if (/\bpage\s+\d+(\s+of\s+\d+)?\b/i.test(lines[i].replace(TOKEN, ''))) return { line: i + 1, text: cut(lines[i]) };
  return null;
}

export function lintTemplate(tpl, known) {
  const text = tpl.text;
  const knownSet = new Set(known);
  const checks = [];

  const logo = findLogo(text);
  checks.push(logo
    ? { id: 'logo', name: 'Logo', state: 'pass', detail: `Line ${logo.line}: ${logo.text}` }
    : { id: 'logo', name: 'Logo', state: 'fail', detail: CHECKS[0].ask });

  const used = placeholders(text);
  const own = used.filter((p) => !BUILT_IN.includes(p.name.toLowerCase()) && p.name.toLowerCase() !== 'logo');
  const unknown = known.length ? [...new Map(own.filter((p) => !knownSet.has(p.name)).reverse().map((p) => [p.name, p])).values()].reverse() : [];
  if (!known.length) checks.push({ id: 'fields', name: 'Fields', state: 'na', detail: 'Add the list of fields your data has, and each placeholder is checked against it.' });
  else if (!own.length) checks.push({ id: 'fields', name: 'Fields', state: 'na', detail: 'The template has no {{placeholders}}, so there is no field to check.' });
  else if (unknown.length) checks.push({ id: 'fields', name: 'Fields', state: 'fail', detail: `${unknown.length === 1 ? 'This field is' : 'These fields are'} not in your data: ${unknown.map((p) => `${p.name} (line ${p.line})`).join(', ')}.`, items: unknown.map((p) => p.name) });
  else checks.push({ id: 'fields', name: 'Fields', state: 'pass', detail: (() => { const n = new Set(own.map((p) => p.name)).size; return n === 1 ? 'The one field exists in your data.' : `All ${n} fields exist in your data.`; })() });

  const fams = fontFamilies(text);
  const distinct = [...new Map(fams.map((f) => [f.family.toLowerCase(), f])).values()];
  if (!fams.length) checks.push({ id: 'fonts', name: 'Fonts', state: 'na', detail: 'No font family is set, so the printer picks its own.' });
  else if (distinct.length > 1) checks.push({ id: 'fonts', name: 'Fonts', state: 'fail', detail: `${distinct.length} font families: ${distinct.map((f) => `${f.family} (line ${f.line})`).join(', ')}.`, items: distinct.map((f) => f.family) });
  else checks.push({ id: 'fonts', name: 'Fonts', state: 'pass', detail: `One font family: ${distinct[0].family}.` });

  const pg = findPageNumber(text);
  const fixed = pg ? null : findFixedPageText(text);
  checks.push(pg
    ? { id: 'page', name: 'Page number', state: 'pass', detail: `Line ${pg.line}: ${pg.text}` }
    : { id: 'page', name: 'Page number', state: 'fail', detail: fixed ? `Line ${fixed.line} writes the page number out (${fixed.text}), so every page says the same. ${CHECKS[3].ask}` : CHECKS[3].ask });

  const fails = checks.filter((c) => c.state === 'fail').length;
  const passes = checks.filter((c) => c.state === 'pass').length;
  return { name: tpl.name, checks, fails, passes, verdict: fails === 0 ? 'Clean' : 'Needs fixes' };
}

export function check(templates, known, limits = LIMITS) {
  const list = (Array.isArray(templates) ? templates : []).filter((s) => s && clean(s.text));
  const issues = [];
  let fields = Array.isArray(known) ? known : parseFields(known);
  if (fields.length > limits.fields) { issues.push(`Only the first ${limits.fields} fields were used.`); fields = fields.slice(0, limits.fields); }
  if (!list.length) return { state: 'empty', issues, templates: [], counts: { templates: 0, clean: 0, fixes: 0 }, fields, markdown: '' };
  let use = list;
  if (use.length > limits.templates) { issues.push(`Only the first ${limits.templates} templates were checked.`); use = use.slice(0, limits.templates); }
  use = use.map((s) => {
    if (s.text.length > limits.chars) { issues.push(`"${s.name}" is longer than ${limits.chars} characters, so only the first ${limits.chars} were read.`); return { ...s, text: s.text.slice(0, limits.chars) }; }
    return s;
  });
  const linted = use.map((t) => lintTemplate(t, fields)).sort((a, b) => b.fails - a.fails || a.name.localeCompare(b.name));
  const counts = { templates: linted.length, clean: linted.filter((t) => t.verdict === 'Clean').length, fixes: linted.filter((t) => t.verdict !== 'Clean').length };
  return { state: 'ready', issues, templates: linted, counts, fields, markdown: toMarkdown(linted, counts) };
}

const MARK = { pass: 'x', fail: ' ', na: '-' };
function toMarkdown(linted, counts) {
  const out = ['# Form Template Linter', '', `${counts.templates} ${counts.templates === 1 ? 'template' : 'templates'}: ${counts.clean} clean, ${counts.fixes} ${counts.fixes === 1 ? 'needs' : 'need'} fixes.`, ''];
  for (const t of linted) {
    out.push(`## ${t.name}: ${t.verdict}`, '');
    for (const c of t.checks) out.push(c.state === 'na' ? `- [-] ${c.name} (not applicable): ${c.detail}` : `- [${MARK[c.state]}] ${c.name}: ${c.detail}`);
    out.push('');
  }
  return out.join('\n').trim();
}

// Mock templates in the style of the Applecroft print forms (a mock heating and cooling company).
const FIELDS = 'invoice_id\ninvoice_date\ndue_date\ncustomer\ncity\nwo_id\nopened_date\ntechnician\nsummary\ncontract_id\nplan\nstart_date\nend_date\nannual_price\nsubtotal\ntax\ntotal';
const STYLE = (f) => `<style>body { font-family: ${f}; font-size: 11pt; }</style>`;
const HEAD = '<img class="logo" src="applecroft-logo.svg" alt="Applecroft logo">';
const FOOT = '<p class="foot">Page {{page}} of {{pages}}</p>';

export const EXAMPLES = [
  { name: 'Mixed', fields: FIELDS, templates: [
    { name: 'Invoice', text: `${STYLE('Roboto, sans-serif')}\n${HEAD}\n<h1>Invoice {{invoice_id}}</h1>\n<p>Date {{invoice_date}}  Due {{due_date}}</p>\n<p>Bill to {{customer}}, {{city}}</p>\n<p>Subtotal {{subtotal|money}}  Tax {{tax|money}}  Total {{total|money}}</p>\n${FOOT}` },
    { name: 'Work Order Sheet', text: `${STYLE('Roboto, sans-serif')}\n<h1>Work Order {{wo_id}}</h1>\n<p>Opened {{opened_date}}</p>\n<p>Customer {{customer}}  Technician {{tech_name}}</p>\n<p>{{summary}}</p>\n${FOOT}` },
    { name: 'Contract Letter', text: `<style>body { font-family: "Times New Roman", serif; }\nh1 { font-family: Arial, sans-serif; }</style>\n${HEAD}\n<h1>Service Contract {{contract_id}}</h1>\n<p>Dear {{customer}}, your {{plan}} plan runs from {{start_date}} to {{end_date}} for {{annual_price|money}}.</p>\n<p>Page 1 of 1</p>` },
  ] },
  { name: 'All clean', fields: FIELDS, templates: [
    { name: 'Invoice', text: `${STYLE('Roboto, sans-serif')}\n${HEAD}\n<h1>Invoice {{invoice_id}}</h1>\n<p>Bill to {{customer}}, {{city}}</p>\n<p>Total {{total|money}}</p>\n${FOOT}` },
    { name: 'Contract Letter', text: `${STYLE('Roboto, sans-serif')}\n${HEAD}\n<h1>Service Contract {{contract_id}}</h1>\n<p>Dear {{customer}}, your {{plan}} plan runs from {{start_date}} to {{end_date}}.</p>\n${FOOT}` },
  ] },
  { name: 'Nothing right', fields: FIELDS, templates: [
    { name: 'Old Quote', text: '<style>h1 { font-family: Georgia, serif; } p { font-family: Verdana, sans-serif; }</style>\n<h1>Quote {{quote_no}}</h1>\n<p>For {{client_name}}</p>\n<p>Total {{grand_total|money}}</p>' },
  ] },
];
