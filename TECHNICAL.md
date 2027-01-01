# Technical Guide

[← Back to overview](README.md)

- [Layout](#layout)
- [How Release Triage Decides](#how-release-triage-decides)
- [Parked Apps](#parked-apps)
- [Checks](#checks)
- [Adding an app](#adding-an-app)
- [Hosting and install](#hosting-and-install)

## Layout

```
index.html                         Vite entry
src/main.jsx                       starts React and registers the service worker
src/App.jsx                        the shell: a header (Iqrar Rizvi, icons and theme; no info button), a left list (Portfolio, Workbench, then the tools under three group headings: Release, Support, Ops & AI, the same labels and order as the portfolio card), the tool page opens with its own About block; the hub has the note under the heading, an 882px workspace, a quiet footer line, the launcher (cards with a preview strip), and a small hash router with a parked card and a not-found card
src/ui.jsx                         shared pieces: saved state, theme, copy, the workspace header (breadcrumb with the page title, then the quick actions), score ring
src/apps/<slug>/                   where a live app goes: logic.mjs (the rules, plain functions) and App.jsx (the screen)
src/styles.css                     one stylesheet, Light and Dark, the same tokens as the portfolio (Roboto, #0e1013 page, #15181d cards, #232832 hairlines, a coral accent, emerald for pass and go, red for fail)
src/img/                           the card pictures of live apps
public/                            manifest, service worker, icons
tests/triage.spec.js               the checklist rules, the screen, accessibility, phone width, no outgoing requests
tests/plan.spec.js                 Release Test Plan: reading the notes, matching areas, the area list, the checks, the Markdown, the screen (62 runs on two browsers)
tests/router.spec.js              Escalation Router: the rules, loops, overlaps, missing fields, the rules check, the screen (86 runs on two browsers)
tests/alert.spec.js               Alert Enrichment: finding the customer, severity, response time, recent tickets, the first step, the tables, the screen (see the test count in CI)
tests/delivery.spec.js            AI Delivery Metrics: reading the table, the medians, the words, small groups, the screen (see the test count in CI)
tests/story.spec.js               Story Readiness: the nine word rules, the score and the verdict, limits, the Markdown, the screen (52 runs on two browsers)
tests/linter.spec.js              Form Template Linter: the four checks, the field list, fonts and page numbers, limits, the Markdown, the screen (62 runs on two browsers)
tests/evidence.spec.js            Test Evidence Pack: reading three result formats, matching screenshots, the PDF read back byte by byte, the screen and its download (60 runs on two browsers)
tests/slots.spec.js               Image and Icon Slot Audit: the rule and slot readers, the six findings, worst first, limits, the Markdown, the screen (74 runs on two browsers)
tests/shards.spec.js              Duration-Balanced Shards: reading durations, longest-first and the usual split, the saving, the floor, 200 mock lists, the screen (56 runs on two browsers)
tests/diagram.spec.js             Tests as Diagrams: steps, decisions and titles, the SVG read back by the browser, escaping, the Mermaid text, the written version, the screen (68 runs on two browsers)
tests/hygiene.spec.js             Workflow Hygiene Check: reading CSV and dates, the seven checks, the as-of date, missing columns, limits, the Markdown, loading a file, the screen (72 runs on two browsers)
tests/sortcompare.spec.js         Sort-Option Comparison: the normal curve, reading clicks and ratings, hand-worked z-tests, the three answers, limits, the Markdown, the screen (60 runs on two browsers)
tests/shadow.spec.js              Shadow-Mode Comparator: reading results, the five kinds of difference, the tolerance, common changes, long groups, limits, the Markdown, loading two files, the screen (58 runs on two browsers)
tests/omitted.spec.js             Omitted-Step Finder: the claims list, reading pages, word matching, links, the findings, limits, the screen (see the test count in CI)
tests/claims.spec.js              Repeated Claim Finder: reading pages, repeated and drifted claims, limits, the screen (see the test count in CI)
tests/shell.spec.js                the header, the flat left list and footer, the launcher cards, the portfolio look, parked and unknown routes, theme, the three sections and their pills, the note and the About block, install, accessibility, phone width, no outgoing requests
archive/                           the three parked apps: apps/, img/ and tests/apps.spec.js (not built, not run)
```

Apps are addressed by hash (`#/rubric-calculator`), so GitHub Pages needs no server rules. The site is built with the base `/workbench/`.

## How Release Triage Decides

Four pieces of writing, each needed by certain readers: the release note (customers), the KB article update (customers or support), the support macro (support) and the training note (support or operations). The type of change is found from the summary's words, first match wins: removal, then fix, then new feature, then plain change, so a removal is never read as a fix. A piece that is not needed is listed under Skip with the reason. An empty summary or no one picked gives no checklist. The rules are plain functions in `logic.mjs`, so the same input always gives the same answer.

The checklist also builds a plain text prompt (`prompt` in `logic.mjs`) that lists the release summary, who is affected and only the pieces that are needed, and tells the reader of the prompt to use only those facts. The Copy Prompt button copies it to the clipboard. A collapsed Preview prompt panel under the copy buttons shows the same text, so you can read it before you paste it; it stays open between edits and is hidden when there is no checklist. The app makes no network request: you paste the prompt into Gemini yourself. The decision of what to write stays rule based.

## How Release Test Plan Decides

The notes are read one line at a time (`parseNotes`). Bullets, numbers and Markdown marks are taken off, blank lines and rules are skipped, a heading such as Added, Changed, Fixed, Removed, Deprecated or Security sets the kind of every line under it, and a heading or a `Release 1.9.2` line that names a version becomes the title. With no heading the kind is read from the line by the same rule Release Triage uses (`kindOf`), so a removal is never read as a fix. A heading always wins over the words in the line.

Each line is matched to the areas in the list. An area is a name and some keywords; the name is a keyword too. A keyword matches the start of a word (case ignored, any run of spaces in a multi-word keyword), so `report` finds reports and reporting but not support, and `tax` does not find syntax. Keywords are plain text, never patterns. A line can match several areas and is then planned under each, but counted once. A line that matches nothing is never dropped: it goes under Needs a Person.

Every area that has a change gets one smoke check, and every change gets checks for its kind: new feature 2 (use it, bad input), change 2 (before and after, something saved earlier), fix 2 (repeat the bug, the neighbour) and removal 3 (it is gone, the replacement works, old data). Each check says why. The order follows the area list, not the order of the notes, and the same notes and areas always give the same plan.

Limits, each said in the plan when it applies: 20,000 characters, 60 changes, 300 characters a line, 20 areas, 20 keywords an area, 40 characters in a name. A saved draft that was edited by hand, or is not JSON, still opens: unusable area rows are dropped and counted. Nothing is sent anywhere; Copy Markdown and Download .md only write text on this device.

## How Escalation Router Decides

A ticket has text, a severity (Low, Medium, High, Critical, or not set), a plan (Free, Standard, Business, or not set) and a starting tier. A rule has an optional tier it applies at, an optional lowest severity, an optional plan, optional keywords and a tier to send to. A blank box means any.

A rule fits when the ticket is at its tier (names compared without regard to case or extra spaces), at least as severe (the boundary fits), on its plan, and its text contains one of the keywords at the start of a word (case ignored, any language). A ticket with no severity or no plan cannot fit a rule that asks for one, and the page says which rules that affects. Rules are read from the top and the first one that fits decides; every other rule that fits is listed with whether it would send the ticket somewhere else. The route stops when no rule fits, when the rule keeps the ticket where it is, or when the rule would send it to a tier it has already been to: that is a loop, and the ticket is held at the last tier. Keywords that were typed but are all unusable (under 2 or over 40 characters) make a rule that never fits, never one that fits everything.

`checkRules` looks at the rules alone: a rule with nowhere to send, a rule hidden by an earlier rule (the earlier one fits everything the later one fits, with keywords compared as word starts), and a possible loop (following the tiers named by the rules leads back to the start). Keywords match the start of a word, as in Release Test Plan, so a keyword such as down also fits download; the starter rules use "is down" for that reason.

Limits, said on the page when they apply: 30 rules, 20 keywords a rule, 40 characters a keyword, 30 characters a tier name, 2,000 characters of ticket. A saved draft that was edited by hand or is broken still opens, and rows with a missing or repeated id are given fresh ones.

## How Repeated Claim Finder Decides

One box holds every page; a line such as `=== Sign-in guide ===` starts a page, and text before the first such line is a page of its own. Each page is read as sentences: front matter, headings, fenced code and table rules are skipped, list and checkbox marks come off, a link keeps its text, a table row is read cell by cell, and a full stop after e.g., i.e., Dr., Mr., Mrs. or approx. does not end a sentence, and a sentence under four words is ignored. A line of three or more equals signs with no name is an underline, not a page.

Two sentences are the same claim when their words match after capitals, punctuation, Markdown marks and spacing are ignored (a letter or digit in any language is a word character). A sentence repeated on one page is one claim on that page. A claim on two or more pages is a repeated claim.

A drifted copy is a longer sentence on another page whose words contain the shorter claim, in the same order, plus at most eight extra words, at least one of which is a condition word or phrase (if, unless, only, after, before, when, once, until, within, except, provided, while, never, always, at least, at most, no more than, no longer). The report names the extra words. A phrase such as at least counts when its words are added together. Extra words with no condition word are not drift, and a reordered sentence is not a copy. Findings are sorted drifted first. The tool compares words, not meaning, so a claim reworded in different words is not found.

Limits, said on the page when they apply: 30 pages, 60,000 characters a page, 800 sentences. The same algorithm runs as `scripts/repeated-claims.js` in the success-enablement-playbook repository, read-only, against the same saved cases.

## How Alert Enrichment Decides

An alert is free text. It is read with spaces tidied, and only the first 2,000 characters count (the page says so). Two small tables sit beside it: customers (account number, name, plan, response time in hours) and tickets (reference, account number, subject, days ago, Open or Closed). The starter rows are mock. The same alert and the same tables always give the same card.

Severity is read where it is written as a label: sev1 to sev4 and p1 to p4 anywhere; critical, high, medium or low only at the very start of the alert, in brackets, or after "severity" or "priority". So "[CRITICAL] export failing" and "High: sync slow" count, but "low disk space" and "high CPU" do not. A word must stand on its own, so "highlight" is not "high". If several are written the worst is taken, and if none is written the card says the severity is not stated; nothing is guessed.

The customer is found by account number first. An account number written with its label (acct 1042, #1042, account: 1042) beats a name; a bare number such as "500 errors" is never read as an account, even when the alert also names another customer; the page then notes which name was ignored. With no number, the name is looked for as whole words (case and extra spaces ignored). When two or more customers fit, they are all listed, nothing is guessed and the page asks for the account number. When none fits, the card says so and adds nothing; an empty table says that too.

The response time is the customer's own hours from the table. For a Critical alert it is the smaller of that and `CRITICAL_HOURS` (1 hour), so a critical alert is answered within an hour whatever the plan says, unless the plan is faster. The card gives the reason beside the number. A customer with no plan or no usable hours (not a number above 0 up to 720; a fraction such as 0.5 is allowed so a plan can be faster than the critical limit) is said in the notes.

Recent tickets are the customer's own (same account number), placed within the days to look back (default 30; a whole number from 1 to 365, anything else is replaced by 30 with a note), newest first. A ticket with no usable age cannot be placed in time, so it is listed at the end whatever the window, with a note. A ticket is marked related when a word of its subject and a word of the alert match at the start of one another. Only words of 4 or more letters count, and a small stop list (with, from, this, that, when, have, been, into, after, since, alert, error, errors, failing, fails) is left out, so the shared word has to say something. The customer's own name and account words and the words critical, high and medium are left out too, so a shared name does not make a ticket related. The starts rule means "export" in the alert matches "exports", but a reworded problem is not found: the tool compares words, not meaning.

The first step is the first of five rules that fits, and the card says why: (1) a related ticket is open, so link the alert to it rather than open a new one; (2) a related ticket with a known age was closed in the window, so reopen or link it, since the problem has come back; (3) three or more tickets are open, so check for a wider problem; (4) a Free plan and an alert that is stated as Low or Medium goes to the standard queue (an alert with no stated severity is never treated as not urgent); (5) otherwise start with the guide for this kind of alert and reply. The order puts what is already known about this problem ahead of the customer's plan, so a duplicate ticket is never opened.

Bad rows never stop the page. A customer row with neither account number nor name, a ticket row with no subject or no account number, and any rows past the limits are ignored and counted in the notes. An unknown plan or status is blanked (a status becomes Open). Limits, said on the page when they apply: 30 customers, 60 tickets, 2,000 characters of alert, 40 characters a name, 80 a subject. A saved draft that was edited by hand or is broken still opens. Nothing is sent anywhere; Copy Markdown and Download .md only write text on this device.

## How Story Readiness Decides

Stories are split on lines like `=== Name ===` (text before the first such line is Story 1; empty stories are dropped). Each story is read as lines with heading, list and quote marks taken off, and each of nine dimensions has a plain word rule tested against one line at a time: actor (`as a` or a role word such as user, customer, admin, agent), goal (`I want`, `so that`, `wants to`), acceptance criteria (two lines with given or then, two unchecked boxes, or an Acceptance criteria line), scope (out of scope, only, will not), triggers (when, after, every day or week, schedule, click), data (field, record, format, limit, required), errors (error, invalid, fail, retry, unavailable), integrations (API, webhook, import, email, service) and security (permission, role, access, audit, private, consent). A found dimension shows the first matching line, cut to 140 characters; a missing one shows the question to ask.

The score is how many of the nine were found. **Ready** needs 7 or more and an actor, a goal and acceptance criteria; 5 or more is **Almost ready**; fewer is **Not ready**. The worst story comes first, then by name. Up to 30 stories of 4,000 characters are read, and anything cut is said in a note.

Limits: it checks words, not meaning, so a story can use the words without meeting the need (the report shows the matched line so a person can judge it). The rules are the same in every run, so the same stories always give the same report.

## How Omitted-Step Finder Decides

A claims list says what each outcome needs. A `When:` line starts a claim and each `Needs:` line under it is one step; a line that is neither is ignored with its line number, and so is a `Needs:` line before any `When:`. Up to 20 claims, 10 steps each and 200 characters a phrase are read, and a claim with no usable `Needs:` line is said out loud rather than passed.

A page is read as lines (front matter and table rules skipped, list, heading and quote marks off, a link keeps its text and its target is noted). A page makes a claim when one line holds every word of the `When:` phrase, in any order. Words under a short stop list (a, the, to, of, must, should, will, can, you and similar) are not needed, and two words match when they are equal or the longer is the shorter, 4 or more letters, plus an ordinary ending (s, es, d, ed, ing, er, ers): state and states, list and listing, but not user and username or time and timeout.

A page covers a step when one of its lines holds every word of the `Needs:` phrase, or when it links to another page that does. A link finds its page by the last part of its target without the hash, query or extension (`reports-guide.md#top` finds the page named Reports guide), and links are followed one hop only. A page linking to itself covers nothing, and when two page names slug alike the link finds the first.

Each page that makes a claim lists every step as Covered, Covered by a link to the page, or Missing. Pages with more missing steps come first, then by name. Two pages with one name stay apart as Name (2); a claim no page makes says so and has no findings.

Limits: it checks words on a line, not meaning, so a page can use the words without explaining the step. Fenced code is read like any other line, and reference-style links are not followed. Up to 30 pages of 60,000 characters are read. The same algorithm runs as `scripts/omitted-steps.js` in the playbook repository against the same saved cases.

## How AI Delivery Metrics Decides

The table is read from a header row, comma or tab separated (the first line decides). Each header is matched by its words, in any order: AI-assisted by "ai", days to merge by "days" or "merge", review rounds by "review" or "round", lines changed by "lines" or "size", fixed within 7 days by "fixed", "fail" or "revert". AI-assisted and days to merge are needed; a missing optional column is said and that number is not shown. A row is ignored, and counted, when its AI-assisted cell is not yes, y, true, 1, no, n, false or 0, or its days to merge is not a plain number. Up to 500 rows are read.

For each group (AI-assisted and not) the page gives the number of changes and the middle value (median) of days to merge, review rounds and lines changed, and the share of changes marked fixed within 7 days among the rows that say yes or no. A blank optional cell is left out, never counted as zero. The median of an even count is the mean of the two centre values.

Each number gets a word: Lower, Higher, or About the same when the two values are equal or within 10% of the larger. A group with fewer than 5 changes is shown but not compared, and the notes name it. The page never says AI is the cause: it says the numbers describe the pasted changes and do not show why the groups differ. Commas inside a cell are not supported (a title with a comma shifts the columns, so paste tab-separated). A column named Reverted or Failed is not used, because yes would mean the bad outcome. A number is compared only when each group has at least 5 rows that have it. Limits: it reads only what is pasted, and it cannot tell which changes used AI, since that column is the person's own marking.

## How Test Evidence Pack Decides

Results are read three ways, chosen by the first character: `{` is Playwright JSON (every test in every nested suite; `expected` is Passed, `unexpected` is Failed with the last attempt's error as the proof, `flaky` is Flaky with the number of retries and the first error, `skipped` is Skipped; terminal colour codes are removed), `<` is JUnit XML (a failure or error is Failed with its message and text, a skipped mark is Skipped, otherwise Passed with the time as the proof; XML entities are read), and anything else is plain lines, `Status | Test name | proof`, where a line that starts with spaces adds to the proof above it and a bad line is skipped and named. An unknown status in a Playwright report refuses the file instead of guessing.

A screenshot belongs to the test whose name its file name contains (both are lowercased and cut into words joined by hyphens). A file named exactly like a test wins over one whose name only contains the test's name (a shorter file name is never matched to a longer test name), each file is used once, and files that match nothing are named in a note and left out. Pictures are turned into JPEG on a white background in the browser, no wider than 1,600 pixels, and embedded as they are.

`pdf.mjs` writes the PDF itself: Letter pages, the four built-in fonts, filled boxes and JPEG pictures, with the cross-reference table computed from the real byte offsets. Courier is a fixed-width font, so lines are wrapped exactly (59 characters for a name, 90 for proof) with no width tables. There is one summary page for each 36 tests, then a page for each test: its position, name, a coloured box holding the status word in white on a dark colour (4.5 to 1 or better for all four), the proof (up to 24 lines, then a count of the lines left out) and the picture. Text outside Latin-1 becomes a question mark, and brackets and backslashes are escaped. There is no date or random number inside, so the same results always give the same bytes. The tests read the file back: every cross-reference entry must point at its own object, the page count must agree with the page tree, and the text must be where it should be.

Limits, said on the page when they apply: 200 tests, 160 characters in a name, 1,500 in a proof, 5 MB of results, 60 screenshots. A very large result text may be too big for the browser to remember after a reload (the page still uses it), and one picture that cannot be read is named in the message instead of building a PDF without it.

## How Form Template Linter Decides

One box holds every template (a line like `=== Invoice ===` starts one) and a second holds the fields your data has, one for each line or comma. Four checks run on each template, as plain patterns:

- **Logo:** an `img` or `svg` tag whose text says logo (its alt, class, id, source, title or label), or a `{{logo}}` placeholder.
- **Fields:** every `{{placeholder}}` must be in the field list (case counts). The marks `!`, `:20`, `:>10` and `|money` are taken off, block lines such as `{{#items}}` are not fields, and `{{page}}` and `{{pages}}` are built in. With no field list, or no placeholders, the check says Not Applicable.
- **Fonts:** the first name in each `font-family` list (and each font tag) is the family (the `font:` shorthand and web font links are not read); generic names alone (serif, sans-serif, monospace) are ignored; two or more different families fail and are named with their lines. No font set is Not Applicable.
- **Page number:** `{{page}}`, `{{pages}}` or the CSS `counter(page)`. A written-out Page 1 of 2 fails and the message says it prints the same on every page.

A template is Clean with no failed check. The worst template comes first, then by name. Limits: 20 templates, 8,000 characters each, 200 fields. It checks patterns, not looks, so a clean template can still print badly: open a test print.

## How Image and Icon Slot Audit Decides

Slots are read one on each line as `name | kind | file | size | alt text or label | used` (a pipe or a tab splits; a heading line that starts with Slot, a blank line and a # comment are skipped; a line with fewer than four cells is named and skipped). The rules are one line for each kind: `kind | smallest | largest | shape`, where shape is a ratio such as 1:1 or the word any. The default rules are an icon of 16x16 to 128x128, square, and an image of 320x180 to 2400x1600, any shape. A rule line that cannot be read, or repeats a kind, is named and skipped.

Six findings, each a plain rule on the pasted text, each with a weight so the worst slot comes first (a missing label 4, a size or shape 3, no rule for the kind, no file, a repeated file 2, not used 1; then by name):

- **Label:** no alt text (image) or label (icon). The alt text `decorative` is allowed on an image, and is a finding on an icon.
- **Size:** smaller than the smallest or bigger than the largest on either side, or a size that is not written like 64x64.
- **Shape:** the width to height ratio must be within 2% of the rule's ratio; the message gives the shape it found, reduced (32x24 is 4:3).
- **Repeated file:** the same file name (without regard to capitals, a leading ./ or spaces) in two slots; each slot names the others.
- **No rule:** a kind with no rule says its size and shape were not checked, instead of passing. A slot with no file name is a finding too.
- **Unused:** the used cell is no, n, false, 0 or unused.

Limits: 300 slots, 20 rules. It checks the pasted text only: nothing is opened, loaded or measured, so a wrong size in the list is trusted, and good alt text is something only a person can judge.

## How Duration-Balanced Shards Decides

Each line is `name | duration` (the last bar or tab splits, so a name may hold a bar). A duration is plain seconds, or numbers with units (ms, s, sec, m, min, h), joined or spaced, such as 850ms, 12.5s or 1m 30s; a line that is not a duration is named and skipped.

The balanced split is `longest first`: tests are sorted longest to shortest (ties by name, then by position) and each goes to the shard with the least time so far (ties to the lowest shard number). It is a well-known rule of thumb that is never worse than 4/3 of the best possible split, and the same tests always give the same shards, whatever their order in the list. The usual split cuts the tests in the order given into runs with the same number of tests (the extra ones to the first shards). For both, the page shows each shard's total, the wall-clock time (the slowest shard), the gap between the slowest and fastest shard, and the time and whole percent saved. A run can never finish before its longest test, so when that test is longer than an even share the page says it sets the floor. Shard counts are 1 to 20, and never more than the tests; changes are said out loud. Limits: 1,000 tests, 160 characters in a name. Durations are the ones pasted, not measured, and the split does not know about tests that cannot run together.

## How Tests as Diagrams Decides

The list is read as titles when any line has a > (or a chevron) with a space on each side, and as steps otherwise. Bullets and numbers at the start of a line are dropped.

**Steps** (one test): each line is a box, joined in order. A line ending in ? is a decision (a diamond): the next step follows its yes arrow, and a line starting No:, Else: or Otherwise: is its no branch, drawn to the right; a second No: line straight after carries on from the first. A No: line with no question above it is a normal step and the page says so. Limit: 60 steps.

**Titles** (many tests): each line is split at > into levels (up to 6; the rest is joined into the last box). Levels with the same name, without regard to capitals, are one suite, a repeated title is drawn once and counted in a note, and a title with no > is a test on its own. The tree is drawn left to right. Limit: 200 titles.

The picture is built by `logic.mjs` as an SVG string with no library: text is wrapped by word, every label is escaped, and the colours are CSS variables with light fallbacks, so it follows the theme on the page and still looks right as a downloaded .svg. It has a title and a description, and the same content is written out as a list under it, and as Mermaid text (`flowchart TD` for steps, `LR` for titles). The tests read the SVG back with the browser's own XML parser and check that no two boxes overlap. Limits: labels are cut at 120 characters; the picture shows what was written, and it cannot tell whether the steps are right.

## How Workflow Hygiene Check Decides

The export is read as CSV (quoted cells, doubled quotes, and commas or line breaks inside quotes all work; a tab-separated paste from a spreadsheet works too). The first row is the heading row. Columns are found by name in any case: Key (or Issue key), Status, and then Summary (Title), Type (Issue Type), Assignee (Owner), Priority, Created, Updated (Last Updated) and Resolution (Resolved). Without a Key and a Status column nothing is checked, and the page names the headings it found. A column that is missing switches off only the checks that need it, and the page says which.

Statuses are sorted by name into three groups: done (Done, Closed, Resolved, Complete, Cancelled, Won't Do, Released), in progress (In Progress, In Review, In Development, In Test, Blocked and similar) and waiting (everything else, such as To Do and Backlog). Seven findings, each with a weight so the worst issue comes first (no owner 4; stale and no resolution 3; a resolution on open work, a missing field, impossible dates and a repeated key 2; then by key):

- **No owner:** in progress with an empty Assignee. A to-do or done issue with nobody assigned is normal and is not flagged.
- **Stale:** in progress and last updated more days before the as-of date than the limit (14 by default). Exactly the limit passes.
- **No resolution:** done with an empty Resolution. **Resolution on open work:** not done, but a Resolution is filled in.
- **Missing field:** an empty cell in a column named in the required list (Priority and Type by default). A name with no column is said once for the page.
- **Dates:** updated before created, or a date that cannot be read. Dates are 2026-12-28 (with or without a time) or 28/Dec/26 (the Jira export style).
- **Repeated key:** the same key on more than one row, without regard to capitals; each row names the lines.

Today is never read from the clock. It is the as-of date you give, or the newest date in the export, so the same export always gives the same report. Limits: 2,000 issues and a 2 MB file. It reads the exported text only: nothing is fetched from Jira or Linear, and nothing is changed.

## How Sort-Option Comparison Decides

One line for each sort order, `sort order | shown | clicked` (lines for the same order are added up), or one line for each rating, `sort order | rating`. Exactly two sort orders are compared: the first one listed is A and the second is B, and the gap is B minus A.

**Clicks** use the two-group z-test for proportions: the gap between the click rates is divided by how much a gap would wobble by chance if the two orders were equal (the pooled standard error). The chance of a gap at least that big is read from the normal curve (two-sided). The 95% range for the gap uses each order's own spread. **Ratings** use the same test on the averages, with each group's own variance (Welch's form).

The answer has three outcomes. A chance under 0.05 is **bigger than noise**. Anything else is **could be noise**, and for clicks the page says how many views each order would need for a gap this size to stand out (the usual rule of thumb with an 80 in 100 chance of seeing it). **Too little data** wins over both: each order needs at least 100 views, 10 clicks and 10 views without a click, or at least 30 ratings, because the normal curve is a poor guide for fewer. The tests check the z and the chance against hand-worked numbers and the normal curve at 1.96 and 2.576.

Limits: 2,000 ratings for each order. It cannot say why one order did better, cannot fix groups that were different kinds of people or seen at different times, and a "bigger than noise" answer about a tiny gap may still be too small to matter.

## How Shadow-Mode Comparator Decides

Each line is `request id | result`, split at the first bar (a tab, or a comma when there is no bar, also works), so a result may hold bars. A first line that starts with Request is a heading. A line with no separator, no id or no result is named and skipped. The same id twice keeps the first line and says so. Requests are matched by id, so the order of the lines does not matter.

A request both versions answered is the same when the results are the same text (or the same number, so $1,200.00 and 1200 match). Otherwise it is one of four kinds, worst first: **changed result**; **number moved** (both results are numbers and they differ by more than the tolerance; the page shows the move and its percent of the old number); **missing from the new version**; **only in the new version**; and **formatting only** (the same words apart from capitals, spaces or punctuation at the ends). The tolerance is a percent of the old number (0 by default); numbers within it count as matching, and the page says how many did. A change that happened more than once (approved to declined, three times) is counted as a pattern, up to five.

Only differing requests are listed, up to 100 for each kind (the counts stay complete and the page says how many are not shown); the Markdown lists 50 for each kind. Limits: 5,000 requests for each version and a 2 MB file. It compares what was pasted and cannot say which version is right.

## Parked Apps

The Rubric Calculator, Release-to-KB Issue Previewer and Bug Ticket Completeness Checker are parked in `archive/`. The shell keeps a `PARKED` list of their slugs, so an old link such as `#/rubric-calculator` shows "Parked for now" with a link back to Workbench, while a slug that never existed still shows "App not found". The hub shows one calm card until new apps are listed,.

To bring one back: move its folder to `src/apps/`, its picture to `src/img/`, fix the `../../../src/ui.jsx` import to `../../ui.jsx`, add it to `APPS`, remove its slug from `PARKED`, and move its tests back to `tests/` (fixing the import path).

## Checks

```bash
npm run check:pins    # every dependency has an exact version
npm run check:names   # no employer names in any file
npm run check:contract # the Release Gate cases are the same as the platform package's
npm test              # builds the site, serves it, and runs the tests in Chromium and Firefox
```

The tests cover the hub with no parked app or broken link, each parked route and an unknown one, theme memory, the About block, the portfolio look (font, page and card colours, no blue), the install manifest, axe in both themes, 390px width, and that the page sends no request off the device. Each was shown to fail once with its rule broken.

## Release Gate and the platform package

Release Gate says it follows the rules of the release-gate package of the QA automation platform. That is checked, not just claimed: [tests/contract/gate-cases.json](tests/contract/gate-cases.json) holds 18 cases (results, limits, decision, and which checks block) shared with the package. [tests/contract.spec.js](tests/contract.spec.js) runs each one through `gate()`, and the package runs the same file through its real `decide()` and adapters. `npm run check:contract` (and CI) fetches the package's copy from its main branch and fails if this one differs, so a rule changed on either side is caught on the other. A network problem (or a reply that is not the file) prints a warning and passes; a missing or different file fails. Because it always follows the platform's current main branch, Workbench CI can go red after a platform change with nothing changed here: copy the file over, then check the rules. The platform file is the source of truth: change it there first, then copy it here. The blank policy boxes mean the usual policy (none failed, one passed only on retry), which the contract test checks against the file; the package's code default allows no flaky tests and applies only when no policy file is given.

## Release Gate: real results and the decision record

Release Gate reads the result files a test run already writes, so the numbers are not retyped. [results.mjs](src/apps/release-gate/results.mjs) reads two formats:

- **Playwright JSON** (the json reporter). Each test has a status: expected (ran, passed), unexpected (ran, failed), flaky (ran, passed on a retry) or skipped (not counted as run). An unknown status refuses the file instead of guessing.
- **JUnit XML** (the junit reporter, and most other tools). A test case holding a failure or an error failed; a skipped mark is not run. JUnit has no retry information, so passed-on-retry is left blank, and the page says so. The XML is read with a pattern, not a parser, so a doctype or an entity is never followed. Nested suites are not counted twice, because test cases are counted, not suite totals.

Each of the three checks has its own Load Result File button and a paste box. Smoke fills tests run, failed and passed-on-retry. Contract and performance read pass or fail: any failure fails, and zero tests counts as did not run. A file over 5 MB, empty, cut off or in another format shows a plain error and changes nothing. "Use Real Sample Results" loads two real, trimmed files from our own CI ([samples/](src/apps/release-gate/samples/): 17 Playwright tests from qa-practice-api and 21 JUnit test cases from its OWASP API tests).

[record.mjs](src/apps/release-gate/record.mjs) holds the decision. The gate gives a verdict; a person decides Ship or Hold, and must give a name. Shipping against a NO-GO is allowed but needs a reason of at least 10 characters, and the record says "Override". A record has the version, the verdict, who, when (UTC), the blocking reasons, and the files the results came from, with "then changed by hand" if a number was edited after loading. It is kept on the device (the last 50), and each record can be copied or downloaded as Markdown. Names, reasons and file names are flattened to one line with links, pipes and backticks removed, so they cannot change the Markdown around them.

The tests are [tests/results.spec.js](tests/results.spec.js) (16, plain code, no browser) and the new cases at the end of [tests/gate.spec.js](tests/gate.spec.js). Deliberate breaks, each put back: flaky tests also counted as failed (RG-03 fails), a NO-GO shipped without a reason (RG-13 and the screen test fail), a skipped JUnit test counted as run (RG-04 fails).

Known limits: there is no login, so "who decided" is the name typed in; the history can be cleared by anyone with the device; performance is read as pass or fail from a test file, not from a k6 summary.

## Adding an app

1. Add `src/apps/<slug>/logic.mjs` and its tests first, then `App.jsx`.
2. Add it to `APPS` in `src/App.jsx` with a picture in `src/img/`.
3. Add its card and detail page to the portfolio, with a picture, and link both ways.

## Hosting and install

GitHub Pages serves the built `dist` folder at `https://iqrar-rizvi.github.io/workbench/`. The deploy job in CI runs only on main and only after the checks pass. A web manifest and a small service worker (`public/sw.js`) let a phone or desktop install it, and open it again with no network. Drafts and saved learners live in the browser's local storage on that device.
