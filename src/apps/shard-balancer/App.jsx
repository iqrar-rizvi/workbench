import { META, EXAMPLES, LIMITS, plan, formatDuration as fmt } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'duration-balanced-shards.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const COUNTS = Array.from({ length: LIMITS.shards - 1 }, (_, i) => i + 2);

function Bars({ title, split, max, id }) {
  return (
    <div className="shardset" data-testid={id}>
      <h3 className="sub-h">{title}</h3>
      <ol className="shardbars">
        {split.shards.map((s) => (
          <li key={s.id} data-testid={`${id}-shard`}>
            <span className="sname">Shard {s.id}</span>
            <span className="sbar" aria-hidden="true"><i style={{ width: `${max ? Math.max(1, (s.ms / max) * 100) : 0}%` }} /></span>
            <span className="stime">{fmt(s.ms)} <span className="scount">({s.tests.length} {s.tests.length === 1 ? 'test' : 'tests'})</span></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function ShardBalancer() {
  const first = EXAMPLES[0];
  const [s, setS] = useStored('shards.draft', { text: first.text, n: first.shards, at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const n = Math.min(LIMITS.shards, Math.max(1, Math.floor(Number(s.n)) || 1));
  const r = plan(String(s.text ?? ''), n);
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; const e = EXAMPLES[at]; setS({ text: e.text, n: e.shards, at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); document.getElementById('tests').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('tests').focus({ preventScroll: true }); };
  const ready = r.state === 'ready';
  const max = ready ? Math.max(r.naive.wall, r.balanced.wall) : 0;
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
          <div className="pane-h"><h2 id="in">The Tests and the Shards</h2></div>
          <div className="stack">
            <div className="field">
              <label htmlFor="tests">Tests and how long they take</label>
              <p className="hint" id="tests-h">One test on each line: name | duration, such as Login works | 12.5s. Durations can be 850ms, 12.5s, 1m 30s, or plain seconds.</p>
              <textarea id="tests" rows={16} className="mono" aria-describedby="tests-h" placeholder={'Login works | 12.5s\nCheckout with a card | 38s'} value={String(s.text ?? '')} onChange={(e) => setS({ ...s, text: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="shards">Number of shards</label>
              <select id="shards" value={n} onChange={(e) => setS({ ...s, n: Number(e.target.value) })}>
                {[1, ...COUNTS].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Shards</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="shard-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="shard-status">Paste at least one test with its duration.</p>}
          {ready && (
            <div data-testid="shard-result">
              <p className="verdictline" data-testid="shard-verdict" data-verdict={r.verdict} role="status">
                {r.saved > 0 && <><b>Saves {fmt(r.saved)} ({r.savedPct}%)</b> of wall-clock time: {fmt(r.balanced.wall)} instead of {fmt(r.naive.wall)}</>}
                {r.saved === 0 && <><b>No time saved</b>: both splits take {fmt(r.balanced.wall)}</>}
                {r.saved < 0 && <><b>{fmt(-r.saved)} slower</b> than a split by count: {fmt(r.balanced.wall)} against {fmt(r.naive.wall)}</>}
                {' '}· {r.tests} {r.tests === 1 ? 'test' : 'tests'}, {fmt(r.total)} in all
              </p>
              {r.limitedBy && <p className="hint" data-testid="shard-floor">The longest test, {r.limitedBy.name} ({fmt(r.limitedBy.ms)}), sets the floor: no split can finish sooner than that test.</p>}
              <table className="shardtable" data-testid="shard-table">
                <caption className="sr-only">Wall-clock time and gap for each split</caption>
                <thead><tr><th scope="col">Split</th><th scope="col">Wall-clock time</th><th scope="col">Gap, slowest to fastest</th></tr></thead>
                <tbody>
                  <tr data-testid="row-naive"><th scope="row">By test count</th><td>{fmt(r.naive.wall)}</td><td>{fmt(r.naive.spread)}</td></tr>
                  <tr data-testid="row-balanced"><th scope="row">Balanced by time</th><td>{fmt(r.balanced.wall)}</td><td>{fmt(r.balanced.spread)}</td></tr>
                </tbody>
              </table>
              <Bars title="By test count (the usual split)" split={r.naive} max={max} id="naive" />
              <Bars title="Balanced by time" split={r.balanced} max={max} id="balanced" />
              {r.balanced.shards.map((sh) => (
                <section className="planarea" key={sh.id} aria-label={`Shard ${sh.id}`} data-testid="shard-card">
                  <h3>Shard {sh.id}: {fmt(sh.ms)} <span className="kind">{sh.tests.length} {sh.tests.length === 1 ? 'test' : 'tests'}</span></h3>
                  <ul className="shardtests">
                    {sh.tests.map((t) => <li key={`${t.line}-${t.name}`} data-testid="shard-test"><span>{t.name}</span> <b>{fmt(t.ms)}</b></li>)}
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
