---
brief: 09b-daemon-changes-and-commits
status: complete
result: Daemon enqueues changes outbox operations upon process finalization, and eight76 commits record attributes commits to runs.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:45:43Z
ended: 2026-11-09T21:58:30Z
attempt: 1
---

# Phase 9b report: Daemon posts each Execution's changes; `eight76 commits record`

## Outcome

Implemented daemon execution changes posting and the `eight76 commits record` CLI command.
Whenever a watched or managed execution exits in a git repository, the daemon now captures the diff against baseline and enqueues a `changes` outbox operation to `DAEMON_ENDPOINTS.changes` with up to 2000 modified paths and repository remote URL.
The CLI `commits record [<sha>] --run <runId>` parses commit metadata and status changes via `git show` and records the commit in 876 Projects with exact agent-facing runtime messages.
All touched daemon, commits, and SDK unit tests pass with clean CLI typecheck and ESLint verification.

## Changes

| Path | Change |
| ---- | ------ |
| `cli/src/daemon/baseline.ts` | Exported `remoteUrl(root: string)` to query git remote origin URL |
| `cli/src/daemon/baseline.test.ts` | Added unit tests verifying `remoteUrl` with configured remote, no remote, and non-git dirs |
| `cli/src/daemon/outbox.ts` | Added `{ kind: 'changes'; body: object }` to `OutboxOp` union |
| `sdk/src/agent-daemon/http-api.ts` | Added `changes` URL generator to `DAEMON_ENDPOINTS` |
| `sdk/src/agent-daemon/http-api.test.ts` | Added unit tests verifying `DAEMON_ENDPOINTS.changes` URI encoding |
| `cli/src/daemon/api.ts` | Restructured `deliver(op)` into a switch mapping `changes` to `DAEMON_ENDPOINTS.changes` |
| `cli/src/daemon/api.test.ts` | Added unit tests for `deliver` verifying `changes` endpoint and preserving other kinds |
| `cli/src/daemon/engine.ts` | Added `changes` outbox operation enqueuing in `finalize` before recovery report |
| `cli/src/daemon/engine-finalize.test.ts` | Added unit tests for `finalize` checking capped paths (2000), worker report presence, and baseline absence |
| `cli/src/commits.ts` | Implemented `recordCommitCommand` parsing `git show` name-status and calling SDK `recordCommit` |
| `cli/src/commits.test.ts` | Added unit tests for `recordCommitCommand` testing success, missing `--run`, no credentials, and API error |
| `cli/src/cli.ts` | Added `commits record` dispatch and help line in `usage` |
| `cli/src/cli.test.ts` | Added CLI dispatch and usage tests for `commits record` |
| `cli/README.md` | Documented `eight76 commits record` command syntax and purpose |

## Contracts added or changed

- `DAEMON_ENDPOINTS.changes`: `(executionId: string) => /delivery/executions/${encodeURIComponent(executionId)}/changes`
- `OutboxOp`: added `| { kind: 'changes'; body: object }`
- CLI command: `eight76 commits record [<sha>] --run <runId>`

## Decisions taken and deviations

- In `cli/src/daemon/engine.ts`, paths recorded in the `changes` outbox payload have `status: 'modified'`, because the daemon's baseline diff computes touched paths without differentiating add, delete, or rename.
- In `cli/src/commits.ts`, if `--no-renames` is used in git show, status `M`, `A`, and `D` are mapped to `modified`, `added`, and `deleted`; rename detection handling is also provided in case formatted renames are passed.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/agent-daemon` | 4 test files passed (16 tests) | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/baseline.test.ts src/daemon/api.test.ts src/daemon/engine-finalize.test.ts src/commits.test.ts src/cli.test.ts` | 5 test files passed (30 tests) | Observed |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean (exit code 0) | Observed |
| `pnpm exec eslint cli/src/daemon/baseline.ts cli/src/daemon/baseline.test.ts cli/src/daemon/outbox.ts sdk/src/agent-daemon/http-api.ts sdk/src/agent-daemon/http-api.test.ts cli/src/daemon/api.ts cli/src/daemon/api.test.ts cli/src/daemon/engine.ts cli/src/daemon/engine-finalize.test.ts cli/src/commits.ts cli/src/commits.test.ts cli/src/cli.ts cli/src/cli.test.ts` | Clean (exit code 0) | Observed |
| `pnpm exec prettier --write cli/src/daemon/baseline.ts cli/src/daemon/baseline.test.ts cli/src/daemon/outbox.ts sdk/src/agent-daemon/http-api.ts sdk/src/agent-daemon/http-api.test.ts cli/src/daemon/api.ts cli/src/daemon/api.test.ts cli/src/daemon/engine.ts cli/src/daemon/engine-finalize.test.ts cli/src/commits.ts cli/src/commits.test.ts cli/src/cli.ts cli/src/cli.test.ts cli/README.md` | Clean (exit code 0) | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- Status in the daemon's baseline diff is always `modified` as specified in step 5 of the brief.
- `eight76 commits record` is ready for orchestrators to attribute commits to Runs.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
F01 — `daemon.integration.test.ts` failed twice under host load (`ENOTEMPTY` while removing the temporary daemon directory) and passed 12 of 12 on two quiet reruns · minor · environment · cause: unknown (cleanup race while the daemon still writes; not caused by the new outbox enqueue as far as observed). No fix now; revisit if it repeats on a quiet host.
Checks: `vitest run src/daemon src/commits` (cli) — 153 passed, 2 flaky failures under load, 12/12 on two quiet reruns of the integration file — observed; `vitest run src/agent-daemon` (sdk) — 16 passed — observed; cli `tsc` — not run (host limit)
