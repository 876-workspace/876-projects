# Progressive Docs

Docs describe the software as it exists, so a person can understand an application without reading its code. Agents write them progressively: each change documents the part it touched. The agent-facing guide is the `projects/progressive-docs` guidance entry (`sdk/src/guidance/seed.ts`).

## Structure

Pages are documentation units hung on the Software map (`SoftwareEntity`): applications, services and packages, subsystems, features, workflows, business rules, interfaces and data models. Unit kinds and their templates live in `sdk/src/docs-templates.ts`; each template has described fields, sections and optional exhibits. Structured fields are stored with the page and rendered as tables, badges and code panels by the reader (`src/features/docs`).

The Software map has fifteen entity kinds in five families (product, architecture, runtime, contracts, behaviour), defined in `sdk/src/software-vocabulary.ts`. Business Rule is a behaviour kind for a policy or calculation. Module means a code boundary; a product module that an application declares in a catalog becomes a Product Area through the `docs.init` workflow (`names[].modules`). A relation may target an entity in another Project of the same organization (`toProject`); both Projects show it, and the source Project can remove it. Every page needs an owning Software Entity: a page whose source paths have no owner is refused with `projects/docs-unit-owner-not-found`.

## Reasons and reference pages

- **Why it is this way.** `GET docs/why` (`docs.why.ts`) returns the Decisions that govern an entity and its pages (in force first, newest first, at most 20), the Plan documents they cite as background, and up to 10 Runs that changed it with whether the final report has the "How it works now" section. The reader shows it as the "Why it is this way" panel.
- **Plan documents.** A planning folder's runbook, guidance, research, verification and reference files are stored as Plan documents by the `plan.import` workflow (`tools/` is skipped). A Decision cites one with a `supports` reference. `projects_read resource plan_document` read them.
- **Statistics.** the `docs.collect_reference` workflow with generator `statistics` takes a registry export (`{ metrics, reports }`) and publishes one `metric` or `analytics-report` page for each entry, attached to the Software Entity that owns its source. Unchanged pages are skipped and authored prose is kept. The `statistics` rule in `sdk/src/docs-rules.ts` asks for a refresh when files under `metrics`, `reports` or `statistics` paths change.
- **Completeness check.** The `planning.completenessCheck` preference (off by default; warn or block) checks `plan.md` and Briefs for missing required sections on create, update and import.

## Reading, depth and approval

- **Docs hub.** The Docs entry lists each Project's products (Applications, Services and Packages under its anchor) and their doc sets: Overview, Get started, Guides, Knowledge base, reference sets, Changelog. The catalog is computed by `docs.catalog.ts` from the page list and the Software map; a page is placed by walking up its entity's parents. A reference set reads in two columns, resources on the left, each operation with its description and types in the centre and code on the right.
- **Preferences.** `docs.depth` (`basic`, `standard`, `extensive`; default `standard`) decides which rules apply (`minDepth`) and which template fields are required (`level`). `docs.gate` (`off`, `contracts`, `all`; default `off`) decides whether open requirements block successful Run completion. `docs.approval` (`off`, `on`; default `off`) decides whether a written page waits for a person with `docs.maintain` before readers see it. A Run keeps the depth and gate it started with.
- **Required fields.** A page whose template fields required at the depth are missing keeps its requirement open (`incomplete`); the `docs.write` workflow lists the missing fields and flags placeholders and change notes without refusing the write.
- **Readiness.** One function gives four states: current, needs update, missing, awaiting approval. Merge reconciliation verifies written pages against the merged code and marks pages whose sources were removed out of date.

## Gaps, generators and views

- **Gaps.** `docs.gaps.ts` computes, for an entity subtree or a Project, which pages the depth requires and their state. `projects_read resource docs_gap` reads it, Maintain's Coverage shows it, and an entity's depth is derived from it at merge. A Brief of kind `documentation` documents one area.
- **Known and next.** `projects_context` list the pages and Decisions that already cover the scope paths. the `docs.check` workflow, the `docs.write` workflow, the `execution.report` workflow and `projects_session end` end with the open documentation requirement, and `projects_context` returns `compliance.docs`.
- **Generated reference.** the `docs.collect_reference` workflow collectors: `openapi`, `876-error-registry`, `statistics`, `typedoc`, `schema` and `mcp-tools`. Each stores a bounded snapshot and refreshes only generator-owned fields; authored prose survives.
- **Views.** The System map (organization-wide, hiding Projects a reader cannot open), What changed (completed Runs with their "How it works now"), Undecided (rules and questions nobody decided, one action to propose a Decision) and Coverage are computed from existing records. None is written by hand.

## Documentation contract

`sdk/src/docs-rules.ts` maps changed paths to requirements in three tiers:

| Tier          | Examples                                                                                                      | Resolution                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| contract      | SDK exports, HTTP routes, data models, events, CLI commands, shared UI components, new application or package | A fresh page. No-impact is rejected. Blocks successful Run completion when the organization sets `docs.gate` to `contracts` or `all`. Off by default. |
| behaviour     | Business rules, jobs, integrations, configuration, error codes, delivered Feature Issues                      | A fresh page or a specific no-impact reason (`DocsRequirementResolution`).                                                                            |
| informational | Other source                                                                                                  | Never blocks.                                                                                                                                         |

`resolveDocsRequirements` (`sdk/src/docs-requirements.ts`) applies the rules; the API (`docs.units.ts`, `docs.reconcile.ts`) evaluates them against pages, source hashes and recorded no-impact reasons. Requirements derive from the Run's server-recorded changed paths, so a successor agent sees the same open work. Failed, cancelled and interrupted Runs still terminate.

## Tools

- the `docs.check` workflow: requirements, owning entities, coverage and templates for changed paths at the resolved depth; records no-impact reasons.
- `projects_read resource docs_gap`: what an entity or Project still owes.
- the `docs.write` workflow: publishes up to eight units as drafts; post-merge reconciliation verifies and promotes them.
- the `docs.init` workflow: registers applications and packages from manifests and creates stub pages, without reading source bodies.
- the `docs.draft` workflow, the `docs.collect_reference` workflow: phase summaries and generated reference.
