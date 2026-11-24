# Phase 1: Workers survive, queue and report correctly

## Outcome

Partly complete. PROJ-111, 112, 113, 114, 128, 131, 136, 138 and 159 are implemented and unit tested. PROJ-119 (one worker per account) was dropped by the owner and not built. The live checks on foxy-boxy are for the orchestrator. Nothing was built, restarted or committed.

## Work performed

- **PROJ-136, `--after` ignored.** Cause: `--after` was stored on the runtime binding metadata when the delegation was created, but `startDelegation` never read it back, so `engine.launch` never got `after`. The engine's queue already holds a launch until the named executions are finalized. The daemon now reads the stored list through `delegations.list` and passes it to `engine.launch`, so the CLI, `run` and MCP start paths are all covered with no change to MCP. A failed read refuses the start rather than launching early.
- **PROJ-111, admission.** The memory floor already existed. Added a per-machine worker cap (`maxWorkers` in `~/.876/machine.json`, default half the cores and 2 GB of RAM each, passed only by the installed daemon) and a memory reserve for workers started in the last 60 s. A queued launch carries its reason (`1 workers running, this machine allows 1`); `delegation.start` returns it as `queuedReason` and `eight76 delegate` prints it. Heavy checks stay behind the existing heavy lock, which was not touched.
- **PROJ-112, survive and lost.**
  - `service.ts`: the systemd unit now has `Restart=always`, `KillMode=process` and `UnsetEnvironment` for session variables; the launchd plist keeps the job alive.
  - `processes.ts`: `scopedWorkerCommand` and `detectScopeSupport` wrap each worker in `systemd-run --scope --unit=eight76-worker-<id>` (system manager for root, user manager otherwise). It is on only when the installed daemon runs (`eight76 daemon run` sets `workerScopes`), so tests spawn plain processes.
  - `classify.ts`: a managed worker whose exit nobody saw and that filed no report and did no work is now `lost`, not a clean exit. A daemon restart keeps a surviving worker and marks it lost when it dies (engine test with a real process).
- **PROJ-128, startup failures.**
  - `ensureDaemon` and `eight76 daemon run` strip session variables (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `PROJECTS_EXECUTION_ID` and the other session-scoped names, `CLAUDE_CODE_*`). The list is `SESSION_ENV_NAMES` in `sdk/src/agent-daemon/clean-env.ts`.
  - A worker seen changing files or writing its report file leaves `starting` (a `running` update is sent) and ends `exited`, not `startup_failed`. A clean exit after the startup window counts too.
  - The recovery report now includes what the worker wrote to its report file, redacted.
  - Preflight warns when a Claude profile's config directory and the project `.mcp.json` register no 876 MCP server (`claudeProfileMissingMcp`).
- **PROJ-113, worker reads.** Token issuance now fills `readIssueIds` with the Run's Issue plus the Issues linked to the Brief's plan phase (`listBriefPhaseIssueIds`, tenant scoped). Authorization already honoured `readIssueIds`. They are read only: the existing test confirms `PATCH` on a listed Issue is refused.
- **PROJ-114 and 138.** `DelegationStatus` gains `pendingQuestions` (request id, capability, Issue, reason and the answering command) and `after`. `eight76 children` lines now start with the execution ID, put the task in its own `task <id>` column, and print each question with `answer: access_request.grant requestId=<id> approve=true (or approve=false to deny)`.
- **PROJ-131, open tasks.** Finalizing as `completed` as a human, a server-side actor, or with the new `recordOpenTasksUnfinished` body flag closes open semantic tasks as canceled with the reason "Left open by a worker when the Run finished." and records them in the finalization's `unresolvedWorkSnapshot.tasks`. `plan.reconcile` sets the flag. An agent finalization without the flag is still blocked.
- **PROJ-159, agy refused with Gemini at 94%.** See the section below.

## PROJ-159 cause and fix

What the code shows, with no live ledger to inspect (the event was on foxy-boxy):

1. A refusal built on an estimate was never checked against a live reading. `evaluate` in `usage-preflight.ts` returned `exhausted` as soon as the ledger or a route suspension said so ("an exhausted bucket is never read again before its reset"). A `weekly~` row has `windowMinutes: null` and provenance `error`: it comes from a failed worker's error text, with the window guessed from the reset time. The route suspension is written from the same text. Nothing could clear either until the guessed reset time passed.
2. Even a reading taken later did not override the estimate. `bucketStatus` let any exhausted row with a future reset win, whatever its provenance or age.
3. The error is charged to the bucket of the launch model (`quota-parsers.ts`). The agy 429 can come from a Claude or GPT model used inside a Gemini run, and the text can name it ("quota reached for Claude Sonnet 5.5"). The recorded reset (11-28T11:01Z) is 2 minutes from the Claude/GPT bucket's reset (10:59Z), which fits a Claude/GPT exhaustion charged to Gemini. I could not confirm this from a ledger; it is an inference.

Fixes:
- `bucketStatus` drops estimate rows (`error`, `inferred`, or a probe that named no window) older than a live reading (`reader`, `reported`, `t3`) of the same bucket.
- `evaluate` now runs the harness's turn-free reader before honouring a refusal that rests on an estimate or a quota suspension. If the live reading says the model's own bucket is available, it wins and the launch goes. If it says exhausted, the launch is refused with the reading's reset, not the estimate's. If nothing can be read, the refusal stands.
- `parseHarnessEnd` charges the bucket of the model the error names when it names one, else the launch model.

Regression tests, `cli/src/daemon/usage-agy-buckets.test.ts`, using a real two-bucket agy `/usage` JSON (Claude and GPT at 0%, resets 2026-11-28T10:59Z; Gemini at 94%, resets 2026-11-30T20:25Z):
- A stale `weekly~` Gemini estimate does not refuse a `gemini-4-neon-xhigh` launch.
- A quota route suspension made from that estimate does not refuse it either.
- The Claude/GPT bucket is still refused by the same reading.
- A genuinely exhausted Gemini bucket (remaining 0) is still refused, with the reading's 2026-11-30T20:25Z reset and no `~`.
- With the live read failing, the estimate refusal stands.
- Without the fix, three of these tests fail (checked by disabling the new branch).
- `quota-parsers.test.ts` covers the named-model bucket.

## Changes

API (`apps/api/src/modules/delivery/`):
- `delivery.delegation-service.ts`, `delivery.repository.ts`: `readIssueIds` at issuance, `listBriefPhaseIssueIds`, pending question fields on the delegation snapshot.
- `delivery.finalization-service.ts`, `delivery.schemas.ts`, `delivery.plan-reconcile.ts`: open tasks closed as unfinished.
- Tests: `__tests__/delivery.delegation.test.ts`, `__tests__/delivery.worker-session-authorization.test.ts`, new `__tests__/delivery.finalization-open-tasks.test.ts`.
- `delivery.worker-authorization.ts` shows as modified in git but was not edited by me.

SDK:
- `sdk/src/delegations.ts`: `pendingQuestions`, `after`, `answerAccessRequestCommand`.
- `sdk/src/agent-daemon/format.ts` and `format.test.ts`, `protocol.ts` (`queuedReason`), `client.ts`, `index.ts`.
- New `clean-env.ts` and `clean-env.test.ts`.
- `sdk/src/delegations.test.ts`.

CLI:
- `cli/src/cli.ts`: prints the queued reason.
- `cli/src/daemon/`: `queue.ts`, `engine.ts`, `machine.ts`, `index.ts`, `commands.ts`, `delegations.ts`, `classify.ts`, `processes.ts`, `service.ts`, `recovery-report.ts`, `preflight.ts`, `usage-ledger.ts`, `usage-preflight.ts`, `quota-parsers.ts`.
- Tests: `classify.test.ts`, `engine.test.ts`, `delegations.test.ts`, `queue-admission.test.ts`, `service.test.ts`, `recovery-report.test.ts`, `quota-parsers.test.ts`, and new `processes.test.ts`, `claude-profile-mcp.test.ts`, `usage-agy-buckets.test.ts`.

Not edited: `scripts/fleet-reap`, PROJ-119 code. An earlier PROJ-111 edit to `queue.ts` was undone by hand when the scope was cut, then re-applied when 111 was reinstated; the final `decideAdmission` has the worker cap and reserve but no account rule.

## How it works now

- **Start of a worker:** `startDelegation` (`cli/src/daemon/delegations.ts`) reads `after`, then `engine.launch`. `admitQueued` in `engine.ts` calls `decideAdmission` in `queue.ts` (dependencies, then worker cap, then memory minus the reserve). Queued entries keep `queuedReason`. `spawn` gives the worker its own systemd scope when the daemon was started by `daemon run`.
- **Exit:** `finalizeEntry` computes `worked` and passes it to `classifyExit`. Unobserved exit with no report and no work gives `lost`; no connection but work gives `exited`.
- **Read access:** `issueDelegationToken` writes `readIssueIds`; `authorizeWorkerRequest` checks the claim.
- **Run completion:** `completeRun` in `delivery.finalization-service.ts`.
- **Usage:** `evaluate` in `usage-preflight.ts`, then `bucketStatus` in `usage-ledger.ts`. Start reading at `evaluate`.

## Contracts added or changed

- `delegation.start` result and `launch` result: `queuedReason?`.
- `DelegationStatus`: `after?`, `pendingQuestions?`.
- `ChildStatus`: `executionId`, `taskId` now `string | null`, `pendingQuestions?`.
- `CompleteRunBody`: `recordOpenTasksUnfinished?`.
- `MachineConfig`: `maxWorkers?`. `RunDaemonOptions` and `EngineOptions`: `workerScopes?`, `maxWorkers?`.
- Exports from `@876/projects/agent-daemon`: `cleanDaemonEnv`, `SESSION_ENV_NAMES`.

## Decisions taken and deviations

- Worker cap default is half the cores and 2 GB each; `maxWorkers` overrides it. The engine itself has no cap unless given one, so existing tests are unaffected.
- A dependency in `--after` that the daemon does not know is treated as finished (existing behaviour). A dependency on another machine, or older than 24 h, will not hold the worker.
- "Output" as evidence of work was not used: a failing harness also prints events. Evidence of work is changed files, a written report file, or a clean exit after the startup window.
- `readIssueIds` takes the Issues linked to the Brief's plan phase, because a Brief has no Issue list of its own. A Brief with no phase gets only the Run's Issue.
- The `--grant issue.read` option was not built (marked optional).

## Verification

- `cli` vitest, one file at a time, all passed: `classify`, `engine` (27), `delegations` (31), `preflight` (29), `delegate-cli`, `commands`, `recovery-report` (6), `daemon.integration` (12), `machine`, `queue` (27), `queue-admission` (6), `quota-parsers` (39), `usage-preflight` (16), `usage-probe`, `usage-readers`, `usage-agy-buckets` (6), `processes`, `service`, `claude-profile-mcp`.
- `sdk` vitest: `agent-daemon/format.test.ts`, `agent-daemon/clean-env.test.ts`, `delegations.test.ts` passed.
- `apps/api` vitest: `delivery.worker-session-authorization` (29, includes the negative read test), `delivery.delegation` (30), `delivery.finalization-open-tasks` (2), `delivery.plan-reconcile` (30), `delivery.run-finalize` (16), `delivery.completion` (53) passed.
- `tsc --noEmit` (4 GB heap): `cli` exit 0, `sdk` exit 0. `apps/api` exits 2 with 254 errors. The ones I looked at in delivery files (`delivery.repository.ts` lines 3494, 3592, 3941; `delivery.worker-session-authorization.test.ts` lines 755, 771; the `*.integration.test.ts` files) are on lines I did not edit. The one error in my own test (`delivery.delegation.test.ts`) was fixed and re-run. Not re-run after that fix.
- Not run: live foxy-boxy checks (cap reached queues, daemon killed and worker survives, worker killed shows lost), the `systemd-run` path on a real machine, `eight76 daemon install` of the new unit, DB integration tests.

## Out-of-scope edits

None by me. The git tree also holds other workers' edits (docs, mcp, src).

## Not done

- PROJ-119: an agy account busy message and free alternative. Dropped by the owner.
- `eight76 doctor` and `fleet` headroom per machine (PROJ-111 bullet 3).
- `delegate.wait` text lines in `mcp/src/delegate-tools.ts` still print only "next: answer question"; the JSON status now carries `pendingQuestions`, so the file needs a line formatter (out of my scope).
- A reinstall of the systemd unit is needed on each machine for `KillMode=process` and `Restart=always` to apply, and a daemon restart for worker scopes.

## Notes for the orchestrator

- Rebuild and restart the daemon yourself (`pnpm agent-tools:build`, `eight76 daemon install`, restart): I did not.
- On first launch after the restart, queued launches are lost as before when the daemon stops (queued entries are marked lost on start); running workers now survive.
- If foxy-boxy still refuses an agy launch after this, check `~/.876/daemon/usage.json` for rows with provenance `error` and the fleet route-health record for the gemini bucket; the new check reads live `/usage` first and only a live reading can override it.
- No execution ID: the Brief join warned "could not complete the Brief join" and `attempts` is empty, so I could not submit `execution.report`. The report is at this path; please submit it or give me the ID.
