# D. Orchestrator findings: Stripe's documentation and why PROJ's Docs do not read like it

Issue PROJ-238 · 2026-11-16 · Research only. No documentation was rewritten and no code was changed.

This is the orchestrator's own research. Reports A, B and C come from three agy swarms (agy, agy2 and agy3), and `E-comparison.md` compares all four.

Evidence was taken from Stripe's live HTML (sidebar markup) and its Markdown pages (`docs.stripe.com/<page>.md`) on 2026-11-16, from the owner's four screenshots of PROJ's Docs, and from the 876-projects code on branch `feature/releases-and-shared-rules`. Live PROJ pages were not read through the API, because the permission check refused it. The screenshots stand in for them.

---

## 1. How Stripe's documentation is built (verified)

### 1.1 Top navigation and products

The top bar of docs.stripe.com is: Get started · Payments · Revenue · Risk · Data · Money management · Stablecoins · Embedded finance · Developer resources · More. These are business areas, never code areas. Each opens product sidebars, for example Revenue → Billing, Invoicing, Tax.

### 1.2 A product sidebar: Invoicing (verbatim, https://docs.stripe.com/invoicing)

```
How Invoicing works
API quickstart
Integrate with the API
Invoicing without code
INVOICE LIFECYCLE
  Preview invoices
  Edit finalized invoices
  Schedule invoice finalization
  Status transitions and finalization
  Send customer emails
  Generate credit notes
  Test your invoicing integration
INVOICE CUSTOMERS
  Customers · Customer invoice balance · Customer credit balance · Customer tax IDs
INVOICE PAYMENTS
  Hosted invoice page · Create invoice payment plans · Accept partial payments
  Payment application · Payment methods for invoices · Automated collections
INVOICE CUSTOMIZATION
  Customize invoices · Invoice rendering templates · Group invoice line items · Summarize line items
GLOBAL INVOICING
  Best practices · E-invoicing · Multi-currency customers
OTHER INVOICING FEATURES
  Products and prices · Manage bulk invoice line items · Taxes
```

This is almost exactly 876 Invoice's next roadmap: emails, reminders, PDFs, customization and branding.

### 1.3 A second product sidebar: Subscriptions (https://docs.stripe.com/billing/subscriptions/overview)

```
How subscriptions work
GET STARTED   Quickstart · Design an integration · Build an integration · Embed a pricing table · …
MANAGE SUBSCRIPTIONS   Set billing cycles · Configure trial offers · Apply coupons · Modify subscriptions
                       · Cancel subscriptions · Pause subscriptions · Bill customers in advance · …
INVOICE AND COLLECT PAYMENTS   Subscription invoices · Configure collection methods · Pause payment collection · …
CALCULATE AND COLLECT TAXES    Collect taxes on subscriptions · Customer tax IDs · …
SALES-LED BILLING              Contracts · Subscription schedules · Backdate subscriptions
```

The Webhooks sidebar follows the same pattern: How events work · Set up events · Send events directly to your application · Manage webhook endpoints · Webhook versioning · Migrate to thin events.

### 1.4 Patterns in Stripe's sidebar language (derived from 1.2 and 1.3)

1. **The first item is "How <product> works"**, a concept page. It is never a list of files.
2. **Group headings are jobs or stages in the product's domain**: "Invoice lifecycle", "Invoice payments", "Manage subscriptions". They are never layers ("API", "Internal") and never code folders.
3. **Guide items start with a verb, in sentence case**: "Send customer emails", "Accept partial payments", "Cancel subscriptions", "Configure trial offers".
4. **Concept items are plain nouns**: "Customers", "Hosted invoice page", "Taxes", "Best practices".
5. **No technical words in labels.** No HTTP verbs, paths, file names, "endpoint", "router", "controller", "handler" or "evaluator".
6. **Labels are short**, two to five words and almost always under 40 characters, so they never wrap twice.
7. **Groups are small**, three to eight items each.
8. **Testing has its own item**: "Test your invoicing integration".
9. **No-code and code are both first-class**: "Invoicing without code" sits next to "Integrate with the API".

### 1.5 The API reference sidebar (verbatim, https://docs.stripe.com/api)

Basics first: `Introduction · Authentication · Errors · Expanding Responses · Idempotent requests · Metadata · Pagination · Request IDs · Connected Accounts · Versioning · Enums`

Then categories with resources, for example:

```
Core Resources   Balance · Charges · Customers · Disputes · Events · Files · Payment Intents · Refunds · …
Payment Methods  Payment Methods · Bank Accounts · Cards · …
Products         Products · Prices · Coupons · Tax Rates · …
Billing          Credit Notes · Invoices · Invoice Items · Invoice Line Items · Quotes · Subscriptions · …
Connect          Accounts · Account Links · Transfers · …
```

Under one resource (https://docs.stripe.com/api/invoices), verbatim:

```
Invoices
  The Invoice object
  Create a preview invoice
  Create an invoice
  Update an invoice
  Retrieve an invoice
  List all invoices
  Delete a draft invoice
  Attach a payment to an Invoice
  Finalize an invoice
  Mark an invoice as uncollectible
  Pay an invoice
  Search invoices
  Send an invoice for manual payment
  Void an invoice
```

Rules that follow from this:

- **Categories** are business groupings ("Billing"). **Resources** are plural nouns in Title Case ("Invoices").
- The **object** entry comes first: "The Invoice object".
- An **operation** is labelled "Verb + article + singular noun": "Create an invoice", "Retrieve an invoice", "List all invoices", "Delete a draft invoice". A business action uses its own verb: "Finalize", "Void", "Pay", "Mark … as uncollectible".
- **The sidebar shows no HTTP method and no path.** `POST /v1/invoices` appears only on the page beside the operation title, and in the code panel.
- A resource page starts with a plain explanation of the resource, then "Related guide: Send invoices to customers".
- Every reference page offers "Copy for LLM" and "View as Markdown". Stripe also publishes `llms.txt` and a `.md` version of every page.

### 1.6 The object page (https://docs.stripe.com/api/invoices/object)

- Left column: attributes, each with **name, type and flags** (nullable, expandable), then one to three sentences in plain English.
- **Enums list every value with its own one-line meaning.** Example: `collection_method`: `charge_automatically`, "Attempt payment using the default source attached to the customer"; `send_invoice`, "Email payment instructions to the customer."
- Descriptions explain behaviour and rules, not implementation. Example: "Until the invoice is finalized, this field will equal `customer.email`. Once the invoice is finalized, this field will no longer be updated."
- Right column: a full JSON example of the object.
- Business rules live inside attribute descriptions. `attempted`: "An invoice is not attempted until 1 hour after the `invoice.created` webhook".

### 1.7 The SDK reference: Stripe.js (https://docs.stripe.com/js)

Its sidebar labels are **sentences that describe the action, not code names**:

```
Setting up        Introduction · Including Stripe.js · Initializing Stripe.js
The Elements object   Create an Elements object · Update an Elements object · Submit an Elements object
Payment Element   Create a Payment Element · Get a Payment Element · Update a Payment Element · Collapse a Payment Element
Element methods   Blur an Element · Clear an Element's values · Destroy an Element · Mount an Element
Checkout actions  Apply a promotion code · Update the customer's email address · Confirm the session
Payment Intents   Confirm a card payment · Confirm a PayPal payment · …
React Stripe.js   CheckoutElementsProvider · useCheckoutElements · PaymentElement   ← only here are code names labels
```

The SDK list (https://docs.stripe.com/sdks) is grouped by platform: Server-side SDKs · Web · Mobile · Terminal · Community. It sits apart from the HTTP API reference.

### 1.8 The concept and lifecycle page: "How Invoicing works" (https://docs.stripe.com/invoicing/overview)

The skeleton is the model for 876's business-logic pages:

1. Title "How Invoicing works", with the lede "Learn about the stages of an invoice's lifecycle."
2. Two short paragraphs on what an invoice is and the two ways to use it (Dashboard and API).
3. **Invoice lifecycle**: a numbered list of states in order, in plain words.
4. **Invoice statuses**: a table with the columns *Status · Description · Possible actions*.
5. One section per status. Each has a **Dashboard / API tab pair**: click steps for people, a request for developers, and the event emitted (`invoice.voided`).
6. A **worked example** in plain words: "you provide services worth 1,000 USD … the customer files for bankruptcy … mark the invoice uncollectible."
7. A **legal or compliance callout**: "Check local regulations…".
8. **See also** links.

### 1.9 The guide page: "Send customer emails" (https://docs.stripe.com/invoicing/send-email)

Title → one-line lede → a paragraph on what it does → a compliance callout → **"Customer emails": a bulleted list of every email and when it is sent** → configuration steps (Dashboard path in bold, then the API) → an events callout → "Additional email recipients" → "Disable Stripe invoice emails and send your own" → "Email PDF attachments" → "Email logs" (kept for 60 days) → See also.

Terms are defined inline: a hover glossary turns "*invoices*" into "Invoices are statements of amounts owed by a customer…". Readers never need to leave the page to learn a word.

### 1.10 Authoring format

Stripe writes its docs in **Markdoc**, a format it built and released as open source (https://markdoc.dev/docs/overview: "designed internally at Stripe to meet the needs of our user-facing product documentation"). Markdoc is Markdown plus validated tags such as callouts and tabs. It "does not allow mixing arbitrary code and content." This bears directly on the MDX question in §5.1.

---

## 2. Review of PROJ's Docs as they are today (from the owner's screenshots; nothing rewritten)

| # | What the reader sees | Stripe does | Cause in 876 |
| - | -------------------- | ----------- | ------------ |
| R1 | **Two breadcrumbs**: the app's "Projects › Projects Community" and the docs trail "Docs ▸ Projects Community ▸ API reference" | One trail | `docs-set-view.tsx` renders `DocsBreadcrumb` inside a project page that already has the app breadcrumb |
| R2 | The **project description under the title**: "Standalone, open-source 876 Projects: restructure into one app … Plan: docs/architecture/standalone-plan.md in 876-workspace/876-projects." | A one-line product lede written for readers | `docs-set-view.tsx:39` falls back to `catalog.project.description`, a work-tracking note, when the product has no summary |
| R3 | **Product tabs stay on screen** (Overview, Guides, Knowledge base, API reference, SDK reference, CLI reference, For maintainers) after opening the API reference | The API reference is its own full-width, three-pane layout: sidebar · content · code | `DocsProductTabs` is rendered for every set, including reference sets |
| R4 | Sidebar groups in **CAPS derived from URL segments**: API · AUTH · INTERNAL · MCP · ORGANIZATIONS | Business categories, then plural resources ("Billing › Invoices") | `apiResourceFromPath()` title-cases the first path segment, and the menu styles group titles as uppercase |
| R5 | Items **repeat the verb** ("GET" badge + "GET /api/delivery/fleet") or are **file descriptions**: "Sign-in methods and OIDC sign-in endpoints", "Delivery HTTP Router and Controller", "POST extension job and extension router mounts", "MCP TOOLS/CALL (JSON-RPC TOOL HANDLER)", "GET guidance version" | "Create an invoice"; no verbs or paths in the sidebar | (a) the menu shows `page.title` verbatim and puts the method badge before it (`docs-set-menu.tsx`). (b) Agents wrote **one page per router or file**, not one per operation. (c) No title rule exists and nothing lints titles |
| R6 | **Internal routes listed as API**: Next.js BFF routes (`/api/delivery/fleet`), extension router mounts, the MCP JSON-RPC handler | Only the public contract callers use | No rule says what belongs in an API reference. Any `endpoint` page lands there. D28 says the Projects API reference is *generated from the integration OpenAPI*, but older written pages take its place and the "Basics" group is missing |
| R7 | **Code in reader prose**: `z.strictObject({ machine: z.string().min(1).optional() })`, `request.signal`, `projects.delivery.fleet.retrieve(auth.orgId, …)`, "requireApiAccess in src/lib/auth/api-permission.ts", `AGENTS_FLAG` | A parameter list (name · type · optional · one sentence), "Returns", errors | Template field descriptions ask for implementation ("validation rules", "path#symbol", "Every path#symbol that applies the rule"), the reader prints prose fields verbatim, and no lint rejects code or paths in reader text |
| R8 | **Permissions as raw keys**: `module:delivery`, `permission:delivery.view`, `feature:projects-agents` | "Requires a secret key with write access to Invoices" | `permissions` is a list of internal keys with no reader wording |
| R9 | **Trust and approval text on the page**: "Not yet checked against the code", and readiness and approval states | Nothing of the kind | `DocsTrustLine` (D15) renders for every reader. The owner wants it in Maintain only |
| R10 | **Code panel**: `curl -i 'http://localhost:3000/api/…'`, no response, a horizontal scrollbar | Real base URL, request **and** response, language switcher, wrapped or scrollable code | The example comes from the page's own field with a localhost origin, and no response example is required |
| R11 | **Set landing page**: "API reference / Api / GET /api/delivery/fleet / Next.js BFF endpoint returning…" | An Introduction (what the API is, base URL, client libraries, auth) | The Basics group was never generated for PROJ, so the landing page lists raw entries |
| R12 | **Hub cards**: "API reference · Projects Community, 27 pages" | A card says what is inside in one line | Page counts are maintainer data. The product name is repeated on every card |
| R13 | **Knowledge base headings** such as "Rule observed in code", "Where it is enforced", "Open questions" and file lists (example: "Execution rule evaluator") | "How invoicing works": lifecycle, status table, worked example, See also | The `business-rule` template's sections and field homes (`sdk/src/docs-templates.ts`: `enforcedAt → 'Where it is enforced'`) put maintainer content in reader view. The title is the code component's name |
| R14 | Sidebar labels **wrap to four lines** and the sidebar has a **horizontal scrollbar** | Labels fit on one line | Long titles (R5) and no label length limit |

**Summary.** The structure decided on 2026-11-14 (D27 and D28) is right and does not need redoing. What fails is (1) **content naming and granularity**: pages follow code files, not reader tasks. (2) **No inclusion rule** for what counts as API. (3) **Generated reference was not adopted** for PROJ. (4) **Maintainer data shows in the reader**. (5) **Instructions describe fields, not finished pages**, so each model invents its own titles and prose, and nothing checks the result.

---

## 3. Proposed standard: what future runs must produce

No existing page is rewritten under this standard now. It governs future writes, and the server checks it.

### 3.1 Information architecture per product (maps onto D27's doc sets)

| Stripe | 876 doc set (D27 key) | Contents |
| ------ | --------------------- | -------- |
| "How X works" first item | Overview | `How <product> works`, the lifecycle, the main objects in plain words |
| Quickstart | Get started | One end-to-end task in under 10 steps |
| Grouped guides | Guides | Grouped by **job or stage** (Product Area), e.g. Invoice lifecycle · Invoice customers · Invoice payments · Invoice customization · Emails and reminders |
| Concept pages | Knowledge base | Concepts, rules and permissions in "How X works" shape (3.4) |
| API reference | API reference | Generated from the contract: Basics, then categories › resources › object › operations |
| SDK reference | SDK reference | Generated (TypeDoc) and labelled in sentences ("Create an invoice") |
| CLI and MCP | CLI reference, MCP tools | Generated from the command and tool registries |
| Events list | **Events** (new reference group) | Every event or webhook: when it fires and its payload |
| Customer emails list | **Emails and messages** (new reference page kind) | Every email, SMS and reminder: trigger, recipient, template, can it be turned off, attachments |
| Settings pages | Configuration | Every setting: default, effect, who can change it |
| — | For maintainers | Files, modules, routers, BFF routes, enforcement points, open questions |
| Changelog | Changelog | Generated |

### 3.2 Title and sidebar rules (install verbatim as guidance; check on `docs_write`)

1. Guides start with an imperative verb, in sentence case: "Send invoice reminders", "Connect your Google account", "Add your logo to invoices".
2. A concept or lifecycle page is titled "How <thing> works": "How invoice reminders work", "How email delivery works".
3. API: the resource is a plural noun ("Invoices"). The object page is "The <Singular> object". An operation is "<Verb> a/an <singular>": "Create an invoice", "List all invoices", "Retrieve an invoice", "Update an invoice", "Delete a draft invoice". A business action uses its own verb ("Send an invoice", "Void an invoice").
4. SDK: "<Verb> <object phrase>", as on Stripe.js: "Create a client", "Update the customer's email address". The code name appears on the page, never in the label, except for React components and hooks.
5. A title never contains an HTTP verb, a path, a file name, a code identifier, an all-caps word, or the words endpoint, route, router, controller, handler, service, evaluator, BFF, module or helper. Those belong on the page body or in For maintainers.
6. A title is at most 6 words and 45 characters. A group heading is at most 4 words.
7. A group heading names a job or stage of the product ("Invoice payments"), never a layer ("API", "Internal", "Auth").
8. One operation per reference entry. A page that covers several operations is split.
9. Rewrites of PROJ examples, to show the rules (not applied now):

| Today | Following the rules |
| ----- | ------------------- |
| GET /api/delivery/fleet | Not API reference: a web app internal → For maintainers. If made public: Fleet › "Retrieve fleet status" |
| Sign-in methods and OIDC sign-in endpoints | Sign-in › "List sign-in methods", "Start an OIDC sign-in", "Complete an OIDC sign-in" |
| Delivery HTTP Router and Controller | For maintainers → "Delivery routes" |
| POST extension job and extension router mounts | For maintainers |
| MCP tools/call (JSON-RPC tool handler) | MCP tools reference (generated), one entry per tool |
| GET guidance version | Guidance › "Retrieve the guidance version" |
| Execution rule evaluator | Knowledge base › "How execution rules are checked" |

### 3.3 Page anatomies (fixed headings that any model fills in)

- **Guide**: Title (rule 1) · one-sentence lede · "Before you begin" (only when there are prerequisites) · numbered steps, each with "In 876 <App>" and "With the API" tabs where both exist · "What happens next" · "When something goes wrong" · See also.
- **How it works**: Title (rule 2) · lede · what it is (two short paragraphs) · lifecycle as a numbered list · status table (Status · What it means · What you can do) · one section per state · worked example with real numbers · callouts · See also.
- **API resource**: plain explanation · "Related guide" · object · operations.
- **API object**: attributes as name · type · flags · plain sentence. Every enum value has its own one-line meaning. Right column: full JSON example.
- **API operation**: "<Verb> a <noun>" · one plain sentence on what it does and when · Parameters (name · type · required or optional · one sentence, child parameters nested) · Returns · Errors this call can return · right column: request in curl and the SDK, plus the response.
- **Event**: when it fires (one sentence) · what triggers it · payload (link to the object) · what you would do with it.
- **Email or message**: name · when it is sent · who receives it · channel · can it be turned off and where · attachments · template variables · example preview.
- **Integration (connect a third party)**: what connecting allows · how to connect (steps) · permissions requested and why · what we store and for how long · how to disconnect · what happens when the connection breaks · limits.
- **Business rule**: see 3.4.

### 3.4 Business logic

The rule is in sentences first, then its cases. Paths and implementation go to For maintainers.

```
## <What the rule does, in one sentence>
When it applies:       <the trigger in plain words>
What happens:          <numbered steps, or a table: Case · Result>
Example:               <one worked example with real values, e.g. an invoice for JMD 25,000 due 1 March>
Exceptions:            <boundaries: zero amounts, past dates, time zones, currency>
What the customer sees:<emails, screens, statuses>
Can it be changed:     <the setting, default and who can change it>
Related:               <guides, objects, events>
```

The current `business-rule` fields (`formula`, `edgeCases`, `triggers`) map onto this. `enforcedAt` and `openQuestions` move to a maintainer-only block.

### 3.5 What the reader must stop showing (reader changes, no content changes)

- One breadcrumb only (R1). No project description (R2). Use the product summary, or nothing.
- Reference sets open in their own three-pane layout without product tabs, with a "Back to <product>" link and a reference switcher (R3).
- No trust line, readiness or approval text for readers. It moves to Maintain and the maintainer view (R9).
- The sidebar shows the computed operation label ("Create an invoice") when the API knows the operation, and the page title otherwise. No method badge in the sidebar. No caps group titles. No horizontal scroll (R4, R5, R14).
- Hub cards show a one-line description, not page counts (R12).
- Permissions show readable sentences and keys appear only for maintainers (R8). Code panels require a response example and use the configured public base URL, not localhost (R10).

### 3.6 Checks on `docs_write` (so weaker models cannot get it wrong)

Each one is mechanical and can be a warning or an error by depth:

- Title rules 1–6 (regexes for verbs and paths, a banned word list, a length limit). The first word of a guide title must be on a verb list.
- No file paths (`/src/`, `.ts`, `#symbol`), no `z.` schema code and no call expressions in reader fields. These fields are allowed only in maintainer fields.
- The lede is at most two sentences, and the first sentence says what it does, not how.
- Every parameter has a type and a sentence of at least 4 words. Every enum value has a meaning.
- An operation page has exactly one method and path, a response example, and an error list.
- An `endpoint` whose path is a web app route (`/api/…` under the Next.js app) or marked internal is placed in For maintainers, not API reference.
- Reader prose does not contain "observed in code", "TODO", "unknown", "N/A" or "See fields". D34 already flags change notes and placeholders.

Each failure comes back with a corrected example in the tool result, so a small model learns from the error.

---

## 4. Who writes, and what it costs

| Option | Tokens | Quality risk | Verdict |
| ------ | ------ | ------------ | ------- |
| Generated reference (OpenAPI, TypeDoc, schemas, tool and command registries) | ~0 agent tokens | Low: always matches the code | **Always.** Agents only add a one-line purpose and an example |
| Worker writes pages for its own change, orchestrator reviews | Low: the worker already has the code in context | Medium, and the lints in §3.6 make it low | **Default** |
| Orchestrator writes every page | High: it re-reads the code | Low | Only for critical areas (below) |
| Cheap model drafts, strong model reviews | Medium | Low–medium | For filling coverage gaps in bulk (`docs_gaps` runs) |

Recommended default:

1. **Plan time (orchestrator, strongest model).** The plan's Documentation section lists each page that will be added or changed, with its **exact title, doc set and group**. This is the cheap, high-value decision: naming and placement are where weak models go wrong.
2. **Worker.** It fills those pages from the anatomies in §3.3 while the code is fresh. The server lints on write.
3. **Orchestrator review.** It reads the page list and spot-checks against the lints. It rewrites only failures.
4. **Critical areas** (authentication, secrets and WorkOS Vault, money, sending email or SMS to customers, PDF generation): the orchestrator, or a strong model, writes the "How it works" and business-rule pages itself.

---

## 5. Answers to the owner's questions

### 5.1 Should we switch to MDX?

**No.** Keep structured pages, and add a small, Markdoc-like set of validated blocks (callout, tabs, steps, code group, parameter list).

- MDX compiles content to JavaScript. Rendering agent-written MDX in a multi-tenant SaaS means running untrusted code, or sandboxing it.
- Stripe built Markdoc precisely so content cannot run code and can be validated.
- 876 already stores structured fields, and those fields are what make lints and generated reference possible.
- MDX would move the problem without solving it: the failures in §2 are naming, granularity and instructions, not file format.
- Cost: a migration of the writer, reader, storage and every template, measured in weeks. Validated blocks in the existing Markdown sections are a phase, not a rewrite.

### 5.2 Should a full-stack app have two doc sets (front end and API)?

**Yes, the way Stripe pairs "Invoicing without code" with "Integrate with the API".** For a Next.js app such as 876 Invoice:

- **The app (product docs):** Overview ("How 876 Invoice works"), Get started, Guides with "In 876 Invoice" steps, Knowledge base, Emails and messages, Configuration.
- **The API it exposes** (if callers outside the app use it): API reference generated from its contract.
- **BFF routes** (Next.js routes only the app's own pages call) are not an API reference. They go in For maintainers.
- Screens are documented as `ui-surface` pages inside Guides and Knowledge base, never as a separate "frontend reference".

### 5.3 When is a new Project created? Where do Invoice email templates go?

The rule already exists (releases plan D10, 2026-11-15): **"every service, product and shared library that ships on its own gets a Project. An SDK lives in the Project of the thing it is a client of."** That is why ACCT, ENT, UI, PERS, WID, STOR, COMM, CRM, TIME, WORK, DOC, BILL and CORE were created. Each ships separately and has its own releases. It also gives Stripe-like docs: one product per API.

Docs placement follows D30: **a page lives in the Project of the code it describes.**

- Invoice email templates, reminders, PDF attachments and branding are **876 Invoice (INV)** features. They go in INV › Guides › "Emails and reminders" and "Invoice customization", and in INV › Emails and messages.
- The sending itself (delivery, bounces, SMS providers, retries) is **876 Communications (COMM)**: "How email delivery works", the Communications API reference.
- PDF rendering is **876 Documents (DOC)**. Logo upload is **876 Storage (STOR)** and **876 Personalization (PERS)**.
- INV pages link to them as related pages and never copy them.
- **A new Project is not created for a feature.** Only for something that deploys or publishes on its own.

### 5.4 How should business logic be documented?

Use the "How it works" anatomy (§1.8, §3.3) and the business-rule shape (§3.4): sentences first, then a status table, a worked example with real values, exceptions, what the customer sees, and the setting that changes it. Implementation goes to For maintainers.

### 5.5 What else is missing (beyond Stripe)

1. **Emails and messages catalogue** per product. Stripe's "Customer emails" list is the model, and Invoice is about to send email, SMS and reminders.
2. **"When something goes wrong" sections** on every integration and guide: a disconnected Google account, a bounced email, a failed SMS, PDF generation timing out, a rate limit. This is where the owner said the real risk is.
3. **Events reference**: what fires when, for reminders and webhooks.
4. **Test your integration** pages (Stripe has one per product): how to try it without emailing real customers.
5. **Security and data pages** for authentication and WorkOS Vault: what is stored, where, who can read it, rotation.
6. **Inline glossary**: hover definitions of 876 terms (Run, Brief, Execution, Organization, Workspace).
7. **Settings reference**: every setting, its default, its effect, and who can change it.
8. **Related links both ways**: reference → guide ("Related guide: …") and guide → reference.
9. **Agent-readable docs**: `llms.txt` and `.md` per page. "Copy as Markdown" exists; publish an index too.
10. **Docs plan before code**: titles and placement chosen in the plan (§4).

---

## 6. Scope of the follow-up plan (structure and instructions only, no documentation rewrite)

1. Reader: one breadcrumb, no project description, a dedicated three-pane reference layout without product tabs, no trust or approval text for readers, computed operation labels in the menu, no method badges or caps, cards without page counts.
2. Catalog: an inclusion rule for API reference (public contract only; web app routes and internal mounts go to For maintainers); category › resource grouping; Basics group required.
3. Generated reference adopted for PROJ: run the integration OpenAPI, TypeDoc and MCP tool collectors. Existing written endpoint pages for internal routes are moved, not rewritten (D35 keeps their identity).
4. Templates: reader sections renamed to Stripe anatomies; `enforcedAt`, `openQuestions`, `source` and file lists become maintainer-only; new page kinds: `message` (email or SMS), and failure sections on `integration` and `how-to`.
5. Guidance: the title and sidebar rules (§3.2), the anatomies (§3.3) and the business-rule shape (§3.4), installed verbatim, each with one good and one bad example.
6. `docs_write` lints (§3.6), returning corrected examples.
7. Process: the plan's Documentation section names pages, titles and placement. Critical-area pages are written by the orchestrator.
8. A review checklist for maintainers: the §2 table as a repeatable audit, run on CLOUD, INV and CONS before the Invoice email work starts.
