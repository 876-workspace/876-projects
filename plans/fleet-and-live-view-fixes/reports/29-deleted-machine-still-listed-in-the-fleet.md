# Machine retirement

## Summary

Implemented a persistent retirement action for fleet machines. The service hides retired machines in fleet status, board, account install lists, and admission. Machine records and execution bindings remain available as history.

## Changes

- Add a nullable retirement timestamp and migration.
- Add `eight76 fleet retire <machine>` and the authenticated retirement endpoint. Exact IDs take precedence over labels. Ambiguous labels are rejected.
- Revoke active credentials and release collection leases in the retirement transaction. Prevent renewed enrollment, heartbeats, and claims for retired machines.
- Filter live machine and account installation queries and reject moves to retired machines.

## Changed files

- `apps/api/prisma/schema/runtime.prisma` and `apps/api/prisma/migrations/20261220010000_machine_retirement/migration.sql`
- `apps/api/src/modules/delivery/delivery.machine-{repository,service,controller}.ts`, `delivery.routes.ts`, `delivery.accounts-repository.ts`, `delivery.execution-sweep.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.machine{,-repository}.test.ts` and `apps/api/src/modules/execution-requests/execution-request.service.test.ts`
- `cli/src/daemon/{api,fleet-command,fleet-command.test}.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects-api generate` | Passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.machine-repository.test.ts src/modules/delivery/__tests__/delivery.machine.test.ts src/modules/delivery/__tests__/delivery.accounts.test.ts src/modules/delivery/delivery.fleet-status-access.test.ts src/modules/execution-requests/execution-request.service.test.ts` | Passed all 78 tests in the final expanded run. Earlier run passed 76 tests. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/fleet-command.test.ts src/daemon/api.test.ts` | Passed 38 tests |
| `pnpm --filter @876/projects-api typecheck` | Failed twice due to process termination (exit 137). The first attempt also reported JavaScript heap exhaustion. No TypeScript diagnostics were printed. |
| `pnpm --filter @876/agent-runtime typecheck` | Initial run exit status unobserved after execution runtime disconnected. Retry started. |
| `pnpm check:architecture` | Passed |
| `pnpm check:database` | Passed |
| `git diff --check` | Passed |
| `docs.check` | Returned five open contract and two informational requirements after supplying the authorized project ID. |

## Known limitations

The delegated Brief prohibits deployment. The live `foxy-boxy` record therefore still needs retirement after the migration and endpoint become available. Run `eight76 fleet retire foxy-boxy` under authorized operator credentials and verify the fleet board, status, and account installations.

The 876 context returned the assignment, but the delegated credential could not access the project and run detail. The execution runtime repeatedly disconnected during final checks. The Brief forbids changes to 876 Projects records, so the open documentation requirements are for the orchestrator to reconcile.
