# Goal hierarchy implementation report

## Outcome

Goals in the same project can share a top-level parent, and the parent’s progress includes Issues on the parent and all its direct children.

## Work performed

Implemented PROJ-98 through the Goal API, SDK, MCP, and browser. The Goal page links to each child and shows its status and progress. Goal edit can assign, change, or clear a parent.

## Changes

- `apps/api/prisma/schema/work-structure.prisma` and `apps/api/prisma/migrations/20261122120000_goal_hierarchy/migration.sql` add the nullable parent column, self-relation, and tenant/parent index.
- Under `apps/api/src/modules/work-structure/`, `work-structure.schemas.ts`, `work-structure.serializers.ts`, `work-structure.service.ts`, `work-structure.repository.ts`, `goal-details.schemas.ts`, `goal-details.repository.ts`, and `goal-details.service.ts` accept and return the parent, validate hierarchy writes, and calculate progress. `apps/api/src/http/errors.ts` registers the invalid-parent error.
- Under `apps/api/src/modules/work-structure/__tests__/`, `work-structure.routes.test.ts` covers valid and invalid parent choices, clearing a parent, and the weighted rollup including an empty child. `work-structure.serializers.test.ts`, `work-structure.service.test.ts`, and `work-structure.test.ts` update the affected fixtures and expectations.
- Under `apps/api/src/modules/portal/__tests__/`, `portal-serializers.test.ts` and `portal-serializers-extended.test.ts` exercise client-safe Goal serialization with an internal parent.
- Under `sdk/src/`, `types.ts` and `goal-details.ts` expose the parent and summary contracts. `resources/goals.test.ts` covers request and response handling.
- Under `mcp/src/`, `goal-tools.ts` accepts parents and explicit null values, and `format.ts` renders the parent on Goal reads. `goal-tools.test.ts`, `handlers.test.ts`, and `handlers.test-fixtures.ts` cover the resulting input and output.
- `src/features/projects/goal-detail.tsx` supplies the child list used by `src/app/(app)/goals/[goalId]/_components/goal-detail.tsx`. The latter displays the rollup while keeping the Issues section count scoped to the current Goal. `src/app/(app)/goals/[goalId]/_components/goal-detail.test.tsx` covers those displays and child links.
- `src/features/projects/components/edit-goal-data.tsx` loads same-project parent candidates, and `goal-form.tsx` adds the edit picker in both form modes. `goal-layout-form.test.tsx` covers clearing a parent in both modes. The browser adapters in `src/app/api/goals/route.ts` and `src/app/api/goals/[goalId]/route.ts`, with their respective `route.test.ts` files, forward the hierarchy field and accept the summary already sent by the form.
- Updated required Goal fields in the existing fixtures in `src/features/projects/goal-list.test.tsx`, `issue-detail-foundation.test.tsx`, and `components/{event-form,issue-form-edit,task-list-form,work-breakdown}.test.tsx`.

## How it works now

Parent assignment checks the live parent in the same tenant and project. It rejects self-parenting, choosing a parent that already has a parent, and assigning a parent to a Goal that has live children. Project-scoped transaction locks serialize concurrent hierarchy changes. Soft-deleting a parent clears the parent reference on its active children in the same transaction.

Goal summaries include `parentGoalId` and `childGoals`. Each child entry includes `id`, `key`, `name`, `status`, and `progress`, with total and completed Issue counts and a percentage. The aggregate uses Issue counts and the existing completed workflow category. A single query scopes both Goals and Issues to the tenant and excludes deleted records.

## Verification

| Command | Evidence | Result |
| --- | --- | --- |
| `pnpm --filter @876/projects-api generate` | Observed | Passed. Generated the local Prisma client. |
| `PROJECTS_DATABASE_URL=postgresql://placeholder/placeholder pnpm --filter @876/projects-api exec prisma validate` | Observed | Passed. Prisma emitted a warning for the existing composite Issue release relation that uses `SetNull` with required fields. |
| `pnpm --filter @876/projects-api test src/modules/work-structure --maxWorkers=1` | Observed | 329 passed across 22 files. The suite ran with loopback access for the local HTTP tests. |
| `pnpm --filter @876/projects-api test src/modules/portal/__tests__/portal-serializers.test.ts src/modules/portal/__tests__/portal-serializers-extended.test.ts --maxWorkers=1` | Observed | 14 passed across two files. |
| `pnpm --filter @876/projects test src/resources/goals.test.ts --maxWorkers=1` | Observed | 5 passed. |
| `pnpm --filter @876/projects-mcp test src/goal-tools.test.ts src/goal-members.test.ts src/handlers.test.ts src/server.test.ts --maxWorkers=1` | Observed | 55 passed across four files. |
| `pnpm test:web` scoped to Goal detail, form, browser routes, and updated Goal consumer fixtures with `--maxWorkers=1` | Observed | 61 passed across 11 files. |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api typecheck` | Observed | Failed with 252 TypeScript diagnostics outside the Goal hierarchy changes. |
| `git diff --check` and AI catalog diff hash comparison | Observed | Passed. The AI catalog diff matches the original. |

## Not done

- The API typecheck produced errors in unrelated modules, including delivery, reviews, agent capture, and coordination. The default Node heap also ran out of memory on the first attempt.
- The migration file is ready for a separate rollout. Verification used the Prisma schema validator and scoped tests with mocked persistence.
