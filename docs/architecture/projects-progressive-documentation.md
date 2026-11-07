# Progressive Docs

Docs describe the software as it exists, so a person can understand an application without reading its code. Agents write them progressively: each change documents the part it touched. The agent-facing guide is the `projects/progressive-docs` guidance entry (`sdk/src/guidance/seed.ts`).

## Structure

Pages are documentation units hung on the Software map (`SoftwareEntity`): applications, services and packages, subsystems, features, workflows, business rules, interfaces and data models. Unit kinds and their templates live in `sdk/src/docs-templates.ts`; each template has described fields, sections and optional exhibits. Structured fields are stored with the page and rendered as tables, badges and code panels by the reader (`src/features/docs`).

## Documentation contract

`sdk/src/docs-rules.ts` maps changed paths to requirements in three tiers:

| Tier | Examples | Resolution |
|---|---|---|
| contract | SDK exports, HTTP routes, data models, events, CLI commands, shared UI components, new application or package | A fresh page. No-impact is rejected. Blocks successful Run completion (Tier 1 gate, on by default). |
| behaviour | Business rules, jobs, integrations, configuration, error codes, delivered Feature Issues | A fresh page or a specific no-impact reason (`DocsRequirementResolution`). |
| informational | Other source | Never blocks. |

`resolveDocsRequirements` (`sdk/src/docs-requirements.ts`) applies the rules; the API (`docs.units.ts`, `docs.reconcile.ts`) evaluates them against pages, source hashes and recorded no-impact reasons. Requirements derive from the Run's server-recorded changed paths, so a successor agent sees the same open work. Failed, cancelled and interrupted Runs still terminate.

## Tools

- `docs_check`: requirements, owning entities, coverage and templates for changed paths; records no-impact reasons.
- `docs_write`: publishes up to eight units as drafts; post-merge reconciliation verifies and promotes them.
- `docs_init`: registers applications and packages from manifests and creates stub pages, without reading source bodies.
- `phase_docs_draft`, `docs_collect_reference`: phase summaries and generated reference.
