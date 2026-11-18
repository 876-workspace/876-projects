# Ecosystem Docs Engine Specification (Stripe Page Formulas, Markdoc Tag Set & Reader Architecture)

**Status:** Phase 0a Research Spec · **Issue:** PROJ-250 · **Decisions:** D03, D04, D05

This specification gives Phase 4–6 builders everything required to implement the Markdoc-backed, four-layer, Stripe-style documentation engine inside `876-projects` without further research. All Stripe observations are cited to the inspected URL; behavioral details inferred from SSR HTML, embedded state, or CSS/DOM markers rather than live browser execution are marked **[inferred]**.

---

## 1. Existing Baseline & Four-Layer Architecture (D04)

Today `876-projects` already has:

- **Catalog & placement** (`apps/api/src/modules/docs/docs.catalog.ts`, `docs.catalog-labels.ts`, `sdk/src/docs-templates.ts`): 12 `DOCS_SET_KEYS`, 28 `DOCS_UNIT_KINDS`, 9 `DOC_GENERATOR_NAMES`, 3 field tiers (`reader`, `detail`, `maintainer`), computed Stripe-style operation labels (`Create a customer`, `List all customers`), and Product Area category grouping.
- **Reader shell** (`src/features/docs/components/docs-shell.tsx`, `docs-data.tsx`, `docs-reference.tsx`, `docs-code-panel.tsx`, `docs-fields.tsx`, `docs-tiers.ts`, `docs-page-view.ts`): 3-column grid for `reference` sets (`260–300px` menu / `1fr` article / `360–480px` sticky aside) and 2-column + TOC grid for guides (`248px` / `minmax(0,76ch)` / `208px`), collapsed `DocsHowItsBuilt`, collapsed `DocsAboutPage`, Markdown export (`docs-markdown.ts`, `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts`), and 13 exhibit/block renderers (`src/features/exhibits/registry.ts`).
- **Write-time lint** (`apps/api/src/modules/docs/docs.content-contracts.ts`): `lintDocsUnit` checks `DW-01`..`DW-14` over plain Markdown sections and JSON `fields` blocks.

Under **D04**, the reader organizes every project into **four documentation layers**, mapped onto `DOCS_SET_KEYS`:

| Layer          | Purpose & Audience                                                       | Doc Sets (`DOCS_SET_KEYS`)                                        | Unit Kinds / Generators                                                                                                                                                      | Visible in "Using it"?                                                             |
| -------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Guides**     | Task walkthroughs, onboarding, product capabilities, concepts            | `overview`, `get-started`, `guides`, `knowledge-base`             | `overview`, `quickstart`, `how-to`, `feature`, `concept`, `ui-surface`, `message` (usage)                                                                                    | Yes                                                                                |
| **Reference**  | Public & consumer contracts (generated structure + authored narrative)   | `api-reference`, `sdk-reference`, `cli-reference`, `mcp-tools`    | `endpoint` (`public`), `sdk-resource`, `sdk-method`, `component` (`ui-kit`), `event`, `data-model` (public), `error` (`error-catalog`), `cli-command`, `mcp-tool-registry`   | Yes                                                                                |
| **Internals**  | How the system is built (D04: reuses reference formulas; D11 risk rules) | `internals`                                                       | Internal `data-model` (entity), internal `symbol` / `endpoint` (`internal` fn), `module`, `workflow` (lifecycle), `business-rule`, `permissions`, `decision`, `architecture` | Hidden in nav unless **How it's built** is active; linked from `Under the hood`    |
| **Operations** | Running, configuring, monitoring, and recovering services                | `operations` _(new set)_, `configuration`, `metrics`, `changelog` | `runbook`, `job`, `integration` (ops), `config`, `metric`, `analytics-report`, `job-registry`                                                                                | Visible in nav (or **Operations** group); ops details expand in **How it's built** |

_Gating rule (D04):_ The header/sidebar **"Using it / How it's built"** switch toggles whether `Internals` navigation and expanded `{% under-the-hood %}` / `{% source %}` / `{% decision %}` blocks render inline. Reference pages still end with a collapsed/link-only `{% under-the-hood %}` summary in "Using it" mode; Internals pages always render a `{% used-by %}` block listing upstream Reference/Guide consumers.

---

## 2. Empirical Stripe Observations (Cited by URL)

| Surface                             | URL Verified                                                                                              | Columns & Layout                                                                                                                  | Ordered Sections                                                                                                                                                                                                                                                                         | Collapsible & Interactive Mechanics                                                                                                                                                                                                                                                                           | Navigation & URL Rules                                                                                                                                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **API Reference Overview & Basics** | `https://docs.stripe.com/api` (`.md`), `/api/errors`, `/api/pagination`, `/api/expanding_objects`         | 3 columns: fixed left sidebar, centre prose/tables, right sticky code (`ApiSection-Aside`)                                        | Intro (`api-section-intro`) -> Auth (`api-section-authentication`) -> Errors (HTTP status table, Error types table, Error object attributes) -> Expanding -> Idempotency -> Pagination (`limit`, `starting_after`, `ending_before`, List response format)                                | `More attributes` + `Expand all` (`data-testid="toggle-all"`) on Error object; `Show child attributes` (`data-testid="subfields-btn"`) on nested objects                                                                                                                                                      | Left nav groups: `About the API`, `Core Resources`, `Payment Methods`, `Products`, `Billing`, `Connect`, etc. Each section has canonical URL (`/api/errors`) + `.md` twin (`/api/errors.md`).                           |
| **API Resource & Object**           | `https://docs.stripe.com/api/customers`, `/api/customers/object.md`                                       | 3 columns: left sidebar, left-center `ApiSection-MainContent`, right `AsideContentStack` (`THE CUSTOMER OBJECT` JSON card)        | 1. Resource overview (`Customers v1`, intro + endpoint list + emitted events) -> 2. `The Customer object v1` -> `Attributes` (`id` first, then alphabetical primary fields) -> `More attributes`                                                                                         | `More attributes` folds `lessCommon` fields (`object`, `balance`, `created`, `currency`, `default_source`, `delinquent`, `tax_exempt`, `test_clock`); `Show child attributes` expands nested `address`, `shipping`, `invoice_settings`, `tax`; enum values render inline under field description              | `/api/customers` SSR-renders 3 sections: `api-section-customers`, `api-section-customer_object`, `api-section-create_customer` (`data-type="multi-page-reference"`). Subsequent ops stream in on scroll **[inferred]**. |
| **API Method (CRUD)**               | `https://docs.stripe.com/api/customers/create.md`, `/retrieve.md`, `/update.md`, `/delete.md`, `/list.md` | 3 columns: center `ApiSection-MainContent` + right `AsideContentStack` (`ApirefCodegenSnippet` + `ApiCodeResponse`)               | Header (`<Verb> a customer v1`, `POST /v1/customers`, action bar) -> 1-sentence intro -> `Parameters` (mandatory/primary first, then `More parameters`) -> `Returns` (prose + error note; v2 adds `Response attributes` + `Error Codes`)                                                 | `More parameters` + `Expand all`; `Show child parameters` on nested objects; right-pane 9-language code tabs (`curl`, `CLI`, `Ruby`, `Python`, `PHP`, `Java`, `Node.js`, `Go`, `.NET`) + `StripeClient` vs Legacy toggle                                                                                      | `/api/customers/retrieve` SSR-renders `[retrieve_customer, list_customers, delete_customer]`; `/update` renders `[update_customer, retrieve_customer, list_customers]`. Canonical URLs work standalone and as `.md`.    |
| **Stripe.js & Elements Reference**  | `https://docs.stripe.com/js`, `/js.md`, `/js/elements_object/create.md`, `/payments/elements.md`          | 2-column continuous reference inside `/js` (`method` sections + code snippets) and Elements overview guide (`/payments/elements`) | `/js`: `Setting up` (Include, Initialize) -> `The Elements object` (`create`, `create_without_intent`, `update`, `on_update_end`, `submit`) -> `The Element` (`Payment Element`, `Express Checkout Element`, etc. with `create`, `get`, `update`, `mount`, `destroy`, `on`)              | Nested `options` expand recursively (e.g. `options.appearance`, `options.developerTools.assistant.enabled`); `/js` embeds full `window.INITIAL_STATE.apiSections` tree (~2.2 MB HTML) and swaps active section/hash                                                                                           | Sidebar groups: `Setting up`, `The Elements object`, `The Element` (with nested component subsections). Each section has both `#anchor` and canonical `/js/...` path (`baseUrl: '/js'`).                                |
| **Multi-variant Guide**             | `https://docs.stripe.com/payments/accept-a-payment?payment-ui=elements&api-integration=checkout` (`.md`)  | 2 columns on multi-variant SSR (`nav` + `Content-article`), or 3 columns with right `On this page` TOC on single-variant guides   | Breadcrumbs -> H1 + subtitle -> Top `Note` callout ("Not a developer?") -> `AdvancedPageSelector` -> Variant H1 + lede -> `ComplexityCallout` -> Install `CodeTabGroup` -> Numbered collapsible steps (`[Server-side]`/`[Client-side]` badges) -> Collapsed optional steps -> `See also` | `Section--numbered` has `aria-expanded="true"` on required steps (8 visible) and `aria-expanded="false"` on optional steps (20 collapsed); `CodeTabGroup` (7 server languages), `TabGroup` (`Cards` / `Wallets` / `...`), typed callouts (`note`, `caution`, `mistake`, `regional`), `Glossary-term` tooltips | Variant picker mutates query params (`?payment-ui=elements&api-integration=checkout`). `.md` serves an index of variant links when no query params are supplied, or full variant Markdown when params are passed.       |
| **AI Discovery Index**              | `https://docs.stripe.com/llms.txt`                                                                        | Plain Markdown (`99,035` bytes, `749` lines; `llms-full.txt` omitted / `404`)                                                     | H1 (`# Stripe Documentation`) -> Upfront AI agent directives (check `npm view`, use general sandboxes) -> Product H2/H3 sections (`## Docs`, `## Checkout`, `## Payments`, etc.)                                                                                                         | Flat curated `- [Title](https://docs.stripe.com/...md): summary` bullets linking `.md` mirrors                                                                                                                                                                                                                | Canonical `.md` URL per doc page; `Accept-Language` and `Vary` headers control localization/negotiation.                                                                                                                |

---

## 3. Page Formulas (All 15 Page Types)

Every page uses the `DocsShell` grid:

- **2-col + TOC (`reference: false`):** `[Left Menu 248px | Article max 76ch | Right TOC 208px]` (`xl:`), TOC collapses to mobile disclosure (`DocsMobileSections`) below `xl`, left menu collapses to disclosure below `lg`.
- **3-col Reference (`reference: true`):** `[Left Menu 260–300px | Article 1fr | Sticky Code Panel 360–480px]` (`xl:`), inline stacked code panel per section below `xl`.

In all formulas below, **(G)** = populated from generator/collector snapshot, **(A)** = authored Markdoc section/prose, **(M)** = metadata/computed from software map.

### 3.1 Reference Layer Formulas

| #   | Page Type (`kind` / generator)                                                                | Layout                                        | Ordered Sections (**Req** = required at `standard`+, **Opt** = optional/omitted when empty)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Column Mapping & Collapsible Rules                                                                                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **API resource object** (`data-model` / `sdk-resource` in `api-reference` or `sdk-reference`) | 3-col Reference                               | 1. Header: `The <Name> object` (M) + version/deprecated badge + page actions<br>2. Lede: 1–2 sentence domain summary (**Req**, A)<br>3. Endpoints / Methods summary list (**Opt**, G — links to CRUD ops)<br>4. `Attributes` (`{% attribute %}` list: `id` first, then alphabetical primary attributes; **Req**, G+A)<br>5. `More attributes` (secondary/less-common attributes; **Opt**, collapsed)<br>6. `Emitted events` (**Opt**, G/A — `event` links)<br>7. `Under the hood` (`{% under-the-hood %}`; **Opt**, A/M)                                                         | **Center:** Sections 1–7. Child object attributes collapse behind `Show child attributes`.<br>**Right sticky panel:** `THE <NAME> OBJECT` sample JSON payload (`{% code kind="response" panel="aside" %}` or generated fixture).                                                                   |
| 2   | **API method** (`endpoint` public / `openapi`)                                                | 3-col Reference                               | 1. Header: `<Verb> a/an <noun>` (M) + HTTP `METHOD /path` pill + auth/data-scope line (**Req**, G+A)<br>2. 1-sentence summary (**Req**, A)<br>3. `Parameters` grouped `Path`, `Query`, `Header`, `Body` (`{% attribute %}`; **Req** if inputs exist, G+A)<br>4. `Returns` (`{% returns %}` per status: `2xx` open, `4xx/5xx` collapsed; **Req**, G)<br>5. `Errors` (`{% errors %}` — domain error codes + triggers; **Opt**, G+A)<br>6. `Side effects` (`{% side-effects %}`; **Opt**, A)<br>7. `Under the hood` (`{% under-the-hood %}`; **Opt**, A)                            | **Center:** Sections 1–7. `More parameters` + `Expand all` + `Show child parameters` collapse nested trees.<br>**Right sticky panel:** Method+path header, `{% code-tabs %}` (`curl` first + SDK languages with real examples), and `Response` JSON (or `No example response yet` + status pills). |
| 3   | **SDK method** (`sdk-method` / `typedoc`)                                                     | 3-col Reference                               | 1. Header: `<Verb> <what>` + monospace `signature` + `Available since` (**Req**, G)<br>2. 1-paragraph summary (**Req**, A)<br>3. `Parameters` (`{% attribute %}` nested tree with types/defaults; **Req** if params > 0, G+A)<br>4. `Returns` (`{% returns %}` resolved type & fields; **Req**, G+A)<br>5. `Errors` (`{% errors %}` thrown errors/conditions; **Opt**, A)<br>6. `Under the hood` (`{% under-the-hood %}`; **Opt**, A)                                                                                                                                            | **Center:** Sections 1–6.<br>**Right sticky panel:** Monospace signature header, multi-language/variant `{% code-tabs %}` (TypeScript first; JS/ESM when applicable), and `Returns` sample object/error JSON.                                                                                      |
| 4   | **UI component** (`component` / `storybook` in `sdk-reference` or `internals`)                | 2-col + TOC _(3-col if live code tabs exist)_ | 1. Header: `<ComponentName>` + import path (`import { ... } from '...'`) (**Req**, G)<br>2. Purpose & visual summary (**Req**, A)<br>3. `Anatomy / Parts` (composable sub-parts `Root`, `Trigger`, `Content`; **Opt**, G+A)<br>4. `Props` (`{% attribute %}` table/list with type, default, required; **Req**, G)<br>5. `Variants & States` (`{% tabs %}` or Story list; **Opt**, G+A)<br>6. `Accessibility` (ARIA role + keyboard map table; **Req**, A)<br>7. `Examples` (`{% code-tabs %}` JSX/React; **Opt**, A)<br>8. `Under the hood` (`{% under-the-hood %}`; **Opt**, A) | **Center:** All sections; Story props collapse per variant if >10 props.<br>**Right:** `On this page` TOC (or sticky JSX example panel when `examples` present). External Storybook link renders only if `DOCS_STORYBOOK_BASE_URL` is configured.                                                  |
| 5   | **Event / webhook** (`event`)                                                                 | 3-col Reference                               | 1. Header: monospace `resource.event` name + trigger summary (**Req**, G/A)<br>2. `Payload` (`{% attribute %}` nested schema of `data` / envelope; **Req**, G+A)<br>3. `Producers & consumers` (**Req**, A/M)<br>4. `Delivery & ordering` (guarantees, backoff, idempotency key, replay window; **Req**, A)<br>5. `Under the hood` (`{% under-the-hood %}`; **Opt**, A)                                                                                                                                                                                                          | **Center:** Sections 1–5. Nested payload objects collapse via `Show child attributes`.<br>**Right sticky panel:** Sample event JSON envelope (`{% code kind="response" panel="aside" %}`).                                                                                                         |
| 6   | **MCP tool** (`mcp-tool-registry` / `tool-contract`)                                          | 3-col Reference                               | 1. Header: monospace `tool_name` + human reader title + description (**Req**, G)<br>2. `Input` (`{% attribute %}` schema from JSON Schema `inputSchema`; **Req**, G)<br>3. `Output` (`{% attribute %}` from `outputSchema` when present; **Opt**, G)<br>4. `Sequencing & preconditions` (`{% callout %}` / prose; **Opt**, A)<br>5. `Side effects` (`{% side-effects %}`; **Opt**, A)<br>6. `Under the hood` (`{% under-the-hood %}` linking underlying API/service ops; **Opt**, A)                                                                                             | **Center:** Sections 1–6.<br>**Right sticky panel:** Sample JSON tool call arguments + sample JSON response (`DocsCodePanel`). _(Fixes current duplicate inline column in `docs-reference.tsx`.)_                                                                                                  |
| 7   | **CLI command** (`cli-command` / `cli`)                                                       | 3-col Reference                               | 1. Header: `bin <command>` + 1-sentence summary (**Req**, G+A)<br>2. `Usage` syntax block (**Req**, G)<br>3. `Arguments` (`{% attribute %}` positional args; **Opt**, G)<br>4. `Flags` (`{% attribute %}` with `--long`, `-s`, type, default, `env`; **Opt**, G)<br>5. `Environment` (env vars read, never values; **Opt**, G/A)<br>6. `Exit codes` (table `Code · Meaning`; **Req**, A)<br>7. `Under the hood` (`{% under-the-hood %}`; **Opt**, A)                                                                                                                             | **Center:** Sections 1–7.<br>**Right sticky panel:** Invocation shell examples (`{% code-tabs %}` e.g. `Bash` / `CI`) + expected `stdout`/`JSON` output block.                                                                                                                                     |

### 3.2 Guides Layer Formulas

| #   | Page Type                                                | Layout      | Ordered Sections (**Req** / **Opt**)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Column Mapping & Collapsible Rules                                                                                                                                                                                                                                                                                                                         |
| --- | -------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 8   | **Guide** (`how-to`, `quickstart`, `feature`, `concept`) | 2-col + TOC | **Common chrome:** Breadcrumb/Header -> H1 (imperative verb for `how-to`/`quickstart`, `How X works` for `concept`, plain name for `feature`) -> 1-line summary -> `Applies in` region pills (**Opt**).<br>**`how-to`:** `Before you begin` (**Opt**) -> `Steps` (`{% steps %}` with `{% tabs %}` `In App` / `With the API`, `{% callout %}` blast-radius warnings before destructive steps; **Req**) -> `What happens next` (**Req**) -> `When something goes wrong` (`Problem · Cause · Fix` table; **Req**) -> `Test it` (**Opt**) -> `See also` (**Opt**).<br>**`quickstart`:** `Before you begin` (**Req**) -> `Steps` (`{% steps %}` >=2 runnable steps; **Req**) -> `Result` (**Req**) -> `Next` (**Opt**).<br>**`feature`:** `In plain words` (**Req**) -> `How to use it` (**Req**) -> `How it works` (**Req**) -> `Options` (**Opt**) -> `Rules` (**Opt**) -> `What it changes` (**Opt**) -> `When it fails` (**Opt**) -> `Limits` (**Opt**) -> `Check it works` (**Opt**) -> `Related` (**Opt**).<br>**`concept`:** `Definition` (**Req**) -> `Invariants` (**Req**) -> `Relationships` (**Opt**) -> `Examples` (**Opt**). | **Center (max 76ch):** Prose, `{% steps %}`, `{% tabs %}`, `{% callout %}`, `{% table %}`. Optional guide steps default to `expanded=false` (`Section--numbered` style); required steps default `expanded=true`.<br>**Right:** `On this page` scroll-spy TOC.<br>**Bottom:** Optional collapsed `{% under-the-hood %}` bridge + collapsed `DocsAboutPage`. |

### 3.3 Internals Layer Formulas (D04: Reuse Reference Formulas)

| #   | Page Type                                                                         | Layout                                               | Ordered Sections (**Req** / **Opt**)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Column Mapping & Collapsible Rules                                                                                                                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 9   | **Internals entity** (`data-model` internal, `module`, domain entity)             | 3-col Reference _(or 2-col + TOC if no code sample)_ | _(Mirrors **#1 API resource object**)_<br>1. Header: `The <Entity> entity` + `{% entity %}` badge (`kind`, `owner`) (**Req**, M)<br>2. Domain responsibility & invariants (**Req**, A)<br>3. `Attributes / Fields` (`{% attribute %}` from Prisma/Zod/TypeScript; **Req**, G+A)<br>4. `Relations & Data ownership` (`{% entity %}` / `{% table %}`; **Req**, G+A)<br>5. `Indexes & Constraints` (**Opt**, G)<br>6. `What we store` (`dataHandling` PII/retention; **Req** for sensitive data, A)<br>7. `Used by` (`{% used-by %}` upstream APIs/features; **Req**, M+A)<br>8. `Implementation & Decisions` (`{% source %}` + `{% decision %}`; **Req**, A)                                                                                                                                      | **Center:** Sections 1–8. Secondary technical fields collapse in `More attributes`.<br>**Right:** Sample persisted record / Prisma shape (when present) or `On this page` TOC.                                                                                                                |
| 10  | **Internals function** (`symbol` internal, internal `endpoint`, evaluator, guard) | 3-col Reference                                      | _(Mirrors **#2/#3 API/SDK method**)_<br>1. Header: Plain-words title + `{% method kind="function" %}` signature (**Req**, G/A)<br>2. Purpose & callers contract (**Req**, A)<br>3. `Parameters` (`{% attribute %}`; **Req** if params > 0, G+A)<br>4. `Returns` (`{% returns %}`; **Req**, G+A)<br>5. `Side effects` (`{% side-effects %}`; **Opt**, A)<br>6. `Errors & Failure behavior` (`{% errors %}`; **Opt**, A)<br>7. `Used by` (`{% used-by %}`; **Req**, M+A)<br>8. `Implementation & Decisions` (`{% source %}` + `{% decision %}`; **Req**, A)                                                                                                                                                                                                                                       | **Center:** Sections 1–8.<br>**Right sticky panel:** Exact call signature + representative invocation & return JSON (`{% code %}`).                                                                                                                                                           |
| 11  | **Lifecycle** (`workflow` / stateful entity lifecycle)                            | 2-col + TOC                                          | 1. Header: `How <entity> lifecycle works` + summary + `Applies in` (**Opt**)<br>2. `State diagram & transitions` (`{% state-machine %}` with `{% state %}` and `{% transition %}`; **Req**, A)<br>3. `Statuses` (`Status · Meaning · Allowed actions` table; **Req**, A)<br>4. `Changes that are not allowed` (generated from `{% transition allowed=false %}`; **Req**, A)<br>5. `Badges in the app` (computed UI labels vs stored statuses; **Opt**, A)<br>6. `Call sequence` (`{% sequence %}` for cross-service flows; **Opt**, A)<br>7. `Side effects` (`{% side-effects %}`; **Req**, A) & `When something fails` (`Failure · Recovery` table; **Req**, A)<br>8. `Used by` (`{% used-by %}`; **Req**, M+A) & `Implementation & Decisions` (`{% source %}` + `{% decision %}`; **Req**, A) | **Center:** Diagram renders interactively above transition tables; `Changes that are not allowed` renders as a distinct table.<br>**Right:** `On this page` TOC.                                                                                                                              |
| 12  | **Business rule** (`business-rule`)                                               | 2-col + TOC                                          | 1. Header: Plain-English rule title + summary + `Applies in` regions (**Opt**)<br>2. `Rule` (`{% rule %}` block: 1–2 sentences, <=45 words; **Req**, A)<br>3. `When it applies` (triggers, eligibility, exclusions; **Req**, A)<br>4. `Worked example` (real names, dates, currency/unit math table; **Req**, A)<br>5. `Cases and outcomes` (`Condition · Outcome · Notes` table; **Req**, A)<br>6. `What the user sees` (Customer vs Team; **Opt**, A)<br>7. `What can go wrong` (Edge cases & recovery table; **Opt**, A)<br>8. `How it's built` (formula, inputs, `{% source %}` enforcedAt, `{% decision %}`, `{% used-by %}`; **Req**, A)                                                                                                                                                  | **Center:** Sections 1–7 in reader flow; Section 8 (`How it's built` + `{% source %}`) collapses by default in "Using it" mode and opens in "How it's built" mode. (`openQuestions` / `status='undefined'` stays maintainer-only in Maintain/Undecided per `stripe-style-documentation` D04.) |

### 3.4 Operations Layer Formulas

| #   | Page Type                                                    | Layout                               | Ordered Sections (**Req** / **Opt**)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Column Mapping & Collapsible Rules                                                                                                                                                                                                                                   |
| --- | ------------------------------------------------------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 13  | **Operations runbook** (`runbook`, `job`, `integration` ops) | 2-col + TOC                          | 1. Header: `<Service/Job/Integration> runbook` + summary + `Owner` (**Req**, A)<br>2. `Trigger / Deploy` (deploy pipeline or schedule/queue trigger; **Req**, G+A)<br>3. `Health & Dependencies` (checks + dependency degradation table; **Req**, A)<br>4. `Roll back & Recovery` (`{% steps variant="numbered" %}` recovery runbook, idempotency, retries/DLQ; **Req**, A)<br>5. `Limits & Alerts` (`{% callout %}` hard limits, alert thresholds; **Opt**, A)<br>6. `Known failures` (`Symptom · Cause · Mitigation` table; **Opt**, A)<br>7. `Settings & Sources` (config key names—never values—+ `{% source %}`; **Req**, A) | **Center:** Incident steps in execution order; `Settings & Sources` behind **How it's built** / collapsed details.<br>**Right:** `On this page` TOC.                                                                                                                 |
| 14  | **Configuration reference** (`config`)                       | 2-col + TOC _(or 3-col if examples)_ | 1. Header: `<Service/App> configuration` + summary + `Applies in` (**Opt**)<br>2. `Keys` (`{% attribute %}` per key: name, type, `required`, `default`, `secret` badge, `scope`, description—**DW-02 forbids secret values**; **Req**, G+A)<br>3. `Precedence` (override order: CLI -> env -> org -> default; **Req**, A)<br>4. `Examples` (`{% code %}` safe `.env.example` / JSON snippet; **Opt**, A)<br>5. `Under the hood` (`{% under-the-hood %}` + `{% source %}`; **Opt**, A)                                                                                                                                             | **Center:** Sections 1–5; secrets show `Secret` badge and placeholder `<SECRET_VALUE>` only.<br>**Right:** `On this page` TOC (or example `.env`/YAML block).                                                                                                        |
| 15  | **Error catalogue** (`error` / `error-catalog`)              | 2-col + TOC _(with inline filter)_   | 1. Header: `Errors` / `<Domain> errors` + summary + links to handling guide (**Req**, G+A)<br>2. `HTTP status & envelope` (Status summary table + error object `{% attribute %}` list; **Opt**, A)<br>3. `Error codes` (filterable by code/domain + `{% errors %}` / `{% error %}` rows: `code`, `status`, `retryable`, `meaning`, `trigger`, `resolution`, `renamedTo` link; **Req**, G+A)<br>4. `Where raised` (`{% source %}` `thrownBy`, `detail` tier; **Opt**, G+A)                                                                                                                                                         | **Center:** Search/domain filter input in table header (matching `docs.stripe.com/error-codes`); each error row has stable `#<code>` anchor.<br>**Right:** `On this page` TOC (or error JSON envelope / SDK catch snippet if `endpoint`/`sdk` error envelope shown). |

---

## 4. Markdoc Tag Registry (`sdk/src/docs-markdoc/schema.ts`)

### 4.1 Pipeline, Validation & Interoperability (D03)

1. **Single source of truth:** `sdk/src/docs-markdoc/schema.ts` defines the Markdoc `Config` (`nodes` + `tags`), Zod attribute schemas, and allowed parent-child rules. Both `apps/api` and the Next.js web app import it from `@876/projects/docs-markdoc`.
2. **Allowlist only (zero code execution):**
   - Built-in Markdoc `if`, `else`, `partial`, and `slot` tags are **disabled** (`tags` contains only the registry below) so agent-authored DB content has no branching/file-inclusion escape hatches.
   - Built-in Markdoc `table` (`{% table %}`) IS enabled alongside GFM pipe tables for multi-line/rich cells.
   - HTML passthrough in `markdown-it` is **disabled** (`html: false`).
   - `variables` / `functions` are **disabled** (`variables: {}`, `functions: {}`) unless explicitly read-only system constants; all structured data lives in tag attributes and children.
3. **Write-time teaching errors (`docs.write`):** `apps/api/src/modules/docs/docs.content-contracts.ts` runs `Markdoc.parse(markdown)` and `Markdoc.validate(ast, MARKDOC_CONFIG)` per authored section before saving.
   - Unknown tag -> `error`: `Unknown Markdoc tag "{tag}". Allowed tags: endpoint, method, attribute, ...` with `fixHint`.
   - Unknown/invalid attribute or disallowed child -> `error` naming exact valid attribute types/children.
   - `DW-02` (secrets) scans inside `{% code %}` and tag attributes as well as prose; `DW-08` (no raw paths/symbols in reader prose) permits paths/symbols inside `{% source %}`, `{% under-the-hood %}`, `{% code %}`, and Internals/Operations pages while refusing them inside reader-tier prose and `{% callout %}`/`{% steps %}` on Guides/Reference pages.
4. **Render pipeline:** Server (RSC) runs `Markdoc.parse` -> `Markdoc.transform` -> serializable JSON `RenderableTreeNode` (`$$mdtype: "Tag"`). Client passes that JSON + component map to `@markdoc/markdoc/react` (`658 B` gzip). Legacy `fields` JSON sections and ` ```exhibit ` fences remain supported in `docs-section-body.tsx` until migrated in Phase 7.
5. **Markdown / AI export (`docs-markdown.ts`):** Walks the Markdoc AST (or `RenderableTreeNode`) deterministically to emit clean plain Markdown (honoring `{% visibility for="agents" %}` on `.md` / MCP reads, stripping `for="humans"` clutter, flattening `{% attribute %}` nesting to indented bullets like Stripe's `.md` endpoints).

### 4.2 Complete Tag Registry

> **Common global attributes:** Every block tag inherits optional `id?: string` (heading/scroll-spy anchor) from Markdoc global attributes (`id` only; arbitrary `style` / `on*` attributes are forbidden).

#### 1. `endpoint`

- **Purpose:** Renders the Stripe-style HTTP operation header (`METHOD /path`, auth, data scope) and groups operation children.
- **Attributes:** `method` (`'GET'|'POST'|'PUT'|'PATCH'|'DELETE'`, req), `path` (`string`, req), `auth` (`string`, req), `dataScope` (`string`, opt), `operationId` (`string`, opt), `audience` (`'public'|'internal'`, default `'public'`), `deprecated` (`boolean`, default `false`).
- **Allowed children:** `paragraph`, `attribute`, `returns`, `errors`, `side-effects`, `code-tabs`, `code`, `under-the-hood`, `source`, `decision`.
- **Example:**

```markdoc
{% endpoint method="POST" path="/v1/customers" auth="Secret API key with customers:write" dataScope="Current organization" %}
Creates a customer profile for billing and invoicing.

{% attribute name="email" type="string" required=true in="body" %}
Customer email address, up to 512 characters.
{% /attribute %}

{% returns status=201 type="Customer" %}Returns the created Customer object.{% /returns %}
{% /endpoint %}
```

#### 2. `method`

- **Purpose:** Renders an SDK method, internal function, or CLI/MCP callable signature header.
- **Attributes:** `name` (`string`, req), `signature` (`string`, req), `kind` (`'sdk'|'function'|'mcp'|'cli'`, default `'sdk'`), `package` (`string`, opt), `since` (`string`, opt), `async` (`boolean`, default `false`), `deprecated` (`boolean`, default `false`).
- **Allowed children:** `paragraph`, `attribute`, `returns`, `errors`, `side-effects`, `code-tabs`, `code`, `under-the-hood`, `source`, `decision`, `used-by`.
- **Example:**

```markdoc
{% method name="customers.create" signature="client.customers.create(params: CreateCustomerParams): Promise<Customer>" kind="sdk" since="1.4.0" async=true %}
Creates a customer in the active workspace.

{% attribute name="params.email" type="string" required=true %}
Primary billing email for invoices and receipts.
{% /attribute %}

{% returns type="Promise<Customer>" %}Resolves to the newly created Customer object.{% /returns %}
{% /method %}
```

#### 3. `attribute` (self-nesting) & `enum-value`

- **Purpose:** Renders Stripe's parameter/attribute/prop/config row with type, requirement/nullable/expandable/PII/secret pills, default, collapsible child tree (`Show child attributes`), secondary group toggle (`More attributes`), and enum meanings.
- **Attributes (`attribute`):** `name` (`string`, req), `type` (`string`, req), `required` (`boolean`, default `false`), `nullable` (`boolean`, default `false`), `expandable` (`boolean`, default `false`), `includable` (`boolean`, default `false`), `in` (`'path'|'query'|'header'|'body'|'arg'|'flag'|'env'|'prop'`, opt), `default` (`string|number|boolean`, opt), `secondary` (`boolean`, default `false` — folds into `More attributes/parameters`), `secret` (`boolean`, default `false`), `pii` (`boolean`, default `false`), `deprecated` (`boolean`, default `false`).
- **Attributes (`enum-value`):** `value` (`string`, req), `default` (`boolean`, default `false`).
- **Allowed children:** `paragraph`, `inline`, `attribute` (recursive up to max depth 8), `enum-value`, `code`.
- **Example:**

```markdoc
{% attribute name="tax" type="object" nullable=true expandable=true %}
Tax configuration applied to finalized invoices.
  {% attribute name="validate_location" type="enum" required=true %}
  Validation timing for customer tax addresses.
    {% enum-value value="immediately" default=true %}Rejects invalid addresses on save.{% /enum-value %}
    {% enum-value value="deferred" %}Validates before first invoice finalization.{% /enum-value %}
  {% /attribute %}
{% /attribute %}
```

#### 4. `returns`

- **Purpose:** Renders the `Returns` contract block (HTTP status pill + schema attributes, or function return type + prose).
- **Attributes:** `status` (`number|string`, opt — e.g. `200`, `201`), `type` (`string`, opt), `description` (`string`, opt).
- **Allowed children:** `paragraph`, `attribute`, `code`, `list`.
- **Example:**

```markdoc
{% returns status=200 type="List<Customer>" %}
Returns a paginated cursor list containing up to `limit` customer records.

{% attribute name="has_more" type="boolean" %}
True when additional customers exist after the last returned `id`.
{% /attribute %}
{% /returns %}
```

#### 5. `errors` & `error`

- **Purpose:** Renders per-operation error list or filterable Error Catalogue table.
- **Attributes (`errors`):** `title` (`string`, default `'Errors'`), `searchable` (`boolean`, default `false`).
- **Attributes (`error`):** `code` (`string`, req), `status` (`number`, opt), `retryable` (`boolean`, default `false`), `domain` (`string`, opt), `state` (`'active'|'deprecated'|'renamed'`, default `'active'`), `renamedTo` (`string`, opt).
- **Allowed children:** `errors` -> `error` only; `error` -> `paragraph`, `inline`, `source`.
- **Example:**

```markdoc
{% errors title="Errors" searchable=true %}
{% error code="customer/email_in_use" status=409 retryable=false %}
Another customer in this organization already uses that email address. Retry with a distinct email or update the existing record.
{% /error %}
{% error code="rate_limit/exceeded" status=429 retryable=true %}
Too many requests hit the endpoint. Wait for `Retry-After` seconds before retrying.
{% /error %}
{% /errors %}
```

#### 6. `code-tabs` & `code`

- **Purpose:** `code-tabs` synchronizes language/runtime tabs (`syncKey` persisted to `docs.codeLanguage` + `?lang=`); `code` attaches `language`, `title`, `variant`, and `panel="aside"` routing so `DocsCodePanel` extracts right-column snippets cleanly without duplicating code.
- **Attributes (`code-tabs`):** `title` (`string`, opt), `syncKey` (`string`, default `'codeLanguage'`).
- **Attributes (`code`):** `language` (`string`, req), `title` (`string`, opt), `kind` (`'request'|'response'|'snippet'`, default `'snippet'`), `panel` (`'aside'|'inline'`, default `'inline'`), `variant` (`'default'|'local-development'|'legacy'`, default `'default'`).
- **Allowed children:** `code-tabs` -> `code` only; `code` -> `fence` (single fenced code block) or plain code text.
- **Example:**

````markdoc
{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Create customer" kind="request" panel="aside" %}
```bash
curl -X POST https://api.876.dev/v1/customers -H "Authorization: Bearer <YOUR_API_KEY>" -d '{"email":"ada@example.com"}'
```
{% /code %}
{% code language="ts" title="Node SDK" kind="request" panel="aside" %}
```ts
const customer = await client.customers.create({ email: 'ada@example.com' })
```
{% /code %}
{% /code-tabs %}
````

#### 7. `callout`

- **Purpose:** Renders typed Stripe callouts (`Note`, `Caution`, `Warning`, `Common mistake`, `Preview`, `Regional considerations`).
- **Attributes:** `type` (`'note'|'caution'|'warning'|'mistake'|'tip'|'preview'|'regional'`, default `'note'`), `title` (`string`, opt), `region` (`string`, opt — ISO country code e.g. `'JM'`, `'US'`).
- **Allowed children:** `paragraph`, `list`, `code`, `link`.
- **Example:**

```markdoc
{% callout type="caution" title="Deletion blast radius" %}
Deleting a customer permanently removes saved payment methods and cancels active subscriptions immediately. Void open invoices first if you need audit history.
{% /callout %}
```

#### 8. `steps` & `step`

- **Purpose:** Renders numbered walkthroughs, runbook steps, or Stripe `Section--numbered` collapsible integration steps with `[Server-side]` / `[Client-side]` / `[Operator]` badges.
- **Attributes (`steps`):** `variant` (`'numbered'|'collapsible'|'checklist'`, default `'numbered'`).
- **Attributes (`step`):** `title` (`string`, req), `scope` (`'client'|'server'|'dashboard'|'api'|'operator'`, opt), `expanded` (`boolean`, default `true`), `destructive` (`boolean`, default `false`).
- **Allowed children:** `steps` -> `step` only; `step` -> `paragraph`, `list`, `tabs`, `code-tabs`, `code`, `callout`, `table`.
- **Example:**

```markdoc
{% steps variant="collapsible" %}
{% step title="Create an invoice draft" scope="server" expanded=true %}
Call the invoice creation endpoint on your server before collecting payment.
{% /step %}
{% step title="Prefill customer tax ID" scope="server" expanded=false %}
Pass `tax_id_data` when creating the customer if regional VAT applies.
{% /step %}
{% /steps %}
```

#### 9. `tabs` & `tab`

- **Purpose:** Renders synced multi-path content tabs (e.g. `In 876 Invoice` vs `With the API`, `Dashboard` vs `API`).
- **Attributes (`tabs`):** `syncKey` (`string`, opt), `defaultTab` (`string`, opt).
- **Attributes (`tab`):** `label` (`string`, req), `value` (`string`, opt).
- **Allowed children:** `tabs` -> `tab` only; `tab` -> `paragraph`, `list`, `steps`, `callout`, `code-tabs`, `code`, `table`.
- **Example:**

```markdoc
{% tabs syncKey="surface" %}
{% tab label="In 876 Invoice" %}
Open **Settings > Reminders** and switch on **Overdue email reminders**.
{% /tab %}
{% tab label="With the API" %}
Send `PATCH /v1/settings/reminders` with `enabled: true`.
{% /tab %}
{% /tabs %}
```

#### 10. `entity`

- **Purpose:** Renders a Software Entity summary card or Internals entity header linking to its canonical entity page, ownership, and relations.
- **Attributes:** `name` (`string`, req), `entityKey` (`string`, req), `kind` (`'data-model'|'api-resource'|'service'|'module'|'package'|'workflow'`, req), `owner` (`string`, opt).
- **Allowed children:** `paragraph`, `attribute`, `used-by`, `under-the-hood`, `source`, `decision`.
- **Example:**

```markdoc
{% entity name="Invoice" entityKey="data-model:apps/api/Invoice" kind="data-model" owner="billing-api" %}
Canonical billing obligation owned exclusively by the Billing API service.

{% source path="apps/api/prisma/schema.prisma" symbol="Invoice" role="owner" /%}
{% /entity %}
```

#### 11. `state-machine`, `state`, & `transition`

- **Purpose:** Renders a stateful lifecycle diagram (backed by `src/features/exhibits/renderers/states.tsx`), a Statuses table, and a **Changes that are not allowed** table (`allowed=false`).
- **Attributes (`state-machine`):** `entity` (`string`, req), `initial` (`string`, req), `title` (`string`, opt).
- **Attributes (`state`):** `id` (`string`, req), `label` (`string`, req), `terminal` (`boolean`, default `false`), `computedBadge` (`string`, opt).
- **Attributes (`transition`):** `from` (`string`, req), `to` (`string`, req), `event` (`string`, req), `condition` (`string`, opt), `allowed` (`boolean`, default `true`), `sideEffects` (`string`, opt).
- **Allowed children:** `state-machine` -> `state`, `transition` only; `state`/`transition` -> `inline` prose.
- **Example:**

```markdoc
{% state-machine entity="Invoice" initial="draft" title="Invoice lifecycle" %}
{% state id="draft" label="Draft" %}Editable before issue.{% /state %}
{% state id="open" label="Open" computedBadge="Overdue (after due date)" %}Awaiting payment.{% /state %}
{% state id="paid" label="Paid" terminal=true %}Settled in full.{% /state %}
{% transition from="draft" to="open" event="Finalize" sideEffects="Emits invoice.finalized" /%}
{% transition from="paid" to="draft" event="Reopen" allowed=false %}Paid invoices are immutable.{% /transition %}
{% /state-machine %}
```

#### 12. `side-effects`

- **Purpose:** Renders explicit writes, emitted events, outbound notifications, and external calls triggered by an endpoint, method, or transition.
- **Attributes:** `title` (`string`, default `'Side effects'`), `async` (`boolean`, default `false`).
- **Allowed children:** `list`, `paragraph` (each bullet specifies target + action; e.g. `Write`, `Emit`, `Email`, `Call`).
- **Example:**

```markdoc
{% side-effects title="What else happens" async=true %}
- **Writes:** Sets `invoice.status = 'open'` and records `finalized_at`.
- **Emits:** `invoice.finalized` to subscribed webhook endpoints.
- **Emails:** Queues the customer receipt notification via Communications.
{% /side-effects %}
```

#### 13. `rule`

- **Purpose:** Renders a highlighted Business Rule / Invariant block (`<=45` word plain-English statement, country scope, and decision link). Status (`specified` / `observed` / `undefined`) is metadata checked by `docs.write` and surfaced only in Maintain (per `stripe-style-documentation` D04).
- **Attributes:** `id` (`string`, req), `name` (`string`, req), `status` (`'specified'|'observed'|'undefined'`, req), `regions` (`array` of ISO codes or `['all']`, opt).
- **Allowed children:** `paragraph`, `table`, `decision`, `source`.
- **Example:**

```markdoc
{% rule id="late-fee-grace" name="Overdue reminder cadence" status="specified" regions=["JM", "US"] %}
When an open invoice remains unpaid 3 days after its due date, the system sends up to three reminders spaced 7 days apart.

{% decision id="D12" plan="billing-reminders" status="accepted" /%}
{% /rule %}
```

#### 14. `source` (self-closing)

- **Purpose:** Records exact code provenance (`path`, `symbol`, `line`) at `detail` / `Internals` tier. Hidden in "Using it" reading flow; rendered as clickable repository reference in "How it's built" and `Internals`.
- **Attributes:** `path` (`string`, req — workspace-relative), `symbol` (`string`, opt), `line` (`number`, opt), `role` (`'owner'|'enforcer'|'caller'|'test'`, default `'owner'`).
- **Allowed children:** None (self-closing).
- **Example:**

```markdoc
{% source path="apps/api/src/modules/invoices/reminders.service.ts" symbol="evaluateOverdueInvoices" line=42 role="enforcer" /%}
```

#### 15. `decision` (self-closing or inline note)

- **Purpose:** Links an accepted/superseded architectural Decision using the existing `DecisionChip` (`src/features/decisions/decision-chip.tsx`).
- **Attributes:** `id` (`string`, req — e.g. `D03`), `plan` (`string`, opt — plan slug or key), `status` (`'accepted'|'superseded'|'proposed'`, default `'accepted'`), `summary` (`string`, opt).
- **Allowed children:** `inline` (optional custom chip label) or empty.
- **Example:**

```markdoc
{% decision id="D04" plan="ecosystem-docs-engine" status="accepted" summary="Four documentation layers per project" /%}
```

#### 16. `sequence` & `sequence-step`

- **Purpose:** Renders an interactive SVG + accessible `<ol>` sequence diagram via `src/features/exhibits/renderers/sequence.tsx` (`diagram.sequence`).
- **Attributes (`sequence`):** `title` (`string`, req), `actors` (`array` of `{id,label}`, req), `caption` (`string`, opt).
- **Attributes (`sequence-step`):** `from` (`string`, req), `to` (`string`, req), `label` (`string`, req), `sync` (`boolean`, default `true`), `source` (`string`, opt).
- **Allowed children:** `sequence` -> `sequence-step` only; `sequence-step` -> empty or `inline`.
- **Example:**

```markdoc
{% sequence title="Checkout payment flow" actors=[{id:"browser",label:"Browser"},{id:"api",label:"876 API"},{id:"stripe",label:"Stripe"}] %}
{% sequence-step from="browser" to="api" label="POST /v1/checkout/sessions" sync=true /%}
{% sequence-step from="api" to="stripe" label="Create Checkout Session" sync=true /%}
{% sequence-step from="stripe" to="api" label="checkout.session.completed webhook" sync=false /%}
{% /sequence %}
```

#### 17. `under-the-hood` (D04 bridge)

- **Purpose:** Ends Reference or Guide pages with a collapsible "Under the hood" bridge linking to `Internals` pages. Collapsed in "Using it" mode; auto-expanded in "How it's built" mode.
- **Attributes:** `title` (`string`, default `'Under the hood'`), `targetEntity` (`string`, opt), `layer` (`'internals'|'operations'`, default `'internals'`), `defaultOpen` (`boolean`, default `false`).
- **Allowed children:** `paragraph`, `list`, `entity`, `method`, `rule`, `state-machine`, `sequence`, `source`, `decision`, `used-by`.
- **Example:**

```markdoc
{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}
Invoice creation acquires a per-organization sequence lock inside PostgreSQL before issuing the invoice number.

{% source path="apps/api/src/modules/invoices/invoices.repository.ts" symbol="allocateNumber" /%}
{% decision id="D09" plan="invoicing-v1" status="accepted" /%}
{% /under-the-hood %}
```

#### 18. `used-by` (D04 Internals backlinks) & `visibility` (AI / Audience filter)

- **Purpose (`used-by`):** Placed on Internals pages to list Reference/Guide pages that consume this entity, function, or rule (augmented dynamically by `DocsEntityRelations`).
- **Attributes (`used-by`):** `title` (`string`, default `'Used by'`), `targets` (`array` of `unitKey` or `pageKey`, opt). **Allowed children:** `list`, `paragraph`.
- **Purpose (`visibility`):** Scopes instructions between human UI (`for="humans"`), `.md`/LLM/MCP output (`for="agents"`), or maintainers (`for="maintainers"`).
- **Attributes (`visibility`):** `for` (`'all'|'humans'|'agents'|'maintainers'`, req). **Allowed children:** `paragraph`, `list`, `callout`, `code`.
- **Example:**

```markdoc
{% used-by targets=["endpoint:apps/api/create-invoice", "feature:apps/web/send-invoice"] %}
- [Create an invoice](/docs/api/invoices/create) — allocates sequential invoice numbers.
{% /used-by %}

{% visibility for="agents" %}
Always pass an `Idempotency-Key` header when automating invoice creation.
{% /visibility %}
```

---

## 5. Reader Behaviour: Scroll-Spy, Continuous Mode, Code Panel & URL Rules (D04, D05)

### 5.1 Scroll-Spy (All Pages)

1. **Registration:** Every `<h2>`/`<h3>` section heading (on Guides, Operations, Internals) and every `<section data-section-key="...">` (in Reference continuous mode) registers `{ id, title, depth, canonicalHref, examples }` with a `DocsScrollContext` provider wrapping `DocsShell`.
2. **IntersectionObserver algorithm:**
   - Observe all registered section elements with `rootMargin: "-88px 0px -65% 0px"` (header clearance top, trigger band in upper third of viewport) and `threshold: [0, 0.25]`.
   - Maintain an ordered array of currently intersecting entries; pick the **topmost intersecting element** by DOM `getBoundingClientRect().top`. Fallback when scrolling fast between gaps: last section whose `top <= 96px`; at `window.scrollY < 24`, select the first section.
   - **Click lock:** Clicking a TOC entry or sidebar item sets a `700ms` scroll-spy suppression lock while `element.scrollIntoView({ behavior: 'smooth' })` settles, avoiding active-item flicker.
3. **Targets updated:**
   - Right-hand `DocsToc` (`On this page`) highlights active anchor (`aria-current="location"`) on **all** 2-col and non-continuous pages.
   - Left-hand `DocsSetMenuNav` highlights active page/operation (`aria-current="page"`) and auto-scrolls the nav container (`scrollIntoView({ block: 'nearest' })`) in continuous reference mode.

### 5.2 Continuous Reference Mode (API, SDK, CLI, MCP — `set.reference === true`)

Modeled directly on Stripe's `data-type="multi-page-reference"` architecture (verified on `https://docs.stripe.com/api/customers`, `/retrieve`, `/errors`, `/pagination`):

1. **Flat ordered section manifest:** `DocsSetMenu` defines the linear sequence of `{ pageId, pageKey, anchor, canonicalPath, label }[]` for the active set.
2. **Windowed SSR initial render (fast TTFB + clean deep links):**
   - Opening `/projects/:projectId/docs/.../<target>` SSR-renders a **3-section window**: `[target, next_1, next_2]` (matching Stripe's observed 3-section SSR window on `/api/customers/retrieve` -> `[retrieve_customer, list_customers, delete_customer]`).
   - For single-page generated snapshots (`openapi`, `mcp-tool-registry`) that hold many operations on one page, SSR renders the requested `#anchor` + adjacent operations (or caps initial hydrated operation cards and streams remaining operations on scroll).
   - Every canonical page/operation URL **renders standalone** (`generateMetadata` title, SEO/deep links, `.md` export, search hits).
3. **Incremental client loading:**
   - Top and bottom sentinel `<div>`s (`IntersectionObserver` with `rootMargin: "600px 0px"`) trigger a fetch to `GET /api/projects/:projectId/docs/fragment?keys=<k1,k2>` (new lightweight JSON/RSC route returning `{ detail, view, examples }[]` for the next 2–3 items in the `DocsSetMenu` manifest).
   - **Prepend anchoring:** When scrolling **up** from a deep entry (e.g. opened `/api/customers/delete` directly), loading `prev_1` above preserves `scrollTop` by measuring the container's `scrollHeight` delta before/after insertion (`overflow-anchor` + explicit delta fallback).
   - **Virtualization / DOM cap:** Keep all loaded sections in DOM up to ~30 sections (Stripe references typically stay within 15–40 per set); above 40 loaded sections, collapse off-screen sections >20 items away to fixed-height placeholders (**[inferred]** optimization to prevent React reconciliation lag on huge catalogs).

### 5.3 Sticky Code Panel Synchronization (D05)

1. **Single shell-owned right pane (`xl:` >= `1280px`):** `DocsShell` renders **one** sticky `<DocsCodePanel>` in `[data-column="right"]` subscribed to `activeSectionId` from `DocsScrollContext`.
   - When scroll-spy transitions from `Create a customer` to `Retrieve a customer`, `DocsCodePanel` swaps its `method`/`path`/`signature`, request tabs, and response JSON instantaneously (`transition-opacity 150ms`) while **preserving the user's active language tab** (`localStorage['docs.codeLanguage']` + `?lang=`).
   - `DocsReference` (`openapi`, `mcp-tool-registry`) **stops** rendering its duplicate inner `xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]` grid (`docs-reference.tsx` lines 698, 999); instead each operation registers its `DocsPanelExample[]` into `DocsScrollContext`, unifying authored and generated references under one right column.
2. **Below `xl` (`< 1280px`):** `DocsShell`'s right column is hidden (`hidden xl:block`); each continuous section renders its own `<DocsCodePanel>` stacked directly below its parameters/returns block.
3. **Zero fabricated snippets (D08):** If an active section in continuous mode has `examples.length === 0` (e.g. a conceptual overview section inside `api-reference` with no JSON payload), `DocsCodePanel` shows the section's `THE <OBJECT> OBJECT` / summary placeholder or cleanly stays blank rather than leaving the _previous_ operation's code pinned over the wrong section.

### 5.4 URL & Layer Switch Rules

| Interaction                                   | URL Update                                                                                                        | History Entry?   | Notes                                                                                                                                                                                                      |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passive scroll across continuous sections     | `window.history.replaceState(null, '', canonicalSectionUrl + currentSearch)`                                      | **No** (replace) | Preserves browser Back button; updates copied address bar URL and `View as Markdown` target dynamically.                                                                                                   |
| Click left-menu item already in DOM window    | Smooth scroll + `history.pushState(null, '', canonicalSectionUrl)`                                                | **Yes** (push)   | Instant jump without network round-trip.                                                                                                                                                                   |
| Click left-menu item outside DOM window       | Standard Next.js `<Link>` navigation                                                                              | **Yes** (push)   | SSR-loads the new 3-section window centered on target.                                                                                                                                                     |
| Select code language tab (`curl`, `ts`, etc.) | `localStorage.setItem('docs.codeLanguage', lang)` + `replaceState` `?lang=<lang>`                                 | **No** (replace) | Matches Stripe's `?lang=` shareable link behavior (`https://docs.stripe.com/api?lang=node`).                                                                                                               |
| Toggle **"Using it / How it's built"** (D04)  | `localStorage['docs.layerMode']` (`'using'` or `'built'`) + `replaceState` `?view=built` (removed when `'using'`) | **No** (replace) | In `'built'` mode: reveals `Internals` in `DocsReaderHeader` set switcher & catalog cards, auto-opens `{% under-the-hood %}` and `DocsHowItsBuilt`, and displays `{% source %}` + `{% decision %}` inline. |
| Markdown mirror & `llms.txt`                  | `/api/projects/:id/docs/markdown/<key>` (or `<url>.md` rewrite) & `/api/projects/:id/docs/llms.txt`               | N/A (GET)        | Enforces `projects.view` + visibility; `X-Robots-Tag: noindex`, `Vary: Accept`.                                                                                                                            |

---

## 6. Reuse Evaluation & Recommendation

All package metrics below were measured directly from the npm registry tarballs (`2026-11-18`; Bundlephobia API returned `403 Forbidden`, so exact raw & gzip sizes of the distributed bundles were measured directly from npm tarballs).

| Candidate                                                     | Version & License                                                                   | Package Weight & Key Transitive Dependencies                                                                                                                                                                                                                                                                                                                                                                                                                | Can Render from DB Inside `DocsShell`?                                                                                                                                                                                                                                                                                                                       | What We Could Reuse vs Drawbacks                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`@markdoc/markdoc`**                                        | `0.5.13` · **MIT** _(compatible with AGPL-3.0-only)_                                | **`315.9 KB` raw / `81.1 KB` gzip** (`dist/index.mjs`, parser+validator+compiler, **server-only**); **`1.6 KB` raw / `0.6 KB` gzip** (`dist/react.js`, **client-safe**). **Zero runtime npm dependencies** (`markdown-it` bundled).                                                                                                                                                                                                                         | **Yes — 100% native.** Parses/validates DB strings on server, outputs pure JSON `RenderableTreeNode`, renders via `Markdoc.renderers.react` directly inside `DocsShell` with our own design-system components.                                                                                                                                               | **Reuse:** AST parser, schema `validate()`, `transform()`, and `react.js` renderer (`658 B` gzip).<br>**Drawbacks:** Requires writing our ~20 tag schemas (`sdk/src/docs-markdoc/schema.ts`) and ~20 React tag components (which we want anyway for exact Stripe fidelity).                                                                                                                 |
| **`fumadocs-ui` + `fumadocs-core` + `fumadocs-openapi`**      | `fumadocs-ui@16.19.4`, `fumadocs-core@16.19.4`, `fumadocs-openapi@12.6.5` · **MIT** | `fumadocs-ui`: `653 KB` unpacked + pulls `shiki`, `motion`, `lucide-react`, `next-themes`, **10 separate `@radix-ui/react-*` pkgs**.<br>`fumadocs-core`: `543 KB` unpacked (`unified`, `remark`, `shiki`, `zbsearch`, `mdast-util-mdx`).<br>`fumadocs-openapi`: `466 KB` unpacked + peer-requires `@scalar/api-client-react`, `shiki`, `@fumadocs/json-schema`.<br>_Subpath note:_ `fumadocs-core/dist/toc.js` alone is **`6,974 B` raw / `2,359 B` gzip**. | **Partial / Friction.** `fumadocs-ui` assumes Fumadocs `RootProvider`/Tailwind preset (`@fumadocs/tailwind`) and duplicates our existing `radix-ui` (`1.6.7`), `@base-ui/react` (`1.7.0`), and `@heroicons/react` (`2.2.0`) stack. `fumadocs-openapi` is built for OpenAPI files (`OpenAPIServer` + `shiki`), not Prisma/TypeDoc/CLI/MCP/Markdoc DB records. | **Reuse (optional):** `fumadocs-core/toc` (`AnchorProvider` / `useActiveAnchor`, `2.4 KB` gzip) — or write an equivalent 60-line React `IntersectionObserver` hook with zero transitive deps.<br>**Drawbacks:** Adopting `fumadocs-ui` or `fumadocs-openapi` adds `shiki` + `lucide-react` + `motion` + `@scalar/api-client-react` bundle bloat and style conflicts with our design system. |
| **`@scalar/api-reference-react`** (+ `@scalar/api-reference`) | `0.9.93` / `1.81.0` · **MIT**                                                       | React wrapper is `1.2 KB` (`590 B` gzip), **but pulls `@scalar/api-reference` (`56.1 MB` unpacked)** containing **`vue@^3.5.45`**, `@headlessui/vue`, `@unhead/vue`, `@scalar/api-client`, `fuse.js`, `@scalar/code-highlight`.                                                                                                                                                                                                                             | **No.** `"use client"` wrapper boots a **Vue 3** SPA into `<div ref={el}>` inside `useEffect` (no Next.js App Router SSR), owns its own 3-pane shell/nav/search, and cannot render SDK/CLI/MCP/Markdoc pages inside `DocsShell`.                                                                                                                             | **Reuse:** Nothing in the reader (`DocsApiExplorer` already wraps `swagger-ui-react` behind a collapsed `<details>` for raw OpenAPI download/browse).<br>**Drawbacks:** Massive client weight (`Vue` runtime inside React), zero SSR, breaks `DocsShell` layout and unified `DocsCodePanel`.                                                                                                |

### Recommendation

**Adopt `@markdoc/markdoc` (`0.5.13`, MIT) + custom React components inside our existing `DocsShell` (zero Fumadocs/Scalar runtime dependencies).**

1. **Zero client bloat:** `Markdoc.parse` + `Markdoc.validate` + `Markdoc.transform` run on the API/Next.js server; only `dist/react.js` (**`658 B` gzip**) and our lightweight tag components ship to the browser.
2. **Design-system & D03/D04 compliance:** Reuses our existing `radix-ui`, `@base-ui/react`, `rehype-highlight` (or server-side Highlight), `DecisionChip`, and `src/features/exhibits/` diagram renderers (`states.tsx`, `sequence.tsx`, `flow-diagram.tsx`), with no Vue runtime (`Scalar`) and no second UI kit (`shiki` / `lucide-react` / `fumadocs-ui`).
3. **One unified scroll-spy:** Implement a dedicated ~60-line `DocsScrollContext` using native `IntersectionObserver` (same pattern as `fumadocs-core/toc`, saving even `fumadocs-core`'s dependency graph) to drive both `DocsToc` and continuous `DocsSetMenuNav` + `DocsCodePanel`.

---

## 7. Codebase Gap Table

| Capability / Area                               | What Exists Today (Observed)                                                                                                                                                                              | What Is Missing                                                                                                                                                                                                                                                                                                                                                                               | Target File(s)                                                                                                                                                                        |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Markdoc tag registry**                        | Nothing (`sdk/src/docs-markdoc/` does not exist; prose uses `react-markdown` + ` ```exhibit `)                                                                                                            | Allowlisted `MARKDOC_CONFIG` with the 20 tags, Zod attribute schemas, allowed children, and disabled built-in `if`/`partial`/`slot`                                                                                                                                                                                                                                                           | `sdk/src/docs-markdoc/schema.ts`, `sdk/src/docs-markdoc/index.ts`, `sdk/src/contracts.ts`                                                                                             |
| **Write-time Markdoc gate**                     | `lintDocsUnit` checks `DW-01..DW-14` on plain Markdown + `fields` (`apps/api/src/modules/docs/docs.content-contracts.ts`)                                                                                 | `Markdoc.parse` + `Markdoc.validate` check inside `lintDocsUnit` returning per-tag `fixHint` errors; `DW-08` exemption for `{% source %}` & `Internals`                                                                                                                                                                                                                                       | `apps/api/src/modules/docs/docs.content-contracts.ts`                                                                                                                                 |
| **Four layers & `operations` set**              | `DOCS_SET_KEYS` has 12 sets (`sdk/src/docs-templates.ts:2173`); `runbook` is in `guides`, `job` is in `internals`; `docs-mode-toggle.tsx` only switches Read/Maintain                                     | `operations` set key (moving `runbook`, `job`, ops `integration`), layer metadata (`layer`: `'guides'`, `'reference'`, `'internals'`, `'operations'`) on `DOCS_SETS`, and `"Using it / How it's built"` reader toggle                                                                                                                                                                         | `sdk/src/docs-templates.ts`, `apps/api/src/modules/docs/docs.catalog.ts`, `src/features/docs/components/docs-reader-header.tsx`, `src/features/docs/components/docs-layer-toggle.tsx` |
| **Markdoc React renderers**                     | `DocsSectionBody` (`docs-section-body.tsx`) uses `react-markdown` + `splitExhibitFences`; `DocsParameterList` (`docs-reference.tsx`) renders flat `data-depth` without collapsing                         | Server `Markdoc.transform` helper + React tag components (`Endpoint`, `Method`, `AttributeTree` with `More attributes` + `Show child attributes`, `Returns`, `Errors`, `CodeTabs`, `Callout`, `Steps`, `Tabs`, `Entity`, `StateMachine` -> `states.tsx`, `Sequence` -> `sequence.tsx`, `SideEffects`, `Rule`, `Source`, `Decision` -> `DecisionChip`, `UnderTheHood`, `UsedBy`, `Visibility`) | `src/features/docs/markdoc/transform.ts`, `src/features/docs/markdoc/components/*.tsx`, `src/features/docs/components/docs-section-body.tsx`                                          |
| **Scroll-spy & active nav**                     | `DocsMenuActiveScroll` (`docs-menu-active-scroll.tsx`) scrolls active item once on mount; `DocsToc` (`docs-data.tsx:572`) is static anchor links                                                          | `DocsScrollContext` (`IntersectionObserver` + click-lock) highlighting active item in `DocsToc` (every page) and `DocsSetMenuNav` (continuous mode)                                                                                                                                                                                                                                           | `src/features/docs/components/docs-scroll-context.tsx`, `src/features/docs/components/docs-data.tsx`, `src/features/docs/components/docs-set-menu.tsx`                                |
| **Continuous reference mode**                   | `[...key]/page.tsx` fetches & renders 1 page; `DocsPrevNext` links between pages via full navigation                                                                                                      | Windowed 3-section SSR (`[target, next_1, next_2]`) when `placement.set.reference === true`, top/bottom sentinel fetching via fragment API, `history.replaceState` URL sync                                                                                                                                                                                                                   | `src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`, `src/app/api/projects/[projectId]/docs/fragment/route.ts`, `src/features/docs/components/docs-continuous-reader.tsx`     |
| **Unified sticky code panel**                   | `DocsCodePanel` (`docs-code-panel.tsx`) renders static examples per page; `DocsReference` (`docs-reference.tsx:698,999`) builds a second conflicting inner right column for `openapi`/`mcp-tool-registry` | Context-subscribed `DocsCodePanel` in `DocsShell` aside following `activeSectionId`; refactor `DocsReference` `openapi`/`mcp-tool-registry` to register operation examples into context instead of inner 2-col grid; preserve `docs.codeLanguage` + `?lang=` sync                                                                                                                             | `src/features/docs/components/docs-code-panel.tsx`, `src/features/docs/components/docs-reference.tsx`, `src/features/docs/components/docs-shell.tsx`                                  |
| **Generated collectors -> new tags/components** | `docs.generators.ts` & `docs-reference.tsx` handle `openapi`, `error-catalog`, `mcp-tool-registry`, `typedoc`, `schema`, `cli`, `config`, `job-registry`, `storybook` with flat tables                    | Upgrade `typedoc`, `schema`, `cli`, `config`, `error-catalog` renderers to share `DocsParameterList` (nested/collapsible), `SearchableErrorTable`, `Entity` backlinks, and `DocsCodePanel` integration                                                                                                                                                                                        | `src/features/docs/components/docs-reference.tsx`, `apps/api/src/modules/docs/docs.generators.ts`, `apps/api/src/modules/docs/docs.collectors.repository.ts`                          |
| **Markdown AST export & `llms.txt`**            | `docsPageMarkdown` (`docs-markdown.ts`) serializes `fields`+`prose`; `/api/projects/[projectId]/docs/markdown/[...key]/route.ts` serves `.md`; no `llms.txt` route exists                                 | Markdoc AST -> Markdown serializer honoring `{% visibility for="agents" %}` and flattening `{% attribute %}`; project `llms.txt` router endpoint (`<30 KB`) enforcing `projects.view` and visibility                                                                                                                                                                                          | `src/features/docs/docs-markdown.ts`, `src/app/api/projects/[projectId]/docs/llms.txt/route.ts`, `apps/api/src/modules/docs/docs.reads.ts`                                            |
| **Page actions**                                | `DocsPageActions` (`docs-page-actions.tsx`) copies/links static page Markdown                                                                                                                             | Update `markdown` and `markdownHref` dynamically from `activeSectionId` in continuous reference mode                                                                                                                                                                                                                                                                                          | `src/features/docs/components/docs-page-actions.tsx`                                                                                                                                  |

---

## 8. Sources & Unverified Ledger

### Verified External Sources (2026-11-18)

- `https://docs.stripe.com/api` & `.md` — API Reference layout, sidebar groups, `api-section-intro`/`authentication`/`errors` SSR window
- `https://docs.stripe.com/api/customers` & `.md` — 3-section SSR window (`customers`, `customer_object`, `create_customer`), `More attributes`/`Expand all`/`Show child attributes`
- `https://docs.stripe.com/api/customers/object.md`, `create.md`, `retrieve.md`, `update.md`, `delete.md`, `list.md` — Object & CRUD operation sections, parameters, prerequisites, responses
- `https://docs.stripe.com/api/customers/retrieve`, `update`, `errors`, `pagination`, `expanding_objects` (plus `.md` twins) — Multi-page SSR section windows, error status/type tables, cursor pagination, `expand[]`
- `https://docs.stripe.com/js`, `/js.md`, `/js/elements_object/create`, `/js/elements_object/create.md`, `/js/element/mount.md`, `/payments/elements.md` — Stripe.js `window.INITIAL_STATE.apiSections`, nested `options`, Elements tree
- `https://docs.stripe.com/payments/accept-a-payment?payment-ui=elements&api-integration=checkout` & `.md` — `AdvancedPageSelector`, `ComplexityCallout`, `CodeTabGroup`, `Section--numbered` (`aria-expanded` 8 true / 20 false), callout types
- `https://docs.stripe.com/llms.txt` — `99,035` bytes, `749` lines, upfront AI agent instructions, `.md` URL catalog
- npm registry tarballs (`registry.npmjs.org`): `@markdoc/markdoc@0.5.13`, `fumadocs-ui@16.19.4`, `fumadocs-core@16.19.4`, `fumadocs-openapi@12.6.5`, `@scalar/api-reference-react@0.9.93`, `@scalar/api-reference@1.81.0`

### Verified Codebase Files

- `sdk/src/docs-rules.ts`, `sdk/src/docs-templates.ts`, `sdk/src/docs-page-shapes.ts`, `sdk/src/doc-generator-contracts.ts`, `sdk/src/contracts.ts`
- `sdk/src/types/docs.ts`, `sdk/src/types/docs-catalog.ts`, `sdk/src/exhibits/schemas.ts`, `sdk/src/exhibits/definitions/{diagrams,explanation,code}.ts`
- `apps/api/src/modules/docs/{docs.content-contracts.ts,docs.catalog.ts,docs.catalog-labels.ts,docs.generators.ts,docs.routes.ts}`
- `src/features/docs/{docs-page-view.ts,docs-catalog.ts,docs-tiers.ts,docs-units.ts,docs-unit-data.ts,docs-tree.ts,docs-markdown.ts}`
- `src/features/docs/components/{docs-shell.tsx,docs-data.tsx,docs-reference.tsx,docs-code-panel.tsx,docs-fields.tsx,docs-section-body.tsx,docs-set-view.tsx,docs-set-menu.tsx,docs-menu-active-scroll.tsx,docs-reader-header.tsx,docs-about-page.tsx,docs-page-actions.tsx,docs-mode-toggle.tsx,docs-exhibit.tsx,docs-api-explorer.tsx,docs-project-block.tsx,docs-mobile.tsx,docs-why-panel.tsx}`
- `src/app/(app)/projects/[projectId]/docs/{page.tsx,[...key]/page.tsx,products/[productKey]/page.tsx,products/[productKey]/[setKey]/page.tsx,sets/[setKey]/page.tsx,maintain/page.tsx}`, `src/app/(app)/docs/page.tsx`, `src/app/api/projects/[projectId]/docs/markdown/[...key]/route.ts`, `src/features/exhibits/{registry.ts,renderers/states.tsx,renderers/sequence.tsx,renderers/steps.tsx}`, `package.json`

### Unverified / Inferred Items

- **Bundlephobia API (`bundlephobia.com/api/size`):** Returned `403 Forbidden` from this host; exact distributed bundle raw/gzip sizes were measured directly from npm registry tarballs instead (`@markdoc/markdoc` `dist/index.mjs`, `dist/react.js`; `fumadocs-core/dist/toc.js`; `@scalar/api-reference-react/dist/index.js`).
- **Stripe client-side scroll/fetch mechanics:** Live Stripe HTML (`data-type="multi-page-reference"`, 3-section SSR windows) and `.md` endpoints were directly inspected; client-side `IntersectionObserver` scroll-fetching and `history.replaceState` timing inside Stripe's compiled JS bundles were not executed in a headless browser and are marked **[inferred]**.
