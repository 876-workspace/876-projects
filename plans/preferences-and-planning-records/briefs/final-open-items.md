---
phase: final
size: large
target: Claude Code subagent, sonnet, effort low
---

# Final open items

Read `plans/preferences-and-planning-records/briefs/00-shared-rules.md` first and follow it. Community tree `/root/projects/876-projects`, branch `feature/preferences-and-planning-records` (PR #115). Do not commit, push, merge or deploy, in either repository. Work through the parts in order. If a part cannot be done on this host, record why in the report and go on to the next part.

## Part A: schema-bound review defects (Community)

These come from `plans/preferences-and-planning-records/reviews/defects.md`. Pre-release: make clean schema cuts, with no compatibility shims. Add one Prisma migration for all of them, following the existing migration folder conventions in `apps/api/prisma`.

1. **17k escaped reviews.** Add a column `ExecutionReview.escaped Boolean @default(false)`. `recordEscapedDefect` (`apps/api/src/modules/reviews/reviews.escaped.ts`) sets it. The effective-verdict logic (`reviews.quality.ts`, `effectiveReview`) filters on `escaped` instead of the `escaped:` `sourceRef` prefix. Handle a unique-violation race on insert by re-reading the existing row.
2. **17j machine dedupe.** Add a column `ReviewFinding.machineKey String?` with a unique index on `(reviewId, machineKey)`. Machine scan dedupe uses that column, not the `machine-key:` note in evidence.
3. **17g finding labels and actor.** Add `ReviewFinding.position Int`, assigned in creation order per review, and return a `label` (`F{position}`) from the API. Remove the client-side label derivation in the web review UI. `updateFinding` stores `updatedByUserId` / `updatedByExecutionId` from the actor.
4. **17i head revision.** Where Execution change records are written (find the writer of `RepositoryChange` with `executionId`, Phase 09), record `headRevision` when the daemon or report provides one. If no producer has it, write that in the report and change nothing.
5. **DB integration tests.** Add the tests listed in defects.md (plan import round trip, `countOpenChildren`, usage migration index) next to the existing `*.integration.test.ts` files. Run them against the scratch DB in the test container if one is available (see the shared rules on host limits). Otherwise mark them "could not run here".

Tests: unit tests for 1–3 beside the existing ones. Run `pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery` and `pnpm --filter @876/projects exec vitest run`.

## Part B: `plans/agent-delegation` import check (Community)

This is the release check in plan §6.5. Copy `plans/agent-delegation` to a scratch directory. If a local API and DB are reachable, run `eight76 plans import <copy>` into a scratch project twice. Record the counts (Plan, phases, briefs, child briefs, 18 decisions, reports and how many were staged) and confirm the second run reports nothing created or updated. If no API is reachable, run the SDK parser instead (`sdk/src/planning-folder.ts`) through a small vitest test over a fixture copy, assert the same counts, and keep that test.

## Part C: Phase 15 docs and install check (Community)

1. **Install check.** For every text in `plans/preferences-and-planning-records/guidance/`, find where it is installed (seed, tool description, error message, runtime line) and check that it is character-for-character equal. List every mismatch in the report with the file and line. Do **not** rewrite any guidance or installed agent text yourself; the orchestrator decides.
2. **Docs.** Update or create `docs/architecture/projects-preferences.md`; it may already exist from an earlier pass, so extend it. Add the new entities (preference revisions, Decision revisions and references, Brief size and parents, UsageObservation, AgentLimitSnapshot, Execution Reviews and Findings) to `docs/projects/domain-model.md`. Add the new tools (`preferences_resolve`, `plan_import`, `usage_summary`, `decision_*`, `execution_review_submit`, `review_*`, `finding_update`, `correction_create`) to `docs/projects/mcp-agent-guide.md`. Describe only what the code does.
3. **Final report.** Write `plans/preferences-and-planning-records/reports/15-final-report.md`: what each phase delivered, the release gate (plan §13) with each item observed or not run, the open items left, and a short Cloud follow-up spec (hosted profiles, entitlement locks, usage dashboards, onboarding questions).

## Part D: monorepo pin and hosted 16c half (`/root/projects/876`)

That tree is on `main` with an untracked `docs/delivery/planning-folder-standard.md`. Leave that file alone.

1. Create the branch `feat/projects-model-guidance` from `origin/main`, or switch to it if it exists, and say which.
2. Bump the Community pin to `origin/feature/preferences-and-planning-records` HEAD exactly as `plans/preferences-and-planning-records/briefs/13a-cloud-pin-and-sdk.md` describes, and refresh the SDK the same way.
3. Apply the monorepo half of `briefs/16c-extension-preference-definitions.md` (step 4): add `preferenceDefinitions: []` to `packages/projects-hosted/src/extensions/api.ts`.
4. Run `pnpm --filter @876/projects-hosted test`. Fix hosted breakages caused by the pin only, and list them.

## Part E: storage copy in 876 Projects

This is plan §18.4 and runbook §7. If the 876 Projects MCP tools are available to you, create:
- a Goal "Preferences and planning records"
- one Issue for the run
- a Plan whose body is `plan.md`
- PlanPhases 00–17
- Decisions D01–D20 (plan-scoped, provenance imported)
- a Run titled "Preferences and planning records"
- one Brief per file in `briefs/`, with the body set to the file

Record every id in the runbook §7 table. If the tools are unavailable, write "not done: 876 MCP unavailable" in the report.

## Report

Write `plans/preferences-and-planning-records/reports/final-open-items-report.md` using the implementation template, with front matter `worker: { harness: claude-code, model: claude-sonnet-5-5, effort: low }`. Give one section per part (A–E) with its status and files, then a verification table (command, result, observed / not run / could not run here).
