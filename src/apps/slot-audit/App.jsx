import { META, EXAMPLES, audit } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'image-icon-slot-audit.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function SlotAudit() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('slotaudit.draft', { slots: first.slots, rules: first.rules, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = audit(String(s.slots ?? ''), String(s.rules ?? ''));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ slots: e.slots, rules: e.rules, at }); };
  const clear = () => { keep(s); setS({ ...s, slots: '', rules: '' }); document.getElementById('slots').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('slots').focus({ preventScroll: true }); };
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
          <div className="pane-h"><h2 id="in">The Slots and the Rules</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="slots">Slots</label>
              <p className="hint" id="slots-h">One slot on each line: name | kind | file | size | alt text or label | used (yes or no).</p>
              <textarea id="slots" rows={14} className="mono" aria-describedby="slots-h" placeholder={'Home hero | image | hero.jpg | 1600x900 | A technician at work | yes\nSearch icon | icon | search.svg | 24x24 | Search | yes'} value={String(s.slots ?? '')} onChange={(e) => setS({ ...s, slots: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="rules">Size rules</label>
              <p className="hint" id="rules-h">One kind on each line: kind | smallest | largest | shape (a ratio like 1:1, or any).</p>
              <textarea id="rules" rows={4} className="mono" aria-describedby="rules-h" placeholder={'icon | 16x16 | 128x128 | 1:1'} value={String(s.rules ?? '')} onChange={(e) => setS({ ...s, rules: e.target.value })} />
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Audit</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="slot-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="slot-status">Paste at least one slot to audit.</p>}
          {ready && (
            <div data-testid="slot-result">
              <p className="verdictline" data-testid="slot-verdict" data-clean={r.counts.flagged ? 'no' : 'yes'} role="status">
                <b>{r.counts.clean} of {r.counts.slots} {r.counts.slots === 1 ? 'slot is' : 'slots are'} clean</b> · {r.counts.findings} {r.counts.findings === 1 ? 'finding' : 'findings'} in {r.counts.flagged} {r.counts.flagged === 1 ? 'slot' : 'slots'}
              </p>
              {r.slots.map((t, i) => (
                <section className="planarea" key={`${i}-${t.line}-${t.name}`} aria-label={t.name} data-testid="slot-card" data-verdict={t.findings.length ? 'findings' : 'clean'}>
                  <h3>{t.name} <span className="kind">{t.kind || 'no kind'}</span> <em className={`status ${t.findings.length ? 'need' : 'pass'}`}>{t.findings.length ? `${t.findings.length} ${t.findings.length === 1 ? 'finding' : 'findings'}` : 'Clean'}</em></h3>
                  {t.findings.length > 0 && (
                    <ul className="stepmarks">
                      {t.findings.map((f, j) => (
                        <li key={`${f.id}-${j}`} data-testid="slot-finding" data-id={f.id}>
                          <span className="mark" aria-hidden="true">{'\u2717'}</span>
                          <span><b>{f.id === 'label' ? 'Label' : f.id === 'size' ? 'Size' : f.id === 'shape' ? 'Shape' : f.id === 'duplicate' ? 'Repeated file' : f.id === 'unused' ? 'Unused' : f.id === 'file' ? 'File' : 'Rule'}:</b> {f.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
