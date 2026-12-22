# Fleet views, command help and usage sync

Phase 5 · PROJ-1105, PROJ-1111, PROJ-1152, PROJ-1163

## Summary

All six requirements are implemented. Nothing was run against real accounts or the
live service, and the two changes on the machines themselves (the worker script and
the read-only wrapper) are left to the orchestrator.

The earlier worker had committed most of account identity, the retired-machine tests
and command help. It had not built `eight76 usage collect`, the worker script or the
wrapper check. This attempt added those, fixed three remaining exact-reference
comparisons and one help line that broke an existing test.

## Changes

### PROJ-1105: one row per account

- **Cause.** The server stored one account under its full reference and under its
  first 12 characters, and each view matched or grouped references in its own way.
- **Fix.** `sdk/src/account-identity.ts` holds the one rule. Fleet status, the usage
  part of it, the server fleet view, `fleetContext`, the MCP fleet text, the queue
  page and the daemon use it. The freshest successful reading wins, and a failed
  read from another machine no longer replaces or hides it.
- **Also fixed in this attempt.** Three places still compared references exactly:
  moving a waiting request to an account named by the board's 12 characters was
  refused, `eight76 accounts keepalive <12 characters>` did not find the local
  install, and a route refusal did not match a worker carrying the short reference.

### PROJ-1111: retired machines

- **Cause.** The retire command already existed. foxy-boxy is listed because nobody
  has run it.
- **Fix.** Tests show that a retired machine is absent from status, the board,
  account lists, `fleetContext`, new work and session start text, and that history
  still names it. The retire command was not run.

### PROJ-1163: command help

- **Cause.** Each command handled `--help` itself, or not at all.
- **Fix.** `cli/src/help.ts` holds every command's usage and answers `--help` and `-h`
  before anything reads credentials or calls the server. A test walks every command
  in the global list and its subcommands.

### PROJ-1152: usage sync

- **Cause.** The worker script imports `runCli` from `cli/dist/cli.js`, which now
  exports nothing. The last run logged before that error began was killed at 60
  seconds.
- **Fix.** New command `eight76 usage collect [--account <name>] [--json]`. It returns
  one result per account (`read`, `failed` or `skipped`) and exits 1 when none could
  be read. It reads four accounts at a time, stops reading at 42 seconds and keeps
  what it has read, reads the accounts with the oldest readings first, and ends each
  API or provider request after 3 seconds. After one unanswered API request it skips
  the API for the rest of the run.
- **Script.** `cli/scripts/usage-sync-worker.mjs` runs that command, stops it at 50
  seconds, and prints the same `ok=N bad=M` line that `usage-sync` reads.

## Read-only wrapper

The installed `/usr/local/bin/usage-readonly` blocks two commands the collector runs:

| Command | Current wrapper |
| --- | --- |
| `claude -p /usage --output-format json` | blocked (it allows only `claude -p /usage`) |
| `claude auth status` | blocked |
| `codex app-server --listen stdio://` | allowed |
| `agy -p /usage --output-format json` | allowed |

Replace this line:

```bash
  "claude:-p /usage")  # exactly the command cli/src/daemon/usage-collector.ts runs
```

with these three:

```bash
  "claude:auth status")  # reads the sign-in only; the collector asks when /usage shows no quota
    exec "$CLAUDE" "$@" ;;
  "claude:-p /usage --output-format json")  # exactly the command cli/src/daemon/usage-collector.ts runs
```

A copy of the wrapper with this change, pointed at a stand-in `claude`, allowed both
commands and still blocked `claude -p hello`.

## Install steps for the orchestrator

On hz-main and powerhouse, after the merge:

1. Rebuild the command line tool with `AGENT_TOOLS_DTS=0`. The type declaration step
   runs out of memory, on the integration branch too.
2. Copy `cli/scripts/usage-sync-worker.mjs` to `/usr/local/bin/`.
3. Make the wrapper change above.
4. Run `usage-sync --now` and check `/var/log/usage-sync.log`.

This branch forked before pull request 553 merged into the integration branch.
`git merge-tree` on the committed work reports no conflict.

## Changed files

- sdk: `account-identity.ts` and its test, `contracts.ts`, `index.ts`,
  `fleet-digest.ts`, `fleet-readiness.ts`, `machines.ts` and its test.
- api: `delivery.fleet-access.ts`, `delivery.machine-service.ts`,
  `delivery.quota-windows.ts`, `delivery.usage-history.ts`, `delivery.usage.ts` and its
  test, `__tests__/delivery.retired-machine.test.ts`,
  `execution-request.service.ts` and its test.
- cli: `help.ts`, `help-flag.ts`, `help.test.ts`, `bin.ts`, `cli.ts`, `cli.test.ts`,
  `fleet-context.ts`, `fleet-identity.test.ts`, `usage-sync-worker.test.ts`,
  `scripts/usage-sync-worker.mjs`, and under `daemon/`: `usage-collect.ts` and its
  test, `usage-command.ts`, `usage-snapshot.ts`, `delegations.ts`, `accounts.ts`,
  `accounts-keepalive-command.ts` and its test, `wait-health.ts` and its test,
  `account-launch-feedback.ts`, `account-refusal.ts`, `fleet-command.ts`,
  `launch-recipe.ts`, `route-suspension.ts`.
- mcp: `fleet.ts` and its test.
- web: `src/features/fleet/queue-rota-model.ts` and its test. No visual change.

## Verification

Tests ran with this worker's `PROJECTS_*`, `CLAUDE_*` and `REX_*` variables cleared.

| Check | Result |
| --- | --- |
| sdk: account identity, machines and fleet tests | 70 passed |
| mcp: `fleet.test.ts` | 10 passed |
| web: `src/features/fleet` | 57 passed |
| api: delivery and execution request folders | 1739 passed, 4 failed, 183 skipped. The same 4 fail on the integration branch and on `origin/main`. |
| api: the four changed or related test files, after formatting | 104 passed |
| cli: full suite | 2459 passed, 79 failed, 1 skipped. See below. |
| Typecheck: sdk, cli, mcp, api | passed |
| Typecheck: web (`tsc -p tsconfig.json`) | passed |
| Root `pnpm typecheck` | not completed: stopped at its time limit |
| ESLint on changed files | 0 errors, 41 warnings |
| Built CLI: help, and collect and the script with an empty home | behaved as described |
| CLI build with declarations | fails with out of memory, also on the integration branch |

**CLI failures.** An earlier full run of this branch had one failure that the
integration branch did not (the `plans import` help line), now fixed. The final run
showed seven more in daemon timing tests while the machine was busy. Those files
were then run one at a time: 4 tests failed there, all of which also fail on the
integration branch or `origin/main`. The remaining failures of the full run also fail
there; the largest group is 37 in `delegate-cli.test.ts`.

The new tests for `usage collect`, the worker script and the three reference fixes
were seen failing before the code changed. The tests the earlier worker committed
were not re-run against the old code.

## Deviations

- The new script no longer writes `/var/run/usage-keepalive/accounts`. Nothing on
  powerhouse reads it. Check hz-main before installing.
- `usage collect` does not send offline records first, so it stays within its time
  limit.
- The script still exits non-zero when any account fails, as before, so
  `usage-sync` retries. The command itself exits 0 when at least one account was read.
- Files that were not Prettier-formatted before this phase were left unformatted.
- There was no harness todo tool, so the plan was kept on the 876 session.

## Known limitations

- The documentation check does not block completion. It lists module and overview
  pages for the command line tool and the SDK as open, which phase 7 covers.

- Real `claude`, `codex` and `agy` reads were not run, so the time a full collection
  takes on a busy machine is not measured.
- Database-backed API tests were skipped, including the request move integration
  test.
- With a browser sign-in (not a service key), refreshing the token is not bound by
  the 3 second limit; the script's 50 second stop still applies.
