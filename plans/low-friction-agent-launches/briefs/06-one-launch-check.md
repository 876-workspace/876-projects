# One launch check

## Objective

A launch either starts or lists every problem at once, each with the command that fixes it, and leaves nothing behind when it does not start.

## Scope

- New: `cli/src/daemon/launch/check.ts`
- `cli/src/cli.ts`, `cli/src/daemon/run-command.ts`, `launch-recipe.ts`, `delegations.ts`, `preflight.ts`, `usage-preflight.ts`, `delegate-admission.ts`, `offline-executions.ts`
- `mcp/src/delegate-tools.ts`
- `sdk/src/delegation-policy.ts`, `sdk/src/preferences/catalog.ts`, `sdk/src/delegations.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, `apps/api/src/modules/execution-requests/`
- The tests beside these files

Read `../plan.md` and `../decisions/D02-parent-of-a-launched-session.md` first. Phase 5 must be in your branch.

## Requirements

### 1. The check

One function runs every check, side by side where they do not depend on each other, and returns a list of `{ code, ok, message, fix, canFix }`. It starts nothing and writes nothing. `eight76 run`, `eight76 delegate`, the recipe command and `delegate.start` all use it, and the checks they make today move into it.

| Check | Problem | Fix shown | `--fix` does |
| --- | --- | --- | --- |
| Name | No `--name` | `--name <text>` | Takes it from the Brief, else the Issue, else the first words of the prompt |
| Folder | Missing | The path | Nothing |
| Packages | Not installed, and the type needs them | `--install` | Installs, by the setting of Phase 5 |
| Tool | Not on the machine | Its source link | Nothing |
| Account | Signed out on the target machine | Its sign-in command | Nothing |
| Model | Not offered by the tool | The tool's models | Nothing |
| Usage | Used up, by a reading under 10 minutes old, with a reset still to come | The reset time and an account with room | Nothing |
| Slots | Machine full | It will wait; its place in the queue | Nothing |
| Queue limit | See 3 | How many wait | Nothing |
| Issue | Not found, closed, or claimed by another | The holder, and `--join` | Nothing |
| Brief | Already has a live worker | That execution, and `--again` | Nothing |
| Parent | Not known | `--parent`, with candidates | Nothing |
| API | No answer | | Tries 3 times, for 20 seconds in total |

- The text output is one line per problem, then the fix. All problems appear in one answer, including those from reading the arguments.
- A full machine is a notice and not a problem: the launch is queued as today.
- `--fix` is on for `delegate.start` and off for the command line unless passed. It never installs a tool, signs in, or takes over a claim.
- `--dry-run` prints the same list, also for `eight76 run`, and exits with 0 when the launch would start.
- With `--json` the answer is one document with `ok`, `state` (`started`, `queued` or `refused`), `executionId`, `reason` and `checks`.

An older usage reading stays a warning, because wrong readings must not stop work. `--ignore-usage` overrides a fresh one.

### 2. Nothing left behind

- The execution, claim and worktree are created after the check passed. When a later step still fails, the launch closes its execution with the reason, releases the claim and removes an unused worktree.
- `projectsRequestDeadline` gives each request 5 seconds and one try. Reads in the check retry as in the table. Creating the delegation retries with the same `clientRequestId`, which the API already treats as one launch.
- `eight76 delegate` tells first whether the worker started, is queued or was refused, with its execution id. Usage figures follow only with `--usage`.

- A refused launch ends its execution as failed with the reason, also when the API or the daemon refused it. It never appears among the unfinished children of its launcher. A test covers each step after the execution is created.
- A worker that ends within 15 seconds of its start, without a report, is a failed launch: `ok: false`, `state: refused`, and the tool's own last message as the reason, without secrets. Today `eight76 run --json` answers `ok: true` with state `exited`. The command waits for that check, unless `--no-confirm` is given. `delegate` already has `--confirm-timeout`: use one mechanism for both.

### 3. Queue limit

- A new preference `delegation.maxQueuedLaunches` for organization, team and project: 0 to 50, default 5.
- The API counts the queued launches of one orchestrator, across machines, in the transaction that creates the delegation, beside `maxConcurrentWorkers`. Two launches at the same moment cannot both take the last place.
- The refusal says how many wait, how many run, and to use `eight76 batch run` for many inputs. That command arrives in Phase 10.

### 4. Account on the target machine

`eight76 delegate --machine <other>` reads the sign-in state of the account on that machine from the fleet data. A launch whose account is signed out there is refused with the machine named. When the state is unknown it starts, and a failure at start is recorded as `account-signed-out` with the tool's own message.

### 5. Options of delegate

`--wait`, `--timeout` and `--install` were reported as ignored on 22 December 2026. The current code reads them. Follow each to its effect with a test; repair what is still ignored. When all work, say so in the report.

### 6. Clear answers

- `projects/delegation-capability-invalid` comes from four places in `delivery.delegation-service.ts`. Each names what is out of scope: the missing rights by name, or the Issue that the launcher's session does not cover, and the option that fixes it. Never name an Issue that the caller may not read.
- When the Brief's Issue differs from the Issue of the calling session, the launch uses the Brief's Issue if the caller's rights cover it. Launching from a session on another Issue of the same delivery works without `--issue`.
- `--help` and `-h` work on every command and subcommand of `eight76`, print its usage and exit with 0. Test it in a loop over the command table.
- A free-text launch names its Brief after `--title`, else the first sentence of the task, else the Issue. `deriveTaskBriefTitle` takes the Issue's title first today, so a Run lists many equal Briefs.

## Constraints

- One check, one list of codes. Delete the separate messages it replaces.
- The API still refuses what it must: the check is a convenience and not a guard.
- Never print a token or an environment value.

## Out of scope

Choosing accounts automatically, and holding a launch because an Issue depends on another.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change.
- Typecheck of `sdk`, `cli`, `mcp` and `apps/api`.
- New tests: one launch with five problems at once; each `--fix`; a slow API that answers on the second try; two launches for the last queue place; a refused launch that leaves no execution, claim or worktree.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/06-one-launch-check.md`.
