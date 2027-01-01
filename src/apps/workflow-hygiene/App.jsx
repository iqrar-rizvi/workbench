import { META, EXAMPLES, DEFAULTS, CHECKS, LIMITS, check } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'workflow-hygiene-check.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const LABEL = Object.fromEntries(CHECKS.map(([id, label]) => [id, label]));

export default function WorkflowHygiene() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('hygiene.draft', { csv: first.csv, asOf: '', days: String(DEFAULTS.staleDays), required: DEFAULTS.required, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [note, setNote] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = check(String(s.csv ?? ''), { asOf: s.asOf, staleDays: s.days, required: s.required });
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; setNote(''); setS({ ...s, csv: EXAMPLES[at].csv, at }); };
  const clear = () => { keep(s); setNote(''); setS({ ...s, csv: '' }); document.getElementById('csv').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('csv').focus({ preventScroll: true }); };
  const load = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > LIMITS.bytes) { setNote(`${f.name} is larger than ${LIMITS.bytes / 1_000_000} MB, which is more than an issue export should be.`); return; }
    const text = await f.text();
    keep(s); setNote(`Loaded ${f.name}.`); setS((cur) => ({ ...cur, csv: text }));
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
          <div className="pane-h"><h2 id="in">The Issue Export</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="csv">Issues as CSV</label>
              <p className="hint" id="csv-h">A heading row, then one issue on each row. It needs a Key and a Status column; Assignee, Priority, Type, Created, Updated and Resolution are used when they are there. Dates like 2026-12-28 or 28/Dec/26.</p>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load CSV File<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" data-testid="file-csv" onChange={load} /></label>
              </div>
              {note && <p className="hint" role="status" data-testid="hygiene-note">{note}</p>}
              <textarea id="csv" rows={14} className="mono" aria-describedby="csv-h" placeholder={'Key,Summary,Status,Assignee,Priority,Updated,Resolution\nHD-1,Fix the login page,In Progress,Priya N.,High,2026-12-28,'} value={String(s.csv ?? '')} onChange={(e) => setS({ ...s, csv: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="days">Stale after this many days</label>
              <input id="days" type="text" inputMode="numeric" value={String(s.days ?? '')} onChange={(e) => setS({ ...s, days: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="asof">As-of date (optional)</label>
              <p className="hint" id="asof-h">Leave it empty to use the newest date in the export{r.asOfText ? ` (${r.asOfText} now)` : ''}. Write it like 2026-12-30.</p>
              <input id="asof" type="text" aria-describedby="asof-h" value={String(s.asOf ?? '')} onChange={(e) => setS({ ...s, asOf: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="required">Required fields</label>
              <p className="hint" id="required-h">Column names separated by commas. An empty cell in one of them is a finding.</p>
              <input id="required" type="text" aria-describedby="required-h" value={String(s.required ?? '')} onChange={(e) => setS({ ...s, required: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Hygiene Report</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="hygiene-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="hygiene-status">Paste an issue export with a heading row to check it.</p>}
          {ready && (
            <div data-testid="hygiene-result">
              <p className="verdictline" data-testid="hygiene-verdict" data-clean={r.counts.flagged ? 'no' : 'yes'} role="status">
                <b>{r.counts.clean} of {r.counts.issues} {r.counts.issues === 1 ? 'issue is' : 'issues are'} clean</b> · {r.counts.findings} {r.counts.findings === 1 ? 'finding' : 'findings'} in {r.counts.flagged} {r.counts.flagged === 1 ? 'issue' : 'issues'}
              </p>
              <ul className="shardtests" data-testid="hygiene-counts" aria-label="Issues for each check">
                {CHECKS.map(([id, label, what]) => <li key={id} data-id={id}><span>{label} <span className="kind">{what}</span></span><b>{r.byCheck[id]}</b></li>)}
              </ul>
              {r.items.filter((t) => t.findings.length).map((t, i) => (
                <section className="planarea" key={`${i}-${t.line}-${t.name}`} aria-label={`${t.name} ${t.summary}`} data-testid="hygiene-card" data-verdict="findings">
                  <h3>{t.name} <span className="kind">{t.summary || 'no summary'} · {t.status || 'no status'}</span> <em className="status need">{t.findings.length} {t.findings.length === 1 ? 'finding' : 'findings'}</em></h3>
                  <ul className="stepmarks">
                    {t.findings.map((f, j) => (
                      <li key={`${f.id}-${j}`} data-testid="hygiene-finding" data-id={f.id}>
                        <span className="mark" aria-hidden="true">{'\u2717'}</span>
                        <span><b>{LABEL[f.id]}:</b> {f.text}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {r.counts.clean > 0 && <p className="hint" data-testid="hygiene-clean">Clean: {r.items.filter((t) => !t.findings.length).map((t) => t.name).join(', ')}</p>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
