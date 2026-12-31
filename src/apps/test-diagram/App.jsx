import { META, EXAMPLES, draw } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const save = (name, type, text) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function TestDiagram() {
  const [s, setS] = useStored('testdiagram.draft', { text: EXAMPLES[0].text, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = draw(String(s.text ?? ''));
  const press = (which, text) => { copy(text); setLit(which); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; setS({ text: EXAMPLES[at].text, at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); document.getElementById('steps').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('steps').focus({ preventScroll: true }); };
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
          <div className="pane-h"><h2 id="in">The Steps or Titles</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="steps">Test steps or test titles</label>
              <p className="hint" id="steps-h">Steps: one on each line, in order. End a line with ? for a decision, and start a line with No: for the other branch. Titles: put &gt; between the levels, such as Checkout &gt; Card &gt; accepts a visa.</p>
              <textarea id="steps" rows={18} className="mono" aria-describedby="steps-h" placeholder={'Open the sign-in page\nPress Sign in\nDid sign-in succeed?\nNo: Show the sign-in error\nCheck the dashboard'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Diagram</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press('mm', r.mermaid)}>{lit === 'mm' ? 'Copied ✓' : 'Copy Mermaid'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => press('md', r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => save('tests-as-diagrams.svg', 'image/svg+xml', r.svg)}>Download .svg</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => save('tests-as-diagrams.md', 'text/markdown', r.markdown + '\n')}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="diagram-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="diagram-status">Type or paste at least one step or test title.</p>}
          {ready && (
            <div data-testid="diagram-result">
              <p className="verdictline" data-testid="diagram-verdict" data-mode={r.mode} role="status">
                <b>Read as {r.mode === 'titles' ? 'test titles' : 'test steps'}</b> · {r.summary}
              </p>
              <div className="diagram" data-testid="diagram" tabIndex={0} role="region" aria-label="Flow diagram, scrolls sideways when wide" dangerouslySetInnerHTML={{ __html: r.svg }} />
              <h3 className="outline-h">Written version</h3>
              <ul className="outline" data-testid="diagram-outline">
                {r.outline.map((o, i) => <li key={`${i}-${o.text}`} style={{ marginLeft: `${o.depth * 18}px` }}>{o.text}</li>)}
              </ul>
              <details className="mermaid">
                <summary>Mermaid text</summary>
                <pre className="proof" data-testid="diagram-mermaid" tabIndex={0}>{r.mermaid}</pre>
              </details>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
