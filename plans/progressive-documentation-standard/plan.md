# Progressive documentation standard

|          |                                                                                                                                                                                                 |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status   | **Decided 2026-11-13; amended 2026-11-14.** D01–D26 accepted on 2026-11-13. On 2026-11-14 the owner reviewed PROJ's Docs and asked for Stripe-style documentation, a Knowledge base, an approval setting that is off by default, Cloud and Community kept apart, and visible fixes first: D27–D33 accepted, D01, D12, D16 and D25 amended, Wave 0 (Phases 14–17) and Phases 18–19 added, Phase 11 split, Phase 8d moved into 16c. The same day, a plan by ChatGPT was compared with this one (`research/2026-11-14-chatgpt-plan-comparison.md`): D27–D30 and D32 revised, D34 and D35 added. §12 lists the choices made on the owner's behalf. No code has changed. |
| Base     | Community `main` at `c7b2d1d9` (2026-11-13 briefs); `b976a6ce` (2026-11-14 briefs, after the definitions plan's Phases 1–9 merged in PR #123).                                                  |
| Order    | The definitions plan's Phases 1–9 are merged, so this plan can start. Wave 0 (Phases 14–17) runs first (D33). Phase 11b also needs PROJ-184 Phase 10 and the monorepo plan `product-sdks-and-operator-scope`. |
| Branch   | `feature/progressive-documentation-standard`, created by the orchestrator at launch.                                                                                                            |
| Editions | Everything is shared between Community and Cloud (D16). Cloud pages are written from the 876 monorepo into `CLOUD`; Community pages from this repository into `PROJ` (D30). |
| Tracking | 876 Projects Issue **PROJ-185**, which depends on PROJ-184 (`runbook.md` §6). This folder is the working copy.                                                                                                                |

## 1. Summary

The owner owns a system of applications, SDKs and services and cannot read its code. Progressive Docs exists so that he can know what the software does without reading it. Stripe is the standard for how documentation reads. This plan raises Progressive Docs to that standard and adds what an owner needs beyond it.

Two principles frame everything:

- **876 records work; it does not prescribe how to work.** Plans, Briefs, Decisions and Reports are optional records. The user's and the repository's own process comes first (D17).
- **Documentation is the part 876 computes.** What is owed is derived from the code that changed and the depth the organization chose, in any workflow, any repository and any technology (D26, D23).

Eight outcomes:

1. **Understanding starts at one page.** No layers to learn (D01). A feature page says what it does, names the rules it follows and links to how it is built (D22). A three-part test says what a feature is (D03).
2. **Pages are worth reading without the code.** Plain words first; a fuller feature page; described overview and architecture pages (D05); four page kinds for screens, permissions, runbooks and quickstarts (D04); final definitions for every mode, audience and status (D02).
3. **An organization chooses how much and how strictly.** Three depth levels (D06) and one gate that is off unless turned on (D08). A page with missing required fields does not count (D07).
4. **Reference is generated and reads like Stripe's.** SDK and data-model pages come from generators (D09); every callable thing has its description and types in the centre and code on the right (D25). An SDK is a Package, in any language the interface is one row of a table (D24, D23).
5. **Understanding does not wait for a code change.** Every repository starts with the same first map (D10). An area can be documented on request; what is missing is computed (D11).
6. **The owner can see the whole and trust it.** One System map across Projects (D12); a generated "What changed" (D13); a list of what nobody decided, one action from a Decision (D14); a trust line on every page (D15).
7. **Docs opens like Stripe's documentation** (added 2026-11-14). A Docs hub lists every Project's products; each product has the same doc sets: Overview, Get started, Guides, Knowledge base, its reference sets and Changelog (D27). "API reference · Projects API" opens a reference with resources on the left and each operation in two columns, generated from the code (D28). Readers see documentation; maintainers see coverage (D31). Each thing on a page is shown once and nothing empty is shown (D32). A written page is current at once unless the organization turns approval on (D29). A page lives in the Project of the repository that holds its code (D30). Pages describe the software as it is, and 876 flags change notes and placeholders on write (D34). Moving or archiving a page keeps its identity and links (D35).
8. **Documentation sticks without forcing a workflow.** Read, write, check (D18); 876 delivers what is known and says what is next (D20); places for documentation in Plans, Briefs and Reports that 876 fills where it can (D19); the standard lives in 876, not in repository files (D26); the module is optional and on by default (D21).

Adoption applies it to 876's own Projects: PROJ first, as soon as the reader is fixed and the templates are rewritten (11a), then CLOUD, INV and CONS from the monorepo (11b) (D16, D33).

## 2. Current evidence (verified 2026-11-13)

| Fact | Where |
| ---- | ----- |
| Twenty-one page kinds; each template has `kind`, `modeledOn`, `mode`, `fields`, `sections`, optional `purpose` and `exhibits`. | `sdk/src/docs-templates.ts` `DOCS_UNIT_KINDS`, `DOCS_TEMPLATES` |
| Every template field is `required: true`. A field declared as a bare type gets the generic description "observed … contract; state unknowns explicitly". | same file, `template()` |
| `overview` and `architecture` have five undescribed fields each. `feature` has seven fields: purpose, actors, entryPoints (strings), behaviour, businessRules, dependsOn, limits. | same file |
| Seven page modes; none of the page kinds uses `tutorial`; only `job` uses `runbook`. | `sdk/src/types/docs.ts` `DOCS_PAGE_MODES`; templates |
| Five audiences; two visibilities; three lifecycles; none defined in text. | `sdk/src/types/docs.ts` |
| Page status values in use: `stub`, `draft`, `verified`, `stale`. Entity depth: `stub`, `outline`, `documented`. | `apps/api/src/modules/docs/*.ts`; `sdk/src/types/software.ts` `softwareDocDepthSchema` |
| `docs_write` does not check a page's fields against its template: `fields` is `z.record(z.string(), z.unknown())`, and the write path reads only the template's mode. | `sdk/src/types/docs-units.ts`; `apps/api/src/modules/docs/docs.units.repository.ts` line 212 |
| Docs rules create the same requirements for every organization, in three tiers. | `sdk/src/docs-rules.ts` `DOCS_RULES` |
| No documentation key exists in the preference catalog. The product module `documentation` is the only switch. | `sdk/src/preferences/catalog.ts`; `sdk/src/product/modules.ts` |
| The completion gate is a boolean on the development policy, default `false` in code; the architecture document says "on by default". | `apps/api/src/modules/delivery/delivery.policy-snapshot.ts`, `delivery.completion.ts`; `docs/architecture/projects-progressive-documentation.md` |
| Nine generator names are declared; `collectReference` branches on `openapi` and `error-catalog`. | `sdk/src/doc-generator-contracts.ts`; `apps/api/src/modules/docs/docs.collectors.ts` |
| The entity kind `ui-surface` exists; no page kind describes a screen. Permission files match the `business-rule` rule. Deployment files are skipped as `infrastructure`. | `sdk/src/types/software.ts`; `sdk/src/docs-rules.ts`; `apps/api/src/modules/docs/docs.init.ts` |
| `docs_check` answers for changed paths. Project progress counts pages by status. Nothing computes what should exist for an entity. | `apps/api/src/modules/docs/docs.units.ts`, `docs.progress.ts` |
| The first-run instruction is "run `docs_init` once … Do not write prose during init." | guidance `projects/progressive-docs`, section "Starting a project" |
| Brief kinds: research, design, plan, implementation, review, verification, other. | `sdk/src/brief-kind.ts` |
| Docs are per Project; a reader mode and a maintain mode exist; the reader has an API explorer, a code panel, exhibits, sources and revisions. | `src/app/(app)/projects/[projectId]/docs/`; `src/features/docs/components/` |
| Navigation categories come from seven archetypes; several name "Changelog" or "Release notes", which nothing produces. | `sdk/src/docs-archetypes.ts` |
| A decision inbox lists proposed Decisions. `change_tour_get` and `phase_docs_draft` assemble records for a Run and a phase. | `apps/api/src/modules/delivery/delivery.decision-inbox.ts`; `mcp/src/software-tools.ts`, `mcp/src/planning-tools.ts` |

| Documentation is told to agents as one step before `session_end`. Nothing asks them to read existing pages before planning or coding. | core contract `projects-core`; guide `projects/workflows`; `sdk/src/guidance/agent-instructions.ts` |
| The `plan`, `brief`, `brief-small` and `report-implementation` templates have no documentation section. | `sdk/src/guidance/contracts.ts` `DOCUMENT_TEMPLATES` |
| `brief_context` already returns predicted documentation requirements for a Brief's paths. | `apps/api/src/modules/docs/docs.units.ts` `BriefDocs`; `delivery.context-service.ts` |
| `guidance_resolve` returns `compliance: { tasks, evidence }` from the Run's tracking health requirements; documentation is not one of them. | `apps/api/src/modules/guidance/guidance.service.ts` |
| The MCP policy table lists 166 tools. | `mcp/src/tool-policy.ts` |
| Every module except `projects` and `issues` is optional and enabled by default; a module is effective only when also entitled. | `sdk/src/settings-catalog.ts` |

### Added 2026-11-14, from the owner's review of PROJ's Docs and an export of its 31 pages

| Fact | Where |
| ---- | ----- |
| The Docs page opens with the readiness table: "All units & obligations 31 · Current 0 · Needs update 0 · Missing 5 · Under review 26". Rows show raw keys (`unit-c40674…`) and a "Traces to" chip linking the page's own entity. | `src/app/(app)/projects/[projectId]/docs/page.tsx` line 66; `src/features/projects/docs/project-docs-readiness.tsx` |
| Without an authored `docs-home` page the reader prints a heading "Documentation" and category cards. | `src/features/docs/components/docs-data.tsx` line 98 |
| The menu shows five empty root pages (`.`, `cli`, `mcp`, `projects`, `sdk`, "Documentation for .") and groups named by unit-key folders (`./guidance`, `./scripts/claude`, `mcp/@876`). | `groupUnitPagesForNav`, `containerFromUnitKey` in `src/features/docs/docs-units.ts` |
| A page renders a "Structured fields" heading with the fields, then the prose sections again; 7 pages have `{}` fields; several sections say only "See fields." | `DocsDetail` in `docs-data.tsx`; template `fields` and `sections` in `sdk/src/docs-templates.ts` |
| `docs_write` stores `unitStatus: 'draft'`; only generated pages are created `verified`; merge reconciliation promotes Run draft revisions but never sets `unitStatus`. Readiness maps `draft` to "Under review"; progress counts only `verified`. No written page can become current. | `docs.units.repository.ts` line ~283; `docs.generators.repository.ts`; `docs.merge.ts`; `project-docs.service.ts` `classifyUnitReadiness`; `project-progress.service.ts` `DOCS_CURRENT_STATUS` |
| PROJ's Software map has 26 entities, one per page, with no Application, Service, Package or parent. | `software_entities_list` for `PROJ`, 2026-11-14 |
| 9 of PROJ's 26 written pages cite paths that no longer exist (`src/server/…`, `prisma/…`); coverage reports 26 of 26 documented and none stale. All 118 sections are `unreviewed`. | page export, 2026-11-14 |
| PROJ's pages mix Community product, Cloud extension points, 876's own tooling and retired features (D30's table). `CLOUD` exists as a separate Project. | `projects_list`; D30 |
| The integration API has an OpenAPI 3.1 document built in code and served at `…/openapi.json`; no file exists for the `openapi` collector, which reads a JSON or YAML file. | `apps/api/src/modules/integration/integration.openapi.ts`; `mcp/src/docs-collectors.ts` `collectOpenApi` |
| `mcpRegistrySnapshotSchema`, an `mcp-tool-registry` renderer and its merge refresh exist; nothing produces the snapshot or creates the page. | `sdk/src/doc-generator-contracts.ts`; `docs-reference.tsx`; `docs.merge.ts` |
| Merge-time generation compares `VERCEL_GIT_COMMIT_SHA ?? GITHUB_SHA` with the merge revision; production is moving to Netlify. | `docs.merge.ts` line ~150 |
| A draft revision and publish flow exists for authored revisions. | `docs.revisions.ts` `createDraft`, `publishDraft`; route `POST …/docs/revisions/:revisionId/publish` |

Not verified, and confirmed in Phase 0 before any brief names them: what the reader already renders for status and confidence (D15); how `docs-fields.tsx` renders a field (D05); the full generator path (D09); the Change Tour builder (D13); how a template section's use is overridden per organization (D19); the shape of a tracking health requirement (D20); where Cloud declares plan entitlements (D21).

## 3. Target architecture

```
 Docs hub (/docs)         System map (Phase 9a) · one block per Project: product cards · Reference row
   Project ▸ product ▸ doc set ▸ page        products = Application/Service/Package under the anchor (D27)
   Product tabs           Overview · Get started · Guides · Knowledge base · API/SDK/CLI reference · MCP tools
                          · Configuration · Metrics and reports · Changelog · (For maintainers)
   Knowledge base         Product Area ▸ feature page ── names ──▶ Business Rule pages     (the rules it follows)
                                                    ── links ─▶ Subsystem, Workflow, Data Model pages
                                                    └ "Why it is this way" ─▶ Decisions, Background, Changed by
   Reference sets         resource ▸ object, create, retrieve, update, list, delete ▸ two columns (D25, D28)
   Maintain               Coverage (D31) · approve (D29) · Software map
   Views (generated, never written): System map · What changed (Changelog tab) · Undecided · Coverage · Glossary

 Agents write            feature, workflow, business-rule, ui-surface, overview, architecture, concept,
                         how-to, quickstart, runbook, permissions; purpose and examples on reference pages
 Generators fill         openapi (integration.json), error catalog, typedoc, schema, statistics, mcp-tool-registry

 Server computes         products, placement and doc set menus (D27, D28)
                         readiness: one function; approval decides only what readers see (D29)
                         docs.depth → which rules apply (minDepth) and which fields are required (level)
                         one gap computation → docs_check (changed paths), docs_gaps (an entity), Coverage
                         docs.gate → whether open requirements block (off by default)
 Server delivers         "What is known" at start · "Next:" after each documentation call · the report's page list
```

Ownership:

- **SDK**: page kinds, templates with field levels and field homes (`section`, D32), `DOCS_SETS` (D27), `docsReadiness` (D29), `missingDocsFields`, docs rules with `minDepth`, `DOCS_INTERFACE_KINDS`, definitions of modes, audiences and statuses, the two preferences, the guidance text.
- **`apps/api`**: the catalog, placement and doc set menus (`docs.catalog.ts`, D27, D28), approval and readiness (D29), the gap computation (in `docs.coverage.ts`), depth and gate enforcement, generators' page writers, what is delivered to agents, the reads behind the views.
- **MCP and CLI**: `docs_gaps`, the client collectors that read repository files, tool text.
- **Web**: the reader: the Docs hub, product and doc set pages, the page layout (D27), the reference layout (D25, D28), Coverage in Maintain (D31). It generates the views and writes nothing except an approval.
- **Agents**: write what code cannot say. Never a changelog, a glossary or a system overview.

## 4. Contracts and data model

### SDK

```ts
// sdk/src/docs-templates.ts
export const DOCS_INTERFACE_KINDS: Record<DocsProjectType, readonly DocsUnitKind[]> // D23
DOCS_UNIT_KINDS = [..., 'ui-surface', 'permissions', 'runbook', 'quickstart']     // D04 (27 with metric, analytics-report)

export const DOCS_DEPTHS = ['basic', 'standard', 'extensive'] as const             // D06
export interface DocsTemplateField {
  name: string
  type: string
  level: DocsDepth          // replaces `required: boolean`
  description: string
}
export function missingDocsFields(                                                 // D07
  kind: DocsUnitKind, fields: Record<string, unknown>, depth: DocsDepth
): string[]

// sdk/src/docs-rules.ts
export interface DocsRule { ...; minDepth: DocsDepth }                              // D06

// sdk/src/docs-vocabulary.ts (new)                                                // D02
export const docsModeVocabulary, docsAudienceVocabulary,
  docsStatusVocabulary, docsConfidenceVocabulary, docsRuleStatusVocabulary,
  docsEntityDepthVocabulary, docsDepthVocabulary

// sdk/src/brief-kind.ts
briefKindSchema: [..., 'documentation']                                            // D11

// sdk/src/guidance/contracts.ts                                                   // D19
plan:                   + section `documentation` (recommended)
brief, brief-small:     + section `docs` (recommended; pre-filled by brief_context)
report-implementation:  + section `docs` (recommended; appended by the server on submit)

// guidance_resolve result                                                         // D20
compliance: { tasks, evidence, docs: 'not-required' | 'open' | 'ready' }
```

### Preferences

| Key | Values | Default | Decision |
| --- | ------ | ------- | -------- |
| `docs.depth` | `basic`, `standard`, `extensive` | `standard` | D06 |
| `docs.gate` | `off`, `contracts`, `all` | `off` | D08 |
| `docs.approval` | `off`, `on` | `off` | D29 |

### Data

| Change | Decision |
| ------ | -------- |
| `docsTier1Gate` removed from the development policy; a stored `true` becomes `docs.gate: contracts` at organization scope by one data migration | D08 |
| The resolved depth and gate are added to the Run's preference snapshot | D06 |
| No new table. Views and gaps are computed from existing rows | D11–D15 |
| `docs_revisions` gains `awaiting_approval` (boolean, default false) and `published_by_membership_id` (Phase 14) | D29 |
| `apps/api/openapi/integration.json`, generated from `buildIntegrationOpenApi()` and checked by a test (Phase 16a) | D28 |

### API and tools

| Surface | Change | Decision |
| ------- | ------ | -------- |
| `docs_write` | with `docs.approval` on, saves revisions awaiting approval; result line says which (Phase 14) | D29 |
| `POST …/docs/pages/:pageRef/approve` | new; a person with `docs.maintain` publishes the revision awaiting approval | D29 |
| Readiness and progress | one `docsReadiness` function; states `current`, `needs-update`, `missing`, `awaiting-approval` | D29 |
| `GET …/docs/catalog`, `GET …/docs/catalog/:productKey/:setKey` | new; products, doc sets and doc set menus | D27, D28 |
| Page detail | `placement` (product and doc set) and `approval` | D27, D29 |
| Page keys | first segment `maintain`, `new`, `revisions`, `products` or `sets` is rejected | D27 |
| Merge reconciliation | verifies written pages, marks pages with removed sources stale, skips revisions awaiting approval; Netlify's revision variable | D15, D29 |
| `docs_collect_reference` | collector `mcp-tools` (Phase 19) | D28 |
| `docs_check` | applies depth; first result line names depth and gate; `incomplete` pages keep their requirement open | D06, D07 |
| `docs_write` | lists missing required fields per unit | D07 |
| `docs_gaps` | new read tool over the extended coverage computation | D11 |
| `docs_collect_reference` | collector keys `typedoc`, `schema`: client collector, snapshot schema branch, server page writer | D09 |
| Run completion | reads `docs.gate`; new blocker for behaviour-tier under `all` | D08 |
| `development_policy_get`, `development_policy_update` | `docsTier1Gate` removed | D08 |
| `briefs_create` | accepts kind `documentation` | D11 |
| Reader reads | system map, what changed, undecided, coverage | D12–D14, D11 |
| `execution_report_submit` | appends the report's documentation list from what the Execution published | D19 |
| Reader | feature-first pages; reference pages in two columns | D01, D22, D25 |
| `brief_context`, `execution_context` | new block "What is known" for the scope paths | D20 |
| `docs_check`, `docs_write`, `execution_report_submit`, `session_end` | return the documentation requirement line with the next call | D20 |
| `guidance_resolve` | `compliance.docs`; warning `DOCS_OPEN` at the boundary `completion` | D20 |
| Guidance | new guide `projects/process`; new card `projects/cards/docs-loop`; core contract paragraph replaced | D17, D18 |
| Reader action | "Propose a decision" creates a proposed Decision with a `governs` reference | D14 |

## 5. Decisions

| Id | Decision | Status |
| -- | -------- | ------ |
| [D01](decisions/D01-no-layers-feature-first.md) | No layers; documentation follows the Software map and starts at the feature page | Accepted; amended by D27 |
| [D02](decisions/D02-modes-audiences-statuses-are-final.md) | Modes, audiences and statuses keep their keys and get final definitions | Accepted |
| [D03](decisions/D03-what-counts-as-a-feature.md) | A feature passes three tests: a name, an entry point, a result | Accepted |
| [D04](decisions/D04-four-new-page-kinds.md) | Four new page kinds; changelog and glossary are generated views | Accepted |
| [D05](decisions/D05-plain-words-first.md) | Plain words first; feature, overview and architecture templates rewritten | Accepted |
| [D06](decisions/D06-three-depth-levels.md) | Three depth levels, set by organization preference | Accepted |
| [D07](decisions/D07-required-fields-are-checked.md) | A page with missing required fields does not close its requirement | Accepted |
| [D08](decisions/D08-one-gate-preference.md) | One preference decides whether missing documentation blocks; off by default | Accepted |
| [D09](decisions/D09-reference-is-generated-first.md) | Reference is generated first; SDKs and data models get generators | Accepted |
| [D10](decisions/D10-the-first-map.md) | Every repository starts with the same first map | Accepted |
| [D11](decisions/D11-documentation-runs-and-gaps.md) | An area can be documented on request; gaps are computed | Accepted |
| [D12](decisions/D12-system-map-across-projects.md) | The organization has one System map | Accepted; placed on the Docs hub (D27) |
| [D13](decisions/D13-what-changed-is-generated.md) | "What changed" is a generated view per Application | Accepted |
| [D14](decisions/D14-undecided-becomes-decisions.md) | What nobody decided is listed and becomes a proposed Decision | Accepted |
| [D15](decisions/D15-trust-is-visible.md) | Every page shows how far it can be trusted | Accepted |
| [D16](decisions/D16-editions-order-and-adoption.md) | Shared; built after the definitions plan; adopted on 876's Projects | Accepted; amended by D33 |
| [D17](decisions/D17-one-delivery-process.md) | 876 records any workflow; the eight stages are an offered pattern, never a requirement | Accepted |
| [D18](decisions/D18-docs-read-write-check.md) | Documentation is three duties: read, write, check | Accepted |
| [D19](decisions/D19-documentation-sections-in-records.md) | Plans, Briefs and Reports have a place for documentation; 876 fills what it can | Accepted |
| [D20](decisions/D20-the-server-says-what-is-next.md) | 876 tells the agent what is known and what is next; no new tools | Accepted |
| [D21](decisions/D21-documentation-is-on-by-default.md) | Documentation is an optional module, on by default in both editions | Accepted |
| [D22](decisions/D22-functionality-and-business-logic.md) | What it does, the rules it follows and how it is built are kept apart | Accepted |
| [D23](decisions/D23-one-standard-for-every-technology.md) | One standard for every technology; only the interface pages differ | Accepted |
| [D24](decisions/D24-an-sdk-is-a-package.md) | An SDK is a Package; its own Project when it has its own repository | Accepted |
| [D25](decisions/D25-reference-reads-like-stripe.md) | Reference pages: description and types in the centre, code on the right | Accepted; extended by D28 |
| [D26](decisions/D26-standards-live-in-876.md) | The standard lives in 876 and is computed and delivered, not copied into repositories | Accepted |
| [D27](decisions/D27-docs-is-a-catalog-like-stripe.md) | Docs is a catalog of products and their doc sets, laid out like Stripe's (amends D01) | Accepted 2026-11-14 |
| [D28](decisions/D28-reference-sets-read-like-stripes-api-reference.md) | A reference doc set reads like Stripe's API reference and is generated first (extends D25) | Accepted 2026-11-14 |
| [D29](decisions/D29-approval-is-a-preference-off-by-default.md) | Approval is an organization preference, off by default; a written page is current at once | Accepted 2026-11-14 |
| [D30](decisions/D30-a-page-lives-where-its-code-lives.md) | A page lives in the Project of the repository that holds its code | Accepted 2026-11-14 |
| [D31](decisions/D31-readers-see-docs-maintainers-see-coverage.md) | Readers see documentation; maintainers see coverage | Accepted 2026-11-14 |
| [D32](decisions/D32-content-is-shown-once.md) | Each thing on a page is shown once, and nothing empty is shown | Accepted 2026-11-14 |
| [D33](decisions/D33-visible-fixes-first-proj-first.md) | Visible fixes first, and PROJ is the first Project adopted (amends D16) | Accepted 2026-11-14 |
| [D34](decisions/D34-pages-describe-the-software-as-it-is.md) | Pages describe the software as it is; change notes and placeholders are flagged on write | Accepted 2026-11-14 |
| [D35](decisions/D35-moving-pages-keeps-their-identity.md) | Moving, folding or archiving a page keeps its identity, history and links | Accepted 2026-11-14 |

D27, D28, D29, D30 and D32 were revised on 2026-11-14 after the comparison with the ChatGPT plan; each records what changed under "Revisions".

From the definitions plan, used here and not restated: its D02 (fifteen kinds), D03 (Product Areas), D04 (page-to-entity mapping), D07 (cross-Project relations), D09 (`statistics` generator), D13 ("Why it is this way"), D14 ("How it works now").

## 6. Phases

Every phase has its brief in `briefs/`. A phase that is not split has one detailed brief. A split phase has an index file and child briefs that hold all the detail. The briefs were written on 2026-11-13 against `main` at `c7b2d1d9`; each lists under "Confirm first" what the definitions plan or an earlier phase may have moved. The orchestrator checks those points before launching a brief and corrects the brief, not the worker. Briefs 14–19, 11a and 11b were written on 2026-11-14 against `b976a6ce`.

| Phase | Outcome | Wave | Depends on | Size | Briefs |
| ----- | ------- | ---- | ---------- | ---- | ------ |
| 0 | The deployed, `main` and Cloud-pinned revisions are recorded; points under "Confirm first" of the Wave 0 and Wave 1 briefs are checked; field levels and descriptions exist for every remaining template; branch created; phase Issues filed | 0 | definitions plan Phases 1–9 merged (done) | — | orchestrator |
| 14 | Approval is a preference, off by default; a written page is current at once; readiness has four plain states everywhere | 0 | 0 | M | `14-approval-preference-and-readiness.md` |
| 15 | The reader shows documentation only: no status table, no empty or repeated sections, no stubs, no folder menu; Coverage moves to Maintain | 0 | 14 | M | `15-reader-clean-up.md` |
| 16 | Docs is a hub of products and doc sets; reference sets read like Stripe's API reference | 0 | 15 | L | `16-catalog.md` (index), `16a-catalog-read.md`, `16b-docs-hub-and-product-pages.md`, `16c-reference-sets.md` |
| 17 | PROJ has five products, every page placed, retired and internal pages archived, the API reference and error catalog generated | 0 | 16a (data can start earlier) | — | `17-proj-first-map-and-clean-up.md` (orchestrator) |
| 1 | Definitions of every mode, audience and status; the guide teaches the three questions, what counts as a feature and the interface table | 1 | 0 | S | `01-definitions-and-guide.md` |
| 2 | Templates carry field levels; `feature`, `overview`, `architecture` rewritten; `ui-surface`, `permissions`, `runbook`, `quickstart` exist | 1 | 1 | M | `02-templates-and-page-kinds.md` |
| 3 | `docs.depth` exists; every rule has `minDepth`; four new rules; `docs_check` applies the depth | 1 | 2 | M | `03-depth-preference-and-rules.md` |
| 4 | A page with missing required fields keeps its requirement open; `docs_write` lists the fields | 1 | 3 | M | `04-required-fields.md` |
| 5 | `docs.gate` replaces `docsTier1Gate`, default off | 2 | 3 | M | `05-gate-preference.md` |
| 6 | SDK and data-model pages are generated | 2 | 2 | L | `06-generators.md` (index), `06a-typedoc-generator.md`, `06b-schema-generator.md` |
| 7 | Gaps are computed; `docs_gaps` exists; an area can be documented on request; the first map is in the guide | 2 | 4 | L | `07-gaps-and-documentation-runs.md` (index), `07a-gap-computation.md`, `07b-docs-gaps-tool.md`, `07c-documentation-briefs-and-first-map.md` |
| 12 | The guide "A common shape for a delivery", the card "read, write, check", and places for documentation in the Plan, Brief and Report templates | 2 | 1; definitions plan Phases 5 and 7 | S | `12-process-guide-and-record-sections.md` |
| 13 | Agents are told what is known when they start and what is next after each documentation call; the report's page list is added by 876 | 3 | 4, 7, 12 | L | `13-known-and-next.md` (index), `13a-what-is-known.md`, `13b-next-step-and-report-list.md` |
| 8 | Feature pages read plain words first and name their rules; every page shows its trust line; Maintain's Coverage shows gaps | 3 | 2, 7, 16 | L | `08-reader.md` (index), `08a-feature-first-pages.md`, `08b-trust-line.md`, `08c-coverage-view.md` |
| 9 | The System map, What changed and Undecided views | 3 | 7, 8; definitions plan Phases 4 and 8 | L | `09-views.md` (index), `09a-system-map.md`, `09b-what-changed.md`, `09c-undecided.md` |
| 10 | Installed text equals `guidance/`; architecture document, MCP agent guide and edition feature map updated | 3 | 1–9, 12, 13 | S | orchestrator |
| 18 | Written pages are verified at merge; pages whose sources were removed become out of date | 2 | 14 | M | `18-merge-verification-and-missing-sources.md` |
| 19 | The MCP server has an MCP tools reference generated from its registry | 2 | 16c | M | `19-mcp-tool-reference.md` |
| 11 | **Adoption**: 11a documents PROJ's five products from this repository and the owner reads the MCP server and the API reference; 11b does CLOUD, INV and CONS from the monorepo | 1b (11a), 4 (11b) | 11a: 1–4, 14–17. 11b: 10, 18; definitions plan Phase 10 | L | `11-adoption.md` (index), `11a-adoption-proj.md`, `11b-adoption-other-projects.md` |

### What each phase proves

| Phase | Done when |
| ----- | --------- |
| 1 | Every value of the six sets has a definition; `DOCS_INTERFACE_KINDS` covers all ten container types; the guide contains "What counts as a feature" and "What it does, the rules it follows, how it is built" |
| 2 | The `feature` template has sixteen fields with levels; a `ui-surface` page creates a `ui-surface` entity; a `runbook` page with no owner fails with `projects/docs-unit-owner-not-found` |
| 3 | The same changed paths yield only `feature` and `overview` requirements at `basic`, today's set at `standard`, and additionally a `ui-surface` requirement for a changed `page.tsx` at `extensive` |
| 4 | A `feature` page without `behaviour` leaves its requirement open at every depth; without `checkItWorks` it is complete at `standard` and incomplete at `extensive` |
| 5 | No source file contains `docsTier1Gate`; with `docs.gate` unset a Run with open requirements completes; under `all` it is blocked; a failed Run terminates under `all` |
| 6 | TypeDoc JSON of this repository's own SDK produces `sdk-resource` and `sdk-method` pages with signatures filled; a second run changes nothing; a written `purpose` survives a refresh |
| 7 | `docs_gaps` for an entity with one missing and one incomplete page lists both with their templates; after both are written it lists nothing and the entity's depth is `documented` |
| 12 | `guidance_get("projects/process")` returns the guide and it contains no "must"; a plan without a "Documentation" section produces no warning |
| 13 | `brief_context` lists the pages and governing Decisions of the entities that own the Brief's paths; `session_end` with an open requirement returns the line ending "Next: docs_check with your changed paths."; a submitted report contains the pages its Execution published |
| 8 | A feature page shows plain words first, then its rules and what it is built on; a draft page shows "Not yet checked against the code"; Maintain's Coverage totals equal `docs_gaps` totals |
| 14 | With `docs.approval` unset, PROJ's 26 written pages read Up to date; with it on, a written page is not shown to readers until a person with `docs.maintain` approves it; no source file contains `under-review` or `DOCS_CURRENT_STATUS` |
| 15 | No reader page contains "Structured fields", a readiness table, a "Documentation" filler heading, a folder-path menu group or a stub; an overview page's Purpose shows once |
| 16 | The hub lists Projects Community with five products and a Reference row; "API reference · Projects API" lists Issues with object, create, retrieve, update, list, delete in that order, each in two columns |
| 17 | PROJ's catalog has five products, every page placed as brief 17 step 3 lists, and a Project Overview; the API reference and error catalog are generated |
| 18 | A merge that deletes a page's source file makes the page Out of date; a merge that keeps it marks the page "Checked against the code on {date}" |
| 19 | The MCP server's MCP tools set lists every tool in `tool-policy.ts`, grouped, each in two columns |
| 9 | The System map lists applications from two Projects and a relation between them; a reader without access to one sees "In another project"; proposing a decision on an undefined rule puts it in the decision inbox |
| 11 | 11a: the owner's verdict on PROJ's MCP server and API reference; 11b: his verdict on a second Application. Both recorded in their reports |

## 7. Failure and recovery

| Failure | Behaviour |
| ------- | --------- |
| A page lacks fields required at the depth | saved; result lists the fields; requirement stays open |
| The depth preference changes during a Run | the Run keeps the depth in its snapshot |
| A generator input is malformed or too large | nothing is written; the error names the first invalid path in the input; earlier generated pages are untouched |
| A generator refresh meets a page whose generated field a person edited | the generator's value wins for generated fields; the result lists the page as "overwritten generated field" |
| `docs_gaps` is asked about an entity with no source bindings | returns the entity with state `unbound` and the instruction to bind its sources |
| The gate migration finds a policy row with no organization-scope preference to write to | the migration creates it; applied twice, it changes nothing |
| A reader lacks access to a Project on the System map | its entities are not listed; relations to them are redacted |
| `docs.approval` is turned off while revisions await approval | they stay pending; a person approves or the next write replaces them; nothing is published silently |
| `docs.approval` is turned on | already published pages stay visible; only new writes wait |
| A page's entity is under no product, or it has no entity | it is one of the Project's own pages, shown under Start here (D27) |
| A product has no reader-visible pages | it is not shown on the hub; Maintain still lists its entity |
| `apps/api/openapi/integration.json` differs from the code | its test fails and names `openapi:export` |
| The Docs hub cannot load one Project's catalog | that block shows the existing error notice; the other Projects render |

## 8. Editions

All shared (D16). Phase 10 adds rows to `docs/architecture/editions-feature-map.md` and `sdk/src/product/editions.ts` for depth and gate, generators, `docs_gaps`, documentation Runs and the five views, and for the 2026-11-14 additions: `docs-catalog` (hub, products, doc sets, reference sets; module `documentation`), `docs-approval` (module `documentation`) and `mcp-tool-reference` (module `documentation`). Content placement between editions is D30: `CLOUD` from the monorepo, `PROJ` from this repository.

## 9. Out of scope

- Customer-visible documentation sites, release notes for customers, and public publishing.
- Generators `cli`, `config`, `job-registry` and `storybook` (follow-up Issues). `mcp-tool-registry` is now in scope as Phase 19 (D28).
- From the ChatGPT plan, not adopted (reasons in `research/2026-11-14-chatgpt-plan-comparison.md`): organization-configured reader taxonomies and reader presets; `optional` approval and a separate auto-publish switch; edition-aware retrieval and per-page edition classification; a version selector; Ask AI on a page; reader analytics.
- Languages other than TypeScript for SDK generation.
- Writing documentation with a model on the server. Agents write; the server stores, checks and assembles.
- Translating documentation.
- Rewriting existing pages in bulk. Pages change when their code changes or in a documentation Run.
- Subscription and harness discovery, T3 Code and swarm work (a separate plan).
- Synchronizing an organization's rules, skills, agent files and instruction files across repositories (D26; its own Issue).
- Splitting the monorepo, moving entities between Projects, and reading documentation of an older SDK version (D24; follow-up Issues).
- Removing the repository `docs/` folder.

## 10. Issues to file when this plan is approved

- One Issue per phase under a Goal "Progressive documentation standard" in `PROJ`, including Phases 14–19, 11a and 11b. PROJ-184's Phases 1–9 are merged, so only Phase 11b stays blocked (by PROJ-184 Phase 10).
- Bug, filed now rather than at Phase 0 because it misleads every reader: written Docs pages never become current ("Current 0 · Under review 26"); fixed by Phase 14.
- Bug: pages whose source files were deleted are reported documented and never stale; fixed by Phase 18.
- Netlify: merge-time reference generation reads only `VERCEL_GIT_COMMIT_SHA` or `GITHUB_SHA`; fixed by Phase 18 step 4.
- Follow-up: an option to publish written docs only when their change merges (`docs.publishAt: merge`), after Phase 18.
- Follow-up: release applicability on publications (published for release X; merged but not deployed), once 876 keeps release records for Projects.
- Follow-up: reader analytics for Docs (search success, zero-result searches, page reads), privacy-safe.
- Synchronize an organization's rules, skills and instruction files across its repositories, with 876 as the source (D26).
- Move Software Entities and their pages between Projects (D24).
- Versioned documentation for Packages (D24).
- Generators for other languages, starting with C headers (D23).
- The four remaining generators (§9).
- Storing screenshots for `ui-surface` pages through Storage (shared with the definitions plan's binary-reference Issue).
- Customer-visible documentation, as its own plan.

## 11. Risks

| Risk | Mitigation |
| ---- | ---------- |
| The hub looks empty until PROJ has products | Phase 17 seeds PROJ's five products and places every page before the owner looks; 16b falls back to the old menu for a Project with no products |
| The catalog read is slow for a Project with many pages | it reads the page list once and the entity list once and computes in memory; set menus are per product and set; measured on PROJ in 16a's report |
| Field homes (D32) hide prose a writer meant to show | only placeholders and exact repeats are hidden; Phase 15's tests cover both; 11a's review checks every page in the reader |
| Approval on leaves pages unpublished indefinitely | Coverage's `Awaiting approval` tab lists them with the date; the default is off |
| Wave 0 and Wave 1 edit the same SDK file (`docs-templates.ts`) | Wave 0 adds only `section`, `FIELD_SECTIONS` and `DOCS_SETS`; briefs 02 and 03 were corrected to build on them |
| `extensive` makes every change expensive: more pages, more tokens | It is opt-in per organization, team or project. Generators remove the reference work. Phase 11 measures the cost per changed feature on 876's own work and reports it |
| Agents fill required fields with plausible guesses | The guide forbids a guess that reads as fact; `inferred` and the trust line make uncertainty visible (D15); merge reconciliation checks drafts against merged code |
| Replacing the `feature` template makes every existing feature page "incomplete" at once | Pages are evaluated only when their source changes or in a documentation Run (D07). Coverage reports them as written under an earlier template, not as failures |
| Documentation is skipped because nothing blocks | Requirements are computed and shown after every documentation call and at the end of a session (D20); coverage shows what is open (D11); an organization that wants more sets the gate (D08) |
| The gap computation is slow on a large map | It runs per entity subtree with pagination; Project totals are computed on reconcile and stored on the entity depth, not on every read |
| TypeDoc output shape differs between versions | The generator declares the TypeDoc major version it accepts and rejects others with a clear error; fixtures are version-tagged |
| Longer plans, briefs and reports cost more to write | The three sections are short lists. `brief_context` pre-fills the Brief's. Trivial work has no Plan and no Brief (D17) |
| "What is known" bloats worker context | It is bounded to ten entities and to identifiers, never page bodies (D20) |
| The System map leaks names across Projects | Redaction is tested with a reader who has one Project only; the brief goes to the stronger worker |
| This plan and the definitions plan edit the same SDK files | This plan starts after that plan's Phases 1–4 are merged; briefs are written then |

## 12. Choices made on the owner's behalf

The owner asked for the decisions to be made now. These are the ones where he had not stated a preference. Each is reversed by amending the decision file named and fixing the briefs it lists.

| Choice | Decided | Decision | To reverse, change |
| ------ | ------- | -------- | ------------------ |
| Default depth | `standard`; 876's organization sets `extensive` | D06 | the default in brief 03 |
| Default gate | `off`; 876's organization sets `all` | D08 | the default in brief 05 |
| New page kinds | screens, permissions, runbooks, quickstarts | D04 | drop the kind from briefs 02 and 03 |
| Stage names | Start, Understand, Plan, Assign, Build, Report, Review, Close; offered, never required | D17 | the guide text in `guidance/agent-text.md` §8 |
| SDKs | Packages; their own Project only when they have their own repository | D24 | nothing in code; D24 only |
| Rules, skills and instruction-file synchronization | a separate plan; this plan fixes the principle | D26 | — |
| First areas to document in Phase 11 | PROJ's MCP server, Projects API reference, and the web app's Issues and Plans areas (11a); then Invoice's Invoices and Payments and the Billing service (11b) | D33 | the tables in briefs 11a and 11b |
| Doc set names | Overview, Get started, Guides, Knowledge base, API reference, SDK reference, CLI reference, MCP tools, Configuration, Metrics and reports, Changelog, For maintainers | D27 | `guidance/agent-text.md` §6.1 and `DOCS_SETS` |
| Docs hub place | a sidebar entry `Docs` under Plan, directly after Projects | D27 | brief 16b step 1 |
| What approval holds | the new revision; readers keep the previous one; requirements still close on write | D29 | brief 14 |
| No edition badge on pages | the Project says the edition | D30 | D30 |
| Archived in PROJ | the five root stubs, Live view v2, Delegation implementation in progress, the Claude Code permissions installer | D30 | brief 17 step 4 |
| Product names in PROJ | Projects web app, Projects API, MCP server, eight76 CLI, Projects SDK | D27 | brief 17 step 2 |
| Where cross-product guides live | the Project's own pages, under a `self-hosting` Product Area bound to the anchor | D27 | brief 17 step 3 |
| Change-note phrases flagged | `as before`, `unchanged by this change`, `this change`, `this phase`, `in this PR`, `PR #`, `previously`, `implementation in progress`, `remain unfinished` | D34 | the constant in brief 04 step 4a |
| API reference opens with | Basics: Introduction, Authentication, Errors | D28 | brief 16a step 5 |

## 13. Release gate

Unit suites of the touched SDK, API, MCP and web modules; MCP and CLI type-checks; docs integration tests for depth, field checks, gaps and generators; the gate migration applied to a copy of the policy table; `pnpm check:instructions`; the edition feature map test; TypeDoc generation against this repository's own SDK; one first map and one documentation Run on a real Project before Phase 11b starts. For Wave 0: the readiness grep of brief 14 prints nothing; `apps/api/openapi/integration.json` matches `buildIntegrationOpenApi()`; the owner has looked at PROJ's hub, one product and the API reference before Phase 11a starts.

## 14. Resume guide

1. `cd /root/projects/876-projects && git status`. The branch exists only after Phase 0.
2. Read `runbook.md` §4 (status).
3. Read this file, then `guidance/documentation-standard.md`, then the decisions the current brief names, then the newest file in `reports/`.
4. If a brief and a decision disagree, the decision wins; fix the brief first.
5. If `AGENTS.md`, `CLAUDE.md` or the owner disagrees with this plan, they win; record the change as a new decision file and update the briefs it touches.
