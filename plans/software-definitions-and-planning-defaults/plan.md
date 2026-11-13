# Software definitions and planning defaults

|          |                                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status   | **Decided, 2026-11-13.** The owner asked for the decisions to be made now and the briefs written. D01–D16 are accepted; §12 lists the choices made on his behalf. No code has changed. |
| Base     | Community `main` at `c7b2d1d9`. Monorepo branch `docs/product-sdks-and-operator-scope` at `709e43724` (read for evidence only).                                              |
| Branch   | Community: `feature/software-definitions-and-planning-defaults`, created by the orchestrator at launch. Monorepo (Phase 10 only): `feat/projects-software-map-inputs`.       |
| Editions | Everything is shared (D16). Projects Cloud receives it through the Community pin.                                                                                            |
| Starts   | After the monorepo plan `plans/product-sdks-and-operator-scope` is complete (owner, 2026-11-13). Phase 10 additionally needs its P11 `done`.                                 |
| Tracking | 876 Projects Issue **PROJ-184** (`runbook.md` §7). This folder is the working copy and is uploaded with `plan_import` (D11).                                                |

## 1. Summary

Three outcomes, one delivery:

1. **Definitions are pinned.** Work terms, software terms and page terms are three separate vocabularies (D01). Software is broken down with five questions into fifteen kinds (D02). "Module" means code; a product module is a Product Area (D03). "Scope" is never used alone (D08). Every relation type has a definition (D06). The full text is in `guidance/definitions.md` and is installed verbatim.
2. **The Software map follows the definitions.** One table decides which entity a page describes and one table decides what a detected container becomes (D04, D05). Business Rule is a kind a Decision can govern (D02). Shared software is documented once and related to across Projects (D07). Metrics and analytics reports get generated pages (D09).
3. **Planning records are written in the repository, uploaded completely, and explain the code.** The folder standard has three tiers with a condition for each optional folder (D10). `during-work` is the default (D11). Every file is stored in 876 (D12). A Docs page shows why the software is the way it is (D13). Every implementation report explains the code it produced (D14). Missing sections in plans and briefs are reported (D15).

The answer to the question that started this ("is the algorithm a project, a process, a system, a module, a feature or a subsystem?") is `guidance/definitions.md` §8: it is a Subsystem, with one Workflow for its steps and one Business Rule per formula; the features that show its results are separate; it is never a Project.

## 2. Current evidence (verified 2026-11-13)

Paths are relative to the Community repository unless they start with `monorepo:`.

### Vocabulary and kinds

| Fact | Where |
| ---- | ----- |
| Fourteen entity kinds in a flat list; no `business-rule`; no families. | `sdk/src/types/software.ts` `SOFTWARE_ENTITY_KINDS` |
| Kind text (label, definition, agentDefinition, notToBeConfusedWith) and the block served to agents. | `sdk/src/software-vocabulary.ts`; served by `mcp/src/vocabulary-instructions.ts` |
| Ten relation types with no definitions. | `sdk/src/types/software.ts` `SOFTWARE_RELATION_TYPES` |
| Work vocabulary v5, generated into a document by a script. | `sdk/src/vocabulary.ts`, `scripts/generate-projects-vocabulary.ts`, `docs/projects/modern-work-vocabulary/terminology.md` |
| The agent guide teaches Business rule as a breakdown level. | guidance `projects/progressive-docs`, section "How to break software down" (`sdk/src/guidance/seed.ts`) |

### Pages and seeding

| Fact | Where |
| ---- | ----- |
| `business-rule`, `sdk-resource`, `sdk-method` pages and every unlisted page kind create an entity of kind `module`. | `apps/api/src/modules/docs/docs.unit-entity.ts` `entityShapeForUnit` |
| `docs_init` maps a web application to `application` and a library to `package`. | `apps/api/src/modules/docs/docs.init.ts` `ENTITY_MAPPING` |
| `software_structural_seed` maps an app to `service`, a package and an SDK to `module`, an API to `subsystem`. | `apps/api/src/modules/software/software.seed.ts` `ROOT_DEFAULTS` |
| Twenty-one page kinds; `endpoint` has `auth` and an undescribed `scopes: string[]`. | `sdk/src/docs-templates.ts` `DOCS_UNIT_KINDS`, template `endpoint` |
| Unit keys start with the page kind (`kind:container/name`). | `sdk/src/types/docs-units.ts` `docsUnitInputSchema` |
| Reference generators: OpenAPI and the error catalog only. | `apps/api/src/modules/docs/docs.collectors.ts` |
| A relation requires both entities in the same Project. | `apps/api/src/modules/software/software.service.ts` `relate` |
| Decisions can reference `software-entity` and `doc` with `governs`, `implements`, `documents`, `supports`, `conflicts-with`. | `sdk/src/types.ts` `decisionTargetTypeSchema`, `decisionRelationSchema` |

### Planning records

| Fact | Where |
| ---- | ----- |
| `planning.repoStorage` defaults to `ask`; values `ask`, `during-work`, `permanent`, `never`; organization, team and project scope; enforced. | `sdk/src/preferences/catalog.ts` |
| `plans.detailLevel` and `briefs.detailLevel` default to `detailed`. | same file |
| The `detailed-engineering` profile sets `planning.repoStorage: during-work`. | `sdk/src/preferences/profiles.ts` |
| Agents are told the file naming only; no text describes the layout or when a folder is needed. | `sdk/src/guidance/seed.ts` `preferences/phase-naming`; `sdk/src/guidance/agent-instructions.ts` |
| The folder parser collects `runbook.md`, `guidance/`, `research/`, `verification/`, `references/` into `attachments`; `tools/` is ignored. | `sdk/src/planning-folder.ts` `parsePlanningFolder` (line 422) |
| Nothing reads `attachments`: they are dropped on import. | `apps/api/src/modules/delivery/delivery.plan-import.ts` (no reference) |
| Document templates exist for plan, runbook, shared rules, brief, small brief, decision and reports; only reports are checked. | `sdk/src/guidance/contracts.ts` `DOCUMENT_TEMPLATES`, `evaluateReport` |
| The implementation report has no section that explains how the result works. | same file, template `report-implementation` |
| `phase_docs_draft` and `change_tour_get` already assemble records for a phase and for a Run. | `mcp/src/planning-tools.ts`, `mcp/src/software-tools.ts` |

### Monorepo, after its plan

| Fact | Where |
| ---- | ----- |
| A product module is a runtime module key; a statistics manifest must list every one, and a test fails otherwise. | `monorepo:plans/product-sdks-and-operator-scope/decisions/D15-…md`; `monorepo:packages/invoice/src/statistics.ts` |
| Two kinds of SDK: capability (client of one service) and product (client of one product host). | `monorepo:…/decisions/D01-two-kinds-of-sdk.md` |
| Access is principal × scope; scope is one organization or all (operator only). Every metric and report declares `scopes` and `category`. | `monorepo:…/decisions/D05`, `D14` |
| Services define statistics, products compose them, Console federates. | `monorepo:…/decisions/D13-statistics-ownership.md` |
| 876 tracks work in one Project per product: `INV`, `CONS`, `PROJ`, `CLOUD`. | 876 Projects, `projects_list` |

## 3. Target architecture

```
                 sdk/src/vocabulary.ts            work terms (unchanged)
                 sdk/src/software-vocabulary.ts   kinds, families, relations, block      ← Phase 1
                 sdk/src/docs-templates.ts        page kinds, DOCS_UNIT_ENTITY_SHAPE,    ← Phases 2, 9
                                                  SOFTWARE_CONTAINER_SHAPE
                        │ read by
        ┌───────────────┼──────────────────────────────┐
  apps/api docs + software        mcp tool text        scripts/generate-projects-vocabulary.ts
  (one mapping, relations         (kind and relation   → docs/projects/software-vocabulary.md
   across Projects)                descriptions)

  plans/<slug>/ in the repository  ──plan_import──▶  Plan, Phases, Briefs, Decisions, Reports
        (working copy, D11)                           PlanDocument (runbook, guidance, research,   ← Phase 6
                                                      verification, reference)
                                                             │ Decision —supports→ plan-document   ← Phase 8
  Docs page of an entity  ◀── "Why it is this way": Decisions, Background, Changed by, How it works now
```

What each part owns:

- **SDK** owns every definition and both mapping tables. Nothing else defines a kind, a label or a mapping.
- **`apps/api`** owns the rules: which entity a page attaches to, who may relate across Projects, what an import stores, when a plan is incomplete.
- **MCP, CLI and web** are adapters: they show SDK text and call the API.
- **The planning folder** is the working copy. 876 is the store. Docs describe the software; Plan documents describe one delivery.

## 4. Contracts and data model

Detail is in the decision named. Types are the shapes workers implement; child briefs give exact code.

### SDK (`@876/projects`)

```ts
// sdk/src/types/software.ts — D02
SOFTWARE_ENTITY_KINDS = [..., 'workflow', 'business-rule', 'worker', ...]   // 15

// sdk/src/software-vocabulary.ts — D02, D06
export const SOFTWARE_KIND_FAMILIES = ['product','architecture','runtime','contracts','behaviour'] as const
export function softwareKindFamily(kind: SoftwareEntityKind): SoftwareKindFamily
export const softwareFamilyVocabulary: Record<SoftwareKindFamily, { label: string; question: string }>
export const softwareRelationVocabulary: Record<SoftwareRelationType, { definition: string }>

// sdk/src/docs-templates.ts — D04, D05, D09
export const DOCS_UNIT_ENTITY_SHAPE: Record<DocsUnitKind,
  | { creates: { kind: SoftwareEntityKind; profile: SoftwareProfile }; onlyIn?: readonly DocsProjectType[] }
  | { attachesTo: 'owner' | 'sdk-resource' }>
export const SOFTWARE_CONTAINER_SHAPE: Record<DocsProjectType,
  { kind: SoftwareEntityKind; profile: SoftwareProfile } | { skip: string }>
DOCS_UNIT_KINDS = [..., 'metric', 'analytics-report']                        // 23

// sdk/src/types/docs-init.ts — D03
names[].modules?: { key: string; label: string; description?: string }[]

// sdk/src/types/software.ts — D07
softwareRelationInputSchema: { toEntityId, type, note?, toProject? }

// sdk/src/types.ts — D13
decisionTargetTypeSchema: [..., 'plan-document']

// sdk/src/guidance/contracts.ts — D14, D15
export function evaluateDocument(templateKey: string, body: string): ReportFinding[]
```

### Preferences (D11, D15)

| Key | Change |
| --- | ------ |
| `planning.repoStorage` | default `ask` → `during-work`; new description |
| `planning.completenessCheck` | new: `off` \| `warn` \| `block`, default `off`, enforced |

### Data

| Change | Decision | Migration |
| ------ | -------- | --------- |
| New table `projects_plan_documents` (`PlanDocument`), unique `(plan_id, path)` | D12 | additive |
| `projects_software_entities`: rows with `kind = 'module' AND profile = 'business-rule'` become `kind = 'business-rule'` | D02 | data update, one statement |
| No schema change for cross-Project relations | D07 | — |

Development and production share databases. Workers never run migrations; the orchestrator reads the SQL and applies it (`runbook.md` §6).

### API and tools

| Surface | Change | Decision |
| ------- | ------ | -------- |
| `docs_write` | fails with `projects/docs-unit-owner-not-found` (422) when a page must attach and no owner exists | D04 |
| `docs_init` | accepts `names[].modules`; creates Product Areas | D03 |
| `software_entity_upsert` relation input | accepts `toProject`; `projects/software-relation-forbidden` (403) | D07 |
| `software_entity_get` | relations carry the other Project's key and name, or are redacted | D07 |
| `plan_import` | stores documents; new summary lines; new description | D12 |
| `plan_documents_list`, `plan_document_get` | new read tools | D12 |
| `plan_create`, `plan_update`, `briefs_create`, `briefs_update`, `plan_import` | return missing sections; `projects/planning-incomplete` (422) under `block` | D15 |
| `decision_references_update` | accepts target type `plan-document` | D13 |
| `phase_docs_draft` | includes each report's "How it works now" | D14 |
| `docs_collect_reference` | generator `statistics` | D09 |

## 5. Decisions

| Id | Decision | Status |
| -- | -------- | ------ |
| [D01](decisions/D01-three-vocabularies-one-home-each.md) | Three vocabularies; a term lives in exactly one | Accepted |
| [D02](decisions/D02-five-questions-fifteen-kinds.md) | Five questions, fifteen kinds; Business Rule becomes a kind | Accepted |
| [D03](decisions/D03-module-means-code-product-modules-are-areas.md) | "Module" means code; a product module is a Product Area | Accepted |
| [D04](decisions/D04-page-kinds-map-to-entity-kinds.md) | Each page kind describes one entity kind; no fallback Code Module | Accepted |
| [D05](decisions/D05-one-seeding-table.md) | One table decides what a detected container becomes | Accepted |
| [D06](decisions/D06-relation-types-are-defined.md) | Every relation type has one definition and one direction | Accepted |
| [D07](decisions/D07-owner-documents-once.md) | Shared software is documented once and related to across Projects | Accepted |
| [D08](decisions/D08-scope-is-never-a-bare-word.md) | "Scope" is never used alone; endpoints state permissions and data scope | Accepted |
| [D09](decisions/D09-metrics-and-analytics-reports-are-generated-reference.md) | Metrics and analytics reports get generated pages | Accepted |
| [D10](decisions/D10-folder-standard-in-three-tiers.md) | The planning folder has three tiers; each optional folder has a condition | Accepted |
| [D11](decisions/D11-repository-first-then-uploaded.md) | Plans are written in the repository first and uploaded; this is the default | Accepted |
| [D12](decisions/D12-every-file-is-imported.md) | Every file is stored in 876; extra files become Plan documents | Accepted |
| [D13](decisions/D13-planning-records-feed-docs.md) | A Docs page shows why, from the planning records | Accepted |
| [D14](decisions/D14-reports-explain-the-code.md) | Every implementation report explains the code it produced | Accepted |
| [D15](decisions/D15-detail-is-checked.md) | Detailed is the default; missing sections are reported | Accepted |
| [D16](decisions/D16-editions-and-timing.md) | Everything is shared; the monorepo half waits for the monorepo plan | Accepted |

## 6. Phases

A phase that is not split has one detailed brief. A split phase has an index file and child briefs that hold all the detail. Every phase has its brief in `briefs/`, written on 2026-11-13 against `main` at `c7b2d1d9`. Each brief lists under "Confirm first" what an earlier phase may have moved; the orchestrator checks those points before launching it and corrects the brief.

| Phase | Outcome | Wave | Depends on | Size | Touches | Brief |
| ----- | ------- | ---- | ---------- | ---- | ------- | ----- |
| 0 | Monorepo contracts re-checked; `guidance/` corrected; Issues filed; branch created | 1 | monorepo plan complete | — | this folder | orchestrator, no brief |
| 1 | The SDK has fifteen kinds, families, relation definitions, the new kind text and vocabulary block; `docs/projects/software-vocabulary.md` is generated | 1 | 0 | M | `sdk/src/types/software.ts`, `sdk/src/software-vocabulary.ts`, `scripts/`, `docs/projects/`, MCP relation description | [briefs/01](briefs/01-vocabulary-and-kinds.md) |
| 2 | One mapping for pages and one for containers; `docs_write` never creates a fallback Code Module; existing business-rule rows carry the new kind | 1 | 1 | M | `sdk/src/docs-templates.ts`, `apps/api/src/modules/docs/docs.unit-entity.ts`, `docs.init.ts`, `apps/api/src/modules/software/software.seed.ts`, `apps/api/src/http/errors.ts`, one migration | [briefs/02](briefs/02-one-mapping-for-pages-and-seeds.md) |
| 3 | `docs_init` creates Product Areas from a module catalog | 1 | 2 | S | `sdk/src/types/docs-init.ts`, `apps/api/src/modules/docs/docs.init.ts`, `docs.init.repository.ts`, `mcp/src/docs-init-tool.ts` | [briefs/03](briefs/03-product-areas-from-a-catalog.md) |
| 4 | A relation can point to an entity in another Project, with read access enforced and redaction for readers without it | 2 | 1 | M | `sdk/src/types/software.ts`, `apps/api/src/modules/software/`, `mcp/src/software-tools.ts`, `src/features/software` | [briefs/04](briefs/04-relations-across-projects.md) |
| 5 | `during-work` is the default; the guide `projects/planning-folder` exists; orchestrator and solo text name it; the report template has "How it works now" | 1 | 0 | S | `sdk/src/preferences/`, `sdk/src/guidance/` | [briefs/05](briefs/05-planning-folder-default-and-guide.md) |
| 6 | Every file of a planning folder is stored: `PlanDocument`, import, export, two read tools, a list on the Plan page | 2 | 5 | L | `apps/api/prisma/schema/plans.prisma`, `apps/api/src/modules/delivery/delivery.plan-import.ts`, `apps/api/src/modules/plans/`, `sdk/src/planning-folder.ts`, `sdk/src/plans.ts`, `mcp/src/plan-import-tools.ts`, `mcp/src/planning-tools.ts`, `cli/src/plans.ts`, Plan page | [briefs/06](briefs/06-plan-documents.md) (index), 06a–06e |
| 7 | Plans and briefs are checked against their templates; `planning.completenessCheck` decides warn or block | 2 | 5 | M | `sdk/src/guidance/contracts.ts`, `sdk/src/preferences/catalog.ts`, plan and brief services, `delivery.plan-import.ts`, `apps/api/src/http/errors.ts` | [briefs/07](briefs/07-completeness-check.md) |
| 8 | Entity pages show "Why it is this way"; Decisions can cite a Plan document; `phase_docs_draft` returns walkthroughs | 3 | 4, 6 | L | `sdk/src/types.ts`, `apps/api/src/modules/delivery/delivery.decision-references.ts`, phase docs draft service, `src/features/docs`, `src/features/software` | [briefs/08](briefs/08-why-it-is-this-way.md) (index), 08a–08c |
| 9 | Endpoint pages have `permissions` and `dataScope`; `metric` and `analytics-report` pages are generated by `docs_collect_reference` | 3 | 2 | M | `sdk/src/docs-templates.ts`, `sdk/src/docs-rules.ts`, `sdk/src/types/docs-collectors.ts`, `apps/api/src/modules/docs/docs.collectors.ts`, `src/features/docs` | [briefs/09](briefs/09-interface-and-statistics-pages.md) |
| 10 | Monorepo: each product's module catalog is passed to `docs_init`; a script exports the metric and report registries; the Community pin is bumped | 3 | 3, 9, monorepo P11 `done` | M | `monorepo:scripts/`, `monorepo:packages/projects-hosted`, the pin | [briefs/10](briefs/10-monorepo-inputs.md) |
| 11 | Every agent-facing text is checked against `guidance/`; architecture docs, domain model, MCP agent guide and the edition feature map are updated; the folder is imported; final report | 3 | all | M | `docs/`, `sdk/src/product/editions.ts`, this folder | orchestrator, no brief |

Order inside a wave, what may run in parallel and which worker takes which brief: `runbook.md` §2.

### What each phase proves

| Phase | Done when |
| ----- | --------- |
| 1 | `softwareKindFamily` returns a family for all fifteen kinds; the vocabulary block contains the five-question paragraph and thirteen rules; the generated document equals the committed one; MCP tests pass |
| 2 | A `config` page with no owner fails with the new error; a `job` page creates a `worker`; both seeding tools give the same kind for the same container; after the migration no row has kind `module` with profile `business-rule` |
| 3 | `docs_init` with two modules creates two `area` entities with `attributes.moduleKey`, parented to the application; a second run creates none |
| 4 | A caller without read access to the target Project gets 403; a reader without it sees the relation redacted; same-Project relations are unchanged |
| 5 | A fresh organization resolves `planning.repoStorage` to `during-work`; `guidance_get("projects/planning-folder")` returns the guide; the implementation report template lists `walkthrough` as required |
| 6 | Importing `plans/preferences-and-planning-records` stores its runbook, guidance, research and review files as documents; a second import reports them unchanged; export writes them back byte for byte |
| 7 | With the preference unset, nothing is reported; a plan without "Current evidence" returns a warning under `warn` and a 422 under `block`; an index brief is not reported |
| 8 | An entity governed by a Decision that cites a research document shows Decision, Background and Changed by; a reader without Plan access does not see document bodies |
| 9 | The `statistics` generator creates one page per metric and report from a fixture export and is idempotent; an endpoint page without `dataScope` is reported by `docs_check` when its source changes |
| 10 | Running the export in the monorepo and `docs_collect_reference` yields 31 or more pages for Billing and Core registries; `INV` has one Product Area per runtime module key |
| 11 | No `TODO(guidance)` remains; `pnpm check:instructions` passes; the final import reports no problems |

## 7. Failure and recovery

| Failure | Behaviour |
| ------- | --------- |
| `docs_write` cannot find an owner for an attaching page | 422 with the fix in the message; nothing is written for that unit; other units in the call are unaffected |
| The target Project of a relation is unreadable or missing | 403 or 404; no relation is stored |
| An import hits a document over the size limit or a binary file | the file is listed under "not uploaded" in the summary; the rest of the import succeeds |
| Import under `block` with incomplete files | nothing is imported; every incomplete file and its missing sections are listed |
| 876 is unreachable while planning | the folder is written anyway; import happens later; `planning.recordsIn876: when-reachable` already covers this |
| The business-rule data migration is applied twice | no effect: the statement matches no rows the second time |

## 8. Editions

All shared (D16). `docs/architecture/editions-feature-map.md` and `sdk/src/product/editions.ts` gain rows for Plan documents, the completeness check, cross-Project relations and the statistics generator in Phase 11.

## 9. Out of scope

- Subscription, harness and model-route discovery, T3 Code integration, and the swarm experiment from the owner's notes of 2026-11-13. They are a separate plan.
- A rules, skills or agents marketplace.
- Changing the monorepo's own vocabulary, rules or module catalog.
- Rewriting existing Docs pages or existing Software Entities, other than the one data migration in D02.
- Binary files in `references/` (needs canonical Storage).
- Automatic generation of Docs pages from plans (D13).
- Removing the repository `docs/` folder.
- Deployment and production migrations: they need the owner's go.

## 10. Issues to file when this plan is approved

- One Issue per phase under a Goal "Software definitions and planning defaults" in `PROJ`; Phase 10 in `CLOUD`.
- Remove `software_structural_seed` once its callers are checked (D05).
- Store binary reference files of a Plan through Storage (D12).
- Re-kind existing fallback Code Modules created by `docs_write` before D04 (a review list, not an automatic rewrite).
- Subscription and harness discovery (the separate plan in §9).

## 11. Risks

| Risk | Mitigation |
| ---- | ---------- |
| The monorepo plan changes a contract before it ends (manifest shape, scope names) | Phase 0 re-reads its `plan.md` §5 and D13–D15 and corrects `guidance/definitions.md` §8 and D09 before any brief launches |
| Changing the default of `planning.repoStorage` changes behaviour for every organization that never set it | Intended (D11). An enforced `never` or `ask` set by an organization is untouched. Stated in the release note |
| `docs_write` starts failing for agents that relied on the fallback entity | The error message says exactly what to do; `docs_init` creates the owners. Phase 2 runs the existing docs test suite and a fixture of all 23 page kinds |
| Cross-Project relations leak names to readers without access | D07 redaction is tested in Phase 4 with a reader that has access to one Project only; the brief goes to the stronger worker |
| Plan documents store secrets pasted into research notes | The importer runs the existing secret scan of the repository-instructions importer (preferences plan, Phase 11) on document bodies; a hit blocks that file. To confirm that scan's function name before brief 06b |
| A worker invents definitions or guidance text | Shared rules: text comes only from `guidance/`; the review diffs installed text against it |
| The host kills type-checks | Scoped tests only; MCP and CLI type-checks one at a time (`briefs/00-shared-rules.md` §4) |

## 12. Choices made on the owner's behalf

The owner asked for the decisions to be made now. Each choice is reversed by amending the decision file named and fixing the briefs it lists.

| Choice | Decided | Decision | To reverse, change |
| ------ | ------- | -------- | ------------------ |
| Business Rule as a fifteenth kind | yes | D02 | briefs 01 and 02 |
| A product module is a Product Area, not a new kind | yes | D03 | brief 03 |
| Relations may cross Projects | yes | D07 | drop brief 04 |
| `during-work` as the default for plans in the repository | yes, where the user and the repository say nothing | D11 | brief 05 |
| Completeness check default | `off`; 876's organization sets `warn` | D15 | brief 07 |

## 13. Release gate

Unit suites of the touched SDK, API, MCP and CLI modules; MCP and CLI type-checks; delivery-db integration tests for import, documents and decision references; the import check of `plans/preferences-and-planning-records` and of this folder; `pnpm check:instructions`; the edition feature map test; one real `docs_init` plus `docs_collect_reference` run against the monorepo in Phase 10.

## 14. Resume guide

1. `cd /root/projects/876-projects && git status`. The branch in the header exists only after Phase 0.
2. Read `runbook.md` §5 (status). It says which phase is current.
3. Read this file, then the decisions the current brief names, then the newest file in `reports/`.
4. If a brief and a decision disagree, the decision wins; fix the brief before launching it.
5. If `AGENTS.md`, `CLAUDE.md` or the owner disagrees with this plan, they win; record the change as a new decision file and update the briefs it touches.
