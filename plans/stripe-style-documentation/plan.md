# Stripe-style documentation: reader, navigation and the writing standard

|          |                                                                                                                                                                                                                                                                                                                                                       |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status   | **Proposed 2026-11-16. Planning only; nothing is implemented in this run.** Decisions D01–D16 await the owner's review. Orchestration starts in a later session (`runbook.md`).                                                                                                                                                                         |
| Tracking | 876 Projects Issue **PROJ-238**, Run `imprun_b16a13df198c4cb39e2f725885e49582` (the research Run). The implementation Goal, Run, Steps and Briefs are created by the orchestrator at launch (`runbook.md` §2).                                                                                                                                           |
| Builds on | `plans/progressive-documentation-standard` (PR #126, merged 2026-11-14). Its decisions are cited as `PD-Dnn`. This plan amends PD-D25, PD-D27, PD-D28, PD-D31, PD-D34 and PD-D15, and finishes PD Phase 17.                                                                                                                                          |
| Inputs   | The owner's four screenshots of PROJ's Docs (2026-11-16); research reports A (Stripe anatomy, agy), B (peers and tooling, agy2), C (a standard any model can follow, agy3), D (orchestrator), Codex's plan (summarized in `research/comparison.md`), and the code map (`research/code-map.md`, agy3).                                                    |
| Branch   | `feature/stripe-style-documentation`, created by the orchestrator at launch from the base Phase 0 records (§9).                                                                                                                                                                                                                                         |
| Models   | **Every phase is done by Claude Opus**: the orchestrator and every worker or sub-agent (owner, 2026-11-16: "all phases will be completed by claude opus. I cannot afford to get this wrong."). No agy, Codex, Sonnet or free-model workers, and no fallback to them (`runbook.md` §4). The research inputs were produced partly by agy before this rule; Phase 0 re-checks every fact a brief relies on. |
| Out of scope | Rewriting any existing page (D02). Writing Invoice, Console or other product docs. MDX (D13). A docs playground. Docs versioning per release. The code-quality standard Codex proposed (a separate initiative, §11).                                                                                                                                 |

## 1. Summary

The owner reads Stripe's documentation easily and cannot read code. He wants every 876 product documented so he can understand what AI agents built, before Invoice moves into email, SMS, reminders, PDFs, branding, Google connection and authentication, "where the real integration and error boundaries start".

PROJ's Docs, after PR #126, still do not read like Stripe's:

- **The frame:** two breadcrumbs, the Project tabs, the project's work description and a second tab row sit above the content.
- **The sidebar:** a route inventory in capitals, with methods repeated and file names as titles.
- **The pages:** they show validation code and file paths, and "Not yet checked against the code" sits on every page.

All four reviews agree on the cause:

1. the decided structure (PD-D25, PD-D27, PD-D28) was never adopted for PROJ, because PD Phase 17 did not run;
2. the reader shows maintainer data;
3. templates describe fields instead of finished pages, and nothing checks titles or reader text;
4. requirement rules miss risky changes and produce one page per file.

This plan fixes those causes without rewriting a single existing page:

1. **A reader that looks like Stripe's.** One header and no Project frame (D03). Reference sets in three panes (D03). Nothing about verification for readers (D04). Every field in its tier (D05).
2. **Navigation in Stripe's language.** Computed operation labels ("Create an invoice") and resource groups. No methods, no capitals, no sideways scroll (D06). Only callable APIs in the API reference; web app routes and MCP elsewhere (D07). Real examples or none (D08).
3. **A standard any model can follow.** Stripe page shapes for every kind, a new `message` kind, and failure sections on integrations and guides (D10). One good and one bad example per kind. Deterministic checks on every `docs_write` that tell the writer how to fix the page (D09). Country scope and data handling (D15).
4. **Documentation where it matters most.** Risky changes owe pages at every depth, and one change can owe several pages, mapped to entities rather than files (D11).
5. **A clear division of work.** References generated; the implementing agent writes; the orchestrator names and places pages and writes critical concepts (D12). Where pages and Projects live (D14). No MDX (D13).
6. **PROJ adopted.** Products, placement and generated references, after the owner approves the manifest (D16).

## 2. Evidence

### 2.1 The owner's screenshots (2026-11-16), mapped to causes

| # | What the reader sees | Cause | Decision |
| - | -------------------- | ----- | -------- |
| R1 | App breadcrumb "Projects › Projects Community" and docs breadcrumb "Docs ▸ Projects Community ▸ API reference" | Reader routes render inside the Project frame and add `DocsBreadcrumb` | D03 |
| R2 | H1 "Projects Community" with "Standalone, open-source 876 Projects: restructure into one app … Plan: docs/architecture/standalone-plan.md …" | `docs-set-view.tsx` falls back to `catalog.project.description` | D03 |
| R3 | Project tabs and doc-set tabs above the reference | `ProjectTabs`, `DocsProductTabs` on every reader route | D03 |
| R4 | Sidebar groups API · AUTH · INTERNAL · MCP · ORGANIZATIONS | `apiResourceFromPath()` takes the first URL segment; caps styling | D06 |
| R5 | "GET  GET /api/delivery/fleet", "Sign-in methods and OIDC sign-in endpoints", "Delivery HTTP Router and Controller", "MCP TOOLS/CALL (JSON-RPC TOOL HAN…" | Menu shows `page.title` with a method badge; agents wrote one page per router; no title rule or check | D06, D09 |
| R6 | Web app routes, extension mounts and the MCP handler in the API reference | No inclusion rule; PD Phase 17 (generated reference) never ran | D07, D16 |
| R7 | `z.strictObject({ machine: … })`, `request.signal`, `projects.delivery.fleet.retrieve(auth.orgId, …)`, "requireApiAccess in src/lib/auth/api-permission.ts" in prose | Templates ask for implementation; no check on reader text | D05, D09, D10 |
| R8 | Permissions as keys: `module:delivery`, `permission:delivery.view`, `feature:projects-agents` | Keys rendered in the reader tier | D05 |
| R9 | "Not yet checked against the code" under every title | `DocsTrustLine` for every reader (PD-D15) | D04 |
| R10 | `curl -i 'http://localhost:3000/api/…'` clipped, no response | Example from the page with a local origin; no response required | D08 |
| R11 | Set landing lists raw entries, no Introduction or Authentication | Basics group not generated for PROJ | D16 |
| R12 | Hub cards "API reference · Projects Community · 27 pages" | Maintainer counts on reader cards; name repeated | D03 |
| R13 | Knowledge base page "Execution rule evaluator" with "Rule observed in code", "Where it is enforced", file lists | `business-rule` sections and field homes; title from the code component | D05, D06, D10 |
| R14 | Sidebar labels wrap to four lines; horizontal scrollbar | Long titles; no label limit; menu width | D03, D06 |

### 2.2 Facts about the code (verified 2026-11-16, extended by `research/code-map.md`)

| Fact | Where |
| ---- | ----- |
| PD Phase 17 has a brief and no report; PROJ's catalog has one product | `plans/progressive-documentation-standard/briefs/17-…`, `reports/` |
| `apps/api/openapi/integration.json` exists | `apps/api/openapi/` |
| Menu grouping falls back to the first path segment and the first `_` segment of tool names | `apps/api/src/modules/docs/docs.catalog.ts` `apiResourceFromPath`, `mcpToolGroupFromName` |
| The menu renders a method badge before `item.title` | `src/features/docs/components/docs-set-menu.tsx` |
| The set view's summary falls back to the project description | `src/features/docs/components/docs-set-view.tsx` line 39 |
| `ruleFor()` walks `DOCS_RULES` and returns the first match | `sdk/src/docs-requirements.ts` ~145–152 |
| `permissions`, `ui-surface`, `runbook`, `package-quickstart` rules have `minDepth: 'extensive'`; default depth `standard` | `sdk/src/docs-rules.ts` |
| `business-rule` sections: In plain words · Rule · Inputs and outcome · Edge cases · Where it is enforced · Open questions | `sdk/src/docs-templates.ts` ~1117 |
| `lintPatchSections`, `lintUnitWarnings` and `compactDocsTemplate` exist | `docs.content-contracts.ts:524, 647`; `docs-templates.ts:1503` |
| `DOCS_ARCHETYPES` is imported by `sdk/src/types/docs.ts`, `sdk/src/contracts.ts`, `docs-category-settings.tsx` | grep, 2026-11-16 |
| The reader hides `summary` when `purpose` exists; trust and evidence labels render for readers | report C §4.3 (with line numbers) |

### 2.3 What Stripe does (verified 2026-11-16, report D §1, report A)

- **Product sidebar (Invoicing).** "How Invoicing works · API quickstart · Integrate with the API · Invoicing without code", then groups by stage: Invoice lifecycle, Invoice customers, Invoice payments, Invoice customization, Global invoicing. Guide labels start with verbs ("Send customer emails", "Accept partial payments").
- **API reference.**
  - Basics (Introduction, Authentication, Errors, Expanding Responses, Idempotent requests, Metadata, Pagination, Request IDs, Versioning), then categories (Core Resources, Billing, …) and resources.
  - Under Invoices: "The Invoice object, Create an invoice, Update an invoice, Retrieve an invoice, List all invoices, Delete a draft invoice, Finalize an invoice, …, Void an invoice".
  - No methods or paths in the menu.
- **Stripe.js reference.** Sentence labels ("Create a Payment Element", "Update the customer's email address").
- **Pages.**
  - Object attributes: type, flags, a sentence each, and a meaning for every enum value.
  - "How Invoicing works": lifecycle, status table with possible actions, per-state Dashboard and API tabs, a worked example in money.
  - "Send customer emails": a list of every email.
  - Every page has "Copy for LLM" and "View as Markdown".
- **Format.** Pages are written in Markdoc, which cannot run code.

## 3. Target

```
Docs (org hub, /docs)                Project blocks · product cards (one line each) · Reference row
Project Docs home                    Project frame kept · Project name + docs summary (never the work description)

Reader mode (every set and page)     one header: Docs / Product / [Doc set ▾] ········ Search · Maintain (maintainers)
  Guides, Knowledge base, Overview   menu | article (title · one-sentence summary · sections · How it's built ▸ · About this page ▸)
  API, SDK, CLI, MCP references      menu | article | code panel (method+path · request tabs · response)
    menu                             Basics · Category › Resource › The X object, Create an X, … · Other operations
                                     no method badges · Title Case groups · ≤ 2 lines · no sideways scroll

Maintainers only                     status dot by the title · Maintain (coverage, approval, findings, open questions)

Writers (agents)                     compactDocsTemplate → shape + good/bad example + checklist
                                     docs_write → lintDocsUnit: errors (refused) and warnings, each with a fix hint
Server                               risk rules at every depth · all matching rules · entity-mapped requirements
                                     audience public/internal → placement · computed labels · tiers decide where a field shows
```

## 4. Contracts and data

### SDK (`sdk/`)

```ts
// sdk/src/docs-templates.ts
interface DocsTemplateField {
  name: string; type: string; level: DocsDepth; description: string
  tier: 'reader' | 'detail' | 'maintainer'      // D05
  label?: string                                 // D05: reader-facing label
}
DOCS_UNIT_KINDS += 'message'                     // D10
DOCS_SETS['knowledge-base'].kinds += 'message'   // D10
// sections per kind replaced as in D10; new fields: regions (D15), dataHandling (D15),
// business-rule: workedExample, cases, userExperience, edgeCases{case,behaviour,recovery}
// endpoint: audience ('public'|'internal'), sideEffects, sidebarLabel
compactDocsTemplate(kind, depth)                 // + shape, good/bad example, checklist (guidance §3–5)

// sdk/src/types/docs-units.ts
docsUnitInputSchema: + sidebarLabel?: string (≤ 35), regions?: string[]   // D06, D15

// sdk/src/types/docs-catalog.ts (menu contract)
MenuItem: + label (computed), + anchor for virtual operations, − method shown in menu (kept on item for the page)
         + audience; group: { key, title, category? }

// sdk/src/docs-rules.ts
risk rules minDepth 'basic' (D11); new path patterns for auth, secrets, money, messages, integrations
// sdk/src/docs-requirements.ts
ruleFor → rulesFor (all matches), requirements keyed by target page/entity (D11)
```

### API (`apps/api/src/modules/docs/`)

| Surface | Change | Decision |
| ------- | ------ | -------- |
| `docs.catalog.ts` | computed labels, groups, categories, virtual anchors, audience placement, Other operations | D06, D07 |
| `docs.content-contracts.ts` | `lintDocsUnit` (DW-01..DW-14), structured findings, escalation line | D09 |
| `docs.units.repository.ts` (write path) | stores `sidebarLabel`, `regions`, `audience`; returns findings per unit | D06, D09, D15 |
| page detail read | fields grouped by tier; `detail` and `maintainer` stripped server-side for readers without `docs.maintain` | D04, D05 |

Server-side stripping is required. Hiding maintainer fields only in React would still send them to every reader.

### Web (`src/`)

| Surface | Change | Decision |
| ------- | ------ | -------- |
| docs reader routes | reader mode without Project frame; one header; doc-set switcher | D03 |
| `DocsShell`, set view | two or three panes; no description; no tabs | D03 |
| `docs-set-menu.tsx` | label, no badge, Title Case groups, wrap ≤ 2 lines, no x-scroll, active item in view | D06 |
| `docs-trust-line.tsx`, `docs-data.tsx`, `docs-fields.tsx`, `docs-feature-links.tsx`, `docs-units.ts` | render by tier; maintainer status dot; summary subtitle; resolved links | D04, D05 |
| `docs-reference.tsx`, `docs-code-panel.tsx` | parameter tables, returns, errors, side effects; request and response; base URL; no fake examples | D08 |
| hub cards | one-line description, no counts | D03 |

### MCP and guidance

| Surface | Change | Decision |
| ------- | ------ | -------- |
| `docs_write` result | findings per unit with fix hints; escalation line | D09 |
| `docs_check` result | checklist once; risk requirements | D09, D11 |
| guides `projects/progressive-docs`, `projects/process`; Plan and Brief templates | installed text from `guidance/agent-text.md` | D06, D10, D12, D14 |

### Data

- **Migration.** One, if the code map confirms page metadata has no free JSON column for `sidebarLabel`, `regions` and `audience`. Otherwise none.
- **Existing pages.** No stored prose changes (D02).
- **Placement data for PROJ.** Through Phase 9 only (D16).

## 5. Decisions

| Id | Decision | Amends |
| -- | -------- | ------ |
| [D01](decisions/D01-build-on-progressive-docs.md) | Build on Progressive Docs; amend its decisions, replace nothing | — |
| [D02](decisions/D02-no-existing-prose-is-rewritten.md) | No existing page prose is rewritten; structure, placement and presentation change | — |
| [D03](decisions/D03-docs-reader-mode.md) | Docs open in a reader mode with one header; references get three panes | PD-D27, PD-D25 |
| [D04](decisions/D04-readers-see-no-verification-text.md) | Readers see documentation only; verification lives with maintainers | PD-D31, PD-D15 |
| [D05](decisions/D05-three-tiers-of-content.md) | Every template field has a tier: reader, detail, maintainer | — |
| [D06](decisions/D06-sidebar-and-title-language.md) | Menu labels and titles in Stripe's language; operation labels computed | PD-D28 |
| [D07](decisions/D07-what-belongs-in-an-api-reference.md) | API reference holds only what callers can call; web app routes and MCP elsewhere | PD-D28 |
| [D08](decisions/D08-examples-are-real-or-absent.md) | Code examples are real or absent | PD-D25 |
| [D09](decisions/D09-write-time-checks-teach.md) | `docs_write` runs deterministic checks that teach the fix | PD-D34, PD-D07 |
| [D10](decisions/D10-page-anatomies.md) | Stripe page shapes per kind; `message` kind; failure sections | PD-D05, PD-D22 |
| [D11](decisions/D11-risk-based-requirements.md) | Risky changes owe docs at every depth; all matching rules; entity-mapped | PD-D06 |
| [D12](decisions/D12-who-writes-documentation.md) | Generated first; implementer writes; orchestrator names, places and writes critical concepts | PD-D18, PD-D19 |
| [D13](decisions/D13-no-mdx.md) | No MDX | — |
| [D14](decisions/D14-when-a-project-is-created.md) | A Project ships on its own; features never become Projects; link, never copy | — |
| [D15](decisions/D15-region-and-sensitive-data.md) | Pages state country scope and never contain sensitive data | — |
| [D16](decisions/D16-proj-structure-adoption.md) | Finish PD Phase 17 for PROJ as data-only adoption after owner approval | PD-D33 |

Choices made on the owner's behalf, to confirm or change before Phase 1:

1. **The maintainer status dot (D04).** It resolves the owner's "no trust text" with Codex's honesty concern. Readers never see it.
2. **"Knowledge base" stays the name of the concept doc set.** The owner chose it on 2026-11-14. Stripe has no equivalent label.
3. **Web app routes go to For maintainers, not to an "Internal" badge in the API reference (D07).**
4. **Phase 9 moves existing PROJ pages between doc sets and archives retired ones,** only after the owner approves its manifest (D16).

## 6. Phases

| Phase | Outcome | Wave | Depends on | Size | Brief |
| ----- | ------- | ---- | ---------- | ---- | ----- |
| 0 | Base branch, deployed revisions and code map confirmed; every brief's "Confirm first" answered; screenshot fixtures stored | 0 | — | S | `briefs/00-baseline.md` (orchestrator) |
| 1 | Reader mode: one header, no Project frame on docs routes, doc-set switcher, panes, hub cards | 1 | 0 | M | `briefs/01-reader-mode.md` |
| 2 | Tiers: fields carry `tier` and `label`; readers get reader fields only (server-stripped); maintainer dot; summary subtitle; resolved links | 2 | 0, 1 (shell) | M | `briefs/02-tiers-and-maintainer-split.md` |
| 3 | Reference navigation: computed labels and groups, categories, audience placement, virtual anchors, MCP and error labels, menu rendering | 1 | 0 | L | `briefs/03-reference-navigation.md` |
| 4 | Reference article and code panel: parameters, returns, errors, side effects, request and response, base URL, highlighting | 2 | 2, 3 | M | `briefs/04-reference-article-and-code-panel.md` |
| 5 | Templates: new shapes, `message` kind, `regions`, `dataHandling`, `audience`, `sidebarLabel`, `compactDocsTemplate` with shapes, examples and checklist; archetypes retired | 1 | 0 | M | `briefs/05-templates-and-page-kinds.md` |
| 6 | Write-time checks: `lintDocsUnit` DW-01..DW-14, findings per unit, escalation line | 2 | 5 | M | `briefs/06-write-time-checks.md` |
| 7 | Requirement rules: risk rules at every depth, all matches, entity-mapped requirements | 1 | 0 | M | `briefs/07-requirement-rules.md` |
| 8 | Guidance installed verbatim; Plan, Brief and Report templates' documentation sections; release after seed | 3 | 5, 6, 7 | S | `briefs/08-guidance.md` |
| 9 | PROJ adoption: products, placement, generated references, after the owner approves the manifest | 5 | 11 (deployed) | — | `briefs/09-proj-adoption.md` (orchestrator) |
| 10 | Verification: unit and integration tests, browser checks at five widths against the screenshot fixtures, access tests | 4 | 1–8 | M | `briefs/10-verification.md` |
| 11 | Handoff: report, owner review of the local build, one production deploy | 4 | 10 | S | `briefs/11-handoff-and-deploy.md` (orchestrator) |

**Waves.**

- Wave 1 runs 1, 3, 5 and 7 in parallel, with disjoint file ownership (§7).
- Wave 2 runs 2, 4 and 6 once Wave 1 is reviewed and merged on the branch.
- Wave 3 is 8. Wave 4 is 10 and 11. Wave 5 is 9, after deploy.

### Done when

| Phase | Done when |
| ----- | --------- |
| 0 | `reports/00-baseline.md` lists the base commit, deployed web and API revisions, the answer to every "Confirm first" item in briefs 01–09, and the four screenshot fixtures with their page ids |
| 1 | On a docs set or page: no `ProjectTabs`, no app breadcrumb, one header line, a doc-set switcher, no project description. On the Project Docs home: Project frame, name and docs summary only. Every old URL resolves |
| 2 | A reader without `docs.maintain` receives no `detail` or `maintainer` field in the page JSON. The article has no trust, status, evidence or open-question text. A maintainer sees the dot. `summary` renders under the title once |
| 3 | The fleet fixture's menu shows no method badge and no all-caps group. `/api/…` routes sit in For maintainers › Web app routes. The OIDC fixture shows one item per operation. Generated OpenAPI items use `summary`. No menu label exceeds two lines at 280 px. No horizontal scroll |
| 4 | The fleet fixture shows a parameter row for `machine` (string, optional, one sentence) and no Zod text in the article. The code panel shows request and response blocks, or "No example response yet". No `localhost` unless labelled Local development |
| 5 | Every template field has a tier. `message` exists and is placed in Knowledge base › Emails and messages. `compactDocsTemplate('business-rule','standard')` contains the shape, one good and one bad example and the checklist, within budget |
| 6 | Each DW rule has a passing and a failing fixture. `docs_write` with a "GET /x" title is refused with DW-06e and a fix hint. A path in `purpose` is refused with DW-08. A second failure on the same unit returns the escalation line |
| 7 | A changed `permissions.ts` owes a permissions requirement at `basic`. A route file that also checks permissions owes both requirements. Two files of one entity owe one page |
| 8 | `guidance_get('projects/progressive-docs')` contains §1, §2 and §7 of `guidance/agent-text.md` verbatim. `projects/process` contains §6. Released to stable |
| 9 | The owner approved the manifest. PROJ's catalog shows five products. API reference generated with Basics. MCP tools and SDK reference generated. No prose changed (revision counts equal for every pre-existing page) |
| 10 | The acceptance matrix (§8) passes in a browser at 1440, 1280, 1024, 768 and 390 px. Screenshots stored in `reports/` |
| 11 | The owner reviewed the local build. One production deploy of web and API with migrations. Health checks pass. The final report lists what changed, checks, and known limits |

## 7. File ownership by phase (for parallel workers)

| Phase | Owns | Must not touch |
| ----- | ---- | -------------- |
| 1 | `src/app/(app)/projects/[projectId]/docs/**` route and layout files, `docs-shell.tsx`, `docs-set-view.tsx`, `docs-breadcrumb.tsx`, `docs-product-tabs.tsx`, `docs-project-block.tsx`, `docs-hub-data.tsx`, new `docs-reader-header.tsx` | `apps/`, `sdk/`, `docs-set-menu.tsx`, `docs-fields.tsx`, `docs-data.tsx` |
| 3 | `apps/api/src/modules/docs/docs.catalog*.ts` and tests, `sdk/src/types/docs-catalog.ts`, `src/features/docs/components/docs-set-menu.tsx`, `docs-catalog` web tests | templates, content contracts, reader article components |
| 5 | `sdk/src/docs-templates.ts`, `sdk/src/types/docs-units.ts`, `sdk/src/docs-archetypes.ts` and its importers, `sdk/src/types/docs.ts` (kind list), migration if needed | `docs.catalog.ts`, web components |
| 7 | `sdk/src/docs-rules.ts`, `sdk/src/docs-requirements.ts` and tests, `apps/api/src/modules/docs/docs.requirements*.ts` | templates, catalog, web |
| 2 | `docs-trust-line.tsx`, `docs-data.tsx`, `docs-fields.tsx`, `docs-feature-links.tsx`, `docs-units.ts`, `docs-about-page.tsx`, `docs-sources.tsx`, page detail read in `docs.reads*.ts` | menu, catalog, code panel |
| 4 | `docs-reference.tsx`, `docs-code-panel.tsx`, `docs-page-view.ts`, `docs-section-body.tsx` | menu, catalog, tiers code from Phase 2 (consume only) |
| 6 | `apps/api/src/modules/docs/docs.content-contracts.ts`, `docs.units.repository.ts` write path, `mcp/src/**` docs tool result formatting | templates (consume only) |
| 8 | guidance seed files and contracts (per code map), `sdk/src/guidance/contracts.ts` documentation sections | product code |

The code map may move a file between phases. Phase 0 corrects this table, not the workers.

## 8. Acceptance matrix (Phase 10)

| Case | Expected |
| ---- | -------- |
| Open Docs from the Project tabs | Project Docs home with the Project frame, name and docs summary; no work description |
| Open API reference | Reader mode: one header, set switcher, three panes; no Project tabs, second breadcrumb or description |
| Fleet fixture (GET /api/delivery/fleet) | In For maintainers › Web app routes; label "Retrieve fleet status" or the title in Other operations; route shown on the page and in the code panel only |
| OIDC fixture (one page, several operations) | One menu item per operation, each linking to an anchor; page unchanged |
| Generated OpenAPI operation | Label from `summary`; under its tag; request in curl; response example when present |
| Long label | Wraps to at most two lines; no clipping; no sideways scroll at 280 px |
| MCP tools | Only in MCP tools; human labels; tool name on the page |
| Reader without `docs.maintain` | No trust, readiness, approval, evidence or open-question text in HTML or JSON; How it's built (detail tier, D05) and About this page are collapsed and shown to everyone |
| Maintainer | Status dot with tooltip; Maintain link; same article |
| Deprecated page | Neutral "Deprecated" notice for everyone |
| Code example without a documented response | "No example response yet"; nothing invented |
| Local example | Labelled Local development |
| Stub, empty field, `{}` or "See fields" | Not shown to readers (PD-D32) |
| Old URL, anchor, Copy as Markdown | Resolve and return the same content |
| 390 px | Menu as a drawer; code under each operation; no page-level sideways scroll |
| `docs_write` with a bad title, a path in `purpose`, a secret | Refused with DW-06e, DW-08, DW-02 and fix hints |
| Changed `permissions.ts` at default depth | Permissions requirement owed |
| Existing PROJ pages | Revision count and stored sections unchanged |

## 9. Risks

| Risk | Mitigation |
| ---- | ---------- |
| The releases branch (`feature/releases-and-shared-rules`) is unmerged and touches docs tests | Phase 0 picks the base: `main` if releases has merged; otherwise branch from releases and record it |
| Removing the Project frame breaks navigation habits | The header's first crumb returns to the Project's Docs home; the Project frame stays there |
| Server-side tier stripping changes the page JSON contract used by MCP readers | Phase 2 confirms MCP reads use a maintainer or agent scope; agents keep all tiers |
| Lints block weak models in loops | Only five error rules; escalation line after two failures; style rules are warnings (D09) |
| Computed labels mislabel a non-CRUD operation | Only the five standard operations are computed; anything else uses `summary`, `sidebarLabel`, a passing title, or Other operations |
| Risk rules create too many requirements | De-duplicated by target page; entity mapping (D11); covered by Phase 7 tests |
| Phase 9 moves pages the owner wanted kept | Manifest approval before any move; PD-D35 keeps identity and links |
| Production web build memory (about 6 GB heap) | Phase 11 follows the deploy memory facts; nothing else heavy runs during the build |

## 10. Verification principles

- Every check lists command, result, and observed, not run, or could not run here.
- Browser checks are required for Phases 1–4 (Playwright with the pre-installed Chromium, against `pnpm dev` with fixture data). Typecheck and unit tests alone do not close a phase.
- Fixtures copy the four screenshot pages (fleet endpoint, OIDC page, a business-rule page, the API reference set) into test data. Live PROJ data is never edited by tests.

## 11. Not in this plan (recorded so it is not lost)

- **Docs versioning per release.** PD-D24's follow-up, now possible with the releases module. A later plan.
- **Validated content blocks** (callout, tabs, steps, decision table, Mermaid; report B §7.4). A later plan if guides need them (D13).
- **Agent-ready docs.** A slim `llms.txt` router, `.md` per page, `search.md`, a docs MCP read (report B §8.4). "Copy as Markdown" exists today.
- **Codex's progressive code-quality review** and the proving run on one Invoice workflow. A separate initiative, recommended to start with Invoice's next change once this plan ships.
- **Backfilling or rewriting PROJ, CLOUD, INV and CONS pages.** Documentation runs (`docs_gaps`) after this plan, under D12.
