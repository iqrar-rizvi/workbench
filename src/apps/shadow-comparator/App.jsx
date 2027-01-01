import { META, EXAMPLES, LIMITS, DEFAULT_TOLERANCE, compare, ratePercent } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'shadow-mode-comparison.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function ShadowComparator() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('shadow.draft', { old: first.old, next: first.next, tol: DEFAULT_TOLERANCE, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [note, setNote] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = compare(String(s.old ?? ''), String(s.next ?? ''), String(s.tol ?? ''));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setNote(''); setS({ ...s, old: e.old, next: e.next, at }); };
  const clear = () => { keep(s); setNote(''); setS({ ...s, old: '', next: '' }); document.getElementById('old').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('old').focus({ preventScroll: true }); };
  const load = (key, label) => async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > LIMITS.bytes) { setNote(`${f.name} is larger than ${LIMITS.bytes / 1_000_000} MB, which is more than a result list should be.`); return; }
    const text = await f.text();
    keep(s); setNote(`Loaded ${f.name} as the ${label} results.`); setS((cur) => ({ ...cur, [key]: text }));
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
          <div className="pane-h"><h2 id="in">The Two Result Lists</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="old">Old version results</label>
              <p className="hint" id="old-h">One request on each line: request id | result, such as Q-1001 | 12.50.</p>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load Old Results<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" data-testid="file-old" onChange={load('old', 'old version')} /></label>
              </div>
              <textarea id="old" rows={9} className="mono" aria-describedby="old-h" placeholder={'Q-1001 | 12.50\nQ-1002 | approved'} value={String(s.old ?? '')} onChange={(e) => setS({ ...s, old: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="next">New version results</label>
              <p className="hint" id="next-h">The same requests, answered by the new version. The order of the lines does not matter.</p>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load New Results<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" data-testid="file-new" onChange={load('next', 'new version')} /></label>
              </div>
              <textarea id="next" rows={9} className="mono" aria-describedby="next-h" placeholder={'Q-1001 | 12.50\nQ-1002 | declined'} value={String(s.next ?? '')} onChange={(e) => setS({ ...s, next: e.target.value })} />
              {note && <p className="hint" role="status" data-testid="shadow-note">{note}</p>}
            </div>
            <div className="field">
              <label htmlFor="tol">Number tolerance (percent)</label>
              <p className="hint" id="tol-h">Two numbers that differ by no more than this percent of the old one count as matching. Leave it at 0 to report every difference.</p>
              <input id="tol" type="text" inputMode="decimal" aria-describedby="tol-h" value={String(s.tol ?? '')} onChange={(e) => setS({ ...s, tol: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Differences</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="shadow-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="shadow-status">Paste the results of both versions to compare them.</p>}
          {ready && (
            <div data-testid="shadow-result">
              <p className="verdictline" data-testid="shadow-verdict" data-clean={r.groups.length ? 'no' : 'yes'} role="status">
                <b>{r.counts.same} of {r.counts.compared} {r.counts.compared === 1 ? 'request matches' : 'requests match'} ({ratePercent(r.counts.rate)})</b> · {r.counts.different} differ · {r.counts.missing} missing from the new version · {r.counts.extra} only in the new version
              </p>
              {r.groups.length === 0 && <p className="hint" data-testid="shadow-none">No differences: the two versions agree on every request.</p>}
              {r.groups.map((g) => (
                <section className="planarea" key={g.id} aria-label={g.label} data-testid="shadow-group" data-id={g.id}>
                  <h3>{g.label} <em className="status need">{g.count}</em></h3>
                  <p className="hint">{g.what}.</p>
                  {g.patterns.length > 0 && <ul className="shardtests" data-testid="shadow-patterns" aria-label="Most common changes">{g.patterns.map((p) => <li key={p.text}><span>{p.text}</span><b>{p.count} times</b></li>)}</ul>}
                  <ul className="stepmarks">
                    {g.items.map((it, i) => (
                      <li key={`${it.id}-${i}`} data-testid="shadow-row">
                        <span className="mark" aria-hidden="true">{'\u2260'}</span>
                        <span><b>{it.id}:</b> {g.id === 'missing' ? `the old version gave ${it.old}` : g.id === 'extra' ? `the new version gave ${it.next}` : `${it.old} \u2192 ${it.next}${it.note ? ` ${it.note}` : ''}`}</span>
                      </li>
                    ))}
                  </ul>
                  {g.hidden > 0 && <p className="hint" data-testid="shadow-more">{g.hidden} more {g.hidden === 1 ? 'request' : 'requests'} in this group are not shown here. They are counted above.</p>}
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
