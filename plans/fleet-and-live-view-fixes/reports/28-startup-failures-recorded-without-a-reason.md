# Startup failures recorded without a reason

## Summary

Continued the draft branch. Startup failures supply a classified reason and sanitized detail, including when a launcher sends no reason. Runtime termination updates the Execution and its timeline in the same transaction. Expired unaccepted remote delegate commands are reconciled on session reads, independently of the dispatching CLI, with the machine and command wait duration. Recipe preflight and Rex startup errors are recorded by their normal launch paths.

## Changed files

- `apps/api/src/modules/delivery/delivery.runtime-service.ts` normalizes startup reasons and removes the redundant queued-execution status write.
- `apps/api/src/modules/delivery/delivery.repository.ts` persists termination evidence and reconciles unaccepted expired commands.
- `apps/api/src/modules/delivery/index.ts`, `apps/api/src/modules/agent-sessions/agent-session.service.ts`, and `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` connect reconciliation and reason classification to session reads.
- `apps/api/src/modules/delivery/__tests__/delivery.runtime-service.test.ts`, `delivery.runtime-repository.test.ts`, and `apps/api/src/modules/agent-sessions/agent-session.service.test.ts` cover normalized reasons, the event transaction, repeated updates and command expiration races.
- `cli/src/cli.ts`, `cli/src/daemon/rex-recipe-launcher.ts`, `cli/src/daemon/delegate-recipe.test.ts`, and `cli/src/daemon/rex-recipe-launcher.test.ts` record and test recipe preparation and startup failures.
- `sdk/src/types/agent-sessions.ts`, `sdk/src/types/agent-sessions.test.ts`, and `sdk/src/agent-daemon/format.test.ts` recognize the two startup reasons and cover their presentation.
- The draft commit already includes `cli/src/daemon/command-delivery.ts`, its tests, and `sdk/src/agent-end-reason.ts`.

## Verification

| Check | Result |
| --- | --- |
| `pnpm generate` | Passed; Prisma client generated after the initial API test import failures. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/command-delivery.test.ts src/daemon/launch-confirmation.test.ts src/daemon/delegate-recipe.test.ts src/daemon/rex-recipe-launcher.test.ts` | Passed, 30 tests. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/command-delivery.test.ts src/daemon/delegate-cli.test.ts src/daemon/launch-confirmation.test.ts` | Failed, 40 of 56 tests. The older delegate CLI tests expect the direct daemon launch route, while the branch's normal `delegate` dispatches through the recipe path. The current recipe suite passes. |
| `pnpm --filter @876/projects exec vitest run src/types/agent-sessions.test.ts src/agent-daemon/format.test.ts` | Initial pass, 17 tests; rerun required for added coverage. |
| `pnpm --filter @876/projects typecheck` | Initial pass; rerun required for new SDK changes. |
| `pnpm --filter @876/agent-runtime typecheck` | Initial pass; rerun for recipe changes pending. |
| `pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.runtime-service.test.ts src/modules/delivery/__tests__/delivery.runtime-repository.test.ts src/modules/delivery/__tests__/delivery.ended-runtime.test.ts src/modules/agent-sessions/agent-session.service.test.ts` | Passed, 186 tests, after generating the Prisma client. |
| `pnpm --filter @876/projects-api typecheck` | Pending; tool runtime restarted before prior result was returned. |
| `pnpm check:architecture` | Passed after the API reconciliation changes. |
| `git diff --check` | Passed. |

## Known limitations

No production deployment or historical data migration was attempted. The command deadline is the persisted command expiration, and server reconciliation follows the existing session-read interval. The legacy delegate CLI suite requires separate reconciliation with the recipe launch route. The 876 context returned the correct execution and Brief, but access to the project and run was denied by delegated authority policy.
