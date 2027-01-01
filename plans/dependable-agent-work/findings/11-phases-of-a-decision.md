# Findings of Phase 11

Seen while working on Phases of a Decision. None was repaired unless the entry says so.

## Reference to a record of another Project

- `apps/api/src/modules/delivery/delivery.repository.ts:2602` (`targetExists`) checks only the tenant for `plan`, `brief`, `issue` and `goal` targets.
- **Wrong:** a person with write access to a Decision of Project A can link it to a Brief of Project B. `findOpenDecisionBlockersForBrief` reads that reference, so an open question of A can hold back a worker of B.
- **Wanted:** the target belongs to the Project of the Decision, as for a `decision` target.
- **Read, not run.** Sure about the missing check in the service; I did not try the route's guards with two Projects.
- Phase 11 added this check for `phase` targets only, because its new list would have shown such a Decision in the other Project. Rows written before can still hold back a phase of another Project.

## Front matter that does not parse is dropped without a word

- `sdk/src/planning-folder.ts:145` (`parseFrontMatter`, the empty `catch`).
- **Wrong:** one YAML mistake in a Decision file loses `status`, `phases` and `supersedes`, and the import says nothing. The author sees a proposed Decision of the whole plan.
- **Wanted:** a problem with the path.
- **Read, not run.** Sure.

## An accepted status is not applied to a stored Decision

- `apps/api/src/modules/delivery/delivery.plan-import.ts`, step 8, the branch for an existing Decision.
- **Wrong:** a verified person imports a file that now says `accepted`, and the stored Decision stays proposed. Nothing reports it, because only title, text and consequences are compared.
- **Wanted:** the import applies it, or says that it does not.
- **Read, not run.** Sure for the code path.

## Two Decision files with one number

- `apps/api/src/modules/delivery/delivery.plan-import.ts:2174` (`decisionsByNumber`) and the `sourceRef` built from the number.
- **Wrong:** `D05-a.md` and `D05-b.md` share one source reference, so the second is matched to the record of the first on the next import, and `supersedes` and phases follow whichever came last. The import reports no duplicate.
- **Wanted:** a problem for the second file, as for two Briefs of one phase.
- **Read, not run.** Fairly sure.

## One query for each row

- `apps/api/src/modules/delivery/delivery.work-context-service.ts:254` reads the latest note once for each phase, and `delivery.decision-references.ts:460` (`listForTarget`) reads each Decision on its own.
- **Wrong:** the phases page and the reference list get slower with each phase or reference.
- **Wanted:** one read for all.
- **Read, not run.** Sure.

## The API typecheck does not fit Node's default heap

- `apps/api/package.json`, script `typecheck`.
- **Wrong:** `pnpm --filter @876/projects-api typecheck` ended with `JavaScript heap out of memory` at about 4 GB on powerhouse. It passed with `NODE_OPTIONS=--max-old-space-size=8192`.
- **Wanted:** the script sets the heap, as the one of `sdk` does.
- **Ran** with my change in the tree. **Not confirmed** for the code before it.

## Tests that fail on the branch

- `apps/api/src/modules/agent-sessions/__tests__/live-records.integration.test.ts` "answers level 1 of the example within its size" (6007 bytes, limit 6000), `session-tree.integration.test.ts` "never keeps a revision when time alone changed the answer", `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.settlement.integration.test.ts` "keeps a finished item finished when the agent reports late" (two rows instead of one).
- `sdk/src/shared/core/modules.test.ts:58`: `delivery-library` is a commercial module missing from one of the two lists. `sdk/src/shared/core/access/fuzz.advanced.test.ts` has three suites without a test.
- **Wrong:** `pnpm test:api:delivery-db` and `pnpm test:shared` fail before any change, so a new failure is easy to miss.
- **Wanted:** both suites pass.
- **Ran** on a copy of the unchanged code of this branch. Sure.

## One slow report test

- `apps/api/src/modules/delivery/__tests__/delivery.reports.integration.test.ts`, "backfills reports idempotently".
- **Wrong:** it ran past its 30 seconds once on a busy machine and passed on the next run.
- **Ran.** Not confirmed that load was the cause; timing it on an idle machine would settle it.
