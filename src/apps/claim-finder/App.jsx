import { META, EXAMPLES, LIMITS, splitPages, toText, find } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'repeated-claims.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function ClaimFinder() {
  const [s, setS] = useStored('claims.draft', { text: toText(EXAMPLES[0].pages), at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = find(splitPages(s.text));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((s.at ?? 0) + 1) % EXAMPLES.length; setS({ text: toText(EXAMPLES[at].pages), at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); document.getElementById('pages').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('pages').focus({ preventScroll: true }); };
  const ready = r.state === 'ready';
  const drifted = ready ? r.claims.filter((c) => c.drifted) : [];
  const same = ready ? r.claims.filter((c) => !c.drifted) : [];
  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <p className="sub">Find the claims your docs repeat, and the copies that drifted.</p>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Pages</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="pages">Docs pages</label>
              <p className="hint" id="pages-h">Paste two or more pages. Start each page with a line like === Page name ===.</p>
              <textarea id="pages" rows={16} className="mono" maxLength={LIMITS.pages * LIMITS.chars} placeholder={'=== Sign-in guide ===\nReset links stop working after 24 hours.\n\n=== Account FAQ ===\nReset links stop working.'} value={s.text} onChange={(e) => setS({ ...s, text: e.target.value })} aria-describedby="pages-h" />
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
          {r.issues?.length > 0 && <ul className="issues" data-testid="claim-issues" aria-live="polite">{r.issues.map((m) => <li key={m}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="claim-status">Paste two or more pages to compare them.</p>}
          {r.state === 'one-page' && <p className="hint" data-testid="claim-status">Add a second page. A claim can only repeat across pages.</p>}
          {ready && (
            <div data-testid="claim-result">
              <p className="verdictline" data-testid="claim-verdict" data-drift={drifted.length ? 'yes' : 'no'} role="status">
                {drifted.length ? <><b>{drifted.length} drifted</b> · </> : <><b>Nothing drifted</b> · </>}{same.length} repeated word for word · {r.counts.pages} pages, {r.counts.sentences} sentences
              </p>
              {r.claims.length === 0 && <p className="hint" data-testid="claim-none">No sentence is repeated across these pages.</p>}
              {drifted.length > 0 && (
                <section className="planarea" aria-label="Drifted copies" data-testid="claim-drifted">
                  <h3>Drifted Copies</h3>
                  <p className="hint">One page adds a condition that the claim elsewhere leaves out.</p>
                  <ul className="whys">
                    {drifted.map((c) => (
                      <li key={c.text} data-testid="claim-card">
                        <p><b>{c.text}</b> <em className="status need">Drifted</em></p>
                        <p className="hint">{c.pages.length ? `Said plainly on ${c.pages.join(', ')}.` : 'Only the longer copies exist.'}</p>
                        <details className="also" open>
                          <summary>{c.variants.length} {c.variants.length === 1 ? 'copy adds' : 'copies add'} a condition</summary>
                          <ul>{c.variants.map((v) => <li key={v.page + v.text} data-testid="claim-variant"><b>{v.page}</b> adds {`\u201C${v.added}\u201D`}: {v.text}</li>)}</ul>
                        </details>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {same.length > 0 && (
                <section className="planarea" aria-label="Repeated word for word" data-testid="claim-same">
                  <h3>Repeated Word for Word</h3>
                  <ul className="whys">
                    {same.map((c) => (
                      <li key={c.text} data-testid="claim-card">
                        <p>{c.text}</p>
                        <p className="hint">On {c.pages.join(', ')}.</p>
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
