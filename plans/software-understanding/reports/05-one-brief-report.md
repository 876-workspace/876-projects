# Phase 5 Report: One Brief with Revisions and Notes

- **Brief**: `plans/software-understanding/briefs/05-one-brief.md` (`phase-5-one-brief-guarded-ac62394df5`, `impbrf_dfa987df45bb4c0db1e58bac62394df5`)
- **Execution**: `agex_15eac8cf7aa2402da9e7164d7f8cfdf9`
- **Branch / Base**: `feature/software-understanding` (`e91fd01a`, uncommitted working tree)
- **Status**: Implementation complete; hand-written migration SQL prepared and **UNRUN** per DATABASE SAFETY; live DB integration tests and live DB-backed browser check **not run** per DATABASE SAFETY.

## Brief Items Status

| # | Brief item | Status | Implementation summary |
|---|---|---|---|
| Design | `BriefRevision` pattern, `Execution.briefRevisionId`, remove `Execution.briefContentHash`, `PhaseNote` records Brief revision, delete lineage/immutability symbols & error codes | **Done** | Removed `Execution.briefContentHash` from Prisma schema, serializers, execution service, and SDK (`ExecutionReview.briefContentHash` in `reviews` preserved as a separate model). Added `briefRevisionId`, `briefRevision`, `resolvedAt`, and `sourceRef` to `PhaseNote` with composite tenant FK to `BriefRevision`. Deleted `selectCurrentBrief`, `collectLineageIds`, `listProjectBriefLineage`, `briefHasRunningExecution`, `projects/brief-immutable`, and the immutability block in `updateBrief`. `projects/brief-lineage-invalid`, `predecessorBriefId`, `lineageKind`, `continuationReason`, and automatic follow-up chaining in batch create are absent across source and tests. |
| 1 | Editing a Brief that has run makes a revision instead of a conflict; import does the same | **Done** | `updateBrief` in `apps/api/src/modules/delivery/delivery.plan-service.ts` appends a new `BriefRevision` (with fresh snapshot, `revisionNote`, and author) whenever content changes while the Run/Plan is open, regardless of existing Executions; `delivery.repository.ts` backfills revision 1 snapshot when the initial snapshot is stored. `delivery.plan-import.ts` updates executed Briefs via `planService.updateBrief` with `revisionNote: 'Imported from planning folder.'` instead of flagging a conflict. Duplicate parentless Brief files sharing a phase number are reported as import problems in both `sdk/src/planning-folder.ts` and `apps/api/src/modules/delivery/delivery.plan-import.ts`. |
| 2 | `delegate.start` on a Brief records the current revision on the attempt. A running worker is told when the Brief changes and never silently given new text | **Done** | `delivery.repository.ts` pins `briefRevisionId` on new and attached Executions (`attachChildExecutionToBrief` updated to pin `briefRevisionId`) and exposes `briefRevisionId`/`briefRevision` on executions, attempt summaries, and delegation statuses. `delivery.notice-service.ts` (`produceBriefChangedNotices`) emits `kind: 'brief.changed'` `ExecutionNotice` records to live workers on content edits. `delivery.context-service.ts` resolves Brief text from `executionRow.briefRevisionId` when pinned so running workers never silently receive newer head text, and appends a stale-revision warning. |
| 3 | `projects_context` for a Brief returns, in order: the revision for this attempt, what changed since the last attempt, notes (latest continuation first, then unresolved blockers), last result and checks, links to the rest — within the existing assignment cap | **Done** | `delivery.context-service.ts` builds structured `resume` context (`briefResumeContextSchema`) and puts all five sections at the top of `markdown` within the 3000-character MCP assignment cap: (1) pinned revision text, (2) field diff + revision notes since the previous attempt's revision via shared `diffBriefRevisions` / `formatBriefDiffMarkdown`, (3) latest `continuation` (or legacy `checkpoint`) note followed by unresolved `blocker` notes (excluding resolved blockers), (4) last attempt result + check counts/failures, and (5) links to the Brief page, full revision history, notes, and reports. |
| 4 | Worker stop writes a continuation note: done, left, changed files, checks, where it stopped. A recovery report fills it when the worker could not | **Done** | Evolved `apps/api/src/modules/plans/plan-phases.checkpoint.ts` (`buildContinuationNote`, `buildEndCheckpoint`, `recordRecoveryContinuationNoteSafely`) to write `kind: 'continuation'` notes with all five sections (`### Done`, `### Left`, `### Changed files`, `### Checks`, `### Where it stopped`) sourced from `runTask`, `verification`, `repositoryChange`, and recovery reports, stamped with the Execution's `briefId`, `briefRevisionId`, and `briefRevision`. Wired into terminal runtime transitions (`delivery.runtime-service.ts`), stale session reconciliation (`agent-session.repository.ts`), and recovery report submission (`delivery.report-service.ts`). |
| 5 | Planning folder: `briefs/NN-slug.md` stays the Brief; `briefs/NN-slug.notes.md` holds notes and imports as notes. The text says to read the Brief first | **Done** | `sdk/src/planning-folder.ts` parses `briefs/NN-slug.notes.md` into `ParsedFolder.notes` (skipping the `#` heading and `Read NN-slug.md first.` lead-in). `delivery.plan-import.ts` (Step 7b) imports notes idempotently by `sourceRef` against the Brief and its current revision. `cli/src/plans-batches.ts` groups `.notes.md` files with their phase Brief and merges multiple `kind: 'note'` results per file. `cli/src/plans.ts` exports `briefs/<key>.notes.md` starting with `Read \`<key>.md\` first.`. `sdk/src/guidance/seed.ts` documents `.notes.md` and revision-based retries. |
| 6 | Remove successor creation, lineage, superseded status and their screens, text and tests | **Done** | Removed all Brief lineage helpers, Brief `'superseded'` status checks (`delivery.plan-service.ts`, `plan-phases.progress.ts`, `delivery.status-cascade.ts`), and obsolete successor/immutability tests and guidance text. Preserved non-Brief `'superseded'` statuses (Plans, Decisions, ExecutionReports) and `phaseNeedsSuccessor` (takeover-attempt detection). |
| 7 | Screen: one Brief page with revision history and difference, notes, attempts and reports | **Done** | Added `/runs/briefs/[briefId]` (`src/app/(app)/runs/briefs/[briefId]/page.tsx`, `load-brief-detail.ts`, `brief-detail-view.tsx`, `brief-revision-diff.tsx`) showing current Brief metadata and revision badge, interactive revision history and revision-to-revision diff powered by shared `@876/projects/contracts` `diffBriefRevisions`, Brief notes (with revision badges and resolved/unresolved status), and attempts with their pinned revision and reports. Linked from `run-brief-timeline.tsx` and `plan-phases-view.tsx`. Added API endpoints `GET /delivery/briefs/:briefId/revisions`, `GET /delivery/briefs/:briefId/notes`, `POST /delivery/briefs/:briefId/notes` and SDK methods `briefs.revisions`, `briefs.notes.list`, `briefs.notes.create`. |

## Existing Owners Searched and Reused

- **Brief revisions (`projects_brief_revisions` / `BriefRevision`)**: Searched `apps/api/prisma/schema/knowledge.prisma` and `apps/api/src/modules/delivery/delivery.repository.ts`. Found existing `BriefRevision` table and `updateBrief` revision creation logic following the `Decision`/`DecisionRevision` pattern; extended and reused it rather than adding a parallel versioning table.
- **Notes (`projects_phase_notes` / `PhaseNote`)**: Searched `apps/api/prisma/schema/plans.prisma` and `apps/api/src/modules/plans/plan-phases.*`. Reused `PhaseNote` (which already had `briefId`) by adding `briefRevisionId`, `briefRevision`, `resolvedAt`, and `sourceRef` instead of creating a second note table.
- **Worker notices (`ExecutionNotice` & MCP `notice-appender`)**: Searched `apps/api/src/modules/delivery/delivery.notice-service.ts`, `sdk/src/notices.ts`, and `mcp/src/notice-appender.ts`. Reused the existing notice bus by adding `'brief.changed'` to `EXECUTION_NOTICE_KINDS` and `produceBriefChangedNotices`.
- **Worker stop checkpointing**: Searched `apps/api/src/modules/plans/plan-phases.checkpoint.ts`, `delivery.runtime-service.ts`, `delivery.report-service.ts`, and `agent-session.repository.ts`. Evolved the existing `buildEndCheckpoint` / `recordEndCheckpointSafely` owner to produce structured `continuation` notes and cover recovery reports and stale/terminal runtime transitions.
- **Diff helper shared between API and Web UI**: Created `sdk/src/brief-diff.ts` (re-exported via `@876/projects/contracts` and `@876/projects`) so both `delivery.context-service.ts` and `brief-revision-diff.tsx` share one diff implementation.
- **Planning folder import/export**: Reused `sdk/src/planning-folder.ts`, `apps/api/src/modules/delivery/delivery.plan-import.ts`, `cli/src/plans-batches.ts`, and `cli/src/plans.ts`.
- **Web UI primitives**: Reused `ProjectsCard`, `ProjectsSectionHeader`, `StatusChip` (`StatusTone`), and existing `createProjectsClient` server loading conventions in `src/features/delivery/`.

## Unrun Hand-Written Migration SQL

Path: `apps/api/prisma/migrations/20261124180000_one_brief_revisions_and_notes/migration.sql` (**NOT RUN** per DATABASE SAFETY rule).

```sql
-- Phase 5: One Brief per phase with revisions and notes.
-- Unrun hand-written migration (DATABASE SAFETY).

-- Execution stores brief_revision_id instead of brief_content_hash.
ALTER TABLE "projects_executions" DROP COLUMN IF EXISTS "brief_content_hash";

-- PhaseNote records the Brief revision it was written against, optional blocker resolution, and import source_ref.
ALTER TABLE "projects_phase_notes"
  ADD COLUMN "brief_revision_id" TEXT,
  ADD COLUMN "brief_revision" INTEGER,
  ADD COLUMN "resolved_at" BIGINT,
  ADD COLUMN "source_ref" TEXT;

CREATE INDEX "projects_phase_notes_tenant_id_brief_revision_id_idx"
  ON "projects_phase_notes"("tenant_id", "brief_revision_id");

CREATE UNIQUE INDEX "projects_phase_notes_tenant_id_source_ref_key"
  ON "projects_phase_notes"("tenant_id", "source_ref");

ALTER TABLE "projects_phase_notes"
  ADD CONSTRAINT "projects_phase_notes_tenant_id_brief_revision_id_fkey"
  FOREIGN KEY ("tenant_id", "brief_revision_id")
  REFERENCES "projects_brief_revisions"("tenant_id", "id")
  ON DELETE SET NULL ("brief_revision_id") ON UPDATE CASCADE;

ALTER TABLE "projects_phase_notes"
  ADD CONSTRAINT "projects_phase_notes_brief_revision_check"
  CHECK ("brief_revision" IS NULL OR "brief_revision" >= 1);
```

## Files Changed

### Created (10 files)
- `apps/api/prisma/migrations/20261124180000_one_brief_revisions_and_notes/migration.sql` (UNRUN)
- `apps/api/src/modules/delivery/__tests__/delivery.one-brief.test.ts`
- `plans/software-understanding/reports/05-one-brief-report.md`
- `sdk/src/brief-diff.ts`
- `sdk/src/brief-diff.test.ts`
- `src/app/(app)/runs/briefs/[briefId]/page.tsx`
- `src/features/delivery/components/brief-detail-view.tsx`
- `src/features/delivery/components/brief-detail-view.test.tsx`
- `src/features/delivery/components/brief-revision-diff.tsx`
- `src/features/delivery/lib/load-brief-detail.ts`

### Modified (61 files)
- `apps/api/prisma/schema/delivery.prisma`
- `apps/api/prisma/schema/knowledge.prisma`
- `apps/api/prisma/schema/plans.prisma`
- `apps/api/src/http/errors.ts`
- `apps/api/src/modules/agent-sessions/agent-session.repository.ts`
- `apps/api/src/modules/delivery/delivery.context-service.ts`
- `apps/api/src/modules/delivery/delivery.controller.ts`
- `apps/api/src/modules/delivery/delivery.execution-service.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`
- `apps/api/src/modules/delivery/delivery.notice-service.ts`
- `apps/api/src/modules/delivery/delivery.phase-context.ts`
- `apps/api/src/modules/delivery/delivery.phase-service.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.ts`
- `apps/api/src/modules/delivery/delivery.plan-import.test.ts`
- `apps/api/src/modules/delivery/delivery.plan-service.ts`
- `apps/api/src/modules/delivery/delivery.report-service.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts`
- `apps/api/src/modules/delivery/delivery.routes.ts`
- `apps/api/src/modules/delivery/delivery.runtime-service.ts`
- `apps/api/src/modules/delivery/delivery.schemas.ts`
- `apps/api/src/modules/delivery/delivery.scope-overlap.ts`
- `apps/api/src/modules/delivery/delivery.serializers.ts`
- `apps/api/src/modules/delivery/delivery.status-cascade.ts`
- `apps/api/src/modules/delivery/delivery.takeover-repository.ts`
- `apps/api/src/modules/delivery/delivery.work-context-service.ts`
- `apps/api/src/modules/delivery/delivery.worker-authorization.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.delegation.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.phase-service.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.plan-overlap.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.takeover.test.ts`
- `apps/api/src/modules/docs/__tests__/docs.known.test.ts`
- `apps/api/src/modules/plans/index.ts`
- `apps/api/src/modules/plans/plan-phases.checkpoint.ts`
- `apps/api/src/modules/plans/plan-phases.checkpoint.test.ts`
- `apps/api/src/modules/plans/plan-phases.progress.ts`
- `apps/api/src/modules/plans/plan-phases.repository.ts`
- `apps/api/src/modules/plans/plan-phases.schemas.ts`
- `apps/api/src/modules/plans/plan-phases.service.ts`
- `apps/api/src/modules/plans/plan-phases.service.test.ts`
- `cli/src/plans-batches.ts`
- `cli/src/plans-batches.test.ts`
- `cli/src/plans.ts`
- `cli/src/plans.test.ts`
- `mcp/src/schemas.ts`
- `sdk/src/contracts.ts`
- `sdk/src/delegations.ts`
- `sdk/src/guidance/seed.ts`
- `sdk/src/index.ts`
- `sdk/src/notices.ts`
- `sdk/src/operator.ts`
- `sdk/src/plan-phases.ts`
- `sdk/src/planning-folder.ts`
- `sdk/src/planning-folder.test.ts`
- `sdk/src/resources/delivery.ts`
- `sdk/src/types.ts`
- `sdk/src/work-context.ts`
- `src/features/delivery/components/run-brief-timeline.tsx`
- `src/features/projects/plans/phases/plan-phases-view.tsx`

## Verification

All commands ran with `PROJECTS_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none` and `PROJECTS_DIRECT_DATABASE_URL=postgresql://x:x@127.0.0.1:1/none` (and test runs unset `PROJECTS_EXECUTION_ID`, `PROJECTS_PARENT_EXECUTION_ID`, `PROJECTS_KNOWLEDGE_DB_TESTS` with `--maxWorkers=1`).

### Observed Passing Checks

1. **Prisma schema validation & client generation**
   - `pnpm --filter @876/projects-api exec prisma validate --schema prisma/schema` -> **PASS** (exit 0)
   - `pnpm --filter @876/projects-api exec prisma generate --schema prisma/schema` -> **PASS** (exit 0, Prisma Client 7.9.1 generated)
2. **Database policy check**
   - `pnpm check:database` -> **PASS** (exit 0: `check:database: ok (645 known violations in the baseline).`)
3. **Typechecks**
   - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` -> **PASS** (exit 0, 0 errors)
   - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` -> **PASS** (exit 0, 0 errors)
   - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` -> **PASS** (exit 0, 0 errors)
   - `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/tsc --noEmit` (Next.js web app) -> **PASS** (exit 0, 0 errors)
   - `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api exec tsc --noEmit` -> **0 new errors in Phase 5 edits** (pre-existing PROJ-162 errors remain in untouched lines of `apps/api`)
4. **ESLint on changed files only**
   - `sdk` (14 changed files) -> **PASS** (exit 0, 0 errors, 1 pre-existing warning)
   - `cli` (4 changed files) -> **PASS** (exit 0, 0 errors)
   - `mcp` (`src/schemas.ts`) -> **PASS** (exit 0, 0 errors)
   - Web `src/` (7 changed files) -> **PASS** (exit 0, 0 errors, 1 pre-existing warning)
   - `apps/api` (40 changed files via `eslint --config eslint.config.mjs ...`) -> **PASS** (exit 0, 0 errors, 15 pre-existing warnings)
5. **Unit and component tests (`--maxWorkers=1`, one suite at a time)**
   - SDK: `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/planning-folder.test.ts src/brief-diff.test.ts src/delegations.test.ts src/notices.test.ts` -> **PASS** (4 files, 27/27 passed)
   - CLI: `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=1 src/plans.test.ts src/plans-batches.test.ts` -> **PASS** (2 files, 42/42 passed)
   - Web UI (React Testing Library / JSDOM): `pnpm exec vitest run --maxWorkers=1 src/features/delivery/components/brief-detail-view.test.tsx src/features/projects/plans/phases/phases.test.tsx` -> **PASS** (2 files, 9/9 passed)
   - API `src/modules/delivery`:
     - Full folder pass: 82 passed, 14 DB-gated skipped, 4 failed (mock exports / snapshot expectation / SQL regex) — all 4 fixed and re-verified:
     - `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts src/modules/delivery/__tests__/delivery.one-brief.test.ts src/modules/delivery/__tests__/delivery.takeover.test.ts` -> **PASS** (4 files, 50/50 passed)
     - Re-run after adding `brief.changed` notice test in `delivery.one-brief.test.ts`: **PASS** (1 file, 5/5 passed — covers tenant isolation across `org_a`/`org_b`, edit-after-run revision + `brief.changed` notice, pinned revision without replacing text, ordered resume context within 3000-char cap, and migration SQL assertions)
   - API `src/modules/plans`: `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/plans` -> **PASS** (14 passed, 1 DB integration file skipped; 106 passed, 13 skipped)
   - API `src/modules/agent-sessions`: `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/agent-sessions` -> **PASS** (7 files, 141/141 passed)
   - API `docs.known`: `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/docs/__tests__/docs.known.test.ts` -> **PASS** (1 file, 9/9 passed)
   - MCP: `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/context.test.ts src/delegate-tools.test.ts src/notice-appender.test.ts src/planning-tools.test.ts src/vocabulary-instructions.test.ts` -> **PASS** (4 matched files, 67/67 passed)
6. **Deletion search proof**
   - `rg -n "selectCurrentBrief|collectLineageIds|listProjectBriefLineage|briefHasRunningExecution|brief-immutable|brief-lineage-invalid|predecessorBriefId|lineageKind|continuationReason|briefContentHash|brief_content_hash" apps/api/src apps/api/prisma/schema sdk/src mcp/src cli/src src` -> **PASS**: zero production or test occurrences of Brief lineage, Brief immutability, or `Execution.briefContentHash` remain. Only `ExecutionReview.briefContentHash` (separate review table), the negative assertion `not.toContain('predecessorBriefId')` in `mcp/src/vocabulary-instructions.test.ts`, the migration SQL assertion in `delivery.one-brief.test.ts`, and an unrelated OpenCode fixture match.

### Checks Not Run (DATABASE SAFETY)

- **Database migration execution (`prisma migrate`)**: **Not run** — forbidden by DATABASE SAFETY. Apply `apps/api/prisma/migrations/20261124180000_one_brief_revisions_and_notes/migration.sql` when targeting a real database.
- **Database-backed `*-db` / `.integration.test.ts` suites**: **Not run** — forbidden by DATABASE SAFETY (skipped by Vitest when DB env is disabled).
- **Live browser check of `/runs/briefs/[briefId]` against a running API + DB**: **Not run** — cannot connect to the remote database under DATABASE SAFETY. Component rendering, revision selector/diff switching, notes display, and attempt/report rendering were verified via JSDOM/RTL in `src/features/delivery/components/brief-detail-view.test.tsx`.

## Remaining for Orchestrator

1. Review the uncommitted diff on `feature/software-understanding` (note `plans/software-understanding/briefs/05-launch.md` was already untracked before this worker started).
2. Review and apply `apps/api/prisma/migrations/20261124180000_one_brief_revisions_and_notes/migration.sql` when authorized, then run DB-backed integration tests (`delivery` and `plans` integration suites) and a live browser check of `/runs/briefs/[briefId]`.
3. Close PROJ-121 as replaced if appropriate per `05-one-brief.md`, commit explicit paths, and update `plans/software-understanding/runbook.md`.
