// Draws a list of test steps, or a list of test titles, as a flow diagram in plain SVG, with the same diagram as Mermaid text
// and a written version for people who cannot see the picture. Read-only: the same list always gives the same drawing.
// Two shapes of list are read:
//   Steps (one test): one step on each line, in order. A line that ends with ? is a decision, a line that starts with
//   No: or Else: is what happens on the "no" side of the decision above it.
//   Titles (many tests): lines like Checkout > Card > accepts a visa, grouped into suites by the > marks.
// Every example is mock data.

export const META = {
  slug: 'tests-as-diagrams',
  title: 'Tests as Diagrams',
  sub: 'Turn a list of test steps or test titles into a flow diagram.',
  intro: 'Paste the steps of one test, or a list of test titles with > between the levels, and get a flow diagram, the same diagram as Mermaid text, and a written version of it.',
  how: 'The picture is drawn by this page as plain SVG, with no library. A line ending in ? becomes a decision, and a line starting No: is its other branch. The written version is the same content for anyone who cannot see the picture.',
  source: { label: 'Test Evidence Pack', href: 'https://iqrar-rizvi.github.io/apps/test-evidence-pack/' },
};

export const LIMITS = { steps: 60, titles: 200, label: 120, depth: 6 };

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const cut = (s, n = LIMITS.label) => { const t = clean(s); return t.length > n ? `${t.slice(0, n - 1)}\u2026` : t; };
const BULLET = /^(?:[-*\u2022]\s+|\d{1,3}[.)]\s+)/;
const SEP = /\s+(?:>|\u203a|\u00bb)\s+/;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Wrap a label into lines of at most `max` characters, breaking long words.
export function wrap(text, max, rows = 4) {
  const words = clean(text).split(' ').flatMap((w) => (w.length > max ? w.match(new RegExp(`.{1,${max}}`, 'g')) : [w]));
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  if (lines.length > rows) { const keep = lines.slice(0, rows); keep[rows - 1] = `${keep[rows - 1].slice(0, Math.max(1, max - 1))}\u2026`; return keep; }
  return lines;
}

export function readMode(text) {
  const rows = lines(text);
  // Most lines must have the separator, so one step such as Open Settings > Profile does not turn a list of steps into titles.
  return rows.length && rows.filter((l) => SEP.test(l.t)).length * 2 >= rows.length ? 'titles' : 'steps';
}

const lines = (text) => String(text ?? '').split('\n').map((l) => l.replace(/\r$/, '')).map((l, i) => ({ i: i + 1, t: l.trim().replace(BULLET, '').trim() })).filter((l) => l.t && !l.t.startsWith('#'));

// ---- steps ----
function readSteps(text, limits) {
  const issues = [];
  let rows = lines(text);
  if (rows.length > limits.steps) { issues.push(`Only the first ${limits.steps} steps were drawn.`); rows = rows.slice(0, limits.steps); }
  const nodes = [], edges = [];
  let prev = null, decision = null, tail = null;
  const add = (kind, label) => { const n = { id: `n${nodes.length + 1}`, kind, label: cut(label) }; nodes.push(n); return n; };
  for (const { i, t } of rows) {
    const no = /^(?:no|else|otherwise)\s*:\s*(.*)$/i.exec(t);
    if (no && no[1].trim()) {
      if (!decision) { issues.push(`Line ${i} starts with No: but no question comes before it, so it is drawn as a normal step.`); }
      else {
        const n = add('branch', no[1]);
        if (tail) edges.push({ from: tail.id, to: n.id, label: '' }); else edges.push({ from: decision.id, to: n.id, label: 'no' });
        tail = n; n.of = decision.id;
        continue;
      }
    }
    tail = null;
    const label = no ? no[1] || t : t;
    const isDec = /\?$/.test(label);
    const n = add(isDec ? 'decision' : 'step', label);
    if (prev) edges.push({ from: prev.id, to: n.id, label: prev.kind === 'decision' ? 'yes' : '' });
    prev = n;
    decision = isDec ? n : null;
  }
  return { nodes, edges, issues };
}

function layoutSteps(g) {
  const PAD = 24, MAIN = 250, SIDE = 220, GAP = 44;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  let y = PAD;
  const sideY = new Map();
  for (const n of g.nodes) {
    if (n.kind === 'branch') continue;
    n.lines = wrap(n.label, n.kind === 'decision' ? 14 : 28);
    n.w = n.kind === 'decision' ? MAIN : MAIN;
    n.h = n.kind === 'decision' ? Math.max(84, 46 + 17 * n.lines.length) : 22 + 17 * n.lines.length;
    n.x = PAD; n.y = y; y += n.h + GAP;
  }
  for (const n of g.nodes) {
    if (n.kind !== 'branch') continue;
    const d = byId.get(n.of);
    n.lines = wrap(n.label, 24);
    n.w = SIDE; n.h = 22 + 17 * n.lines.length;
    n.x = PAD + MAIN + 90;
    const at = sideY.get(n.of);
    n.y = at === undefined ? d.y + d.h / 2 - n.h / 2 : at;
    sideY.set(n.of, n.y + n.h + GAP / 2);
    y = Math.max(y, n.y + n.h + GAP);
  }
  const right = g.nodes.some((n) => n.kind === 'branch') ? PAD + MAIN + 90 + SIDE : PAD + MAIN;
  g.width = right + PAD; g.height = Math.max(y - GAP, PAD) + PAD;
}

// ---- titles ----
function readTitles(text, limits) {
  const issues = [];
  let rows = lines(text);
  if (rows.length > limits.titles) { issues.push(`Only the first ${limits.titles} titles were drawn.`); rows = rows.slice(0, limits.titles); }
  const root = { children: [], label: '', depth: -1 };
  const seen = new Set();
  let repeats = 0;
  for (const { t } of rows) {
    let parts = t.split(SEP).map((p) => cut(p)).filter(Boolean);
    if (!parts.length) continue;
    if (parts.length > limits.depth) parts = [...parts.slice(0, limits.depth - 1), cut(parts.slice(limits.depth - 1).join(' > '))];
    const key = parts.join('\u0001').toLowerCase();
    if (seen.has(key)) { repeats++; continue; }
    seen.add(key);
    let at = root;
    parts.forEach((p, d) => {
      let child = at.children.find((c) => c.label.toLowerCase() === p.toLowerCase());
      if (!child) { child = { label: p, children: [], depth: d }; at.children.push(child); }
      at = child;
    });
  }
  if (repeats) issues.push(`${repeats} repeated ${repeats === 1 ? 'title was' : 'titles were'} drawn once.`);
  const nodes = [], edges = [];
  const walk = (n, parent) => {
    for (const c of n.children) {
      const node = { id: `n${nodes.length + 1}`, kind: c.children.length ? 'suite' : 'test', label: c.label, depth: c.depth, kids: c.children };
      nodes.push(node);
      if (parent) edges.push({ from: parent.id, to: node.id, label: '' });
      walk(c, node);
    }
  };
  walk(root, null);
  return { nodes, edges, issues };
}

function layoutTitles(g) {
  const PAD = 24, W = 210, COL = 70;
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const kids = new Map(g.nodes.map((n) => [n.id, []]));
  for (const e of g.edges) kids.get(e.from).push(byId.get(e.to));
  let cursor = PAD, deepest = 0;
  const place = (n) => {
    n.lines = wrap(n.label, 26);
    n.w = W; n.h = 22 + 17 * n.lines.length;
    n.x = PAD + n.depth * (W + COL); deepest = Math.max(deepest, n.depth);
    const ks = kids.get(n.id);
    if (!ks.length) { n.y = cursor; cursor += Math.max(n.h, 44) + 18; return; }
    ks.forEach(place);
    const mid = (ks[0].y + ks[0].h / 2 + ks[ks.length - 1].y + ks[ks.length - 1].h / 2) / 2;
    n.y = mid - n.h / 2;
  };
  g.nodes.filter((n) => n.depth === 0).forEach(place);
  g.width = PAD + (deepest + 1) * (W + COL) - COL + PAD;
  g.height = Math.max(cursor - 18, PAD) + PAD;
}

// ---- drawing ----
const STYLE = '.dg-bg{fill:var(--page,#fff)}.dg-node{fill:var(--card,#f6f7f9);stroke:var(--text-3,#535a66);stroke-width:1.5}.dg-test{fill:var(--page,#fff);stroke:var(--text-3,#535a66);stroke-width:1.5}.dg-dec{fill:var(--page,#fff);stroke:var(--accent,#b4532f);stroke-width:2}.dg-end{fill:var(--card,#f6f7f9);stroke:var(--no,#b91c1c);stroke-width:1.5}.dg-edge{fill:none;stroke:var(--text-3,#535a66);stroke-width:1.5}.dg-arrow{fill:var(--text-3,#535a66)}.dg-t{fill:var(--text,#111418);font:13px Roboto,system-ui,sans-serif}.dg-lbl{fill:var(--text,#111418);font:600 12px Roboto,system-ui,sans-serif}';

function nodeSvg(n) {
  const { x, y, w, h } = n;
  let shape;
  if (n.kind === 'decision') shape = `<polygon class="dg-dec" points="${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}"/>`;
  else shape = `<rect class="${n.kind === 'branch' ? 'dg-end' : n.kind === 'test' ? 'dg-test' : 'dg-node'}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${n.kind === 'test' ? 14 : 8}"/>`;
  const top = y + h / 2 - ((n.lines.length - 1) * 17) / 2 + 4.5;
  const text = n.lines.map((l, i) => `<tspan x="${x + w / 2}" y="${top + i * 17}">${esc(l)}</tspan>`).join('');
  return `<g data-node="${n.id}" data-kind="${n.kind}">${shape}<text class="dg-t" text-anchor="middle">${text}</text></g>`;
}

function edgeSvg(e, byId, mode) {
  const a = byId.get(e.from), b = byId.get(e.to);
  let d, lx, ly, anchor = 'start';
  if (mode === 'titles') {
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2, mx = (x1 + x2) / 2;
    d = `M${x1},${y1} H${mx} V${y2} H${x2 - 1}`;
  } else if (b.kind === 'branch' && e.label === 'no') {
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x, y2 = b.y + b.h / 2;
    d = y1 === y2 ? `M${x1},${y1} H${x2 - 1}` : `M${x1},${y1} H${(x1 + x2) / 2} V${y2} H${x2 - 1}`;
    lx = x1 + 8; ly = y1 - 7;
  } else if (a.kind === 'branch') {
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, y2 = b.y;
    d = `M${x1},${y1} V${y2 - 1}`;
  } else {
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, y2 = b.y;
    d = `M${x1},${y1} V${y2 - 1}`;
    lx = x1 + 8; ly = (y1 + y2) / 2 + 4;
  }
  const label = e.label ? `<text class="dg-lbl" x="${lx}" y="${ly}" text-anchor="${anchor}">${esc(e.label)}</text>` : '';
  return `<path class="dg-edge" d="${d}" marker-end="url(#dg-head)"/>${label}`;
}

export function toSvg(g, title, desc) {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${g.width} ${g.height}" width="${g.width}" height="${g.height}" role="img" aria-labelledby="dg-title dg-desc" data-mode="${g.mode}">`,
    `<title id="dg-title">${esc(title)}</title><desc id="dg-desc">${esc(desc)}</desc>`,
    `<style>${STYLE}</style>`,
    '<defs><marker id="dg-head" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="dg-arrow" d="M0,0 L10,5 L0,10 z"/></marker></defs>',
    `<rect class="dg-bg" width="${g.width}" height="${g.height}"/>`,
    ...g.edges.map((e) => edgeSvg(e, byId, g.mode)),
    ...g.nodes.map(nodeSvg),
    '</svg>',
  ];
  return parts.join('');
}

// ---- Mermaid text ----
const q = (s) => String(s).replace(/"/g, '#quot;');
export function toMermaid(g) {
  const out = [`flowchart ${g.mode === 'titles' ? 'LR' : 'TD'}`];
  for (const n of g.nodes) out.push(`  ${n.id}${n.kind === 'decision' ? `{"${q(n.label)}"}` : n.kind === 'test' || n.kind === 'branch' ? `("${q(n.label)}")` : `["${q(n.label)}"]`}`);
  for (const e of g.edges) out.push(e.label ? `  ${e.from} -->|${e.label}| ${e.to}` : `  ${e.from} --> ${e.to}`);
  return out.join('\n');
}

// ---- the written version ----
function outlineSteps(g) {
  const main = g.nodes.filter((n) => n.kind !== 'branch');
  const num = new Map(main.map((n, i) => [n.id, i + 1]));
  return main.map((n, i) => {
    const next = main[i + 1];
    if (n.kind !== 'decision') return { depth: 0, text: `Step ${i + 1}: ${n.label}` };
    const branch = g.nodes.filter((b) => b.kind === 'branch' && b.of === n.id).map((b) => b.label);
    const yes = next ? `if yes, go to step ${num.get(next.id)}` : 'if yes, the test ends';
    return { depth: 0, text: `Step ${i + 1}, a decision: ${n.label} ${yes}${branch.length ? `; if no: ${branch.join(', then ')}` : ''}.` };
  });
}
function outlineTitles(g) {
  const kids = new Map(g.nodes.map((n) => [n.id, []]));
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  for (const e of g.edges) kids.get(e.from).push(byId.get(e.to));
  const count = (n) => (kids.get(n.id).length ? kids.get(n.id).reduce((a, k) => a + count(k), 0) : 1);
  const out = [];
  const walk = (n) => {
    const c = kids.get(n.id).length ? count(n) : 0;
    out.push({ depth: n.depth, text: c ? `${n.label} (${c} ${c === 1 ? 'test' : 'tests'})` : n.label });
    kids.get(n.id).forEach(walk);
  };
  g.nodes.filter((n) => n.depth === 0).forEach(walk);
  return out;
}

export function draw(text, limits = LIMITS) {
  const mode = readMode(text);
  const g = mode === 'titles' ? readTitles(text, limits) : readSteps(text, limits);
  if (!g.nodes.length) return { state: 'empty', mode, issues: g.issues, markdown: '' };
  g.mode = mode;
  (mode === 'titles' ? layoutTitles : layoutSteps)(g);
  const outline = mode === 'titles' ? outlineTitles(g) : outlineSteps(g);
  const counts = mode === 'titles'
    ? { suites: g.nodes.filter((n) => n.kind === 'suite').length, tests: g.nodes.filter((n) => n.kind === 'test').length }
    : { steps: g.nodes.filter((n) => n.kind !== 'branch').length, decisions: g.nodes.filter((n) => n.kind === 'decision').length, branches: g.nodes.filter((n) => n.kind === 'branch').length };
  const summary = mode === 'titles'
    ? `${counts.tests} ${counts.tests === 1 ? 'test' : 'tests'} in ${counts.suites} ${counts.suites === 1 ? 'suite' : 'suites'}`
    : `${counts.steps} ${counts.steps === 1 ? 'step' : 'steps'}, ${counts.decisions} ${counts.decisions === 1 ? 'decision' : 'decisions'}`;
  const title = mode === 'titles' ? `Test titles: ${summary}` : `Test steps: ${summary}`;
  const svg = toSvg(g, title, `${title}. The same content is written out as a list under the picture.`);
  const mermaid = toMermaid(g);
  const md = ['# Tests as Diagrams', '', `${title}.`, '', '```mermaid', mermaid, '```', '', '## Written version', '', ...outline.map((o) => `${'  '.repeat(o.depth)}- ${o.text}`)].join('\n');
  return { state: 'ready', mode, issues: g.issues, nodes: g.nodes, edges: g.edges, counts, summary, title, svg, mermaid, outline, markdown: md, width: g.width, height: g.height };
}

const MOCK = {
  login: `Open the sign-in page
Type a valid email and password
Press Sign in
Did sign-in succeed?
No: Show the sign-in error
Check the welcome name is shown
Sign out`,
  checkout: `Add a product to the cart
Open the cart
Does the cart have items?
No: Show the empty cart message
Press Checkout
Pay with a test card
Was the payment accepted?
No: Show the card error
No: Keep the cart so the person can retry
Check the order confirmation appears`,
  titles: `Sign in > accepts a valid account
Sign in > rejects a wrong password
Sign in > locks after five tries
Search > finds a product by name
Search > shows a message when nothing matches
Checkout > Card > accepts a visa
Checkout > Card > rejects an expired card
Checkout > Coupon > applies a valid code
Checkout > Coupon > rejects an old code
Order history loads`,
};
export const EXAMPLES = [
  { name: 'Steps with a decision', text: MOCK.login },
  { name: 'Test titles', text: MOCK.titles },
  { name: 'Two decisions', text: MOCK.checkout },
];
