import { META, EXAMPLES, STARTER_AREAS, LIMITS, plan } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = `test-plan-${(r.version || 'release').replace(/[^a-z0-9.]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'release'}.md`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function TestPlan() {
  const [s, setS] = useStored('plan.draft', { notes: EXAMPLES[0].notes, areas: STARTER_AREAS, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [done, setDone] = useState({});
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  // A saved draft that was edited by hand can hold anything; keep only rows that are objects.
  // A missing or repeated id is replaced, so editing or removing one row never touches another.
  const taken = new Set();
  const rows = (Array.isArray(s.areas) ? s.areas : []).filter((a) => a && typeof a === 'object').map((a, i) => {
    let id = String(a.id ?? '');
    if (!id || taken.has(id)) id = `r${i}`;
    taken.add(id);
    return { ...a, id, name: String(a.name ?? ''), words: String(a.words ?? '') };
  });
  const r = plan(s.notes, rows);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const setArea = (id, patch) => setS({ ...s, areas: rows.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const removeArea = (id) => { keep({ s, done }); setS({ ...s, areas: rows.filter((a) => a.id !== id) }); };
  const addArea = () => {
    const next = 1 + rows.reduce((m, a) => Math.max(m, Number(String(a.id).replace(/\D/g, '')) || 0), 0);
    setS({ ...s, areas: [...rows, { id: `a${next}`, name: '', words: '' }] });
    setTimeout(() => document.getElementById(`name-a${next}`)?.focus(), 0);
  };
  const resetAreas = () => { keep({ s, done }); setS({ ...s, areas: STARTER_AREAS }); };
  const another = () => { keep({ s, done }); const at = ((s.at ?? 0) + 1) % EXAMPLES.length; setS({ ...s, notes: EXAMPLES[at].notes, at }); setDone({}); };
  const clear = () => { keep({ s, done }); setS({ ...s, notes: '' }); setDone({}); document.getElementById('notes').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value.s); setDone(undo.value.done); drop(); document.getElementById('notes').focus({ preventScroll: true }); };
  const tick = (id) => setDone({ ...done, [id]: !done[id] });
  const ready = r.state === 'ready';
  const finished = ready ? [...r.areas.flatMap((a) => [a.smoke.id, ...a.changes.flatMap((c) => c.checks.map((k) => k.id))]), ...r.unmatched.map((u) => u.id)].filter((id) => done[id]).length : 0;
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
          <div className="pane-h"><h2 id="in">The Release Notes</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="notes">Release notes</label>
              <p className="hint" id="notes-h">One change per line. Bullets, numbers, and a heading such as Added, Changed, Fixed, or Removed are understood.</p>
              <textarea id="notes" rows={10} placeholder="For example: Invoices can now be exported as PDF from the billing page." value={s.notes} onChange={(e) => setS({ ...s, notes: e.target.value })} aria-describedby="notes-h" />
            </div>
            <fieldset className="field who areas" data-testid="areas">
              <legend>Areas to test</legend>
              <p className="hint" id="areas-h">A change is matched to an area when it contains one of the area&rsquo;s keywords (the start of a word). Separate keywords with commas.</p>
              <ul className="arearows" aria-describedby="areas-h">
                {rows.map((a) => (
                  <li key={a.id} data-testid="area-row">
                    <input id={`name-${a.id}`} type="text" value={a.name} maxLength={LIMITS.nameChars} placeholder="Area" aria-label="Area name" onChange={(e) => setArea(a.id, { name: e.target.value })} />
                    <input type="text" value={a.words} placeholder="keywords, like, these" aria-label={`Keywords for ${a.name || 'this area'}`} onChange={(e) => setArea(a.id, { words: e.target.value })} />
                    <button type="button" className="btn quiet small" onClick={() => removeArea(a.id)} aria-label={`Remove ${a.name || 'this area'}`}>Remove</button>
                  </li>
                ))}
              </ul>
              <div className="arearow-actions">
                <button type="button" className="btn ghost small" onClick={addArea} disabled={rows.length >= LIMITS.areas}>Add Area</button>
                <button type="button" className="btn quiet small" onClick={resetAreas}>Reset Areas</button>
              </div>
            </fieldset>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Test Plan</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues.length > 0 && <ul className="issues" data-testid="plan-issues">{r.issues.map((m) => <li key={m} role="status">{m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="plan-status">Paste release notes to see what to test.</p>}
          {r.state === 'no-areas' && <p className="hint" data-testid="plan-status">Add at least one area, with a name, to build the plan.</p>}
          {ready && (
            <div data-testid="plan-result">
              <p className="hint" data-testid="plan-status">{r.version ? `${r.version}: ` : ''}{r.counts.lines} {r.counts.lines === 1 ? 'change' : 'changes'} · {r.counts.areas} {r.counts.areas === 1 ? 'area' : 'areas'} · {r.counts.checks} checks{r.counts.person ? ` · ${r.counts.person} to read` : ''}</p>
              <p className="hint progress" role="status" data-testid="plan-progress">{finished} of {r.counts.todo} done</p>
              <p className="hint" data-testid="plan-ticks-note">Ticks belong to this plan: changing the notes or the areas starts the list again.</p>
              {r.areas.map((a) => (
                <section key={a.name} className="planarea" aria-label={`${a.name} checks`} data-testid="plan-area">
                  <h3>{a.name}</h3>
                  <ul className="tri">
                    <li data-testid="plan-check">
                      <input type="checkbox" checked={Boolean(done[a.smoke.id])} onChange={() => tick(a.smoke.id)} aria-label={`${a.name} smoke check: mark as done`} />
                      <span><b>Smoke <em className="status need">Always</em></b><span className="why">{a.smoke.why}</span><span className="do"><strong>Do:</strong> {a.smoke.text}</span></span>
                    </li>
                  </ul>
                  {a.changes.map((c) => (
                    <div key={c.id} className="chg" data-testid="plan-change" data-kind={c.kind}>
                      <p className="chg-h"><em className="status need">{c.label}</em> {c.line} <span className="matched" data-testid="plan-matched">matched: &ldquo;{c.matched}&rdquo;</span></p>
                      <ul className="tri">
                        {c.checks.map((k) => (
                          <li key={k.id} data-testid="plan-check">
                            <input type="checkbox" checked={Boolean(done[k.id])} onChange={() => tick(k.id)} aria-label={`${c.label}: ${k.text} Mark as done`} />
                            <span><span className="why">{k.why}</span><span className="do"><strong>Do:</strong> {k.text}</span></span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
              {r.unmatched.length > 0 && (
                <section className="planarea person" aria-label="Needs a person" data-testid="plan-person">
                  <h3>Needs a Person</h3>
                  <p className="hint">No area matched these lines. Read each one, then add a keyword to an area or test it by hand.</p>
                  <ul className="tri">
                    {r.unmatched.map((u) => (
                      <li key={u.id} data-testid="plan-unmatched">
                        <input type="checkbox" checked={Boolean(done[u.id])} onChange={() => tick(u.id)} aria-label={`${u.line}: mark as read`} />
                        <span><b><em className="status skip">{u.label}</em> {u.line}</b></span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
