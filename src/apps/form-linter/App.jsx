import { META, EXAMPLES, splitTemplates, parseFields, toText, check } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'form-template-linter.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const WORD = { pass: 'Pass', fail: 'Fail', na: 'Not Applicable' };
const MARK = { pass: '\u2713', fail: '\u2717', na: '\u2013' };

export default function FormLinter() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('formlint.draft', { text: toText(first.templates), fields: first.fields, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = check(splitTemplates(s.text), parseFields(s.fields));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ text: toText(e.templates), fields: e.fields, at }); };
  const clear = () => { keep(s); setS({ ...s, text: '', fields: '' }); document.getElementById('templates').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('templates').focus({ preventScroll: true }); };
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
          <div className="pane-h"><h2 id="in">The Templates and the Fields</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="templates">Form templates</label>
              <p className="hint" id="templates-h">Paste one template, or several. Start each with a line like === Template name ===.</p>
              <textarea id="templates" rows={16} className="mono" aria-describedby="templates-h" placeholder={'=== Invoice ===\n<img class="logo" src="logo.svg" alt="Company logo">\n<h1>Invoice {{invoice_id}}</h1>\n<p>Page {{page}} of {{pages}}</p>'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="fields">Fields in your data</label>
              <p className="hint" id="fields-h">One field name on each line. Every {'{{placeholder}}'} is checked against this list.</p>
              <textarea id="fields" rows={8} className="mono" aria-describedby="fields-h" placeholder={'invoice_id\ncustomer\ntotal'} value={String(s.fields ?? '')} onChange={(e) => setS({ ...s, fields: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Lint Report</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="lint-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="lint-status">Paste at least one template to check.</p>}
          {ready && (
            <div data-testid="lint-result">
              <p className="verdictline" data-testid="lint-verdict" data-clean={r.counts.fixes ? 'no' : 'yes'} role="status">
                <b>{r.counts.clean} of {r.counts.templates} {r.counts.templates === 1 ? 'template is' : 'templates are'} clean</b> · {r.counts.fixes} {r.counts.fixes === 1 ? 'needs' : 'need'} fixes
              </p>
              {r.templates.map((t, i) => (
                <section className="planarea" key={`${i}-${t.name}`} aria-label={t.name} data-testid="lint-card" data-verdict={t.verdict === 'Clean' ? 'clean' : 'fixes'}>
                  <h3>{t.name}: {t.passes} of 4 <em className={`status ${t.verdict === 'Clean' ? 'skip' : 'need'}`}>{t.verdict}</em></h3>
                  <ul className="stepmarks">
                    {t.checks.map((c) => (
                      <li key={c.id} data-testid="lint-check" data-id={c.id} data-state={c.state}>
                        <span className="mark" aria-hidden="true">{MARK[c.state]}</span>
                        <span><b>{WORD[c.state]} · {c.name}:</b> {c.detail}</span>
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
