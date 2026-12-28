import { useEffect, useRef, useState } from 'react';

// A saved draft from an older version, or a hand-edited one, can miss keys or hold the wrong kind of value. Fill the gaps from the starting values.
function sound(saved, initial) {
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return initial;
  const out = { ...initial };
  for (const key of Object.keys(initial)) {
    const a = saved[key], b = initial[key];
    if (a !== undefined && typeof a === typeof b && Array.isArray(a) === Array.isArray(b)) out[key] = a;
  }
  if ('at' in out) out.at = Number.isInteger(out.at) && out.at >= 0 ? out.at : 0;
  return out;
}

// Saved on this device only. If storage is blocked the app still works; it just forgets on close.
export function useStored(key, initial) {
  const k = `small-apps:${key}`; // old name kept on purpose, so drafts saved before the rename still load
  const [value, setValue] = useState(() => {
    try { const s = localStorage.getItem(k); return s ? sound(JSON.parse(s), initial) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(k, JSON.stringify(value)); } catch { /* storage blocked */ } }, [k, value]);
  return [value, setValue];
}

// Clear and Try Another Example throw work away, so keep the last state for ten seconds and offer Undo.
export function useUndo() {
  const [saved, setSaved] = useState(null);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  // The first state of a burst wins: pressing Clear twice must not replace your work with a blank form.
  const keep = (value) => { setSaved((prev) => prev ?? { value }); clearTimeout(timer.current); timer.current = setTimeout(() => setSaved(null), 10000); };
  const drop = () => { clearTimeout(timer.current); setSaved(null); };
  return [saved, keep, drop];
}

export function useTheme() {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  const toggle = () => setTheme((t) => { const n = t === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('theme', n); } catch { /* blocked */ } return n; });
  return [theme, toggle];
}

export function useCopy() {
  const [state, setState] = useState('');
  const timer = useRef();
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); setState('Copied'); } catch { setState('Select the text and copy it'); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState(''), 3000);
  };
  return [state, copy];
}

export const SITE = 'https://iqrar-rizvi.github.io';

// The top of every tool page: the title, one line saying what it does, a quiet row of facts and links, then the quick actions on one row.
export function Bar({ meta, children }) {
  return (
    <>
      <header className="page-head">
        <h1 tabIndex={-1}>{meta.title}</h1>
        {meta.intro && <p className="intro">{meta.intro} {meta.how}</p>}
        <div className="head-row">
          <p className="sub">{meta.sub}</p>
          <div className="bar"><div className="actions" role="group" aria-label="Quick actions">{children}</div></div>
        </div>
        <p className="meta-row">
          <a href={`${SITE}/apps/${meta.slug}/`} target="_blank" rel="noopener">How it decides, how it was checked and its limits <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a>
          <a href={meta.source.href} target="_blank" rel="noopener">Based on {meta.source.label} <span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a>
        </p>
      </header>
    </>
  );
}

export function Ring({ value, max, label, size = 170 }) {
  const r = 54, c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 140 140" width={size} height={size} role="img" aria-label={label}>
      <circle className="track" cx="70" cy="70" r={r} />
      <circle className="val" cx="70" cy="70" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - value / max)} />
      <text x="70" y="76" fontSize="34" fontWeight="700">{value}</text>
      <text x="70" y="98" fontSize="13">{`of ${max}`}</text>
    </svg>
  );
}
