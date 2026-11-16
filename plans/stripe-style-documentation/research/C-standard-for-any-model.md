# Research C: A Stripe-Style Documentation Standard Any AI Model Can Follow

**Issue:** `PROJ-238` (876 Projects — Progressive Documentation Standard)  
**Date:** 2026-11-16  
**Scope & Verification Basis:** Empirical audit of live Stripe documentation (`docs.stripe.com`, `stripe.dev`, `github.com/stripe/openapi`), canonical technical writing and linting standards (Google, Microsoft, Diátaxis, Markdoc, Vale, markdownlint, Write the Docs), LLM prompting and structured-output specifications (Anthropic, OpenAI, Google Gemini), live vendor pricing (verified 2026-11-16), and read-only inspection of `/root/projects/876-projects/` (`plans/progressive-documentation-standard/`, `guidance/`, `sdk/src/`, `mcp/src/`, `src/`, and `apps/api/src/modules/docs/`). Per scope constraints, `/root/projects/876/apps` and `/root/projects/876/packages` were not inspected; the worked 876 Invoice example in Section 6.3 is explicitly illustrative/hypothetical.

---

## Executive Summary

876 Projects already has strong infrastructural primitives for progressive documentation—depth filtering (`basic` | `standard` | `extensive`), bounded `What is known` and `software_context` injection, generator-owned vs. agent-owned section merging (`refreshGeneratedSections`), `FIELD_SECTIONS` deduplication, and initial `lintPatchSections`/`lintUnitWarnings` guards. However, two structural flaws prevent any model (especially small/fast worker models) from producing Stripe-grade documentation today:

1. **Internal code/audit artifacts leak directly into reader prose and navigation:** The reader UI surfaces staleness banners (`"The code changed after this page was checked"`, `"Nobody decided this"`), appends `· Written from indirect evidence` to `<h2>` headings, suppresses the 1-sentence `summary` subtitle whenever `purpose` exists, exposes raw `entryPoints[].source` (`path#symbol`), `enforcedAt`, `thrownBy`, `notEnforced`, and `openQuestions` in reader pages, and builds sidebars around internal taxonomy buckets (`Knowledge base`, stale `'Live'` in `DOCS_ARCHETYPES`, and raw `METHOD /path` / `error.code` / `tool_name` fallbacks).
2. **Authoring prompts and `docs_write` lints do not mechanically constrain weak models:** `compactDocsTemplate()` emits bare field descriptions without worked good/bad examples, fixed-heading skeletons, slot length ceilings, or banned-phrase tables, while `docsUnitInputSchema` leaves `fields` as `z.record(z.string(), z.unknown())` and `docs_write` drops `lintPatchSections` warnings behind generic batch errors.

### Key Architectural Decisions

- **3-Tier Content Placement Split:** Separate **Tier 1 (Reader-Facing Article)**—plain-language title, 1-sentence `summary` subtitle, Stripe-style sections, clickable resolved links—from **Tier 2 (Collapsed `"Maintainer details"` / `"How it is built"` Drawer)** (`sources[]`, `entryPoints[].source`, `enforcedAt`, `thrownBy`, `formula`, indirect-evidence note) and **Tier 3 (Maintainer/Machine-Only Metadata)** (`possiblyStale`, `codeCheckedAt`, `ruleStatus`, `openQuestions`, `permissions.notEnforced`, and `module`/`job`/`decision`/`runbook` pages under `For maintainers`).
- **5-Layer Model-Proof Authoring Architecture + 14-Rule `docs_write` Gate (`DW-01`..`DW-14`):** Replace unconstrained prompting with per-kind Zod schemas, literal fixed-heading skeletons (`MD043`), paired 876 good/bad multishot examples, an explicit banned-phrase swap table, density ceilings (`<= 65`-char `# H1`, `<= 35`-char `sidebarLabel`, `1`-sentence `<= 160`-char `summary`, `<= 110`-word `purpose`), an 8-point end-of-prompt checklist, and unified deterministic lints returning self-correcting `{ unitKey, ruleId, section, severity, match, message, fixHint }` payloads.
- **Stripe-Grounded Taxonomy, Titles, and Business Logic Format:** Group sidebars by product surface and user journey rather than implementation modes; enforce bare-infinitive imperative titles for tasks/endpoints and `The <PascalCase> object` for API/SDK objects; and replace 876's mechanical `business-rule` layout with a Stripe-style non-developer template (`Rule`, `When it applies`, `Worked example`, `Cases and outcomes`, `What the user sees`, `What can go wrong`, conditional `Open questions`, and collapsed `<details>` maintainer trace).
- **Hybrid Ownership Pipeline (`Generated Reference First + Warm Implementing Worker + Deterministic Server Lints + Selective Frontier Escalation`):** Populate contract reference surfaces deterministically via `docs_collect_reference` (0 LLM tokens), keep routine behavioral prose and short overlays on the warm implementing worker (`Gemini 3.8 Flash`), gate every `docs_write` call with zero-token server lints, and escalate only ~15–20% of changes (billing/proration/auth/permissions rules, cross-worker synthesis, agent-facing text, and 2nd-pass lint failures) to Mid-tier/Frontier (`Sonnet 5.5` / `Opus 5.5`). Modeled cost is **$0.0310 per 5-page feature** (**0.32×** worker-writes-all baseline at **$0.0964**, **0.12×** orchestrator-writes-all at **$0.2580**; rising to **$0.0493** vs. **$0.1360** baseline after `Gemini 3.8 Flash` introductory pricing ends 2027-01-01).

### Cross-Section Terminology & Rule Reconciliation

- **`DW-11` Heading Allowlist & Tier 2 Drawer Alignment:** `DW-11` (Section 3.3) validates against `DOCS_TEMPLATES[kind].sections` plus optional Tier 2 drawer headings. As 876 updates `DOCS_TEMPLATES` to adopt the Stripe-aligned headings from Section 4.2 and the redesigned `business-rule` schema from Section 6.2 (`Rule`, `When it applies`, `Worked example`, `Cases and outcomes`, `What the user sees`, `What can go wrong`, `Open questions`), `DW-11` automatically enforces the new allowlists and should permit both `Maintainer details` and `How it is built` as the collapsed Tier 2 drawer heading (exempt under `DW-08`).
- **`business-rule` Headings & Lede Calibration:** Section 4.2 frames generic `business-rule` alignment around Stripe-style prose (`Overview`, `How the rule works`, `Inputs and calculations`, `Special cases`, `Examples`), while Section 6.2 specifies the exact drop-in `DOCS_TEMPLATES['business-rule']` schema (`Rule`, `When it applies`, `Worked example`, `Cases and outcomes`, `What the user sees`, `What can go wrong`, `Open questions`). Implement Section 6.2's concrete headings in `DOCS_TEMPLATES['business-rule']`, and calibrate `DW-07`'s `business-rule.rule` cap (`1` sentence / `<= 35` words in initial calibration) to **`1–2` sentences, `<= 45` words** so it accepts the 2-sentence pattern shown in Section 6.3's worked example.
- **`summary` Subtitle vs. `purpose` Body:** Section 5.3 restores `detail.page.summary` (`1` sentence, `<= 160` chars, target `<= 16` words directly under `# H1`) by removing the `purpose` suppression in `docs-data.tsx`, while `DW-07` bounds `purpose` (`## Overview` / `In plain words`) to `2–5` sentences (`<= 110` words) and `DW-13` prevents verbatim duplication between `summary` and `purpose`.
- **Title vs. Sidebar Compression:** Section 3.2 allows `<= 65` chars for self-contained `# H1` titles (`<= 60` in skeleton guidance), while Section 5.2 adds an optional `<= 35`-char (`1–4` word) `sidebarLabel` so navigation stays crisp without truncating `# H1` searchability.

### Top 5 Actionable Changes for 876 Projects

1. **Unify `lintDocsUnit()` (`DW-01`..`DW-14`) and typed `docs_write` Zod schemas** in `apps/api/src/modules/docs/docs.content-contracts.ts`, `docs.units.repository.ts`, `sdk/src/types/docs-units.ts`, and `sdk/src/docs-templates.ts`, blocking `DW-01` (work-artifact leaks), `DW-02` (secrets), `DW-08` (reader-prose path/symbol leaks), and `DW-11` (disallowed headings) with per-unit `{ unitKey, ruleId, section, severity, match, message, fixHint }` errors.
2. **Ship the 3-tier Reader vs. Maintainer UI split** in `src/features/docs/components/` (`docs-trust-line.tsx`, `docs-data.tsx`, `docs-fields.tsx`, `docs-feature-links.tsx`, `docs-about-page.tsx`, `docs-units.ts`): remove audit/staleness banners, `· Written from indirect evidence` heading suffixes, `'specified'|'observed'|'undefined'` chips, `entryPoints[].source` columns, `enforcedAt`, `thrownBy`, `notEnforced`, and `openQuestions` from Tier 1 reader views; un-suppress `detail.page.summary`; resolve all `unit:*` and `entityKey` links.
3. **Upgrade `compactDocsTemplate(kind, depth)` and adopt the Section 6.2 `business-rule` schema**: include literal fill-in skeletons, 1 kind-matched good/bad example pair, the banned-phrase swap table, length ceilings, and the 8-point end-of-prompt checklist.
4. **Clean up Sidebar Navigation, Catalog Fallbacks, and Page Titles** in `sdk/src/docs-archetypes.ts`, `sdk/src/docs-templates.ts`, and `apps/api/src/modules/docs/docs.catalog.ts`: retire `DOCS_ARCHETYPES` (removing stale `'Live'`), add `<= 35`-char `sidebarLabel` support, replace `METHOD /path` / `error.code` / `tool_name` / `apiResourceFromPath` / `mcpToolGroupFromName` fallbacks with human labels, move `module`, `job`, internal `decision` (ADR), and ops `runbook` to `For maintainers`, and enforce bare-infinitive/object title patterns (`DW-06` + Section 5.1).
5. **Enforce the Hybrid C+B+D2 Workflow and Deviation Rules (Section 7.5–7.6):** Run `docs_collect_reference` + PR docstring lint (`warn[empty_doc_string]` pattern) before LLM passes, route routine behavioral docs to warm implementing workers (`Gemini 3.8 Flash`), and auto-escalate high-risk billing/auth/permissions pages, cross-worker synthesis (`phase_docs_draft`), agent-facing text (`D18`), and 2nd-pass lint failures to Mid-tier/Frontier (`Sonnet 5.5` / `Opus 5.5`).

---

## Section 1 — How Stripe Writes

Analysis of 18+ verified pages on `docs.stripe.com` spanning all seven documentation page kinds:
- **Guides (how-to):** `billing/subscriptions/cancel.md` (+ HTML), `payments/place-a-hold-on-a-payment-method.md`, `payments/accept-a-payment.md?payment-ui=elements&api-integration=checkout`, `payments/quickstart.md`
- **Concepts / overviews:** `payments/payment-intents.md` (+ HTML), `billing/billing-apis.md`
- **Lifecycles / state machines:** `payments/paymentintents/lifecycle.md`, `billing/subscriptions/overview.md`, `invoicing/overview.md`, `payments/payment-intents/verifying-status.md`
- **API objects:** `api/payment_intents/object.md`
- **API endpoints:** `api/payment_intents/create.md`, `api/payment_intents/retrieve.md`, `api/payment_intents/list.md`, `api/subscriptions/create.md`
- **Errors:** `error-handling.md?lang=node`, `api/errors.md`
- **SDK methods:** `js/payment_intents/confirm_payment.md` (+ HTML)

### 1.1 Page Titles (`# H1` / Method Header)

| Page kind | Observed Stripe pattern | Real verified examples |
| --- | --- | --- |
| **Guide (how-to)** | Sentence-case bare-infinitive imperative verb + object | `Cancel subscriptions`, `Place a hold on a payment method`, `Accept a payment`, `Build a custom checkout page` |
| **Concept / overview** | Sentence-case noun phrase (`The X API`) or `How <X> work(s)` | `The Payment Intents API`, `How the Billing APIs work` |
| **Lifecycle / state machine** | `How <X> work(s)` or plain noun phrase (`<X> updates`) | `How Payment Intents and Setup Intents work`, `How subscriptions work`, `How invoicing works`, `Payment status updates` |
| **API object** | Exact formula: `The <PascalCaseObject> object` | `The PaymentIntent object` |
| **API endpoint** | Imperative `<Verb> [a\|an\|all] <PascalCaseResource>` | `Create a PaymentIntent`, `Retrieve a PaymentIntent`, `List all PaymentIntents`, `Create a subscription` |
| **Error guide / reference** | Concise plain noun phrase | `Error handling`, `Errors` |
| **SDK method** | Task-oriented imperative H2 + typed call signature | `## Confirm a payment` + `` `stripe.confirmPayment(options: object)` `` |

- Proper product/API nouns retain capitalization (`PaymentIntent`, `Stripe`, `Dashboard`, `Payment Intents API`); everything else is sentence case.
- Multi-stack entry points (`accept-a-payment.md`, `build-subscriptions.md`, `error-handling.md`) expose an `## Index` variant router when requested without query parameters.

### 1.2 Ledes (Opening Summary)

- **Guides, concepts, lifecycles, and error guides:** Strictly **one single sentence** directly below `# H1`, typically **6–22 words** (`How subscriptions work`: 6 words; `How Payment Intents and Setup Intents work`: 9 words; `The Payment Intents API`: 11 words; `Error handling`: 12 words; `Place a hold on a payment method`: 14 words; `Cancel subscriptions`: 20 words). No multi-paragraph lede and no meta-framing ("In this document, we will..."). Uses direct imperative or action-oriented phrasing (`Cancel...`, `Separate...`, `Handle...`, `Learn how to...`, `Manage...`).
- **API endpoints:** Strictly **one third-person present-tense sentence** (`Creates a PaymentIntent object.`, `Retrieves the details of a PaymentIntent that has previously been created.`, `Returns a list of PaymentIntents.`), optionally followed by 1–2 short operational note paragraphs before `## Prerequisites` / `## Request`.
- **API objects & `api/errors.md`:** **Zero prose lede** under `# H1` on `api/payment_intents/object.md` — opens immediately with the JSON object schema block followed by `## Attributes`. (`api/errors.md` opens with a 3-bullet HTTP status range overview + `### HTTP Status Code Summary` table.)
- **SDK methods (`confirm_payment.md`):** Opens with the method signature, then **one 3-sentence behavioral paragraph** stating inputs, side effects/actions handled (`next_action` / 3DS / bank redirect), and post-completion destination (`return_url`).
- **Opening body paragraph (guides/concepts):** Immediately follows the lede with 1 short orientation paragraph explaining business scope and embedding inline term definitions (`*Subscriptions* (...)`, `*invoices* (...)`). *(Note: `.md` exports of PaymentIntents pages currently prepend an agent-routing/CLI sandbox block right after the lede.)*

### 1.3 Step Structure and Section Organization

- **Dual-surface tabs:** Pages covering both no-code UI and API separate them cleanly under `#### Dashboard` and `#### API` subheadings (`cancel.md`, `place-a-hold-on-a-payment-method.md`, `invoicing/overview.md`).
- **Dashboard steps:** Introduced by `"To <task> in the Dashboard:"`, followed by a **numbered list** (`1.`, `2.`, ...) of short imperative sentences with UI controls in **bold** and exact icon names (`click the overflow menu (⋯), and select **Cancel subscription**`).
- **Prerequisites separated upfront:** Environment, runtime, key, and permission requirements sit in `## Before you begin` (bulleted checklist in `error-handling.md?lang=node`), while prerequisite API calls sit in `## Prerequisites` (numbered call list in `api/payment_intents/retrieve.md`).
- **Code-backed procedures:** Introduced by a colon-terminated sentence, broken into **3–4 numbered steps** before the code block (`error-handling.md?lang=node`: `1. Declare...` -> `2. Use...` -> `3. Catch...`), and paired with a `### Test ...` subsection containing test inputs and expected output.
- **Execution-surface & optional markers:** Multi-part integration guides (`accept-a-payment.md`) annotate headings with surface tags (`[Server-side]`, `[Client-side]`, `[No code]`) and prefix optional capabilities with `## Optional: <Task> [<Surface>]`.
- **Lifecycle pages:** Pair a chronological phase walkthrough (`### Create the subscription` -> `### Handle the invoice` -> `### Confirm payment` ...) with an authoritative **status matrix table** (`| State | Payment Intent | Setup Intent |`, `| Status | Description |`, or `| Status | Description | Possible actions |`).

### 1.4 How Parameters and Attributes Are Described

- **Strict field signature format:**
  - `- \`name\` (type[, required|optional][, nullable][, value is "..."][, expandable (can be expanded into an object with the \`expand\` request parameter)])`
  - Nested objects link to sub-field anchors/queries: `- [\`shipping\`](...) (object, optional)`.
- **Sentence pattern inside each field:**
  1. **First paragraph (definition):** Austere noun phrase or direct control rule (`Unique identifier for the object.`, `Amount intended to be collected by this PaymentIntent.`, `A limit on the number of objects to be returned.`, `Set to true to attempt to confirm...`).
  2. **Subsequent paragraphs (constraints & side effects):** Valid ranges, character caps, defaults, currency units, and cross-field rules (`The minimum amount is $0.50 US...`, `The maximum length is 22 characters.`, `Limit can range between 1 and 100, and the default is 10.`, `Setting this value for a card charge returns an error.`).
- **Enums:** Introduced with `Possible enum values:` followed by nested `- \`value\`` bullets, each carrying a concise behavior description and `(Default)` prefix on the default option (`(Default) Stripe asynchronously captures funds...`).
- **Return contract (`## Returns`):** Endpoints close with `## Returns` and 1–2 sentences specifying the exact payload (`Returns a PaymentIntent object.`, or `A dictionary with a \`data\` property that contains an array of up to \`limit\` PaymentIntents...`).
- **SDK method parameters (`confirm_payment.md`):** Use an indented bullet hierarchy (`- \`options\`` -> `  - \`elements\``, `  - \`confirmParams\`` -> `    - \`return_url\``), documenting conditional requirements (`Required if...`), mutual exclusions (`This is mutually exclusive with...`), and override precedence (`Values passed here will override details collected by Elements.`).

### 1.5 Code Examples and Worked Scenarios

- **API reference snippets:** Always show `## Request` (`curl` with `-u "<<YOUR_SECRET_KEY>>:"`, `-H "Stripe-Version: ..."`, and `{{RESOURCE_ID}}` placeholders) + `### Response` (complete realistic JSON with domain-prefixed IDs like `pi_3MtwBw...`, `sub_1234`, `in_1234`).
- **Security hygiene comments:** SDK snippets open with `// Don't put any keys in code. See https://docs.stripe.com/keys-best-practices.` and use `process.env.STRIPE_SECRET_KEY`.
- **Deterministic test verification:** Error/integration guides pair test code using named sandbox tokens (`pm_card_visa`, `pm_card_radarBlock`, `pm_card_chargeDeclinedExpiredCard`) directly with literal output blocks (`Payment blocked for suspected fraud.`).
- **Worked numeric & entity examples:** Complex billing/lifecycle rules include concrete named examples (`cancel.md` walks a `120 USD per year` subscription canceled `July 1` -> `60 USD` -> updated `October 1` -> `30 USD` -> moved to `April 1` -> `-30 USD`; `billing-apis.md` walks `standard_product` and `advanced_product` with `first_customer` and `second_customer`) and labeled object-relationship diagrams (`[Subscription object.latest_invoice] --> [Invoice object]`).

### 1.6 Callouts and Admonitions

- HTML Markdoc AST inspection of `billing/subscriptions/cancel` and `payments/payment-intents` confirms Stripe uses typed `Callout` components with explicit semantic types:
  - `type: "note"` (default heading **Note**, or custom `title` like `Limitations` or `API changes`)
  - `type: "warning"` (**Warning**)
  - `type: "caution"` (caution banner)
  - `type: "mistake"` (**Common mistake**)
  *(Note: Stripe's `.md` exports flatten these to `> ...` blockquotes, sometimes preserving `> #### Note` or `> #### Limitations`. SDK parameter docs also use inline `**Note**:` paragraphs for override semantics.)*
- **Restraint & trigger criteria:** Callouts are never stacked consecutively and never hold routine steps; they are reserved for irreversible traps (`If you set a custom cancel date, you can't provide a refund`), secret-handling warnings (`Don't log it, embed it in URLs...`), API-version boundaries, and concurrency/UI-locking warnings (`disable your form from being resubmitted`).

### 1.7 "What Happens Next" and Cross-Links

- **Terminal navigation:** Guides, concepts, and lifecycles end with `## See also` containing **1–5 bulleted cross-links** to next-step or sibling guides (`cancel.md`, `place-a-hold-on-a-payment-method.md`, `billing-apis.md`, `payment-intents.md`, `subscriptions/overview.md`, `invoicing/overview.md`). Quickstarts (`payments/quickstart.md`) close with `#### [Next feature](...)` + 1-sentence link cards.
- **Action routing tables:** Error and status docs convert prose branching into scannable decision tables:
  - `| Situation | Next action |` (`error-handling.md?lang=node`)
  - `| Event | Description | Next steps |` (`verifying-status.md`)
  - `| Status | Description | Possible actions |` (`invoicing/overview.md`)
  - Structured `**Type**` / `**Problem**` / `**Solutions**` (or `**Codes**` / `**Charge outcome**`) reference tables per error class (`error-handling.md?lang=node`).
- **Inline term glosses:** First occurrences of key domain terms embed short parenthetical tooltips (`*on-session* (A payment is described as on-session if...)`, `*fulfillment* (...)`, `*client secret* (...)`) so readers do not lose flow by clicking away.

---

## Section 2 — Style Guides and Frameworks: Mechanically Checkable Rules

Rules below are extracted directly from fetched pages of the five canonical sources and formulated as **mechanically checkable lints** (regex, Markdown/Markdoc AST, POS/dictionary matching, or structural threshold checks).

### 2.1 Google Developer Documentation Style Guide

*(Verified pages: `headings`, `procedures`, `voice`, `tense`, `person`, `inclusive-documentation`, `word-list`, `code-samples`, `notices`, `lists`, `cross-references`, `sentence-structure`)*

| Rule | Source page | Mechanical check (regex / AST / structural) |
| --- | --- | --- |
| **Sentence case for all headings/titles** | `headings` | AST heading text: flag words 2..N in Title Case unless in proper-noun/API-symbol allowlist. |
| **Exactly one `H1`; no skipped heading levels; no duplicate `H1` in `H2+`; no empty headings** | `headings` | AST heading walk: `count(h1) == 1`; `level[i] <= level[i-1] + 1`; `text(h2+) != text(h1)`; `len(trim(h.text)) > 0`. |
| **Task headings start with bare infinitive (not `-ing`); concept headings avoid leading `-ing`** | `headings` | Regex/POS on first token of heading: ban `^\w+ing\b` (with small domain-noun allowlist such as `Billing`, `Pricing`); require base-form verb on task pages. |
| **Exact `Optional:` prefix on optional sections** | `headings` | Regex on headings: flag `\(optional\)\s*$` or `^optional\b(?!:)` -> require `^Optional:\s`. |
| **No `&` in headings, nav, or prose** | `word-list` | Regex `&` outside inline code/code blocks/exact quoted UI labels -> replace with `and`. |
| **Sequential procedures use `<ol>`; single-step procedures never use `1.`** | `procedures`, `lists` | AST `<ol>` check: count `<li>` children; flag `<ol>` with `len(li) == 1` (convert to sentence or `<ul>`); flag multi-step action sequences written in `<ul>`. |
| **No single-item non-procedural lists** | `lists` | AST `<ul>`/`<ol>` check: if `len(li) == 1` and not a single-step procedure, flag. |
| **Procedure/code intro sentence punctuation** | `procedures`, `code-samples` | AST sibling check: paragraph immediately before `<ol>` or fenced code block ends with `:` (or `.` if separated by a notice/note); flag incomplete trailing prepositions/broken fragments. |
| **Active voice & present tense; ban hypothetical `would`** | `voice`, `tense` | POS/regex check: flag `be + VBN` passive clusters (warn with object-emphasis exception) and `\b(would\|will)\b` in system-behavior statements (except explicit async future actions). |
| **Second person `you`/`your`; limit `we`/`our`/`us` and third-person `the user`** | `person` | Regex `\b(we\|our\|us\|let's\|the user)\b` outside quotes/code -> prefer `you`/`your` or role noun. |
| **Inclusive & banned word list** | `inclusive-documentation`, `word-list` | Dictionary/regex blocklist: `\b(black[- ]?list\|white[- ]?list\|gray[- ]?list\|master\|slave\|man[- ]?hours\|mankind\|manmade\|sanity[- ]?check\|crazy\|insane\|cripple[ds]?\|dummy\|blind (to\|eye to)\|please( note)?)\b` (excluding exact legacy code identifiers). |
| **Code blocks: <=80 chars/line, spaces not tabs, no `...`/`…` omissions** | `code-samples` | AST fenced code check: `max(len(line)) <= 80`, no `\t` indentation (except Makefile/Go), flag standalone `...` or `…` omission markers -> require language comment (`# ... omitted`). |
| **Notice discipline: allowed types, no stacked or nested notices, no steps in `Note`** | `notices` | AST callout check: `type in {note, caution, warning, success}`; flag adjacent notices (`node[i].isNotice && node[i+1].isNotice`); flag nested notices; flag `<ol>` inside `note`. |
| **No vague link text or raw URLs as link text; no duplicate links in same section** | `cross-references` | AST `[text](url)` check: ban `text` matching `^(click )?here$\|^this (document\|article\|page)$\|^link$\|^more$\|^https?://`; check duplicate `url` within same `H2` section. |
| **Goal/condition before action** | `sentence-structure` | Heuristic/regex: flag trailing clauses like `^Click .+ if you want to ` -> recommend `To <goal>, <action>`. |

### 2.2 Microsoft Writing Style Guide

*(Verified pages: `writing-step-by-step-instructions`, `brand-voice-above-all-simple-human`, `bias-free-communication`, `scannable-content/headings`, `top-10-tips-style-voice`)*

| Rule | Source page | Mechanical check (regex / AST / structural) |
| --- | --- | --- |
| **Sentence-style capitalization + capitalize first word after colon** | `top-10-tips-style-voice`, `scannable-content/headings` | AST heading/title check: lowercase non-proper words except word 1 and first word after `:`. |
| **No trailing `.` or `:` on titles, headings, or subheadings** | `top-10-tips-style-voice`, `scannable-content/headings` | Regex `[.:]\s*$` on every heading AST node -> error (`?` permitted). |
| **No consecutive headings without body text; >=2 sibling subheadings when subdividing** | `scannable-content/headings` | AST structural check: flag `heading[i]` directly followed by `heading[i+1]` with zero content nodes between; if `H2` contains `H3`, require `count(H3) >= 2`. |
| **Parallel structure in sibling headings; no `&` or `+`; `vs.` not `v.`/`versus`** | `scannable-content/headings`, `writing-step-by-step-instructions` | Sibling heading POS check (e.g., all verb phrases or all noun phrases); regex `[&+]` and `\b(v\.\|versus)\b` in headings -> require `vs.` and `and`. |
| **Punctuation hygiene: serial (Oxford) comma, one space after `.`/`:`, no spaces around em dash** | `top-10-tips-style-voice` | Regex `\s+—\s+\|\s+—\|—\s+` (flag spaced em dashes -> `word—word`); regex `[.:]  +\S` (double space); heuristic for missing Oxford comma in `A, B and C`. |
| **Step sentences: capitalized complete sentence ending in period; locator first; ` > ` UI paths** | `writing-step-by-step-instructions` | AST `<ol> > <li>` check: starts uppercase, ends `.` (or `:` before code/sublist), starts with imperative verb or locator (`On the...,` / `For...,`). UI path regex `\*\*[^*]+\*\*\s*>\s*\*\*[^*]+\*\*` (spaces around unbolded `>`). |
| **Bias-free pronouns & gendered nouns** | `bias-free-communication` | Regex blocklist: `\b(chairman\|mankind\|mans\|salesman\|manmade\|manpower\|he/she\|s/he)\b` and generic `\b(he\|him\|his\|she\|her\|hers)\b` (warn outside named-person examples). |

### 2.3 Diátaxis (`diataxis.fr`)

*(Verified pages: `/`, `tutorials/`, `how-to-guides/`, `reference/`, `explanation/`)*

Diátaxis defines four mutually exclusive documentation modes; its rules map cleanly to **per-page-kind AST structural & tone lints**:
- **Single-quadrant declaration & separation:** Every page must declare exactly one mode (`tutorial` | `how-to` | `reference` | `explanation`) so content does not bleed across quadrants.
- **How-to guides (`how-to-guides/`):**
  - *Rule:* Goal-oriented, assumes domain competence, excludes theoretical exposition and full API reference specs (link out instead).
  - *Mechanical check:* Require ordered actions/decisions; flag >1 conceptual background paragraph before first procedural/task section; flag full schema/attribute-list blocks inside a how-to page.
- **Reference (`reference/`):**
  - *Rule:* Austere, neutral description mirroring product machinery (`APIs, classes, functions`), consistent standard patterns, usage examples, **no tutorials/instructions/opinions**.
  - *Mechanical check:* Require standard section skeleton (e.g., schema/signature -> Parameters/Attributes -> Returns); flag `<ol>` step-by-step instructional sequences and promotional/opinionated adjectives (`simply`, `easily`, `awesome`, `recommended way` outside behavioral defaults).
- **Explanation (`explanation/`):**
  - *Rule:* Answers "why" (design decisions, constraints, tradeoffs, alternatives); title permits implicit `"About ..."` (`About ...`, `How ... works`).
  - *Mechanical check:* Title matches noun/concept/how-works pattern (no imperative task verb); flag `<ol>` setup recipes or full parameter reference dumps.
- **Tutorials (`tutorials/`):**
  - *Rule:* Practical learning lesson with concrete small steps and early visible results; avoids branching alternatives and deep theory.
  - *Mechanical check:* Require sequential numbered steps + expected output blocks; flag alternative-branching headings (`Alternatively`, `Option A / Option B`) inside the main flow.

### 2.4 Stripe's Published Writing & Docs Engineering Advice

*(Verified pages: `stripe.dev/blog/markdoc`, `markdoc.dev/docs/validation`, `increment.com/documentation/`)*

- **Stateless, declarative AST content (`stripe.dev/blog/markdoc`):** Stripe intentionally banned loops, variable assignment, and arbitrary executable code inside docs markup so content remains stateless and parsable as structured data.
  - *Mechanical check:* Reject embedded JSX/JS expressions, template loops, or raw HTML tags in Markdown/MDX source; allow only schema-registered semantic components.
- **Component & attribute schema validation (`markdoc.dev/docs/validation`):** Every tag/admonition has a formal schema (`type`, allowed `attributes`, allowed `children`).
  - *Mechanical check:* Validate frontmatter/callout types (`note`, `caution`, `warning`, `mistake`) and disallow invalid child nodes (e.g., **Stripe explicitly cites preventing headings nested inside callouts** and enforcing heading-level rules via AST validation).
- **AST-driven link & code-block validation (`stripe.dev/blog/markdoc`):**
  - *Mechanical check:* AST traversal validates every internal link route + `#anchor` against the site route table (zero broken internal links) and scans all `CodeFence` nodes for banned strings (e.g., hardcoded secret key prefixes `sk_live_` / `rk_live_` instead of placeholders/env vars).
- **Real-time IDE + CI gating:** Same validator runs both at author-time (editor feedback) and in CI before merge.

### 2.5 Write the Docs

*(Verified pages: `writethedocs.org/guide/writing/style-guides/`, `writethedocs.org/guide/docs-as-code/`)*

- **Docs-as-Code merge gates (`docs-as-code/`):** Docs live in plain-text markup alongside code, go through code review, and run **automated CI tests that block merging new features lacking documentation**.
  - *Mechanical check:* CI gate requiring doc coverage/update or passing doc-lint status before PR merge.
- **Animal-violence idiom check with technical-term allowlist (`style-guides/`):**
  - *Rule:* Flag idioms like `"kill two birds with one stone"`, `"beat a dead horse"`, `"more than one way to skin a cat"`, while **explicitly exempting** legitimate technical terms (`kill` Unix signal, `canary deployment`, `monkey-patching`).
  - *Mechanical check:* Phrase-level regex (`\bkill two birds\b|\bbeat a dead horse\b|\bskin a cat\b`) rather than naive single-word bans on `kill`, `canary`, or `monkey`, preventing false positives in technical docs.

---

## Section 3 — Model-Proof Writing Standard and Server-Checkable `docs_write` Lints

### 3.1 Published Evidence on Constraining Weak and Small Models

Frontier models infer intent from concise principles; small/cheap models (e.g., Haiku/Flash/mini tiers) follow instructions literally, drift when prose mixes rules with context, and fail silently when asked for open-ended prose quality. Five primary industry sources establish what reliably constrains weak models:

1. **Structural delimiters + positive framing + 3–5 diverse examples (Anthropic, OpenAI, Google):**
   - **Anthropic Prompting Best Practices** ([claude-prompting-best-practices.md](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices.md)) recommends sequential numbered instructions, XML boundary tags (`<instructions>`, `<context>`, `<input>`, `<examples>`), **3–5 relevant, diverse examples** in `<example>` tags, telling the model *what to do* rather than only what not to do, and matching prompt formatting to the desired output format.
   - **OpenAI Prompt Engineering** ([prompt-engineering.md](https://developers.openai.com/api/docs/guides/prompt-engineering.md)) and the **GPT-4.1 Prompting Guide** ([gpt4-1_prompting_guide](https://developers.openai.com/cookbook/examples/gpt4-1_prompting_guide)) note that small (`mini`/`nano`) models trade reasoning breadth for speed/cost and require more explicit instructions, clear Markdown + XML delimiters, few-shot examples, and literal single-sentence rules.
   - **Google Gemini Prompt Design Strategies** ([prompting-strategies](https://aistudio.google.com/docs/prompting-strategies)) places role/format requirements in the System Instruction or prompt top, places long context first with the concrete task + transition anchor at the end, and pairs explicit length constraints with few-shot examples.
2. **Schema-constrained decoding + post-schema business validation (OpenAI, Google):**
   - **OpenAI Structured Outputs** ([structured-outputs.md](https://developers.openai.com/api/docs/guides/structured-outputs.md)) and **Gemini Structured Outputs** ([structured-output](https://aistudio.google.com/docs/structured-output)) show that JSON Schema / Zod enforcement (`required`, `enum`, object shapes) deterministically eliminates field omissions and schema syntax drift—even on small models—while explicitly warning that **applications must still validate business rules the schema cannot express**.
3. **AST & rule-based prose linting with auto-actionable feedback (Stripe Markdoc, Vale, markdownlint, Google, Microsoft):**
   - **Stripe Markdoc** ([stripe.com/blog/markdoc](https://stripe.com/blog/markdoc), [markdoc.dev/docs/validation](https://markdoc.dev/docs/validation)) parses docs into an AST and runs schema + custom validators in CI and editor extensions, emitting structured `{ type, location, error: { id, level, message } }`.
   - **Vale** ([docs.vale.sh/topics/styles](https://docs.vale.sh/topics/styles), [substitution.md](https://docs.vale.sh/checks/substitution.md), [metric.md](https://docs.vale.sh/checks/metric.md)) models every prose lint as four deterministic parts: check type (`existence`, `substitution`, `metric`, `capitalization`), `scope` (`heading`, `sentence`, `text`), `message` + guidance link, and exact replacement `action`. Official **Google** ([headings](https://developers.google.com/style/headings), [tense](https://developers.google.com/style/tense), [tone](https://developers.google.com/style/tone), [procedures](https://developers.google.com/style/procedures)) and **Microsoft** ([top-10-tips-style-voice](https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice)) rules ship as concrete Vale YAML packs (`Google/Headings.yml`, `Google/Will.yml`, `Google/We.yml`), while **markdownlint** ([Rules.md](https://raw.githubusercontent.com/DavidAnson/markdownlint/main/doc/Rules.md)) enforces AST structure via `MD001` (heading increments), `MD024` (unique headings), `MD025` (single H1), `MD040` (fenced code language), and `MD043` (required heading allowlist and order).

#### Current Gap in 876's `docs_write` Pipeline

Inspection of `/root/projects/876-projects/` shows why weak models still produce internal-leaking or thin pages:
- `sdk/src/docs-templates.ts`: `compactDocsTemplate()` emits bare field descriptions and section names without worked examples, slot limits, or banned-phrase lists.
- `sdk/src/types/docs-units.ts`: `docsUnitInputSchema` (L28–50) leaves `fields` as `z.record(z.string(), z.unknown())` (L34; documented in `plan.md` §2).
- `apps/api/src/modules/docs/docs.units.repository.ts`: calls `missingDocsFields()` and `lintUnitWarnings(unit)`, and prepends a `Structured fields` JSON fence as section 0.
- `apps/api/src/modules/docs/docs.content-contracts.ts`: `lintPatchSections()` implements `HARD_PATTERNS` (`task-list`, `work-heading`, `report-heading`) and `SOFT_PATTERNS` (`delivery-deixis`, `first-person`, `change-narration`, `issue-ref`, `time-relative`, `new-content`), **but `lintUnitWarnings()` (called by `docs_write`) only checks D34 placeholders, 9 `DOCS_CHANGE_NOTE_PHRASES`, and thin quickstarts**—and `validateBatch()` in `docs.unit-publication.repository.ts` drops `lintPatchSections` warnings and returns only a generic `"Batch contains invalid documentation content."` string on patch errors, giving a weak model no clue what to fix.

### 3.2 Model-Proof Instruction Architecture for 876

To make every model (frontier or small/free) produce Stripe-grade pages on the first or second attempt, 876 should combine **five stacked layers** in `compactDocsTemplate()`, `guidance/documentation-standard.md`, `guidance/agent-text.md`, and `docs_write`:

#### Layer 1: Per-Kind Typed Fields Schema + Fixed-Heading Fill-in Skeletons

Replace `z.record(z.string(), z.unknown())` on `docs_write` input with per-`kind` Zod schemas derived from `DOCS_TEMPLATES[kind].fields` (strict enum values, required object keys like `{type, label, source}` on `entryPoints` and `{name, type, required, default, description}` on `parameters`), and have `compactDocsTemplate(kind, depth)` emit a **literal Markdown + JSON fill-in skeleton** with fixed headings matching `DOCS_TEMPLATES[kind].sections` (`MD043` pattern) and inline slot caps *(aligned with the Stripe-updated section names in Sections 4.2 and 6.2 once rolled into `DOCS_TEMPLATES`)*:

```markdown
<!-- Skeleton emitted by compactDocsTemplate('feature', 'standard') -->
title: "<Product-area noun or verb phrase, <= 60 chars, no file paths>"
summary: "<1 plain sentence, <= 160 chars, stating what a user can accomplish>"
fields:
  purpose: "<2-5 sentences, <= 110 words. Plain words only: NO file paths, NO symbols, NO PR/phase refs.>"
  actors: ["<Role or caller, e.g. Organization owner>"]
  entryPoints: [{"type": "screen|menu|shortcut|endpoint|sdk|command|event|schedule", "label": "<UI button or API route>", "source": "<path#symbol>"}]
  behaviour: ["<Observable step in present tense, <= 30 words each>"]
  # (plus remaining feature fields required at standard depth)
sections:
  - heading: "In plain words"   # (or "Overview" once Section 4.2 template rename lands)
    markdown: "<Leave empty to auto-render fields.purpose, OR add 1 clarifying non-code example. Never write 'See fields.'>"
  - heading: "How to use it"
    markdown: "1. <Imperative step naming the exact button, command, or call.>\n2. <Expected result.>"
```

#### Layer 2: Paired Good vs. Bad Worked Examples (Multishot, XML-Delimited)

Include 3–4 paired 876-flavored `<examples>` in `guidance_get("projects/progressive-docs")` and select 1 kind-matched pair inside `compactDocsTemplate(kind, depth)`:

##### Pair 1 — `feature` Lede (`purpose` / `In plain words` or `Overview`)
- **Bad (leaks change history, paths, and symbols):**
  > In this PR (#124), we updated `apps/api/src/modules/docs/docs.units.repository.ts` so `publishUnits` sets `unitStatus` to `'draft'` and calls `lintUnitWarnings()`. Previously, documentation was unchanged by this change and stayed in progress.
- **Good (Stripe-style plain words, present tense, zero internals):**
  > Publish product documentation pages directly from your workspace and verify that required fields are filled. Each write stores a live revision (or queues it for approval when `docs.approval` is enabled) and immediately lists any missing fields or style warnings so the author can fix them before finishing.

##### Pair 2 — `business-rule` (`rule` + `formula` + `enforcedAt` separation)
- **Bad (buries code internals in reader prose and uses vague dodge):**
  > `calculateProration` in `billing.service.ts#L84` checks `invoice.status !== 'void'` and computes `(remainingMs / totalMs) * amount`. See code for edge cases. Currently throws `ERR_INV` if negative.
- **Good (plain summary rule + table; code trace isolated to maintainer block):**
  > **Rule:** Upgrading a subscription mid-cycle credits the unused seconds of the old plan and charges the remaining seconds of the new plan on the next or immediate invoice.
  > **Worked example:** Upgrading from a $10/month plan to a $20/month plan halfway through the period produces a `-$5.00` credit and a `+$10.00` charge (`+$5.00` net).
  > *(File path `billing.service.ts#calculateProration` placed only in collapsed `Maintainer details` / `enforcedAt` metadata.)*

##### Pair 3 — `how-to` / `quickstart` Title & Steps
- **Bad (gerund title, zero runnable command, `"See ..."` placeholder):**
  > **Title:** Configuring Webhook Retries
  > **Steps:** See `mcp/README.md` for details. Next, we will enable retries in the config.
- **Good (imperative bare-infinitive title, numbered steps, runnable command, expected output):**
  > **Title:** Configure webhook retries
  > **Steps:**
  > 1. Open **Settings > Webhooks** and select **Add endpoint**.
  > 2. Paste your HTTPS URL and verify delivery with the CLI:
  >    ```bash
  >    eight76 webhooks test --endpoint wh_123
  >    ```
  > 3. **Result:** The terminal prints `200 OK` and the **Deliveries** tab shows `Delivered`.

##### Pair 4 — `endpoint` / `sdk-method` Parameter Descriptions
- **Bad (tautology with missing constraints):**
  > `customerId` (`string`): The customer ID.
- **Good (Stripe-style: purpose + format/constraint + default/enum behavior):**
  > `customerId` (`string`, required): The unique ID of the customer this invoice bills (for example, `cus_9s6XKzkNRiz8i3`). Must belong to the same organization as the request credential.

#### Layer 3: Explicit Banned Phrases & Positive Replacement Table

Weak models fail on abstract bans ("write cleanly"). Give them a mechanical find-and-replace table extending `DOCS_CHANGE_NOTE_PHRASES` (`sdk/src/docs-templates.ts`) and `SOFT_PATTERNS` (`docs.content-contracts.ts`):

| Category | Banned Tokens / Patterns (Outside Fences & Maintainer Trace) | Required Replacement |
| --- | --- | --- |
| **Change-note deixis (D34)** | `this PR`, `in this PR`, `PR #`, `this change`, `unchanged by this change`, `this phase`, `as before`, `previously`, `implementation in progress`, `remain unfinished`, `currently`, `recently`, `lately`, `follow-up`, `was added`, `has been updated`, `new` (outside Changelog) | State present-tense current behavior directly (`"Creates an invoice"`). History belongs in Reports/Changelog. |
| **Placeholders & dodges (D07/D32)** | `TBD`, `TODO`, `N/A`, `unknown` (bare), `coming soon`, `{}`, `...`, `See fields`, `See code`, `See README`, `refer to implementation` | Fill the actual behavior, omit optional empty fields (D32), or mark `confidence: "inferred"` / `status: "undefined"` + explicit `openQuestions`. |
| **First-person & future/hypothetical tense (Google/Microsoft Vale)** | `we `, `we're`, `we've`, `our `, `ours`, `us `, `let's`, `I `, `will ` (for immediate behavior), `would ` | Impersonal present tense or direct second person (`"Stripe returns..."` / `"Run..."`). Allow `will` only for genuinely delayed async execution. |
| **Fluff & certainty hedges** | `obviously`, `basically`, `simply`, `easily`, `just `, `as you can see`, `note that` | Delete the filler word and start with the subject or imperative verb. |
| **Work-artifact scaffolding (`HARD_PATTERNS`)** | `- [ ]`, `- [x]`, headings `Todo`, `Phase N`, `Acceptance criteria`, `Changed files`, `Tests run`, `Remaining work` | Never write plan/report structures in Docs; move to Plans or execution Reports. |
| **Reader-prose internal leaks** | Repo paths (`apps/...`, `packages/...`, `src/...`, `*.ts`, `*.tsx`), symbol anchors (`foo#bar`, `line 42`), `JSON schema`, `unitStatus`, `Prisma` in `purpose`/`In plain words`/`Overview`/`Rule`/`What the user sees` | Move file paths and symbol names into `sources[]`, `enforcedAt[]`, `thrownBy[]`, or the collapsed `Maintainer details` / `How it is built` section. |

#### Layer 4: Hard Length, Sentence, and Structural Limits

Consistent with D34 ("No minimum word count. A short reference page with its contract, example and errors is complete"), limits are **density ceilings and structural floors**:
- `title`: `<= 65` chars (`<= 60` recommended; paired with optional `sidebarLabel <= 35` chars per Section 5.2); sentence case; **how-to / quickstart** starts with a bare-infinitive imperative verb (no `-ing` gerunds); **concept / object / resource** uses a noun phrase (or `The <PascalCase> object` per Section 5.1).
- `summary`: `1` sentence, `<= 160` chars (existing schema ceiling; target `<= 16` words as the visible `# H1` subtitle lede), no file paths or code fences.
- Lede (`purpose` / `In plain words` / `Overview`): `2–5` sentences, `<= 110` words (`overview`, `feature`, `workflow`, `business-rule`); `1–2` sentences, `<= 45` words for `sdk-resource.description`, `endpoint`, `analytics-report.definition`; `1–2` sentences, `<= 45` words for `business-rule.rule` *(harmonizing initial `<= 35`-word 1-sentence calibration in `DW-07` with Section 6.2's `1–2`-sentence `<= 45`-word template)*.
- Prose sentence ceiling: `<= 30` words per sentence target (`DW-14` warns above `35` words; error above `45` words in `purpose`/`rule`).
- Paragraph ceiling: `<= 75` words per paragraph before a heading, list, or table.
- Parameter / attribute descriptions (`params`, `parameters`, `object`, `props`, `fields`, `inputs`, `keys`): every item requires non-empty `type` + `>= 4`-word plain-language description that is not equal to the parameter's `name`.
- Headings: exact match to `DOCS_TEMPLATES[kind].sections` allowlist and order (plus optional collapsed `Maintainer details` / `How it is built` block where applicable); no skipped heading levels (`MD001`), no duplicate headings (`MD024`), no empty sections (D32).

#### Layer 5: Deterministic Pre-Flight Checklist (End of Brief / `docs_check` Footer)

Place this 8-point binary checklist at the **end** of the prompt (per Google's instruction-recency guidance):

```text
Before calling docs_write, verify every answer is YES:
1. Title: Sentence case? Starts with an imperative verb (Create/Configure/Run) if how-to or quickstart?
2. Lede / Rule: Free of repo paths (src/, .ts), symbol names, PR/Issue IDs, and "this change / previously / will"?
3. Fields vs. Prose: Every required field at depth {depth} filled with real values (no TBD/N/A/See fields), and no prose section repeating a field word-for-word?
4. Parameters / Inputs: Does every parameter, field, or input state its type AND a full-sentence purpose (not just its own name)?
5. Worked / Code Example: If endpoint, sdk-method, symbol, or quickstart, is there a runnable fenced block with a language tag (```bash / ```ts)? If business-rule, is there a concrete numeric/scenario example?
6. Reader vs. Maintainer Split: Are file paths and code symbols strictly inside sources[], enforcedAt[], thrownBy[], or the collapsed Maintainer block?
7. Uncertainty: Is anything you could not verify directly marked confidence: "inferred" or openQuestions[] instead of guessed?
8. Headings: Do section headings match the template allowlist in exact order with zero skipped heading levels?
```

### 3.3 Server-Checkable `docs_write` Lint Specification

#### Design Principles for Weak-Model Self-Correction

1. **Unify `lintPatchSections` + `lintUnitWarnings` into one `lintDocsUnit()` pipeline** inside `apps/api/src/modules/docs/docs.content-contracts.ts`, returning structured `errors` (block write with HTTP 400 / MCP tool error) and `warnings` (save + surface in `docs_write` response and Maintain Coverage, honoring D07/D34).
2. **Scope-aware AST parsing (Stripe Markdoc / Vale pattern):** Strip fenced code blocks (`proseOutsideFences`) and `sources`/`enforcedAt`/`thrownBy`/`signature`/`Maintainer details`/`How it is built` blocks before running prose-leakage, tense, or placeholder checks so legitimate code snippets never trigger false positives.
3. **Every finding returns `{ unitKey, ruleId, section, severity, match, message, fixHint }`** formatted so even a small model can repair its payload in a single retry without guessing.

#### Complete `docs_write` Lint Rule Catalog

| Rule ID | Target Kind(s) & Scope | Exact Check Logic (AST / Regex / Heuristic) | Severity | Actionable Message Returned to Writing Model |
| --- | --- | --- | --- | --- |
| **`DW-01`** *(existing `HARD_PATTERNS`)* | All kinds; all sections (outside fences) | Match `/^[ \t]*(?:[-*+]\|\d+[.)])[ \t]+\[[ xX]\]/m`, or headings matching `work-heading` (`Todo`, `Phase N`, `Acceptance criteria`) or `report-heading` (`Changed files`, `Tests run`, `Remaining work`). | **`error`** (block) | `[{unitKey} / {section}] Rejecting write: work-artifact structure "{match}" belongs in a Plan or execution Report, not Docs. Remove the checklist/heading and describe current software behavior.` |
| **`DW-02`** | All kinds; all string fields + section bodies (outside code-example secret placeholders like `sk_test_EXAMPLE`) | Match secret patterns: `/(?:sk_live_\|rk_live_\|pk_live_\|ghp_[A-Za-z0-9]{20,}\|AKIA[0-9A-Z]{16}\|-----BEGIN [A-Z ]*PRIVATE KEY-----\|Bearer\s+(?!<\|YOUR_\|EXAMPLE)[A-Za-z0-9._-]{20,})/i` or non-empty `config.keys[].value`. | **`error`** (block) | `[{unitKey} / {section}] Rejecting write: detected credential/secret pattern "{redactedPrefix}...". Replace with a placeholder like "<YOUR_API_KEY>" or name only the environment variable key.` |
| **`DW-03`** | All kinds; `summary` + `fields` required at `depth` (`D07`) | Check `summary.length <= 160` and non-placeholder; run `missingDocsFields(kind, fields, depth)` plus fail if string matches `MISSING_FIELD_PLACEHOLDER` (`unknown`, `n/a`, `tbd`, `todo`) or `"..."`. | **`warn`** at `basic`/`standard` (keeps gap open per D07); **`error`** if `fields` violates Zod type shape | `[{unitKey}] Missing or invalid fields for depth "{depth}": {missingFields}. Provide concrete values from code; for a list with zero items pass [].` |
| **`DW-04`** *(extends D34 `placeholder`)* | All kinds; non-empty sections & text fields | After `proseOutsideFences`, trim and flag if `isDocsPlaceholder(text)` (`""`, `"{}"`, or `/^See\s+/i` with `< 12` words) OR matches `/^(?:tbd\|todo\|n\/?a\|coming soon\|to be documented\|\.{3,})\.?$/i`. | **`warn`** (D34; **`error`** on `fields.purpose` / `fields.rule` at `extensive`) | `[{unitKey} / {section}] Placeholder text ("{match}") is not allowed. Write what the software does today, or omit optional empty sections so nothing empty renders.` |
| **`DW-05`** *(extends D34 `change-note`)* | All kinds except `decision`; reader prose outside fences | Run `findDocsChangeNotePhrases` (`DOCS_CHANGE_NOTE_PHRASES` + `SOFT_PATTERNS` `delivery-deixis`: `\b(?:this pr\|in this pr\|this change\|this phase\|as before\|previously)\b/i`, `issue-ref`: `/#\d+\|\b[A-Z]{2,}-[A-Z0-9-]*\d+\b/`, `change-narration`: `\b(?:was\|were\|has been\|have been)\s+(?:added\|removed\|changed\|updated\|moved\|renamed\|refactored)\b/i`). Ignore `decision` refs inside `fields.decisions`. | **`warn`** | `[{unitKey} / {section}] Phrase "{match}" reads like a change note or ticket reference. Rewrite in present tense describing what the software does now (e.g., replace "was added" with "supports").` |
| **`DW-06`** | `how-to`, `quickstart` (titles); `endpoint`, `data-model`, `sdk-resource`, `concept` (titles per Section 5.1) | For `how-to` / `quickstart`: tokenize first word of `title`; match against curated verb/bare-infinitive lexicon (or reject gerunds `/^[A-Z]?[a-z]+ing\b/` and leading articles `/^(?:A\|An\|The)\b/`). Reject `^(GET\|POST\|PUT\|PATCH\|DELETE)\b` and `/` paths on `endpoint`; reject internal mechanism nouns (`evaluator`, `router mounts`, `attribution`) in product titles; reject ALL CAPS or trailing punctuation `/[.?!:]$/` (`Google/Headings.yml`, Microsoft headings). | **`warn`** (upgrade to `error` for `quickstart`/`how-to` gerunds or raw `GET/POST` endpoint titles if `gate=all`) | `[{unitKey}] Title "{title}" should use sentence case and start with an imperative verb (for example, "Configure retries" instead of "Configuring retries" or "How to configure...").` |
| **`DW-07`** | `overview`, `feature`, `workflow`, `business-rule`, `ui-surface`, `concept`, `endpoint`, `sdk-resource` | Count sentences (`split(/[.!?]+(?:\s\|$)/)` outside code/abbreviations) and words in `fields.purpose`, `fields.rule`, `fields.description`, and `In plain words` / `Overview` / `Rule` section: `business-rule.rule` `> 1` sentence or `> 35` words *(reconciled target with Section 6.2: `> 2` sentences or `> 45` words)*; `purpose`/`In plain words`/`Overview` `> 5` sentences or `> 110` words; `endpoint`/`sdk-resource` lede `> 2` sentences or `> 50` words (`45`-word target). | **`warn`** | `[{unitKey} / {section}] Lede is {sentenceCount} sentences ({wordCount} words), exceeding the limit ({maxSentences} sentences, {maxWords} words). Tighten to plain summary sentences and move details below.` |
| **`DW-08`** | Reader-facing prose (`summary`, `fields.purpose`, `fields.rule`, `In plain words`, `Overview`, `Rule`, `What the user sees`, `When it applies`, `How to use it`) on non-maintainer kinds | Outside inline code used strictly for user-typed commands on `cli-command`/`quickstart`: match repo paths `/(?:apps\|packages\|src\|mcp\|sdk\|cli)\/[a-zA-Z0-9._/-]+/`, file extensions `/\b[\w.-]+\.(?:tsx?\|jsx?\|py\|go\|sql\|prisma\|ya?ml)\b/`, symbol anchors `/#[a-zA-Z_]\w*\(\)?/`, or `line \d+`. Explicitly exempt `sources[]`, `enforcedAt[]`, `thrownBy[]`, `Maintainer details` / `How it is built` collapsed block, and `module` / `symbol` / `runbook` kinds. | **`error`** in `fields.rule`, `fields.purpose`, `summary`; **`warn`** in other reader sections | `[{unitKey} / {section}] Reader-facing text contains internal code reference "{match}". Remove file paths and symbol names from reader prose and place them in sources[], enforcedAt[], or the collapsed Maintainer block.` |
| **`DW-09`** | `endpoint`, `sdk-method`, `sdk-resource`, `data-model`, `symbol`, `component`, `cli-command`, `config`, `business-rule`, `analytics-report` | Iterate each structured entry in `params`, `parameters`, `object`, `props`, `fields`, `inputs`, `keys`, `columns`, `filters`: verify non-empty `type` (except `inputs` if schema omits) AND `description` has `>= 4` words, is not a placeholder, and normalized `description !== normalized(name)`. | **`error`** if `type` missing on contract kind; **`warn`** if tautological or `< 4` words | `[{unitKey}] Field/parameter "{paramName}" needs both an explicit type and a one-sentence plain-language purpose (at least 4 words, not just repeating "{paramName}").` |
| **`DW-10`** | `endpoint`, `sdk-method`, `symbol`, `event`, `quickstart`, `business-rule` (at `standard`/`extensive` per template depth) | AST/regex check for fenced code blocks `/^```([a-z0-9_-]+)/m`: `quickstart` / `sdk-method` / `symbol` / `endpoint` (`extensive`) require at least one fenced block with an explicit language tag (`MD040`, rejecting bare ```` ``` ````); `business-rule` requires either a numeric worked example (`/\d/` with currency/unit/dates in `Worked example`) or structured scenario table. Also checks `quickstart` has `>= 2` steps + non-empty `result` (`D34`). | **`warn`** (`thin-quickstart` / missing example; blocks gap closure at `extensive` via D07) | `[{unitKey}] Missing concrete example: add a fenced code block with a language tag (e.g., \`\`\`bash or \`\`\`ts) showing a real request/command and its output (or a numeric scenario for business-rule).` |
| **`DW-11`** | All templated kinds (`DOCS_TEMPLATES[kind]`) | Parse H2 headings from `sections[].heading` (excluding synthetic `Structured fields`). Check (a) every heading is in `DOCS_TEMPLATES[kind].sections` (plus optional allowed `Maintainer details` / `How it is built`), and (b) relative order matches `DOCS_TEMPLATES[kind].sections` (`MD043` subsequence match, allowing omitted empty optional sections per D32). | **`error`** on unknown/leaked heading (e.g., `Implementation notes`, `Structured fields` authored manually); **`warn`** on out-of-order headings | `[{unitKey}] Heading "{heading}" is not in the allowed headings for "{kind}": [{allowedHeadings}]. Rename or move content into the closest standard section.` |
| **`DW-12`** | All kinds; Markdown AST across all sections | Check `MD001` (no skipped heading levels inside a section, e.g., `##` directly to `####`), `MD025` (no `# ` H1 inside section bodies—title owns H1), and `MD024` (no duplicate section headings). | **`warn`** (or **`error`** for `# ` H1 duplication) | `[{unitKey} / {section}] Heading structure error ({rule}): {detail}. Use ## for top-level sections and ### for subsections without skipping levels.` |
| **`DW-13`** | All kinds (`D32` anti-duplication) | Normalize section prose (`lowercase`, strip punctuation/backticks/whitespace) and compare against `summary` or any field rendered in the same section via `FIELD_SECTIONS` (`D32`). Flag if section prose equals or is a substring of `summary` or a field value in the same block. | **`warn`** | `[{unitKey} / {section}] Section prose repeats structured field "{fieldName}" verbatim. Leave the prose section empty (D32 renders the field automatically) or add distinct clarifying context.` |
| **`DW-14`** | All reader prose; outside fences | First-person plural / future-tense / fluff check (Vale `Google/We.yml`, `Google/Will.yml`): flag `\b(?:we\|we're\|we've\|our\|ours\|us\|let's)\b/i`, `\b(?:obviously\|basically\|simply\|easily)\b/i`, and `\bwill\b` (outside `how-to` async wait notes), plus sentences `> 35` words (`> 45` words in `purpose`/`rule`). | **`warn`** (**`error`** for `> 45`-word sentences in `purpose`/`rule`) | `[{unitKey} / {section}] Style warning ({code}): found "{match}". Use present tense and direct third/second person (for example, "The server returns..." instead of "We will return...").` |

#### Integration Note for 876 (`docs.units.repository.ts`)

- Run `DW-01`..`DW-14` inside a single pure function `lintDocsUnit(input, template, depth)` shared between `docs_write` and `docs_check` readiness checks (forming the Stage 3 zero-token server gate in Section 7.5).
- Return `errors` and `warnings` **per unit** in `docs_write` response text (never a generic batch exception), and never store a page that fails `DW-01` (work-artifact leaks), `DW-02` (secrets), `DW-08` (internal path leaks in `summary`/`purpose`/`rule`), or `DW-11` (disallowed headings). Keep `DW-03`..`DW-07`, `DW-09`, `DW-10`, `DW-12`..`DW-14` as non-blocking warnings unless `docs.gate` / depth requires field completeness (preserving D07 and D34), triggering auto-escalation on the 2nd failed `docs_write` pass per Section 7.6.

---

## Section 4 — Gap Analysis: 876 Progressive Docs vs. Stripe

*(Read-only audit of `plans/progressive-documentation-standard/*`, `sdk/src/docs-{templates,rules,archetypes,vocabulary,readiness}.ts`, `sdk/src/types/docs.ts`, `src/features/docs/*`, and `apps/api/src/modules/docs/docs.catalog.ts`, compared against verified `docs.stripe.com` pages fetched 2026-11-16.)*

### 4.1 Complete Inventory of 876 Progressive Docs Definitions

#### A. Page Kinds & Templates (`sdk/src/docs-templates.ts`)

- **`DOCS_DEPTHS`** (L7): `'basic' | 'standard' | 'extensive'`. **`DOCS_PROJECT_TYPES`**: 10 software container types (incl. `library-sdk`, `ui-kit`, `cli`). Note: `defineDocsTemplate` (L293) defaults template `title` to raw internal `kind`.
- **All 27 `DOCS_UNIT_KINDS`** (`DOCS_TEMPLATES`, L12–40 & L317–1502; 2-tuple field specs default to `'standard'`):

| Kind | Mode / Modeled on | Fields (`name: type \| depth -> FIELD_SECTIONS section`) | `sections[]` | `exhibits` |
| :--- | :--- | :--- | :--- | :--- |
| `overview` | `overview` / C4 context | `purpose: string\|basic -> In plain words`, `users: string[]\|basic -> Who uses it`, `capabilities: string[]\|basic -> What it does`, `parts: string[]\|standard -> What it is made of`, `dependsOn: string[]\|standard -> What it depends on`, `ownsData: string[]\|standard -> What it is made of`, `quickstart: string\|standard -> Quickstart`, `boundaries: string[]\|standard -> Boundaries`, `status: string\|extensive -> In plain words` | In plain words, Who uses it, What it does, What it is made of, What it depends on, Quickstart, Boundaries | — |
| `architecture` | `architecture` / C4 | `context: string\|standard -> Context`, `containers: {name,kind,entityKey,responsibility}[]\|standard -> Parts`, `dependencies: {name,entityKey,why}[]\|standard -> Parts`, `dataFlow: string\|standard -> Data flow`, `constraints: string[]\|standard -> Constraints`, `dataOwnership: {model,owner}[]\|extensive -> Data ownership`, `decisions: string[]\|extensive -> Constraints` | Context, Parts, Data flow, Data ownership, Constraints | `diagram.flow`, `diagram.sequence` |
| `module` | `explanation` / Diataxis | `purpose: string\|standard -> Responsibility`, `entryPoints: string[]\|standard -> Public surface`, `dependencies: string[]\|standard -> Dependencies`, `exports: string[]\|standard -> Public surface`, `invariants: string[]\|standard -> Invariants` | Responsibility, Public surface, Dependencies, Invariants | — |
| `endpoint` | `reference` / Stripe / OpenAPI | `method: string\|standard -> Request`, `path: string\|standard -> Request`, `auth: string\|standard -> Authentication`, `permissions: string[]\|standard -> Authentication`, `dataScope: string\|standard -> Authentication`, `params: {name,in,type,required,default,description}[]\|standard -> Parameters`, `requestBody: schema\|standard -> Request`, `responses: {status:schema}\|standard -> Responses`, `errors: string[]\|standard -> Errors`, `sideEffects: string[]\|standard -> Side effects`, `example: string\|extensive -> Example` | Request, Authentication, Parameters, Responses, Errors, Side effects, Example | — |
| `data-model` | `reference` / Prisma / SQL | `name: string\|standard -> Fields`, `fields: {name,type,required,default}[]\|standard -> Fields`, `relations: object[]\|standard -> Relations`, `indexes: string[]\|standard -> Indexes`, `constraints: string[]\|standard -> Constraints` | Fields, Relations, Indexes, Constraints | — |
| `symbol` | `reference` / JSDoc | `signature: string\|standard -> Signature`, `parameters: object[]\|standard -> Parameters`, `returns: string\|standard -> Returns`, `throws: string[]\|standard -> Throws`, `example: string\|extensive -> Example` | Signature, Parameters, Returns, Throws, Example | — |
| `component` | `reference` / Radix / shadcn / Tailwind (`onlyIn: ['ui-kit']`) | `import: string\|standard -> Usage`, `props: {name,type,default,required}[]\|standard -> Props`, `parts: string[]\|standard -> Parts`, `variants: object[]\|standard -> Variants`, `a11y: {role,keys}\|standard -> Accessibility`, `utilities: {class,css}[]\|standard -> Utilities` | Usage, Props, Parts, Variants, Accessibility, Utilities | — |
| `cli-command` | `reference` / clig.dev | `usage: string\|standard -> Usage`, `args: object[]\|standard -> Arguments`, `flags: {long,short,type,default,env}[]\|standard -> Flags`, `exitCodes: {code:meaning}\|standard -> Exit codes`, `env: object[]\|standard -> Environment` | Usage, Arguments, Flags, Exit codes, Environment | — |
| `config` | `reference` / 12-factor | `keys: {name,type,default,required,secret,scope,description}[]\|standard -> Keys` | Keys, Precedence, Examples *(no fields mapped to Precedence/Examples)* | — |
| `error` | `reference` / Firebase | `code: string\|standard -> Meaning`, `namespace: string\|standard -> Meaning`, `status: number\|standard -> Meaning`, `meaning: string\|standard -> Meaning`, `causes: string[]\|standard -> Causes`, `resolution: string[]\|standard -> Resolution`, `thrownBy: string[]\|standard -> Causes`, `retryable: boolean\|standard -> Retry behavior` | Meaning, Causes, Resolution, Retry behavior | — |
| `event` | `reference` / AsyncAPI | `name: string\|standard -> Payload`, `payload: schema\|standard -> Payload`, `producer: string\|standard -> Producers and consumers`, `consumers: string[]\|standard -> Producers and consumers`, `delivery: string\|standard -> Delivery`, `ordering: string\|standard -> Delivery`, `example: string\|extensive -> Example` | Payload, Producers and consumers, Delivery, Example | — |
| `job` | `runbook` / SRE runbooks | `trigger: string\|standard -> Trigger`, `inputs: schema\|standard -> Inputs and outputs`, `outputs: schema\|standard -> Inputs and outputs`, `retries: string\|standard -> Retries`, `idempotency: string\|standard -> Retries`, `failureRecovery: string\|standard -> Recovery` | Trigger, Inputs and outputs, Retries, Recovery | — |
| `concept` | `explanation` / Diataxis | `definition: string\|standard -> Definition`, `invariants: string[]\|standard -> Invariants`, `relationships: string[]\|standard -> Relationships`, `examples: string[]\|extensive -> Examples` | Definition, Invariants, Relationships, Examples | — |
| `how-to` | `how-to` / Diataxis | `goal: string\|standard -> Prerequisites`, `prerequisites: string[]\|standard -> Prerequisites`, `steps: string[]\|standard -> Steps`, `verification: string\|standard -> Verification`, `troubleshooting: string[]\|standard -> Troubleshooting` | Prerequisites, Steps, Verification, Troubleshooting | — |
| `decision` | `architecture` / Nygard ADR | `status`, `context`, `decision`, `consequences: string[]`, `alternatives: string[]` (all `standard`, 1:1 via `sectionKey`) | Status, Context, Decision, Consequences, Alternatives | — |
| `feature` | `explanation` / Stripe product guides | `purpose: string\|basic -> In plain words`, `actors: string[]\|basic -> How to use it`, `entryPoints: {type,label,source}[]\|basic -> How to use it`, `behaviour: string[]\|basic -> How it works`, `preconditions: string[]\|standard -> How to use it`, `options: {name,values,default,effect}[]\|standard -> Options`, `effects: string[]\|standard -> What it changes`, `businessRules: string[]\|standard -> Rules`, `permissions: string[]\|standard -> Rules`, `failures: {when,whatHappens}[]\|standard -> When it fails`, `dependsOn: string[]\|standard -> How it works`, `limits: string[]\|standard -> Limits`, `variants: {name,difference}[]\|extensive -> Options`, `related: string[]\|extensive -> Related`, `checkItWorks: string[]\|extensive -> Check it works`, `examples: {situation,result}[]\|extensive -> Check it works` | In plain words, How to use it, How it works, Options, Rules, What it changes, When it fails, Limits, Check it works, Related *(view splits Rules)* | `diagram.flow`, `explainer.steps`, `model.scenarios` |
| `workflow` | `explanation` / C4 dynamic diagram | `purpose: string\|standard -> In plain words`, `trigger: string\|standard -> Trigger`, `participants: {name,kind,entityKey}[]\|standard -> Sequence`, `steps: {actor,action,sync,source}[]\|standard -> Sequence`, `sideEffects: string[]\|standard -> Side effects`, `failurePaths: {at,behaviour,recovery}[]\|standard -> Failure paths`, `idempotency: string\|extensive -> Failure paths`, `completion: string\|standard -> Completion` | In plain words, Trigger, Sequence, Side effects, Failure paths, Completion | `diagram.sequence`, `diagram.states` |
| `business-rule` | `reference` / DDD policy | `purpose: string\|standard -> In plain words`, `rule: string\|standard -> Rule`, `status: 'specified'\|'observed'\|'undefined'\|standard -> Rule`, `inputs: {name,type,source}[]\|standard -> Inputs and outcome`, `outcome: string\|standard -> Inputs and outcome`, `formula: string\|standard -> Inputs and outcome`, `triggers: string[]\|standard -> Rule`, `enforcedAt: string[]\|standard -> Where it is enforced`, `edgeCases: {case,behaviour}[]\|extensive -> Edge cases`, `openQuestions: string[]\|standard -> Open questions` | In plain words, Rule, Inputs and outcome, Edge cases, Where it is enforced, Open questions | `model.scenarios`, `diagram.states` |
| `integration` | `reference` / C4 external system | `provider: string -> Purpose`, `direction: 'outbound'\|'inbound'\|'both' -> Purpose`, `purpose: string -> Purpose`, `operations: string[] -> Operations`, `auth: string -> Authentication`, `dataShared: string[] -> Data shared`, `failureBehaviour: string -> Failure behaviour`, `config: string[] -> Configuration` (all `standard`) | Purpose, Operations, Authentication, Data shared, Failure behaviour, Configuration | `diagram.sequence` |
| `sdk-resource` | `reference` / Stripe API objects | `name: string -> Overview`, `package: string -> Overview`, `description: string -> Overview`, `object: {name,type,required,nullable,description}[] -> The object`, `methods: string[] -> Methods`, `events: string[] -> Methods` (all `standard`) | Overview, The object, Methods | `data.schema` |
| `sdk-method` | `reference` / Stripe API reference | `resource: string\|standard -> Usage`, `signature: string\|standard -> Usage`, `parameters: {name,type,required,default,description}[]\|standard -> Parameters`, `returns: {type,description}\|standard -> Returns`, `errors: {code,when}[]\|standard -> Errors`, `examples: {language,title,code}[]\|extensive -> Examples`, `since: string\|extensive -> Usage` | Usage, Parameters, Returns, Errors, Examples | — |
| `metric` | `reference` / Stripe Sigma / metric catalog | `key: string\|standard -> Definition`, `owner: string\|standard -> Where it is shown`, `category: string\|standard -> Definition`, `unit: string\|standard -> Definition`, `dataScope: string\|standard -> Where it is shown`, `definition: string\|standard -> Definition`, `source: string\|standard -> How it is computed` | Definition, How it is computed, Where it is shown | — |
| `analytics-report` | `reference` / report catalog | `key: string\|standard -> What it answers`, `owner: string\|standard -> What it answers`, `category: string\|standard -> What it answers`, `dataScope: string\|standard -> What it answers`, `columns: {name,type,description}[]\|standard -> Columns`, `filters: {name,type,description}[]\|standard -> Filters`, `definition: string\|standard -> What it answers`, `source: string\|standard -> What it answers` | What it answers, Columns, Filters | — |
| `ui-surface` | `explanation` / Screen inventory | `purpose: string\|basic -> What it is for`, `route: string\|basic -> What it is for`, `audience: string[]\|basic -> What it is for`, `regions: {name,shows}[]\|standard -> Layout`, `actions: {control,does,feature}[]\|standard -> Actions`, `states: {state,shows}[]\|standard -> States`, `dataShown: string[]\|extensive -> Layout`, `screenshots: string[]\|extensive -> States` | What it is for, Layout, Actions, States | — |
| `permissions` | `reference` / Role and permission matrix | `subject: string\|standard -> Roles`, `roles: {name,description}[]\|standard -> Roles`, `grants: {permission,roles,allows}[]\|standard -> Permissions`, `dataScope: string\|standard -> Data scope`, `enforcedAt: string[]\|standard -> Where it is enforced`, `notEnforced: string[]\|extensive -> Where it is enforced` | Roles, Permissions, Data scope, Where it is enforced | — |
| `runbook` | `runbook` / SRE runbooks | `service: string\|standard -> Deploy`, `deploy: string[]\|standard -> Deploy`, `rollback: string[]\|standard -> Roll back`, `health: {check,healthy}[]\|standard -> Health`, `dependencies: string[]\|standard -> Health`, `config: string[]\|standard -> Deploy`, `failures: {symptom,cause,fix}[]\|extensive -> Known failures` | Deploy, Roll back, Health, Known failures | — |
| `quickstart` | `tutorial` / Stripe quickstarts | `goal: string\|standard -> Before you begin`, `prerequisites: string[]\|standard -> Before you begin`, `steps: {title,instruction,code}[]\|standard -> Steps`, `result: string\|standard -> Result`, `next: string[]\|extensive -> Next` | Before you begin, Steps, Result, Next | — |

#### B. Doc Sets (`DOCS_SETS`, `sdk/src/docs-templates.ts` L1614–1720, 12 sets)

`overview` ("Overview": `overview`, `architecture`, grouping `none`), `get-started` ("Get started": `quickstart`, `none`), `guides` ("Guides": `how-to`, `runbook`, `area`), `knowledge-base` ("Knowledge base": `feature`, `workflow`, `business-rule`, `concept`, `permissions`, `ui-surface`, `integration`, `decision`, `area`), `api-reference` ("API reference": `endpoint`, `event`, `data-model`, `error`, generators `['openapi','error-catalog','schema']`, grouping `api-resource`, `reference: true`), `sdk-reference` ("SDK reference": `sdk-resource`, `sdk-method`, `symbol`, `['typedoc']`, `sdk-resource`, `reference: true`), `cli-reference` ("CLI reference": `cli-command`, `['cli']`, `command`, `reference: true`), `mcp-tools` ("MCP tools": `[]`, `['mcp-tool-registry']`, `tool-group`, `reference: true`), `configuration` ("Configuration": `config`, `['config']`, `none`), `metrics` ("Metrics and reports": `metric`, `analytics-report`, `owner`), `changelog` ("Changelog": `[]`, `none`), `internals` ("For maintainers": `module`, `component`, `job`, `['job-registry','storybook']`, `subsystem`).

#### C. Triggers & Rules (`sdk/src/docs-rules.ts`)

- `DOCS_REQUIREMENT_TIERS` (L18–22): `'contract' | 'behaviour' | 'informational'`; `DOCS_GATES` (L25): `'off' | 'contracts' | 'all'`.
- **17 `DOCS_RULES` (L64–271)**: `sdk-surface` (`contract`, `sdk-method`, `standard`, `containerTypes: ['library-sdk']`), `ui-kit-component` (`contract`, `component`, `standard`, `containerTypes: ['ui-kit']`), `http-route` (`contract`, `endpoint`, `standard`), `data-model` (`contract`, `data-model`, `standard`), `event` (`contract`, `event`, `standard`), `statistics` (`behaviour`, `metric`, `standard`), `cli-command` (`contract`, `cli-command`, `standard`, `containerTypes: ['cli']`), `permissions` (`behaviour`, `permissions`, `extensive`), `business-rule` (`behaviour`, `business-rule`, `standard`), `job` (`behaviour`, `job`, `standard`), `integration` (`behaviour`, `integration`, `standard`), `runbook` (`behaviour`, `runbook`, `extensive`), `config` (`behaviour`, `config`, `standard`), `error` (`behaviour`, `error`, `standard`), `ui-surface` (`behaviour`, `ui-surface`, `extensive`), `component` (`informational`, `component`, `standard`), `module` (`informational`, `module`, `standard`, no `paths`).
- **3 `DOCS_STATE_RULES` (L274–302)**: `containerOverview` (`contract`, `overview`, `basic`, `'New application or package'`), `featureIssue` (`behaviour`, `feature`, `basic`, `'Feature delivered'`), `packageQuickstart` (`behaviour`, `quickstart`, `extensive`, `'Quickstart'`).

#### D. Legacy Archetypes (`sdk/src/docs-archetypes.ts` L4–62)

7 archetypes (`DOCS_ARCHETYPES`):
1. `api-first`: `['Start here', 'Guides', 'API reference', 'Events and webhooks', 'Errors', 'Changelog']`
2. `ui-first`: `['Start here', 'Using the app', 'Concepts', 'Settings and permissions', 'Troubleshooting']`
3. `service`: `['Overview', 'Architecture', 'Runbooks', 'Dependencies', 'Operations']`
4. `cli`: `['Install', 'Commands', 'Configuration', 'Recipes']`
5. `sdk`: `['Install', 'Quickstart', 'API reference', 'Guides', 'Migration']`
6. `desktop`: `['Install and update', 'Features', 'Settings', 'Troubleshooting', 'Release notes']`
7. `projects-app`: `['Start here', 'Product', 'Workflows', 'Developer', 'AI execution', 'Live', 'Operations', 'Architecture']`

**Active discrepancy:** Even after `DOCS_SETS` shipped, `docs-archetypes.ts` remains imported by `sdk/src/types/docs.ts`, `sdk/src/contracts.ts`, `apps/api/src/modules/docs/docs.project-config.ts`, `src/features/docs/components/docs-category-settings.tsx`, and `apps/api/src/modules/docs/docs.catalog.ts` (L684–693 uses `categoryGroups` for guide grouping). Crucially, `projects-app` still contains retired `'Live'`, contradicting `AGENTS.md`.

### 4.2 Comprehensive Gap Analysis Table (All 27 876 Kinds vs. Stripe)

| 876 Kind | Stripe Equivalent (Verified URL) | Leaked Internals / Mechanical Problems | Proposed Reader Title & Section Headings (Stripe Language) |
| :--- | :--- | :--- | :--- |
| `overview` | Product / Hub overview (`https://docs.stripe.com/invoicing`, `https://docs.stripe.com/get-started`) | Headings read like a C4 textbook (`In plain words`, `What it is made of`, `What it depends on`, `Boundaries`); `parts`/`dependsOn`/`ownsData`/`quickstart` print raw keys when unresolved (`docs-fields.tsx`); `status` mixes internal maturity into `In plain words`. | **Title:** `<Product Name>` + 1-sentence subtitle<br>**Headings:** `Overview`, `Use cases` (or `Core features`), `Key concepts`, `Get started`, `Scope and limits` *(move `parts`/`dependsOn`/`ownsData` to collapsed `How it is built`)* |
| `architecture` | Multi-party platform architecture (`https://docs.stripe.com/connect.md`, `https://docs.stripe.com/webhooks.md`) | Pure C4 developer vocabulary (`Context`, `Parts`, `Data flow`, `Data ownership`); `containers[].entityKey` and `dependencies[].entityKey` expose opaque keys in tables. Stripe reserves deep component internals for platform design guides or keeps them internal. | **Title:** `How <System> works` (product) or `<System> architecture` (maintainer)<br>**Headings:** `Overview`, `Components`, `Request and data flow`, `Constraints` *(keep `dataOwnership`, `decisions`, raw `entityKey` in collapsed `How it is built` / `For maintainers`)* |
| `module` | No direct public Stripe page (internal code unit; closest capability overview is `https://docs.stripe.com/elements.md`) | `Public surface`, `Invariants`, `Dependencies`, `Responsibility` are raw code-structure labels; `docs-page-view.ts` L179 overrides `purpose` into `In plain words` even though `module.sections` lacks it! Belongs in `internals`, never default user nav. | **Move default placement to `For maintainers`**<br>**Title:** `<Domain capability>` or `` `<module>` `` (maintainer)<br>**Headings:** `Overview`, `Exports`, `Invariants`, `Dependencies` |
| `endpoint` | API Endpoint (`https://docs.stripe.com/api/customers/create.md`, `https://docs.stripe.com/api/errors.md`) | `Side effects` heading exposes internal DB mutations; `docs.catalog.ts` L615 falls back to raw `METHOD /path` in menus when `summary` is missing; `apiResourceFromPath` title-cases raw URL prefix; lacks Stripe's explicit `### Response` JSON paired with `## Request` and crisp `## Returns`. | **Title:** `<Verb> [a/an/all] <Resource>` (never `GET /...`)<br>**Headings:** `Authentication`, `Request`, `Response`, `Parameters`, `Returns`, `Errors` *(append operational side effects as prose bullets under `Parameters` or `Overview`, not a raw `Side effects` H2)* |
| `data-model` | API Object (`https://docs.stripe.com/api/customers/object.md`) | `Fields`, `Relations`, `Indexes`, `Constraints` mirrors ORM/SQL DDL (`Prisma / SQL`) instead of Stripe's clean object representation (`The <Name> object` -> JSON example -> `Attributes`). Indexes are DB-tuning internals. | **Title:** `The <Resource> object` (public API) / `<Entity> schema` (maintainer)<br>**Headings:** `The <Resource> object` *(JSON example)*, `Attributes`, `Relationships` *(move `Indexes` & internal DB `Constraints` to `For maintainers` / collapsed technical details)* |
| `symbol` | Typed library reference (`https://docs.stripe.com/sdks.md` linking language repos) | `Signature`, `Throws`, `Returns` belongs in typed SDK docs (`SDK reference` / `For maintainers`), not mixed into product guides; raw JS/TS jargon for non-SDK readers. | **Title:** `` `<SymbolName>` `` (under `SDK reference` or `For maintainers`)<br>**Headings:** `Syntax`, `Parameters`, `Returns`, `Errors`, `Examples` |
| `component` | UI Component Library (`https://docs.stripe.com/elements.md`) | Currently scoped `onlyIn: ['ui-kit']`, yet `docs-rules.ts` L253–261 (rule #16) also matches general `component` files as `informational` noise! Headings (`Usage`, `Props`, `Parts`, `Variants`, `Accessibility`, `Utilities`) are close to Radix/Stripe, just keep `Utilities` optional. | **Title:** `<Component Name>` (e.g., `Payment Element` / `Command menu`)<br>**Headings:** `Overview`, `Usage`, `Properties` (or `Props`), `Variants`, `Accessibility`, `Parts` |
| `cli-command` | Stripe CLI Reference (`https://docs.stripe.com/cli.md`) | Good alignment with `clig.dev` / Stripe (`## <command>` -> `### Arguments`, `### Flags`, `### Examples`), except `exitCodes` and `env` read slightly system-centric when empty or isolated. | **Title:** `` `<command>` `` (e.g., `eight76 delegate`)<br>**Headings:** `Usage`, `Arguments`, `Flags`, `Environment and exit codes`, `Examples` |
| `config` | Keys & CLI Config (`https://docs.stripe.com/keys.md`, `https://docs.stripe.com/cli.md` `#config`) | Template defines `sections: ['Keys', 'Precedence', 'Examples']` with **zero fields mapped** to `Precedence` or `Examples`; `keys[].secret` & `scope` render mechanically. Stripe organizes config by key types, protection/security, and concrete usage. | **Title:** `Configuration` / `Environment variables` (or `<Product> settings`)<br>**Headings:** `Key types` / `Settings`, `Precedence and scope`, `Security best practices`, `Examples` *(add mapped fields for `precedence` and `examples`)* |
| `error` | API Errors & Error Codes (`https://docs.stripe.com/api/errors.md`, `https://docs.stripe.com/error-codes.md`) | `thrownBy` renders under `Causes` and leaks raw internal function/file names; `docs.catalog.ts` L632 uses raw `error.code` as sidebar menu item; `Meaning` sounds academic. Stripe puts status summary + lookup table + resolution guidance. | **Title:** `<Human error name>` (`API errors` / `Error codes` index; descriptive title per error)<br>**Headings:** `Overview` (HTTP status + code), `Common causes`, `How to resolve`, `Retry behavior` *(move `thrownBy` paths to collapsed `How it is built`)* |
| `event` | Webhook Events & Event Types (`https://docs.stripe.com/api/events/types.md`, `https://docs.stripe.com/webhooks.md`) | `Producers and consumers` reads like an architectural diagram rather than developer guidance (`When it fires` + `How to handle it`). Stripe pairs event structure + `resource.event` table + delivery/retry guarantees. | **Title:** `<Event name or Event types>`<br>**Headings:** `Payload` (`data.object` schema), `When it triggers`, `Delivery and ordering`, `Example` *(move internal `producer`/`consumers` graph to `How it is built`)* |
| `job` | Webhook delivery/retry docs (`https://docs.stripe.com/webhooks.md`, `https://docs.stripe.com/invoicing/automatic-collection.md`) | Pure internal SRE terminology (`Inputs and outputs`, `Retries` mixing idempotency). Stripe has no public "background job" kind; asynchronous retries are documented in user-impact terms or kept internal. | **Keep in `For maintainers` (`internals`)**<br>**Title:** `<Task name> (Background job)`<br>**Headings:** `Schedule and trigger`, `Inputs and outputs`, `Retries and idempotency`, `Troubleshooting` |
| `concept` | Domain Concept (`https://docs.stripe.com/billing/subscriptions/prorations.md`) | `Definition`, `Invariants`, `Relationships` read like a formal ontology (`Diataxis` literalism). Stripe explains concepts via `How <X> works`, what triggers/does not trigger it, edge calculation rules, and worked scenarios. | **Title:** `<Plain Noun>` (e.g., `Prorations`, `Cycles`)<br>**Headings:** `How <Concept> works`, `Key rules`, `How it relates`, `Examples` |
| `how-to` | Task Guide (`https://docs.stripe.com/invoicing/integration`, `https://docs.stripe.com/invoicing/dashboard.md`) | `goal` field maps to `Prerequisites` instead of the page subtitle! `Verification` is mechanical; lacks Stripe's `Next steps` / `See also`. | **Title:** `<Bare-infinitive verb + object>` (e.g., `Create and send an invoice`)<br>**Headings:** `Before you begin`, `Steps` *(or task-specific H2 steps)*, `Verify it works`, `Troubleshooting`, `See also` |
| `decision` | Changelog / Release upgrades (`https://docs.stripe.com/changelog.md`); **no public ADR kind** | Nygard ADR (`Status`, `Context`, `Decision`, `Consequences`, `Alternatives`) exposes internal engineering debate inside `knowledge-base`! External readers care what changed or how the product currently works (`D34`). | **Move out of `knowledge-base` to `For maintainers` (or surface customer-facing changes in `Changelog`)**<br>**Headings (Maintainer):** `Summary`, `Context`, `Decision`, `Trade-offs and alternatives`, `Impact` |
| `feature` | Product Feature Guide (`https://docs.stripe.com/invoicing/automatic-collection.md`, `https://docs.stripe.com/invoicing/integration`) | **Heaviest leak surface:** `In plain words`, `Check it works`, `What it changes`, `When it fails`; `entryPoints` prints a `Source` column of `path#symbol` (`docs-fields.tsx` L102); `docs-feature-links.tsx` L42 prints raw `'specified'\|'observed'\|'undefined'` `StatusChip`s; `docs-page-view.ts` mutates `Rules` into `The rules it follows` + `What it is built on`! | **Title:** `<Plain feature name or task>` (e.g., `Automatic collection`)<br>**Headings:** `Overview`, `How to use it`, `How it works`, `Options`, `Rules and permissions`, `Limits`, `Error handling`, `Test your setup`, `See also` *(hide `Source` paths & `dependsOn` inside collapsed `How it is built`)* |
| `workflow` | Lifecycle / State Flow (`https://docs.stripe.com/invoicing/overview.md`, `https://docs.stripe.com/invoicing/integration/workflow-transitions.md`, `https://docs.stripe.com/billing/subscriptions/overview.md`) | `In plain words`, `Sequence`, `Side effects`, `Failure paths`, `Completion` exposes code execution trace terms; `participants[].entityKey` leaks opaque keys; lacks Stripe's status-transition matrix (`Status \| Description \| Possible actions`). | **Title:** `How <workflow> works`<br>**Headings:** `Overview`, `What starts it`, `Lifecycle stages` (or `Sequence`), `Statuses and transitions`, `Failure handling`, `Completion` *(move `steps[].source` & `entityKey` to collapsed `How it is built`)* |
| `business-rule` | Domain Policy / Calculation Logic (`https://docs.stripe.com/billing/subscriptions/prorations.md`, `https://docs.stripe.com/invoicing/automatic-collection.md`) | **Most mechanical kind in 876:** `In plain words`, `Rule`, `Inputs and outcome`, `Edge cases`, `Where it is enforced`, `Open questions`; shows `"Observed in code"` / `"Undecided"` / `"Nobody decided this"` in reader view (`docs-trust-line.tsx`, `docs-units.ts`); prints `enforcedAt` paths & `openQuestions` warnings publicly! | **Title:** `<Policy/Rule domain name>` (e.g., `Execution rules`, `Proration rules`)<br>**Headings:** `Overview`, `How the rule works`, `Inputs and calculations`, `Special cases`, `Examples` *(Note: Section 6.2 specifies the exact drop-in `DOCS_TEMPLATES['business-rule']` schema: `Rule`, `When it applies`, `Worked example`, `Cases and outcomes`, `What the user sees`, `What can go wrong`, `Open questions`; move `status`, `enforcedAt`, `inputs[].source`, `openQuestions` to Maintainer/Collapsed)* |
| `integration` | External Integration / Platform Guide (`https://docs.stripe.com/connect.md`, `https://docs.stripe.com/mcp.md`) | Mechanical schema headings (`Purpose`, `Operations`, `Data shared`, `Failure behaviour`, `Configuration`); exposes raw `direction` enum (`outbound`\|`inbound`\|`both`). Stripe frames integrations around setup, authentication, supported operations, data privacy, and troubleshooting. | **Title:** `<Partner / Protocol> integration` (e.g., `Sign in with OpenID Connect`)<br>**Headings:** `Overview`, `Setup and configuration`, `Authentication`, `Supported operations`, `Data exchanged`, `Error handling` |
| `sdk-resource` | Stripe API Object / Resource (`https://docs.stripe.com/api/customers/object.md`, `https://docs.stripe.com/sdks.md`) | Actually closely aligned with Stripe (`The object`, `Methods`), except `Overview` mixes `package` & `name`, and `events` share the `Methods` heading instead of having an explicit `Events` or `Related events` subsection. | **Title:** `The <Resource> object` (or `<Resource>`)<br>**Headings:** `Overview`, `The <Resource> object`, `Methods`, `Events` |
| `sdk-method` | Stripe SDK / API Method (`https://docs.stripe.com/sdks.md`, `https://docs.stripe.com/api/customers/create.md`) | `Usage` lumps signature + `since` + unresolved raw `resource` key (`docs-fields.tsx` omits link resolver for `sdk-method.resource`!). Stripe leads with verb+object title, signature, 1-paragraph summary, request/parameters, returns, errors, examples. | **Title:** `<Verb> <resource>` (with `` `<signature>` `` subline)<br>**Headings:** `Signature`, `Parameters`, `Returns`, `Errors`, `Examples` *(resolve `resource` into a clickable parent link)* |
| `metric` | Analytics Metric (`https://docs.stripe.com/payments/analytics.md`, `https://docs.stripe.com/data/sigma.md`) | `Where it is shown` + raw `owner` / `key` / `dataScope` expose internal telemetry plumbing; `source` mixes SQL/code source directly into reader body (`How it is computed`). | **Title:** `<Human metric name>`<br>**Headings:** `Overview` *(definition + unit)*, `Calculation` *(business formula)*, `Availability` *(product surface & scope; keep raw `key`/`source` query in `How it is built`)* |
| `analytics-report` | Analytics / Sigma Report (`https://docs.stripe.com/payments/analytics.md`, `https://docs.stripe.com/data/sigma.md`) | `What it answers` crams **6 fields** (`key`, `owner`, `category`, `dataScope`, `definition`, `source`) into one overloaded section; raw `key` & code `source` leak to readers. | **Title:** `<Human report name>`<br>**Headings:** `Overview`, `Columns`, `Filters`, `Data coverage` *(move `key` & SQL/code `source` to `How it is built`)* |
| `ui-surface` | Dashboard Screen Guide (`https://docs.stripe.com/dashboard/basics.md`, `https://docs.stripe.com/invoicing/dashboard.md`) | `What it is for`, `Layout`, `Actions`, `States` describes a screen anatomically ("Screen inventory") instead of user tasks. `actions[].feature` prints raw key strings (`docs-fields.tsx` doesn't link them); raw `route` string feels robotic unless formatted cleanly. | **Title:** `Use <Surface Name>` (or `<Surface Name>`)<br>**Headings:** `Overview`, `Navigation and layout`, `Common tasks`, `Screen states` |
| `permissions` | User Roles & Access Policies (`https://docs.stripe.com/get-started/account/teams/roles.md`, `https://docs.stripe.com/keys.md` `## Access policies`) | **Major security/audit leak:** `Where it is enforced` prints server guard file paths (`enforcedAt`) and `notEnforced` literally prints missing enforcement gaps on reader docs! Stripe documents roles, capabilities, and scope cleanly without printing internal guard paths or unpatched vulnerabilities publicly. | **Title:** `Roles and permissions` (or `<Domain> permissions`)<br>**Headings:** `Roles`, `Permissions`, `Access scope` *(move `enforcedAt` to collapsed `How it is built`; move `notEnforced` strictly to Maintainer-only audit view!)* |
| `runbook` | Integration Testing & Debugging (`https://docs.stripe.com/testing/overview.md`, `https://docs.stripe.com/webhooks.md` `## Debug...`); **no public SRE deploy runbook** | Placed inside `guides` alongside end-user how-tos (`docs-templates.ts` L1634)! Mixes internal ops (`Deploy`, `Roll back`, `service: <raw key>`) with reader troubleshooting; `dependencies` leaks raw keys. | **Move internal deploy/rollback runbooks to `For maintainers` (`internals`); keep customer troubleshooting as `how-to`**<br>**Headings (Maintainer):** `Deployment`, `Rollback`, `Health checks`, `Troubleshooting` |
| `quickstart` | Quickstart Tutorial (`https://docs.stripe.com/invoicing/integration/quickstart.md`) | Closest structurally to Stripe (`Before you begin`, `Steps`, `Result`, `Next`), except `Result` and `Next` are abrupt single words whereas Stripe uses `## Create and send...` task headings + `## Next steps` + concrete intro paragraph + runnable copy-paste snippets. | **Title:** `<Task verb + object>` (Sidebar: `Quickstart` or `API quickstart`)<br>**Headings:** `Before you begin`, `Steps`, `Expected result`, `Next steps` |

#### Taxonomy Gap (`DOCS_SETS` vs. `DOCS_ARCHETYPES` vs. Stripe)

Stripe organizes `docs.stripe.com/` by **Product & Goal** (`Get started`, `Payments`, `Revenue`, `Risk`, `Data`, ... -> sidebar guides) with one unified **`API Reference`** (`https://docs.stripe.com/api`). By contrast, 876 currently exposes:
1. Implementation-mode buckets (`Knowledge base` mixes 8 disparate kinds including `decision` and `ui-surface`; `Guides` mixes user `how-to` with SRE `runbook`; `Metrics and reports` sits split from product pages), AND
2. Dual overlapping configs (`DOCS_ARCHETYPES` still driving `categoryGroups` for guides while `DOCS_SETS` drives unit menus, including stale `'Live'` in `projects-app`).

### 4.3 Pinpointed Reader Leaks & Exact 3-Tier Content Split

#### Exact Leaks Observed in Reader UI & Contracts

1. **Trust & Staleness Banners Right in the Reading Flow:**
   - `src/features/docs/components/docs-trust-line.tsx` (L66–77, L89) prints directly under `<h1>` (`docs-data.tsx` L280): `"The code changed after this page was checked"`, `"Checked against the code on {date}"`, `"Not yet checked against the code"`, `"Not documented yet"`, and `"Nobody decided this"` (`business-rule` `undefined`).
   - `src/features/docs/components/docs-data.tsx` (L256–267) prints `"Needs attention"` banners (`possiblyStale && !unit?.status`) and raw `"Incomplete"` text above `<h1>`.
2. **Inline Provenance & Evidence Tags in Headings and Feature Links:**
   - `src/features/docs/components/docs-trust-line.tsx` (L43, L82) + `docs-data.tsx` (`DocsInferredLabel`, L125–130, L300–303) appends `· Written from indirect evidence` verbatim onto `<h2>` section headings.
   - `src/features/docs/components/docs-feature-links.tsx` (L38–50, L64) renders `<StatusChip>{reference.status}</StatusChip>` showing raw lowercase `'specified' | 'observed' | 'undefined'` tokens and `'Not documented yet'` inside reader `feature` pages.
   - `src/features/docs/docs-units.ts` (L118–122) & `docs-fields.tsx` (L464–473) render `"Observed in code"` / `"Undecided"` badges inside `Rule`.
3. **Raw Schema Keys, Code Paths, and Unresolved Unit Keys Rendered as Content:**
   - `src/features/docs/components/docs-fields.tsx` (`humanizeFieldName`, L479, L495) turns internal JSON keys verbatim into visible labels/headings: `Entry points`, `Data scope`, `Side effects`, `Failure behaviour`, `Failure recovery`, `Data shown`, `Data ownership`, `Data flow`, `Enforced at`, `Not enforced`, `Thrown by`.
   - `docs-fields.tsx` (`ENTRY_POINT_COLUMNS = ['type', 'label', 'source']`, L102, L282) exposes a `"Source"` table column containing raw repository paths (`path#symbol`) inside `feature`'s `"How to use it"`.
   - `docs-fields.tsx` (L513–525) renders `openQuestions` warning boxes publicly in `business-rule`.
   - `docs-fields.tsx` (L221–264 vs. generic `FieldValue`) only linkifies `sdk-resource.methods` and `feature.businessRules`/`dependsOn`; `overview.{parts,dependsOn,ownsData,quickstart}`, `feature.related`, `runbook.service`, `sdk-method.resource`, `ui-surface.actions[].feature`, `architecture.{containers,dependencies}[].entityKey` dump raw `unit:...` or entity keys!
   - `docs-data.tsx` (`DocsEntityRelations`, L462–488) prints `"Part of {entity.name} · in {parentName}"` and raw `{relation.type}` + `{relation.otherProject.key}`.
4. **Hidden Subtitle Lede & View Overrides:**
   - `docs-data.tsx` (L281–286) **suppresses `detail.page.summary`** (the Stripe-style 1-sentence subtitle right below `<h1>`) whenever any block has `purpose`, forcing users to read `<h2>In plain words</h2>` instead.
   - `docs-page-view.ts` (L159–186) injects `'In plain words'` first for any kind with `purpose` (even conflicting with `module.sections`), and overrides `feature`'s `'Rules'` into `'The rules it follows'` + `'What it is built on'`.
5. **Catalog Fallbacks (`apps/api/src/modules/docs/docs.catalog.ts`):**
   - `apiResourceFromPath` (L420–432) and `mcpToolGroupFromName` (L408–413) auto-group menus by raw first path/underscore segment; OpenAPI menu items fall back to `${method} ${path}` (L615–617); Error and MCP items print raw `error.code` (L632) and snake_case `tool.name` (L645).

#### Exact 3-Tier Content Placement Split

| Tier & Surface | What Belongs Here (Exact Fields & Elements) | What Must NEVER Appear Here |
| :--- | :--- | :--- |
| **Tier 1: Reader-Facing Article** *(default public docs surface)* | • Sentence-case `# H1` (`title`) + **1-sentence subtitle lede** (`summary`, un-suppressed)<br>• Standard Stripe-style `##` sections (`Overview`, `How to use it`, `How it works`, `Options`, `Rules and permissions`, `Limits`, `Error handling`, `Test your setup`, `See also`; or Section 6.2 `business-rule` headings)<br>• Resolved clickable entity/page links (`related`, `methods`, `events`, `resource`, `actions[].feature`)<br>• Minimal neutral deprecation notice only when `lifecycle === 'deprecated'` (Stripe pattern, no stale-code blame) | • Raw audit strings (`Not yet checked against the code`, `The code changed after this page was checked`, `Nobody decided this`, `Observed in code`, `Undecided`, `Incomplete`, `Needs attention`)<br>• `· Written from indirect evidence` inside `<h2>`<br>• Raw `path#symbol` columns (`entryPoints[].source`), `enforcedAt`, `thrownBy`, `notEnforced`, `openQuestions`, `source` queries<br>• Raw `unit:...` / `entityKey` identifiers or `'Live'` categories |
| **Tier 2: Collapsed `"How it is built"` / `"Maintainer details"` / `"About this page"` Drawer** *(opt-in disclosure inside `DocsAboutPage`, `docs-about-page.tsx`, or collapsed `<details>`)* | • Technical entry-point anchors (`entryPoints[].source`), `enforcedAt`, `thrownBy`, `formula`, `inputs[].source`, `architecture` containers/dependencies/decisions, `feature.dependsOn`, `metric`/`analytics-report` underlying `source` query<br>• Provenance summary ("Last verified on `{date}`", confidence note `"Written from indirect evidence"`, page `sources[]` formatted cleanly as clickable repo links, revision history) | • Unformatted JSON dumps in `DocsSources` (replace raw JSON with readable repo file links + anchor)<br>• Unreviewed internal drafts labeled `"Orientation — unreviewed"` or unresolved security findings (`notEnforced`) |
| **Tier 3: Maintainer-Only / Machine-Only Metadata** *(`Maintain` mode, `docs_check`, `What is known`, `docs_write` lints)* | • Code-drift & verification telemetry (`possiblyStale`, `codeCheckedAt`, `incomplete`, `ruleStatus: 'specified' \| 'observed' \| 'undefined'`)<br>• Internal gap tracking (`openQuestions`, `permissions.notEnforced`, missing required depth fields)<br>• `module`, `job`, internal `decision` (ADR), and ops `runbook` pages (`For maintainers` set)<br>• Machine bindings (`unit:*`, `entityKey`, `apiResourceFromPath` slugs, `DOCS_CHANGE_NOTE_PHRASES` / `DW-01`..`DW-14` lint flags) | • Never rendered directly inside Reader Tier 1 HTML/Markdown |

---

## Section 5 — Sidebar and Title Language Rules

### 5.1 Enforceable Page Title (`# H1`) Rules (Grounded in Stripe)

Every page title in 876 must use **sentence case** (capitalize only the first word, proper product nouns such as `876 Projects` / `OpenID Connect` / `MCP` / `API` / `CLI`, and exact API object/symbol names), **no trailing punctuation**, **zero HTTP method prefixes** (`GET`, `POST`, `PATCH`, `DELETE`), and **zero internal implementation nouns** (`evaluator`, `handler`, `controller`, `service`, `router`, `middleware`, `table`, `schema` in product prose, or `path/symbol`):

| Page Kind / Role | Enforceable Page Title Pattern | Verified Stripe Examples | Automated Check / Rule (`DW-06` Extension) |
| :--- | :--- | :--- | :--- |
| **Product / Hub Overview** (`overview`) | Plain product or capability noun (`<Product>`) | `Stripe Documentation` (`docs.stripe.com`), `Invoicing` (`/invoicing`), `Get started` (`/get-started`), `Payments analytics` (`/payments/analytics.md`) | Reject suffixes like `overview`, `page`, `module`, `hub` in `<Product>` title when already top-level in set. |
| **Concept / Policy / Business Rule** (`concept`, `business-rule`) | Plain domain noun (`<Concept>`) OR `How <subject> work(s)` when explaining rules/triggers across states | `Prorations` (`/billing/subscriptions/prorations.md`), `Automatic collection` (`/invoicing/automatic-collection.md`), `User roles` (`/get-started/account/teams/roles.md`), `API keys` (`/keys.md`) | Ban `evaluator`, `validator`, `policy engine`, `rule` unless part of user-configured object name (`Execution rules`); prefer noun/gerund concepts without `-ing` task confusion. |
| **Workflow / Lifecycle** (`workflow`) | `How <subject> work(s)` OR `<Subject> lifecycle` / `<Noun> transitions` | `How invoicing works` (`/invoicing/overview.md`), `How subscriptions work` (`/billing/subscriptions/overview.md`), `Status transitions and finalization` (`/invoicing/integration/workflow-transitions.md`) | Reject raw `sequence` or `state machine` in reader titles; enforce `How <plural> work` / `How <singular> works` agreement. |
| **How-to Guide / Feature / Integration Task** (`how-to`, `feature`, `integration`) | **Task-first bare-infinitive verb + object** (`<Verb> <noun phrase>`) for tasks; plain product name for ongoing features | `Create and send an invoice` (`/invoicing/integration/quickstart.md`), `Integrate with the Invoicing API` (`/invoicing/integration`), `Receive Stripe events in your webhook endpoint` (`/webhooks.md`), `Test your integration` (`/testing/overview.md`) | Reject `-ing` opening tokens on task guides (ban `Managing...`, `Creating...`); reject compound `and <internal mechanism>` clauses (`...and router mounts`). |
| **Quickstart** (`quickstart`) | Concrete **verb + object** deliverable matching what the user actually builds | `Create and send an invoice` (`/invoicing/integration/quickstart.md`) *(sidebar shortens to `API quickstart`)* | Never title the H1 `Quickstart` or `quickstart` (`defineDocsTemplate` default `title: kind`!). |
| **UI Surface** (`ui-surface`) | `Use <Surface>` OR plain UI area noun | `Use the Dashboard` (`/invoicing/dashboard.md`), `Web Dashboard` (`/dashboard/basics.md`) | Never use `<Screen> display`, `<Screen> UI`, or raw route paths (`/projects/:id/...`) as `# H1`. |
| **API Object / Data Model** (`data-model`, `sdk-resource`) | **Exact formula:** `The <PascalCaseObject> object` | `The Customer object` (`/api/customers/object.md`) | Enforce regex `^The [A-Z][A-Za-z0-9]+ object$` for API/SDK objects (rename raw schema titles like `issue_reminders` -> `The IssueReminder object`). |
| **API Endpoint** (`endpoint`) | **Exact formula:** `<Verb> [a\|an\|the\|all] <Resource>` (camel/sentence noun) | `Create a customer` (`/api/customers/create.md`), `Retrieve an event`, `List all events` (`/api`) | Hard-reject `^(GET\|POST\|PUT\|PATCH\|DELETE)\b` and `/` paths in `title` (`docs.catalog.ts` L615 fallback fix!). |
| **SDK Method / Symbol** (`sdk-method`, `symbol`) | Task verb phrase (`<Verb> <object>`) paired with `` `<signature>` `` subline; exact `` `<symbol>` `` only in low-level `SDK reference` | `Register extension resources` + `` `client.extensions.register(...)` ``; CLI equivalent `login`, `logs tail`, `projects init` (`/cli.md`) | Never smash method name + property path together with `and` (`foo and bar.baz`); display one clean verb title and put code signature in subline/Usage. |
| **Error Catalog & Event Types** (`error`, `event`) | Plain plural noun for catalogs (`API errors`, `Error codes`, `Event types`); plain human condition for single errors | `Errors` (`/api/errors.md`), `Error codes` (`/error-codes.md`), `Types of events` (`/api/events/types.md`) | Sidebar/menu never renders raw `SNAKE_CASE` `error.code` or `tool_name` alone without a human summary or paired description (`docs.catalog.ts` L632, L645). |
| **Permissions** (`permissions`) | `<Scope/Product> roles and permissions` (or `User roles`) | `User roles` (`/get-started/account/teams/roles.md`) | Never append `and attribution` / `and enforcement` internals to reader permissions titles. |

### 5.2 Enforceable Sidebar & Menu Label Rules (Grounded in Stripe Navigation)

Inspection of `https://docs.stripe.com/invoicing`, `https://docs.stripe.com/get-started`, `https://docs.stripe.com/api`, and `https://docs.stripe.com/cli.md` establishes five enforceable sidebar rules:

1. **Product/User-Goal Grouping First, Implementation Modes Out:**
   - Top-level navigation groups by **product surface and user journey** (`Get started`, product hubs like `Invoicing` -> `API Reference` -> `SDKs` -> `CLI` -> `Changelog`), matching Stripe's header/sidebar rather than `Knowledge base` mixing 8 disparate unit kinds (`feature`, `decision`, `ui-surface`, `business-rule`) or `Guides` mixing end-user `how-to` with SRE `runbook`.
   - Remove retired `'Live'` from `DOCS_ARCHETYPES['projects-app']` (`docs-archetypes.ts` L58) and hide `module`, `job`, internal `decision`, and deploy `runbook` inside **`For maintainers`** (`internals`), never public product sidebars.
2. **Hard Sidebar Length Cap (`<= 35` chars, `1–4` words, scannable at a glance):**
   - Verified Stripe sidebar links under `/invoicing`: `How Invoicing works` (19), `API quickstart` (14), `Integrate with the API` (22), `Invoicing without code` (22), `Preview invoices` (16), `Edit finalized invoices` (23), `Automated collections` (21), `Customers` (9), `Hosted invoice page` (19).
   - **Rule:** Add an optional concise `sidebarLabel` (max `35` chars) when `title` exceeds 4 words or repeats the parent section's product name.
3. **Intentional Title-vs.-Sidebar Compression (Verified Stripe Deltas):**
   - Sidebar strips parent context already implied by the tree while `# H1` stays self-contained for search/bookmarks:
     - Sidebar: `API quickstart` -> Page H1: `Create and send an invoice` (`/invoicing/integration/quickstart.md`)
     - Sidebar: `Integrate with the API` -> Page H1: `Integrate with the Invoicing API` (`/invoicing/integration`)
     - Sidebar: `Event types` -> Page H1: `Types of events` (`/api/events/types.md`)
     - Sidebar: `PaymentIntent object` (`/api` HTML nav) -> Page H1: `The PaymentIntent object` (`/api/payment_intents/object.md`)
4. **Zero Raw Code Tokens in Catalog Sidebars (`docs.catalog.ts` Fixes):**
   - Replace `apiResourceFromPath` (L420) raw URL segment guessing and `mcpToolGroupFromName` (L408) raw underscore splitting with explicit display group names (`displayGroup` / `OpenAPI tag`).
   - Fail build/lint rather than falling back to `${method} ${path}` (L615), raw `error.code` (L632), or raw `tool.name` (`snake_case`, L645) as sole sidebar labels; use human verb+noun labels (`Update development policy`, `Rate limit exceeded`). Exception: exact CLI subcommand syntax inside `CLI reference` (`login`, `logs tail`, `/cli.md`).
5. **No Raw Punctuation or Unresolved Template Keys in Menus:**
   - Reject single-character punctuation titles (`.` / `module:./index`), template placeholders, or generic `Overview` unless scoped inside a named product group (Stripe `get-started` uses `Overview` inside the `Get started` sidebar group; `docs.stripe.com/api` uses `Introduction`, `Authentication`, `Errors` under `API Reference`).

### 5.3 Subtitle Lede Rule (Restoring `summary`)

In Stripe, every non-object page opens with `# H1` immediately followed by a **1-sentence subtitle** (`<= 16` words, action or outcome focused — e.g., `API keys`: `"Use API keys to authenticate API requests."`; `User roles`: `"Give team members controlled access to your Stripe account."`; `Create a customer`: `"Creates a new customer object."`).
- **876 fix:** Remove the suppression in `src/features/docs/components/docs-data.tsx` (L281–286) that hides `detail.page.summary` whenever `purpose` is present. Render `summary` directly beneath `# H1` as the Stripe-style subtitle lede, and reserve `purpose` for richer context inside `## Overview` without duplicating `summary` (enforced via `DW-13`).

### 5.4 Rewritten 876 Examples (12 Real Pages & Modules)

All current names below come directly from `/root/projects/876-projects/` (`briefs/17-proj-first-map-and-clean-up.md` L30–60, `apps/api/src/modules/delivery/delivery.execution-policy.ts`, `sdk/src/docs-archetypes.ts`).

| # | Current 876 Name (Source) | Current Problem / Leak | Target Kind & Set | Proposed Stripe-Style Page Title (`# H1`) | Proposed Sidebar Label (`<=35c`) |
| :-: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Execution rule evaluator** *(prompt; `delivery.execution-policy.ts` / `docs/architecture/execution-rules.md`)* | Named after internal code mechanism (`evaluator`), not the policy or user goal | `business-rule` *(Product / AI execution)* or `how-to` | **Rule page:** `How execution rules restrict AI workers`<br>*(How-to setup companion: `Restrict AI workers with execution rules`)* | `Execution rules` *(or `Restrict AI workers`)* |
| **2** | **GET guidance version** *(`17-proj-first-map-and-clean-up.md`)* | Leaks raw HTTP method `GET` in title; missing Stripe article + verb style | `endpoint` *(`API reference`)* | `Retrieve the guidance version` *(or `Get the guidance version`)* | `Retrieve guidance version` |
| **3** | **POST extension job and extension router mounts** *(`17-proj-first-map-and-clean-up.md`)* | Combines HTTP method `POST`, endpoint action, and Express internal `"router mounts"` in one title | Split: `endpoint` *(`API reference`)* + `internals` | **Endpoint:** `Create an extension job`<br>*(Move `"extension router mounts"` to `For maintainers` -> `Extension route registration`)* | `Create an extension job` |
| **4** | **Guidance publication version and audit attribution** *(`17-proj-first-map-and-clean-up.md`)* | Stacked noun jargon (`publication version and audit attribution`); hides user action | `feature` *(Product)* | `Track guidance versions and authors` *(or `How guidance versioning works`)* | `Guidance versioning` |
| **5** | **Guidance admin permissions and attribution** *(`17-proj-first-map-and-clean-up.md`)* | Internal `attribution` noun bolted onto admin permissions | `permissions` *(Product / Access)* | `Guidance roles and permissions` | `Guidance permissions` |
| **6** | **Agent execution assignment and runtime display** *(`17-proj-first-map-and-clean-up.md`)* | Code/UI jargon (`runtime display`, `execution assignment`) | `feature` / `ui-surface` *(Product / AI execution)* | `Assign work to agents and monitor runs` | `Monitor agent runs` |
| **7** | **Issue Remind me action** *(`17-proj-first-map-and-clean-up.md`)* | Mentions UI button literally (`Remind me action`) as awkward noun pile | `feature` *(Product / Issues)* | `Schedule issue reminders` | `Issue reminders` |
| **8** | **Sign-in methods and OIDC sign-in endpoints** *(`17-proj-first-map-and-clean-up.md`)* | Mixes user-facing sign-in guide with internal word `"endpoints"` | `feature` / `integration` *(Product)* *(routes live in `API reference`)* | `Sign in with OpenID Connect` *(and hub `Authentication methods`)* | `OpenID Connect` |
| **9** | **Typed Brief research workflows** *(`17-proj-first-map-and-clean-up.md`)* | Engineering modifier (`Typed`) and noun stack; lacks `How X works` clarity | `workflow` *(AI execution)* | `How research workflows use briefs` | `Research workflows` |
| **10** | **MCP live guidance and tool-failure help** *(`17-proj-first-map-and-clean-up.md`)* | Hyphenated internal label (`tool-failure help`), overloaded with `"live"` | `feature` *(MCP / AI execution)* | `Deliver contextual guidance in MCP` | `Contextual guidance` |
| **11** | **registerExtensionResources and client.extensions** *(`17-proj-first-map-and-clean-up.md`)* | Glues camelCase function symbol and property path with `"and"` | Split: `sdk-resource` + `sdk-method` *(`SDK reference`)* | **Resource:** `The Extension object`<br>**Method:** `Register extension resources` + `` `client.extensions.register(...)` `` | `The Extension object` / `Register extensions` |
| **12** | **Live view v2 presence** & **`.` (`module:./index`)** *(`17-proj-first-map-and-clean-up.md`, `docs-archetypes.ts` `'Live'`)* | Retired concept (`Live view` banned by `AGENTS.md`); raw relative file path `.` rendered as title | Archive `'Live'`; move index module to `For maintainers` | **Live view v2 presence:** *Archive / delete per `AGENTS.md`*<br>**`.` (`module:./index`):** `Projects API entrypoint` *(maintainer-only)* | *Removed from product sidebar* / `API entrypoint` *(Maintainer)* |

---

## Section 6 — Business Logic Documentation Template and Worked Example

### 6.1 How Stripe Explains Complex Business Rules to Non-Developers

Across Stripe's documentation for complex calculations, state lifecycles, and billing policies, seven pages establish consistent structural patterns aimed at operators and integrators who do not want to read backend code:

1. **Worked numeric math before abstract formulas:**
   - **[Prorations](https://docs.stripe.com/billing/subscriptions/prorations.md)** opens directly under *How prorations work* with a 3-row dollar table (`10 USD` -> `20 USD` halfway through the billing period = `-5 USD` credit + `+10 USD` debit = `+5 USD` total), immediately clarifying that negative prorations are not auto-refunded and positive prorations are not auto-billed.
   - **[Calculate tax](https://docs.stripe.com/tax/calculating.md)** explains half-up minor-unit rounding with a concrete **79.20 EUR at 19% VAT** table (`66.55 + 12.64 = 79.19` vs. `66.56 + 12.65 = 79.21`), proving why Stripe reports `66.55 EUR` subtotal + `12.65 EUR` tax (an apparent `19.01%` ratio) so the customer total remains exact.
2. **Explicit inclusion/exclusion decision tables:**
   - **[Prorations](https://docs.stripe.com/billing/subscriptions/prorations.md)** follows with an 11-row *Identify proration items* table (`Scenario | Considered a proration (✓ true / ❌ false) | Example`).
   - **[Automate payment retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries.md)** lists explicit *never-retry* exclusions upfront (no payment method, hard decline codes, India-issued cards, disconnected Connect accounts), a 4-row payment method priority table, and a 4-row post-exhaustion subscription status table (`canceled`, `unpaid`, `past_due`, `paused`).
   - **[Customize invoices](https://docs.stripe.com/invoicing/customize.md)** compares customer-level vs. account-level invoice numbering, links jurisdiction defaults (EU/UK -> account-level; others -> customer-level), specifies exact bounds (`1–12` uppercase alphanumeric prefixes, max sequence `1,000,000,000`), and clarifies `on_behalf_of` Connect isolation.
3. **Lifecycle status tables with allowed transitions:**
   - **[How invoicing works](https://docs.stripe.com/invoicing/overview.md)** summarizes the 5 statuses (`draft`, `open`, `paid`, `void`, `uncollectible`) in a `Status | Description | Possible actions` table and explains why finalized invoices cannot be deleted (`void` preserves the audit number).
   - **[How disputes work](https://docs.stripe.com/disputes/how-disputes-work.md)** separates the *Inquiry* phase (`120 days` before closure) from *Chargebacks* (`7–21 days` response window, `60–75 days` issuer review, non-refundable dispute fee, refunds blocked while open).
4. **Customer & operator visibility + concrete recovery steps:**
   - **[Automatic collection](https://docs.stripe.com/invoicing/automatic-collection.md)** and **[Send customer emails](https://docs.stripe.com/invoicing/send-email.md)** state when emails are suppressed (for example, Stripe skips scheduled reminder emails when an invoice already has a payment in `processing` state to prevent customer confusion) and document Dashboard clicks vs. API fields separately.
   - **[Receive Stripe events in your webhook endpoint](https://docs.stripe.com/webhooks.md)** pairs retry rules (`3 days` exponential backoff in live mode; `3` attempts over a few hours in sandbox) with an HTTP status recovery table and manual replay windows (`15 days` Dashboard, `30 days` CLI).

#### Gap in 876's Current `business-rule` Template (`sdk/src/docs-templates.ts`)

Currently, `DOCS_TEMPLATES['business-rule']` uses sections `['In plain words', 'Rule', 'Inputs and outcome', 'Edge cases', 'Where it is enforced', 'Open questions']`. For a non-coding owner, this creates four problems:
1. **`Where it is enforced` (`enforcedAt: path#symbol[]`) and `inputs.source`** put raw repository paths and symbols directly in the reader's main flow.
2. **No `Worked example` field or section**, forcing non-developers to decode `formula` text.
3. **No structured `cases` / decision table**, mixing math formulas and conditional branches inside one string field (`formula`).
4. **No `What the user sees` section** and no paired `recovery` column in `edgeCases` (`{case, behaviour}[]`).

### 6.2 Model-Proof `business-rule` Template Specification

To preserve compatibility with 876's `status` (`specified | observed | undefined`), `confidence`, `openQuestions`, and `enforcedAt` fields while making every Business Rule page Stripe-readable *(and aligning directly with the Tier 1/Tier 2/Tier 3 split in Section 4.3 and `DW-07`/`DW-08`/`DW-10`/`DW-11` lints in Section 3.3)*:

#### Structural Schema & Fixed Section Order

| Order | Reader-Facing Section (`sections[]`) | Backing Field(s) & Required Constraints | Rules for the Writing Model |
| --- | --- | --- | --- |
| 1 | *(Title + Trust Line / Subtitle)* | `title` (`<= 65` chars, noun phrase); `summary` (`1` sentence, `<= 160` chars); `status`, `decisionId`, `confidence` rendered only in Maintainer/Tier 2 metadata per Section 4.3 | Sentence case. Never include file paths or `[Business Rule]` prefixes. |
| 2 | **`Rule`** *(replaces separate `In plain words` + `Rule` bloat)* | `rule` (`string`, basic/standard): `1–2` sentences, `<= 45` words *(calibrated with `DW-07`)*. | Plain-language statement a non-coding owner understands immediately. Zero file paths, symbol names, or internal types. |
| 3 | **`When it applies`** | `triggers` (`string[]`), `scope` (`string`), `exclusions` (`string[]`) | Bullet list stating: (a) what event/schedule starts the rule, (b) which records/accounts are in scope, and (c) what is explicitly excluded. |
| 4 | **`Worked example`** | `workedExample` (`{ scenario, inputsUsed, calculationOrSteps, result }`) | At least one concrete scenario with real numbers, dates, currency units, and step-by-step arithmetic or timeline. |
| 5 | **`Cases and outcomes`** | `cases` (`{ condition, outcome, notes }[]`) | Markdown decision table covering every branch (`status`, tier, flag, or boundary). Every branch in code gets a row. |
| 6 | **`What the user sees`** | `userExperience` (`{ customerView, operatorView }`) | Two subsections or table rows: what the **customer/recipient** sees (email, hosted page, error banner) and what the **operator** sees (Dashboard badge, log, disabled button). |
| 7 | **`What can go wrong`** | `edgeCases` (`{ case, behaviour, recovery }[]`) | Table of boundary inputs and failures (zero, negative, timezone midnight, concurrent update, missing contact) paired with exact system behavior and operator/customer recovery. |
| 8 | **`Open questions`** *(Tier 3 / Maintainer mode per Section 4.3; omitted when empty per D32)* | `openQuestions` (`{ question, currentDefault, decisionNeeded }[]`) | Populated when `status === 'undefined'` or `'observed'` without a Decision. Plain business choices, ready for "Propose a decision" (D14); isolated from Tier 1 reader view once Section 4.3 split is active. |
| 9 | **`<details>` Collapsed Maintainer Block** *(Tier 2 opt-in disclosure; hidden or collapsed by default)* | `status`, `confidence`, `inputs` (`{ name, type, unit, source }[]`), `formula` (`string`), `enforcedAt` (`path#symbol[]`), `sources` | All repo paths, function symbols, database columns, and exact formula expressions live **only** here (and in Maintain/Coverage). Exempt from `DW-08`. |

#### Fill-in Template Skeleton (Given Verbatim to Writing Models)

```markdown
# <Rule title in sentence case, e.g., "Overdue invoice reminders">

## Rule
<1-2 sentences, <= 45 words, plain English. State what happens and under what top-level condition. No file paths or code symbols.>

## When it applies
- **Triggered by:** <User action, lifecycle event, or daily schedule>
- **Applies to:** <Eligible records, plans, or account settings>
- **Excluded:** <Records or states where the rule never runs>

## Worked example
<1-sentence setup with concrete names, dates, and dollar/unit amounts.>

| Step / Date | What happens | Amount / State |
| --- | --- | --- |
| <e.g., Nov 1> | <Action> | <Result> |

## Cases and outcomes
| Condition | Outcome | Notes |
| --- | --- | --- |
| <Case 1> | <Result 1> | <Important constraint or default> |

## What the user sees
- **Customer:** <Exact email subject/CTA, hosted invoice message, or no action>
- **Operator:** <Exact Dashboard status, timeline entry, or badge>

## What can go wrong
| Edge case / Failure | What the system does | How to recover |
| --- | --- | --- |
| <Boundary or failure> | <Observed behavior> | <Actionable fix for operator or customer> |

## Open questions
<!-- Omit this entire heading if status is "specified" and there are no undecided choices (D32). Render only in Maintainer view per Section 4.3. -->
| Question for owner | Current code default | Decision needed |
| --- | --- | --- |
| <Plain business question> | <What code does today> | <Options to choose from> |

<details>
<summary>Maintainer details: status, code trace, inputs, and formula</summary>

- **Rule status:** `<specified (Decision D-XX) | observed | undefined>`
- **Confidence:** `<observed | inferred>`
- **Formula / pseudocode:** `<Exact formula with rounding and units>`
- **Inputs:** `<name (type, unit) — source>`
- **Enforced at:** `<path#symbol, ...>`

</details>
```

### 6.3 Worked Example: 876 Invoice Automatic Payment Reminders *(Hypothetical / Illustrative)*

> **Notice:** This example is **explicitly hypothetical / illustrative** for **876 Invoice** (created purely to demonstrate the model-proof `business-rule` template without inspecting `/root/projects/876/apps` or `/root/projects/876/packages`).

#### Overdue invoice reminders

##### Rule
876 Invoice automatically emails customers at configured intervals before, on, and after an invoice's due date while a finalized invoice has an unpaid balance. Reminders stop immediately once the invoice is paid, voided, marked uncollectible, or has a payment currently processing.

##### When it applies
- **Triggered by:** The daily invoice reminder check running once per hour against organizations with automatic reminders enabled.
- **Applies to:** Finalized (`open`) invoices configured for manual payment (`send_invoice`) that have a remaining balance greater than zero and at least one billing email address on the customer record.
- **Excluded:** Draft invoices, invoices on automatic card charging unless manual payment fallback is enabled, zero-total invoices, voided or uncollectible invoices, and customers opted out of reminder emails.

##### Worked example
Acme Design receives invoice `INV-1042` for **$1,200.00 USD**, finalized on **November 1** with **Net 14** terms (due **November 15**). The organization uses the default schedule (`3 days before due`, `on due date`, `7 days overdue`, `14 days overdue`):

| Date | Days from due date | Invoice state | Reminder action | Balance remaining |
| --- | --- | --- | --- | --- |
| Nov 1 | -14 | `open` | Initial invoice email sent (not a reminder) | $1,200.00 |
| Nov 12 | -3 | `open` | Pre-due reminder sent to `billing@acmedesign.example` | $1,200.00 |
| Nov 15 | 0 | `open` | Due-today reminder sent | $1,200.00 |
| Nov 18 | +3 | `open` | No reminder scheduled for +3 days | $1,200.00 |
| Nov 20 | +5 | `open` | Customer submits $1,200.00 ACH bank transfer (`processing`) | $1,200.00 (pending) |
| Nov 22 | +7 | `open` (`payment_processing`) | **+7 day reminder suppressed** because ACH settlement is in flight | $1,200.00 (pending) |
| Nov 24 | +9 | `paid` | ACH settles; **+14 day reminder canceled** | $0.00 |

*(If the ACH payment had bounced on Nov 23, the invoice would return to `open` with no pending payment, and the +14 day reminder would send as scheduled on Nov 29.)*

##### Cases and outcomes
| Condition | Outcome | Notes |
| --- | --- | --- |
| Invoice is `draft`, `paid`, `void`, or `uncollectible` | Do not send | Only `open` invoices are eligible. |
| Scheduled offset reached and `amount_due > 0` with no payment in flight | Send reminder email and record timestamp | At most one reminder per configured offset per invoice. |
| Invoice has a payment in `processing` state (e.g., pending ACH/SEPA) | Suppress this reminder | Prevents dunning customers who already initiated payment. |
| Partial payment received; remaining `amount_due > 0` | Send reminder showing remaining balance | Email displays original total, amount paid, and balance due. |
| Customer updates due date (`due_date`) after finalization | Recompute future reminder dates from new due date | Past offsets already sent are not re-sent; missed past offsets are skipped. |
| Reminder schedule disabled at organization level | No automatic reminders sent | Operators can still trigger a one-off manual reminder from the UI. |

##### What the user sees
- **Customer:** Receives a branded email titled *"Reminder: Invoice INV-1042 ($1,200.00) is 7 days past due"* with a **Pay invoice** button opening the hosted invoice page, which shows the itemized lines and remaining balance.
- **Operator:** On the Invoice detail page, the status pill reads **Overdue (7 days)**, the activity timeline records *"Automatic reminder sent to billing@acmedesign.example on Nov 22"*, and a **Send reminder now** button remains available (rate-limited once per 24 hours).

##### What can go wrong
| Edge case / Failure | What the system does | How to recover |
| --- | --- | --- |
| Customer has no email address or email hard-bounces | Skips sending, marks the reminder event `delivery_failed`, and shows a warning banner on the invoice | Update the customer's billing email and click **Send reminder now**. |
| Due date falls across timezones | Evaluates due-date day boundaries in the **organization's configured billing timezone** at 09:00 local time | Verify the organization's timezone in Billing Settings if reminders appear a day early or late. |
| Hourly job retries after a transient email provider outage | Deduplicates via `(invoiceId, offsetDays)` key so the customer never receives two identical reminders | No operator action needed unless outage exceeds 24 hours; then send manually. |
| Customer pays via offline check not yet recorded in 876 Invoice | System continues sending scheduled reminders because balance remains open | Operator clicks **Record offline payment** or **Pause reminders** on the invoice. |

##### Open questions *(Maintainer View)*
| Question for owner | Current code default | Decision needed |
| --- | --- | --- |
| Should partial payments within a small write-off threshold (e.g., under $1.00 bank wire fee) suppress overdue reminders? | Any remaining balance >= $0.01 keeps sending reminders | Decide whether to introduce a minimum reminder balance threshold. |
| Should reminders pause automatically after 60 days overdue and prompt the operator to mark uncollectible? | Reminders stop after the last configured offset (+14 days) with no status change | Confirm whether +30/+60 day escalation or auto-uncollectible behavior is wanted. |

<details>
<summary>Maintainer details: status, code trace, inputs, and formula (hypothetical illustrative trace)</summary>

- **Rule status:** `observed` *(illustrative example; 2 open questions)*
- **Confidence:** `inferred` *(hypothetical 876 Invoice illustration; frozen app code not inspected)*
- **Formula / rule evaluation:**
  - `daysFromDue = calendarDays(today(org.timezone), invoice.dueDate)`
  - Eligible iff `invoice.status == 'open' && invoice.amountRemainingMinor > 0 && !invoice.hasProcessingPayment && org.reminders.enabled`
  - Send offset `d` iff `daysFromDue >= d && !sentOffsets.has(d) && (daysFromDue - d) <= 1` (24h catch-up window; older missed offsets are skipped)
- **Inputs (hypothetical):**
  - `invoice.status` (`enum: draft|open|paid|void|uncollectible`) — invoice record
  - `invoice.dueDate` (`ISO date`) — invoice record
  - `invoice.amountRemainingMinor` (`integer`, minor currency units) — invoice balance calculation
  - `invoice.hasProcessingPayment` (`boolean`) — associated payment attempts
  - `org.reminders.offsetsDays` (`integer[]`, e.g., `[-3, 0, 7, 14]`) — organization billing settings
  - `org.timezone` (`IANA string`) — organization settings
- **Enforced at (hypothetical):** `apps/api/src/modules/invoices/reminder-scheduler.ts#evaluateDueReminders` (not verified against frozen repo)

</details>

---

## Section 7 — Token Efficiency and Who Writes Documentation

### 7.1 What 876 Currently Prescribes and Implements

Across `plans/progressive-documentation-standard/plan.md`, `runbook.md`, Decisions `D05`–`D34`, `guidance/`, `sdk/`, `mcp/`, and `apps/api/`, 876 already enforces a bounded, server-driven workflow:

1. **Who writes what today (`D18`, `D09`, `D28`, `runbook.md`, `sdk/src/guidance/agent-instructions.ts`):**
   - **Implementing worker writes inline:** Whoever changes code documents it (`WORKER_INSTRUCTIONS`: read `What is known` in `brief_context`, run `docs_check` on changed paths, publish via `docs_write`). In `runbook.md` §1, routine workers and Phase 11 documentation workers run on `gemini-3.8-flash-high`, while critical implementation/fix passes run on mid-tier Sonnet.
   - **Orchestrator owns cross-cutting & governance text:** Writes cross-worker/Decision-linked pages (starting from `phase_docs_draft` in `mcp/src/planning-tools.ts`), reviews published pages alongside the diff (Stage 7 in `D18`, `runbook.md` §3), and writes all agent-facing text (`plans/agent-delegation/decisions/D18-orchestrator-writes-agent-text.md`).
   - **Generators own reference contracts first (`D09`, `D28`):** `docs_collect_reference` parses local build artifacts (`openapi`, `error-catalog`, `typedoc`, `schema`, `statistics`, `mcp-tool-registry`) client-side and passes deterministic snapshots to `refreshGeneratedSections` (`apps/api/src/modules/docs/docs.generators.ts`). Generated fields overwrite on refresh; agent-owned `purpose` and `examples` survive refresh.
   - **Human maintainer approves only when opted in (`D29`):** `docs.approval` defaults to `off` (written pages publish immediately); agents cannot approve.
2. **Token-bounding and deterministic lint mechanisms (`D06`, `D07`, `D20`, `D32`, `D34`):**
   - **Bounded read context:** `What is known` (`apps/api/src/modules/docs/docs.known.ts`) is injected into `brief_context`/`execution_context`/`run_context` capped at `KNOWN_MAX_ENTITIES = 10`, `KNOWN_MAX_PAGES_PER_ENTITY = 8`, `MAX_UNDECIDED_PER_ENTITY = 5` (200 chars), querying only `key: 'fields'` so prose bodies are never loaded. `software_context` (`mcp/src/software-tools.ts`) caps output to 3 detailed entities, 400-char summaries, 8 bindings/relations, and 6,000 chars (~1.5K tokens).
   - **Depth-filtered prompts (`D06`):** `compactDocsTemplate(kind, depth)` (`sdk/src/docs-templates.ts`) omits fields above the org's `docs.depth` (`basic`, `standard`, `extensive`), trimming template prompt tokens on `docs_check` and `docs_gaps`.
   - **Write batch & deduplication (`D32`):** `docs_write` accepts up to 8 units (`mcp/src/docs-unit-tools.ts`) and 1 MiB JSON (`apps/api/src/modules/docs/docs.units.ts`). `FIELD_SECTIONS` renders each field once under its section so agents do not burn output tokens duplicating structured fields in prose or emitting `"See fields."`.
   - **Deterministic zero-token server checks (`D07`, `D34`):**
     - `lintPatchSections` (`apps/api/src/modules/docs/docs.content-contracts.ts` & `docs.unit-publication.repository.ts`) **hard-rejects** batches containing task checkboxes (`task-list`), plan headings (`work-heading`), or report headings (`report-heading`).
     - `lintUnitWarnings` (`docs.content-contracts.ts` & `docs.units.repository.ts`) flags non-blocking `placeholder` (empty/`{}`/`See ...` <12 words), `change-note` (`DOCS_CHANGE_NOTE_PHRASES`: `as before`, `this change`, `this phase`, `in this PR`, `PR #`, `previously`, etc.), and `thin-quickstart` (<2 steps or no expected result).
     - `missingDocsFields` (`sdk/src/docs-templates.ts`) leaves requirements open when required fields at `docs.depth` are empty/placeholders.

### 7.2 Live Pricing Tiers & Explicit Benchmark Cost Model

All dollar estimates below are anchored to **verified public API rates fetched 2026-11-16** (per 1M tokens, USD) and a single explicit benchmark task so every multiplier is auditable:

- **Verified Live Model Tiers (per 1M tokens):**
  - **Ultra-Small / Economy:** Anthropic `Claude Haiku 5.5` (`<=100K` prompt: `$0.10` in / `$0.50` out / `$0.01` cached), OpenAI `gpt-6-luna` (`$0.10` in / `$0.50` out / `$0.01` cached), Google `Gemini 3.1 Flash-Lite` (`$0.25` in / `$1.50` out / `$0.025` cached).
  - **Fast Worker (`runbook.md` worker tier):** Google `Gemini 3.8 Flash` (`$0.75` in / `$3.75` out / `$0.075` cached introductory through 2026-12-31; **`$1.50` in / `$7.50` out / `$0.15` cached** standard starting 2027-01-01).
  - **Mid-Tier / Workhorse:** Anthropic `Claude Sonnet 5.5` (`$2.00` in / `$10.00` out / `$0.10` cached), OpenAI `gpt-6.1-sol` (`$2.00` in / `$10.00` out / `$0.10` cached), Google `Gemini 4 Hydrogen` (`$1.50` in / `$7.50` out / `$0.075` cached).
  - **Frontier / Orchestrator:** Anthropic `Claude Opus 5.5` (`$4.00` in / `$20.00` out / `$0.20` cached), Google `Gemini 4 Argon` / `Carbon` (`$2.00` in / `$10.00` out intro through 2026-11-30; **`$4.00` in / `$20.00` out** starting 2026-12-01), OpenAI `gpt-6-astra` (`$10.00` in / `$50.00` out / `$1.00` cached). Batch APIs across all three vendors discount standard rates by **50%**.
- **Pricing Span:** Frontier output tokens (`$20–$50/MTok`) cost **5.3×–13.3×** Fast Worker output (`$3.75/MTok`) and **40×–100×** Ultra-Small output (`$0.50/MTok`).
- **Benchmark Unit ("1 delivered feature change" at `standard`/`extensive` depth):**
  - **Scope:** 5 pages — 2 behavioral/narrative (`feature`, `business-rule`) + 3 contract/interface (`2 endpoint`, `1 data-model`).
  - **Representative Rate Card for Math:** Frontier = `Claude Opus 5.5` (`$4.00/$0.20/$20.00`); Mid = `Claude Sonnet 5.5` (`$2.00/$0.10/$10.00`); Worker = `Gemini 3.8 Flash` intro (`$0.75/$0.075/$3.75`, with post-2027-01-01 sensitivity `$1.50/$0.15/$7.50` noted); Small = `Claude Haiku 5.5` (`$0.10/$0.01/$0.50`).
  - **Assumed Token Footprint:** Multi-turn tool loops accumulate context (Anthropic's multi-agent study measures ~4× chat tokens for single-agent loops and ~15× for multi-agent orchestrator-worker flows). Warm coding context reuses already-read code; cold passes re-read touched files + existing pages (~20K–22K uncached input). Each verbose hand-written reference page costs ~1.5K output tokens vs ~0.2K for a generated-ref overlay (`purpose` + `examples`).

### 7.3 Operational Model Analysis

#### Option A: Orchestrator Writes All Pages
- **Token flow:** Worker implements code and submits a report; the Frontier orchestrator (`Opus 5.5`) then calls `software_context`/`docs_check`, re-reads touched source files, schemas, routes, and existing pages (~20K uncached + ~40K cached multi-turn prefix across ~4 turns), writes all 5 pages including hand-transcribed parameter/field tables (~8.5K output tokens incl. thinking & ~1.2× `docs_write` retries), and self-reviews.
- **Estimated relative cost:** **$0.258 / feature** (**2.68× Option B**, **8.3× Hybrid**). As an orchestrator session grows past 100K tokens across phases, compaction or long-context surcharges (e.g., 2× input on OpenAI >272K or 5× on Haiku >100K) compound the bill.
- **Quality & accuracy risks:** Highest consistency in voice/abstraction (`D05`/`D22`), **low** mechanical leakage, **but** severe **orchestrator bottleneck** (serializes parallel worker throughput) and **re-discovery risk** (orchestrator misses subtle runtime edge cases/invariants the coding worker observed inline unless it re-reads every branch and test).
- **Fit with 876:** Poor fit as a default. Contradicts `D18` ("whoever changes code documents it"; rejects a post-hoc doc writer losing author context) and `runbook.md` §1 (reserves Orchestrator for planning, `guidance/`, cross-worker synthesis, and review).

#### Option B: Worker Writes Pages for Its Own Change, Orchestrator Reviews (876 Baseline without Generators)
- **Token flow:** Coding worker (`Gemini 3.8 Flash`) already holds the touched files, types, and failure paths warm in context. Incremental doc overhead is only `docs_check` templates + existing page reads (~6K uncached + ~18K cached multi-turn tokens) plus writing all 5 pages (~9.0K output tokens including ~1.25× retry factor for `missingFields`/D34 warnings). Orchestrator (`Opus 5.5`) reads the 5 published pages alongside the code diff (~5K uncached + ~10K cached + 1.5K output), with a 20% send-back rate triggering a small mid-tier fixer pass (`Sonnet`, 0.20 × $0.0238).
- **Estimated relative cost:** **$0.0964 / feature** (**1.00× baseline**; rises to **$0.1360** at post-2027-01-01 `Gemini 3.8 Flash` standard pricing).
- **Quality & accuracy risks:** Eliminates cold code re-reading and preserves exact implementation edge cases, **but** (1) **~50–60% of worker output tokens** go to error-prone manual transcription of schemas/signatures/columns (`D09`), and (2) weaker worker models exhibit **change-note/mechanical leakage** (`"as before"`, `"this PR"`, symbol names in `purpose`, collapsing `business-rule` into `feature`), requiring orchestrator catch-and-retry loops (`runbook.md` §3 step 6).
- **Fit with 876:** Matches `D18` and `WORKER_INSTRUCTIONS`, and uses `docs_check` + `What is known` well, **but** leaves `D09`/`D28` reference-generation savings on the table when workers still author raw `endpoint`/`data-model`/`sdk-method` contracts by hand.

#### Option C: Generated Reference + Short Human/AI Conceptual & Guide Pages
- **Token flow:** Deterministic build/CLI collectors (`docs_collect_reference` for `openapi`, `typedoc`, `schema`, `error-catalog`, `statistics`, `mcp-tool-registry`) populate all 3 reference pages at **0 LLM tokens** using compiler/spec outputs (matching Stripe's OpenAPI-first pipeline in `stripe.dev/blog/how-api-changes-flow-into-stripes-developer-products`, where PR checks already enforce non-empty docstrings via `warn[empty_doc_string]`). An author (human or separate `Sonnet 5.5` pass) then writes only the 2 behavioral pages (`feature`, `business-rule`) + 3 short `purpose`/`examples` overlays (~14K uncached + ~18K cached + ~3.6K output tokens).
- **Estimated relative cost:** **$0.0658 / feature** (**0.68× Option B**, **0.26× Option A**). For pure contract/reference updates where docstrings already describe fields, LLM cost approaches **$0.00**.
- **Quality & accuracy risks:** **Zero schema/signature drift or hallucinated types** on reference surfaces (`D09`, `D28`), **but** if conceptual/guide writing is decoupled from the code-changing worker (or left to humans), **stale conceptual guides** accumulate and a standalone AI writer pays a cold code-reading tax (~14K uncached tokens) to understand behavioral intent and `D22` business rules.
- **Fit with 876:** Core pillar of `D09` and `D28`, which already enforce generator-owned vs agent-owned section separation (`refreshGeneratedSections` in `docs.generators.ts`). Needs Option B's warm worker (or `phase_docs_draft`) for conceptual/behavioral pages to avoid cold-read overhead and human bottlenecks.

#### Option D: Cheap/Small Model Drafts + Strong/Frontier Model Reviews (D1 vs D2)
Because Option D encompasses two structurally different patterns, both must be evaluated separately:
- **D1 — Unfiltered Cold Cheap Drafter (`Haiku 5.5`) + Mandatory Frontier Review (`Opus 5.5`):**
  - *Token flow:* Cold `Haiku 5.5` reads code + templates (~22K uncached + ~30K cached) and drafts all 5 pages with higher lint/format retries (~1.5× -> ~10.5K output). `Opus 5.5` must then read **both the source code and all 5 drafts** to verify facts and rewrite leaked/inaccurate sections (~16K uncached + ~12K cached + ~3.5K output).
  - *Estimated relative cost:* **$0.1442 / feature** (**1.50× Option B**!). Haiku drafting costs only `$0.0077` (5%), while mandatory frontier verification against code costs `$0.1365` (**95% of total spend**).
  - *Risks:* **Worst cost-per-accuracy ratio.** Weak drafters violate `D05`/`D22`/`D34` more often (invented behavior, file paths in `purpose`, missed edge cases), forcing the frontier reviewer to do nearly full Option A work anyway plus read bad drafts.
- **D2 — Cheap/Small Drafter (`Haiku 5.5`) + Deterministic Server Lints + Selective Frontier Escalation (20%):**
  - *Token flow:* Drafter submits to `docs_write`; deterministic server lints (`lintPatchSections`, `lintUnitWarnings`, `missingDocsFields`, plus regex/AST style lints modeled on Vale `vale.sh` and Markdoc `stripe.dev/blog/markdoc` — formalized as `DW-01`..`DW-14` in Section 3.3) catch structural, placeholder, change-note, and jargon defects at **0 LLM tokens**. Frontier (`Opus 5.5`) is triggered **only** for the ~20% high-risk/escalated slice (~12K uncached + ~10K cached + ~2.5K output × 0.20).
  - *Estimated relative cost:* **$0.0278 / feature** (**0.29× Option B**).
  - *Risks:* Without Option C generators, a tiny cold model still risks subtle schema/type transcription bugs that regex lints cannot detect; without warm coding context, it misses unstated invariants (`D15` over-confident claims).

#### Recommended Hybrid: Generated Reference First + Warm Implementing Worker + Deterministic Server Lints + Selective Frontier Escalation (C + B + D2)
- **Token flow:** (1) `docs_collect_reference` generates all reference schemas/signatures/errors/MCP-tools deterministically (**0 tokens**). (2) The warm coding worker (`Gemini 3.8 Flash`, or `Haiku`/`Flash-Lite` for bounded `docs_gaps` backfills) writes only the 2 behavioral pages + short `purpose`/`examples` reference overlays using `compactDocsTemplate(kind, depth)` and `What is known` (~4K uncached + ~14K cached + ~3.8K output). (3) Server lints (`lintPatchSections`, `lintUnitWarnings`, `missingDocsFields`, plus Section 3.3 `DW-01`..`DW-14` model-proof lints) reject/warn deterministically (**0 tokens**). (4) Frontier (`Opus 5.5`/`Argon`) intervenes **only** (~20% of features) on high-risk rules, cross-worker synthesis (`phase_docs_draft`), or persistent lint failures (~8K uncached + ~8K cached + ~1.5K output × 0.20).
- **Estimated relative cost:** **$0.0310 / feature** (**0.32× Option B**, **0.12× Option A** — an **88% savings vs Option A** and **68% savings vs Option B**; at post-2027-01-01 `Gemini 3.8 Flash` standard pricing, **$0.0493**, still **0.36× Option B** and **0.19× Option A**).

### 7.4 Comparison Table (per 5-Page Feature Change)

| Option | Primary Author / Reviewer | Est. Uncached In / Out Tokens (LLM) | Est. Cost / Feature (USD) | Relative Cost (Opt B = 1.00×) | Key Quality & Accuracy Risks | Fit with 876 (`docs_check` / `docs_write` / `software_context` / Lints) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **A: Orchestrator writes all** | Frontier (`Opus 5.5`) writes & self-reviews | ~20K in (+40K cached) / ~8.5K out | **$0.2580** | **2.68×** | Severe orchestrator bottleneck; context bloat >100K; misses inline edge cases | **Low** — violates `D18` (author-writes) and `runbook.md` §1 separation |
| **B: Worker writes all + Orchestrator reviews** | Fast worker (`Flash`) writes all; Frontier reviews | ~12K in (+30K cached) / ~10.8K out | **$0.0964** *(post-2027: $0.1360)* | **1.00×** | Wastes ~50–60% output copying schemas (`D09`); weak-model `D34` leakage | **Medium-High** — matches `D18`, under-uses `D09` generators |
| **C: Generated ref + AI/human conceptual** | Generators (ref) + Mid-tier/human (conceptual) | ~14K in (+18K cached) / ~3.6K out *(0 for ref)* | **$0.0658** | **0.68×** | **Zero ref drift**, but cold read tax or human lag stales conceptual pages | **High** — core of `D09`/`D28`; needs warm worker for behavioral prose |
| **D1: Cheap draft + Mandatory frontier review** | Small (`Haiku 5.5`) cold + Frontier (`Opus 5.5`) review | ~38K in (+42K cached) / ~14.0K out | **$0.1442** | **1.50×** | High retries/leakage; **95% of cost is frontier re-reading code to check draft** | **Poor** — defeats cheap-model savings; duplicates code reading |
| **D2: Cheap draft + Server lints + 20% escalation** | Small (`Haiku 5.5`) + Server lints + 20% Frontier | ~24.4K in (+32K cached) / ~11.0K out | **$0.0278** | **0.29×** | Cold-read missing invariants; regex lints can't verify schema accuracy | **Medium-High** — shines only when paired with `D09` generators |
| **Hybrid (Recommended): Gen + Warm Worker + Lints + Escalation** | Generators + Warm `Flash` + Lints + 20% Frontier | ~5.6K in (+15.6K cached) / ~4.1K out | **$0.0310** *(post-2027: $0.0493)* | **0.32×** | **Lowest combined defect risk**: compiler-exact refs + warm edge cases + deterministic gate | **Optimal** — fulfills `D06`/`D09`/`D18`/`D20`/`D22`/`D28`/`D32`/`D34` |

### 7.5 Recommended Default Architecture

**Adopt ONE default pipeline: `Generated Reference First + Warm Implementing Worker + Deterministic Server Lints + Selective Frontier Escalation` (Hybrid C + B + D2).**

1. **Stage 0 — Generate contracts deterministically (0 LLM tokens, `D09`/`D28`):**
   - Run `docs_collect_reference` (`openapi`, `typedoc`, `schema`, `error-catalog`, `statistics`, `mcp-tool-registry`) from build/PR artifacts before any agent writes reference prose.
   - Generator-owned sections stay compiler-exact via `refreshGeneratedSections` (`apps/api/src/modules/docs/docs.generators.ts`). Agents never transcribe schemas, parameters, Prisma columns, or TypeScript signatures into `docs_write`.
2. **Stage 1 — Warm worker reads bounded context (`D18`, `D20`):**
   - Coding worker (`Gemini 3.8 Flash` or equivalent fast model) starts from `brief_context`'s bounded `What is known` (`KNOWN_MAX_ENTITIES = 10`, field-only, no prose bodies) and `software_context` (`<=6,000` chars), reading linked doc pages only for the specific entities it touches.
3. **Stage 2 — Warm worker writes behavioral prose & short overlays (`D05`, `D22`, `D32`):**
   - Worker calls `docs_check` (receiving `compactDocsTemplate(kind, depth)` filtered to `docs.depth`, enriched with Section 3.2's literal skeletons, worked examples, banned-phrase table, and 8-point pre-flight checklist) and publishes `feature`, `ui-surface`, `how-to`, or short `purpose`/`examples` overlays on generated reference pages via `docs_write` (`<=8` units/batch).
   - Following `D32` (`FIELD_SECTIONS`), structured facts live **only** in `fields`; `sections` hold only non-redundant plain-language prose (`"Overview"` / `"In plain words"`, concrete scenarios), eliminating `"See fields."` and duplicate output tokens.
   - Undecided product/business choices discovered in code are never invented; the worker sets `status: "undefined"` + `openQuestions` (`D14`) and reports them.
4. **Stage 3 — Zero-token deterministic server gate (`D07`, `D34`, Section 3.3 `DW-01`..`DW-14`):**
   - `docs_write` runs unified `lintDocsUnit()` (`lintPatchSections`, `lintUnitWarnings`, `missingDocsFields`, plus `DW-01`..`DW-14` — forbidding symbol/path tokens in reader `purpose`/`rule`/`summary`, checking passive/future/change-note phrases, enforcing `D22` rule separation and Section 5.1/5.2 title/heading rules) before returning `"Next:"` (`D20`).
   - Workers fix deterministic lints/missing fields immediately while code context is still warm—no frontier model review needed for routine passes.
5. **Stage 4 — Selective frontier escalation (~15–20% of changes):**
   - Frontier/orchestrator model (`Opus 5.5` / `Argon` / `Sonnet 5.5`) reviews or authors **only** when triggered by the explicit deviation rules in Section 7.6. For routine changes that pass all server lints cleanly, orchestrator spot-checks during normal code diff review (`runbook.md` §3) rather than running a dedicated second doc-verification pass.

### 7.6 Exact Rules for When to Deviate

| Scenario / Artifact Type | Deviation Rule (Who Writes / Which Model / Verification) | Rationale |
| :--- | :--- | :--- |
| **1. High-risk billing, money, tax, proration, auth, permissions, & non-trivial `business-rule` pages** | **Escalate to Mid-tier/Frontier (`Sonnet 5.5` or `Opus 5.5`) + Mandatory Orchestrator/Human verification.** Worker may draft `observed` inputs/paths, but a stronger model must verify formulas, rounding, precedence, edge cases, and `permissions.notEnforced` against code (`runbook.md` §1 critical-implementer pattern). Turn on `docs.approval: on` (or scope-locked team/project approval, `D29`) for externally consequential billing/auth docs if human sign-off is required. | Cheap models silently drop boundary conditions, misread rounding/precedence, or state unverified rules as `specified`. Error cost >> ~$0.10 token delta. |
| **2. Routine CRUD `endpoint`, `data-model`, `sdk-resource`, `sdk-method`, `error`, `mcp-tools` objects** | **100% Generated (`docs_collect_reference`) + PR docstring lint; 0 standalone LLM doc pass** unless the endpoint introduces non-obvious side effects (`sideEffects`) or a custom workflow. Enforce non-empty OpenAPI/JSDoc/Zod descriptions in CI/tests (per Stripe's `warn[empty_doc_string]`) so generated pages are self-sufficient. | Eliminates ~50–60% of worker doc output tokens and prevents schema drift (`D09`, `D28`). |
| **3. Cross-worker `workflow`, `overview`, `architecture`, & `System map` synthesis** | **Orchestrator owns authoring** using `phase_docs_draft` (`mcp/src/planning-tools.ts`) + Execution Report `"How it works now"` summaries (`AGENT_INSTRUCTIONS` / `ORCHESTRATOR_INSTRUCTIONS`, `D18`). Workers must **not** edit cross-cutting overviews. | Prevents conflicting edits across parallel workers and avoids every worker reading the whole repo (`phase_docs_draft` assembles bounded records). |
| **4. Agent-facing text (`guidance/`, tool descriptions, `DOCS_MESSAGES`, templates, error copy)** | **Orchestrator writes verbatim; workers install verbatim** (`plans/agent-delegation/decisions/D18-orchestrator-writes-agent-text.md`). Workers leave `TODO(guidance)` if missing. | Every agent session pays context/behavioral cost for guidance quality; `D18` forbids cheaper worker models from inventing agent instructions. |
| **5. Cold backfill / Documentation Runs (`briefKind: "documentation"`, `docs_gaps`)** | **Batch-first + Ultra-small/Fast worker (`Gemini 3.8 Flash` or `Haiku 5.5`/`Flash-Lite`) scoped to 1 entity subtree (`<=20` pages, `11a-adoption-proj.md`).** Run `docs_collect_reference` first; feed worker only `docs_gaps` `boundPaths` + `compactDocsTemplate`. Escalate to `Sonnet`/`Opus` **only** for §7.6 rule #1 entities or pages failing lints after 2 attempts. | `D11` specifically designs bounded read-only Briefs for cheap models; keeping scope to one entity avoids context bloat while saving ~70–85% over frontier backfills. |
| **6. Persistent lint failures or `confidence: "inferred"` flags** | **Auto-escalate on 2nd failed `docs_write` lint/missing-field pass** (or whenever `confidence: "inferred"` touches a `contract`-tier requirement) to a `Sonnet` fixer / orchestrator review (`runbook.md` §1). | Breaks cheap-model retry loops (where 3+ retries wipe out cheap-tier savings and leave thin/placeholder prose). |
| **7. First repository map (`docs_init`, `D10`)** | **Solo agent / Orchestrator runs once from manifests, READMEs, routes, and generators only** — never reads source bodies and never writes `feature`/`workflow`/`business-rule` pages during init (`guidance/agent-text.md` §2.4). | Bounds initial onboarding cost to O(manifests) instead of O(codebase). |

---

## Section 8 — Consolidated Sources

### 8.1 External Web & Documentation Sources (Deduplicated)

| URL | Title | Claim Supported | Verified |
| :--- | :--- | :--- | :--- |
| https://docs.stripe.com/ | `Stripe Documentation` | Docs hub organized by product & goal (`Payments`, `Revenue`, `Developers`, `Browse by product`) | true |
| https://docs.stripe.com/llms.txt | `# Stripe Documentation` | Master index and catalog of `docs.stripe.com` `.md` documentation endpoints | true |
| https://docs.stripe.com/get-started | `Get started \| Stripe Documentation` | Hub layout, 1-sentence subtitle, sidebar links (`Overview`, `About the APIs`, `Quickstarts`, `Use Stripe without code`) | true |
| https://docs.stripe.com/get-started/account/teams/roles.md | `User roles` | Roles & permissions doc format (`Admin roles`, per-role capability lists) without internal enforcement paths | true |
| https://docs.stripe.com/keys.md | `API keys` | Configuration/credential page (`Key types`, `Protect your keys`, `Manage your API keys`, `Access policies`) and 1-sentence subtitle | true |
| https://docs.stripe.com/dashboard/basics.md | `Web Dashboard` | UI overview (`Primary navigation`, `Shortcuts`, `Products`) | true |
| https://docs.stripe.com/invoicing | `Invoicing \| Stripe Documentation` | Product hub (`Invoicing`) and complete HTML sidebar nav links showing short task-first & noun labels | true |
| https://docs.stripe.com/invoicing/overview.md | `How invoicing works` | Lifecycle page H1 (`How X works`), sidebar shortening (`How Invoicing works`), numbered lifecycle summary, 5-status (`draft`, `open`, `paid`, `void`, `uncollectible`) `\| Status \| Description \| Possible actions \|` table, `#### Dashboard`/`#### API` tabs, draft deletion vs. voiding, `## See also` | true |
| https://docs.stripe.com/invoicing/integration/quickstart.md | `Create and send an invoice` | Quickstart page H1 (`Create and send an invoice`) vs sidebar label (`API quickstart`), `Before you begin`, numbered task H2/H3s, `Next steps` | true |
| https://docs.stripe.com/invoicing/integration | `Integrate with the Invoicing API \| Stripe Documentation` | Page H1 (`Integrate with the Invoicing API`) vs sidebar (`Integrate with the API`), task H2 progression | true |
| https://docs.stripe.com/invoicing/integration/workflow-transitions.md | `Status transitions and finalization` | State transition guide structure (`Transitions and endpoints` table + finalization rules) | true |
| https://docs.stripe.com/invoicing/dashboard.md | `Use the Dashboard` | UI task guide title (`Use the Dashboard`) and task headings (`Create an invoice`, `Modify an invoice`) | true |
| https://docs.stripe.com/invoicing/automatic-collection.md | `Automatic collection` | Product capability page without code-leak headings (`Smart Retries`, `8 retries / 2 weeks` default, `Failed payment notifications`, reminder suppression while payment is in `processing`) | true |
| https://docs.stripe.com/invoicing/customize.md | `Customize invoices` | Customer-level vs. account-level invoice numbering, EU/UK defaults, 1–12 uppercase alphanumeric prefixes, Connect `on_behalf_of` sequence isolation, max sequence `1,000,000,000` | true |
| https://docs.stripe.com/invoicing/send-email.md | `Send customer emails` | Customer email triggers, custom vs. Stripe-hosted portal link rule, `stripe_source` query values, unpaid invoice reminder toggles | true |
| https://docs.stripe.com/billing/billing-apis.md | `How the Billing APIs work` | Concept overview: `How X work` title, object-relationship diagram, `## API object definitions` table, `standard_product` scenario, `## See also` | true |
| https://docs.stripe.com/billing/subscriptions/overview.md | `How subscriptions work` | Chronological lifecycle sections, `## Subscription statuses` & `Payment statuses` tables, numbered recovery steps, `## See also` | true |
| https://docs.stripe.com/billing/subscriptions/cancel.md | `Cancel subscriptions` | Guide title, 20-word imperative lede, `#### Dashboard`/`#### API` split, numbered UI steps, worked numeric proration example, `## See also` | true |
| https://docs.stripe.com/billing/subscriptions/cancel | `Cancel subscriptions \| Stripe Documentation` | HTML Markdoc `Callout` AST types (`mistake`, `note` with title `Limitations`, `note`, `warning`) | true |
| https://docs.stripe.com/billing/subscriptions/prorations.md | `Prorations` | Business-rule/concept page (`How prorations work`, worked `$10 -> $20` table `-$5` credit / `+$10` debit / `+$5` total, 11-row classification table `✓ true`/`❌ false`, second-level granularity, unpaid-invoice recovery) | true |
| https://docs.stripe.com/billing/revenue-recovery/smart-retries.md | `Automate payment retries` | Retry exclusions, 4-row payment method priority table, hard decline codes, custom 3-retry limit, post-exhaustion subscription status table | true |
| https://docs.stripe.com/payments/place-a-hold-on-a-payment-method.md | `Place a hold on a payment method` | Guide title, 14-word lede, validity-window tables, `#### Checkout Sessions API`/`#### Payment Intents API` tabs, `## See also` | true |
| https://docs.stripe.com/payments/accept-a-payment.md?payment-ui=elements&api-integration=checkout | `Accept a payment` | Multi-variant guide with `[Server-side]`/`[Client-side]`/`[No code]` tags, `## Optional:` headings, `## See also` | true |
| https://docs.stripe.com/payments/quickstart.md | `Build a custom checkout page` | Quickstart structure, language SDK tabs, terminal feature-card cross-links | true |
| https://docs.stripe.com/payments/payment-intents.md | `The Payment Intents API` | Concept page: title, 11-word lede, inline glossary definitions, `## Best practices`, `## See also` | true |
| https://docs.stripe.com/payments/payment-intents | `The Payment Intents API \| Stripe Documentation` | HTML Markdoc `Callout` types (`note`, `caution`) | true |
| https://docs.stripe.com/payments/paymentintents/lifecycle.md | `How Payment Intents and Setup Intents work` | Lifecycle page: 9-word lede, `## Authentication`, `## Lifecycle` 2-entity state comparison table | true |
| https://docs.stripe.com/payments/payment-intents/verifying-status.md | `Payment status updates` | Dashboard-to-API status mapping table, `confirmPayment` outcome table, webhook `\| Event \| Description \| Next steps \|` table | true |
| https://docs.stripe.com/payments/analytics.md | `Payments analytics` | Metrics & reports overview (`Analyze key metrics and reports`, feature uplift links) | true |
| https://docs.stripe.com/data/sigma.md | `Sigma` | Custom SQL reporting overview (`data/sigma.md`) | true |
| https://docs.stripe.com/tax/calculating.md | `Calculate tax` | Half-up minor-unit rounding, same-rate aggregation before rounding, `79.20 EUR` @ 19% (`66.55 + 12.65`) worked reconciliation table | true |
| https://docs.stripe.com/disputes/how-disputes-work.md | `How disputes work` | 120-day inquiry closure, 7–21 day evidence response deadline, 60–75 day issuer review, non-refundable dispute fee, refund lock while open | true |
| https://docs.stripe.com/webhooks.md | `Receive Stripe events in your webhook endpoint` | Event integration guide (`Set up your endpoint`, `Create a handler`, `Debug webhook integrations`, `Event delivery behaviors`, `See also`), 3-day live exponential backoff (3x few hours sandbox), 15-day Dashboard / 30-day CLI manual resend, HTTP error recovery table, non-guaranteed ordering | true |
| https://docs.stripe.com/api | `API Reference` / `Authentication` *(H1s)* | Root API Reference layout and sidebar (`Authentication`, `Errors`, `PaymentIntent object -> /api/payment_intents/object`) | true |
| https://docs.stripe.com/api.md | `API Reference` | Base API Reference markdown structure (`Base URL`, `Client libraries`) | true |
| https://docs.stripe.com/api/payment_intents/object.md | `The PaymentIntent object` | API object pattern: `The X object` H1, zero prose lede, JSON payload first, `## Attributes` with `(type, nullable, expandable)` and `Possible enum values:` | true |
| https://docs.stripe.com/api/payment_intents/create.md | `Create a PaymentIntent` | API endpoint pattern: 1-sentence third-person lede, `## Request` (`curl`), `### Response` (JSON), `## Parameters`, `## Returns` | true |
| https://docs.stripe.com/api/payment_intents/retrieve.md | `Retrieve a PaymentIntent` | `## Prerequisites` numbered setup API call before `## Request` | true |
| https://docs.stripe.com/api/payment_intents/list.md | `List all PaymentIntents` | Pagination parameters (`limit`, `starting_after`, `ending_before`) and `## Returns` array description | true |
| https://docs.stripe.com/api/subscriptions/create.md | `Create a subscription` | Required parameter signature `(array of objects, required)` | true |
| https://docs.stripe.com/api/customers/object.md | `The Customer object` | API Object formula (`The <Object> object`), immediate JSON block, `## Attributes` format | true |
| https://docs.stripe.com/api/customers/create.md | `Create a customer` | API Endpoint formula (`Create a customer`), 1-sentence third-person lede, `Request` (`curl`), `Response` JSON, `Parameters`, `Returns` | true |
| https://docs.stripe.com/api/events/types.md | `Types of events` | Event catalog H1 (`Types of events`), sidebar `Event types`, `Event types` list with `data.object` links | true |
| https://docs.stripe.com/api/errors.md | `Errors` | HTTP status summary table, Error Types table, `## Attributes` schema | true |
| https://docs.stripe.com/error-codes.md | `Error codes` | Error codes reference table (`Error code \| Description`) with plain resolution guidance | true |
| https://docs.stripe.com/error-handling.md?lang=node | `Error handling` | `\| Situation \| Next action \|`, `## Before you begin` checklist, 3-step `try`/`catch` pattern, sandbox test cards + stdout, `**Type**`/`**Problem**`/`**Solutions**` tables | true |
| https://docs.stripe.com/js/payment_intents/confirm_payment.md | `Confirm a payment` | SDK method `## Confirm a payment`, signature `` `stripe.confirmPayment(options: object)` ``, nested `options` tree, inline `**Note**:` blocks | true |
| https://docs.stripe.com/js/payment_intents/confirm_payment | `Stripe JS Reference` | HTML renders JS `stripe.confirmPayment(...)` example code omitted from `.md` export | true |
| https://docs.stripe.com/sdks.md | `Stripe SDKs` | Language SDK hub (`Server-side SDKs`, `Web SDKs`, `Mobile SDKs`, `Stripe versioning`) | true |
| https://docs.stripe.com/cli.md | `Stripe CLI reference` | CLI reference structure (`Install...`, `## <command>`, `### Arguments`, `### Flags`, `### Examples`, `## Global Flags`) | true |
| https://docs.stripe.com/mcp.md | `Model Context Protocol (MCP)` | AI/MCP setup & tools reference (`Set up Stripe MCP...`, `Tools`, `Manage MCP access and sessions`) | true |
| https://docs.stripe.com/connect.md | `Embedded finance` | Multi-party platform architecture & integration hub | true |
| https://docs.stripe.com/elements.md | `Stripe Web Elements` | Prebuilt UI components hub (`Get started`, `Compatible APIs`) | true |
| https://docs.stripe.com/testing/overview.md | `Test your integration` | Integration testing & sandboxes guide (`Test environments`, `Test cards...`, `Webhooks and events`) | true |
| https://docs.stripe.com/changelog.md | `Changelog` | Public API upgrade & breaking-change tables organized by release/product | true |
| https://github.com/stripe/openapi | `GitHub - stripe/openapi: An OpenAPI specification for the Stripe API.` | Public OpenAPI specifications (`/latest/`, `/preview/`, `/openapi/`) driving SDK generation and API coverage | true |
| https://stripe.dev/blog/markdoc | `How Stripe builds interactive docs with Markdoc \| Stripe Dot Dev Blog` | Declarative stateless AST (no loops/assignment), schema validation, AST link/heading/code-fence lints, IDE + CI checks | true |
| https://stripe.com/blog/markdoc | `How Stripe builds interactive docs with Markdoc` | Explains Stripe's AST-based schema validation checking attribute types, allowed children, heading levels, and internal links in CI and VS Code | true |
| https://stripe.dev/blog/how-api-changes-flow-into-stripes-developer-products | `How API changes flow into Stripe's developer products \| Stripe Dot Dev Blog` | Converged OpenAPI pipeline (variant/phase/version, `x-stripeOperations`, etc.), PR docstring lint (`warn[empty_doc_string]`), PR OpenAPI diff + agent-assisted spot-checking, and pre-release enrichment | true |
| https://markdoc.dev/docs/validation | `Markdoc \| Validation` | `Markdoc.validate(ast, config)` schema rules returning `{ type, location, error: { id, level, message } }` | true |
| https://increment.com/documentation/ | `Increment: Documentation` | Overview of Stripe's *Increment* Issue 6 (Aug 2018) on engineering docs culture | true |
| https://increment.com/documentation/a-primer-on-documentation-content-strategy/ | `—` | HTTP 403 Forbidden on direct fetch; individual article body not verified | false |
| https://increment.com/documentation/why-its-worth-it-to-invest-in-internal-docs/ | `—` | HTTP 403 Forbidden on direct fetch; individual article body not verified | false |
| https://developers.google.com/style/headings | `Headings and titles \| Google developer documentation style guide` | Sentence case, single unique H1, no skipped levels, bare-infinitive/imperative task headings (no `-ing`), noun phrases for concepts, `Optional:` prefix | true |
| https://developers.google.com/style/procedures | `Procedures \| Google developer documentation style guide` | Numbered `<ol>` steps with explicit context, goal, expected result, single-step formatting, intro punctuation (`:` vs `.`), step element order | true |
| https://developers.google.com/style/voice | `Active voice \| Google developer documentation style guide` | Active voice preference and explicit passive exceptions | true |
| https://developers.google.com/style/tense | `Present tense \| Google developer documentation style guide` | Present tense default, avoid hypothetical `would`, reserve `will` for async/future events | true |
| https://developers.google.com/style/tone | `Voice and tone \| Google developer documentation style guide` | Clear, concise prose free of slang, jargon, and excess filler for global audiences | true |
| https://developers.google.com/style/person | `Second person and first person \| Google developer documentation style guide` | Second person `you`/`your`, imperative steps, avoid `we`/`our` and `the user` | true |
| https://developers.google.com/style/inclusive-documentation | `Write inclusive documentation \| Google developer documentation style guide` | Avoid gendered, ableist (`sanity-check`, `crazy`, `cripples`, `dummy`), and figurative/metaphorical terms | true |
| https://developers.google.com/style/word-list | `Word list \| Google developer documentation style guide` | Banned/caution terms (`blacklist`, `whitelist`, `master`/`slave`, `please`, `&` instead of `and`) | true |
| https://developers.google.com/style/code-samples | `Code samples \| Google developer documentation style guide` | 80-char wrap, spaces not tabs, comment for omitted code instead of `...`/`…`, intro punctuation | true |
| https://developers.google.com/style/notices | `Notes, cautions, warnings, and other notices \| Google developer documentation style guide` | 4 notice types (`Note`, `Caution`, `Warning`, `Success`), no stacked/nested notices, no steps in `Note` | true |
| https://developers.google.com/style/lists | `Lists \| Google developer documentation style guide` | `<ol>` vs `<ul>` vs `<dl>`, no single-item non-procedural lists | true |
| https://developers.google.com/style/cross-references | `Cross-references and linking \| Google developer documentation style guide` | Ban `click here`/`this document`/raw URLs as link text; avoid duplicate links | true |
| https://developers.google.com/style/sentence-structure | `Sentence structure \| Google developer documentation style guide` | Place condition/goal before action (`To <goal>, <action>`) | true |
| https://learn.microsoft.com/en-us/style-guide/procedures-instructions/writing-step-by-step-instructions | `Writing step-by-step instructions - Microsoft Style Guide` | Numbered steps, complete capitalized sentences ending in `.`, locator first, ` > ` UI paths | true |
| https://learn.microsoft.com/en-us/style-guide/brand-voice-above-all-simple-human | `Microsoft's brand voice; above all, simple and human - Microsoft Style Guide` | Short scannable sentences, front-load keywords, use contractions | true |
| https://learn.microsoft.com/en-us/style-guide/bias-free-communication | `Bias-free communication - Microsoft Style Guide` | Gender-neutral nouns (`chairman`, `mankind`, `manpower`, `salesman`, `manmade`), ban generic `he`/`she` and `he/she` | true |
| https://learn.microsoft.com/en-us/style-guide/scannable-content/headings | `Headings - Microsoft Style Guide` | No consecutive headings without prose, >=2 sibling subheadings, parallel structure, no `&`/`+`, use `vs.` | true |
| https://learn.microsoft.com/en-us/style-guide/top-10-tips-style-voice | `Top 10 tips for Microsoft style and voice - Microsoft Style Guide` | Sentence-style capitalization, no trailing `.`/`:` on headings, front-loading key points, pruning excess words, direct voice, Oxford comma, single space after `.`, no spaces around em dash | true |
| https://diataxis.fr/ | `Diátaxis` | Four-quadrant documentation taxonomy (`Tutorials`, `How-to guides`, `Reference`, `Explanation`) | true |
| https://diataxis.fr/tutorials/ | `Tutorials - Diátaxis` | Learning-oriented lessons with concrete small steps, early visible results, no theoretical digressions | true |
| https://diataxis.fr/how-to-guides/ | `How-to guides - Diátaxis` | Task/problem-oriented guidance assuming competence; exclude theory/reference dumps | true |
| https://diataxis.fr/reference/ | `Reference - Diátaxis` | Austere neutral machinery description, standard patterns, usage examples, no instructions/opinions | true |
| https://diataxis.fr/explanation/ | `Explanation - Diátaxis` | Understanding-oriented ("why", design decisions, alternatives); implicit `About...` framing | true |
| https://www.writethedocs.org/guide/writing/style-guides/ | `Style Guides — Write the Docs` | Animal-violence idiom rules (`kill two birds...`, `beat a dead horse`, `skin a cat`) with technical allowlist (`kill`, `canary deployment`, `monkey-patching`) | true |
| https://www.writethedocs.org/guide/docs-as-code/ | `Docs as code — Write the Docs` | Plain-text markup, code review, automated tests, CI merge-blocking for features without docs | true |
| https://vale.sh/ | `Vale: Your style, our editor` | Deterministic offline/CI prose style linter enforcing YAML/regex rules (Microsoft/Google/Red Hat/custom) and paired with AI doc generators (Mintlify, Promptless) | true |
| https://docs.vale.sh/topics/styles | `Styles \| Vale` | Defines Vale's 4-part deterministic lint model (`extends` check, `scope`, `message`+`link`, `action` + `level`: `suggestion`/`warning`/`error`) | true |
| https://docs.vale.sh/checks/substitution.md | `substitution \| Vale` | Documents regex `swap` (`observed: expected`) replacement rules with `ignorecase` and `exceptions` | true |
| https://docs.vale.sh/checks/metric.md | `metric \| Vale` | Documents deterministic threshold checks (`formula`, `condition`) over readability/document metrics | true |
| https://raw.githubusercontent.com/errata-ai/Google/master/Google/Headings.yml | `Google/Headings.yml (errata-ai/Google)` | Enforces sentence-style capitalization on `scope: heading` with proper-noun exceptions | true |
| https://raw.githubusercontent.com/errata-ai/Google/master/Google/Will.yml | `Google/Will.yml (errata-ai/Google)` | Flags `will` as an `existence` warning enforcing present tense | true |
| https://raw.githubusercontent.com/errata-ai/Google/master/Google/We.yml | `Google/We.yml (errata-ai/Google)` | Flags first-person plural (`we`, `we've`, `we're`, `our`, `us`, `let's`) | true |
| https://raw.githubusercontent.com/DavidAnson/markdownlint/main/doc/Rules.md | `markdownlint Rules` | Specifies `MD001` (heading increments), `MD024` (unique headings), `MD025` (single H1), `MD040` (code block language), and `MD043` (required heading allowlist/order) | true |
| https://typedoc.org/ | `TypeDoc` | Converts TypeScript source exports and comments into HTML or JSON (`typedoc --json`) documentation models | true |
| https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices.md | `Prompting best practices - Claude Platform Docs` | Recommends numbered steps, XML boundary tags (`<instructions>`, `<examples>`), 3–5 relevant/diverse examples, positive instructions ("what to do"), and matching prompt formatting to desired output | true |
| https://developers.openai.com/api/docs/guides/prompt-engineering.md | `Prompt engineering \| OpenAI API` | Documents that small (`mini`/`nano`) models benefit from more explicit instructions, Markdown + XML delimiters, message roles, and few-shot examples | true |
| https://developers.openai.com/api/docs/guides/structured-outputs.md | `Structured model outputs \| OpenAI API` | Shows JSON Schema / Zod enforcement guarantees required fields and enums while noting applications must still validate business rules outside schema syntax | true |
| https://developers.openai.com/cookbook/examples/gpt4-1_prompting_guide | `GPT-4.1 Prompting Guide` | Recommends Markdown headings + XML delimiters and demonstrates strict literal adherence to single-sentence unequivocal rules | true |
| https://aistudio.google.com/docs/prompting-strategies | `Prompt design strategies - Gemini API \| Google AI Studio` | Advises placing role/format at the top or System Instruction, placing long context before the task/anchor at the end, specifying length constraints, and using few-shot examples | true |
| https://aistudio.google.com/docs/structured-output | `Structured outputs - Gemini API \| Google AI Studio` | Demonstrates JSON Schema `response_format` enforcement with typed fields and descriptions | true |
| https://platform.claude.com/docs/en/about-claude/pricing | `Pricing - Claude Platform Docs` | Live USD/MTok rates for Claude Haiku 5.5 (`$0.10/$0.50`; `>100K` `$0.50/$2.50`), Sonnet 5.5 (`$2/$10`), Opus 5.5 (`$4/$20`), Fable 5.2 (`$8/$40`), prompt caching hit rates (`$0.01/$0.10/$0.20`), and 50% Batch API discount | true |
| https://aistudio.google.com/docs/pricing | `Gemini Developer API pricing - Gemini API \| Google AI Studio` | Live USD/MTok rates for Gemini 3.1 Flash-Lite (`$0.25/$1.50`), Gemini 3.8 Flash (`$0.75/$3.75` intro through 2026-12-31; `$1.50/$7.50` from 2027-01-01), Gemini 4 Hydrogen (`$1.50/$7.50`), Gemini 4 Argon/Carbon (`$2/$10` intro through 2026-11-30; `$4/$20` from 2026-12-01), caching, and 50% Batch discount | true |
| https://developers.openai.com/api/docs/pricing.md | `Pricing \| OpenAI API` | Live USD/MTok rates for `gpt-6-luna` (`$0.10/$0.50/$0.01` cached), `gpt-6.1-sol` (`$2/$10/$0.10` cached), `gpt-6-astra` (`$10/$50/$1` cached), long-context multipliers, and 50% Batch discount | true |
| https://www.anthropic.com/research/building-effective-agents | `Building effective AI agents \ Anthropic` | Routing pattern (easy queries to smaller/cost-efficient models like Haiku, hard/unusual queries to stronger models), Orchestrator-workers, and Evaluator-optimizer cost/latency tradeoffs | true |
| https://www.anthropic.com/research/multi-agent-research-system | `How we built our multi-agent research system \| Anthropic` | Single-agent loops use ~4× chat tokens and multi-agent orchestrator-worker systems use ~15× chat tokens; Opus lead + Sonnet subagents beat single Opus 4 by 90.2%; token usage explains 80% of variance; coding tasks parallelize less cleanly than research | true |

### 8.2 Read-Only `/root/projects/876-projects/` Files Inspected

*(Zero edits made; `/root/projects/876/apps` and `/root/projects/876/packages` were not inspected.)*

- **Plans, Guidance, Briefs, Reports, & Decisions:**
  - `plans/progressive-documentation-standard/plan.md` (L1–403), `runbook.md`, `guidance/documentation-standard.md` (L1–585), `guidance/agent-text.md` (L1–557), `research/2026-11-14-chatgpt-plan-comparison.md` (L1–52), `briefs/17-proj-first-map-and-clean-up.md` (L1–76), `briefs/11a-adoption-proj.md` (L1–54), `reports/13a-what-is-known-report.md`, `decisions/` (`D01`, `D04`, `D05`–`D34`), `plans/agent-delegation/decisions/D18-orchestrator-writes-agent-text.md`
  - `docs/architecture/agents-docs-contract.md` (L1–445), `docs/projects/fleet/execution-policy.md` (L1–45), `docs/architecture/execution-rules.md` (L1–45)
- **SDK & MCP:**
  - `sdk/src/docs-templates.ts` (L1–1815), `sdk/src/docs-rules.ts` (L1–345), `sdk/src/docs-archetypes.ts` (L1–113), `sdk/src/docs-vocabulary.ts` (L1–139), `sdk/src/docs-readiness.ts` (L1–31), `sdk/src/types/docs.ts` (L1–654), `sdk/src/types/docs-units.ts` (L28–50), `sdk/src/contracts.ts`, `sdk/src/guidance/agent-instructions.ts`
  - `mcp/src/docs-unit-tools.ts`, `mcp/src/docs-tool-text.ts`, `mcp/src/software-tools.ts`, `mcp/src/planning-tools.ts`
- **Web Reader UI (`src/`):**
  - `src/features/docs/docs-page-view.ts` (L1–276), `src/features/docs/docs-units.ts` (L1–350), `src/features/docs/docs-catalog.ts` (L1–244), `src/features/docs/components/{docs-data,docs-fields,docs-trust-line,docs-about-page,docs-reference,docs-set-menu,docs-feature-links,docs-code-panel,docs-why-panel,docs-sources,docs-project-block,docs-set-view,docs-shell,docs-category-settings}.tsx`, `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx` (L1–239)
- **API (`apps/api/src/`):**
  - `apps/api/src/modules/docs/docs.catalog.ts` (L1–836), `docs.unit-publication.repository.ts` (L1–180), `docs.content-contracts.ts` (L1–500), `docs.units.ts`, `docs.units.repository.ts`, `docs.generators.ts`, `docs.known.ts`, `docs.project-config.ts`, `apps/api/src/modules/delivery/delivery.execution-policy.ts`

---

## Section 9 — Unverified and Uncertainty Register

### 9.1 HTTP 403 / 404 Fetch Failures

1. **`https://increment.com/documentation/a-primer-on-documentation-content-strategy/` (HTTP 403 Forbidden):** Direct automated fetch blocked; `https://increment.com/documentation/` (Issue 6 index) loaded HTTP 200, so no claims were extracted from inside the individual article body.
2. **`https://increment.com/documentation/why-its-worth-it-to-invest-in-internal-docs/` (HTTP 403 Forbidden):** Direct automated fetch blocked; individual article body not verified.
3. **`https://openai.com/index/introducing-structured-outputs-in-the-api/` (HTTP 403 Forbidden):** Replaced in verified claims by `https://developers.openai.com/api/docs/guides/structured-outputs.md` (HTTP 200).
4. **`https://openai.com/api/pricing/` (HTTP 403 Forbidden):** Marketing URL blocked to automated fetch; OpenAI rates verified instead via `https://developers.openai.com/api/docs/pricing.md` (HTTP 200).
5. **`https://stripe.dev/blog/how-stripe-builds-interactive-docs-with-markdoc` (HTTP 404 Not Found):** Stale blog slug; live verified post is `https://stripe.dev/blog/markdoc` (HTTP 200).
6. **`https://developers.google.com/style/code` (HTTP 404 Not Found):** Stale guide slug; live verified page is `https://developers.google.com/style/code-samples` (HTTP 200).
7. **`https://docs.stripe.com/invoicing/send-reminders.md` (HTTP 404 Not Found):** Reminder behavior verified instead via `https://docs.stripe.com/invoicing/send-email.md` and `https://docs.stripe.com/invoicing/automatic-collection.md` (both HTTP 200).
8. **`https://docs.stripe.com/invoicing/how-invoicing-works` (HTTP 404 Not Found):** Canonical verified lifecycle page is `https://docs.stripe.com/invoicing/overview.md` (HTTP 200).
9. **`https://docs.stripe.com/payments/payments-lifecycle` (HTTP 404 Not Found):** Canonical verified lifecycle pages are `https://docs.stripe.com/invoicing/overview.md`, `https://docs.stripe.com/billing/subscriptions/overview.md`, and `https://docs.stripe.com/payments/paymentintents/lifecycle.md` (all HTTP 200).

### 9.2 Unverified External & Code-Audit Boundaries

10. **Stripe internal prose style guide:** Stripe does not publish its internal editorial style guide publicly; style rules in Sections 1, 4, 5, and 6 are empirically derived from live `docs.stripe.com` pages, while authoring/validation mechanics in Sections 2, 3, and 7 come from `stripe.dev/blog/markdoc`, `stripe.dev/blog/how-api-changes-flow-into-stripes-developer-products`, and `markdoc.dev/docs/validation`.
11. **Stripe internal-only doc kinds (`module`, `job`, `decision` ADRs, SRE `runbook`):** Stripe does not publish internal code-module descriptions, cron runbooks, or architectural ADRs on `docs.stripe.com`, so 1:1 public equivalents do not exist; this standard isolates them into `For maintainers` (`internals`) or collapsed Tier 2/3 metadata.
12. **Stripe `.md` export differences vs. HTML:** Without `Accept-Language: en-US,en;q=0.9`, `docs.stripe.com/*.md` served German localization from the fetch environment's IP; English content was verified with `Accept-Language: en-US,en;q=0.9`. In `.md` exports, Markdoc `Callout` type/title metadata flattens to blockquotes (`> ...`), and `js/payment_intents/confirm_payment.md` omits the `stripe.confirmPayment(...)` code block body (` ```title ` stub only) rendered on the HTML page (`https://docs.stripe.com/js/payment_intents/confirm_payment`).
13. **HTML shell `<title>` vs. Markdown `# H1` on dynamic Stripe pages:** Fetching raw HTML before client hydration returned `<title>The Stripe Docs logo</title>` on `/invoicing` and empty `<title>` on `/api` (while rendered `<h1>` and `.md` endpoints returned `Invoicing` and `API Reference`). Exact browser tab `<title>` post-hydration for dynamic pages was not verified without a headless browser.
14. **Static vs. live 876 UI rendering:** All 876 reader leaks (`docs-trust-line.tsx`, `docs-data.tsx`, `docs-fields.tsx`, `docs-feature-links.tsx`, `docs.catalog.ts`) were verified directly in `/root/projects/876-projects/` source files and TypeScript definitions; `pnpm dev` was not booted and live rendered PROJ pages were not screenshotted.
15. **Exact `DOCS_PROJECT_TYPES` enum listing:** Confirmed from `docs-templates.ts` and `docs-rules.ts` that `DOCS_PROJECT_TYPES` defines 10 container types (including `library-sdk`, `ui-kit`, `cli`); unprinted enum members were omitted rather than extrapolated.
16. **Scope exclusion on `/root/projects/876` code & hypothetical Section 6.3 example:** `/root/projects/876/apps` and `/root/projects/876/packages` were not inspected per scope constraints. Accordingly, the Section 6.3 876 Invoice reminder example and its hypothetical `apps/api/src/modules/invoices/reminder-scheduler.ts#evaluateDueReminders` trace are **explicitly hypothetical/illustrative**, not verified against frozen repository source.

### 9.3 Modeling Assumptions, Calibrated Thresholds & Unmeasured Empirical Rates

17. **Empirical 876 Phase 11a token & send-back rates (`11a-adoption-proj-report.md`):** `runbook.md` §4 shows Phase 11a (`briefs/11a-adoption-proj.md`, which instructs measuring per-Brief model/duration/usage cost and send-back rates on PROJ) has not yet produced a report in `plans/progressive-documentation-standard/reports/`. Therefore, Section 7's 5-page benchmark token counts (`~4K–22K` uncached input, `3.6K–10.8K` output), cache-hit splits, `1.2×–1.5×` retry factors, and 20% escalation rate are **explicitly modeled estimates**, not measured 876 telemetry.
18. **Calibrated numerical thresholds in `DW-07` and `DW-09`:** Numerical ceilings (`35`–`45` words for `business-rule.rule`, `110` words for `purpose`, `30`–`35` words per sentence) and `DW-09` (`>= 4` words per parameter description) are engineering defaults calibrated to `docs-templates.ts` and style guides; empirical pass/retry rates on specific weak/free models have not yet been benchmarked.
19. **Unmeasured lint false-positive / retry tradeoff:** How strongly Section 3.3's expanded server-side deterministic lints (`DW-01`..`DW-14`) reduce orchestrator send-back rates vs. increasing worker `docs_write` retry turns remains unmeasured until tested on Phase 11a/11b.
20. **Vendor promotional pricing expirations:** Live rates fetched 2026-11-16 include time-bound introductory discounts on `Gemini 3.8 Flash` (`$0.75/$3.75` through 2026-12-31 -> `$1.50/$7.50` starting 2027-01-01) and `Gemini 4 Argon`/`Carbon` (`$2/$10` through 2026-11-30 -> `$4/$20` starting 2026-12-01). Both pre- and post-2027-01-01 `Gemini 3.8 Flash` figures are shown in Section 7.4 (`$0.0310` vs. `$0.0493` Hybrid; `$0.0964` vs. `$0.1360` Option B) to bound this drift.
21. **Harness-dependent prompt caching & context growth:** Effective cost ratios in Section 7 depend on whether the coding harness preserves prompt-cache prefixes across `docs_check` -> file reads -> `docs_write` (5-minute cache TTL on Anthropic; implicit caching on Gemini 4 Hydrogen) and whether an orchestrator session crosses long-context pricing thresholds (`>100K` on Haiku 5.5, `>272K` on OpenAI `gpt-6-*`).
