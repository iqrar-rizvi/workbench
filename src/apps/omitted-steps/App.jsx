import { META, EXAMPLES, LIMITS, splitPages, toText, check } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'omitted-steps.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function OmittedSteps() {
  const [s, setS] = useStored('omitted.draft', { claims: EXAMPLES[0].claims, text: toText(EXAMPLES[0].pages), at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = check(splitPages(s.text), s.claims);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ claims: e.claims, text: toText(e.pages), at }); };
  const clear = () => { keep(s); setS({ ...s, claims: '', text: '' }); document.getElementById('claims').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('claims').focus({ preventScroll: true }); };
  const ready = r.state === 'ready';
  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <p className="sub">Find the pages that promise an outcome but leave out a step.</p>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Claims and the Pages</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="claims">Claims</label>
              <p className="hint" id="claims-h">Write When, then one Needs line for each step it takes. Start the next claim with another When.</p>
              <textarea id="claims" rows={6} className="mono" aria-describedby="claims-h" maxLength={LIMITS.claims * (LIMITS.steps + 1) * (LIMITS.phraseChars + 8)} placeholder={'When: a report can be scheduled\nNeeds: choose a recipient list\nNeeds: set the time zone'} value={String(s.claims ?? '')} onChange={(e) => setS({ ...s, claims: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="pages">Docs pages</label>
              <p className="hint" id="pages-h">Paste your pages. Start each page with a line like === Page name ===.</p>
              <textarea id="pages" rows={14} className="mono" aria-describedby="pages-h" maxLength={LIMITS.pages * LIMITS.chars} placeholder={'=== Reports guide ===\nA report can be scheduled to run every week.\nChoose a recipient list on the Schedule tab.'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Findings</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="omit-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'no-pages' && <p className="hint" data-testid="omit-status">Paste at least one page to check.</p>}
          {r.state === 'no-claims' && <p className="hint" data-testid="omit-status">Write at least one claim, with a When line and a Needs line.</p>}
          {ready && (
            <div data-testid="omit-result">
              <p className="verdictline" data-testid="omit-verdict" data-drift={r.counts.gaps ? 'yes' : 'no'} role="status">
                {r.counts.gaps ? <><b>{r.counts.gaps} {r.counts.gaps === 1 ? 'step' : 'steps'} left out</b> on {r.counts.gapPages} {r.counts.gapPages === 1 ? 'page' : 'pages'}</> : <><b>No step left out</b></>} · {r.counts.making} {r.counts.making === 1 ? 'page makes' : 'pages make'} a claim · {r.counts.pages} pages, {r.counts.claims} {r.counts.claims === 1 ? 'claim' : 'claims'}
              </p>
              {r.claims.map((c, ci) => (
                <section className="planarea" key={`${ci}-${c.when}`} aria-label={`When ${c.when}`} data-testid="omit-claim">
                  <h3>When {c.when}</h3>
                  <p className="hint">Needs: {c.steps.join('; ')}.</p>
                  {c.pages.length === 0 && <p className="hint" data-testid="omit-unmade">No page makes this claim.</p>}
                  <ul className="whys">
                    {c.pages.map((p) => (
                      <li key={p.page} data-testid="omit-page">
                        <p><b>{p.page}</b> {p.missing ? <em className="status need">{p.missing} {p.missing === 1 ? 'step' : 'steps'} left out</em> : <em className="status skip">Complete</em>}</p>
                        <ul className="stepmarks">
                          {p.steps.map((st, si) => (
                            <li key={`${si}-${st.step}`} data-testid="omit-step" data-state={st.state}>
                              <span className="mark" aria-hidden="true">{st.state === 'missing' ? '\u2717' : '\u2713'}</span>
                              <span><b>{st.state === 'missing' ? 'Missing' : st.state === 'link' ? `Covered by a link to ${st.via}` : 'Covered'}:</b> {st.step}</span>
                            </li>
                          ))}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
