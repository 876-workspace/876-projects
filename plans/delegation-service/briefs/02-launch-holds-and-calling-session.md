# Launch holds for machine safety only, and launches without a calling session

Issue: PROJ-282
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decisions: D03, D04 in `plans/delegation-service/decisions/`. Phase 1 already changed `parseDelegateArgs` and
profile resolution in the same files; build on it.
Another worker edits `cli/src/end-reason.ts` and adds `sdk/src/ai-catalog/seed/harnesses/failure-messages.ts`
at the same time. Do not edit those files.

Read `AGENTS.md` first.

## Objective

`eight76 delegate` launches unless machine safety stops it. Missing or wrong parents and fair-share or slot
counts produce warnings, not refusals or holds.

## Current code

- `commandDelegateInner` (`cli/src/cli.ts`, about lines 1312 to 1460): `resolveCallingExecutionId`
  (`cli/src/daemon/commands.ts`, line 398), then the native session binding; with neither it returns
  `No calling execution found. Call projects_session start and retry, or pass --parent <executionId>.`
  with exit code 2. A `--parent` is used as given; `resolveLaunchCapabilities`
  (`cli/src/daemon/delegations.ts`, line 114) fails with `The launcher credential does not authorize this
  delegation.` when it does not match the delegation token.
- `evaluateMachineAdmission` (`cli/src/daemon/delegate-admission.ts`, about lines 97 to 197) returns
  `queued` for `DEPENDENCY_PENDING`, `FAIR_SHARE`, `MEMORY_PRESSURE`, `MACHINE_AT_CAPACITY` and
  `INSUFFICIENT_MEMORY`, and `rejected` for offline and draining machines.
- The same rules also exist in `cli/src/daemon/engine.ts`, `cli/src/daemon/admission-board.ts`,
  `sdk/src/execution-requests.ts` and `apps/api/src/modules/execution-requests/execution-request.policy.ts`
  (search for `FAIR_SHARE` and `MACHINE_AT_CAPACITY`).

## Target shape

1. **Holds (D03).**

   | Condition | Today | Target |
   | --- | --- | --- |
   | machine offline / draining | rejected | rejected |
   | `--after` dependency pending | queued | queued |
   | memory pressure at or over the limit | queued | queued |
   | available memory under required | queued | queued |
   | orchestrator already has a queued request | queued `FAIR_SHARE` | admitted, warning `FAIR_SHARE` |
   | workers at the machine's slot limit | queued `MACHINE_AT_CAPACITY` | admitted, warning `MACHINE_AT_CAPACITY` |
   | account quota low or exhausted | warning | warning, unchanged |

   Apply the same table in every place listed above, so the CLI preview, the daemon queue and the server
   policy agree. Add `warnings: { code, message }[]` to the admission result where it is returned
   (`LaunchAdmission` and the server response type); keep `numbers.workers`, `maxWorkers` and
   `orchestratorQueued`. `delegate` prints each warning on its own line and includes them in `--json`.
2. **Parent resolution (D04).**

   | Situation | Target |
   | --- | --- |
   | `--parent` given, exists and is active | use it |
   | `--parent` given, not found or ended | warning `Parent <id> not found or ended; using <resolved>.`, continue with the chain below |
   | environment or native session resolves | use it (as today) |
   | nothing resolves, Projects reachable | start an orchestrator session for the caller with `agentSessions` (the call behind `projects_session start`), on the Brief's Issue or `--issue`, titled from the Brief, and use it as the parent; warning `No calling session; started <id> for this launch.` |
   | nothing resolves, Projects unreachable | offline launch, as today |

   When `resolveLaunchCapabilities` fails because the token's execution differs from the parent chosen
   here, use the token's own execution as the parent with a warning instead of failing. Refuse only for an
   API refusal of the credential itself (`401`, `403`).
   Print the parent used and how it was found in normal and `--json` output (`parent: { id, source }` with
   source `flag`, `environment`, `native-session`, `started`).
3. **Quota wording.** `quotaCheckIn` text is not changed here. In `delegate` output, a low-quota warning
   ends with `launching anyway`, never suggests another harness.

## Constraints

- No compatibility shims: drop the hold branches, do not keep them behind a flag.
- Keep `PROJECTS_DELEGATION_TOKEN` grant checks for `--grant` and orchestrator role launches.
- `fix/fleet-execution-state` (unmerged) also edits `execution-request.policy.ts` and `queue.ts`; keep
  your change to the hold rules so the later merge is a small conflict.

## Out of scope

Launch confirmation (Phase 5) and fleet output.

## Verification

- Unit tests for each table row in the CLI, daemon and server policy tests that cover admission today
  (`delegate-admission`, `engine-admission`, `queue-admission`, `execution-request.policy`,
  `sdk/src/execution-requests.test.ts`), and for each parent row in `delegate-cli.test.ts` or
  `calling-execution.test.ts`.
- Run those files with `pnpm --dir cli exec vitest run <files>`, `pnpm --dir sdk exec vitest run src/execution-requests.test.ts`,
  `pnpm --dir apps/api exec vitest run src/modules/execution-requests --config vitest.config.ts`, and typecheck
  `cli`, `sdk` and `apps/api`. Report the commands and results, including tests that fail on `main` too.

## Deliverables

Code, tests and the Execution Report.
