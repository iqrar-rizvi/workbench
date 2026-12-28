import { META, AUDIENCES, EXAMPLES, triage } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

export default function Triage() {
  const [s, setS] = useStored('triage.draft', { ...EXAMPLES[0], at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [peek, setPeek] = useState(false);
  const [done, setDone] = useState({});
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const press = (which, text) => { copy(text); setLit(which); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const r = triage(s.summary, s.audiences);
  const toggle = (id) => setS({ ...s, audiences: s.audiences.includes(id) ? s.audiences.filter((x) => x !== id) : [...s.audiences, id] });
  const another = () => { keep({ s, done }); const at = ((s.at ?? 0) + 1) % EXAMPLES.length; setS({ ...EXAMPLES[at], at }); setDone({}); };
  const clear = () => { keep({ s, done }); setS({ summary: '', audiences: [], at: s.at ?? 0 }); setDone({}); document.getElementById('summary').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value.s); setDone(undo.value.done); drop(); document.getElementById('summary').focus({ preventScroll: true }); };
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
          <div className="pane-h"><h2 id="in">The Release</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="summary">Release summary</label>
              <p className="hint" id="summary-h">One or two plain sentences: what changed and for whom.</p>
              <textarea id="summary" rows={5} placeholder="For example: Invoices can now be exported as PDF from the billing page." value={s.summary} onChange={(e) => setS({ ...s, summary: e.target.value })} aria-describedby="summary-h" />
            </div>
            <fieldset className="field who">
              <legend>Who is affected</legend>
              <div className="pills">
              {AUDIENCES.map((a) => (
                <label key={a.id} className="pill-toggle"><input type="checkbox" checked={s.audiences.includes(a.id)} onChange={() => toggle(a.id)} /><span>{a.label}</span></label>
              ))}
            </div>
            </fieldset>
            {r.kind && <p className="detected" data-testid="triage-kind">Change type: <b>{r.kind.label}</b></p>}
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Checklist</h2>
            {r.state === 'ready' && <span className="progress-pill" role="status" data-testid="triage-progress">{r.todo.filter((i) => done[i.id]).length} of {r.todo.length} done</span>}
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy">
            <button type="button" className="btn dark small copybtn" disabled={r.state !== 'ready'} onClick={() => press('md', r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            {r.state === 'ready' && <button type="button" className="btn ghost small copybtn" onClick={() => press('gem', r.prompt)}>{lit === 'gem' ? 'Copied ✓' : 'Copy Prompt'}</button>}
            <p className="copynote" data-testid="copy-note">Only copies text. Nothing is sent anywhere.</p>
          </div>
          {r.state === 'ready' && (
            <details className="promptview" data-testid="prompt-preview" open={peek} onToggle={(e) => setPeek(e.currentTarget.open)}>
              <summary>Preview prompt</summary>
              <p className="hint">This is exactly what Copy Prompt copies. Paste it into an AI tool yourself; this page sends nothing.</p>
              <pre tabIndex={0} role="region" aria-label="Prompt text">{r.prompt}</pre>
            </details>
          )}
          {r.state === 'empty' && <p className="hint" data-testid="triage-status">Write a release summary to see what it needs.</p>}
          {r.state === 'no-audience' && <p className="hint" data-testid="triage-status">Select at least one affected group to build your checklist.</p>}
          {r.state === 'ready' && (
            <div data-testid="triage-result">
              <p className="hint" data-testid="triage-status">{r.kind.label} · Affects {r.picked.join(', ')}</p>
              <ul className="tri">
                {r.todo.map((i) => (
                  <li key={i.id} data-needed="true" data-testid={`triage-${i.id}`}>
                    <input type="checkbox" checked={Boolean(done[i.id])} onChange={() => setDone({ ...done, [i.id]: !done[i.id] })} aria-label={`${i.title}: mark as done`} />
                    <span>
                      <b>{i.title} <em className="status need">Needed</em></b>
                      <span className="why">{i.reason}</span>
                      <span className="do"><strong>Do:</strong> {i.start}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {r.todo.length < r.items.length && (
                <>
                  <h3 className="skip-h">Skipped for This Change</h3>
                  <ul className="skipped">
                    {r.items.filter((i) => !i.needed).map((i) => (
                      <li key={i.id} data-needed="false" data-testid={`triage-${i.id}`}><span className="dash" aria-hidden="true">—</span><span><b>{i.title} <em className="status skip">Skipped</em></b> <span className="why">{i.reason}</span></span></li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
