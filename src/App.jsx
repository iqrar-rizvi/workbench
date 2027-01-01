import { useEffect, useRef, useState } from 'react';
import { useTheme, useCopy, SITE } from './ui.jsx';
export { SITE };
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
import StoryReadiness from './apps/story-readiness/App.jsx';
import { META as storyMeta } from './apps/story-readiness/logic.mjs';
import FormLinter from './apps/form-linter/App.jsx';
import { META as lintMeta } from './apps/form-linter/logic.mjs';
import EvidencePack from './apps/evidence-pack/App.jsx';
import { META as packMeta } from './apps/evidence-pack/logic.mjs';
import SlotAudit from './apps/slot-audit/App.jsx';
import { META as slotMeta } from './apps/slot-audit/logic.mjs';
import ShardBalancer from './apps/shard-balancer/App.jsx';
import { META as shardMeta } from './apps/shard-balancer/logic.mjs';
import TestDiagram from './apps/test-diagram/App.jsx';
import { META as diagramMeta } from './apps/test-diagram/logic.mjs';
import WorkflowHygiene from './apps/workflow-hygiene/App.jsx';
import { META as hygieneMeta } from './apps/workflow-hygiene/logic.mjs';
import SortComparison from './apps/sort-comparison/App.jsx';
import { META as sortMeta } from './apps/sort-comparison/logic.mjs';
import ShadowComparator from './apps/shadow-comparator/App.jsx';
import { META as shadowMeta } from './apps/shadow-comparator/logic.mjs';

export const HUB = 'Workbench';
export const NOTE = 'Built with Claude and reviewed by me using mock examples; nothing you enter leaves this device. Small tools paired with my training, enablement, and QA work, each backed by rule tests.';

const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{d}</svg>;
const SOCIAL = [
  ['LinkedIn', 'linkedin', 'https://www.linkedin.com/in/iqrar-rizvi'],
  ['Instagram', 'instagram', 'https://www.instagram.com/iqrar.rizvi.ai/'],
  ['X', 'x', 'https://x.com/iqrar_rizvi_ai'],
  ['GitHub', 'github', 'https://github.com/rizvihiqrar'],
];

// The address is not in the page until a small sum is answered, as on the portfolio.
function Mailbox({ onClose }) {
  const [sum] = useState(() => [2 + Math.floor(Math.random() * 7), 2 + Math.floor(Math.random() * 7)]);
  const [ans, setAns] = useState('');
  const [addr, setAddr] = useState('');
  const [err, setErr] = useState('');
  const [copied, copy] = useCopy();
  const submit = (e) => {
    e.preventDefault();
    if (parseInt(ans, 10) === sum[0] + sum[1]) { setErr(''); setAddr(atob('aXFyYXIuaC5yaXp2aStwb3J0Zm9saW9AZ21haWwuY29t')); } else { setErr('Not quite. Try again.'); setAns(''); document.getElementById('mail-ans')?.focus(); }
  };
  return (
    <div className="mailbox" role="region" aria-label="Email address" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      {addr ? (
        <p className="row"><span className="addr">{addr}</span><button type="button" className="btn small" onClick={() => copy(addr)}>Copy</button><span role="status">{copied}</span><button type="button" className="btn small" onClick={onClose}>Close</button></p>
      ) : (
        <form onSubmit={submit} className="row" aria-describedby="mail-why">
          <span id="mail-why">One quick sum shows the email address and keeps spam bots out.</span>
          <label htmlFor="mail-ans">What is {sum[0]} + {sum[1]}?</label>
          <input id="mail-ans" aria-invalid={err ? 'true' : undefined} inputMode="numeric" autoComplete="off" value={ans} onChange={(e) => setAns(e.target.value)} autoFocus />
          <button type="submit" className="btn small">Verify</button>
          <button type="button" className="btn small" onClick={onClose}>Cancel</button>
          <span role="status" className="err">{err}</span>
        </form>
      )}
    </div>
  );
}

// The same device preview as the portfolio: on a wide screen the page is shown again in a frame as wide as a phone, an Android or a tablet.
const SIZES = [['Phone', 390], ['Android', 360], ['Tablet', 820]];
function DevicePreview({ theme }) {
  const [on, setOn] = useState(false);
  const [size, setSize] = useState(0);
  const [top, setTop] = useState(68);
  const frame = useRef();
  const btn = useRef();
  const close = () => {
    let there;
    try { there = frame.current?.contentWindow.location.href; } catch { /* a frame on another address stays put */ }
    setOn(false);
    // Links followed inside the frame carry over: the desktop view opens on the page you reached.
    if (there && there !== 'about:blank' && there !== location.href) location.href = there; else btn.current?.focus();
  };
  useEffect(() => {
    document.documentElement.classList.toggle('dv-on', on);
    if (!on) return undefined;
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const narrow = matchMedia('(max-width:899px)');
    const gone = (m) => { if (m.matches) setOn(false); };
    addEventListener('keydown', esc);
    narrow.addEventListener('change', gone);
    return () => { removeEventListener('keydown', esc); narrow.removeEventListener('change', gone); document.documentElement.classList.remove('dv-on'); };
  });
  // The theme button keeps working while the preview is open: the frame follows it.
  useEffect(() => { try { frame.current?.contentDocument?.documentElement.setAttribute('data-theme', theme); } catch { /* not reachable */ } }, [theme, on]);
  const label = on ? 'Back to desktop view' : 'Preview on a phone';
  return (
    <>
      <button type="button" id="device" className="icon-btn" ref={btn} aria-label={label} title={label} onClick={() => { if (on) close(); else { scrollTo(0, 0); setTop(document.querySelector('header.site').getBoundingClientRect().bottom); setOn(true); } }}>
        <Icon d={on ? ICONS.desk : ICONS.phone} />
      </button>
      {on && (
        <div id="devpane" style={{ top }}>
          <div className="dbar" role="group" aria-label="Preview size">
            {SIZES.map(([n, w], i) => <button key={n} type="button" className="dsz" aria-pressed={i === size} onClick={() => setSize(i)}>{n} {w}</button>)}
          </div>
          <div className="dstage"><iframe ref={frame} className="dframe" src={location.href} style={{ width: SIZES[size][1] }} title={`This page at ${SIZES[size][1]} pixels wide (${SIZES[size][0]})`} /></div>
        </div>
      )}
    </>
  );
}

const ICONS = {
  phone: <><rect x="6.5" y="2.5" width="11" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></>,
  desk: <><rect x="2.5" y="4" width="19" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />,
  back: <path d="M15 5l-7 7 7 7" />,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  linkedin: <><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M8 10.5V16M8 7.6v.1M12 16v-5.5M12 13c0-1.6 1-2.5 2.3-2.5S16.5 11.4 16.5 13v3" /></>,
  instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5v.01" /></>,
  x: <path fill="currentColor" stroke="none" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />,
  github: <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 00-1.3-3.2 4.2 4.2 0 00-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 00-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 00-.1 3.2A4.6 4.6 0 004 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />,
};

// The apps shown in the hub and the menu. Each entry is { meta: { slug, title, intro, how, source }, Comp, menu, blurb, chips, verdict, out, outValue } (the card shows the blurb, a preview strip of the chips with a sample verdict, and the output line).
// The first three apps are parked: their code is kept in /archive and nothing here imports it.
const APPS = [
  { section: 'support', meta: routerMeta, Comp: Router, menu: 'Escalation Router', blurb: 'Test where support tickets go, and why.', chips: ['Ticket', 'Rules', 'Route'], out: 'Exports', outValue: '.md' },
  { section: 'ops', meta: enrichMeta, Comp: Enrichment, menu: 'Alert Enrichment', blurb: 'Add the customer, plan, and recent tickets to an alert.', chips: ['Alert', 'Customer', 'Tickets'], out: 'Exports', outValue: '.md' },
  { section: 'ops', meta: deliveryMeta, Comp: DeliveryMetrics, menu: 'AI Delivery Metrics', blurb: 'Compare delivery numbers for changes with and without AI help.', chips: ['Changes', 'Numbers', 'Compare'], out: 'Exports', outValue: '.md' },
  { section: 'support', meta: claimMeta, Comp: ClaimFinder, menu: 'Repeated Claim Finder', blurb: 'Find claims your docs repeat, and the copies that drifted.', chips: ['Pages', 'Claims', 'Drift'], out: 'Exports', outValue: '.md' },
  { section: 'ops', meta: omitMeta, Comp: OmittedSteps, menu: 'Omitted-Step Finder', blurb: 'Find pages that promise an outcome but leave out a step.', chips: ['Claims', 'Pages', 'Steps'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: storyMeta, Comp: StoryReadiness, menu: 'Story Readiness', blurb: 'Score a ticket on nine things before the team starts.', chips: ['Story', 'Nine checks', 'Gaps'], out: 'Exports', outValue: '.md' },
  { section: 'ops', meta: lintMeta, Comp: FormLinter, menu: 'Form Template Linter', blurb: 'Check a print form for a logo, real fields, one font, and a page number.', chips: ['Template', 'Fields', 'Four checks'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: packMeta, Comp: EvidencePack, menu: 'Test Evidence Pack', blurb: 'Turn test results and screenshots into one PDF.', chips: ['Results', 'Screenshots', 'PDF'], out: 'Exports', outValue: '.pdf + .md' },
  { section: 'ops', meta: slotMeta, Comp: SlotAudit, menu: 'Image and Icon Slot Audit', blurb: 'Check image and icon slots for labels, size, shape, repeats and use.', chips: ['Slots', 'Rules', 'Worst first'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: shardMeta, Comp: ShardBalancer, menu: 'Duration-Balanced Shards', blurb: 'Split tests into shards that finish together and see the time saved.', chips: ['Durations', 'Shards', 'Saved'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: diagramMeta, Comp: TestDiagram, menu: 'Tests as Diagrams', blurb: 'Draw test steps or titles as a flow diagram with a text version.', chips: ['Steps', 'Diagram', 'Mermaid'], out: 'Exports', outValue: '.svg + .md' },
  { section: 'ops', meta: hygieneMeta, Comp: WorkflowHygiene, menu: 'Workflow Hygiene Check', blurb: 'Find issues with no owner, stale work or a missing resolution.', chips: ['Export', 'Seven checks', 'Worst first'], out: 'Exports', outValue: '.md' },
  { section: 'ops', meta: sortMeta, Comp: SortComparison, menu: 'Sort-Option Comparison', blurb: 'Did one sort order really do better, or is it noise?', chips: ['Clicks', 'Ratings', 'Noise check'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: shadowMeta, Comp: ShadowComparator, menu: 'Shadow-Mode Comparator', blurb: 'Compare a new version with the old and see only the differences.', chips: ['Two lists', 'Differences', 'By kind'], out: 'Exports', outValue: '.md' },
  { section: 'release', meta: gateMeta, Comp: Gate, menu: 'Release Gate', blurb: 'Check smoke, contract, and a11y for a release call.', chips: ['Smoke', 'Contract', 'a11y'], verdict: 'GO', out: 'Verdict', outValue: 'GO / NO-GO' },
  { section: 'release', meta: triageMeta, Comp: Triage, menu: 'Release Triage', blurb: 'Paste a changelog to draft a triage brief.', chips: ['Markdown', 'Prompt'], out: 'Exports', outValue: '.md + prompt' },
  { section: 'release', meta: planMeta, Comp: TestPlan, menu: 'Release Test Plan', blurb: 'Paste release notes to get a regression checklist.', chips: ['Notes', 'Areas', 'Checks'], out: 'Exports', outValue: '.md' },
];

// The three groups, in the order they show in the left list and on the hub. The pill says where the work comes from, as on the portfolio.
const SECTIONS = [
  { id: 'release', title: 'Release', sub: 'Check a story and a release, brief it, plan its tests, pack the proof, split the shards, draw the tests and compare versions.', origin: 'Portfolio', order: ['story-readiness', 'release-triage', 'release-gate', 'release-test-plan', 'test-evidence-pack', 'duration-balanced-shards', 'tests-as-diagrams', 'shadow-mode-comparator'] },
  { id: 'support', title: 'Support', sub: 'Route support tickets and find repeated claims.', origin: 'Portfolio', order: ['escalation-router', 'claim-finder'] },
  { id: 'ops', title: 'Ops & AI', sub: 'Enrich alerts, find missing steps, lint form templates, audit image slots, check workflow hygiene, compare sort orders, and compare delivery numbers.', origin: 'Portfolio', order: ['alert-enrichment', 'omitted-steps', 'form-template-linter', 'image-icon-slot-audit', 'workflow-hygiene-check', 'sort-option-comparison', 'delivery-metrics'] },
].map((g) => ({ ...g, apps: APPS.filter((a) => a.section === g.id).sort((a, b) => g.order.indexOf(a.meta.slug) - g.order.indexOf(b.meta.slug)) }));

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
  const [mail, setMail] = useState(false);
  const mailBtn = useRef();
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
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.querySelector('main h1')?.focus(); }}>Skip to Content</a>
      <header className="site"><div className="hr">
        <p className="brand"><a href={`${SITE}/`}>Iqrar Rizvi</a></p>
        <div className="ic">
          <button type="button" className="icon-btn" ref={mailBtn} onClick={() => setMail((m) => !m)} aria-expanded={mail} aria-label="Show email address" title="Email"><Icon d={ICONS.mail} /></button>
          {SOCIAL.map(([name, key, href]) => (
            <a key={key} className="icon-btn" href={href} target="_blank" rel="noopener" aria-label={`${name} (opens in a new tab)`} title={name}><Icon d={ICONS[key]} /></a>
          ))}
          <DevicePreview theme={theme} />
          <button type="button" className="icon-btn" onClick={toggle} aria-label={label} title={label}><Icon d={ICONS[theme === 'dark' ? 'sun' : 'moon']} /></button>
        </div>
      </div>{mail && <Mailbox onClose={() => { setMail(false); mailBtn.current?.focus(); }} />}</header>
      <div className="layout">
      <nav className="rail" aria-label="Workbench">
        <a className="item" href={`${SITE}/`}>Portfolio</a>
        <ul>
          <li><a className="item" href="#/" aria-current={!slug ? 'page' : undefined}>Workbench</a></li>
        </ul>
        {SECTIONS.map((g) => (
          <div key={g.id} className="grp" role="group" aria-label={`${g.title} tools`}>
            <p className="rail-h">{g.title}</p>
            <ul>
              {g.apps.map((p) => (
                <li key={p.meta.slug}><a className="item" href={`#/${p.meta.slug}`} aria-current={p.meta.slug === slug ? 'page' : undefined}>{p.menu}</a></li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <main id="main">
        {!app && <h1 className="page-h" tabIndex={-1}>{title}</h1>}
        {!app && !parked && !unknown && <p className="sub-l"><span>{APPS.length} browser tools · zero data uploaded</span><span className="live"><i aria-hidden="true" />Runs locally</span></p>}
        {!app && !parked && !unknown && <p className="prov-note">{NOTE}</p>}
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
                {SECTIONS.map((g) => (
                  <section key={g.id} className="grp-hub" aria-label={`${g.title} tools`}>
                    <h2>{g.title}</h2>
                    <p className="sub-l"><span>{g.sub}</span><span className="origin">{g.origin}</span></p>
                    <ul className="cards">
                      {g.apps.map(({ meta, blurb, chips, verdict, out, outValue }) => (
                    <li key={meta.slug}><a href={`#/${meta.slug}`}><b>{meta.title}</b><span className="d">{blurb}</span><span className="strip" aria-hidden="true">{chips.map((c, i) => <span key={c} className="chip">{c}{i < chips.length - 1 && <i>·</i>}</span>)}{verdict && <><i>→</i><span className="go-v">{verdict}</span></>}</span><span className="meta"><span className="out"><em>{out}:</em> {outValue}</span><i className="go" aria-hidden="true">Open →</i></span></a></li>
                  ))}
                    </ul>
                  </section>
                ))}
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
      <footer className="foot"><p>© 2026 Iqrar Rizvi. All rights reserved.</p></footer>
    </div>
  );
}
