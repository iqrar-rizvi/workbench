<a href="https://iqrar-rizvi.github.io/"><img src="docs/assets/banner.svg" alt="Workbench: browser tools for training, enablement and testing work." width="100%"></a>

# Workbench

Small tools that go with my training, enablement and testing work, built to feel like real apps: a slim top bar, split-pane workspaces with live results, work kept on your device and an install button for your phone or desktop. Each one runs in the browser with no account and no server, and each has tests for every rule it applies. Every example is mock data, and nothing typed into an app leaves your device.

**[Technical guide →](TECHNICAL.md)** · **[Open the apps →](https://iqrar-rizvi.github.io/workbench/)** · **[Portfolio →](https://iqrar-rizvi.github.io/)**

Built with Claude (an AI assistant) and reviewed by me.

## Start here

- **What it is:** Small browser tools for training, enablement and testing work, such as a release gate, a triage brief and a test plan from release notes.
- **Open first:** [the live apps](https://iqrar-rizvi.github.io/workbench/)
- **Run it:** `npm ci && npm run dev`

## The Apps

| App | What it does |
|---|---|
| Story Readiness | Paste a ticket or user story (or several, each starting with a line like === Story name ===) and see which of nine things it says and which it leaves out: actor, goal, acceptance criteria, scope, triggers, data, errors, integrations and security. Each found one shows the line that matched; each missing one asks its question. A story is Ready at 7 of 9 or more with an actor, a goal and acceptance criteria; the worst story comes first; Copy Markdown or download the report |
| Release Triage | Paste a release summary, pick who is affected, and get a checklist of the release note, KB update, support macro and training note it needs, with Copy Markdown and a prompt to paste into Gemini |
| Release Gate | Load real Playwright JSON or JUnit XML results (or type them) and get a GO or NO-GO verdict, the reasons it is blocked, and a saved record of who decided and why, with an override reason when a NO-GO ships; the limits for failed and flaky tests are a policy you can change |
| Release Test Plan | Paste release notes and get a regression checklist: each change is matched to an area by keywords you can edit, given checks for its kind of change (new, change, fix or removal), and anything that matches no area is listed for a person; Copy Markdown or download it as a .md file |
| Test Evidence Pack | Paste or load test results (Playwright JSON, JUnit XML, or plain lines like Passed \| Test name \| proof) and add screenshots, and get one PDF with a summary page and a page for each test: its name, a status tag (Passed, Failed, Flaky or Skipped, a word as well as a colour), the proof text, and the screenshot whose file name contains the test name; Copy Markdown for the same summary. The PDF is built in the browser with no library and nothing is uploaded |
| Duration-Balanced Shards | Paste test names with how long each takes (850ms, 12.5s, 1m 30s or plain seconds), choose 1 to 20 shards, and get the tests split longest-first so the shards finish together; it shows each shard's total time beside a plain split by test count, the gap between the slowest and fastest shard, and the wall-clock time saved, and says when one long test sets the floor no split can beat; Copy Markdown or download the report |
| Tests as Diagrams | Paste the steps of one test (a line ending in ? is a decision, a line starting No: is its other branch) or a list of test titles with > between the levels, and get a flow diagram drawn as plain SVG, the same diagram as Mermaid text, and a written version of it for anyone who cannot see the picture; Copy Mermaid, Copy Markdown, download the .svg or the .md |
| Shadow-Mode Comparator | Paste or load what an old and a new version answered for the same requests (request id, result) and see only the requests that differ, grouped as changed result, number that moved (with a tolerance you set), missing from the new version, only in the new version and formatting only, with the most common changes counted; Copy Markdown or download the report. Lines may be in any order, and it does not say which version is right |
| Escalation Router | Write support routing rules as a table, enter a ticket (text, severity, plan, starting tier) and see its route tier by tier, the rule that decided each step, every other rule that also fit, a loop between tiers (it stops and holds the ticket), and problems in the rules themselves (a rule with nowhere to send, a rule hidden by an earlier one, a possible loop); Copy Markdown or download a routing record |
| Repeated Claim Finder | Paste several docs pages (each starting with a line like === Page name ===) and find the sentences that appear on more than one page, and the drifted copies where one page adds a condition (if, unless, only, after, when, within and similar) that the other leaves out; Copy Markdown or download the report. The same rules run as a read-only check on the Success Enablement Playbook guides |
| Alert Enrichment | Paste an alert and see who it is about (the customer is found by account number first, then by name), their plan and response time, their recent tickets with the ones that share a word with the alert marked related, and a first step from the first rule that fits; the customers and tickets are two small tables you edit on the page; Copy Markdown or download the enriched alert |
| Omitted-Step Finder | Write a small claims list (a When line, then a Needs line for each step) and paste your docs pages; every page that makes the claim is checked for each step, said on one line of the page or covered by a link to a page that says it, and the pages that leave a step out come first; Copy Markdown or download the report. The same check runs as a script on the playbook guides. |
| Form Template Linter | Paste print form templates (HTML with {{placeholders}}) and the list of fields your data has, and see four checks for each: a logo, only fields that exist, one font family and a page number ({{page}} or a CSS counter; a written-out Page 1 of 2 fails). Each fail says what to fix, a rule with nothing to compare says Not Applicable, and the worst template comes first; Copy Markdown or download the report |
| Image and Icon Slot Audit | Paste one line for each image or icon slot (name, kind, file, size, alt text or label, used) and your size rules (smallest, largest and shape for each kind), and see the worst slots first: no alt text or label (decorative is allowed on an image), a size outside the range, the wrong shape (2% either way), a file shared with another slot, a kind with no rule, or a slot marked not used; Copy Markdown or download the report. It checks the pasted text only: nothing is opened or measured |
| Workflow Hygiene Check | Paste an issue export as CSV (or load the file) and see, worst first, the issues that are in progress with no owner, in progress for longer than a limit you set, done with no resolution, open with a resolution, missing a required field you name, carrying dates that cannot be right, or sharing a key with another row; it reads Jira-style and Linear-style columns by name, says which checks it could not run when a column is missing, and uses the newest date in the export as today unless you give one; Copy Markdown or download the report. It reads the exported text only: nothing is fetched or changed |
| Sort-Option Comparison | Paste how many people saw each of two sort orders and how many clicked (or one rating for each answer) and get both results side by side, the gap with its 95% range, the chance of a gap that big if the two orders were really equal, and a plain answer: bigger than noise, could be noise (with how many views would settle it), or too little data; Copy Markdown or download the report. It says nothing about why one order did better |
| AI Delivery Metrics | Paste a table of finished changes (AI-assisted yes or no, days to merge, and optionally review rounds, lines changed and fixed within 7 days) and see the middle number for each, side by side for changes with and without AI help, each marked Lower, Higher or About the same (within 10%); a group of fewer than 5 changes is shown but not compared, and the page never says AI is the cause; Copy Markdown or download the report. |

Story Readiness, Release Triage, Release Gate, Release Test Plan, Test Evidence Pack, Duration-Balanced Shards, Tests as Diagrams, Shadow-Mode Comparator, Escalation Router, Repeated Claim Finder, Alert Enrichment, Omitted-Step Finder, Form Template Linter, Image and Icon Slot Audit, Workflow Hygiene Check, Sort-Option Comparison and AI Delivery Metrics are plain, deterministic tools, not AI: the same input always gives the same answer. The type of a change (fix, new feature, removal) is read from the opening verb of the summary; a second clause that removes something makes it a removal. With no opening verb, keywords decide, and a removal word wins over a fix or a new feature. Release Triage only builds a prompt to paste into Gemini; nothing is sent anywhere, and no AI is called. Release Gate can read real result files: Playwright JSON and JUnit XML, one file for each check, or pasted text. They are read in the browser and never uploaded. Release Triage is still typed by hand.

Story Readiness, Release Triage, Release Gate, Release Test Plan, Test Evidence Pack, Duration-Balanced Shards, Tests as Diagrams, Shadow-Mode Comparator, Escalation Router, Repeated Claim Finder, Alert Enrichment, Omitted-Step Finder, Form Template Linter, Image and Icon Slot Audit, Workflow Hygiene Check, Sort-Option Comparison and AI Delivery Metrics open with a worked example, with Clear and Try Another Example beside it. The first three apps (Rubric Calculator, Release-to-KB Issue Previewer, Bug Ticket Completeness Checker) are parked: their code, tests and pictures are kept in [archive/](archive/), and their old links show a calm "Parked for now" page.

## Run It

```bash
npm ci
npm run dev        # http://127.0.0.1:4173/workbench/
```

## At a Glance

- React and Vite, built to plain static files and served by GitHub Pages
- Drafts and saved learners kept in the browser on your device, never sent anywhere
- Installable on a phone or desktop, and opens again with no network
- Light and Dark, following the device and remembered
- Keyboard and screen reader friendly; axe finds no serious problems in either theme
- Works at 390px wide with no sideways scroll
- Each page is tested to send no request off the device
- Rules, edge cases and a deliberate break for each app in [TECHNICAL.md](TECHNICAL.md)

## License

All rights reserved.
