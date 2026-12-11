# Plan and worker failure handling report

## Plan supersession (PROJ-762)

- `apps/api/src/modules/plans/lineage.service.ts`: the returned lineage now carries tenant, project, target, reason and provenance, so the schema parse no longer sees undefined values.
- New `lineage.service.test.ts` runs `supersede` with the PROJ-762 input and asserts the successor links to the predecessor.

## Plan hand-over after a planning-only Run (PROJ-761)

- `delivery.plan-import.ts`, `delivery.repository.ts`: a completed Run that delivered nothing (no done phase Issue, merged PR or final non-planning report) releases its Plan to the next Run on the same Issue; a delivering Run still gives `plan/completed`.
- Tests 17b (hand-over) and 17c (delivered Run still refuses) in `delivery.plan-import.test.ts`.

## Recovery report cause (PROJ-764)

- New `sdk/src/agent-daemon/failure-cause.ts`: known patterns (billing, root, quota, auth) give a plain cause; otherwise the last non-empty line. Last stderr lines capped at 5 lines and 500 characters.
- `cli/src/daemon/recovery-report.ts`: Cause line, "Last error lines" section (redacted), billing next action says to fix the account and not re-delegate; auth next action says fix the account first.
- `sdk/src/agent-daemon/format.ts`: `eight76 children` shows the cause ("fix account: ..." or "fix environment: <cause>") instead of "unknown".
- Tests: `failure-cause.test.ts`, `format.test.ts`, `recovery-report.test.ts`; `root-sandbox.test.ts` updated for the new root title.

## Refused accounts stay routable (PROJ-763)

- `classify.ts`: a non-zero exit with "payment is past due" ends as an `auth` refusal with the cause as detail, so the existing route-health suspension (reason `auth`) records it.
- New `account-refusal.ts`: reads a refusal from route health and clears it with a later healthy record.
- `delegations.ts`: candidates on a refused account are dropped; if all are refused, the launch fails with "Account X is refused: <cause>"; a worker that ends normally clears the refusal.
- `usage-snapshot.ts`: a successful quota read clears the refusal; the snapshot shows "refused: <cause>" instead of "needs verification".
- `sdk/src/machines.ts` (`quotaCheckIn`, now taking suspended routes; callers in cli and fleet-digest updated) and `src/features/fleet/fleet-model.ts` show "refused: <cause>".
- Tests: `account-refusal.test.ts` (classify, mark, refuse message, clear) and a `machines.test.ts` case.

## Verification

- sdk agent-daemon, cli daemon (all), api plan-import and lineage tests pass; sdk and cli typecheck clean; api typecheck ran out of memory at 3 GB and was not completed.
- Pre-existing failures, unrelated: 3 tests in `sdk/src/machines.test.ts` (account label expectations) fail without these changes too.

## Not done

- No end-to-end test of `startDelegation` refusing a refused account (helpers and message are tested; the wiring is not).
- `sdk/src/metrics/registry/fleet.ts` and `usage-ledger.ts` were not changed.
