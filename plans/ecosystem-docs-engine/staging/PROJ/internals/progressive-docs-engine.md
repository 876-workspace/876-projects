---
title: Progressive Docs engine, Markdoc pipeline, and collectors
summary: Internal architecture of the Markdoc schema/validator, four-layer reader, 9 reference generators, archival lifecycle, and AI exports.
layer: internals
kind: architecture
sources:
  - sdk/src/docs-markdoc/schema.ts
  - sdk/src/docs-markdoc/parse.ts
  - sdk/src/docs-markdoc/validate.ts
  - sdk/src/docs-templates.ts
  - sdk/src/docs-rules.ts
  - sdk/src/docs-requirements.ts
  - sdk/src/doc-generator-contracts.ts
  - apps/api/src/modules/docs/docs.content-contracts.ts
  - apps/api/src/modules/docs/docs.catalog.ts
  - apps/api/src/modules/docs/docs.generators.ts
  - apps/api/src/modules/docs/docs.reference-generators.ts
  - apps/api/src/modules/docs/docs.archive.ts
  - apps/api/src/modules/docs/docs.project-config.ts
  - apps/api/src/modules/docs/docs.why.ts
  - apps/api/src/modules/docs/docs.gaps.ts
  - src/features/docs/docs-layers.ts
  - src/features/docs/docs-markdown.ts
  - src/features/docs/docs-llms-txt.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-progressive-documentation.md
---

# Progressive Docs engine, Markdoc pipeline, and collectors

Progressive Docs combines an allowlisted Markdoc authoring pipeline (`sdk/src/docs-markdoc/`), write-time content contract linting (`apps/api/src/modules/docs/docs.content-contracts.ts`), generated reference collectors (`docs.generators.ts`, `docs.reference-generators.ts`), and a four-layer Stripe-style reader (`src/features/docs/`).

## Markdoc allowlist and write-time lint (`DW-01`..`DW-14`)

- **Zero code execution:** `MARKDOC_CONFIG` (`sdk/src/docs-markdoc/schema.ts`) enables 28 allowlisted tags (`endpoint`, `method`, `attribute`, `enum-value`, `returns`, `errors`, `error`, `code-tabs`, `code`, `callout`, `steps`, `step`, `tabs`, `tab`, `entity`, `state-machine`, `state`, `transition`, `side-effects`, `rule`, `source`, `decision`, `sequence`, `sequence-step`, `under-the-hood`, `used-by`, `visibility`, `table`) with strict Zod attribute validation. Built-in `if`, `else`, `partial`, `slot`, functions, variables, raw HTML (`html: false`), `style`/`class`/`on*` attributes, and `javascript:`/`data:`/`vbscript:` URLs are rejected by `validateMarkdoc` (`sdk/src/docs-markdoc/validate.ts`).
- **AST-aware content lint (`lintDocsUnit`):** Uses `extractMarkdocLintSignals` (`sdk/src/docs-markdoc/parse.ts`) to enforce `DW-02` (secret scanning across prose, code, and tag attributes) and `DW-08` (no raw paths/symbols in titles, summaries, or Guides/Reference prose, including strict refusal inside `{% callout %}` and `{% steps %}`, while permitting code provenance in `{% source %}`, `{% under-the-hood %}`, `{% code %}`, and Internals/Operations pages).
- **Entity ownership:** `docs.write` accepts up to 8 units per call and refuses any page whose source paths have no owning `SoftwareEntity` with `projects/docs-unit-owner-not-found`. Missing required fields for the resolved `docs.depth` keep the requirement `incomplete` and flag placeholders (`isDocsPlaceholder`) and change-note phrases (`DOCS_CHANGE_NOTE_PHRASES`).

## Catalog, four-layer mapping, and project configuration

- **Sets and layers:** `sdk/src/docs-templates.ts` defines 12 canonical `DOCS_SET_KEYS` (`overview`, `get-started`, `guides`, `knowledge-base`, `api-reference`, `sdk-reference`, `cli-reference`, `mcp-tools`, `configuration`, `metrics`, `changelog`, `internals`) and 28 `DOCS_UNIT_KINDS`. `src/features/docs/docs-layers.ts` maps all 12 sets (plus forward-compatible `operations`) into the four D04 layers (`guides`, `reference`, `internals`, `operations`) and drives `"Using it / How it's built"` visibility (`docs.layerMode` / `?view=built`).
- **Project docs config (`docs.project-config.ts`):** Infers default archetypes and category groups from detected software capabilities and entities when no explicit project config row exists, and persists explicit updates via `updateProjectConfig`.
- **Archive lifecycle (`docs.archive.ts`):** Maintainers with `docs.maintain` (verified via `resolveApprovalActor`) can bulk archive (`archivePages`), restore (`restorePages`), or permanently delete (`deletePages`) pages up to `MAX_BULK_PAGE_IDS` (`100`). `docs.catalog.ts`, search, Markdown mirrors, and `llms.txt` exclude pages with `archivedAt != null` unless `includeArchived` is explicitly set.

## Reference generators and collectors

`sdk/src/doc-generator-contracts.ts` defines all 9 `DOC_GENERATOR_NAMES`, projected into allowlisted Markdoc by `buildReferenceFormulaBody` (`apps/api/src/modules/docs/docs.reference-generators.ts`) and persisted via `refreshGeneratedSections` (`docs.generators.ts`) while preserving authored prose:

| Generator | Owner type | Doc set |
| --- | --- | --- |
| `openapi` | `generated-openapi` | `api-reference` |
| `error-catalog` | `hybrid` | `api-reference` |
| `schema` | `generated-schema` | `api-reference` |
| `typedoc` | `generated-typedoc` | `sdk-reference` |
| `cli` | `generated-cli` | `cli-reference` |
| `mcp-tool-registry` | `generated-tool-registry` | `mcp-tools` |
| `config` | `generated-schema` | `configuration` |
| `job-registry` | `generated-job-registry` | `internals` |
| `storybook` | `generated-storybook` | `internals` |

Additionally, `docs.collect_reference` with collector `statistics` ingests `{ metrics, reports }` registry exports to publish `metric` and `analytics-report` pages under `metrics` (tracked by the `statistics` rule in `sdk/src/docs-rules.ts`).

## Computed views, readiness, and AI exports

- **Why panel (`docs.why.ts`):** `GET docs/why` returns up to 20 governing Decisions (in-force first, newest first), their `supports` Plan documents, and up to 10 Runs that modified the entity (noting whether each final report includes "How it works now").
- **Readiness & gaps (`docs.gaps.ts`, `docs.reconcile.ts`):** Evaluates four readiness states (`current`, `needs update`, `missing`, `awaiting approval`), derives obligations from server-recorded Run changed paths via `resolveDocsRequirements` (`sdk/src/docs-requirements.ts`), and reconciles source hashes on merge. Computed views (System map, What changed, Undecided, Coverage) derive directly from live records.
- **Continuous reference & AI export (`src/features/docs/`):** `docs-continuous.ts` powers windowed continuous scrolling with synchronized sticky code panels; `docs-markdown.ts` deterministically serializes Markdoc ASTs to plain Markdown honoring `{% visibility for="agents" %}` and stripping `for="humans"` / `for="maintainers"` blocks; `docs-llms-txt.ts` builds the per-project `/api/projects/:projectId/docs/llms.txt` discovery index.
- **MCP workflows:** `docs.check`, `docs.write`, `docs.init`, `docs.draft`, `docs.collect_reference`, plus `projects_read resource docs_gap`.

{% used-by targets=["feature:PROJ/progressive-docs"] %}
- Docs reader (`src/app/(app)/projects/[projectId]/docs/**`) and API (`/v1/organizations/:organizationId/projects/:projectId/docs`).
- MCP documentation workflows (`mcp/src/docs-unit-tools.ts`, `mcp/src/docs-collector-tools.ts`, `mcp/src/docs-init-tool.ts`).
{% /used-by %}

{% source path="sdk/src/docs-markdoc/schema.ts" symbol="MARKDOC_CONFIG" role="owner" /%}
{% source path="sdk/src/docs-markdoc/validate.ts" symbol="validateMarkdoc" role="enforcer" /%}
{% source path="apps/api/src/modules/docs/docs.content-contracts.ts" symbol="lintDocsUnit" role="enforcer" /%}
{% source path="apps/api/src/modules/docs/docs.reference-generators.ts" symbol="buildReferenceFormulaBody" role="owner" /%}
{% source path="apps/api/src/modules/docs/docs.archive.ts" symbol="archivePages" role="owner" /%}
{% source path="src/features/docs/docs-layers.ts" symbol="groupSetsByLayer" role="owner" /%}
{% source path="src/features/docs/docs-markdown.ts" role="owner" /%}
{% source path="src/features/docs/docs-llms-txt.ts" role="owner" /%}
{% decision id="D03" plan="ecosystem-docs-engine" status="accepted" summary="Allowlisted Markdoc tag registry with zero runtime code execution" /%}
{% decision id="D04" plan="ecosystem-docs-engine" status="accepted" summary="Four documentation layers per project gated by Using it / How it's built mode" /%}
