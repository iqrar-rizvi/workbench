import { useState, useRef, useEffect } from 'react';
import { META, STATES, PERF_STATES, EXAMPLES, BLANK, gate } from './logic.mjs';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';
import { parseResults, forCheck, cleanName, MAX_BYTES } from './results.mjs';
import { decide, addRecord, stamp, MIN_REASON } from './record.mjs';
import smokeSample from './samples/playwright-smoke.json?raw';
import contractSample from './samples/junit-contract.xml?raw';

const CHECKS = { smoke: 'Smoke tests', contract: 'API contract', perf: 'Performance' };
const download = (rec) => {
  const url = URL.createObjectURL(new Blob([rec.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = `release-decision-${rec.at.slice(0, 10)}-${rec.version.replace(/[^a-z0-9.]+/gi, '-')}.md`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const RESULT = { pass: 'Pass', fail: 'Fail', none: 'Did not run' };

export default function Gate() {
  const [s, setS] = useStored('gate.draft', { ...EXAMPLES[0], at: 0, sources: {} });
  const [dec, setDec] = useStored('gate.decision', { by: '', decision: '', reason: '' });
  const [hist, setHist] = useStored('gate.records', { list: [] });
  const [msg, setMsg] = useState({});
  const [pasted, setPasted] = useState({});
  const [decErr, setDecErr] = useState(null);
  const [savedId, setSavedId] = useState('');
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState(false);
  const timer = useRef();
  const [undo, keep, drop] = useUndo();
  const r = gate(s);
  // A message about a saved decision, or an error about it, must not outlive what it was about. Cleared where the change happens, never in an effect.
  const settle = () => { setSavedId(''); setDecErr(null); };
  const editDec = (patch) => { setDec({ ...dec, ...patch }); settle(); };
  const set = (k) => (e) => { setS({ ...s, [k]: e.target.value }); settle(); };
  const another = () => { settle(); keep(s); const at = ((s.at ?? 0) + 1) % EXAMPLES.length; setS({ ...EXAMPLES[at], at, sources: {} }); setMsg({}); };
  const clear = () => { settle(); keep(s); setS({ ...BLANK, at: s.at ?? 0, sources: {} }); setMsg({}); document.getElementById('version').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('version').focus({ preventScroll: true }); };
  const policy = useRef();
  // The usual policy is none failed and one passed-only-on-retry; "00" or " 0" is still the usual policy.
  const asNumber = (v, usual) => { const t = String(v ?? '').trim(); return t === '' ? usual : /^\d+$/.test(t) ? Number(t) : NaN; };
  const custom = asNumber(s.maxFailed, 0) !== 0 || asNumber(s.maxFlaky, 1) !== 1;
  const badField = r.state === 'invalid' ? r.field : null;
  const badPolicy = badField === 'maxFailed' || badField === 'maxFlaky';
  // A bad limit opens the box, once. It is never closed for you and never rebuilt, so typing keeps its focus.
  useEffect(() => { if (badPolicy && policy.current) policy.current.open = true; }, [badPolicy]);
  // Read a result file (or pasted text) for one of the three checks, and fill the form from it.
  const read = (check, text, name) => {
    settle();
    try {
      const parsed = parseResults(text);
      const { patch, note } = forCheck(check, parsed);
      const shown = cleanName(name);
      setS((cur) => ({ ...cur, ...patch, sources: { ...(cur.sources ?? {}), [check]: { name: shown, kind: parsed.kind, patch } } }));
      setMsg((m) => ({ ...m, [check]: { note: `${shown}: ${note}` } }));
    } catch (e) { setMsg((m) => ({ ...m, [check]: { error: e.message } })); }
  };
  const pick = async (check, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { setMsg((m) => ({ ...m, [check]: { error: `That file is larger than ${MAX_BYTES / 1_000_000} MB, which is more than a test result should be.` } })); return; }
    read(check, await file.text(), file.name);
  };
  const loadSample = () => {
    settle();
    keep(s);
    setS((cur) => ({ ...cur, version: 'practice-api sample' }));
    read('smoke', smokeSample, 'playwright-smoke.json');
    read('contract', contractSample, 'junit-contract.xml');
  };
  // What was read from files, and whether the numbers were changed by hand afterwards.
  const sources = Object.entries(s.sources ?? {}).map(([check, src]) => ({ check: CHECKS[check] ?? check, name: src.name, kind: src.kind, edited: Object.entries(src.patch ?? {}).some(([k, v]) => String(s[k] ?? '') !== String(v)) }));
  const save = () => {
    const res = decide({ result: r, by: dec.by, decision: dec.decision, reason: dec.reason, sources });
    if (res.state === 'invalid') { setDecErr(res); setSavedId(''); return; }
    setDecErr(null);
    setHist({ list: addRecord(hist.list, res.record) });
    setSavedId(res.record.id);
  };
  const override = r.state === 'ready' && !r.go && dec.decision === 'ship';
  const press = () => { copy(r.markdown); setLit(true); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(false), 1500); };
  const num = (id, label, k) => (
    <div className="num"><label htmlFor={id}>{label}</label><input id={id} type="text" inputMode="numeric" autoComplete="off" value={s[k]} onChange={set(k)} {...(badField === k ? { 'aria-invalid': 'true', 'aria-describedby': 'gate-error' } : {})} /></div>
  );
  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn ghost small" onClick={loadSample}>Use Real Sample Results</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <div className="split">
        {r.state === 'ready' && <div className={`verdict-mini ${r.go ? 'go' : 'nogo'}`} aria-hidden="true"><b>{r.go ? 'GO' : 'NO-GO'}</b><span>{r.version} · {r.blocking.length} blocking</span></div>}
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Results</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="version">Release version</label>
              <input id="version" type="text" placeholder="For example: 2.3.0" autoComplete="off" value={s.version} onChange={set('version')} />
            </div>
            <fieldset className="field who">
              <legend>Smoke tests</legend>
              <p className="hint" id="smoke-h">Leave all three blank if they did not run.</p>
              <div className="nums">{num('ran', 'Tests run', 'ran')}{num('failed', 'Failed', 'failed')}{num('flaky', 'Passed only on retry', 'flaky')}</div>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load Result File<input type="file" accept=".json,.xml,application/json,text/xml" data-testid="file-smoke" onChange={(e) => pick('smoke', e)} /></label>
                <details className="paste"><summary>Paste results instead</summary>
                  <label className="sr-only" htmlFor="paste-smoke">Pasted smoke test results</label>
                  <textarea id="paste-smoke" rows="4" spellCheck="false" placeholder="Paste Playwright JSON or JUnit XML" value={pasted.smoke ?? ''} onChange={(e) => setPasted({ ...pasted, smoke: e.target.value })} />
                  <button type="button" className="btn ghost small" data-testid="paste-go-smoke" onClick={() => read('smoke', pasted.smoke ?? '', 'pasted text')}>Read Pasted Results</button>
                </details>
              </div>
              {msg.smoke?.note && <p className="hint loadnote" role="status" data-testid="note-smoke">{msg.smoke.note}</p>}
              {msg.smoke?.error && <p className="hint loaderr" role="alert" data-testid="error-smoke">{msg.smoke.error}</p>}
            </fieldset>
            <div className="field">
              <label htmlFor="contract">API contract check</label>
              <select id="contract" value={s.contract} onChange={set('contract')}>{STATES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load Result File<input type="file" accept=".json,.xml,application/json,text/xml" data-testid="file-contract" onChange={(e) => pick('contract', e)} /></label>
                <details className="paste"><summary>Paste results instead</summary>
                  <label className="sr-only" htmlFor="paste-contract">Pasted API contract results</label>
                  <textarea id="paste-contract" rows="4" spellCheck="false" placeholder="Paste Playwright JSON or JUnit XML" value={pasted.contract ?? ''} onChange={(e) => setPasted({ ...pasted, contract: e.target.value })} />
                  <button type="button" className="btn ghost small" data-testid="paste-go-contract" onClick={() => read('contract', pasted.contract ?? '', 'pasted text')}>Read Pasted Results</button>
                </details>
              </div>
              {msg.contract?.note && <p className="hint loadnote" role="status" data-testid="note-contract">{msg.contract.note}</p>}
              {msg.contract?.error && <p className="hint loaderr" role="alert" data-testid="error-contract">{msg.contract.error}</p>}
            </div>
            <div className="field">
              <label htmlFor="perf">Performance run</label>
              <select id="perf" value={s.perf} onChange={set('perf')}>{PERF_STATES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
              <div className="loadrow">
                <label className="btn ghost small filebtn">Load Result File<input type="file" accept=".json,.xml,application/json,text/xml" data-testid="file-perf" onChange={(e) => pick('perf', e)} /></label>
                <details className="paste"><summary>Paste results instead</summary>
                  <label className="sr-only" htmlFor="paste-perf">Pasted performance results</label>
                  <textarea id="paste-perf" rows="4" spellCheck="false" placeholder="Paste Playwright JSON or JUnit XML" value={pasted.perf ?? ''} onChange={(e) => setPasted({ ...pasted, perf: e.target.value })} />
                  <button type="button" className="btn ghost small" data-testid="paste-go-perf" onClick={() => read('perf', pasted.perf ?? '', 'pasted text')}>Read Pasted Results</button>
                </details>
              </div>
              {msg.perf?.note && <p className="hint loadnote" role="status" data-testid="note-perf">{msg.perf.note}</p>}
              {msg.perf?.error && <p className="hint loaderr" role="alert" data-testid="error-perf">{msg.perf.error}</p>}
            </div>
            <p className="policy-line" data-testid="policy-line">{badPolicy ? 'Policy: fix the limits below to see it.' : `Policy: ${asNumber(s.maxFailed, 0)} failed, up to ${asNumber(s.maxFlaky, 1)} on retry, all three checks required (a check that did not run blocks).`}</p>
            <details className="policy" ref={policy}>
              <summary>Policy limits{custom ? <em className="custom">Custom</em> : null}</summary>
              <p className="hint">What the policy allows. Blank uses the usual policy.</p>
              <div className="nums">{num('maxFailed', 'Allowed failed tests', 'maxFailed')}{num('maxFlaky', 'Allowed on retry', 'maxFlaky')}</div>
            </details>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Verdict</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy">
            <button type="button" className="btn dark small copybtn" disabled={r.state !== 'ready'} onClick={press}>{lit ? 'Copied ✓' : 'Copy Markdown'}</button>
            <p className="copynote" data-testid="copy-note">Only copies text. Nothing is sent anywhere.</p>
          </div>
          <p className="sr-only" role="status" data-testid="gate-announce">{r.state === 'ready' ? `${r.go ? 'GO' : 'NO-GO'}. ${r.go ? 'Nothing is blocking.' : `${r.blocking.length} ${r.blocking.length === 1 ? 'problem' : 'problems'} blocking.`}` : ''}</p>
          {r.state === 'empty' && <p className="hint" data-testid="gate-status">Enter the check results to see go or no-go.</p>}
          {r.state === 'invalid' && <p className="hint" id="gate-error" role="alert" data-testid="gate-status">{r.message}</p>}
          {r.state === 'ready' && (
            <div data-testid="gate-result">
              <p className={`verdict ${r.go ? 'go' : 'nogo'}`} data-testid="gate-verdict" data-go={r.go}>
                <b>{r.go ? 'GO' : 'NO-GO'}</b><span>{r.version}</span>
              </p>
              <ul className="gate-rows">
                {r.rows.map((x) => (
                  <li key={x.id} data-testid={`gate-${x.id}`} data-result={x.result}>
                    <b>{x.name}</b>
                    <span className={`res ${x.result}`}>{RESULT[x.result]}</span>
                    <span className="why">{x.detail}</span>
                  </li>
                ))}
              </ul>
              {r.blocking.length > 0 && (
                <>
                  <h3 className="skip-h">Blocking</h3>
                  <ul className="blocking" data-testid="gate-blocking">
                    {r.blocking.map((b) => <li key={b}>{b}</li>)}
                  </ul>
                </>
              )}
              <p className="hint" data-testid="gate-policy">Policy: {r.limits.failed} failed {r.limits.failed === 1 ? 'test' : 'tests'} allowed, {r.limits.flaky} passed only on retry allowed.</p>
              {sources.length > 0 && <p className="hint" data-testid="gate-sources">Read from files: {sources.map((x) => `${x.check}: ${x.name}${x.edited ? ' (changed by hand)' : ''}`).join('; ')}.</p>}
              <fieldset className="decision" data-testid="decision">
                <legend>The Decision</legend>
                <p className="hint">The gate gives a verdict; a person decides. The record keeps who, when, and why.</p>
                <div className="field"><label htmlFor="by">Decided by</label><input id="by" type="text" autoComplete="name" value={dec.by} onChange={(e) => editDec({ by: e.target.value })} {...(decErr?.field === 'by' ? { 'aria-invalid': 'true', 'aria-describedby': 'dec-error' } : {})} /></div>
                <div className="field who" role="radiogroup" aria-label="Decision" {...(decErr?.field === 'decision' ? { 'aria-describedby': 'dec-error' } : {})}>
                  <label className="radio"><input type="radio" name="decision" value="ship" checked={dec.decision === 'ship'} onChange={() => editDec({ decision: 'ship' })} /> Ship</label>
                  <label className="radio"><input type="radio" name="decision" value="hold" checked={dec.decision === 'hold'} onChange={() => editDec({ decision: 'hold' })} /> Hold</label>
                </div>
                <div className="field">
                  <label htmlFor="reason">{override ? `Why ship against a NO-GO (required, at least ${MIN_REASON} characters)` : 'Note (optional)'}</label>
                  <textarea id="reason" rows="3" value={dec.reason} onChange={(e) => editDec({ reason: e.target.value })} {...(decErr?.field === 'reason' ? { 'aria-invalid': 'true', 'aria-describedby': 'dec-error' } : {})} />
                </div>
                {override && <p className="hint overridenote" data-testid="override-note">Shipping against a NO-GO is recorded as an override.</p>}
                <button type="button" className="btn dark small" data-testid="save-decision" onClick={save}>Save Decision</button>
                {/* Messages go below the button: one above it would move the button when it appears or goes away, and a click could land on the old spot. */}
                {decErr && <p className="hint" id="dec-error" role="alert" data-testid="decision-error">{decErr.message}</p>}
                {savedId && <p className="hint" role="status" data-testid="decision-saved">Saved. It is in the history below, ready to copy or download.</p>}
              </fieldset>
            </div>
          )}
        </section>
      </div>
      <section className="history" aria-labelledby="hist">
        <div className="pane-h"><h2 id="hist">Decision History</h2></div>
        <p className="hint">Kept on this device only (the last 50). Nothing is sent anywhere.</p>
        {hist.list.length === 0 && <p className="hint" data-testid="hist-empty">No decisions saved yet.</p>}
        <ul className="records" data-testid="records">
          {hist.list.map((x) => (
            <li key={x.id} data-testid="record" data-outcome={x.outcome} data-override={x.override ? 'true' : 'false'}>
              <p className="rec-h"><b>{x.outcome}</b> {x.version} <span>gate said {x.verdict}</span></p>
              <p className="hint">{x.by} · {stamp(x.at)}</p>
              {x.reason && <p className="rec-why">{x.override ? 'Override: ' : 'Note: '}{x.reason}</p>}
              <div className="acts">
                <button type="button" className="btn ghost small" onClick={() => copy(x.markdown)}>Copy Markdown</button>
                <button type="button" className="btn ghost small" onClick={() => download(x)}>Download .md</button>
                <button type="button" className="btn quiet small" onClick={() => setHist({ list: hist.list.filter((y) => y.id !== x.id) })}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
