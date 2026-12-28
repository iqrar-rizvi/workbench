import { META, EXAMPLES, LIMITS, measure } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'ai-delivery-metrics.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function DeliveryMetrics() {
  const [s, setS] = useStored('delivery.draft', { table: EXAMPLES[0].table, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = measure(s.table);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; setS({ table: EXAMPLES[at].table, at }); };
  const clear = () => { keep(s); setS({ ...s, table: '' }); document.getElementById('table').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('table').focus({ preventScroll: true }); };
  const ready = r.state === 'ready';
  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <p className="sub">Four plain numbers for changes with and without AI help.</p>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Changes</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="table">Changes table</label>
              <p className="hint" id="table-h">One row for each finished change, with a header row. Needed: AI-assisted (yes or no) and days to merge. Optional: review rounds, lines changed, fixed within 7 days (yes or no). Commas or tabs.</p>
              <textarea id="table" rows={16} className="mono" aria-describedby="table-h" placeholder={'Change,AI-assisted,Days to merge,Review rounds,Lines changed,Fixed within 7 days\nC-100,yes,4,3,220,no'} value={String(s.table ?? '')} onChange={(e) => setS({ ...s, table: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Numbers</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="dm-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="dm-status">Paste a table of changes to see the numbers.</p>}
          {r.state === 'no-columns' && <p className="hint" data-testid="dm-status">Check the header row.</p>}
          {r.state === 'no-rows' && <p className="hint" data-testid="dm-status">No row could be read.</p>}
          {ready && (
            <div data-testid="dm-result">
              <p className="verdictline" data-testid="dm-verdict" data-drift={r.comparable ? 'no' : 'yes'} role="status">
                <b>{r.counts.ai} AI-assisted</b> · {r.counts.other} not AI-assisted · {r.comparable ? 'compared' : 'not compared'}
              </p>
              <table className="dmtable" data-testid="dm-table">
                <caption className="sr-only">Delivery numbers for AI-assisted and other changes</caption>
                <thead><tr><th scope="col">Number</th><th scope="col">AI-assisted</th><th scope="col">Not AI-assisted</th><th scope="col">Compared</th></tr></thead>
                <tbody>
                  {r.metrics.map((m) => (
                    <tr key={m.key} data-testid="dm-row">
                      <th scope="row">{m.label}</th>
                      <td>{m.aiText}</td>
                      <td>{m.otherText}</td>
                      <td>{m.word || 'Not compared'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint" data-testid="dm-note">These numbers describe the changes pasted here. They do not show why the groups differ.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
