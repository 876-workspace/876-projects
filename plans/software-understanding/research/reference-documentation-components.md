# Reference documentation components: 876 Projects vs Stripe

> Research report for PROJ-132. Updates the earlier Stripe research (`plans/stripe-style-documentation/research/`, 2026-11-16) against the current 876 Projects reader in `/root/projects/876-projects` and Billing OpenAPI setup in `/root/projects/876`.

## Outcome

876 Projects already closed most of the big structural gaps found in the November 2026 audit. The reader now has a three-pane reference layout (`DocsShell`), continuous scrolling with URL sync (`DocsContinuousReader`, `DocsScrollProvider`), expandable nested parameters with "More parameters" (`DocsParameterList`), a sticky code panel with synced language tabs (`DocsCodePanel`), `Copy as Markdown`, `View as Markdown`, `llms.txt`, and 28 validated Markdoc tags (`sdk/src/docs-markdoc/schema.ts`).

The remaining gap between 876 and Stripe is now polish, discovery, and source metadata:

1. **Reader gaps:** Code blocks have no syntax highlighting, search is a full-page form with no keyboard modal, parameters lack per-row anchor links and conditional badges, resource pages lack an `Endpoints` / `Events` summary card, and phones lose the section picker in continuous mode.
2. **Content and spec gaps:** Billing's OpenAPI contract (`apps/billing-api/contracts/v1/openapi.json`) has **3 descriptions** and **0 examples** across **20,826 property entries**. Without descriptions, examples, and primary-field markers in the spec, even a Stripe-grade reader looks empty.
3. **Open-source recommendation:** Keep our Markdoc + Next.js reader. Add **Shiki** for server-rendered syntax highlighting, keep **TypeDoc** and **`zod-openapi`**, and adopt **Hey API** (or OpenAPI-to-TS generation) so one Zod `.meta({ description, example })` definition feeds OpenAPI, SDK types, and docs. Skip Scalar, Redoc, Fumadocs layouts, and API Extractor.

---

## 1. Stripe reference components vs 876 reader (desktop)

We inspected Stripe's live reference pages (`docs.stripe.com/api/customers/update`, `/api/customers/create`, `/api/customers`, `/api/payment_methods`, `/api/v2/core/events`, `docs.stripe.com/js`, `stripe/stripe-node`, and Stripe's mobile SDK references) against `/root/projects/876-projects/src/features/docs/` and `sdk/src/docs-markdoc/schema.ts`.

### How Stripe splits API, Node.js, Web, and Mobile references

- **HTTP API + Node.js SDK share one site:** `stripe/stripe-node` (`README.md`) has no separate API site. It links straight to `https://stripe.com/docs/api?lang=node`. Node.js snippets live in the API reference's language picker, while TypeScript types and JSDoc live in `src/resources/*.ts`.
- **Stripe.js (`docs.stripe.com/js`)** uses its own reference shell with action-verb sidebar labels ("Create an Elements object"), method signatures, nested options, and code examples. Our `typedoc` renderer (`DocsReference` in `src/features/docs/components/docs-reference.tsx`) shows raw symbol names and flattens nested options into dotted keys (`extractFlattenedParameters` in `mcp/src/docs-collectors.ts`).
- **Mobile SDKs split guides from class references:** Guides live on `docs.stripe.com/sdks/ios`, `/sdks/android`, and `/sdks/react-native`. Class references live on `stripe.dev` using native generators: Apple DocC for `stripe-ios`, Kotlin Dokka for `stripe-android`, and Jazzy for `stripe-terminal-ios`. 876 does not need to build DocC/Dokka equivalents inside the web reader.

### Component-by-component comparison (desktop)

| Stripe component | Observed on Stripe | 876 matching component | Status | Exact gap |
| --- | --- | --- | --- | --- |
| **Sidebar** | Collapsible category groups (`docs-apiref-sidebar-navigation-group-*`), active resource expands its operations, `v2` badges on v2 resources, no HTTP methods in menu. | `DocsSetMenuNav` (`src/features/docs/components/docs-set-menu.tsx`), `DocsLayerNav` (`docs-layer-nav.tsx`). | Partial | Groups cannot collapse/expand; no inline `v2` or `Preview` badges; search trigger sits in top header, not pinned at top of sidebar. |
| **Section picker on phones** | Responsive collapse at `<= 1000px` / `<= 800px` media queries (exact drawer/picker behavior is JS-hydrated: UNVERIFIED). | `DocsShell` `<details>Pages</details>` (`docs-shell.tsx`), `DocsMobileSections` (`docs-mobile.tsx`). | Partial | `DocsMobileSections` is skipped on continuous reference pages (`src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`); `Pages` scrolls away instead of staying sticky. |
| **Method and path** | Colored verb + slash-wrapped path (`/<wbr/>v1/<wbr/>customers`) beside title and in code panel. | `DocsEndpointCall` (`docs-reference.tsx`), `Endpoint` (`markdoc/components/api-tags.tsx`), `DocsCodePanel` (`docs-code-panel.tsx`). | Matches | Minor: generated OpenAPI operations (`docs-reference.tsx`) render plain muted `<code>` without colored method pills; `break-all` can split words mid-segment instead of at `/`. |
| **Parameter row** | Name, type, description, default, enum list with per-value meanings. Absence means optional (no `"Optional"` noise). | `DocsParameterList` (`docs-parameter-list.tsx`), `Attribute` (`markdoc/components/attribute-tags.tsx`). | Partial | Prints `"Optional"` on every optional parameter; OpenAPI enum extractor (`schemaToParameterRows`) drops enum descriptions (`meaning: null`); field-level `example` values are not shown on rows. |
| **Required and conditional badges** | `Required`, `Nullable`, `Expandable`, plus conditional text badges (`Required if calculating taxes`, `Recommended if calculating taxes`). | `ParameterNodeItem` (`docs-parameter-list.tsx`), `Attribute` (`markdoc/components/attribute-tags.tsx`), `attributeAttributesSchema` (`sdk/src/docs-markdoc/schema.ts`). | Partial | No conditional badge support (`requiredIf` / `recommendedIf`). `includable` exists on Markdoc `Attribute` but not on `DocsParameterRow` (`docs-page-view.ts`). |
| **Expandable child parameters** | `Show child parameters` button (`subfields-btn`) and `Expand all` (`toggle-all`). | `DocsParameterList` (`docs-parameter-list.tsx`), `AttributeList` (`markdoc/components/attribute-tags.tsx`). | Matches | Both per-node expand and `Expand all` exist up to depth 8. Minor: Stripe also places `Expand all` inside the `More parameters` heading row. |
| **"More parameters" / "More attributes"** | Primary fields shown first via `x-stripeMostCommon`; secondary fields collapsed under `More parameters` / `More attributes`. | `DocsParameterList` (`docs-parameter-list.tsx`), `AttributeList` (`markdoc/components/attribute-tags.tsx`). | Partial | Reader UI works (`secondary` / `x-secondary`), but our OpenAPI emitters never set `x-secondary` or `x-most-common`, so every field shows above the fold. |
| **Returns** | Short plain-English prose ("Returns the customer object… Raises an error if…") linking to object schema and `/api/errors` (v2 adds inline `Error Codes`). | `Returns` (`markdoc/components/api-tags.tsx`), `DocsReference` `Responses` `<details>` (`docs-reference.tsx`). | Partial | Generated OpenAPI renders stacked `<details>` boxes titled `Responses` (`1 success · 1 error cases`) instead of concise `Returns` prose with a direct link to the returned object. |
| **Code panel (language picker, copy, open, ask AI)** | Syntax-highlighted request, language switcher, `copy-btn`, external-open button (`fence-header-icons`), interactive tokens (`sn-token-provider`, `keytoken-secret`), `Ask AI` / `Ask about this section`. | `DocsCodePanel` & `DocsFollowingCodePanel` (`docs-code-panel.tsx`), `CodeTabs` & `CodeBlock` (`markdoc/components/code-tags.tsx`). | Partial | **No syntax highlighting** (plain `<pre><code>`); no Open/Run action; no Ask AI button; no interactive token pills; OpenAPI generates only `curl` unless `x-sdk-methods` is supplied. |
| **Response panel with hover links** | Stacked syntax-highlighted JSON response with Copy button (key hover links are client-JS hydrated: UNVERIFIED in static HTML). | `DocsCodePanel` (`docs-code-panel.tsx`). | Partial | Monochrome `<pre><code>` (no syntax highlighting) and no interactive JSON-key-to-attribute hover links. |
| **Copy for LLM** | Per-section `Copy for LLM` button beside `Ask about this section` and `View as Markdown`. | `DocsPageActions` (`docs-page-actions.tsx`), `docsPageMarkdown` (`docs-markdown.ts`). | Matches | Labelled `Copy as Markdown` and attached per page (`DocsDetail`), not per operation inside a multi-operation OpenAPI page. |
| **View as Markdown** | Per-section `View as Markdown`, `.md` suffix on any page URL, `llms.txt` index. | `DocsPageActions` (`docs-page-actions.tsx`), `/api/projects/[projectId]/docs/markdown/[...key]/route.ts`, `buildDocsLlmsTxt` (`docs-llms-txt.ts`). | Matches | Served under `/api/projects/:id/docs/markdown/...md` instead of `<page-url>.md` or `Accept: text/markdown` content negotiation. |
| **Endpoints and events tabs** | Resource overview right column lists clickable `Endpoints` (method + path + title) and `Event` items (`customer.created`, `customer.deleted`) linking to event types (tab toggle JS: UNVERIFIED). | None (`DocsReference` jumps straight to objects/operations; `sdk/src/docs-markdoc/schema.ts` has no `event` tag). | Missing | No resource-level `Endpoints` quick-jump card and no `Events` tab or webhook event reference renderer. |
| **Preview labels** | Inline `Preview feature` pills on attributes, `v1`/`v2` version pills (`version-label`) on headings and sidebar items. | `Callout` `type="preview"` (`markdoc/components/guide-tags.tsx`). | Partial | Only exists as a block callout. No inline `Preview` or version pill on sidebar items, headings, `Endpoint`, `Method`, or `Attribute`. |
| **Anchors** | Hover/click link icon (`element-link`) on every parameter, attribute, and heading. | `DocsSectionHeading` (`docs-detail.tsx`), `DocsScrollSection` (`docs-scroll-context.tsx`). | Partial | Headings and operations have `#id` anchors, but parameter/attribute rows in `DocsParameterList` and `Attribute` have no permalink anchor button or click-to-copy link. |
| **Search** | `Find anything /` button opening an instant keyboard search modal (Algolia; modal runtime: UNVERIFIED). | `DocsSearchForm` (`docs-shell.tsx`). | Partial | Plain `<form method="get">` full-page reload. No `/` or `⌘K` instant command palette (even though `cmdk` is already installed in `package.json`). |
| **Settings** | API version selector pill (e.g. `2026-11-18.endive`), language preference, country/locale footer selectors (popover runtimes: UNVERIFIED). | `DocsLayerToggle` (`docs-layer-toggle.tsx`), `localStorage['docs.codeLanguage']`. | Partial | Has `Using it / How it's built` toggle and saved code language, but no API version picker, code-wrap toggle, or compact docs settings menu. |

---

## 2. Phone layout comparison

876 already follows a single-data-model rule (`src/features/docs/mobile-consumption.md`): mobile reads the exact same API payloads and protects bottom safe-area insets (`pb-[calc(env(safe-area-inset-bottom)+4rem)]` in `DocsShell`). It collapses the sidebar below `1024px` (`lg`) and stacks the code panel inline below `1280px` (`xl`).

Stripe's reference CSS (`docs.stripe.com/api/customers/update`) shifts breakpoints at `1000px`, `850px`, and `800px`, and removes `max-height` caps on stacked code blocks (`AsideContentStackWithResponse > *:first-child pre { max-height: none !important }`) so phones do not trap vertical scrolling inside tiny code boxes. (Stripe's JS-hydrated mobile drawer and section picker interactions were not executed in a browser and are marked UNVERIFIED.)

| Phone layout area | 876 current behavior (`src/features/docs/`) | Status | Exact gap on phones (375–430px) |
| --- | --- | --- | --- |
| **Top header bar** | `DocsReaderHeader` (`docs-reader-header.tsx`) stacks breadcrumb + `DocsSetSwitcher`, `DocsLayerToggle` + `Maintain`, and full-width `DocsSearchForm`. | Partial | Not sticky, and three wrapped rows take ~120px above the title before reading starts. |
| **Page & section picker** | `DocsShell` (`docs-shell.tsx`) renders an inline `<details>Pages</details>`; `DocsMobileSections` (`docs-mobile.tsx`) renders `On this page` only when `!continuous` (`page.tsx`). | Missing (continuous) / Partial (guides) | On API/SDK continuous pages, there is **no** section picker at all; `Pages` scrolls out of sight after the first operation. Needs a single sticky top bar showing the active section (`Update a customer ▾`) that opens the nav/section sheet. |
| **Stacked code panel** | `DocsCodePanel` renders inline via `xl:hidden` (`docs-detail.tsx`, `docs-reference.tsx`, `code-tags.tsx`) with `max-h-[60svh]` / `max-h-[40svh]` and `overflow-auto`. | Partial | `max-h-[60svh]` on a stacked phone block creates a nested vertical scroll trap; code is monochrome (no syntax highlighting). Remove vertical height cap on `< xl` stacked panels (keep horizontal scroll only). |
| **Nested parameter rows** | `ParameterNodeItem` (`docs-parameter-list.tsx`) applies both `paddingLeft: depth * 1.25rem` AND nested `<ul>` `ml-2 pl-3`. | Partial | Double indentation wastes ~120px+ of width at depth 3–4 on a 375px phone, crushing descriptions into narrow columns. Cap mobile indent (e.g., flat `pl-3` border-left per level without multiplying `paddingLeft`). |
| **Method, path, and field names** | `break-all` on paths, parameter names, and types (`docs-code-panel.tsx`, `docs-parameter-list.tsx`). | Partial | Breaks identifiers mid-word (`custome` / `rId`). Use `<wbr/>` after `/`, `.`, and `_` with `overflow-wrap: break-word`. |
| **Page actions** | `DocsPageActions` (`docs-page-actions.tsx`) places `Copy as Markdown` and `View as Markdown` beside the title. | Matches | Works cleanly; on phones, a compact single-row action bar or icon menu saves space. |
| **Tables** | `ReferenceTable` (`docs-reference.tsx`) and `MarkdocTable` (`markdoc/components/primitives.tsx`) wrap tables in `overflow-x-auto`. | Matches | Safe against horizontal page overflow; adding a subtle edge fade would signal scrollability. |

---

## 3. How Stripe keeps SDK types and reference text in sync (and what is not public)

Public evidence from `https://github.com/stripe/openapi` and `https://github.com/stripe/stripe-node` shows a single-specification pipeline:

1. **One annotated OpenAPI spec (`stripe/openapi`):** Stripe publishes GA specs (`/latest/openapi.spec3.{json,yaml}` and `openapi.spec3.sdk.{json,yaml}` covering v1 + v2), public preview specs (`/preview/`), and legacy v1 specs + sample JSON fixtures (`/openapi/spec3.sdk.yaml`, `/openapi/fixtures3.json`).
2. **Vendor extensions carry docs and SDK metadata together:** Inspecting `openapi/spec3.sdk.yaml` reveals ten custom `x-*` extensions:
   - `x-stripeResource` — SDK class name, collection class, polymorphic groups.
   - `x-stripeOperations` — maps each resource method (`retrieve`, `delete`, custom actions) to HTTP method and path.
   - `x-stripeMostCommon` — lists the primary fields shown above the fold; everything else folds into `More parameters` / `More attributes`.
   - `x-stripeEnum` — stores `kind: closed` and a `description` per enum value.
   - `x-stripeEvent` — links webhook event names (`account.application.authorized`) to descriptions and payload schemas.
   - `x-expandableFields` & `x-expansionResources` — marks expandable IDs and their target object `$ref`s.
   - `x-resourceId` — links each schema to its sample JSON in `fixtures3.json`.
   - `x-stableId`, `x-stripeBypassValidation` — internal stability and validation hints.
3. **Direct proof of shared prose:** `stripe/stripe-node` pins the spec release in `OPENAPI_VERSION` (`v2602`) and generator commit in `CODEGEN_VERSION` (`f3581f76...`). Every resource file (`src/resources/Customers.ts`) starts with `// File generated from our OpenAPI spec`. The JSDoc comment on `CustomerResource.update()` in `Customers.ts` matches `https://docs.stripe.com/api/customers/update.md` word for word ("This retry doesn't count as an automatic retry… Changing the default_source for a customer doesn't trigger this behavior.").

### What is NOT public

- **Upstream source-of-truth definitions:** Stripe's internal server definitions that generate `openapi.spec3*.json` are private.
- **The code generator itself:** `stripe/openapi/README.md` states explicitly: *"The specs provided in this repository do not explicitly target openapi-generator. They are instead generated via a custom closed-source generator."*
- **The docs site compiler and authored Markdoc overlays:** Conditional badges (like `"Required if calculating taxes"`), multi-step request prerequisites (`createCustomer`), runnable Workbench/Shell templates, and hand-written guides are assembled by Stripe's internal docs platform, not published in `stripe/openapi`.
- **Internal/private-preview schemas and live fixture synthesis:** Only GA and public preview specs ship in `/latest/` and `/preview/`.

---

## 4. Open-source building blocks evaluation

Every license below was read directly from the repository's own `LICENSE` file. Latest releases were checked on the npm registry on 2026-11-24.

| Tool | License (primary `LICENSE` URL) | Usable without owning our routing & storage? | Server rendered (SSR/RSC)? | Latest release (npm) | Recommendation |
| --- | --- | --- | --- | --- | --- |
| **Fumadocs Core** | MIT ([LICENSE](https://github.com/fuma-nama/fumadocs/blob/main/LICENSE)) | **Yes** — headless subpath exports (`./toc`, `./breadcrumb`, `./search`, `./highlight`). | **Yes** (RSC-ready) | `fumadocs-core@16.19.7` (2026-11-22) | **Copy the idea** — we already built scroll-spy, TOC, and breadcrumbs; avoid adding a framework layer. |
| **Fumadocs UI** | MIT ([LICENSE](https://github.com/fuma-nama/fumadocs/blob/main/LICENSE)) | **No** for full layouts (expects `RootProvider` + Fumadocs CSS); **Yes** if copying isolated components. | **Yes** (RSC-ready, e.g. `codeblock.rsc`) | `fumadocs-ui@16.19.7` (2026-11-22) | **Copy the idea** — borrow its search dialog and code-frame UX using our existing `cmdk` and Tailwind. |
| **Fumadocs OpenAPI** | MIT ([LICENSE](https://github.com/fuma-nama/fumadocs/blob/main/LICENSE)) | **Yes** — pass any OpenAPI doc to its server helper and render operation UI inside our route, but styling assumes Fumadocs UI. | **Yes** (RSC) | `fumadocs-openapi@12.6.7` (2026-11-21) | **Copy the idea** — keep our Markdoc + `DocsContinuousReader` + `Using it / How it's built` shell; borrow multi-language request-snippet generation ideas. |
| **Fumadocs TypeScript** | MIT ([LICENSE](https://github.com/fuma-nama/fumadocs/blob/main/LICENSE)) | **Yes** — programmatic TS compiler extractor (`packages/typescript/src/index.ts`). | **Yes** (server/build time) | `fumadocs-typescript@5.6.2` (2026-11-16) | **Skip** — duplicates `collectTypedoc` in `mcp/src/docs-collectors.ts`. |
| **Scalar** | MIT ([LICENSE](https://github.com/scalar/scalar/blob/main/LICENSE)) | **Yes (widget only)** — embeds via `<ApiReferenceReact configuration={...} />`, but owns its entire internal sidebar, search, and Vue UI. | **No** (`ApiReferenceReact.tsx` is `'use client'` + `useEffect` mounting Vue into a `div`) | `@scalar/api-reference@1.83.0`, `@scalar/api-reference-react@0.9.96` (2026-11-22) | **Skip** for main reader (breaks SSR and continuous reader). Optional later drop-in replacement for `DocsApiExplorer` (`swagger-ui-react`). |
| **Redoc** | MIT ([LICENSE](https://github.com/Redocly/redoc/blob/main/LICENSE)) | **Yes (widget only)** — `<RedocStandalone spec={...} />` renders inside a route, but owns its own 3-pane layout, navigation, and `styled-components`. | **Partial** — legacy React SSR (`prepareApiDocs` + `ServerStyleSheet`), **not** App Router RSC-native | `redoc@3.2.0` (2026-11-19) | **Skip** — conflicts with Next.js App Router RSC, Tailwind, and our unified Markdoc shell. |
| **TypeDoc** | Apache-2.0 ([LICENSE](https://github.com/TypeStrong/typedoc/blob/master/LICENSE)) | **Yes** — CLI/Node API emits JSON (`typedoc.json`); our reader owns all rendering. | **N/A** (build-time extractor; server renders JSON) | `typedoc@0.28.20` (2026-07-05) | **Use** — already wired into `collectTypedoc` (`mcp/src/docs-collectors.ts`). |
| **API Extractor** | MIT ([LICENSE](https://github.com/microsoft/rushstack/blob/main/apps/api-extractor/LICENSE)) | **Yes** — build-time CLI producing `.api.md` surface snapshots and `.api.json` doc models. | **N/A** (build-time CLI) | `@microsoft/api-extractor@7.60.1` (2026-10-30) | **Skip** for docs (TypeDoc covers it). Revisit only if we want strict breaking-change `.api.md` gates on published SDKs. |
| **Shiki** | MIT ([LICENSE](https://github.com/shikijs/shiki/blob/main/LICENSE)) | **Yes** — pure `codeToHtml` / `codeToHast` function on any code string. | **Yes** (server-rendered, zero client JS) | `shiki@4.6.0` (2026-11-02) | **Use** — direct fix for monochrome `DocsCodePanel`, `CodeBlock`, `CodeTabs`, and `MarkdocPre`. Highlight on the server (including in `/docs/fragment`). |
| **Expressive Code** | MIT ([LICENSE](https://github.com/expressive-code/expressive-code/blob/main/LICENSE)) | **Yes** — `@expressive-code/core` `ExpressiveCodeEngine.render()` outputs static HAST + CSS. | **Yes** | `expressive-code@0.44.4` (2026-11-17) | **Copy the idea** — `shiki` inside our existing `DocsCodePanel` / `CodeTabs` is lighter and keeps our design tokens intact. |
| **Hey API** | MIT ([LICENSE](https://github.com/hey-api/openapi-ts/blob/main/LICENSE)) | **Yes** — build-time CLI generating TS types, SDK clients, and validators from OpenAPI. | **N/A** (build-time codegen) | `@hey-api/openapi-ts@0.99.0` (2026-06-22) | **Use** — generate SDK types (with JSDoc from OpenAPI `description`) and client bindings from `openapi.json` so types and docs never drift. |
| **Zod to OpenAPI (`zod-openapi`)** | MIT ([LICENSE](https://github.com/samchungy/zod-openapi/blob/master/LICENSE)) | **Yes** — reads Zod v4's native `.meta()` without monkey-patching; outputs OpenAPI 3.1 JSON. | **N/A** (schema/build time) | `zod-openapi@6.0.2` (2026-08-31) | **Use** — already installed (`6.0.1`) in `apps/billing-api/src/http/openapi/registry.ts`. |
| **Zod to OpenAPI (`@asteasolutions/zod-to-openapi`)** | MIT ([LICENSE](https://github.com/asteasolutions/zod-to-openapi/blob/master/LICENSE)) | **Yes** — requires `extendZodWithOpenApi(z)` and `.openapi(...)` calls. | **N/A** (schema/build time) | `@asteasolutions/zod-to-openapi@9.1.0` (2026-07-19) | **Skip** — redundant with `zod-openapi` v6, which needs no monkey-patching on Zod v4. |

---

## 5. Shared descriptions and examples from Zod to OpenAPI, SDK types, and docs

### Why Billing currently has 3 descriptions and 0 examples

Inspecting `/root/projects/876` revealed the exact cause:

- `apps/billing-api/contracts/v1/openapi.json` (OpenAPI 3.1.0, 490 paths, 101 component schemas) has **20,826 property entries**. Only **3** have a `description` (`CustomFieldCreateParams.resource`, `CustomFieldReorderParams.resource`, `CustomFieldValuesUpdateParams.resource`) and **0** have `example` or `examples`.
- **Three disconnected copies of every shape exist:**
  1. Hand-written TypeScript interfaces in `packages/billing/src/types/customer.ts` (`Customer`, `CustomerCreateParams`, etc.) carry good JSDoc descriptions, but produce zero OpenAPI output.
  2. Zod v4 response schemas in `packages/billing/src/types/customer.schema.ts` (`CustomerSchema`) use `satisfies z.ZodType<Customer>` with **zero** `.meta()` or `.describe()` calls.
  3. Express route schemas in `apps/billing-api/src/modules/customers/customers.schemas.ts` (`customerSchema`, `customerCreateBodySchema`, `customerUpdateBodySchema`) redefine the same fields a third time—also with **zero** `.meta()` or `.describe()` calls—and pass them to `createApiRouter` (`apps/billing-api/src/http/api-router.ts`) and `createDocument` (`apps/billing-api/src/http/openapi/registry.ts`).
- **Frozen v1 compatibility overrides hide live Zod metadata:** `apps/billing-api/src/http/openapi/v1-contract.ts` (`renderV1OperationCompatibility`, `v1Schema`, `applyV1ComponentCompatibility`) replaces live Zod output with frozen FastAPI-era JSON Schema from `v1-contract.generated.ts` unless a route sets `v1Contract: 'route'` (as `customers.routes.ts` already does on `GET /customers` and `POST /customers`).

### The smallest mechanism (zero new runtime dependencies)

Both `packages/billing/package.json` and `apps/billing-api/package.json` already run **`zod@4.4.3`**, and `apps/billing-api` already runs **`zod-openapi@6.0.1`**. Zod v4 supports `.meta({ description, example })` natively, and `zod-openapi` v6 emits those exact keys into OpenAPI 3.1 without monkey-patching.

1. **Add a 10-line typed helper in `packages/billing/src/types/doc-field.ts`:**
   ```ts
   export function docField<T extends z.ZodType>(
     schema: T,
     meta: {
       description: string
       example: unknown
       secondary?: boolean
       enumDescriptions?: Record<string, string>
     }
   ): T {
     return schema.meta({
       description: meta.description,
       example: meta.example,
       ...(meta.secondary ? { 'x-secondary': true } : {}),
       ...(meta.enumDescriptions
         ? { 'x-enum-descriptions': meta.enumDescriptions }
         : {}),
     }) as T
   }
   ```
   TypeScript enforces both `description` and `example` on every wrapped field, with zero extra dependencies in `@876/billing`.
2. **Make `packages/billing/src/types/*.schema.ts` the one schema owner:** Express routes (`apps/billing-api/src/modules/*/*.routes.ts`) import request/response schemas from `@876/billing` (or shared modules) and opt updated routes into `v1Contract: 'route'` so `v1-contract.ts` stops overwriting live Zod metadata.
3. **One source feeds all three outputs:**
   - **OpenAPI:** `buildOpenApiDocument` (`apps/billing-api/src/http/openapi/registry.ts`) automatically emits `description`, `example`, `x-secondary`, and `x-enum-descriptions` into `contracts/v1/openapi.json`.
   - **876 Docs:** `collectOpenApi` (`mcp/src/docs-collectors.ts`) preserves the document, and `DocsReference` (`schemaToParameterRows` and `buildSchemaSample` in `src/features/docs/components/docs-reference.tsx`) already reads `description`, `example`, and `x-secondary`. Add ~10 lines to read `x-enum-descriptions` and render `example` on parameter rows.
   - **SDK types + IDE hover:** Run `@hey-api/openapi-ts` (types-only plugin, build-time) against `contracts/v1/openapi.json` to emit `.d.ts` interfaces with `/** description */` JSDoc comments—replacing hand-duplicated interfaces resource by resource. Until a resource migrates, keep `satisfies z.ZodType<T>` so runtime schemas stay type-checked against existing interfaces.

### The check that fails on undocumented new public fields

Extend `apps/billing-api/scripts/check_express_contract.ts` (already wired into `pnpm --filter @876/billing-api api:contract:check`), which already loads both the committed baseline `expected` (`contracts/v1/openapi.json`) and live `actual` (`buildOpenApiDocument({ registry: 'public' })`):

1. Walk every property in `actual` across path/query/header parameters, `requestBody` schemas, `2xx` responses, and `components.schemas`. Key each field stably (for example `POST /customers::req::email` or `components.Customer::taxRegistrationNumber`).
2. Compare against `expected`:
   - **New field rule (hard fail):** Any property key in `actual` that is absent from `expected` fails CI (`process.exitCode = 1`) unless it has a non-empty `description` of at least 4 words AND an `example` (or `examples[0]`, or a single `const` / 1-value `enum` literal).
   - **No-regression rule (hard fail):** Any existing property that already has a `description` or `example` in `expected` must never lose it.
   - **Legacy grandfathering (ratchet):** Existing undocumented fields in `expected` do not block unrelated PRs, while the undocumented count can only go down.
3. Print actionable failure output: `MISSING DOCS: POST /customers -> requestBody.taxRegistrationNumber (missing description, example). Fix: wrap the field with docField(schema, { description, example }) or .meta({ description, example }).`

---

## 6. Ranked gap table

| Rank | Gap | Effort | Depends on | Decision |
| --- | --- | --- | --- | --- |
| 1 | **Server-rendered syntax highlighting with Shiki** in `DocsCodePanel`, `CodeBlock`, `CodeTabs`, `MarkdocPre`, and `/docs/fragment` | Small | Reader | **Include now** |
| 2 | **Zod `.meta({ description, example })` + ratchet check** in `check_express_contract.ts` (plus `v1Contract: 'route'` migration) | Small | Content | **Include now** |
| 3 | **Instant keyboard search modal (`/` and `⌘K`)** using already-installed `cmdk` over `/docs/search` | Small | Reader | **Include now** |
| 4 | **Phone continuous-mode sticky section picker** + removing `max-h-[60svh]` scroll traps and double indent on `< xl` | Small | Reader | **Include now** |
| 5 | **Parameter row polish:** drop `"Optional"` noise, add per-row `#anchor` copy button, render field `example` + `x-enum-descriptions` meanings, add conditional badge (`requiredIf` / `recommendedIf`) | Small | Reader + Content | **Include now** |
| 6 | **Primary vs "More parameters" spec wiring** (`x-secondary` / `x-most-common`) so OpenAPI ops collapse secondary fields | Small | Content | **Include now** |
| 7 | **Generated SDK snippets alongside `curl`** in `buildOpenApiOperationExamples` (Node/TS SDK calls from OpenAPI + TypeDoc) | Medium | Reader + Content | **Include now** |
| 8 | **Resource overview card with `Endpoints` quick-jump list and `Events` tab** (plus Markdoc `event` tag / event collector) | Medium | Reader + Content | **Include now** |
| 9 | **Concise `Returns` presentation** on OpenAPI operations (prose + link to object schema & `/api/errors` instead of heavy `<details>` boxes) | Small | Reader | **Include now** |
| 10 | **Collapsible sidebar groups + inline `Preview` / version pills** on sidebar items, headings, endpoints, and attributes | Small | Reader + Content | **Include now** |
| 11 | **Generate SDK TypeScript types with JSDoc from OpenAPI** using `@hey-api/openapi-ts` to end `*.ts` vs `*.schema.ts` duplication | Medium | Content | **Later** |
| 12 | **Per-operation `Copy for LLM` / `View as Markdown`** on multi-operation pages + `<page-url>.md` / `Accept: text/markdown` route | Small | Reader | **Later** |
| 13 | **Reference settings popover** (API version selector, line-wrap toggle, theme shortcut) | Medium | Reader | **Later** |
| 14 | **Response JSON key hover links** highlighting or jumping to matching attribute definitions | Medium | Reader | **Later** |
| 15 | **Code panel `Ask AI` / `Ask about this section` and `Open in Workbench / Shell` runner** | Large | Reader + Platform | **Later** |
| 16 | **Interactive token pills (`sk_test_...`, `{{CUSTOMER_ID}}`)** inside request code blocks | Medium | Reader | **Drop** (low value until live sandbox exists) |
| 17 | **Replacing our reader with Scalar, Redoc, or Fumadocs layouts** | Large | Reader | **Drop** (breaks SSR/RSC, Markdoc, and `Using it / How it's built`) |
| 18 | **Native DocC / Dokka mobile SDK renderers** inside 876 Projects | Large | Reader | **Drop** (even Stripe hosts these separately on `stripe.dev`) |

---

## Unverified and gaps we could not confirm

The following Stripe behaviors require client-side JavaScript execution in a real browser and were **not** present in static HTTP SSR HTML fetches; they are marked **UNVERIFIED**:

1. **Stripe response panel hover links:** Static HTML for `https://docs.stripe.com/api/customers/update` renders response JSON keys as syntax-highlighted `<span>` tokens with no `<a>` tags. Any hover-link or tooltip linking response keys back to attributes is client-JS hydrated (UNVERIFIED).
2. **Stripe phone navigation drawer & floating section picker:** Responsive breakpoints (`800px`, `850px`, `1000px`) and stacked `AsideContentStack` CSS were verified in `<style>` blocks, but the interactive mobile menu/section picker DOM is client-JS rendered (UNVERIFIED).
3. **Stripe `Endpoints` / `Events` tab toggle runtime:** On `https://docs.stripe.com/api/customers`, static HTML verified the `Endpoints` list (`aria-label="Endpoints"`) and embedded Markdoc `Event` tags (`customer.created`, `customer.deleted`), but switching between `Endpoints` and `Events` tabs is client-JS hydrated (UNVERIFIED).
4. **Stripe Search modal (`Find anything /`), `Ask AI` drawer, `Settings` / API version popover, and `fence-header-icons` external-open tooltip:** Trigger buttons were verified in static HTML; opened modal/popover contents are client-JS hydrated (UNVERIFIED).
5. **Stripe.js (`https://docs.stripe.com/js`) visual DOM:** Static HTML is a 2.2 MB client-hydrated app shell; content structure was verified via `https://docs.stripe.com/js.md`, not rendered DOM (interactive UI: UNVERIFIED).

---

## Sources

### External primary sources (opened directly)

- Stripe API Reference — Update a customer: https://docs.stripe.com/api/customers/update and https://docs.stripe.com/api/customers/update.md
- Stripe API Reference — Create a customer: https://docs.stripe.com/api/customers/create
- Stripe API Reference — Customers resource: https://docs.stripe.com/api/customers
- Stripe API Reference — Payment Methods: https://docs.stripe.com/api/payment_methods
- Stripe API Reference — v2 Events: https://docs.stripe.com/api/v2/core/events
- Stripe.js Reference: https://docs.stripe.com/js and https://docs.stripe.com/js.md
- Stripe SDKs & Mobile SDK References: https://docs.stripe.com/sdks, https://docs.stripe.com/sdks/ios.md, https://stripe.dev/stripe-ios/stripe-payment-sheet/documentation/stripepaymentsheet/, https://stripe.dev/stripe-android/, https://stripe.dev/stripe-terminal-ios/docs/index.html
- Stripe OpenAPI Specification repository (`README.md`, `latest/README.md`, `openapi/spec3.sdk.yaml`): https://github.com/stripe/openapi
- Stripe Node.js SDK repository (`README.md`, `package.json`, `OPENAPI_VERSION`, `CODEGEN_VERSION`, `src/resources/Customers.ts`): https://github.com/stripe/stripe-node
- Fumadocs (`LICENSE`, `packages/core/package.json`, `packages/base-ui/package.json`, `packages/openapi/package.json`, `packages/typescript/package.json`): https://github.com/fuma-nama/fumadocs
- Scalar (`LICENSE`, `packages/api-reference-react/src/ApiReferenceReact.tsx`): https://github.com/scalar/scalar
- Redoc (`LICENSE`, `package.json`, `src/index.ts`, `src/RedocStandalone.tsx`): https://github.com/Redocly/redoc
- TypeDoc (`LICENSE`, `README.md`): https://github.com/TypeStrong/typedoc
- API Extractor (`apps/api-extractor/LICENSE`, `apps/api-extractor/README.md`): https://github.com/microsoft/rushstack
- Shiki (`LICENSE`, `README.md`): https://github.com/shikijs/shiki
- Expressive Code (`LICENSE`, `packages/@expressive-code/core/README.md`): https://github.com/expressive-code/expressive-code
- Hey API (`LICENSE`, `README.md`): https://github.com/hey-api/openapi-ts
- `zod-openapi` (`LICENSE`, `README.md`): https://github.com/samchungy/zod-openapi
- `@asteasolutions/zod-to-openapi` (`LICENSE`, `README.md`): https://github.com/asteasolutions/zod-to-openapi
- npm registry metadata (checked 2026-11-24): https://registry.npmjs.org/

### Internal codebase files inspected

- `/root/projects/876-projects/sdk/src/docs-markdoc/schema.ts`
- `/root/projects/876-projects/mcp/src/docs-collectors.ts`
- `/root/projects/876-projects/package.json`
- `/root/projects/876-projects/src/app/(app)/projects/[projectId]/docs/[...key]/page.tsx`
- `/root/projects/876-projects/src/features/docs/mobile-consumption.md`
- `/root/projects/876-projects/src/features/docs/docs-page-view.ts`
- `/root/projects/876-projects/src/features/docs/docs-markdown.ts`
- `/root/projects/876-projects/src/features/docs/docs-llms-txt.ts`
- `/root/projects/876-projects/src/features/docs/components/docs-shell.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-reader-header.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-set-menu.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-set-switcher.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-layer-nav.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-layer-toggle.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-mobile.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-toc.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-scroll-context.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-continuous-reader.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-detail.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-reference.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-parameter-list.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-code-panel.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-page-actions.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-operation-stream.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-api-explorer.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-error-catalog.tsx`
- `/root/projects/876-projects/src/features/docs/components/docs-section-body.tsx`
- `/root/projects/876-projects/src/features/docs/markdoc/components/api-tags.tsx`
- `/root/projects/876-projects/src/features/docs/markdoc/components/attribute-tags.tsx`
- `/root/projects/876-projects/src/features/docs/markdoc/components/code-tags.tsx`
- `/root/projects/876-projects/src/features/docs/markdoc/components/guide-tags.tsx`
- `/root/projects/876-projects/src/features/docs/markdoc/components/primitives.tsx`
- `/root/projects/876-projects/src/components/ui/components/markdown.tsx`
- `/root/projects/876/apps/billing-api/src/http/openapi/registry.ts`
- `/root/projects/876/apps/billing-api/src/http/openapi/v1-contract.ts`
- `/root/projects/876/apps/billing-api/src/http/api-router.ts`
- `/root/projects/876/apps/billing-api/scripts/check_express_contract.ts`
- `/root/projects/876/apps/billing-api/scripts/generate_v1_openapi_snapshot.ts`
- `/root/projects/876/apps/billing-api/contracts/v1/openapi.json`
- `/root/projects/876/apps/billing-api/src/modules/customers/customers.routes.ts`
- `/root/projects/876/apps/billing-api/src/modules/customers/customers.schemas.ts`
- `/root/projects/876/apps/billing-api/src/modules/customers/customers.docs.ts`
- `/root/projects/876/apps/billing-api/package.json`
- `/root/projects/876/packages/billing/package.json`
- `/root/projects/876/packages/billing/src/types/customer.ts`
- `/root/projects/876/packages/billing/src/types/customer.schema.ts`
- `/root/projects/876/packages/billing/src/types/invoice.schema.ts`
- `/root/projects/876/packages/billing/src/types/custom-field.schema.ts`
- `/root/projects/876/.projects-source/e3819721b0e370ad75343db71631cb0db321a6d4/plans/stripe-style-documentation/research/comparison.md`, `D-orchestrator-findings.md`, and `A-stripe-anatomy.md`
