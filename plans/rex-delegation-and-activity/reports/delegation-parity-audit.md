# PROJ-1026: delegation parity between the launcher and Rex

Worktree `/root/.876/worktrees/876-projects-parity`, branch `feat/delegation-parity-audit`. Nothing committed or pushed.

## Finding that shapes the table

Rex is not a second delegation path. It is a runtime branch inside the launcher: `startDelegation` handles `route.runtime === 'rex'` at `cli/src/daemon/delegations.ts:1178` and returns at `:1285`, before `engine.launch` at `:1364`.
Rex therefore **inherits** authorization, context, routing, env, preflight and credentials from `delegations.ts`, `preflight.ts`, `launch-target.ts` and `delegation-access.ts`. Deleting those files in PROJ-1003 deletes those capabilities for Rex too.
What Rex owns itself is process hosting and evidence: `cli/src/runtimes/rex-runner.ts`, `rex-client.ts`, `rex-forwarder.ts` and `cli/src/daemon/rex-recipe-launcher.ts`.
Rex blocks never get an engine entry. The engine skips them in `reconcileOrphanedSessions` (`engine.ts:1135`) and the PID scan (`engine.ts:3228`), and `engine.cancel` returns false for them (`engine.ts:3203`).

Legend: **covered** = Rex has its own working path. **inherited** = works today only because the launcher runs it before the Rex branch; the code PROJ-1003 deletes is the code that does it, so each of these needs a new owner before PROJ-1003 and counts as a **gap**.

## Table

### Authorization
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Access policy, route clamp, unverified-access refusal | `delegation-access.ts:20,63,71,84`; used `delegations.ts:694-700` | missing (inherited) | **gap**: a Rex-only launch has no policy check once `delegation-access.ts` goes |
| Launcher credential check | `delegations.ts:136-183` (`resolveLaunchCapabilities`) | missing (inherited) | **gap** |
| Per-Execution delegation token, TTL from max runtime, refresh | `delegations.ts:1030-1060` | token env only forwarded (`rex-runner.ts` `launch.env`); revoked by `settleRexDelegation` `delegations.ts:1454` | **gap**: issuance and refresh are launcher code |
| Typed reject reasons (`unauthorized`, `invalid-credentials`, `invalid-config`) | `delegations.ts:512-545` | `RexLaunchError` kinds, `rex-runner.ts:21-27`; different taxonomy | **gap**: map Rex kinds onto the three reasons |

### Context
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Brief load and worker preamble (`projects_context` call) | `delegations.ts:233-270,1077` | missing (inherited; Rex gets a finished `command`) | **gap** |
| Continuation note, goal, Brief body fallback when MCP missing | `delegations.ts:1078-1085` | missing | **gap** |
| Prompt guard | `delegations.ts:939` | missing | **gap** |
| `PROJECTS_*` env (execution, run, brief, org, API URL, issue) | `delegations.ts:1111-1121` | passed through `env` | covered once the caller builds it; builder is **gap** |
| Child env hygiene (strip orchestrator vars) | `child-env.ts:2-87` | none beyond the env file | **gap** |
| Codex MCP env forwarding | `delegations.ts:1195` | n/a | **gap** |

### Routing
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Launch target and route resolution (profile, account, model, effort) | `launch-target.ts:138,351` | missing; Rex is only a `runtime` value (`launch-target.ts:40`, `accounts.ts:115`) | **gap** |
| Effort support check | `launch-target.ts:79,94` | missing | **gap** |
| Model validation and aliases | `preflight.ts:401,1210` | missing | **gap** |
| Harness binary lookup and login/auth checks | `preflight.ts:148,645,1290`; `delegations.ts:1170-1176` | missing | **gap** |
| Install and workspace/MCP checks | `preflight.ts:1648,1755,1896` | missing | **gap** |
| Usage and quota readings (advisory since PR #482) | `usage-preflight.ts`, `delegations.ts:107` | `learnRexQuotaFailure` on exit, `rex-forwarder.ts:2,~219` | covered for learning from failures; advisory reading is **gap** |
| Route suspension and one automatic fallback attempt | `delegations.ts:1474`, `route-suspension.ts` | missing for Rex exits (`settleRexDelegation` only revokes credentials) | **gap** |

### Environment
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| cwd | `delegations.ts:856-930` | `--cwd` in `rex-runner.ts` (`rex.run` args) | covered |
| Isolated worktree plus dependency install | `worktree.ts:265`; `delegations.ts:894-906` | missing (inherited) | **gap** |
| Overlapping-checkout warning | `delegations.ts:920-929` | missing | **gap** |
| Non-interactive git/ssh env | `git-env.ts:13,28` | missing | **gap** |
| Private env file, 0600, removed after source, swept | n/a (process path passes env directly) | `rex-runner.ts` (`wrapper`, `ensureEnvFileDir`, `sweepEnvFiles`) | covered (Rex-only strength) |
| Remote machine env copy | n/a | `rex-runner.ts` (`copyFile`, `makeDir`, `removeFile`) | covered |
| Secrets directory `~/.876/run/env` | `engine.ts` env passing | `env-files.ts` | covered |

### Execution
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Launch | `engine.ts:1740` `launch` | `rex-runner.ts` `runInRex`; `rex-recipe-launcher.ts` `startRexRecipe` | covered |
| Rex version and API check | n/a | `rex-config.ts` (`1.0.x`, api 31); `rex-runner.ts` | covered |
| Dependency wait (`after`) | `delegations.ts:1181-1193` | `rex-runner.ts` `rex.wait` loop | covered |
| **Cancel** (user or server) | `engine.ts:3203` `cancel`; server cancel polling `engine.ts:2537-2599,3777,3847`; `index.ts:842,1080` | missing. `RexClient.close` exists (`rex-client.ts`) but only the forwarder calls it, after exit. `engine.cancel` has no entry for a Rex block | **gap** |
| **Maximum runtime** | `engine.ts:2909` `deadlineAt`; enforced `engine.ts:3669`; `phase-deadline.ts` | missing. `maxRuntimeMs` only sets the token TTL for Rex (`delegations.ts:1030`); no deadline is set or enforced | **gap** |
| **Memory cap** | `processes.ts:72` (`scopedWorkerCommand`, systemd `MemoryMax`); `engine.ts:2865` | covered: same wrapper applied at `delegations.ts:1194-1196` | covered |
| Daemon-crash survival (own systemd scope) | `processes.ts:62-80` | Rex hosts the process | covered |
| Leftover-process cleanup after leader exit | `engine.ts:3616-3679`, `cleanup.ts` | missing | **gap**: Rex block close does not sweep children |

### Coordination
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Fleet board and server admission | `admission-board.ts:12-237`; `delegate-admission.ts:87,489` | missing; Rex returns before `engine.launch` | **gap** |
| Machine capacity and memory-pressure hold | `queue.ts:30,95,110,126`; `engine.ts:2094` | missing | retire as a gate (readings are advisory since D17/D18); the board still needs Rex Executions: **gap** |
| Slots and heavy-job queue | `queue.ts:339` `HeavyQueue` | n/a | retire: heavy jobs are not delegations; see PROJ-1003 scope |
| Target-machine resolution and remote-daemon holds | `delegate-admission.ts:226,411` | `machine` option, `rex-runner.ts` (`onMachine`) | covered for placement; holds are **gap** |
| Claims (`claims.wait`) | `index.ts:1118`, `claim-command.ts` | n/a (agent-side, independent of runtime) | covered |

### Recovery
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Restart as a new attempt | `restart-command.ts:164` | `restart-command.ts:305-350` (Rex branch); `rex-forwarder.ts` attempt labels `#n` | covered |
| Fresh-shell detection after Rex restore | n/a | `rex-forwarder.ts` (pid mismatch → terminal); `restart-command.ts:87` | covered |
| Orphan sweep | `engine.ts:1111` `reconcileOrphanedSessions` (skips Rex) | `rex-forwarder.ts` `reconcile` (block missing → `lost`, host/server restart detail) | covered |
| Binding retry | `delegations.ts:1235-1265` | `rex-recipe-launcher.ts` `recordRexBinding` (500/2000/5000 ms) | covered |
| Daemon restart adoption | `engine.ts` journal/state | `rex-forwarder.json` state file, `rex-forwarder.ts` `load/save` | covered |
| Recovery report on lost worker | `recovery-report.ts`; `engine.ts:4229-4314` | missing for Rex (forwarder sends `lost`, no report) | **gap** |
| Resume (`resume`, `resume-command.ts`) | `command-channel.ts:402`, `resume.ts` | missing | **gap** |
| Reparent | `reparent-command.ts` | n/a (Execution metadata) | covered |

### Evidence
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Execution record and runtime binding | `engine.ts` `queueRuntimeUpdate` | `rex-forwarder.ts` `recordStarted`; `rex-recipe-launcher.ts` | covered |
| Exit status and signal | `engine.ts:4042-4405`; `exit-reasons.ts`, `classify.ts` | `rex-forwarder.ts` `terminal` (exitCode, signal, terminationReason) | covered; `classify.ts` exit classes missing, see Route fallback above |
| Heartbeat | `heartbeat.ts:17`; `engine.ts:1086` | `rex-forwarder.ts` `adopt(..., heartbeat)` every 60 s, replace-key `heartbeat` | covered |
| Worker Report (`execution.report`) and file report | `worker-file-report.ts`; `engine.ts:4105` | agent calls `execution.report` itself; the file-report fallback is missing | **gap** (fallback only) |
| Live capture / observer tap | `delegations.ts:1285-1359`, `observer.ts` | missing for Rex | **gap** |
| Usage collection and cost | `usage-collector.ts`, `costs.ts` | missing | **gap** |
| Durable outbox | `outbox.ts` | forwarder uses `outbox.enqueue` | covered |
| Program status from Rex | n/a | `rex-forwarder.ts` `status` event | covered |

### Interaction
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Follow-up messages to a running worker | no launcher code or protocol message found (`agent-daemon/protocol.ts`, `command-channel.ts`) | no code | retire: the launcher never had one, so nothing is lost. Rex block input is a new feature, not parity |
| Attach to a running worker | PID registry attach `engine.ts:3228`, `index.ts:1038` (`rex.register`) | `rex-forwarder.ts` `register` (adopt a user terminal via hook) | covered |
| Terminal view of the worker | tmux/process log tail `process-log-tail` | Rex block is the terminal (`--keep-open`) | covered |

### Compatibility
| Capability | Launcher | Rex | Verdict |
|---|---|---|---|
| Rex runtime | `delegations.ts:1178` | the Rex files above | covered |
| T3 agent tools | `daemon/runtimes/t3.ts`, `delegations.ts:960-1020`, `cancelT3Delegation` `index.ts:847` | n/a | **gap** if PROJ-1003 removes `delegations.ts`: T3 launch shares the preamble and token code |
| Direct shell (`--runtime none`) | `delegations.ts:1285+` process path via `engine.launch`; hint `rex-runner.ts` `REX_UNAVAILABLE_HINT` | n/a | **gap**: the Rex failure hint tells the user to fall back to the process path PROJ-1003 deletes. Either keep a process path or retire the hint and the `none` option |
| Offline executions | `offline-launch.ts`, `offline-executions.ts`; `index.ts:538` Rex offline sync | forwarder handles `offline-` labels | covered |

## Gaps to file (from the table)

Blocking PROJ-1003, in dependency order:
1. **Cancel for Rex Executions.** Server cancel and `eight76 cancel` must close the block and end the Execution. Today they return false.
2. **Maximum runtime for Rex.** Set a deadline at launch and enforce it, or document that Rex ignores it.
3. **A launch owner outside `delegations.ts`.** Authorization (`delegation-access`), token issue and refresh, Brief preamble, prompt guard, route and effort resolution, model and login checks, `PROJECTS_*` env and child env hygiene. Rex needs these before its `runInRex` call.
4. **Worktree and git env** (`worktree.ts`, `git-env.ts`) reachable from the Rex launch.
5. **Fleet board and admission records for Rex Executions** (`admission-board.ts`, `delegate-admission.ts`), without the removed gating.
6. **Rex exit handling parity.** Exit classification, route suspension, automatic single fallback, recovery report on `lost`.
7. **Leftover-process cleanup** after a Rex block closes.
8. **Worker file-report fallback, observer tap and usage collection** for Rex workers.
9. **Resume** (`resume-command.ts`) for Rex.
10. **T3 and `--runtime none`:** decide, then either keep a small process/T3 launch path or retire both.

## Part B

The brief asked for `sdk/src/runtime/capabilities.ts`. That file already exists: it holds the observer capability contract (`computeObserverHealth`, `mergeCapabilities`), with tests and the `./runtime/capabilities` export. I overwrote it by mistake, restored it with `git checkout`, and confirmed `git status` shows it unmodified.

The new module is `sdk/src/runtime/delegation-capabilities.ts`.
- `RuntimeDelegationCapabilities`: booleans for `supported`, `launch`, `cancel`, `maxRuntime`, `memoryCap`, `privateEnvFile`, `isolatedWorktree`, `queueAdmission`, `restartAttempts`, `orphanSweep`, `bindingRetry`, `exitStatus`, `heartbeat`, `followUpMessages`, `attach`, plus `maxRuntimeLimitMs: number | null`. No version field.
- `readRuntimeDelegationCapabilities(probe)` takes `{ kind, version?, apiRevision?, healthy? }`. `rex` is supported only for `1.0.x` and API revision 31, the same check as `cli/src/runtimes/rex-config.ts`. An unsupported, unhealthy, missing or unknown runtime returns all false. Each call returns a fresh object.
- Capability values come from the wiring found in this audit: Rex has `memoryCap`, `restartAttempts` and `bindingRetry`, and has no `cancel`, `maxRuntime` or `queueAdmission`. When gaps 1 and 2 land, flip those values and their test.
- The `sdk` cannot import `cli/src/runtimes/rex-config.ts`, so the version rule is duplicated in `delegation-capabilities.ts`. Moving `supportedRex` into the `sdk` and importing it from the CLI would remove the duplicate.
- Exported the way siblings are: `./runtime/delegation-capabilities` in `sdk/package.json` and `sdk/public-exports.json`.
- Tests: `sdk/src/runtime/delegation-capabilities.test.ts`.

Checks run in `sdk/`:
- `pnpm exec vitest run src/runtime`: 17 files, 155 tests passed. Earlier I also ran `src/boundaries.test.ts` and `src/publication.test.ts` with it, and they passed (19 files, 171 tests).
- `pnpm exec tsc --noEmit`: clean.

I did not run the CLI tests or the sdk package verification script (`scripts/verify-sdk-package.mjs`), and I did not file Issues.
