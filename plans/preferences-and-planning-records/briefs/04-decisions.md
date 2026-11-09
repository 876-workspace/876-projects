# Phase 4: Decisions as first-class records

Size: L (child briefs 04a–04e). Wave 1. Depends on nothing; 04e follows 02c in the MCP files.

## Goal

A Decision is a durable, numbered, revisioned record with the full ADR shape. It can be linked to anything it governs and found from anything it applies to, and it can tell you what needs review when it changes. These are the foundation for hover cards, decision logs, docs staleness and "why is this code like this?" (Phases 10, 12).

## Context (verified 2026-11-09)

- Table `projects_decisions` (Prisma `Decision`, `apps/api/prisma/schema/delivery.prisma` ~369):
  - columns `id, tenantId, runId?, planId?, phaseId?, stepId?, title, kind (decision|deviation|constraint|assumption), createdByUserId?, createdByExecutionId?, decisionMarkdown, rationaleMarkdown, status, supersededById?, createdAt, updatedAt`;
  - relations to Run, Plan, PlanPhase, RunStep, and self (`DecisionSupersede`).
- Status values: `DECISION_STATUSES = ['proposed', 'accepted', 'rejected', 'superseded']` (`sdk/src/delivery-enums.ts`).
- Creation paths (both end in `repository.createDecision`, `apps/api/src/modules/delivery/delivery.repository.ts` ~1032):
  - `createDecision(organizationId, runId, body, options)` in `delivery.plan-service.ts` ~797 (Run-scoped; `run.data.projectId` is known);
  - `createScopedDecision(organizationId, scope, body, options)` in `delivery.phase-service.ts` ~101 (Plan- or phase-scoped; `owner.projectId` is known).
  - `resolveDecisionScope` (`delivery.decision-scope.ts`) sets `planId` from the phase, so phase-scoped Decisions always carry their Plan.
- Update: `updateDecision(organizationId, decisionId, body, options)` in `delivery.plan-service.ts` ~901, which leads to `repository.updateDecision(id, params)` ~1052. Approval: `assertDecisionApprovalAllowed` (project setting `decisionApproval`).
- Serializer: `serializeDecision(row)` (`delivery.serializers.ts` ~700) and the `DecisionRow` type (~205).
- SDK: `decisionSchema`, `CreateDecisionInput`, `UpdateDecisionInput` (`sdk/src/types.ts` ~4714–4790); resource `sdk/src/resources/delivery.ts` (`decisions`, `plans.decisions`, `phases.decisions`, project list ~962).
- Routes: `apps/api/src/modules/delivery/delivery.routes.ts` ~315–371, all `[requireInternalKey, requireModules('delivery')]`.
- Project inbox: `listProjectDecisions` (`delivery.decision-inbox.ts` ~82), which defaults to status `proposed`.
- MCP: `decisions_list/create/get/update` (`mcp/src/tool-definitions.ts` ~1410–1465; schemas `mcp/src/schemas.ts` ~3107; handlers `mcp/src/handlers.ts` ~3100+).
- Id prefix `decision: 'impdec_'` (`apps/api/src/platform/ids.ts`).
- Reference targets and their tables (all have `tenant_id`):

  | Target type       | Table                        |
  | ----------------- | ---------------------------- |
  | `plan`            | `projects_plans`             |
  | `phase`           | `projects_plan_phases`       |
  | `brief`           | `projects_briefs`            |
  | `issue`           | `projects_issues`            |
  | `goal`            | `projects_goals`             |
  | `doc`             | `projects_docs_pages`        |
  | `software-entity` | `projects_software_entities` |
  | `pull-request`    | `code_pull_requests`         |
  | `decision`        | `projects_decisions`         |
  | `execution`       | `projects_executions`        |
  | `report`          | `projects_execution_reports` |
  | `code-path`       | `projects_repositories`      |

  For `code-path`, `targetId` = `"<repository id>:<path glob>"`, and only the repository part is checked.

## Decisions that apply

- **D06**: "extend the existing entity: `projectId`; number scoped to its Plan (project-scoped when no Plan); ADR fields (context, alternatives, consequences, verification); `DecisionRevision`; status flow `proposed → accepted | rejected`, `accepted → superseded`; `decidedAt/By`, `provenance` (`native | imported`), `sourceRef`. A changed choice supersedes. A changed description is a revision. `DecisionReference` … with a relation, an optional pinned revision and provenance, with reverse lookup. References store canonical ids. Display is `D08` inside its Plan and `<PLAN-KEY>/D08` elsewhere. Markdown syntax is `[[decision:D08]]`."
- **D14**: decisions link to doc pages and software entities. Supersession lists linked records for review and never rewrites them.
- Clean cut: no compatibility aliases for the old supersede rule ("same run").

## Target behaviour

### Data (04a)

- `projects_decisions` gains:
  - `project_id TEXT` (backfilled; set on every create);
  - `number INTEGER` (backfilled; set on every create);
  - `context_markdown TEXT NOT NULL DEFAULT ''`;
  - `alternatives JSONB NOT NULL DEFAULT '[]'`;
  - `consequences_markdown TEXT NOT NULL DEFAULT ''`;
  - `verification_markdown TEXT NOT NULL DEFAULT ''`;
  - `decided_at BIGINT`, `decided_by_user_id TEXT`, `decided_by_execution_id TEXT`;
  - `provenance TEXT NOT NULL DEFAULT 'native'`;
  - `source_ref TEXT`;
  - `current_revision INTEGER NOT NULL DEFAULT 1`.
- Numbering scope: `plan_id` when set, otherwise `project_id`. Unique partial indexes:
  - `(plan_id, number) WHERE plan_id IS NOT NULL`;
  - `(project_id, number) WHERE plan_id IS NULL`.
- Backfill order: `project_id` from run, then plan, then phase. `number` = `ROW_NUMBER() OVER (PARTITION BY <scope> ORDER BY created_at, id)`.
- `decided_at` backfill: for `accepted`/`rejected` rows, `updated_at`.
- `projects_decision_revisions`: `id, tenant_id, decision_id, revision, title, decision_markdown, rationale_markdown, context_markdown, alternatives, consequences_markdown, verification_markdown, note, created_by_user_id, created_by_execution_id, created_at`, unique `(decision_id, revision)`. Backfill revision 1 for every existing Decision.
- `projects_decision_references`: `id, tenant_id, decision_id, target_type, target_id, target_block_id TEXT NOT NULL DEFAULT '', relation, pinned_revision INTEGER, provenance TEXT NOT NULL DEFAULT 'native', created_by_user_id, created_by_execution_id, created_at`. Unique `(decision_id, target_type, target_id, target_block_id, relation)`; index `(tenant_id, target_type, target_id)`.
- Id prefixes: `decisionRevision: 'impdecrev_'`, `decisionReference: 'impdecref_'`.

### Service rules (04b)

- **Create** sets `projectId`, the next `number` in its scope (retry up to 3 times on a unique violation), the ADR fields, `provenance` (`native`, or `imported` when `body.provenance === 'imported'`), and `sourceRef`. It writes revision 1. If created as `accepted`/`rejected`, it sets `decidedAt`/`decidedBy*`. Create with status `superseded` → `projects/decision-transition-invalid` with `{ from: 'new', to: 'superseded' }`.
- **Transitions** on update:
  - `proposed → accepted | rejected`;
  - `accepted → superseded` (requires `supersededById`);
  - same status → no-op;
  - anything else → `projects/decision-transition-invalid` with `{ from, to }`.
- Accept/reject sets `decidedAt` and `decidedByUserId`/`decidedByExecutionId` (from `body.executionId`, else the session user, else null). The approval rule (`assertDecisionApprovalAllowed`) is unchanged.
- **Supersede target**: exists in the tenant, same `projectId`, not itself, status `proposed` or `accepted`. Otherwise `projects/decision-supersede-invalid`. This replaces the old "same run" rule.
- **Text edits** (any of `title, decisionMarkdown, rationaleMarkdown, contextMarkdown, alternatives, consequencesMarkdown, verificationMarkdown`) write revision `currentRevision + 1` with `note = body.revisionNote ?? null` and increment `currentRevision`, in the same transaction as the update. A status-only or `supersededById`-only update writes no revision.
- **Display id**: the serializer adds `displayId` = `D${String(number).padStart(2, '0')}` (`D01`…`D99`, then `D100`), plus `planKey` (the Plan's `key`, or null). Clients render `<PLAN-KEY>/D08` outside the Plan.
- **Lookup by number**: `GET /delivery/plans/:planId/decisions/by-number/:number` accepts `8` or `D08`. Missing → `projects/decision-number-unknown`.

### References (04c)

- `PATCH /delivery/decisions/:decisionId/references` `{ add?: RefInput[], remove?: RefRemove[] }`:
  - `RefInput = { targetType, targetId, targetBlockId?, relation, pinRevision?: boolean }`;
  - relations: `governs | implements | documents | supports | conflicts-with`;
  - `pinRevision: true` stores the Decision's `currentRevision` in `pinned_revision`;
  - add is an upsert on the unique key; remove deletes on `(targetType, targetId, relation)` for any block id;
  - a missing target → `projects/decision-reference-invalid`; `conflicts-with` allows only target type `decision`;
  - returns the Decision's references.
- `GET /delivery/decisions/:decisionId/references` lists what the Decision links to, plus `referencedBy`: references whose `target_type = 'decision'` and `target_id = this id`.
- `GET /delivery/decision-references?targetType&targetId&relation?` lists the Decisions that apply to a target, each with its serialized Decision. For `targetType=code-path`, also match path globs: return references whose repository part equals the given repository and whose glob matches the given path, using the existing glob matcher in `sdk/src/guidance/paths.ts`. Check its export name and reuse it.
- **Mention parsing** (`sdk/src/decision-mentions.ts`, pure): `parseDecisionMentions(markdown) → { planKey: string | null; number: number }[]` for `[[decision:D08]]`, `[[decision:8]]` and `[[decision:PLAN-KEY/D08]]`, deduplicated.
- API `syncDecisionMentions(tenantId, { targetType, targetId, projectId, planId, markdown, actor })` resolves each mention: by `planKey` within the project, else the target's own `planId`, else project-scoped numbering. It upserts references `relation: 'governs'` with provenance `parsed`, and deletes `parsed` references of this target that are no longer mentioned. Unresolvable mentions are ignored (no error). It is called after a Brief is created or updated (body markdown) and after a Plan revision is created (body markdown). Find these two service functions in `apps/api/src/modules/delivery` and `apps/api/src/modules/plans`. Parsing never fails the write; wrap it in `try` and log.

### Impact, history and checks (04d)

- `GET /delivery/decisions/:decisionId/revisions` lists revisions newest first, plus `supersedes` (the Decisions whose `supersededById` is this one) and `supersededBy` (the Decision itself's `supersededById`).
- `GET /delivery/decisions/:decisionId/impact` → `{ docs, briefs, issues, goals, plans, phases, softwareEntities, codePaths, pullRequests, conflicts }`:
  - each item is `{ id, title | path, status?, relation }`;
  - open Briefs only (status not `completed`, `failed`, `superseded`);
  - `conflicts` = Decisions linked with `conflicts-with` in either direction that are `accepted`.
  - It reads references only and never changes anything.
- `GET /delivery/projects/:projectId/decisions/checks` → findings `{ code, decisionId, detail }[]`:
  - `conflicting-accepted`: two accepted Decisions linked by `conflicts-with`;
  - `supersede-chain-broken`: `supersededById` points to a rejected Decision or itself;
  - `superseded-without-successor`: status `superseded` and no `supersededById`;
  - `dangling-reference`: the target no longer exists;
  - `duplicate-source`: two Decisions with the same `sourceRef`.
  - Deterministic only, never a model call.

### SDK and MCP (04e)

- SDK `decisionSchema` gains `projectId, number, displayId, planKey, contextMarkdown, alternatives: { option, reason }[], consequencesMarkdown, verificationMarkdown, decidedAt, decidedByUserId, decidedByExecutionId, provenance, sourceRef, currentRevision`.
- Input types gain the ADR fields, `references`, `revisionNote`, `provenance`, `sourceRef`.
- New schemas: `decisionReferenceSchema`, `decisionRevisionSchema`, `decisionImpactSchema`, `decisionCheckSchema`.
- Resource methods for every new route.
- MCP: new descriptions and parameters for `decisions_create/update/get/list`, plus new tools `decision_references_update`, `decision_references_list`, `decision_history`, `decision_impact_get` (all text in `guidance/tools.md` §Phase 04). Tool policy profiles as `tools.md` says. `decisions_create` with `references` calls the references route after create.

## Agent-facing text

`guidance/tools.md` §Phase 04; `guidance/errors.md` rows 04.

## Child briefs

| Brief | What                                                                                            | Worker                      |
| ----- | ----------------------------------------------------------------------------------------------- | --------------------------- |
| 04a   | Schema, migration with backfill, Prisma models, id prefixes                                     | **Sonnet** (data migration) |
| 04b   | Service: create numbering, ADR fields, revisions, transitions, supersede, display id, by-number | Gemini                      |
| 04c   | References: routes, validation, reverse lookup, mention parsing and sync                        | Gemini                      |
| 04d   | History, impact, consistency checks                                                             | Gemini                      |
| 04e   | SDK schemas and resource, MCP tools and descriptions                                            | Gemini                      |

## Done when (phase)

All child briefs are accepted. The delivery-db integration suite passes with the new migration (`pnpm test:api:delivery-db`). A real sequence works: create D01 and D02 in a Plan, link D01 to a Brief and a code path, edit D01 (revision 2), supersede D01 with D02, then read impact and history.
