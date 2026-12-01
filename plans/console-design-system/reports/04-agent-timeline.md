# Agent timeline on Run and Execution detail report

Phase 4 of `plans/console-design-system` (Issue PROJ-242, branch `feat/console-design-system`).

## Summary

Run detail (`src/app/(app)/runs/[runId]`) and Execution detail (`src/app/(app)/runs/executions/[executionId]`) now render the reference `f01.png` layout built strictly on Console design-system tokens and modules (`src/design-system/`):

- **Title row and meta line (`TimelineHeader`):** `Runs` breadcrumb, record title (`PageTitle`), Console status pill (`Badge variant="pill"`), right-aligned existing actions (`Change Tour`, `RetryIssueLifecycle`, `RunFinalization` on Run detail; `Open Run` and Issue link on Execution detail), and a real-data metadata strip (ID, trigger or Brief/Step, start timestamp, elapsed duration, agent count, and tokens/cost where returned).
- **Multi-lane Agent timeline (`AgentTimeline`):** One lane per Execution (orchestrator first, then children by start time) with harness and model under the lane name; bars per Runtime item, RunTask, RunStep, or fallback execution span coloured with Console tones; `.ds-hatch` stripes reserved for waiting and estimated/open spans; legend, time axis, live `Now` marker on active runs, hover/focus inspector card anchored to the inspected lane track, keyboard navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Enter`/`Space`/`Escape`), `<SrTable>` screen-reader equivalent, and a vertical lane list on phone (`< md`).
- **Two-column lower workspace (`RunTimelineWorkspace`):** Selected-lane step list (`TimelineStepList`) with `Steps` / `Reports` / `Decisions` views, status icons, durations, expandable Markdown/code output, on-demand runtime trace loading, and inline Decision Accept/Reject actions (`deliveryClient.reviewDecision`, gated on `issues.edit`) on the left; real-data `TimelineUsageCard` (model attribution, Input/Output/Cost KPIs, Console segmented token bar, `<SrTable>`, multi-model summary) plus record facts on the right. Cards stack on phone. Context-window card is omitted because no Projects API returns context usage (D03).

All 11 scoped Vitest suites (59 tests), `no-raw-colours.test.ts` (20 tests), and scoped ESLint across all 20 changed source/test files passed. Full-project `tsc --noEmit` hit the 1536 MB heap limit on this 3.7 GB RAM host (exit 134), Playwright screenshots were not run because `next dev`/`next build` are forbidden here and no headless browser is installed, and `docs.check` was refused by 876 MCP (`project is outside the authorized scope`).

## Changes (earlier worker vs continuation)

### Earlier worker (before quota stop)

- Added the `src/features/delivery/components/timeline/` module set: `timeline-model.ts`, `timeline-header.tsx`, `agent-timeline.tsx`, `timeline-step-list.tsx`, `timeline-usage-card.tsx`, `run-timeline-workspace.tsx`, and `agent-timeline.test.tsx`.
- Extended `src/types/delivery-run-detail.ts`, `src/features/delivery/lib/load-run-detail.ts`, and `src/features/delivery/lib/load-execution-detail.ts` to read existing `projects.runtime.taskRollups`, `projects.runtime.timeline`, `projects.delivery.usage.summary`, and Run steps/tasks/briefs/decisions without adding API fields.
- Rewrote `src/app/(app)/runs/[runId]/page.tsx`, `src/app/(app)/runs/executions/[executionId]/page.tsx`, `src/features/delivery/components/run-detail-data.tsx`, `src/features/delivery/components/run-detail-panels.tsx` (`RunOverviewPanel`, `RunDetailSections`), `src/features/delivery/components/execution-detail-data.tsx`, and `src/features/delivery/components/run-finalization.tsx` onto Console components and `RunTimelineWorkspace`.
- Updated route and data tests (`runs/[runId]/page.test.tsx`, `runs/executions/[executionId]/page.test.tsx`, `execution-detail-data.test.tsx`, `load-run-detail.test.tsx`) and started this report with the API field mapping table.

### Continuation worker (this session)

- Audited the full uncommitted diff against Brief 04, Console `DESIGN.md`, and frontend layout/UI rules; ran all scoped suites and ESLint.
- **Timeline data model (`timeline-model.ts`):**
  - Projected unassigned timed `RunTask`s and `RunStep`s onto the orchestrator/root lane when the root lane has only a monolithic fallback execution bar, so real orchestrator steps render as solid bars and expose hatched `"Waiting on workers"` spans during delegated child windows.
  - Tightened hatching strictly to waiting or estimated spans: completed `RunTask`s with minor `humanWaitMs` and completed runtime `approval` items are no longer hatched.
  - Exported shared `summarizeUsageTotals` (using `usage.summary` with `taskRollups` fallback) and guarded cached-only runtime token totals in `buildUsageBreakdown`.
- **Agent timeline UI & accessibility (`agent-timeline.tsx`):**
  - Anchored the hover/focus inspector card inside the inspected lane's track (`top-full mt-2`, `left: ${anchorPercent}%`, `z-30` on the inspected row) so it never clips above a 1-lane timeline or misaligns between `md:` and `lg:` column widths.
  - Added `onFocus`/`onBlur`/`Escape` handling on the hover card with focus restoration (`suppressNextFocusRef`) and unmount timer cleanup so keyboard users can tab to the `Execution` link and dismiss cleanly without re-opening the card.
  - Preserved kind tones on hatched non-waiting bars (while keeping neutral grey stripes for waiting bars), clamped the live `Now` pill inside the track edges (`-translate-x-full` at >= 88%) and suppressed colliding axis ticks within 12% of `Now`, and added `aria-pressed` / active highlight on phone lane bar buttons.
- **Step list, header accuracy & Console form controls:**
  - Scoped runtime-trace fetch errors per selected lane and kept `InlineDecisionRow` status synced with refreshed server props (`timeline-step-list.tsx`).
  - Wired shared `summarizeUsageTotals` into `RunDetailData` (`run-detail-data.tsx`) and `RunDetailSections` (`run-detail-panels.tsx`) so header token/cost totals match the timeline.
  - Prevented multi-agent Run usage fallback totals from being displayed in a single Execution's header meta line (`execution-detail-data.tsx`; the Usage card still shows `Run usage` explicitly labelled).
  - Replaced the raw `<select>` in `RunFinalization` (`run-finalization.tsx`) with Console `NativeSelect` / `NativeSelectOption`.
- Expanded `agent-timeline.test.tsx` from 7 to 10 tests covering unassigned root-lane step projection, waiting-only hatching, keyboard navigation and hover-card focus/Escape, phone lane bars, lazy runtime trace loading, and `RunFinalization` with Console `NativeSelect`.
- Ran scoped verification, attempted `docs.check` and single `tsc --noEmit`, and finalized this report.

## API field mapping (Requirement 6)

Every field rendered in Run detail and Execution detail maps to an existing Projects API response. Missing fields are omitted (decision D03) and listed as follow-up actions below.

| Screen part | Needed field | Projects API source & field | Available? | Follow-up if missing |
| --- | --- | --- | --- | --- |
| Title row — breadcrumb | Runs list, parent Issue / Run | Static `/runs`, `Issue.identifier` (`projects.issues.retrieve`), `Run.id` / `Run.title` (`projects.delivery.runs.retrieve`) | Yes | — |
| Title row — title | Run or Execution title | `Run.title`, `Run.number`, `Issue.identifier` (`runLabel`); `Brief.title` (`projects.delivery.briefs.retrieve`), `RunStep.title` (`projects.delivery.steps.retrieve`), `Execution` attribution | Yes | — |
| Title row — status pill | Status / terminal result | `Run.status`, `Run.result`; `Execution.status`, `Execution.accepted` | Yes | — |
| Title row — actions | Existing record actions | `RunFinalization` (`resumeRun`, `finalizeRun`), `RetryIssueLifecycle`, `Change Tour` link, `Open Run` / Issue links | Yes | Replay and Share actions from `f01.png` have no Projects API endpoints; omitted. |
| Meta line — ID | Run or Execution ID | `Run.id`, `Execution.id` | Yes | — |
| Meta line — trigger or Brief | Trigger source / Brief | `Run.strategy`, `Run.sourceRef`, `Issue.identifier`; `Brief.title`, `RunStep.title`, `Execution` attribution | Partial | Add dedicated `Run.trigger` / trigger-event metadata on `Run` if alert/webhook triggers are tracked. |
| Meta line — start time & duration | Start timestamp & elapsed duration | `Run.startedAt` (fallback `createdAt`), `Run.completedAt`; `Execution.startedAt`, `Execution.finishedAt` | Yes | — |
| Meta line — agent count | Execution count in Run | `executions.data.length` (`projects.delivery.executions.list`) | Yes | — |
| Meta line — tokens & cost | Total tokens & estimated cost | Run: `projects.delivery.usage.summary` (`runId`, `groupBy: 'model'`) with `projects.runtime.taskRollups` fallback; Execution: `projects.runtime.timeline` (`item.modelCall.{tokensIn,tokensOut,tokensCached,costUsd}`) and `projects.runtime.taskRollups` | Yes (when recorded) | Expose `groupBy: 'execution'` (or per-execution rollup fields on `Execution` list) so Run detail shows per-execution token/cost totals without fetching every execution's runtime timeline. |
| Agent timeline — lanes | Executions ordered orchestrator-first then children by start | `projects.delivery.executions.list` -> `id`, `parentExecutionId`, `role`, `status`, `startedAt`, `finishedAt`, `createdAt`, `harnessKey`/`harnessName`/`harnessIconKey`, `modelKey`/`modelName`/`rawModelIdentifier`/`modelIconKey`, `reasoningEffort`, `runtimeConfiguration` | Yes | — |
| Agent timeline — bars | Spans per Step, RunTask, or Runtime item | `RunStep.{id,title,kind,status,startedAt,finishedAt}` (`steps.list`), `RunTask.{id,key,title,description,status,taskClass,startedAt,completedAt,canceledAt,assignedExecutionId,workerExecutions,runAttempt}` (`tasks.list`), `TaskRollupContract.{taskId,executionId,windowStart,windowEnd,elapsedMs,tokensIn,tokensOut,costUsd}` (`runtime.taskRollups`), `ExecutionItemContract.{id,kind,title,status,startedAt,endedAt,durationMs,modelCall}` (`runtime.timeline`) | Yes (unassigned timed Steps/Tasks project onto root lane; sparse timestamps fall back to execution span marked estimated) | Persist `startedAt`/`finishedAt` and `executionId` consistently on `RunStep` records (`RunStep` currently has no `executionId` field; linkage is inferred via `Execution.stepId` / `Brief.stepId`). |
| Agent timeline — waiting / estimated hatch | Waiting or estimated time | `Execution.status` (`queued`/`pending`/`waiting`), `Execution.createdAt -> startedAt` queue wait, `Run.declaredWait.{reason,expectedUntil}`, open-ended live/estimated spans (`finishedAt === null` / `endedAt === null`), parent gaps during child runs | Yes | Add explicit wait-interval spans in runtime timeline if finer waiting attribution is needed. |
| Agent timeline — "now" marker | Live run indicator & current time | `Run.status` not in `['completed','failed','canceled']` or active execution + `nowUnixSeconds()` | Yes | — |
| Agent timeline — hover/focus card | Name, result, duration, tokens, cost | Combined from Step/Task/Execution/Item + `TaskRollupContract` / `ModelCallContract` (`tokensIn`, `tokensOut`, `costUsd`) | Yes (where usage recorded) | Per-bar `Retry` action in `f01.png` has no step/item retry API endpoint; omitted. |
| Agent timeline — playback speed control | `0.5x / 1x / 2x` replay | Not applicable | No | Out of scope unless live replay playback is designed. |
| Step list — rows & expandable output | Status icon, title, duration, detail, expandable output | `RunStep.{descriptionMarkdown,objectiveMarkdown,completionCriteria}`, `RunTask.{description,content,blockingReason,runAttempt}`, `ExecutionItemContract.{safeAttributes,modelCall}`, `Verification.{name,status,command,summary}`, `ExecutionReportSummary.{title,kind,status,result,summary}` | Yes | Expose full tool stdout/stderr payload retrieval from `ExecutionItemContract.contentRef` if inline raw output beyond `safeAttributes` is desired. |
| Step list — approve / decide actions | Existing approve or decide actions | `Decision` (`projects.delivery.decisions.list`) with `status === 'proposed'` & `provenance !== 'git'` -> `POST /api/delivery/decisions/:decisionId/review` (`deliveryClient.reviewDecision`) when user has `issues.edit`; plus `ExecutionReviewSection` on Execution detail | Yes | Tool-call runtime approvals (`item.kind === 'approval'`) are read-only in Projects today; add an approval action endpoint if interactive tool approvals are introduced. |
| Right column — usage card | Model, tokens in/out/cached, cost, segmented bar | `Execution` attribution (`resolveExecutionAttribution`), `projects.delivery.usage.summary` (`inputTokens`, `cachedInputTokens`, `cacheWriteTokens`, `outputTokens`, `reasoningTokens`, `estimatedCost`, `currency`), `projects.runtime.timeline` (`modelCall`), `projects.runtime.taskRollups` | Yes | Add `firstTokenMs` (TTFT) and `tokensPerSecond` to `ModelCallContract` / usage ledger if First-token and Speed KPIs from `f01.png` are wanted. |
| Right column — context window card | Context window usage breakdown (system, tools, files, summary, messages, free) | `AiModel.contextWindow` gives catalog limit only; no API returns live context-window fill or token category breakdown | No | Add runtime context-window usage snapshot fields (system/tools/files/summary/messages/limit) before rendering the context-window card. Omitted per Requirement 4 & D03. |
| Right column — record facts | All other Run / Execution facts | `Run` fields + `Issue` + `Project` + `Verification` + `AcceptanceCriterion` + `TrackingHealthResult`; `Execution` fields + `ExecutionRuntimeSnapshot` + parent/children + `DevelopmentLink` | Yes | — |

## Changed files

21 uncommitted files in `/root/wt/projects-design-system` (13 modified, 8 untracked; no commits, pushes, stashes, or branch switches):

- Modified (earlier worker, refined in continuation where noted):
  - `src/app/(app)/runs/[runId]/page.tsx`
  - `src/app/(app)/runs/[runId]/page.test.tsx`
  - `src/app/(app)/runs/executions/[executionId]/page.tsx`
  - `src/app/(app)/runs/executions/[executionId]/page.test.tsx`
  - `src/features/delivery/components/execution-detail-data.tsx` (refined in continuation)
  - `src/features/delivery/components/execution-detail-data.test.tsx`
  - `src/features/delivery/components/run-detail-data.tsx` (refined in continuation)
  - `src/features/delivery/components/run-detail-panels.tsx` (refined in continuation)
  - `src/features/delivery/components/run-finalization.tsx` (refined in continuation)
  - `src/features/delivery/lib/load-execution-detail.ts`
  - `src/features/delivery/lib/load-run-detail.ts`
  - `src/features/delivery/lib/load-run-detail.test.tsx`
  - `src/types/delivery-run-detail.ts`
- Added (earlier worker, refined in continuation where noted):
  - `src/features/delivery/components/timeline/agent-timeline.tsx` (refined in continuation)
  - `src/features/delivery/components/timeline/agent-timeline.test.tsx` (expanded in continuation)
  - `src/features/delivery/components/timeline/run-timeline-workspace.tsx`
  - `src/features/delivery/components/timeline/timeline-header.tsx`
  - `src/features/delivery/components/timeline/timeline-model.ts` (refined in continuation)
  - `src/features/delivery/components/timeline/timeline-step-list.tsx` (refined in continuation)
  - `src/features/delivery/components/timeline/timeline-usage-card.tsx`
  - `plans/console-design-system/reports/04-agent-timeline.md` (finalized in continuation)

No Console modules needed to be copied in from `/root/projects/876/apps/console/`; every needed Console module already exists in `src/design-system/` (and `SrTable` in `src/components/ui/dashboard/charts/sr-table.tsx`).

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Agent timeline & workspace tests | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/timeline/agent-timeline.test.tsx` | 1 file passed, 10/10 tests passed | observed |
| Run detail route test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/runs/[runId]/page.test.tsx"` | 1 file passed, 2/2 tests passed | observed |
| Run brief timeline test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/runs/[runId]/timeline.test.tsx"` | 1 file passed, 2/2 tests passed | observed |
| Execution detail route test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 "src/app/(app)/runs/executions/[executionId]/page.test.tsx"` | 1 file passed, 2/2 tests passed | observed |
| Execution detail data test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/execution-detail-data.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| Run detail loader & panels test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/lib/load-run-detail.test.tsx` | 1 file passed, 10/10 tests passed | observed |
| Execution detail loader test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/lib/load-execution-detail.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Run provenance test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/run-provenance.test.tsx` | 1 file passed, 2/2 tests passed | observed |
| Run tracking health test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/run-tracking-health.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| Run summary test | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/features/delivery/components/run-summary.test.tsx` | 1 file passed, 3/3 tests passed | observed |
| No raw colours guard | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/vitest run --maxWorkers=1 src/design-system/theme/no-raw-colours.test.ts` | 1 file passed, 20/20 tests passed (0 violations in `src/`) | observed |
| No legacy wrapper imports | `grep -rE "design-system/[a-z]+/projects-" src/features/delivery/ "src/app/(app)/runs/"` | 0 matches | observed |
| Scoped ESLint | `NODE_OPTIONS=--max-old-space-size=768 ./node_modules/.bin/eslint <all 20 changed .ts/.tsx files>` | Exit 0 (0 errors, 0 warnings) | observed |
| Typecheck | `NODE_OPTIONS=--max-old-space-size=1536 ./node_modules/.bin/tsc --noEmit` | Exit 134: V8 heap limit reached (`1519.9 MB`) on full-project check on this 3.7 GB RAM host | could-not-run-here |
| Full `pnpm lint` / `pnpm test` | `pnpm lint`, `pnpm test` | Scoped lint and single-file Vitest run per Brief memory constraint | not run |
| Screenshots | Playwright light & dark, desktop & phone for completed and live run into `plans/console-design-system/reports/04-screenshots/` | Brief forbids `next dev` / `next build` on this 3.7 GB RAM host, and no Chromium / Playwright browser binary is installed on the host | not run |
| Docs check | `projects_workflow` `docs.check` on all 20 changed source/test paths | Refused by 876 MCP (`Supply project or set PROJECTS_PROJECT_ID`; with `project: "PROJ"`, `project is outside the authorized scope`). Phase 8 covers documentation | not run (876 MCP refusal) |

## Deviations

- **Memory-constrained verification:** `tsc --noEmit` reached the 1536 MB V8 heap limit (exit 134), and Playwright screenshots (`reports/04-screenshots/`) were not captured because the Brief forbids `next dev`/`next build` on this 3.7 GB RAM host and no headless browser is installed.
- **Context-window card omitted:** Per Requirement 4 and D03, the context-window breakdown card from `f01.png` is omitted because no Projects API returns live context-window usage.
- **876 Projects session tracking:** `projects_context` attached this execution to standing Issue `INV-235` Run 5 instead of `PROJ-242`'s Run, and `Project`, `Run`, and `docs.check` calls returned unauthorized for the delegated credential.

## Known limitations

- On Run detail, per-execution runtime items (`projects.runtime.timeline`) are loaded on demand per selected lane via `Load runtime trace` to avoid N+1 runtime timeline fetches on initial render; Execution detail loads its own runtime timeline server-side.
- `RunStep` records have no `executionId` column, so unassigned timed Steps/Tasks project onto the orchestrator/root lane when it has no runtime items or directly linked bars.

## Follow-up actions

- Run `pnpm typecheck` (or `tsc --noEmit` with >= 2.5 GB heap) and full `pnpm lint` on a larger host before committing Phase 4.
- Capture light/dark desktop and phone Playwright screenshots of a completed and a live Run into `plans/console-design-system/reports/04-screenshots/` against a signed-in app instance.
- API follow-ups (separate phase/issues): add `groupBy: 'execution'` on `delivery.usage.summary`, persist `executionId`/`startedAt`/`finishedAt` consistently on `RunStep`, add `firstTokenMs`/`tokensPerSecond` on `ModelCallContract`, add live context-window usage snapshots, and add interactive runtime tool-approval endpoints if desired.
- Publish documentation for the new timeline components and routes in Phase 8 (`08-documentation.md`).
