# Handoff records and progress keys report

## Summary

An orchestrator can create, list, read, re-key, revoke and close a handoff through the Projects API and the SDK. One handoff holds an ordered list of Briefs from one project, and one progress key for all of them. The key is shown once, when it is made; only its hash and its last four characters are stored.

## Changes

- **Tables:** `projects_work_handoffs` and `projects_work_handoff_items`, with tenant keys on every relation, checks on each status, and a partial unique index that keeps a Brief in at most one open handoff.
- **Routes:** `POST` and `GET /delivery/work-handoffs`, `GET /delivery/work-handoffs/:handoffId`, and `POST` for `/key`, `/key/revoke` and `/close`, all behind the `delivery` module and the caller's project access.
- **Keys:** `pjho_` keys from random bytes, stored as SHA-256. A replaced key stops working at once. Revoking leaves the handoff open.
- **Closing:** every unfinished item is released, its session ends as cancelled, its claims are released, and the Issue's status stays as it is.
- **SDK:** schemas in `work-handoffs.ts` and the `delivery.workHandoffs` resource.
- **Activity:** creating a handoff writes a `work-handoff.created` event, with a label in the web app's timeline.

## Changed files

- `.changeset/cloud-agent-handoff-records.md`
- `apps/api/prisma/migrations/20261223000000_work_handoffs/migration.sql`
- `apps/api/prisma/schema/delivery.prisma`
- `apps/api/prisma/schema/issue.prisma`
- `apps/api/prisma/schema/plans.prisma`
- `apps/api/prisma/schema/project.prisma`
- `apps/api/prisma/schema/tenant.prisma`
- `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts`
- `apps/api/src/http/errors.ts`
- `apps/api/src/http/routes.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.ts`
- `apps/api/src/modules/work-handoffs/__tests__/fixture.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.integration.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.routes.test.ts`
- `apps/api/src/modules/work-handoffs/__tests__/work-handoffs.serializers.test.ts`
- `apps/api/src/modules/work-handoffs/index.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.controller.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.key.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.repository.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.routes.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.schemas.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.serializers.ts`
- `apps/api/src/modules/work-handoffs/work-handoffs.service.ts`
- `apps/api/src/platform/ids.ts`
- `apps/api/vitest.delivery-db.config.ts`
- `plans/cloud-agent-handoffs/reports/01-handoff-records-and-progress-keys.md`
- `plans/cloud-agent-handoffs/runbook.md`
- `sdk/src/contracts.ts`
- `sdk/src/delivery-provenance-types.ts`
- `sdk/src/index.ts`
- `sdk/src/resources/delivery.ts`
- `sdk/src/resources/work-handoffs.ts`
- `sdk/src/work-handoffs.test.ts`
- `sdk/src/work-handoffs.ts`
- `src/features/delivery/components/activity-timeline.tsx`
- `src/features/delivery/lib/event-display.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm check:database` | Passed. 200 known violations in the baseline, none added |
| `pnpm --filter @876/projects exec vitest run src/work-handoffs.test.ts src/resources` | 481 passed in 83 files |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm --filter @876/projects-api exec vitest run src/modules/work-handoffs` | 14 passed in 2 files. The 32 database tests are skipped by this command and run by the next one |
| `vitest run --config vitest.delivery-db.config.ts src/modules/work-handoffs` in `apps/api`, against a local PostgreSQL 16 | 32 passed in 1 file, including the test of simultaneous creates |
| `pnpm --filter @876/projects-api typecheck` | No errors |
| `tsc --noEmit` for the web app | No errors |
| ESLint on the changed API, SDK and web files | No errors |
| `vitest run --config vitest.knowledge-db.config.ts src/http/__tests__/project-access-matrix.integration.test.ts` | 3 passed, 2 failed. Both failures are older; see Known limitations |

The migration was applied to an empty local database together with every earlier one, and Prisma then reported no difference from the schema for these tables.

## Deviations

- Links between a phase and its Issues have no position. The first by the time the link was made is used, and the Issue number breaks a tie. Deleted Issues are skipped.
- A Brief named twice in one request is refused with the ordinary invalid request error, which is 400 in this API.
- An event needs a Run and an Issue. A phase Brief can have neither before it starts, so the handoff's id stands in, as it already does when a delegation token is revoked.
- A closed handoff's key can still be revoked, because a finished handoff's key keeps working for 24 hours.
- A delegated worker is refused for reads as well as writes.
- `createdByExecutionId` must be a session in the same organization; otherwise the request is refused.
- The list returns open handoffs unless asked, 50 at a time and at most 100.
- The web timeline's label is outside the Brief's scope, but the app does not compile without one for each event type.
- `AGENTS.md` names another repository as the source of truth and calls this one retired. The work is here because the request names this repository.

## Known limitations

- The access matrix has two older failures. It lists 73 mounted read routes that no case covers, none of them from this work. It also expects 404 from `GET /milestone-promotions/origin/:projectId` for a private project, which answers 200 with an empty receipt. That answer holds nothing about the project.
- Nothing accepts the key yet. The next phase adds the routes that do.

## Follow-up actions

- Bring the access matrix up to date with the 73 routes and the milestone promotions read.
