import { META, EXAMPLES, splitStories, toText, check } from './logic.mjs';
import { useState, useRef } from 'react';
import { Bar, useCopy, useStored, useUndo } from '../../ui.jsx';

const download = (r) => {
  const url = URL.createObjectURL(new Blob([r.markdown + '\n'], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'story-readiness.md';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function StoryReadiness() {
  const [s, setS] = useStored('story.draft', { text: toText(EXAMPLES[0].stories), at: 0 });
  const [copied, copy] = useCopy();
  const [lit, setLit] = useState('');
  const [undo, keep, drop] = useUndo();
  const timer = useRef();
  const r = check(splitStories(s.text));
  const press = (text) => { copy(text); setLit('md'); clearTimeout(timer.current); timer.current = setTimeout(() => setLit(''), 1500); };
  const another = () => { keep(s); const at = ((Number(s.at) || 0) + 1) % EXAMPLES.length; setS({ text: toText(EXAMPLES[at].stories), at }); };
  const clear = () => { keep(s); setS({ ...s, text: '' }); document.getElementById('stories').focus({ preventScroll: true }); };
  const restore = () => { setS(undo.value); drop(); document.getElementById('stories').focus({ preventScroll: true }); };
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
          <div className="pane-h"><h2 id="in">The Stories</h2></div>
          <div className="field">
            <label htmlFor="stories">Tickets or user stories</label>
            <p className="hint" id="stories-h">Paste one story, or several. Start each with a line like === Story name ===.</p>
            <textarea id="stories" rows={22} className="mono" aria-describedby="stories-h" placeholder={'=== Export invoices ===\nAs a finance clerk, I want to export last month\'s invoices so that I can send them to the accountant.\nAcceptance criteria:\n- Given a month with invoices, when I click Export, then I get one CSV file.'} value={s.text} onChange={(e) => setS({ ...s, text: e.target.value })} />
          </div>
        </section>

        <section className="pane out" aria-labelledby="out">
          <div className="pane-h">
            <h2 id="out">The Readiness Report</h2>
            <span role="status" className="saved">{copied}</span>
          </div>
          <div className="copystrip" role="group" aria-label="Copy and download">
            <button type="button" className="btn dark small copybtn" disabled={!ready} onClick={() => press(r.markdown)}>{lit === 'md' ? 'Copied ✓' : 'Copy Markdown'}</button>
            <button type="button" className="btn ghost small copybtn" disabled={!ready} onClick={() => download(r)}>Download .md</button>
            <p className="copynote" data-testid="copy-note">Only copies or saves text on this device. Nothing is sent anywhere.</p>
          </div>
          {r.issues?.length > 0 && <ul className="issues" data-testid="story-issues" aria-live="polite">{r.issues.map((m, i) => <li key={`${i}-${m}`}><b>Note:</b> {m}</li>)}</ul>}
          {r.state === 'empty' && <p className="hint" data-testid="story-status">Paste at least one story to score.</p>}
          {ready && (
            <div data-testid="story-result">
              <p className="verdictline" data-testid="story-verdict" data-ready={r.counts.not + r.counts.almost ? 'no' : 'yes'} role="status">
                <b>{r.counts.ready} of {r.counts.stories} {r.counts.stories === 1 ? 'story is' : 'stories are'} ready</b> · {r.counts.almost} almost ready · {r.counts.not} not ready
              </p>
              {r.stories.map((st, i) => (
                <section className="planarea" key={`${i}-${st.name}`} aria-label={st.name} data-testid="story-card" data-verdict={st.verdict}>
                  <h3>{st.name}: {st.score} of 9 <em className={`status ${st.verdict === 'Ready' ? 'skip' : 'need'}`}>{st.verdict}</em></h3>
                  <ul className="stepmarks">
                    {st.dims.map((d) => (
                      <li key={d.id} data-testid="story-dim" data-id={d.id} data-state={d.found ? 'found' : 'missing'}>
                        <span className="mark" aria-hidden="true">{d.found ? '\u2713' : '\u2717'}</span>
                        <span><b>{d.found ? 'Found' : 'Missing'} · {d.name}:</b> {d.found ? d.evidence : d.ask}</span>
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
