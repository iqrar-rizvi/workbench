import { useEffect, useRef, useState } from 'react';
import { useTheme } from './ui.jsx';
import Triage from './apps/release-triage/App.jsx';
import { META as triageMeta } from './apps/release-triage/logic.mjs';
import Gate from './apps/release-gate/App.jsx';
import { META as gateMeta } from './apps/release-gate/logic.mjs';
import TestPlan from './apps/release-test-plan/App.jsx';
import { META as planMeta } from './apps/release-test-plan/logic.mjs';
import Router from './apps/escalation-router/App.jsx';
import { META as routerMeta } from './apps/escalation-router/logic.mjs';
import ClaimFinder from './apps/claim-finder/App.jsx';
import { META as claimMeta } from './apps/claim-finder/logic.mjs';
import Enrichment from './apps/alert-enrichment/App.jsx';
import { META as enrichMeta } from './apps/alert-enrichment/logic.mjs';
import OmittedSteps from './apps/omitted-steps/App.jsx';
import { META as omitMeta } from './apps/omitted-steps/logic.mjs';
import DeliveryMetrics from './apps/delivery-metrics/App.jsx';
import { META as deliveryMeta } from './apps/delivery-metrics/logic.mjs';

export const SITE = 'https://iqrar-rizvi.github.io';
export const HUB = 'Workbench';
export const NOTE = 'Built with Claude and reviewed by me. Every example is invented, and nothing you type leaves this device.';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{d}</svg>;
const ICONS = {
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>,
};

// The apps shown in the hub and the menu. Each entry is { meta: { slug, title, intro, how, source }, Comp, menu, blurb, chips, verdict, out, outValue } (the card shows the blurb, a preview strip of the chips with a sample verdict, and the output line).
// The first three apps are parked: their code is kept in /archive and nothing here imports it.
const APPS = [
  { meta: triageMeta, Comp: Triage, menu: 'Release Triage', blurb: 'Paste a changelog to draft a triage brief.', chips: ['Markdown', 'Prompt'], out: 'Exports', outValue: '.md + prompt' },
  { meta: gateMeta, Comp: Gate, menu: 'Release Gate', blurb: 'Check smoke, contract, and a11y for a release call.', chips: ['Smoke', 'Contract', 'a11y'], verdict: 'GO', out: 'Verdict', outValue: 'GO / NO-GO' },
  { meta: planMeta, Comp: TestPlan, menu: 'Release Test Plan', blurb: 'Paste release notes to get a regression checklist.', chips: ['Notes', 'Areas', 'Checks'], out: 'Exports', outValue: '.md' },
  { meta: routerMeta, Comp: Router, menu: 'Escalation Router', blurb: 'Test where support tickets go, and why.', chips: ['Ticket', 'Rules', 'Route'], out: 'Exports', outValue: '.md' },
  { meta: claimMeta, Comp: ClaimFinder, menu: 'Repeated Claim Finder', blurb: 'Find claims your docs repeat, and the copies that drifted.', chips: ['Pages', 'Claims', 'Drift'], out: 'Exports', outValue: '.md' },
  { meta: enrichMeta, Comp: Enrichment, menu: 'Alert Enrichment', blurb: 'Add the customer, plan and recent tickets to an alert.', chips: ['Alert', 'Customer', 'Tickets'], out: 'Exports', outValue: '.md' },
  { meta: omitMeta, Comp: OmittedSteps, menu: 'Omitted-Step Finder', blurb: 'Find pages that promise an outcome but leave out a step.', chips: ['Claims', 'Pages', 'Steps'], out: 'Exports', outValue: '.md' },
  { meta: deliveryMeta, Comp: DeliveryMetrics, menu: 'AI Delivery Metrics', blurb: 'Compare delivery numbers for changes with and without AI help.', chips: ['Changes', 'Numbers', 'Compare'], out: 'Exports', outValue: '.md' },
];

// Routes of parked apps show a calm page instead of a blank one or an error.
const PARKED = ['rubric-calculator', 'release-issue-previewer', 'bug-ticket-checker'];

function useSlug() {
  const read = () => location.hash.replace(/^#\/?/, '').split('?')[0];
  const [slug, setSlug] = useState(read);
  useEffect(() => { const f = () => setSlug(read()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return slug;
}

export default function App() {
  const slug = useSlug();
  const [theme, toggle] = useTheme();
  const app = APPS.find((a) => a.meta.slug === slug);
  const parked = !app && PARKED.includes(slug);
  const unknown = Boolean(slug) && !app && !parked;
  const about = useRef();
  const opener = useRef();
  const [docked, setDocked] = useState(false);
  // On a wide screen the panel sits beside the page and the page makes room; on a narrow one it slides over a dimmed page.
  const openAbout = (e) => {
    // A second press while it is open closes it (and showModal would throw on a panel that is already open).
    if (about.current.open) { about.current.close(); return; }
    opener.current = e.currentTarget;
    const wide = matchMedia('(min-width:1200px)').matches;
    if (wide) about.current.show(); else about.current.showModal();
    setDocked(wide);
  };
  const closed = () => { setDocked(false); opener.current?.focus(); };
  useEffect(() => {
    if (!docked) return undefined;
    // Escape closes the panel unless a page control used the key (an open list, for example).
    const f = (e) => {
      const at = document.activeElement;
      const mine = at === document.body || about.current.contains(at) || at === opener.current;
      if (e.key === 'Escape' && !e.defaultPrevented && mine) about.current.close();
    };
    // If the window gets narrower than the panel's wide mode, close it rather than leave a squeezed page.
    const mq = matchMedia('(min-width:1200px)');
    const narrow = () => { if (!mq.matches) about.current.close(); };
    addEventListener('keydown', f);
    mq.addEventListener('change', narrow);
    return () => { removeEventListener('keydown', f); mq.removeEventListener('change', narrow); };
  }, [docked]);
  const first = useRef(true);
  const title = app ? app.meta.title : unknown ? 'App not found' : parked ? 'Parked for Now' : HUB;
  useEffect(() => {
    document.title = `${title} | Iqrar Rizvi`;
    if (first.current) { first.current = false; return; }
    document.querySelector('main h1')?.focus();
    scrollTo(0, 0);
  }, [slug, title]);
  const label = theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  return (
    <div className={`shell${docked ? ' drawer-open' : ''}`}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector('main h1')?.focus(); }}>Skip to Content</a>
      <header className="site"><div className="hr">
        <p className="brand"><a href={`${SITE}/`}>Iqrar Rizvi</a><span className="sep" aria-hidden="true">/</span><a className="here" href="#/">Workbench</a></p>
        <div className="ic">
          <button type="button" className="icon-btn" onClick={openAbout} aria-label="Page info" title="Page info"><Icon d={ICONS.info} /></button>
          <button type="button" className="icon-btn" onClick={toggle} aria-label={label} title={label}><Icon d={ICONS[theme === 'dark' ? 'sun' : 'moon']} /></button>
        </div>
      </div></header>
      <div className="layout">
      <nav className="rail" aria-label="Workbench">
        <a className="item" href={`${SITE}/`}>Portfolio</a>
        <button type="button" className="item" onClick={openAbout}>About</button>
        <p className="rail-h">Workbench</p>
        <ul>
          <li><a className="item" href="#/" aria-current={!slug ? 'page' : undefined}>Overview</a></li>
          {APPS.map((p) => (
            <li key={p.meta.slug}><a className="item" href={`#/${p.meta.slug}`} aria-current={p.meta.slug === slug ? 'page' : undefined}>{p.menu}</a></li>
          ))}
        </ul>
      </nav>

      <main id="main">
        {!app && <h1 className="page-h" tabIndex={-1}>{title}</h1>}
        {!app && !parked && !unknown && <p className="sub-l"><span>Interactive QA and release tools that run locally in your browser.</span><span className="origin">Portfolio</span></p>}
        {parked ? (
            <section className="card" data-testid="parked">
              <h2>Parked for now</h2>
              <p>This app is resting while a new set of tools is designed.</p>
              <div className="row"><a className="btn" href="#/">Back to Workbench</a></div>
            </section>
          ) : unknown ? (
            <section className="card" data-testid="not-found">
              <h2>That app does not exist</h2>
              <p>There is no app at <code>#/{slug}</code>. Pick one from the menu, or go back to the hub.</p>
              <div className="row"><a className="btn" href="#/">Back to Workbench</a></div>
            </section>
          ) : app ? <app.Comp /> : (
            APPS.length ? (
              <>
                <ul className="cards">
                  {APPS.map(({ meta, blurb, chips, verdict, out, outValue }) => (
                    <li key={meta.slug}><a href={`#/${meta.slug}`}><b>{meta.title}</b><span className="d">{blurb}</span><span className="strip" aria-hidden="true">{chips.map((c, i) => <span key={c} className="chip">{c}{i < chips.length - 1 && <i>·</i>}</span>)}{verdict && <><i>→</i><span className="go-v">{verdict}</span></>}</span><span className="meta"><span className="out"><em>{out}:</em> {outValue}</span><i className="go" aria-hidden="true">Open →</i></span></a></li>
                  ))}
                </ul>
              </>
            ) : (
              <section className="card" data-testid="hub-empty">
                <h2>A new set of tools is on the way</h2>
                <p>Small tools for enablement, training and operations work, each on one screen. They run in your browser and keep your work on this device.</p>
                <div className="row"><a className="btn" href={`${SITE}/`}>Back to the Portfolio</a></div>
              </section>
            )
          )}
      </main>
      </div>
      <footer className="foot"><p className="saved-dot"><i aria-hidden="true" />Saved on this device only</p><p>© 2026 Iqrar Rizvi. All rights reserved.</p></footer>


      <dialog ref={about} className="drawer" onClose={closed} aria-labelledby="about-t" onClick={(e) => { const r = about.current.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) about.current.close(); }}>
        <div className="drawer-h">
          <h2 id="about-t">About {title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" autoFocus onClick={() => about.current.close()}><Icon d={ICONS.close} /></button>
        </div>
        <ul className="tags" aria-label="At a glance"><li>Runs Locally</li><li>No Sign-in</li><li>Example Data</li></ul>
        <p className="note">{NOTE}</p>
        {app ? (
          <>
            <p>{app.meta.intro}</p>
            <p>{app.meta.how}</p>
            <ul className="links">
              <li><a href={`${SITE}/apps/${app.meta.slug}/`}>How it decides, how it was checked and its limits <span aria-hidden="true">↗</span></a></li>
              <li><a href={app.meta.source.href}>Based on {app.meta.source.label} <span aria-hidden="true">↗</span></a></li>
            </ul>
          </>
        ) : <p>Small tools that go with my training, enablement and testing work. Each one has tests for every rule it applies.</p>}
      </dialog>
    </div>
  );
}
