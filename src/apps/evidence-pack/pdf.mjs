// A small PDF writer, just enough for an evidence pack: Letter pages, four built-in fonts, filled boxes, and JPEG pictures.
// No library and no network. The same input always gives the same bytes (there is no date inside the file).

const W = 612, H = 792, M = 54;
export const PAGE = { width: W, height: H, margin: M };
// Courier is a fixed-width font (0.6 of the size for every character), so lines can be wrapped exactly with no width tables.
const CH = 0.6;
const COLORS = {
  Passed: [0.07, 0.45, 0.25], Failed: [0.7, 0.15, 0.15], Flaky: [0.55, 0.33, 0], Skipped: [0.33, 0.36, 0.4],
};
export const NAME_WIDTH = Math.floor((W - 2 * M) / (14 * CH)) - 1;   // Courier Bold 14
export const PROOF_WIDTH = Math.floor((W - 2 * M - 16) / (9 * CH));   // Courier 9, inside a padded box
export const MAX_PROOF_LINES = 24;
export const ROWS_PER_SUMMARY = 36;

const SAME = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u2026': '...', '\u00b7': '.', '\u2713': 'ok', '\u2717': 'x', '\u00a0': ' ', '\t': '    ' };
// Built-in PDF fonts hold Latin-1 only. Anything else becomes a question mark, said out loud on the page by the caller.
export function latin1(s) {
  let out = '';
  for (const ch of String(s ?? '')) {
    if (SAME[ch] !== undefined) { out += SAME[ch]; continue; }
    const c = ch.codePointAt(0);
    out += c === 10 || c === 13 || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) ? ch : '?';
  }
  return out;
}
const esc = (s) => latin1(s).replace(/[\\()]/g, (m) => `\\${m}`);
const num = (n) => String(Math.round(n * 100) / 100);

// Cut a long text into lines of at most `width` characters, at spaces where it can, and keep the text's own line breaks.
export function wrap(text, width) {
  const out = [];
  for (const para of latin1(text).replaceAll('\r\n', '\n').split('\n')) {
    let line = para.replace(/\s+$/, '');
    if (!line) { out.push(''); continue; }
    while (line.length > width) {
      let at = line.lastIndexOf(' ', width);
      if (at <= 0) at = width;
      out.push(line.slice(0, at).replace(/\s+$/, ''));
      line = line.slice(at).replace(/^\s+/, '');
    }
    out.push(line);
  }
  return out;
}

class Page {
  constructor() { this.ops = []; this.image = null; }
  text(font, size, x, y, s, color = [0.1, 0.1, 0.1]) { this.ops.push(`${color.map(num).join(' ')} rg BT /${font} ${size} Tf ${num(x)} ${num(y)} Td (${esc(s)}) Tj ET`); }
  rect(x, y, w, h, color) { this.ops.push(`${color.map(num).join(' ')} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`); }
  picture(img, x, y, w, h) { this.image = img; this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${num(y)} cm /Im1 Do Q`); }
}

// The text is already Latin-1 (every part that holds words went through latin1), so each character is one byte.
const bytes = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);

function footer(page, n, total, title) {
  page.rect(M, 44, W - 2 * M, 0.5, [0.7, 0.7, 0.7]);
  page.text('F1', 8, M, 32, title, [0.35, 0.35, 0.35]);
  page.text('F1', 8, W - M - 52, 32, `Page ${n} of ${total}`, [0.35, 0.35, 0.35]);
}

// One summary page for each 36 tests: the totals, then a row for each test with its page number.
function summaryPages(pack, firstTestPage) {
  const pages = [];
  const { tests, counts } = pack;
  const chunks = Math.max(1, Math.ceil(tests.length / ROWS_PER_SUMMARY));
  for (let c = 0; c < chunks; c++) {
    const p = new Page();
    let y = H - M - 14;
    if (c === 0) {
      p.text('F2', 20, M, y, pack.title);
      y -= 24;
      p.text('F1', 11, M, y, `${counts.tests} ${counts.tests === 1 ? 'test' : 'tests'}: ${counts.passed} passed, ${counts.failed} failed, ${counts.flaky} flaky, ${counts.skipped} skipped.`);
      y -= 15;
      p.text('F1', 9, M, y, pack.note, [0.35, 0.35, 0.35]);
      y -= 26;
    } else {
      p.text('F2', 12, M, y, `${pack.title} (continued)`);
      y -= 26;
    }
    p.text('F2', 9, M, y, 'Page');
    p.text('F2', 9, M + 40, y, 'Status');
    p.text('F2', 9, M + 100, y, 'Test');
    y -= 6;
    p.rect(M, y, W - 2 * M, 0.5, [0.6, 0.6, 0.6]);
    y -= 14;
    tests.slice(c * ROWS_PER_SUMMARY, (c + 1) * ROWS_PER_SUMMARY).forEach((t, i) => {
      const idx = c * ROWS_PER_SUMMARY + i;
      p.text('F3', 9, M, y, String(firstTestPage + idx));
      p.text('F4', 9, M + 40, y, t.status.toUpperCase(), COLORS[t.status]);
      const w = wrap(t.name, 66);
      p.text('F3', 9, M + 100, y, w.length > 1 ? `${w[0]}...` : w[0]);
      y -= 15;
    });
    pages.push(p);
  }
  return pages;
}

function testPage(t, i, n) {
  const p = new Page();
  let y = H - M - 10;
  p.text('F1', 10, M, y, `Test ${i + 1} of ${n}`, [0.35, 0.35, 0.35]);
  y -= 26;
  const nameLines = wrap(t.name, NAME_WIDTH).slice(0, 3);
  for (const l of nameLines) { p.text('F4', 14, M, y, l); y -= 18; }
  if (t.source) { p.text('F1', 9, M, y, `From: ${wrap(t.source, 110)[0]}`, [0.35, 0.35, 0.35]); y -= 14; }
  y -= 8;
  // The status is a word on a dark box, so it is clear in black and white too.
  const label = t.status.toUpperCase();
  const bw = 20 + label.length * 7;
  p.rect(M, y - 6, bw, 22, COLORS[t.status]);
  p.text('F2', 11, M + 10, y, label, [1, 1, 1]);
  y -= 34;
  p.text('F2', 10, M, y, 'Proof');
  y -= 8;
  let lines = wrap(t.proof || 'No proof text was given.', PROOF_WIDTH);
  let cutNote = '';
  if (lines.length > MAX_PROOF_LINES) { cutNote = `(${lines.length - MAX_PROOF_LINES} more lines not shown)`; lines = lines.slice(0, MAX_PROOF_LINES); }
  const boxH = lines.length * 12 + 12 + (cutNote ? 12 : 0);
  p.rect(M, y - boxH, W - 2 * M, boxH, [0.95, 0.95, 0.95]);
  let ty = y - 14;
  for (const l of lines) { p.text('F3', 9, M + 8, ty, l); ty -= 12; }
  if (cutNote) p.text('F1', 8, M + 8, ty, cutNote, [0.35, 0.35, 0.35]);
  y -= boxH + 18;
  if (t.image) {
    const availH = y - 62;
    const availW = W - 2 * M;
    p.text('F2', 10, M, y, 'Screenshot');
    const s = Math.min(availW / t.image.width, (availH - 14) / t.image.height, 1.5);
    const w = t.image.width * s, h = t.image.height * s;
    p.picture(t.image, M, y - 8 - h, w, h);
  }
  return p;
}

/** Build the PDF. pack = { title, note, counts, tests: [{ name, status, proof, source, image?: { jpeg: Uint8Array, width, height } }] }. */
export function buildPdf(pack) {
  const n = pack.tests.length;
  const sums = summaryPages(pack, 0);
  const firstTestPage = sums.length + 1;
  const sum2 = summaryPages(pack, firstTestPage);
  const pages = [...sum2, ...pack.tests.map((t, i) => testPage(t, i, n))];
  pages.forEach((p, i) => footer(p, i + 1, pages.length, pack.title));

  // Object numbers: 1 catalog, 2 pages, 3 to 6 fonts, then a content stream, a page and maybe a picture for each page.
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(null); // pages, filled in below
  for (const f of ['Helvetica', 'Helvetica-Bold', 'Courier', 'Courier-Bold']) add(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`);
  const kids = [];
  for (const p of pages) {
    const content = bytes(p.ops.join('\n'));
    const cid = add({ dict: `<< /Length ${content.length} >>`, data: content });
    let xo = '';
    if (p.image) {
      const iid = add({ dict: `<< /Type /XObject /Subtype /Image /Width ${p.image.width} /Height ${p.image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.image.jpeg.length} >>`, data: p.image.jpeg });
      xo = ` /XObject << /Im1 ${iid} 0 R >>`;
    }
    const pid = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${cid} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>${xo} >> >>`);
    kids.push(`${pid} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  const info = add(`<< /Title (${esc(pack.title)}) /Producer (Workbench Test Evidence Pack) >>`);

  const parts = [];
  let len = 0;
  const push = (u8) => { parts.push(u8); len += u8.length; };
  push(bytes('%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n'));
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(len);
    push(bytes(`${i + 1} 0 obj\n`));
    if (typeof o === 'string') push(bytes(o));
    else { push(bytes(`${o.dict}\nstream\n`)); push(o.data); push(bytes('\nendstream')); }
    push(bytes('\nendobj\n'));
  });
  const xref = len;
  push(bytes(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
