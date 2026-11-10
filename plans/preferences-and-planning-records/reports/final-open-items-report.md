---
brief: final-open-items
status: partial
result: Parts A (except plan import DB test and 17i), B, C and D (except SDK refresh) done; E not done.
worker:
  harness: claude-code
  account: default
  model: claude-sonnet-5-5
  effort: low
started: 2026-11-10T10:20:00Z
ended: 2026-11-10T11:05:00Z
attempt: 1
---

# Final open items report

## Outcome

Part A schema cuts, tests and the web label change are done. Part B is covered by the SDK parser test with exact counts. Part C produced the install check and docs. Part D is pinned and the hosted slot added, but the SDK vendor refresh was not run. Part E was not done. Nothing was committed.

## Part A: schema-bound review defects (done, with gaps)

- 17k: `ExecutionReview.escaped` added; `recordEscapedDefect` sets it; `effectiveReview` filters on it. The unique-violation race re-read already existed and was kept. `ESCAPED_SOURCE_PREFIX` is now private to `reviews.escaped.ts` (idempotency key only).
- 17j: `ReviewFinding.machineKey` with unique `(review_id, machine_key)`; `listMachineKeys` does one lookup; the `machine-key:` evidence note is gone.
- 17g: `position` already existed. Added `label` to `reviewFindingSchema` and `serializeReviewFinding` (format `F01`, kept from the old web helper, not `F0`); removed `findingLabel` from the web. Added `updatedByUserId` / `updatedByExecutionId`, stored by `updateFinding`.
- 17i: no producer sends a head revision (`recordExecutionChangeBody` has no such field and the daemon sends none), so nothing changed.
- Migration `apps/api/prisma/migrations/20261110000000_review_defect_columns/migration.sql`; it backfills `escaped` from the `escaped:` source ref and does not backfill `machine_key` from old evidence notes.
- Integration tests added: `countOpenChildren` (in `delivery.managed-delegations.integration.test.ts`) and the usage index test (in `delivery.usage-migration.integration.test.ts`). Both passed on `delivery_test`. Plan import round trip: not done.
- Files: `apps/api/prisma/schema/review.prisma`, `apps/api/src/modules/reviews/*` (escaped, machine, quality, repository, service and their tests), `sdk/src/types/reviews.ts`, SDK fixtures `sdk/src/resources/reviews.test.ts`, `sdk/src/types/reviews.test.ts`, `src/features/reviews/*` (labels, fixtures, tests), `mcp/src/review-tools.test.ts`.

## Part B: agent-delegation import check (done via parser)

No API was reachable. `sdk/src/planning-folder.test.ts` now asserts: 12 phase briefs, 20 child briefs, 18 decisions, 21 reports, 15 attachments, and the single `chunks/README.md` problem. Staging counts and second-run idempotence: not run (need the API).

## Part C: docs and install check (done)

Install check (done by comparing code spans and fenced blocks of each guidance file with `apps/api/src`, `sdk/src`, `mcp/src`, `cli/src`, `src`; whitespace-normalised, so line-break differences are not detected). Mismatches found:

- `guidance/errors.md`: `projects/feature-not-allowed` and `projects/usage-tracking-disabled` messages are not in `apps/api/src/http/errors.ts` (codes absent).
- `guidance/reviews.md` "Correction standard" (seven headings) is not installed anywhere; only the `correction_create` description line refers to it.
- Everything else I could match mechanically matched or was prose about installation, not agent text. Multi-line blocks installed as arrays of strings (for example the Correction block in `sdk/src/delivery-brief.ts`, Binding Decisions in `delivery.context-service.ts`) were confirmed by hand only for those named.

Docs: extended `docs/architecture/projects-preferences.md`, added a section to `docs/projects/domain-model.md` and to `docs/projects/mcp-agent-guide.md`. Wrote `reports/15-final-report.md`.

## Part D: monorepo (partial)

- Branch `feat/projects-model-guidance` already existed (local and remote); I switched to it. `docs/delivery/planning-folder-standard.md` untouched.
- `projects/pin.json`: community commit set to `ee651c1dc96a59fd47648d4f6f8f7ae3b230bf45` with a new description. SDK refresh not done: `scripts/import-projects-sdk.mjs` runs `pnpm pack`, which builds the SDK with `tsc`, forbidden on this host. `pin.json` `sdk` block and `vendor/projects-sdk` therefore still describe the old SDK; the drift check would fail until the refresh is run.
- Added `preferenceDefinitions: []` to `packages/projects-hosted/src/extensions/api.ts`.
- `pnpm --filter @876/projects-hosted test`: 147 files, 1446 tests passed. No hosted breakages.
- Temporary Community worktree used for the commit was removed. Nothing committed.

## Part E: 876 storage copy

Not done: the shared rules forbid using the 876 Projects MCP in this run, and the volume (Plan, 18 phases, 20 Decisions, Run, one Brief per file) was out of scope for this pass. The runbook section 7 table is not filled.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api generate` | client generated | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/reviews src/modules/delivery` | pass after fixes (one earlier run showed 3 transient failures that did not repeat; reviews re-run: 85 passed) | observed |
| `pnpm --filter @876/projects exec vitest run` | 1785 passed | observed |
| `pnpm exec vitest run src/features/reviews` (root) | 10 passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/review-tools.test.ts` | 10 passed | observed |
| MCP `tsc --noEmit` | no errors | observed |
| Delivery-db: managed-delegations and usage-migration integration tests on `delivery_test` | new tests pass; 3 existing tests (continuation, cross-Run, list) fail with `projects/delegation-limit-reached` (project limit of 3 workers, from the budget enforcement commit) | observed |
| `pnpm --filter @876/projects-hosted test` (monorepo) | 1446 passed | observed |
| eslint on changed files | 6 `no-explicit-any` errors in `reviews.escaped.test.ts` (existing code) | observed |
| Web, API and SDK `tsc` | not run | could not run here (host limits) |
| Plan import API run, codex goal child, incident replay, edition map test, CLI tests | not run | not run |

## Out-of-scope edits

- `delivery_test` database: applied the missing migrations from `20261109150000` onward to it (some statements reported "already exists") so the integration tests could run. Loopback test container only.

## Not done

- Plan import round trip DB test.
- SDK vendor refresh and drift check in the monorepo.
- Part E.
- Guidance for the two missing error codes and the Correction standard (orchestrator decides).
- Fix the three failing managed-delegation integration tests (raise the project limit in the test setup or the preference).

## Notes for the orchestrator

- The API `label` stays `F01` style to keep the UI unchanged.
- Machine-scan evidence no longer contains the key note; old rows keep it and are not deduped against the new column.

## Orchestrator review

Accepted (attempt 1) with notes. Re-run: API reviews+delivery 870 passed; SDK 1786; MCP 742; web reviews 10. Migration `20261110000000_review_defect_columns` is additive and backfills `escaped` from the old prefix. Left open: three managed-delegation integration tests start more than the default 3 concurrent children (fixtures predate the Phase 06 limit; set the preference in the fixture); plan-import round-trip DB test; `projects/feature-not-allowed` and `projects/usage-tracking-disabled` have no code path that raises them, so they are not installed; 876 storage copy (Part E) not done; monorepo SDK refresh pending.
