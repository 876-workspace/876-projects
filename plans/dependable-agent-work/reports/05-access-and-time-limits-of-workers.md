# Access and time limits of workers

## Summary

All eleven faults were confirmed in the code and are repaired. The daemon of the worker's machine now renews its credential, stops it at its longest runtime and can cancel a start that is still under way. Nothing was tried with a real Rex.

## Cause and changes

| Issue | Change |
| --- | --- |
| PROJ-1557 | The launch waits for `--after`, then issues the credential. Its record holds the token id and expiry; `rex-forwarder.ts` renews it when it first sees the block, also after a daemon restart. Resume and restart leave the same record. |
| PROJ-1572 | `--max-runtime` is a deadline in the record. The forwarder stops the worker with `max-runtime`. A block that cannot be closed is tried again and not reported as stopped. |
| PROJ-1566 | New `daemon/dependency-wait.ts` asks Projects, for every launch path. The wait on a Rex block is deleted. |
| PROJ-1573 | `--max-wait` ends the wait with the reason and the execution is ended. It also travels to another machine (`maxWaitMs`). |
| PROJ-1570 | `delegate.start` ends the execution it created on any launch failure. |
| PROJ-1571 | A recipe settings file carries its expiry in its name and goes then. |
| PROJ-1576 | Starts and heavy jobs run in their own queue; a cancel is handled beside it and stops a waiting or installing start. While a start is in hand the daemon polls every 1.5 s. |
| PROJ-1575 | A failed result report is repeated with growing pauses until the command expires. |
| PROJ-1607 | All open descendants without a Brief or Issue of their own move. |
| PROJ-1608 | New `POST …/agent-sessions/:sessionId/claim-location`. The daemon that takes a remote start sends repository and branch first; a scope conflict ends the launch. |
| PROJ-1609 | `markLaunchFailed` reads the answer, tries four times and the caller reads when the end was not stored. |

## Files outside the Scope

- `apps/api`: the claim-location route, controller and service; `refuseScopeConflict` split out of `claimIssue`; one line in `delivery.commands-service.ts` for `maxWaitMs`.
- `sdk`: `maxWaitMs` in `daemon-commands.ts`; `agentSessions.claimLocation` and its types.

Deploy the API before the daemons are rebuilt: the old API refuses `maxWaitMs` and has no claim-location route.

## Where the Brief and the code differ

- The older path in `delegations.ts` is not dead: `eight76 run` (`delegation.start`) and the fallback in `launch/exit.ts` call it. It is kept. Its Rex branch uses the same wait and hands its credential to the forwarder.
- "A worker that failed stops the launch, as today": neither wait did this. A recipe launch now stops when a worker it follows ended `failed`, `killed`, `interrupted` or `quota-exhausted`. A canceled one counts as finished.
- The API does not accept the same result twice: it answers `projects/daemon-command-terminal`. The daemon now reads that as delivered.

## Own decisions

- One credential of a Rex worker lasts at most two hours and is renewed.
- Without `--max-wait` the wait is 24 hours, the limit the Rex wait had.
- A result is tried for at least 60 seconds, because a start can outlast its five-minute command.
- A renewal that fails for good is written to the session as an activity with the time the access ends.
- `--access standard` is no longer offered by `delegate` (usage and README). It still refuses it; `--access trusted` stays accepted. `eight76 run` keeps both.
- After a launch, `delegate` and `delegate.start` start the daemon when none runs, and warn when they cannot.

## Checks

Each test and typecheck ran through `eight76 heavy` on powerhouse.

| Command | Result |
| --- | --- |
| `cli`: `pnpm exec vitest run src/daemon src/runtimes` | Exit 1: 1,859 passed, 18 failed, 1 skipped. See below. |
| `cli`: `pnpm exec vitest run --no-file-parallelism` with the five files of the eight other failures | 215 of 215 passed |
| `mcp`: `pnpm exec vitest run src/delegate` | 42 of 42 passed |
| `apps/api`: `pnpm exec vitest run src/modules/agent-sessions src/modules/issue-claims src/modules/delivery/__tests__/delivery.commands` | 376 passed, 59 skipped |
| `pnpm typecheck` in `cli`, `mcp`, `sdk` | Passed |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm typecheck` in `apps/api` | Passed; with the default heap it ran out of memory |
| Prettier, on the changed files that were formatted before | Passed |
| ESLint, on the changed files | 13 errors, all on lines from before: `any` in `issue-claim.service.test.ts`, `prefer-const` in `daemon/index.ts` |

The 18 failures of the full run:

- 10 are in `runtimes/t3.test.ts` (`delegation.verify is not a function`). The same 10 fail on the base commit `d3a7a79a8`.
- 8 are in `delegations`, `commands`, `engine`, `fleet-acceptance.usage` and `incident-replay`. Which of them fail changed from run to run, and all pass when the files run one at a time. Read as load on a shared machine.

## Not run

- Rex, on either machine: a worker of three hours that files its report, `--max-runtime`, a cancel of a running worker and of an installing start, and `--after` across machines.
- The database tests of `apps/api` (no test database was made; no schema or migration changed).
- The new tests on the old code.

## Known limitations

- A machine without a running daemon renews nothing and stops nothing. A printed recipe that is run outside Rex keeps a credential of at most two hours.
- The longest runtime of a printed recipe counts from when it was prepared.
- A cancel of a running worker still waits for the next poll, up to 60 seconds.
- A cancel from elsewhere does not interrupt an install that a local `eight76 delegate` runs itself; its wait for `--after` does notice it.
- Repeats of a result report and queued remote launches are held in memory and are lost when the daemon restarts.
