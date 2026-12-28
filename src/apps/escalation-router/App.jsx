import { META, EXAMPLES, STARTER_RULES, SEVERITIES, PLANS, LIMITS, route } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'routing-record.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// One row of choices, one of them on. "Not Set" is a real choice: a ticket may arrive without a severity or a plan.
function Pick({ legend, value, options, onChange, name }) {
  return (
    <fieldset className="pick" data-testid={`pick-${name}`}>
      <legend>{legend}</legend>
      <div className="pickrow">
        {['', ...options].map((o) => (
          <label key={o || 'none'} className="pk">
            <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} />
            <span>{o || 'Not Set'}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Router() {
  const [s, setS] = useStored('router.draft', { ticket: { ...EXAMPLES[0].ticket }, rules: STARTER_RULES, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const ticket = s.ticket && typeof s.ticket === 'object' ? s.ticket : {};
  // A saved draft that was edited by hand can hold anything. A missing or repeated id is replaced, so one row never edits another.
  const raw = (Array.isArray(s.rules) ? s.rules : []).filter((r) => r && typeof r === 'object');
  const taken = new Set();
  const firsts = raw.map((r) => { const id = String(r.id ?? ''); if (id && !taken.has(id)) { taken.add(id); return id; } return ''; });
  let spare = 0;
  const rules = raw.map((r, i) => {
    let id = firsts[i];
    while (!id) { spare += 1; if (!taken.has(`r${spare}`)) { id = `r${spare}`; taken.add(id); } }
    return { ...r, id, at: String(r.at ?? ''), sev: String(r.sev ?? ''), plan: String(r.plan ?? ''), words: String(r.words ?? ''), to: String(r.to ?? '') };
  });
  const res = route({ ...ticket, start: ticket.start }, rules);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const setT = (patch) => setS({ ...s, ticket: { ...ticket, ...patch } });
  const setRule = (id, patch) => setS({ ...s, rules: rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const removeRule = (id) => { keep(s); setS({ ...s, rules: rules.filter((r) => r.id !== id) }); };
  const addRule = () => {
    const next = 1 + rules.reduce((m, r) => Math.max(m, Number(String(r.id).replace(/\D/g, '')) || 0), 0);
    setS({ ...s, rules: [...rules, { id: `r${next}`, at: ticket.start || 'Tier 1', sev: '', plan: '', words: '', to: '' }] });
    setTimeout(() => document.getElementById(`to-r${next}`)?.focus(), 0);
  };
  const resetRules = () => { keep(s); setS({ ...s, rules: STARTER_RULES }); };
  const another = () => { keep(s); const at = ((s.at ?? 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ ticket: { ...e.ticket }, rules: e.rules, at }); };
  const clear = () => { keep(s); setS({ ...s, ticket: { text: '', sev: '', plan: '', start: 'Tier 1' } }); document.getElementById('ticket-text').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('ticket-text').focus({ preventScroll: true }); };
  const ready = res.state === 'ready';
  const nodes = ready ? [res.start, ...res.hops.filter((h) => h.kind === 'move').map((h) => h.to)] : [];
  const last = ready ? res.hops[res.hops.length - 1] : null;

  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <p className="sub">Check where a ticket goes, and why.</p>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Ticket and the Rules</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="ticket-text">Ticket text</label>
              <textarea id="ticket-text" rows={3} maxLength={LIMITS.textChars} placeholder="For example: I was charged twice this month." value={String(ticket.text ?? '')} onChange={(e) => setT({ text: e.target.value })} />
            </div>
            <Pick legend="Severity" name="sev" value={SEVERITIES.includes(ticket.sev) ? ticket.sev : ''} options={SEVERITIES} onChange={(v) => setT({ sev: v })} />
            <Pick legend="Plan" name="plan" value={PLANS.includes(ticket.plan) ? ticket.plan : ''} options={PLANS} onChange={(v) => setT({ plan: v })} />
            <div className="field">
              <label htmlFor="start">Starts at</label>
              <input id="start" type="text" maxLength={LIMITS.tierChars} value={String(ticket.start ?? '')} placeholder="Tier 1" onChange={(e) => setT({ start: e.target.value })} />
            </div>
            <fieldset className="field who rules" data-testid="rules">
              <legend>Routing Rules</legend>
              <p className="hint" id="rules-h">Read from the top; the first rule that fits decides. Leave a box empty to mean any. A keyword matches the start of a word. Separate keywords with commas.</p>
              <ol className="rulerows" aria-describedby="rules-h">
                {rules.map((r, i) => (
                  <li key={r.id} data-testid="rule-row" aria-label={`Rule ${i + 1}`}>
                    <p className="rn">Rule {i + 1}</p>
                    <label>At tier<input type="text" value={r.at} maxLength={LIMITS.tierChars} placeholder="Any" onChange={(e) => setRule(r.id, { at: e.target.value })} /></label>
                    <label>Severity at least
                      <select value={r.sev} onChange={(e) => setRule(r.id, { sev: e.target.value })}><option value="">Any</option>{SEVERITIES.map((v) => <option key={v}>{v}</option>)}</select>
                    </label>
                    <label>Plan
                      <select value={r.plan} onChange={(e) => setRule(r.id, { plan: e.target.value })}><option value="">Any</option>{PLANS.map((v) => <option key={v}>{v}</option>)}</select>
                    </label>
                    <label className="wide">Keywords<input type="text" value={r.words} placeholder="any words" onChange={(e) => setRule(r.id, { words: e.target.value })} /></label>
                    <label>Send to<input id={`to-${r.id}`} type="text" value={r.to} maxLength={LIMITS.tierChars} placeholder="Tier 2" onChange={(e) => setRule(r.id, { to: e.target.value })} /></label>
                    <button type="button" className="btn quiet small" onClick={() => removeRule(r.id)} aria-label={`Remove rule ${i + 1}`}>Remove</button>
                  </li>
                ))}
              </ol>
              <div className="arearow-actions">
                <button type="button" className="btn ghost small" onClick={addRule} disabled={rules.length >= LIMITS.rules}>Add Rule</button>
                <button type="button" className="btn quiet small" onClick={resetRules}>Reset Rules</button>
              </div>
            </fieldset>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Route</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(res.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(res)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {res.state === 'empty' && <p className="hint" data-testid="route-status">Enter a ticket to see where it goes.</p>}
          {res.state === 'no-rules' && <p className="hint" data-testid="route-status">Add at least one rule to route the ticket.</p>}
          {ready && (
            <div data-testid="route-result">
              <p className="verdictline" data-testid="route-verdict" data-end={res.ended} role="status">
                {res.ended === 'loop' ? <><b>Loop</b> · held at {res.final}</> : res.hops.length ? <><b>Lands at {res.final}</b> · {res.counts.hops} {res.counts.hops === 1 ? 'move' : 'moves'}</> : <><b>Stays at {res.final}</b> · no rule fits</>}
              </p>
              <ol className="route" aria-label="Route">
                {nodes.map((n, i) => {
                  const isLast = i === nodes.length - 1;
                  const hop = res.hops[i];
                  return (
                    <li key={`${n}-${i}`} data-testid="route-node" className={isLast ? 'end' : ''}>
                      <span className="tier">{n}</span>
                      {isLast && <span className="tag">{res.ended === 'loop' ? 'Held here' : 'Lands here'}</span>}
                      {i === 0 && <span className="tag quiet">Starts here</span>}
                      {hop && hop.kind === 'move' && <span className="arrow" aria-hidden="true">↓</span>}
                    </li>
                  );
                })}
                {res.ended === 'loop' && last && <li className="loopnote" data-testid="route-loop"><span className="looppill">Loop · rule {last.n} sends it back to {last.to}</span></li>}
              </ol>
              {res.issues.length > 0 && <ul className="issues" data-testid="route-issues" aria-live="polite">{res.issues.map((m) => <li key={m}><b>Note:</b> {m}</li>)}</ul>}
              <h3 className="sub-h">Why</h3>
              <ul className="whys">
                {res.hops.length === 0 && <li data-testid="route-why">No rule fits at {res.start}.</li>}
                {res.hops.map((h) => (
                  <li key={`${h.from}-${h.n}`} data-testid="route-why">
                    <p><b>{h.from} → {h.to}</b>{h.kind === 'stays' ? ' (the rule keeps it here)' : h.kind === 'loop' ? ' (stopped: it has been there)' : ''}</p>
                    <p className="hint">Rule {h.n}: {h.why}.</p>
                    {h.also.length > 0 && (
                      <details className="also">
                        <summary>{h.also.length} other {h.also.length === 1 ? 'rule' : 'rules'} also fit</summary>
                        <ul>{h.also.map((a) => <li key={a.n} data-testid="route-also">Rule {a.n}, {a.why}: would send it to {a.to} <em className={a.differs ? 'status need' : 'status skip'}>{a.differs ? 'Different' : 'Same'}</em></li>)}</ul>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
              {res.rulesIssues.length > 0 && (
                <section className="planarea" aria-label="Problems in the rules" data-testid="rules-issues">
                  <h3>Problems in the Rules</h3>
                  <ul className="issues">{res.rulesIssues.map((m) => <li key={m}><b>Check:</b> {m}</li>)}</ul>
                </section>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
