import { META, EXAMPLES, MODES, compare, pct, pText } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'sort-option-comparison.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const TAG = { real: ['Bigger than noise', 'pass'], noise: ['Could be noise', 'need'], little: ['Too little data', 'need'] };

export default function SortComparison() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('sortcompare.draft', { text: first.text, mode: first.mode, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const mode = s.mode === 'ratings' ? 'ratings' : 'clicks';
  const r = compare(String(s.text ?? ''), mode);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ text: e.text, mode: e.mode, at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); document.getElementById('numbers').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('numbers').focus({ preventScroll: true }); };
  const ready = r.state === 'ready';
  const show = (g) => (mode === 'ratings' ? g.value.toFixed(2) : pct(g.value));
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
          <div className="pane-h"><h2 id="in">The Two Sort Orders</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="mode">What you measured</label>
              <select id="mode" value={mode} onChange={(e) => setS({ ...s, mode: e.target.value })}>
                {MODES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="numbers">The numbers</label>
              <p className="hint" id="numbers-h">{mode === 'ratings' ? 'One rating on each line: sort order | rating, such as Top rated first | 4. Use two sort orders shown the same items.' : 'One line for each sort order: sort order | shown | clicked, such as Newest first | 2400 | 312. Lines for the same order are added up. Use two orders shown the same items to similar people at the same time.'}</p>
              <textarea id="numbers" rows={14} className="mono" aria-describedby="numbers-h" placeholder={mode === 'ratings' ? 'A to Z | 4\nTop rated first | 5' : 'Newest first | 2400 | 312\nMost relevant first | 2400 | 384'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Comparison</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="sort-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="sort-status">Paste the numbers for two sort orders to compare them.</p>}
          {ready && (
            <div data-testid="sort-result">
              <p className="verdictline" data-testid="sort-verdict" data-verdict={r.verdict} role="status">
                <b>{TAG[r.verdict][0]}</b> · {r.answer}
              </p>
              <table className="shardtable" data-testid="sort-table">
                <caption className="sr-only">The two sort orders</caption>
                <thead><tr><th scope="col">Sort order</th><th scope="col">{mode === 'ratings' ? 'Ratings' : 'Shown'}</th>{mode === 'clicks' && <th scope="col">Clicked</th>}<th scope="col">{mode === 'ratings' ? 'Average' : 'Click rate'}</th></tr></thead>
                <tbody>
                  {[r.a, r.b].map((g, i) => (
                    <tr key={i} data-testid="sort-row"><th scope="row">{g.name}</th><td>{g.n.toLocaleString('en-US')}</td>{mode === 'clicks' && <td>{g.clicked.toLocaleString('en-US')}</td>}<td>{show(g)}</td></tr>
                  ))}
                </tbody>
              </table>
              <p data-testid="sort-gap"><b>Gap:</b> {r.gap}.</p>
              <p data-testid="sort-p"><b>Chance of a gap this big if the two orders were equal:</b> {pText(r.p)}. Under 0.050 counts as bigger than noise.</p>
              {r.more && <p className="hint" data-testid="sort-more">{r.more}</p>}
              <details className="mermaid">
                <summary>How to read this</summary>
                <p>Two groups never give exactly the same numbers, even when nothing differs, so a small gap proves nothing. The chance figure asks: if the two orders were really equal, how often would luck alone make a gap this big? A small chance means luck is an unlikely explanation. The 95% range is where the true gap probably sits: if it includes zero, the two orders could be equal.</p>
              </details>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
