# Progressive Docs

Docs describe the software as it exists, so a person can understand an application without reading its code. Agents write them progressively: each change documents the part it touched. The agent-facing guide is the `projects/progressive-docs` guidance entry (`sdk/src/guidance/seed.ts`).

## Structure

Pages are documentation units hung on the Software map (`SoftwareEntity`): applications, services and packages, subsystems, features, workflows, business rules, interfaces and data models. Unit kinds and their templates live in `sdk/src/docs-templates.ts`; each template has described fields, sections and optional exhibits. Structured fields are stored with the page and rendered as tables, badges and code panels by the reader (`src/features/docs`).

The Software map has fifteen entity kinds in five families (product, architecture, runtime, contracts, behaviour), defined in `sdk/src/software-vocabulary.ts`. Business Rule is a behaviour kind for a policy or calculation. Module means a code boundary; a product module that an application declares in a catalog becomes a Product Area through `docs_init` (`names[].modules`). A relation may target an entity in another Project of the same organization (`toProject`); both Projects show it, and the source Project can remove it. Every page needs an owning Software Entity: a page whose source paths have no owner is refused with `projects/docs-unit-owner-not-found`.

## Reasons and reference pages

- **Why it is this way.** `GET docs/why` (`docs.why.ts`) returns the Decisions that govern an entity and its pages (in force first, newest first, at most 20), the Plan documents they cite as background, and up to 10 Runs that changed it with whether the final report has the "How it works now" section. The reader shows it as the "Why it is this way" panel.
- **Plan documents.** A planning folder's runbook, guidance, research, verification and reference files are stored as Plan documents by `plan_import` (`tools/` is skipped). A Decision cites one with a `supports` reference. `plan_documents_list` and `plan_document_get` read them.
- **Statistics.** `docs_collect_reference` with generator `statistics` takes a registry export (`{ metrics, reports }`) and publishes one `metric` or `analytics-report` page for each entry, attached to the Software Entity that owns its source. Unchanged pages are skipped and authored prose is kept. The `statistics` rule in `sdk/src/docs-rules.ts` asks for a refresh when files under `metrics`, `reports` or `statistics` paths change.
- **Completeness check.** The `planning.completenessCheck` preference (off by default; warn or block) checks `plan.md` and Briefs for missing required sections on create, update and import.

## Documentation contract

`sdk/src/docs-rules.ts` maps changed paths to requirements in three tiers:

| Tier          | Examples                                                                                                      | Resolution                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| contract      | SDK exports, HTTP routes, data models, events, CLI commands, shared UI components, new application or package | A fresh page. No-impact is rejected. Blocks successful Run completion when the organization sets `docs.gate` to `contracts` or `all`. Off by default. |
| behaviour     | Business rules, jobs, integrations, configuration, error codes, delivered Feature Issues                      | A fresh page or a specific no-impact reason (`DocsRequirementResolution`).                                                                            |
| informational | Other source                                                                                                  | Never blocks.                                                                                                                                         |

`resolveDocsRequirements` (`sdk/src/docs-requirements.ts`) applies the rules; the API (`docs.units.ts`, `docs.reconcile.ts`) evaluates them against pages, source hashes and recorded no-impact reasons. Requirements derive from the Run's server-recorded changed paths, so a successor agent sees the same open work. Failed, cancelled and interrupted Runs still terminate.

## Tools

- `docs_check`: requirements, owning entities, coverage and templates for changed paths; records no-impact reasons.
- `docs_write`: publishes up to eight units as drafts; post-merge reconciliation verifies and promotes them.
- `docs_init`: registers applications and packages from manifests and creates stub pages, without reading source bodies.
- `phase_docs_draft`, `docs_collect_reference`: phase summaries and generated reference.
