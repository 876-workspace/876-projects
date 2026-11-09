# Phase 5: Brief size, child Briefs, snapshots and the Brief Context Builder

Size: L (child briefs 05a–05c). Wave 2. Depends on 01 (preferences), 03 (contracts), 04 (decisions and references).

## Goal

Every Brief has a size (S/M/L) and may be a child of a larger Brief that cites its sections. It records the settings and Decision revisions in force when it was written. A worker's `brief_context` delivers everything a less capable model needs, without the orchestrator copying it into each Brief: its size rule, the cited parent sections, the shared rules, the binding Decisions at their pinned revision, the notes left by the phases it depends on, and its settings.

## Context (verified 2026-11-09)

- Prisma `Brief` (`apps/api/prisma/schema/delivery.prisma` ~307):
  - columns `kind, id, tenantId, runId, phaseId?, stepId?, key, title, objective?, bodyMarkdown, status, scopePaths, forbiddenPaths, recommendedCapability?, position, authorExecutionId?, authorUserId?, predecessorBriefId?, lineageKind? (continuation|follow-up|replacement), continuationReason?, issuedAt?, closedAt?, createdAt, updatedAt`;
  - unique `(runId, key)`.
- Body schemas: `createBriefBodySchema` (~685) and `updateBriefBodySchema` (~724) in `apps/api/src/modules/delivery/delivery.schemas.ts`. Services: `createBrief` (~396) and `updateBrief` (~543) in `delivery.plan-service.ts`. Repository: `createBrief` (~800) and `updateBrief` (~931) in `delivery.repository.ts`.
- SDK: `briefSchema` (`sdk/src/types.ts` ~4622), `CreateBriefInput`, `UpdateBriefInput`. Statuses: `draft, ready, dispatched, running, completed, failed, superseded`.
- Executed Briefs are immutable (`projects/brief-immutable`).
- `getBriefContext(organizationId, briefId, options)` (`delivery.context-service.ts` ~584, extended in 02b with `executionId`) builds `markdown` and the payload. `briefContextSchema` (`sdk/src/types.ts` ~5521).
- `joinBriefAttempt(organizationId, briefId, body)` (`delivery.execution-service.ts` ~1240) creates or reuses the worker Execution on the Brief.
- Dependencies: `RunDependency { fromType, fromId, toType, toId }`, with node types `step | brief`; `repository.listDependenciesByRun`. "From A to B" means B depends on A; check the existing semantics in `delivery.plan-service.ts` `createDependency` and in how `formatBrief` renders dependencies, and use the same direction.
- Phase status: `planned, active, done, canceled` (`sdk/src/plan-phases.ts`). `done` is the orchestrator's acceptance.
- From earlier phases of this run:
  - preferences resolver (`preferenceDefinitions`, `resolvePreference`; API `agentPreferences(organizationId, projectId)` from 01c);
  - contracts (`evaluateReport`, `reportSectionsForKind` in `sdk/src/guidance/contracts.ts`, 03a);
  - decision references (`listReferencesToTarget(tenantId, 'brief', briefId)`, 04c) and Decision revisions (04b).

## Decisions that apply

- **D07**: "`Brief.size` … set by the orchestrator against a written rubric … Size sets the default detail level: small ⇒ `exhaustive` … A chunk is a child Brief: `parentBriefId`, `parentSections` (block ids of the cited parent sections), `position`. `kind` keeps meaning the type of work. Retries remain attempts on the same Brief. Phase progress derives from brief, execution and verification state. Phase acceptance is recorded separately by the orchestrator."
- **D13**: "Creating a Brief revision stores the effective authoring preferences … and the pinned revisions of its binding Decisions. An Execution stores the snapshot of the Brief revision it runs. Writing-style changes affect only new Briefs. Enforced controls … apply immediately. The UI marks a Brief whose pinned decision was later superseded."
- `parentSections` stores **headings** (text exactly as written in the parent), not block ids: Brief bodies are Markdown, not RichDoc. This refines D07 for Markdown Briefs. Record it in 05a's report, and the orchestrator updates D07.

## Target behaviour

- **Schema (05a)**:
  - `Brief.size String?` (`small|medium|large`); `Brief.parentBriefId String?` (self relation `BriefComposition`, `onDelete: SetNull`) with an index; `Brief.parentSections String[] @default([])`; `Brief.snapshot Json?`.
  - `Execution.briefSnapshot Json?`.
  - API validation: a parent must be in the same Run, must not be the Brief itself, and must not be one of its descendants (walk up from the parent, depth ≤ 10). Otherwise `projects/brief-parent-invalid`. `parentSections` require `parentBriefId`.
  - Size and parent can change only while the Brief has no Execution (existing immutability rule).
- **Snapshots (05b)**: `snapshot = { takenAt, preferences: ResolvedPreference[] (keys: writing.style, briefs.detailLevel, reports.style, delegation.briefSizeLimits), decisions: [{ id, displayId, revision }] }`. `decisions` lists the Decisions referencing the Brief (any relation) plus the accepted Decisions of its phase, at their `currentRevision`.
  - It is taken on create and re-taken on every update while the Brief has no Execution.
  - `joinBriefAttempt` copies `brief.snapshot` into the new Execution's `briefSnapshot` (only when it creates the Execution).
- **Context Builder (05c)**: `getBriefContext` adds payload fields `size`, `parent { id, key, title, sections: { heading, text | null }[] }`, `sharedRules: string | null`, `bindingDecisions: { id, displayId, title, revision, text, supersededBy: { id, displayId } | null }[]`, `dependencyNotes: { briefKey, heading, text }[]`, and `settings: ResolvedPreference[]`. It appends the Markdown blocks of `runtime-text.md` §12.
  - Section extraction: heading match by `normalize` (03a), taking the text until the next heading of the same or a higher level.
  - Shared rules: the Brief in the same Run with key `shared-rules` (body, first 20,000 characters).
  - Dependency notes: for Briefs this Brief depends on, their latest `final` report's sections `not-done` and `handoff` (keys from the implementation template), each truncated to 1,500 characters.
  - `settings` come from the snapshot, else the current agent preferences.
- **Phase progress (05c)**: the phase serializer (`buildBriefPhaseContext` and the plan phase list) adds `progress: { briefs, completed, failed, open }`, counted from the phase's Briefs by status (`completed`; `failed`; everything else except `superseded` is open).
- **MCP (05a)**: `briefs_create` and `briefs_update` descriptions, plus the `size`, `parentBriefId` and `parentSections` parameters, from `guidance/tools.md` §Phase 05.

## Agent-facing text

`guidance/tools.md` §Phase 05; `guidance/errors.md` (`projects/brief-parent-invalid`); `guidance/runtime-text.md` §12.

## Child briefs

| Brief | What                                                                   | Worker |
| ----- | ---------------------------------------------------------------------- | ------ |
| 05a   | Schema, validation, SDK and MCP for size and parent                    | Gemini |
| 05b   | Snapshots on Brief create/update and on attempt join                   | Gemini |
| 05c   | Context Builder blocks in `brief_context`; phase progress              | Gemini |

## Done when (phase)

Child briefs accepted. A sequence works:
1. Create phase Brief `05` (large) with sections `## A` and `## B`.
2. Create child `05a` (small; parent `05`; `parentSections: ['B']`) linked to accepted Decision D02.
3. `brief_context` for `05a` shows its size, the text of section B, the shared rules, D02 at its revision and the settings line.
