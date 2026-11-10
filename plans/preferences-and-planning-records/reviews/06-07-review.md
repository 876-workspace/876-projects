# Review: briefs 06b, 06c, 07b, 07c

Read-only review of the working tree. Typechecks and tests were not run (host limits); every finding below was verified by reading the code. Line numbers refer to the working tree.

## 06b Delegation enforcement

### 06b-1 (minor) Concurrency limit is check-then-create, not atomic
`apps/api/src/modules/delivery/delivery.managed-delegation-service.ts:306`. `countOpenChildren` runs well before `createManagedDelegation`.
Scenario: limit 2, parent has 1 open child, orchestrator fires two `delegate` calls in parallel. Both count 1, both pass, parent ends with 3.
Fix: re-check inside the create transaction, or accept and document it as a soft limit.

### 06b-2 (minor) Harness-only explicit target is checked against model-only selectors with a null model
`delivery.managed-delegation-service.ts:317-345`. With `target: { harness: 'codex' }` and an allow list `[{ model: 'gpt-5.4' }]`, `modelKey` and `rawModel` are both null, so `selectorMatches` fails and the delegation is refused with `model-not-allowed`, although the daemon would pick the allowed model.
Fix: when no model is requested, only enforce the harness part of the rules (or defer to the daemon).

### 06b-3 (major) Family-only size limits and allow/deny rules are silently bypassed for any model unknown to the catalog, and never enforced on the daemon
`delivery.managed-delegation-service.ts:317-330`; `cli/src/daemon/profiles.ts:272-292` (`modelFamily: null`).
Scenario: the `delegation.briefSizeLimits` example from the brief is `{ family: 'gemini-3.8-flash' } -> small`. A profile-only target (`target.profile = 'fast'`, a gemini flash profile) is not checked by the server, and the daemon cannot match a family selector, so a `large` Brief is launched on the small-only model with no error. This is the main case the size-limit feature exists for, since the orchestrator normally delegates with a profile or no target at all. The report records it as a known gap, but the brief asked to look for an SDK catalog lookup (`grep aiCatalog sdk/src/client.ts`) and the report states "No SDK catalog lookup was used" without showing the grep result.
Fix: check whether `projects.aiCatalog` can resolve a family and use it in `resolveProfileWithSdk`, or have the server expose a policy check the daemon calls with `{ harness, model, briefId }`.

### 06b-4 (minor) Daemon preference fetch repeats on every exit and runs before the early-return checks
`cli/src/daemon/delegations.ts:669`. `handleDelegationExit` now calls `fetchDelegationPreferences` (two HTTP calls: run retrieve plus preferences list) for every exiting delegation, including those with no parent or Brief that return a few lines later. It also fetches all feature keys, though only `delegation.autoFallback` is needed.
Fix: move the call after the `!parentExecutionId || !briefId` guard and request only `delegation.autoFallback`.

### 06b-5 (minor) `policyBlocked` masks other failure causes
`cli/src/daemon/profiles.ts:277-290, 502`. Any one blocked candidate sets `policyBlocked`; if the remaining candidates are then all suspended, the user gets `route-unavailable` ("No allowed model route") instead of `route-suspended` / `no-healthy-route` with the reset time.
Fix: throw `route-unavailable` only when every candidate was policy-blocked.

### 06b-6 (minor) `policy.model-denied` is evaluated on every `connected` update and the producer is not covered end to end
`delivery.runtime-service.ts:250` calls `producePolicyModelDeniedNotice` on each `connected` status. Each call does `retrieveRun`, a preferences resolve and a catalog lookup before the dedupe key short-circuits the insert. Tests mock `resolveForProject`, `resolveCatalogModel`, `retrieveRun` and the repository; nothing tests the call from `updateDelegationRuntime`, and the "exactly one notice" requirement (brief test 3) is only a single call asserted once, not a repeat call returning the dedupe result.
Fix: add a test calling the producer twice (or the runtime path twice) with the real dedupe behaviour, and skip the work when the Run has no model rules.

### 06b-7 (minor) Tests: depth and concurrency are mock-only; `autoFallback: 'never'` test is weak
`__tests__/delivery.managed-delegation-service.test.ts` mocks `countOpenChildren`, so the real query (and the `TERMINAL_EXECUTION_STATUS_LIST` filter) is never exercised. In `cli/src/daemon/delegations.test.ts` the `'never'` test asserts only `fake.created.length === 0`, which is also true if the first delegation simply never failed; it does not prove that the failure happened and fallback was suppressed (compare with the existing positive fallback test).
Fix: assert the exit was classified as quota first, then that no fallback was created.

Contract check: error texts and the notice text match `guidance/errors.md` and `runtime-text.md` §6 and §14 exactly.

Verdict 06b: needs changes. Core logic and texts are correct, but profile-only and default-route delegations bypass family-based size limits (06b-3), and the fallback and routing edge cases above should be fixed.

## 06c Codex goal line, trigger guard and goal verification

### 06c-1 (major) `goal: missing` is reported for children that were never asked to create a goal
`cli/src/daemon/session-artifacts.ts:157`. `metadata.goal` is set for every Codex session regardless of the effective `codex-goals` policy. When the policy is `ask` or `disable` (or the Brief has no objective), the preamble has no goal line, yet `delegation_status` prints `goal: missing`, which reads as a worker failure.
Scenario: project sets `agents.feature.codex-goals = disable`; every Codex child shows `goal: missing`.
Fix: record whether the goal was requested (for example `goalRequested` in the launch record or entry) and only compute `goal` when it was; otherwise omit the field.

### 06c-2 (minor) Goal line shifts the T3 split: the `876 brief:` line is inserted after the goal line
`cli/src/daemon/delegations.ts:359-367`. `const [first, ...rest] = buildWorkerPreamble(...).split('\n')` was written when the first line was the identity sentence. With the goal line first, the T3 prompt becomes goal line, `876 brief: <id>`, identity sentence. T3 also reads the first line as the thread title in some paths (the original reason for the split).
Fix: split on the identity line, or insert the brief id after the identity line.

### 06c-3 (minor) `codexGoalState` reads the whole rollout and treats any `event_msg` containing "goal" as created
`cli/src/daemon/codex-goal.ts:22-28`. Matches the brief literally, but `thread_goal_cleared` or a failed goal event would also report `created`. Also reads multi-MB rollouts fully into memory on every finalize.
Fix: restrict to known event types (`thread_goal_updated`, `thread_goal_created`) once observed; stream by line.

### 06c-4 (minor) Test for the ask/trigger path does not check the T3 route
`cli/src/daemon/delegations.test.ts`: the trigger-word and ask tests use only the local launch path. The T3 branch calls `guardPrompt` and passes `harness`/`goal` but is not tested.
Fix: add a T3 profile case asserting the prompt passed to `startT3Delegation`.

### 06c-5 (minor) Personal override is ignored
`fetchDelegationPreferences` uses `effectiveFeature(policy, 'inherit')`, so a user's personal `disable` never applies. This is the documented brief limitation (the daemon does not know the user); noted so it is tracked, not a defect against the brief.

Contract check: goal line, ask note and `Removed a feature keyword ...` warning match `runtime-text.md` §5 and §14. `goal: <state>` is printed after the two existing lines without the two-space indent used by `report:`; matches the brief. `--ephemeral` check: the report states the search result.

Verdict 06c: needs changes. Wiring and texts are right, but `goal: missing` is shown when no goal was requested (06c-1).

## 07b Plan import API

### 07b-1 (blocker) Lookups by `sourceRef` are tenant-wide, not project-scoped: imports can read and modify other projects' records
`apps/api/src/modules/delivery/delivery.plan-import.ts:144` (`retrieveRunBySourceRef(tenantId, runSourceRef)`), `:416` (`findDecisionBySourceRef(tenantId, ...)`), `:594` (`retrieveExecutionBySourceRef(tenantId, ...)`), `:570` (`executionReport.findFirst({ tenantId, sourceRef: report.path })`). Only the Plan lookup (`:49`) uses `projectId`.
The source refs are `plan-import:plan:<folder>`, `decision:<folder>/Dnn` and `report:<folder>/...`, with `<folder>` the directory base name. Two projects in one tenant that both import a folder called `agent-delegation` collide.
Scenario: project A imported `agent-delegation`. Project B imports its own `agent-delegation`. The Plan lookup finds nothing (different project), so a new Plan is created. But the Run lookup returns project A's Run, so project B's Briefs are written into A's Run (and `createBrief`/`updateBrief` run against it); the Decision lookup returns A's decisions, so B's edited decision text calls `updateDecision` on A's Decision and the supersede step edits A's records. A dry run against a project id the caller has no access to also leaks the existence of those records.
Fix: include the project in every lookup (add `projectId` to the Run, Decision and Execution queries, or put the Plan id into the source refs, for example `plan-import:<planId>`) and verify the project belongs to the organization before any lookup.

### 07b-2 (major) Dry-run predictions for already imported reports are wrong
`delivery.plan-import.ts:661, 704-711`. When the Execution exists and `input.dryRun` is true, the code skips the report lookup and pushes `{ kind: 'report', action: 'created' }` even if the report already exists. A dry run of an already imported folder predicts creations that will not happen, so the CLI summary of a dry run disagrees with the real run (test 5 only covers an empty database, with a count-only assertion `minimalFiles.length + 2`).
Fix: do the existing-report lookup regardless of `dryRun`; return `unchanged`.

### 07b-3 (major) Re-importing never updates Executions or Reports; a report that moves from partial to final is never imported, and edited report files are ignored
`delivery.plan-import.ts:600-607, 665-671`. An existing Execution is `unchanged` and an existing report is `unchanged` by `sourceRef` alone, with no body or status comparison and no conflict detection.
Scenario: first import with `status: running` creates a `partial` report; the worker finishes and the report file now says `complete` with a result. Re-import reports `unchanged`; 876 keeps `partial`/running forever.
Fix: compare the report body and status (new revision or `supersedes` through `createExecutionReport`, and `updateExecution` for status), reporting `conflict` when 876 edited it.

### 07b-4 (major) Plan creation is two non-atomic steps; a failure between them leaves a duplicate-on-retry Plan
`:65-76`. `plansService.create` succeeds, then `setPlanSourceRef` runs. If the second call fails (or the process dies), the Plan has no `sourceRef`, the error is thrown/returned, and the next import creates another Plan. `planCreateSchema` is a strict object without `sourceRef`, so the two steps are forced, but they can be one repository transaction or the `sourceRef` can be set in the same repository create (`plan.repository.ts` already accepts `sourceRef`).
Fix: pass `sourceRef` through the create path, or wrap both in a transaction.

### 07b-5 (major) Several write results are ignored (swallowed errors)
- `:394` `planService.createDependency` result is not checked: cycle, validation or immutability errors are dropped silently and the dependency never appears in `items`.
- `:543` `planService.updateDecision` for the supersede link: result ignored.
- `:647` `executionService.updateExecution` (terminal status): result ignored, so an imported Execution can stay `running` while the item says `created`.
- `:86-91` `plansService.retrieve` error ignored: on a read failure `existingBody` is `''`, so the body "differs" and the plan is overwritten with an update (without a conflict check when `lastImportedAt` is absent).
- `:194-199` `listPhases` and `:259-260` `listBriefs` errors ignored (`?? []`): a failed listing makes every phase/Brief look missing, producing creates that fail with duplicate errors or duplicates.
Fix: check `.error` on each and return it (or add to `problems`).

### 07b-6 (major) The imported Execution identity source from the brief is not recorded
Brief step 9 requires an identity source `report` (or `runtimeConfiguration: { importedFrom: 'report' }`). `:629-641` passes neither; the report states "Execution identity attribution uses `report` sourceRef mapping per step 9", which is not a field. Imported Executions are therefore indistinguishable from observed ones for attribution and the Phase 09 history views.
Fix: set the identity-source field (or the `runtimeConfiguration` marker) and mention it in the report.

### 07b-7 (minor) Direct `prisma` use and duplicated logic in the service
`:8, 430, 570, 662`. The service queries `prisma.decision` and `prisma.executionReport` directly, bypassing `delivery.repository`, and the "Decision number already taken" check at `:430-445` duplicates the check inside `repository.createDecision` (same message).
Fix: add repository functions and drop the duplicate check.

### 07b-8 (minor) Unsafe fallbacks and casts
`:633` `briefId: (brief as { id?: string }).id ?? ''` sends an empty briefId when the report's Brief is only in the parsed set. `:556-557` falls back to `parsed.briefs.find(...)` which has no `id`. Currently only reachable if brief creation is skipped, but it turns a logic error into an invalid request. `:253-267` types `allBriefsByKey` ids as `string | null` and `:395-396` passes `fromBrief.id` as a dependency endpoint (type-unsafe; tsc not run here).
Fix: stage the report when the Brief has no id.

### 07b-9 (minor) Brief updates compare body only and null out parents
`:317, 339-353`. An existing Brief whose size, parent, scope paths or forbidden paths changed but whose body did not is reported `unchanged`. When the body changed and the parent key is not found, `parentBriefId: null` is sent, removing an existing parent. A child whose `parentKey` does not exist is created with no parent and no problem entry.
Fix: compare all imported fields; add a `problems` entry for unknown parents; do not null an existing parent.

### 07b-10 (minor) `input.issue` is not verified to belong to the project
`:150-153`. When `issuesService.retrieve` fails, the raw `input.issue` string is used as the issue id (error swallowed). A valid Issue of another project passes unchecked.
Fix: return the retrieve error; require `issue.projectId === projectId`.

### 07b-11 (minor) Tests mock every collaborator; no integration test
`delivery.plan-import.test.ts` mocks all services, the repository and `prisma`. The brief said to prefer the delivery-db integration test for the end-to-end case; the report says `test:api:delivery-db` could not run. Nothing proves that stored bodies compare equal to file bodies (service normalization could make every re-import `updated`), that decision numbers line up, or that supersede links persist. Test 5 asserts a count only.
Fix: add an integration test once the db schema is migrated.

Verdict 07b: blocker. Tenant-wide `sourceRef` lookups (07b-1) allow cross-project modification; swallowed errors, non-updating re-import of reports and wrong dry-run predictions also need fixing.

## 07c CLI and MCP

### 07c-1 (major) The manifest is written even when the import had conflicts, which hides the conflicts on the next run
`cli/src/plans.ts:378-404`. After a run with conflicts (exit 3) the manifest gets a fresh `importedAt = now`. The next import passes that as `lastImportedAt`, so the 876-side edit that caused the conflict is now "older than the last import" and the file silently overwrites it.
Scenario: edit the Plan in 876, import (conflict, exit 3, manifest advanced), import again (update, 876 edit lost).
Fix: do not advance `importedAt` (or write the manifest) when any item is `conflict`; keep the previous `importedAt` and still record ids.

### 07c-2 (major) `problems` from the parser are never shown
`result.problems` is returned by the API (parser errors such as malformed front matter or unknown parents) but neither the CLI (`plans.ts:370-376`) nor the MCP handler (`plan-import-tools.ts:147`, text only) prints it; MCP includes it only in structured content. A folder with problems imports with a clean-looking summary.
Fix: print one line per problem (and count it in the exit code or a warning line), in CLI text and MCP text.

### 07c-3 (major) MCP imports use a fixed folder name `import`, so a second, different folder overwrites the first
`mcp/src/plan-import-tools.ts:136`. Every MCP import uses `plan:import` and `plan-import:plan:import`. Importing folder X and later folder Y into the same project finds X's Plan and Run, updates X's Plan body with Y's (no `lastImportedAt` is passed from MCP, so no conflict detection) and mixes Y's Briefs into X's Run. The brief says this is "acceptable", but the failure is silent data destruction of a different plan.
Fix: derive `folder` from a slug of plan.md's first heading (or add an optional `folder` parameter), or at least pass a conflict guard.

### 07c-4 (minor) Duplicated summary formatter and item schema
`formatPlanImportSummary` is copied verbatim in `cli/src/plans.ts:73` and `mcp/src/plan-import-tools.ts:59`; `planImportItemSchema` is redefined at `plan-import-tools.ts:41` although `@876/projects` already exports one (`sdk/src/types.ts`). The `Imported import:` line for MCP reads oddly.
Fix: move the formatter into the SDK and import the schema.

### 07c-5 (minor) Export picks the wrong Run and swallows errors
`plans.ts:487-532`. The Run filter accepts any Run of the Issue whose `sourceRef` starts with `plan-import:`, not only this Plan's, and `issueRef` falls back to `planId` (not an issue ref). `runs.list` errors are swallowed by `try/catch {}`, so an export can silently produce no Briefs. Only the first page of `briefs.list` and `planDecisions.list` is read.
Fix: match `r.planId === planId` or the exact `plan-import:plan:<folder>` ref, report list errors, and page through results.

### 07c-6 (minor) Export loses data and invents values
`formatDecisionFile` (`plans.ts:144-231`) does not write `supersedes`, so a round trip drops the supersede links. `decision.number ?? 1` invents `D01`, and a missing date falls back to today's date (`formatDateYYYYMMDD`). `briefs/${b.key}.md` uses the server key in a path without sanitizing separators.
Fix: write `supersedes` front matter, skip or fail on missing numbers, and reject keys containing `/` or `..`.

### 07c-7 (minor) Argument parsing and size cap
`--project --dry-run` takes `--dry-run` as the project; a missing value is silently `undefined`. The CLI cap is `500 * 1024` bytes while the API limit is 500000 characters, so a file of 500001-512000 bytes passes the CLI and then fails API validation with a generic schema error. `readFolder` also sends every `.json` file (for example `package.json`), consuming the 500-file cap.
Fix: validate flag values; use 500000; restrict to `.md` plus `manifest.json`.

### 07c-8 (minor) MCP policy and annotations
`idempotentHint: false` contradicts the description ("Repeating an import ... never duplicates"). The tool uses `documentation.manage`, consistent with `plan_create`; the description says "Requires projects:write", which the handler enforces separately. No test covers the forbidden-scope path or the `issue`/`dryRun` pass-through.

Contract check: tool description and parameter texts match `guidance/tools.md`; summary lines match `runtime-text.md` §7; the CLI exit codes and help lines match the brief.

Verdict 07c: needs changes. Texts and commands match, but conflicts are hidden by the manifest update (07c-1), parser problems are dropped (07c-2) and MCP imports of different folders overwrite each other (07c-3).
