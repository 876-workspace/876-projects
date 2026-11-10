# Review of briefs 05b and 05c

Read-only review of the working tree. Only issues verified in the code are listed. Line numbers are from the working tree at review time. 17b files were ignored.

## 05b: Brief and Execution snapshots

### 05b-1 (blocker) `joinBriefAttempt` passes a raw `null` to a nullable Json column
`apps/api/src/modules/delivery/delivery.execution-service.ts:1474` sets `briefSnapshot: (brief.snapshot as never) ?? null`. `createExecution` (`delivery.repository.ts` ~2347-2368) spreads the params straight into `tx.execution.create({ data })`. `Execution.briefSnapshot` is `Json?` (`delivery.prisma:495`). Prisma rejects a JS `null` for a Json field; it requires `Prisma.DbNull` or `Prisma.JsonNull`. The `as never` cast hides the type error.
Scenario: a Brief with `snapshot = null` is joined. That covers every Brief created before 05b, and any Brief whose snapshot write failed. The `execution.create` call throws a validation error and the worker cannot start.
Every test mocks `createExecution`, so none of them catch this.
Fix: pass `brief.snapshot ? (brief.snapshot as Prisma.InputJsonValue) : Prisma.DbNull`, or omit the key when absent. Type the repository param as `Prisma.InputJsonValue | typeof Prisma.DbNull`. The same `| null` typing appears on `updateExecutionSnapshot` (`delivery.repository.ts:~2479`) and `updateBrief` (`snapshot?: ... | null`). Both would break on a null. Add a DB-backed test (the `vitest.delivery-db` config) that joins a Brief with no snapshot.

### 05b-2 (major) `deliveredGuidance` calls `guidance.resolve` with the new Execution id, which records exposure
`delivery.brief-snapshot.ts:~148-155` calls `resolveGuidanceService(organizationId, { executionId, ... })`. When `executionId` is set, `resolve` ends with `repository.recordExposure(executionId, <every required/recommended/optional revision>, ...)` (`guidance.service.ts` ~290). `resolve` also loads the full compact run context and `agentPreferences`.
Scenario: a worker joins a Brief. The server records that the Execution was exposed to every resolved guidance revision, although the worker never called `guidance_resolve`. The exposure data that phase 17k compares before and after a guidance change is polluted. Each join also pays the run-context cost.
Fix: resolve without `executionId`. Pass `harnessKey`, `role: 'worker'`, `projectId`, `workIntent` and `channel` from the Execution row, which `modelGuidanceForExecution` already does through `resolveGuidance` and `scopesFor`. Or add a read-only `harnessGuidesForExecution` next to `modelGuidanceForExecution` in the guidance service and reuse it. The brief said to use "the same guidance functions brief_context uses".

### 05b-3 (major) A failed snapshot is stored as an empty snapshot and never retried
`takeBriefSnapshot` catches every error (`delivery.brief-snapshot.ts:81`) and returns `{preferences: [], decisions: []}`. `resolveForProject` also returns `[]` on error (`preferences.service.ts:351`). `createBrief` (`delivery.plan-service.ts:579`) and `updateBrief` (`:768`) store that result as if it were a valid snapshot. There is no log.
In `getBriefContext` (`delivery.context-service.ts:849` and `:965`) a non-null snapshot suppresses the live fallback. Both `snapshot.decisions` and `snapshot.preferences` are used as-is, even when they are empty.
Scenario: one transient DB error during `createBrief` means the Brief permanently shows no Binding Decisions and no Settings, even though references exist. Nothing is logged, so nobody can find the cause.
Fix: log the error with `getLogger`. On failure return a distinguishable result (for example `null`) and store no snapshot, so `brief_context` falls back to live data. The brief's "never throws" rule can stay: return `null`, not an empty snapshot. Update test 1 accordingly.

### 05b-4 (minor) No execution snapshot or guidance when the Brief has no snapshot
`delivery.execution-service.ts:1518` only fills `guidance` when `brief.snapshot` is truthy. The brief says to set the snapshot from `brief.snapshot` (null when absent) and then fill `guidance`. For a legacy Brief the Execution gets no record of delivered guidance. Fix: build `{ takenAt: now, preferences: [], decisions: [], guidance }` when the Brief has none, or state the deviation in the report.

### 05b-5 (minor) Unsafe casts and unvalidated spread
`delivery.execution-service.ts:1474` uses `as never`. Lines 1522 and 1531 use `as Record<string, unknown>` and `as never`. The Execution copy is built by spreading the unparsed Json, so `guidance` never goes through `briefSnapshotSchema`. Fix: parse with `briefSnapshotSchema.safeParse`, then pass `Prisma.InputJsonValue`.

### 05b-6 (minor) Partial failure in `joinBriefAttempt`
`updateExecutionSnapshot` (`delivery.execution-service.ts:1528`) is awaited outside any try/catch, after the Execution is created and before the Brief is marked issued (`updateBrief` at ~1535). If it throws, the Execution exists, the Brief stays `ready`, and the caller gets an error. A retry then creates a second Execution. Fix: put the snapshot in the create call by computing `deliveredGuidance` from the pending identity, or catch the error and continue with the Brief copy.

### 05b-7 (minor) Duplicated capability check
`deliveredGuidance` re-implements the `modelGuidance` capability check (`delivery.brief-snapshot.ts:~104`). `guidance.service.ts` already has `modelGuidanceEnabled`. Its `workIntent` lookup also duplicates the mapping in `getBriefContext`, with a hand-written union type. Fix: export one helper from the guidance or context service.

### 05b-8 (minor) Tests assert little
`apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`:
- Test 3 mocks `createExecution`, `retrieveExecution`, `modelGuidanceForExecution` and `resolveGuidance`, so the only thing proven is that the mocks are concatenated. It never asserts that `createExecution` received `briefSnapshot`. It has no case for a Brief with `snapshot: null`, which is where blocker 05b-1 lives. It does not check that `recordExposure` is not triggered.
- The create test asserts `updateBrief` was called with an object. It does not check that `syncDecisionMentions` ran before the snapshot (mocked as a no-op), which the brief required.
- Test 4 (`delivery.brief-snapshots.test.ts`, around "returns parsed snapshot") uses a snapshot preference shape that matches the schema, but the join test seeds `preferences: [{key, value}]`, which does not match `resolvedPreferenceSchema`.
- No test for "status change does not re-snapshot", and no test for the empty result when the guidance capability is on but nothing applies.

### 05b-9 (minor) Decision ordering
`takeBriefSnapshot` sorts `displayId` with `localeCompare`, so `D10` sorts before `D2` if ids are not zero-padded beyond two digits. This only matters past `D99`.

Not an issue: `resolveForProject` already existed and is exported from the index. Tenant scoping is correct everywhere (`tenantId` is passed to every repository call).

**Verdict 05b: not acceptable as is. Blocker 05b-1 breaks joining any Brief without a snapshot, and 05b-2 pollutes guidance exposure data.**

## 05c: Brief Context Builder and phase progress

### 05c-1 (major) Binding Decision text is the current text, labelled with the pinned revision
`delivery.context-service.ts:~905-920`: `revision: pin.revision`, but `text: dec.decisionMarkdown` comes from the live Decision row. If a Decision was edited after the Brief snapshot (revision 1 -> 2, not superseded), the worker sees revision 1 next to revision 2 text. The goal says "Decisions at their pinned revisions". The test (`delivery.brief-context.test.ts`, dec_2 has `currentRevision: 2`, pin revision 1) encodes the mismatch.
Scenario: D02 text changes from "use A" to "use B" in revision 2. A Brief pinned at revision 1 shows "(revision 1): use B".
Fix: load the pinned revision's text (`decisionRevisions` or the repository's revision accessor). If it is gone, fall back to the current text and mark it as changed. If the 05c brief literally means the current text, say so in the report and reword the label.

### 05c-2 (major) Empty snapshot suppresses fallbacks
See 05b-3. In `getBriefContext`, `if (snapshot)` (`:848`) and `snapshot?.preferences ?? ...` (`:965`) treat a failed (empty) snapshot as authoritative. `[]` is not nullish, so the live `agentPreferences` fallback never runs. Add a fallback when the snapshot has no entries, or fix at the source.

### 05c-3 (minor) Settings from a snapshot are a subset of the live settings
`:965-967`. A snapshot holds only four keys, so a Brief with a snapshot prints only those agent-visible keys. Test 2 expects `Project settings: writing: concise · briefs: exhaustive`. A Brief without a snapshot prints all agent-visible keys (plans in repo, goals, cycles, usage ...). Two Briefs in the same project therefore show different Settings blocks. `runtime-text.md` §12 says "built from the Brief's snapshot", so this follows the text, but it contradicts §1 and the Goal ("its settings"). Resolve with the orchestrator: either snapshot all agent-visible keys in 05b, or document the limit.
Also `settingsLineFor` (`:~636`) calls `definition.display(preference.value)` with no guard. A stale or invalid stored value that makes `display` throw fails the whole `brief_context` call.

### 05c-4 (minor) "From earlier phases" prints empty notes
`:947-962`. A final report with `## Not done` followed by `none` (the template's own default, see `contracts.ts:593`) yields the line `- 05b: Not done: none`. Every clean dependency adds noise. Fix: skip text that normalizes to `none`, `n/a` or an empty string. Only the implementation template's headings are matched (`reportSectionsForKind('implementation')`), so a research or review dependency (its `not-done` heading is "Not verified") gives nothing.

### 05c-5 (minor) `extractSections` ignores fenced code
`sdk/src/guidance/contracts.ts` `extractSections` relies on `headings()`, which has no fence handling. A report or parent Brief containing a code block with a line starting `# ` or `## ` (shell comments, markdown samples) ends a section early, or matches a false heading. The new test has no fenced case. Fix: skip lines inside ``` fences in `headings()`, with a test.

### 05c-6 (minor) Unbounded context size
Parent section text is not capped, and the §12 blocks are appended after the 12000-character slice, so `sharedRules` (20000) plus parent sections plus 1000-character Decisions can grow the Markdown without limit. The brief only specifies caps for shared rules, Decisions and notes, so this is a gap in the contract rather than a deviation. Suggest a cap per parent section.

### 05c-7 (minor) Phase progress implementation
- `plan-phases.service.ts` imports `prisma` directly (line 1, `briefCountsByPhase` ~line 95) and imports `countPhaseProgress` from `delivery/delivery.phase-context.ts`. That is a plans -> delivery dependency, and a Prisma query outside any repository. Move the query to `plans/plan-phases.repository.ts` or `delivery.takeover.ts`, and put `countPhaseProgress` in the SDK or a neutral file. The scope list of 05c did not include `plan-phases.service.ts` or a repository, so the worker also ignored the file list.
- `serializePhase(row)` called from `createPhase` (`:278`, `:293`) returns `progress` with zeros, because `row.briefs` does not exist on `PlanPhaseRow`. A new phase is correctly all zero, but the `row.briefs` option in the signature is dead.
- `buildBriefPhaseContext` (`delivery.phase-context.ts:~270-295`) merges `listPhaseBriefHeads` with the caller's `input.briefs` and de-duplicates. `listPhaseBriefHeads` already returns every Brief of the phase, so `input.briefs` (and the `briefs` pass-through added to `getBriefContext`, `:737`) is redundant code with a second source of truth. Remove one.
- `PhaseProgress` is declared in `delivery.phase-context.ts` and `PlanPhaseProgress` in the SDK. They are the same shape; reuse the SDK type.

### 05c-8 (minor) Tests
- The main context test mocks every repository and report call. It checks the exact Markdown (good) but never covers the no-snapshot fallback for binding Decisions (references plus accepted phase Decisions), `sharedRules` truncation at 20000, the 1000/1500-character caps, a gone Decision, a gone parent, or a Brief that is its own `shared-rules`.
- The duplicated fallback block (`:852-897`) is a copy of `takeBriefSnapshot`'s decision gathering. Extract one helper in `delivery.brief-snapshot.ts` and reuse it from both places.
- `plan-phases.service.test.ts` mocks `prisma.brief.groupBy` entirely, so only the call shape and the counting are checked.
- The `extractSections` test has no case for duplicate headings, a heading with trailing `:` or bold markers, or fences.

Agent-facing text: all fixed sentences (size sentences, "Section not found in the parent Brief; ask the orchestrator.", "Superseded by {id}; ask the orchestrator before relying on it.", block titles and order) match `guidance/runtime-text.md` §12 exactly. The blocks are placed before the model-guidance block as required. The superseded line uses the `supersededBy` of the live Decision, as specified.

Not an issue: dependency direction (`fromId` depends on `toId`) matches `formatBrief`. All repository calls use `tenant.id`, so tenant scoping holds.

**Verdict 05c: close but not acceptable. Fix 05c-1 (text and revision mismatch) and 05c-2 (empty snapshot), and move the Prisma query out of the plans service. The rest can be follow-ups.**
