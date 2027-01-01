# Access and time limits of workers

Issues: PROJ-1557, PROJ-1572, PROJ-1566, PROJ-1573, PROJ-1570, PROJ-1571, PROJ-1576, PROJ-1575, PROJ-1607, PROJ-1608, PROJ-1609. Report: `reports/05-access-and-time-limits-of-workers.md`. Follow D04.

## Objective

A worker keeps its access until it ends, stops at its longest runtime, and can be canceled at once.

## Scope

- `cli/src/daemon`: `launch-recipe.ts`, `recipe-launch.ts`, `delegate-start.ts`, `command-channel.ts`, `credential-refresh.ts`, and the record of Rex launches
- `moveInProcessSubagents` in `agent-session.service.ts`
- `cli/src/runtimes/rex-runner.ts`, `env-files.ts`
- `cli/src/cli.ts`: `delegate` only
- `mcp/src/delegate-tools.ts`: the failure of `delegate.start`
- `cli/README.md`: the part about `eight76 delegate`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1557 | Access of a worker ends after two hours | `cli/src/daemon/launch-recipe.ts:202`; `credential-refresh.ts` serves only `launch/token.ts` | The credential lasts 7,200 seconds or the longest runtime, is never renewed, and with `--after` is issued before the wait. | It is issued after the wait and renewed until the worker ends. |
| PROJ-1572 | Worker not stopped at its longest runtime | `cli/src/daemon/launch-recipe.ts:202` | No deadline reaches the daemon for a worker started with the recipe. The README calls the option a hard cap. | The daemon stops it with the reason `max-runtime`. |
| PROJ-1566 | Waiting for a worker that has finished or runs elsewhere | `cli/src/runtimes/rex-runner.ts:109` | It waits for a Rex block of this machine. A finished or remote worker has no such block. The way for starts from another machine asks Projects. | The launch starts, because the worker has finished. |
| PROJ-1573 | Option for the longest wait ignored | `cli/src/cli.ts`, `commandRecipeInner` | The value is parsed at 958 and never used by the launch. | The launch gives up after 90 seconds. |
| PROJ-1570 | Execution left open after a failed launch from the tools | `mcp/src/delegate-tools.ts:743` | The error is returned and the execution is not ended. The command line does end it. | The execution is ended with the reason. |
| PROJ-1571 | Settings file of a prepared launch deleted too early | `cli/src/daemon/launch-recipe.ts:206`, `cli/src/runtimes/env-files.ts:30` | The age that decides is the lifetime of the new credential, not that of the file. | Each file goes when its own credential ends. |
| PROJ-1576 | Cancel waits behind a slow start | `cli/src/daemon/command-channel.ts:215` | One loop awaits each command. A start that installs packages can take ten minutes. | A cancel is carried out at once. |
| PROJ-1575 | Result of a remote start reported only once | `cli/src/daemon/command-channel.ts:300` | A failed report leaves one line in the log. The command stays acknowledged. | The report is repeated until the command expires. |
| PROJ-1607 | Sub-agents of sub-agents left behind when an orchestrator moves | `apps/api/src/modules/agent-sessions/agent-session.service.ts:1707`, `moveInProcessSubagents` | The query asks for one parent only. | All open sub-agents without a Brief or an Issue of their own move. |
| PROJ-1608 | Claim without repository and branch after a remote launch | `cli/src/cli.ts:1410`; `issue-claim.service.ts:261` | A local launch sends both. For another machine only its id is sent, and the daemon there does not add them. | The daemon of the machine adds repository and branch to the claim, and the second launch is refused. |
| PROJ-1609 | Failed launch left open when its end cannot be stored | `cli/src/daemon/launch-confirmation.ts:219`, `markLaunchFailed` | The update ends in `.catch(() => undefined)`, and an answer with an error is not read either. | The daemon tries again, and the caller reads that the end was not stored. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

Since `dependable-agent-tools`, every launch takes the recipe path, from the command line, from another machine and for Retry. The older path in `delegations.ts` still has what the recipe path lacks: the renewal (`launch/token.ts:54` with `credential-refresh.ts`), a deadline through `recordRexLaunch`, and a lookup in Projects for `--after`.

The command line ends after the launch, so it cannot renew anything. The daemon of the machine follows each block of Rex until it ends (`rex-forwarder.ts`).

## Target design

1. Order of a launch: wait for the workers named by `--after`, then issue the credential, then write the settings file, then start.
2. The daemon takes over the renewal when it first sees the block, and goes on until the worker ends, the longest runtime is reached or the launch is canceled. It survives a restart of the daemon: what it needs is stored with the record of the launch, with the rights of the file as strict as today (`0600`). The credential itself is renewed in place, so the worker reads nothing new.
3. When the renewal fails for good, the session shows that its access ends and when.
4. `--max-runtime` becomes a deadline in the record of the launch. The daemon stops the worker then, with the reason `max-runtime`, also after a restart. Without the option there is no limit.
5. `--after` asks Projects whether each named worker has ended, on any machine, and only waits for those that have not. Use the code that `delegate-start.ts` has for starts from another machine, in one place. A worker that failed stops the launch, as today.
6. `--max-wait` ends the wait with the reason, and the execution is ended too.
7. `delegate.start` ends the execution it created when the launch cannot be prepared.
8. Each settings file goes by the expiry of its own credential, which its name or its first line holds.
9. The daemon handles a cancel apart from starts and heavy jobs. Two starts still run one after another. A cancel for a start that still installs stops that start.
10. A result that could not be reported is tried again with growing pauses until the command expires. The API already accepts the same result twice; confirm that.
11. `moveInProcessSubagents` moves all open descendants without a Brief or an Issue of their own.
12. The daemon that takes a remote start adds repository and branch to the claim before the worker starts, and a conflict of scope ends the launch with its reason.
13. `markLaunchFailed` reads the answer, tries again a few times, and the caller reads when the end could not be stored.

## Tests to write

| Case | Expected |
| --- | --- |
| A worker that runs longer than its first credential | Its calls still work, its report arrives |
| The daemon restarts in between | The renewal and the deadline go on |
| `--max-runtime` of one minute | Stopped, reason `max-runtime` |
| `--after` a worker that ended before, here and on another machine | Starts at once |
| `--max-wait` runs out | Refused with the reason, execution ended |
| `delegate.start` for a tool that is missing | No open execution is left |
| A short launch beside a prepared recipe | The file of the recipe stays |
| A cancel during a start that installs | Carried out within two seconds |
| The result cannot be reported twice, then works | The caller reads the refusal |

## Constraints

Rex is not on your machine. Say what needs a real one. The orchestrator tries a worker of three hours and a stop on both machines before the merge.

## Acceptance criteria

- [ ] The README describes each option as it works. `--access standard` is either supported or not offered.
- [ ] No credential is written to a log, a command line or a record that others can read.
- [ ] If the older path in `delegations.ts` has no caller left, it is deleted.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `cli/src/daemon` and `cli/src/runtimes`, `mcp/src/delegate-tools` and the typecheck of `cli` and `mcp`. Use a stand-in for the clock, no real waiting.
