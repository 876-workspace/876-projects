# Daemon and fleet worker slots

## Summary

Continued the interrupted implementation for PROJ-1115. The daemon publishes its configured worker cap and occupied slots in its machine snapshot. The fleet board and remote admission preview consume this headroom instead of deriving another limit from CPU count. The server admission round also receives the daemon's occupied-slot count. Daemon status and fleet board memory output identify the respective sample source and UTC sampling time.

## How it works now

- Share the daemon's occupied-slot calculation between status, heartbeat, admission preview and claim rounds. Include running workers, external workers and in-progress spawn reservations.
- Use daemon-reported headroom for the board and remote admission. Account for board reservations that may arrive between samples. Machines without a reported cap have unknown slot availability.
- Display the timestamp of each memory sample and indicate unknown timestamps when a sample lacks one.
- Cover a daemon cap that differs from the CPU-derived cap, duplicate machine labels, unsampled machines, occupied slots outside the board, memory timestamps, schema parsing and refreshed admission limits.

## Changed files

- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.test.ts`
- `cli/src/daemon/engine.ts`
- `cli/src/daemon/engine.test.ts`
- `cli/src/daemon/delegate-admission.ts`
- `cli/src/daemon/delegate-admission.test.ts`
- `cli/src/daemon/delegate-cli.test.ts`
- `cli/src/daemon/fleet-command.ts`
- `cli/src/daemon/fleet-command.test.ts`
- `cli/src/daemon/fleet-board.test.ts`
- `cli/src/daemon/commands.test.ts`
- `cli/src/cli.test.ts`
- `cli/src/integration/doctor.test.ts`
- `sdk/src/execution-requests.ts`
- `sdk/src/execution-requests.test.ts`
- `sdk/src/agent-daemon/protocol.ts`
- `sdk/src/agent-daemon/format.ts`
- `sdk/src/agent-daemon/format.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/cli.test.ts src/daemon/commands.test.ts src/daemon/delegate-admission.test.ts src/daemon/delegate-cli.test.ts src/daemon/fleet-board.test.ts src/daemon/fleet-command.test.ts src/integration/doctor.test.ts` | Observed 123 passed, 40 failed in the legacy delegation CLI file on the initial run. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts src/daemon/delegate-admission.test.ts src/daemon/commands.test.ts src/daemon/fleet-board.test.ts src/daemon/fleet-command.test.ts src/cli.test.ts src/integration/doctor.test.ts` | Observed 188 passed, 1 failed in the pre-existing descendant OOM timing test. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-admission.test.ts src/daemon/commands.test.ts` | Observed 49 passed on the final implementation. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts -t 're-reads the worker cap on each admission pass'` | Observed 1 passed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts -t 'reports oom when a build inside the worker was OOM-killed'` | Observed 1 passed on isolated retry. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-cli.test.ts -t 'previews route, machine, and admission'` | Observed 1 passed on the final implementation. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-cli.test.ts` | Observed 4 passed, 39 failed. Remaining assertions exercise the legacy delegate command while the recipe execution path is already present in HEAD. |
| `pnpm --filter @876/projects exec vitest run src/agent-daemon/format.test.ts src/execution-requests.test.ts` | Observed 15 passed. |
| `pnpm --filter @876/projects-api exec vitest run src/modules/execution-requests/execution-request.service.test.ts` | Observed 19 passed. |
| `pnpm --filter @876/projects typecheck` | Observed pass. |
| `pnpm --filter @876/agent-runtime typecheck` | Observed pass. |
| `pnpm --filter @876/projects-api typecheck` | Observed failure twice, exit 134, Node heap out of memory. |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck` | Observed failure, exit 2. Reported 267 TypeScript diagnostics in other modules, including generated Prisma contract mismatches and a missing hosted-provider package. No diagnostics in the changed execution-request files. |
| `pnpm check:architecture` | Observed pass. |
| `pnpm --filter @876/projects-api boundaries` | Could not run here. No script with this name exists. Architecture check passed. |
| `git diff --check` | Observed pass. |
| `projects_workflow docs.check` (dry run) | Observed successful preview with no records written. |

## Known limitations

- The full scoped legacy delegation CLI file remains red. The default `delegate` dispatch in HEAD routes into `commandRecipe`, while those tests prepare legacy delegation mocks and assert legacy outputs. The dry-run admission regression passes. Updating the rest of the legacy tests and command contract is outside this Brief.
- Board reservations and daemon observations can differ between heartbeat samples. The board and server claim use the larger count when reservations and reported workers overlap. The daemon still checks its live capacity before starting a process.
- The API typecheck remains red because of package-wide diagnostics outside this Brief. The changed execution-request files produced no diagnostics. No production deployment or live machine verification was performed.
- The full suite, package lint and builds were not run. The Brief requires scoped tests, modified-package typechecks and the architecture check. No code was committed, pushed, or deployed.
- The Projects context joined the provided Brief but the delegated credential could not load project and Run details. The documentation preview and session update succeeded.

## Follow-up actions

- Resolve the legacy delegation CLI test contract and package-wide API type errors before requiring a completely green verification run.
- After release, compare daemon status, fleet board and admission for the same machine and confirm the worker count and memory sample timestamps.
