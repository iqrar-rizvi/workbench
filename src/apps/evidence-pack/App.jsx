import { META, EXAMPLES, LIMITS, check, toPack } from './logic.mjs';
import { buildPdf, ROWS_PER_SUMMARY } from './pdf.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const save = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// A picture file becomes a JPEG on a white background (a PNG may have see-through parts), no wider than 1600 pixels.
async function toJpeg(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 1600 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height };
}

// (the class skip is the skip-to-content link, so a passing test uses pass)
const TAG = { Passed: 'pass', Failed: 'need', Flaky: 'need', Skipped: 'mute' };

export default function EvidencePack() {
  const [s, setS] = useStored('evidence.draft', { text: EXAMPLES[0].text, at: 0 });
  const [files, setFiles] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = check(s.text, files.map((f) => f.name));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; setS({ text: EXAMPLES[at].text, at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); setFiles([]); document.getElementById('results').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('results').focus({ preventScroll: true }); };
  const loadResults = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > LIMITS.bytes) { setNote(`${f.name} is larger than ${LIMITS.bytes / 1_000_000} MB, which is more than a test result should be.`); return; }
    keep(s); setNote(`Loaded ${f.name}.`); setS({ ...s, text: await f.text() });
  };
  const addShots = (e) => {
    const list = [...(e.target.files ?? [])].filter((f) => /^image\//.test(f.type));
    e.target.value = '';
    setFiles((old) => [...old, ...list].slice(0, 60));
  };
  const makePdf = async () => {
    setBusy(true); setNote('');
    const images = {};
    let bad = '';
    for (const fi of Object.values(r.shots.byTest)) {
      try { images[fi] = await toJpeg(files[fi]); } catch { bad = files[fi].name; break; }
    }
    if (bad) { setNote(`${bad} could not be read as a picture, so the PDF was not built. Remove it and try again.`); setBusy(false); return; }
    try {
      save(new Blob([buildPdf(toPack(r, images))], { type: 'application/pdf' }), 'test-evidence-pack.pdf');
      setNote(`Saved test-evidence-pack.pdf with ${r.counts.tests + Math.max(1, Math.ceil(r.counts.tests / ROWS_PER_SUMMARY))} pages.`);
    } catch { setNote('The PDF could not be built from these results.'); }
    setBusy(false);
  };
  const ready = r.state === 'ready';
  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Results and the Screenshots</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="results">Test results</label>
              <p className="hint" id="results-h">Paste Playwright JSON, JUnit XML, or lines like Passed | Test name | proof. A line that starts with spaces adds to the proof above it.</p>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load Result File<input type="file" accept=".json,.xml,.txt,application/json,text/xml,text/plain" data-testid="file-results" onChange={loadResults} /></label>
              </div>
              <textarea id="results" rows={16} className="mono" aria-describedby="results-h" placeholder={'Passed | Sign in with a valid account | status 200 in 120 ms\nFailed | Reset a password | expected 410, got 200'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="shots-btn">Screenshots</label>
              <p className="hint" id="shots-h">Optional. A picture goes on the page of the test whose name its file name contains, such as sign-in-with-a-valid-account.png.</p>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Add Screenshots<input id="shots-btn" type="file" multiple accept="image/png,image/jpeg,image/webp" aria-describedby="shots-h" data-testid="file-shots" onChange={addShots} /></label>
                {files.length > 0 && <button type="button" className="btn quiet small" onClick={() => setFiles([])}>Remove All Screenshots</button>}
              </div>
              {files.length > 0 && <ul className="hint" data-testid="shot-list">{files.map((f, i) => <li key={`${i}-${f.name}`}>{f.name}</li>)}</ul>}
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Pack</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Build and copy">
            <button type="button" className="btn dark small copybtn" disabled={!ready || busy} onClick={makePdf}>{busy ? 'Building…' : 'Download PDF'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <p className="copynote" data-testid="copy-note">The PDF is built on this device. Nothing is sent anywhere.</p>
          </div>
          <p className="sr-only" role="status" data-testid="pack-note">{note}</p>
          {note && <p className="hint" aria-hidden="true">{note}</p>}
          {r.issues?.length > 0 && <ul className="issues" data-testid="pack-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="pack-status">Paste or load test results to build a pack.</p>}
          {ready && (
            <div data-testid="pack-result">
              <p className="verdictline" data-testid="pack-verdict" data-failed={r.counts.failed ? 'yes' : 'no'} role="status">
                <b>{r.counts.tests} {r.counts.tests === 1 ? 'test' : 'tests'}</b> · {r.counts.passed} passed · {r.counts.failed} failed · {r.counts.flaky} flaky · {r.counts.skipped} skipped · read as {r.kind}
              </p>
              {r.tests.map((t, i) => (
                <section className="planarea" key={`${i}-${t.name}`} aria-label={t.name} data-testid="pack-page" data-status={t.status.toLowerCase()}>
                  <h3>{i + 1}. {t.name} <em className={`status ${TAG[t.status]}`}>{t.status}</em></h3>
                  <pre className="proof" tabIndex={0} aria-label={`Proof for ${t.name}`}>{t.proof || 'No proof text was given.'}</pre>
                  {r.shots.byTest[i] !== undefined && <p className="hint" data-testid="pack-shot">Screenshot: {files[r.shots.byTest[i]].name}</p>}
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
