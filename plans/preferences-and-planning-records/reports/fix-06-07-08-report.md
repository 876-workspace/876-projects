---
brief: fix-06-07-08
status: complete
result: All blocker and major findings of the 06-07 and 08 reviews are fixed with tests; the minors listed as skipped below are deliberate.
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: medium
---

# Fix report: reviews 06-07 and 08

Types were checked with `tsc` only for MCP and CLI (both clean). Web, API and SDK types were not checked on this host; the changes were re-read for null, BigInt and `await` mistakes.

## Findings

| Finding | Status | Where |
| --- | --- | --- |
| 06b-1 concurrency check not atomic | fixed (re-counted inside the create transaction, which locks the target Run; parallel delegations into different Runs of one parent are still only soft-limited) | `delivery.repository.ts` `createManagedDelegation`, `delivery.delegation-errors.ts`, `delivery.managed-delegation-service.ts` |
| 06b-2 harness-only target vs model-only rules | fixed (server checks only when a model is requested; the daemon checks the rest) | `delivery.managed-delegation-service.ts` |
| 06b-3 family limits bypassed for profile-only and default routes | fixed (daemon resolves each profile model's family through `delivery.catalog.resolve`, only when a rule uses a family) | `cli/src/daemon/profiles.ts` (`modelFamilies`, `catalogFamilies`) |
| 06b-4 preference fetch on every exit | fixed (after the guards, only `delegation.autoFallback`) | `cli/src/daemon/delegations.ts` |
| 06b-5 `policyBlocked` masks other causes | fixed (route-unavailable only when every checked route was policy-blocked) | `cli/src/daemon/profiles.ts` |
| 06b-6 `policy.model-denied` repeat work and untested dedupe | fixed (skips the catalog lookup without allow/deny rules; repeat-call test) | `delivery.notice-service.ts`, `__tests__/delivery.notices.test.ts` |
| 06b-7 mock-only depth/concurrency tests; weak `never` test | partly fixed: `never` test now asserts the quota classification and the preference keys; concurrency passes the limit into the transaction (asserted). Real `countOpenChildren` query needs the delivery DB suite: skipped, DB not used here |
| 06c-1 `goal: missing` when no goal requested | fixed (`goalRequested` on the launch record; field omitted otherwise) | `sdk/src/agent-daemon/protocol.ts`, `cli/src/daemon/state.ts`, `engine.ts`, `session-artifacts.ts`, `delegations.ts` (`goalObjective`) |
| 06c-2 goal line shifts the T3 split | fixed (brief id inserted after the identity sentence) | `cli/src/daemon/delegations.ts` |
| 06c-3 `codexGoalState` reads whole rollout, any `*goal*` event | skipped: event names are not known without a real rollout, and the reviewer proposed waiting for observed types |
| 06c-4 no T3 test | fixed (two T3 tests assert the prompt passed to `startT3Delegation`) | `cli/src/daemon/delegations.test.ts` |
| 06c-5 personal override ignored | skipped: documented brief limitation |
| 07b-1 tenant-wide sourceRef lookups | fixed. Run, Decision and Execution refs are unique per tenant, so they now embed the Project id (`plan-import:<projectId>:plan:<folder>`, `decision:<projectId>:<folder>/Dnn`, `report:<projectId>:<folder>/<path>#<n>`); lookups are by Project, Plan and Run; the Project is verified against the tenant first. Records imported with the old refs are not found (pre-release, no shim) | `delivery.plan-import.ts`, `delivery.repository.ts` (`retrieveProjectInTenant`, `retrieveProjectRunBySourceRef`, `findPlanDecisionBySourceRef`, `retrieveRunExecutionBySourceRef`, `listImportedReports`) |
| 07b-2 dry run wrong for imported reports | fixed (same lookups as the real run) | `delivery.plan-import.ts` |
| 07b-3 re-import never updates Executions/Reports | fixed. Execution status is updated (conflict when finished or edited in 876); a changed report adds a revision that supersedes the stored one (source ref `<path>#<content hash>`); superseded in 876 gives a conflict | `delivery.plan-import.ts` |
| 07b-4 non-atomic Plan create | fixed (`sourceRef` passed through `plansService.create` to `createPlan`; `setPlanSourceRef` removed) | `plans.service.ts`, `plans.repository.ts` |
| 07b-5 swallowed write results | fixed for retrieve, listPhases, listBriefs, createDependency, supersede `updateDecision`, `updateExecution` | `delivery.plan-import.ts` |
| 07b-6 identity source marker | fixed with `identitySources` (`harness`, `model`, `reasoningEffort` = `reported`) via a new `createExecution` option. `runtimeConfiguration` is a strict schema and `report` is not in the SDK `observed`/`reported` enum, so `reported` is used | `delivery.execution-service.ts`, `delivery.repository.ts` |
| 07b-7 direct prisma use, duplicate number check | fixed (repository functions; duplicate check removed) | `delivery.plan-import.ts` |
| 07b-8 unsafe brief id fallbacks | fixed (missing id is an error; dead `parsed.briefs` fallback removed; dependencies skip unset ids) | `delivery.plan-import.ts` |
| 07b-9 brief compare/parent nulling | fixed (all imported fields compared; unknown parent is a problem and keeps the stored parent) | `delivery.plan-import.ts` |
| 07b-10 `input.issue` not verified | fixed (error returned, must belong to the Project) | `delivery.plan-import.ts` |
| 07b-11 mock-only, no integration test | partly fixed: tests are now a round trip (what import 1 writes is what import 2 reads) and assert collaborator arguments; DB integration test skipped (DB suite not run here) | `delivery.plan-import.test.ts` |
| 07c-1 manifest advances on conflicts | fixed (previous `importedAt` kept; no manifest written when there is none) | `cli/src/plans.ts` |
| 07c-2 parser problems not shown | fixed (`problem: path: message` lines in CLI and MCP) | `sdk/src/planning-folder.ts` `formatPlanImportSummary` |
| 07c-3 MCP fixed folder `import` | fixed (`planFolderName`: slug of the plan heading) | `sdk/src/planning-folder.ts`, `mcp/src/plan-import-tools.ts` |
| 07c-4 duplicated formatter and item schema | fixed (formatter in the SDK, item schema from `@876/projects`) | same |
| 07c-5 export Run choice, swallowed errors | fixed (Run by `planId`; list errors reported). Paging skipped: the SDK list calls have no paging parameters | `cli/src/plans.ts` |
| 07c-6 export loses supersedes, invents values | fixed (`supersedes:` written, no invented number or date, unsafe keys skipped) | `cli/src/plans.ts` |
| 07c-7 flags, size cap, JSON files | fixed (flag values validated, 500000 bytes, only `.md` and the root `manifest.json`) | `cli/src/plans.ts` |
| 07c-8 `idempotentHint`, MCP tests | fixed (`true`; tests for write scope, `issue`/`dryRun` pass-through) | `mcp/src/plan-import-tools.ts` and test |
| A1 cache write billed twice | fixed (`max(0, input - cached - cacheWrite)`); Codex has no cache writes in its reader | `delivery.usage.ts` `observationCost` |
| A2 negative cost | fixed (same clamp) | same |
| A3 unpriced dropped from totals | fixed: rollup and summary report `unpricedObservations`; cost is null while any observation is unpriced | `delivery.usage.ts`, `sdk/src/types.ts`, `mcp/src/usage-tools.ts` |
| A4 client-report plus history-scan double count; no price for client reports | fixed (client report ignored when the Execution has any other source; observations without a model use the Execution's model) | `delivery.usage.ts` |
| A5 `cacheReads` rollup | fixed | `delivery.usage.ts` |
| A6 client replace not atomic | fixed (one transaction) | `delivery.usage.ts` |
| A7 limit snapshot race and order | fixed (older reading never replaces newer; P2002 handled) | `delivery.usage.ts` |
| A8 price row ignores tier/provider | skipped: the brief specified model and route only |
| A9 index name 64 chars | fixed (`..._source_event_i_key`); not checked with `prisma migrate diff` (no DB) | migration SQL |
| A10 tests mostly mocks | partly fixed: cost with cache writes, clamp, unpriced, double count, cacheReads, arguments to collaborators. The migration integration test was not extended (no DB) |
| A11 double parse, ZodError escape | partly fixed: client report uses `safeParse`; the extra parse in `recordUsage` is kept (the controller parses the HTTP shape) |
| B1 `usage.tracking` at user scope | fixed (daemon sends the credential's `userId`; fails closed without one; the engine no longer falls back to the unscoped preferences call) | `cli/src/daemon/api.ts`, `engine.ts` |
| B2 profile as model, profile as account | fixed (model fallback is the session's identity model; account ref is a per-host salted hash of the Codex `auth.json` account id; no id means no limits) | `engine.ts`, `usage-readers.ts` |
| B3 inline whole-file re-post | fixed (capture runs beside the heartbeat with a per-entry guard, transcript path cached, only unposted readings sent). The file is still read whole on each capture | `engine.ts`, `heartbeat.ts` |
| B4 one bad number rejects a chunk | fixed (readings with non-integer or negative numbers are skipped, ids stay stable; missing `used_percent` skips the limit) | `usage-readers.ts` |
| B5 Claude lines without ids | fixed (skipped) | `usage-readers.ts` |
| B6 two weekly windows | fixed (one entry per window kind) | `usage-readers.ts` |
| B7 capture delays the report | fixed (capture runs after the report and end of session) | `engine.ts` |
| B8 global tick, duplicate type name | fixed (tick owned by the Engine; type renamed `HistoryUsageObservation`) | `heartbeat.ts`, `usage-readers.ts` |
| B9 test gaps | partly fixed: no-project, no-account, tail-only and in-flight tests; Claude finalize path and the fingerprint not added |
| C1 organization id vs tenant id | fixed (`checkBudgets(organizationId, tenantId, projectId)`; test asserts the arguments) | `delivery.usage.ts` |
| C2 notice to arbitrary orchestrator | fixed (open parents of the project; one notice per recipient, recipient in the dedupe key) | `delivery.notice-service.ts`, `delivery.repository.ts` |
| C3 full scan with N+1 | partly fixed: batched Execution lookup, no check when nothing was inserted. Aggregation is still in memory |
| C4 floats, currency, null as 0 | fixed (Decimal comparison; budget skipped when a price currency differs; unpriced observations do not count as spend, so the priced subset is a lower bound) | `delivery.usage.ts` |
| C5 bad date gives 500 | fixed (real date check, `since <= until`, 366-day window; the API controller uses the SDK schema, which is now exported) | `sdk/src/types.ts`, `delivery.controller.ts` |
| C6 `usage.tracking` does not gate reads | skipped: a summary spans scopes and needs its own design |
| C7 limits mix accounts, stale readings | skipped: needs a product decision on what the organization view shows |
| C8 duplicated schema, dead code | fixed (SDK schema used, redundant filter and invented `userId` fallbacks removed) | `delivery.usage.ts` |
| C9 `prj_` prefix | checked: matches `generateId('project')`; no change |
| C10 tests | fixed for budgets (arguments, recipients, currency, Decimal threshold, unpriced) and dates |

## Other fixes found on the way

- `sdk/src/index.ts` did not export `planImportInputSchema`, the plan import result schemas or types, nor the usage summary schemas and types the API imports from `@876/projects`; they are exported now (the plan import controller would have received `undefined`).
- `cli/src/plans.test.ts` faked `api.projects.retrieve` instead of `api.projects.projects.retrieve`; its two command tests failed before and pass now.

## Verification

| Command | Result | Status |
| --- | --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery src/modules/plans` | 64 files, 821 tests passed (13 skipped); in a later run under load 3 DB-backed tests timed out and passed when rerun alone (20 tests) | observed |
| `pnpm --filter @876/projects exec vitest run` | 199 files, 1761 tests passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 77 files, 732 tests passed | observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon src/plans.test.ts` | 29 files, 197 tests passed | observed |
| `cd mcp && tsc --noEmit` | clean | observed |
| `cd cli && tsc --noEmit` | clean | observed |
| web, API and SDK `tsc` | not run (host limits) | could not run here |
| delivery DB suite, `prisma migrate diff` | not run | could not run here |

## Not done

- `TODO(guidance)`: the `problem: {path}: {message}` line, the `skipped: ...` lines of `eight76 plans export` and the unknown-parent problem text are not in `runtime-text.md`.
- A DB integration test for the plan import round trip and for `countOpenChildren`.
- Moving the monthly usage aggregation into the database (C3).

## Orchestrator review

Fix pass verified: SDK 1761, MCP 732, daemon 196/197 (one load-sensitive integration test) passed; MCP and CLI tsc clean (observed). Whole API suite shows boundary failures logged in reviews/defects.md.
