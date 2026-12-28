import { META, EXAMPLES, STARTER_CUSTOMERS, STARTER_TICKETS, PLANS, STATUSES, LIMITS, enrich } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'enriched-alert.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// A saved draft that was edited by hand can hold anything. A missing or repeated id is replaced, so one row never edits another.
function withIds(list, prefix) {
  const raw = (Array.isArray(list) ? list : []).filter((r) => r && typeof r === 'object');
  const taken = new Set();
  const firsts = raw.map((r) => { const id = String(r.id ?? ''); if (id && !taken.has(id)) { taken.add(id); return id; } return ''; });
  let spare = 0;
  return raw.map((r, i) => {
    let id = firsts[i];
    while (!id) { spare += 1; if (!taken.has(`${prefix}${spare}`)) { id = `${prefix}${spare}`; taken.add(id); } }
    return { ...r, id };
  });
}
const str = (v) => String(v ?? '');
const nextId = (rows, prefix) => `${prefix}${1 + rows.reduce((m, r) => Math.max(m, Number(String(r.id).replace(/\D/g, '')) || 0), 0)}`;

export default function Enrichment() {
  const [s, setS] = useStored('enrich.draft', { alert: EXAMPLES[0].alert, window: EXAMPLES[0].window, customers: STARTER_CUSTOMERS, tickets: STARTER_TICKETS, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const customers = withIds(s.customers, 'c').map((r) => ({ ...r, acct: str(r.acct), name: str(r.name), plan: str(r.plan), hours: str(r.hours) }));
  const tickets = withIds(s.tickets, 't').map((r) => ({ ...r, ref: str(r.ref), acct: str(r.acct), subject: str(r.subject), days: str(r.days), status: str(r.status) }));
  const res = enrich({ alert: s.alert, window: s.window, customers, tickets });
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const setC = (id, patch) => setS({ ...s, customers: customers.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const setT = (id, patch) => setS({ ...s, tickets: tickets.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const removeC = (id) => { keep(s); setS({ ...s, customers: customers.filter((r) => r.id !== id) }); };
  const removeT = (id) => { keep(s); setS({ ...s, tickets: tickets.filter((r) => r.id !== id) }); };
  const addC = () => { const id = nextId(customers, 'c'); setS({ ...s, customers: [...customers, { id, acct: '', name: '', plan: 'Standard', hours: '' }] }); setTimeout(() => document.getElementById(`acct-${id}`)?.focus(), 0); };
  const addT = () => { const id = nextId(tickets, 't'); setS({ ...s, tickets: [...tickets, { id, ref: '', acct: '', subject: '', days: '', status: 'Open' }] }); setTimeout(() => document.getElementById(`ref-${id}`)?.focus(), 0); };
  const resetTables = () => { keep(s); setS({ ...s, customers: STARTER_CUSTOMERS, tickets: STARTER_TICKETS }); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ alert: e.alert, window: e.window, customers: e.customers, tickets: e.tickets, at }); };
  const clear = () => { keep(s); setS({ ...s, alert: '' }); document.getElementById('alert-text').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('alert-text').focus({ preventScroll: true }); };
  const ready = res.state === 'ready';

  return (
    <>
      <Bar meta={META}>
        <button type="button" className="btn ghost small" onClick={another}>Try Another Example</button>
        <button type="button" className="btn quiet small" onClick={clear}>Clear</button>
        {undo && <button type="button" className="btn ghost small" onClick={restore}>Undo</button>}
        <span className="sr-only" role="status">{undo ? 'Changed. Undo is available for ten seconds.' : ''}</span>
      </Bar>
      <p className="sub">See who an alert is about, and what to do first.</p>
      <div className="split">
        <section className="pane in" aria-labelledby="in">
          <div className="pane-h"><h2 id="in">The Alert and the Tables</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="alert-text">Alert</label>
              <textarea id="alert-text" rows={3} maxLength={LIMITS.alertChars} placeholder="For example: [CRITICAL] Export job failing for acct 1042." value={str(s.alert)} onChange={(e) => setS({ ...s, alert: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="window">Days to look back</label>
              <input id="window" type="text" inputMode="numeric" maxLength={3} value={str(s.window)} placeholder="30" onChange={(e) => setS({ ...s, window: e.target.value })} />
            </div>
            <fieldset className="field who rules" data-testid="customers">
              <legend>Customers</legend>
              <p className="hint" id="cust-h">Found by account number first, then by name. Response hours is how fast their plan promises a reply.</p>
              <ol className="rulerows" aria-describedby="cust-h">
                {customers.map((r, i) => (
                  <li key={r.id} data-testid="customer-row" aria-label={`Customer ${i + 1}`}>
                    <p className="rn">Customer {i + 1}</p>
                    <label>Account number<input id={`acct-${r.id}`} type="text" value={r.acct} maxLength={20} onChange={(e) => setC(r.id, { acct: e.target.value })} /></label>
                    <label>Name<input type="text" value={r.name} maxLength={LIMITS.nameChars} onChange={(e) => setC(r.id, { name: e.target.value })} /></label>
                    <label>Plan
                      <select value={r.plan} onChange={(e) => setC(r.id, { plan: e.target.value })}><option value="">Not Set</option>{PLANS.map((v) => <option key={v}>{v}</option>)}</select>
                    </label>
                    <label>Response hours<input type="text" inputMode="numeric" value={r.hours} maxLength={3} onChange={(e) => setC(r.id, { hours: e.target.value })} /></label>
                    <button type="button" className="btn quiet small" onClick={() => removeC(r.id)} aria-label={`Remove customer ${i + 1}`}>Remove</button>
                  </li>
                ))}
              </ol>
              <div className="arearow-actions">
                <button type="button" className="btn ghost small" onClick={addC} disabled={customers.length >= LIMITS.customers}>Add Customer</button>
              </div>
            </fieldset>
            <fieldset className="field who rules" data-testid="tickets">
              <legend>Tickets</legend>
              <p className="hint" id="tick-h">Tickets are matched to a customer by account number. Days ago is how long since it was opened.</p>
              <ol className="rulerows" aria-describedby="tick-h">
                {tickets.map((r, i) => (
                  <li key={r.id} data-testid="ticket-row" aria-label={`Ticket ${i + 1}`}>
                    <p className="rn">Ticket {i + 1}</p>
                    <label>Reference<input id={`ref-${r.id}`} type="text" value={r.ref} maxLength={12} onChange={(e) => setT(r.id, { ref: e.target.value })} /></label>
                    <label>Account number<input type="text" value={r.acct} maxLength={20} onChange={(e) => setT(r.id, { acct: e.target.value })} /></label>
                    <label className="wide">Subject<input type="text" value={r.subject} maxLength={LIMITS.subjectChars} onChange={(e) => setT(r.id, { subject: e.target.value })} /></label>
                    <label>Days ago<input type="text" inputMode="numeric" value={r.days} maxLength={4} onChange={(e) => setT(r.id, { days: e.target.value })} /></label>
                    <label>Status
                      <select value={STATUSES.includes(r.status) ? r.status : 'Open'} onChange={(e) => setT(r.id, { status: e.target.value })}>{STATUSES.map((v) => <option key={v}>{v}</option>)}</select>
                    </label>
                    <button type="button" className="btn quiet small" onClick={() => removeT(r.id)} aria-label={`Remove ticket ${i + 1}`}>Remove</button>
                  </li>
                ))}
              </ol>
              <div className="arearow-actions">
                <button type="button" className="btn ghost small" onClick={addT} disabled={tickets.length >= LIMITS.tickets}>Add Ticket</button>
                <button type="button" className="btn quiet small" onClick={resetTables}>Reset Tables</button>
              </div>
            </fieldset>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Enriched Alert</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(res.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(res)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {res.state === 'empty' && <p className="hint" data-testid="enrich-status">Enter an alert to see who it is about.</p>}
          {ready && (
            <div data-testid="enrich-result">
              <p className="verdictline" data-testid="enrich-verdict" data-end={res.customer ? 'none' : 'loop'} role="status">
                {res.customer ? <><b>{res.customer.name || res.customer.acct}</b> · {res.customer.plan || 'No plan listed'} · {res.severity || 'Severity not stated'}</> : <><b>Customer not found</b> · {res.severity || 'Severity not stated'}</>}
              </p>
              {res.due && <p data-testid="enrich-due"><b>Respond within {res.due.hours} {res.due.hours === 1 ? 'hour' : 'hours'}</b> <span className="hint">({res.due.why})</span></p>}
              {res.customer && (
                <>
                  <h3 className="sub-h">Recent Tickets</h3>
                  <p className="hint" data-testid="enrich-counts">{res.counts.recent} in the last {res.windowDays} days · {res.counts.open} open · {res.counts.related} related</p>
                  <ul className="whys">
                    {res.tickets.length === 0 && <li data-testid="enrich-ticket">No tickets in the last {res.windowDays} days.</li>}
                    {res.tickets.map((t, i) => (
                      <li key={`${t.ref}-${i}`} data-testid="enrich-ticket">
                        <p><b>{t.ref || '(no reference)'}</b> · {t.subject}</p>
                        <p className="hint">{t.days === null ? 'Age unknown' : `${t.days} ${t.days === 1 ? 'day' : 'days'} ago`} · <em className={t.status === 'Open' ? 'status need' : 'status skip'}>{t.status}</em>{t.related && <> · <em className="status need">Related</em></>}</p>
                      </li>
                    ))}
                  </ul>
                  <section className="planarea" aria-label="First step" data-testid="enrich-step">
                    <h3>First Step</h3>
                    <p>{res.step.text}</p>
                    <p className="hint">Rule {res.step.n}: {res.step.why}</p>
                  </section>
                </>
              )}
              {res.issues.length > 0 && <ul className="issues" data-testid="enrich-issues" aria-live="polite">{res.issues.map((m) => <li key={m}><b>Note:</b> {m}</li>)}</ul>}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
