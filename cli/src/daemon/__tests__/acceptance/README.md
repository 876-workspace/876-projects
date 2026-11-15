# Fleet acceptance checks

Run from the repository root with a current prebuilt CLI and machine guard:

```sh
eight76 heavy --class test --key fleet-acceptance -- \
  pnpm --filter @876/agent-runtime exec vitest run \
  src/daemon/__tests__/fleet-acceptance --maxWorkers=2
```

The automated cases use temporary homes, synthetic credentials, local sockets,
worker stand-ins and injected capacity. They do not call models, reboot machines
or deploy. A passing replay proves the local behavior exercised by its assertions;
it does not establish that a remote machine or a phone was checked.

## Automated cases

| Cases | File | Behavior |
| --- | --- | --- |
| H1 | [heavy](../fleet-acceptance.heavy.integration.test.ts) | Two checks serialize when their combined cost exceeds capacity. |
| H2 | heavy | The guard reports every 15 seconds and exits 75 at its 90-second deadline without running the tool. |
| H3 | heavy | An observed holder blocks guarded work until it exits. |
| H4 | heavy | The busy block tells an agent to report `could-not-run-here: host busy`; actual model behavior needs the script below. |
| H5 | heavy | Non-heavy guard overhead is below 60 ms, measured as the difference between medians of 20 runs. |
| H6 | heavy | Two machine identities contend for a simulated operation lock; only one command runs, and fencing increases after release. |
| H7 | heavy | Checks work offline, exclusive operations refuse, and the outbox delivers after reconnection. |
| M1 | [machine](../fleet-acceptance.machine.integration.test.ts) | Restarting a daemon after its worker dies marks the binding lost without claiming success. |
| M2 | machine | Accepted work loses its owned worktree, merged branch, orphan and dev server. |
| M3 | machine | A daemon without T3 supervises and queues work; cleanup and quota behavior are exercised by M2 and the usage cases. |
| U1 | [usage](../fleet-acceptance.usage.integration.test.ts) | A quota exit produces a reset-bearing notice within a minute and suspends the account route. |
| U2 | usage | Startup retries use one Execution and one final notice naming both attempted profiles and accounts. |
| U3 | usage | Codex calendar resets use the machine time zone, including a real worker stand-in exit. |
| U4, U4b | usage | Exhausted candidates refuse before spawn with their reset times and available accounts. |
| U5 | usage | An exhausted Claude bucket does not block Argon on the same account. |
| U6 | usage | Two machine caches share one account's quota windows. |
| L1 | [live](../fleet-acceptance.live.integration.test.ts) | Six harness fixtures replay through their parsers and tap runner with exact event sequences. |
| L2 | live | Two Claude sub-agents become titled children with models; only the child that finishes ends. |
| L3 | live | A managed Codex stand-in emits turns, tools and tokens within five seconds and ends with class and evidence. |
| L4 | live | Human transcript observation emits tool metadata without signalling the process. |
| L5 | live | A harness without a transcript remains process-only without API calls or signals. |
| L6 | live | Capture off suppresses runtime events while lifecycle hooks and classified completion continue. |
| L7 | live | Fixture content canaries stay out of runtime events and the persisted outbox at each emitting capture level. Sanitized sub-agent titles are intentional metadata. |
| L7b | live | Every capture level keeps harness content out of all delivered outbox operations, including synthetic recovery reports and crash notices. |

Related cases stay beside their owning implementations:

- [Execution policy incident replay](../../../../../apps/api/src/modules/delivery/__tests__/delivery.execution-policy-incident.test.ts) refuses restricted delegation before releasing a Brief and names the rule.
- [Plan rename](../../../../../apps/api/src/modules/delivery/__tests__/delivery.ai-plans.test.ts) and [subscription stability](../../../../../apps/api/src/modules/delivery/__tests__/delivery.subscriptions.test.ts) cover aliases and retaining the purchased plan.
- [Account grouping](../../../../../apps/api/src/modules/delivery/__tests__/delivery.accounts.test.ts) covers one account with two machine instances.
- [Session staleness](../../../../../apps/api/src/modules/agent-sessions/agent-session.repository.test.ts) keeps a sub-agent open while its parent is open.
- [Runtime activity display](../../../../../src/features/agents/fleet/runtime-activity-model.test.ts) labels unsupported observation as not observable without inventing idle activity.

Run these checks with their package's Vitest config and `--maxWorkers=2`.

## Checks that need real machines or a person

Each script records commands and observations under `ACCEPTANCE_OUT` (default
`./acceptance-record/<host>-<UTC time>`). Run them only on machines enrolled in
the intended test organization with a current CLI and daemon. They use existing
credentials through the CLI; never paste credentials into the record. Run the
two-machine cases on each machine and compare their records.

| Script | Requirements and effects |
| --- | --- |
| [t3-phone.sh](./t3-phone.sh) | Linked T3 environments and configured accounts on both machines; a person starts a phone thread and checks the Agents page. |
| [reboot-mid-phase.sh](./reboot-mid-phase.sh) | `pre` starts a worker; the operator reboots; `post` checks loss classification. Use the same `ACCEPTANCE_STATE` across invocations. |
| [deploy-lock-two-machines.sh](./deploy-lock-two-machines.sh) | An open Execution on each enrolled machine. Run `holder`, then `waiter` on the other machine, then `after` after release. Commands only sleep; they do not deploy. Compare fencing tokens. |
| [shared-account-two-machines.sh](./shared-account-two-machines.sh) | The same configured account on both machines; a person verifies the shared reference, windows and two instances. |
| [no-t3-machine.sh](./no-t3-machine.sh) | A machine without T3. Runs a cleanup pass as well as supervision, queue and quota checks. |
| [human-claude-tmux.sh](./human-claude-tmux.sh) | An interactive terminal and Claude in tmux; a person requests work and checks observed tools in the UI. The script closes the tmux session it starts. |
| [codex-host-busy.sh](./codex-host-busy.sh) | A signed-in Codex and built `EIGHT76_GUARD_SH`. Runs a real model and temporary queue holders to check that the agent reports the busy block and stops. |

Manual steps without an interactive terminal record `NOT-RECORDED` and exit 2.
Failures exit 1. Exit 0 requires every requested observation to pass. These live
scripts are separate from the hermetic Vitest suite and need an operator;
shell syntax validation alone does not count as a live pass.
