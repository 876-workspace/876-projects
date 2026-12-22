# Land the ten finished fixes waiting in open pull requests

## Summary

All ten fixes (pull requests 509, 510, 513, 506, 516, 533, 534, 526, 537 and 538)
are applied together on `fix/pending-fleet-and-session-fixes`. The changes are
staged and not committed.

Reviewing them turned up defects that are now fixed, most of them with a failing
test first: a user's own branch could be deleted by worker cleanup, parallel
workers could be hidden from the live view as if they had been replaced, the live
view showed machine and account details to members who should not see them, and
worker prompt files could be left behind.

No test fails on the branch because of this work, as far as the comparison with
`main` shows. The CLI, API, MCP and SDK suites each still have failures that also
happen on `main`, and a few CLI daemon tests fail intermittently on both.

## Changes

### PROJ-1084: Run steps in the session list (pull request 509)

- Cause: every listed session carried every Run step, so the list grew with each
  session and roots showed steps as planned long after the work had moved on.
- Fix: the list no longer carries Run steps. A worker's step comes from its own
  step, or else from its Brief's step.

### PROJ-1085: One agent listed several times (pull request 510)

- Cause: earlier copies of a conversation and relaunches stayed listed with
  nothing saying which one replaced which.
- Fix: an earlier Execution is marked `replacedBy` and left out of the running
  list.
- Defect fixed: parallel workers sharing a task, or a reviewer following an
  implementer on the same Brief, were marked as replaced and could be hidden. A
  worker that completed or is still working is no longer replaced by another one
  doing the same work.
- Defect fixed: hiding a replaced copy also hid that copy's live workers. A
  replaced copy with an unended descendant now stays listed.

### PROJ-1086: Compact live view (pull request 513)

- Cause: agents could only read the live view through `session.list`, which was
  large and left out harness, model, effort, machine and parent.
- Fix: one orchestrator and worker tree, served by the API, the SDK,
  `eight76 live` and the `session.live` MCP tool.
- Defect fixed: a session with no owning user showed its machine, account and
  runtime to any member. Those details now go only to the session's owner,
  organization owners and admins, and service credentials.
- Defect fixed: a replaced orchestrator with running workers was dropped from the
  tree along with the workers.

### PROJ-1081: Calling sessions and refused workers (pull request 506)

- Cause: a caller known only through its hook session was refused a launch, and a
  refused or failed launch left the worker open.
- Fix: the launch now finds the caller's open hook session. `main` already ends a
  refused or failed worker on every path (as `startup_failed`), so that behaviour
  was kept and the pull request's second way of ending a worker was not added.
- The rule from pull request 530 is unchanged: a hooked caller never takes the
  Brief's Issue.
- The unreachable calling-session code was removed. This includes a newer
  fallback on `main` that could only run from that unreachable code.

### PROJ-1104: Leftover worktrees from failed workers (pull request 516)

- Cause: a worker that ended before committing left its worktree and branch, so a
  relaunch on the same branch failed.
- Fix: a clean worktree with no commits is removed and the branch is recreated.
- Defect fixed: any local branch with no commits of its own could be deleted,
  including one a user created. A branch is now released only when 876 recorded
  that it created it in this repository, and every worktree holding it is also
  recorded and clean.
- Defect fixed: a worktree with a live process or a queued worker could be
  removed. If the process table cannot be read, the worktree counts as in use.
- Defect fixed: cleanup could delete an empty branch that was the only reference
  to the commit it started from.
- Tests cover a user's branch, a worktree checked out by hand, a live process, a
  queued worker and a branch that is the only reference.

### PROJ-1112: Worker prompts on the command line (pull request 533)

- Cause: prompts were passed as command arguments, visible to anyone listing
  processes.
- Fix: the prompt goes to the worker on stdin from a file readable only by its
  owner (mode 0600, in a 0700 folder), which the worker's wrapper removes before
  the harness starts.
- Defect fixed: the file was left behind when a launch failed. It is now removed
  on each launch failure path, including a restart that Projects refuses.
- Defect fixed: the six-hour sweep of credential files could delete a queued
  worker's prompt. Prompts now have their own folder and a seven-day limit.
- Defect fixed: recovery reports named `/bin/sh` as the harness.
- One existing restart test expected the prompt inside the command. It now reads
  the prompt from the file.

### PROJ-1114: Claim status on the Fleet board (pull request 534)

- Cause: the board showed every claim the same way, including claims of ended
  work.
- Fix: each claim shows its holder's execution state and age, and the board
  reconciles ended claims before reading.
- Defect fixed: the new import created a module load cycle that broke four
  session route tests. The delivery service now imports the reconcile function
  from the agent-sessions service file, and the board test mocks that file.

### PROJ-1097: Unexplained reached limits (pull request 526)

- Cause: nothing showed which reading said a limit was reached or what used the
  quota.
- Fix: `eight76 fleet status` prints the reading, the earlier reading and the
  Executions between them. The newer account grouping on `main` was kept.
- Defect fixed: the server's harness filter covers only root sessions, so worker
  usage was missed and reported as coming from outside 876.
- Defect fixed: the harness was taken from the first limit window instead of the
  window that was reached.

### PROJ-1120: Worker checks missing related tests (pull request 537)

- Cause: workers ran only the tests they thought of.
- Fix: `eight76 check --changed` runs related tests and typechecks for changed
  packages, and the worker instructions ask for it.

### PROJ-1119: Codex sign-in revoked by sharing (pull request 538)

- Cause: copying Codex `auth.json` between machines lets one machine revoke the
  other's sign-in, and nothing said so.
- Fix: setup and `eight76 doctor` explain signing in on each machine, and a
  revoked token is recorded with the machine name and the recovery command.
  `main`'s newer rule, which records a refusal against one install and not the
  whole account, was kept and the new message was added to it.
- Defect fixed: `eight76 doctor` failed with "possible shared or copied
  auth.json" whenever a parent of the Codex folder was a symbolic link, such as a
  linked home folder. Only a link at `auth.json` or at the Codex folder counts
  now.

## How it works now

The live view lists each agent once, keeps parallel workers visible and shows
machine details only to people allowed to see them. Worker cleanup deletes only
worktrees and branches that 876 recorded creating. Delegated prompts travel
through an owner-only file instead of the command line.

## Contracts added or changed

- API: `GET /v1/organizations/:org/delivery/agent-sessions/live`, with `scope`
  and `machine` parameters.
- SDK: `agentSessions.live`, `toLiveView`, `AgentSession.replacedBy`, and `state`
  and `ageSeconds` on board claims. Listed sessions no longer carry `runSteps`.
- CLI: `eight76 live` and `eight76 check --changed`.
- MCP: the `session.live` operation.

## Changed files

73 files, staged.

- `apps/api/src/modules/agent-sessions/`: controller, routes, service, mapper,
  index and their tests.
- `apps/api/src/modules/delivery/`: execution request service and the fleet
  status access test.
- `apps/api/src/modules/execution-requests/` and `issue-claims/`: services and
  tests.
- `cli/`: `README.md`; `src/check.ts`, `live-command.ts`, `cli.ts`,
  `native-worker-command.ts`; `src/harnesses/worker-prompt-input.ts`;
  `src/runtimes/rex-runner.ts`; `src/integration/commands.ts` and `doctor.ts`;
  and in `src/daemon/`, `account-refusal`, `cleanup`, `delegations`, `engine`,
  `fleet-command`, `launch-recipe`, `launch/exit`, `launch/worker-prompt`,
  `limit-explanation`, `offline-launch`, `restart-command`, `resume-launch`,
  `resume`, `rex-recipe-launcher`, `run-command`, `usage-command` and `worktree`,
  with their tests.
- `mcp/src/`: `agent-session-tools.ts` and its test, `feature-policy.ts`,
  `operations/catalog.ts`, `tool-policy.ts`.
- `sdk/src/`: `live-view.ts`, `execution-requests.ts`, `machines.ts`,
  `index.ts`, `resources/agent-sessions.ts`, `types/agent-sessions.ts` and tests.
- `src/features/agents/presence/`: `adapter.ts`, `types.ts`.

## Verification

Test commands ran with the agent session's `PROJECTS_*` and harness variables
unset, because they change CLI test results. "`main`" means a copy of
`origin/main`.

| Check | Result | Observation |
| --- | --- | --- |
| Each pull request's test files, after applying it | Passed, except failures also on `main` | Observed |
| `vitest run` on `agent-sessions`, `execution-requests`, `issue-claims` and the fleet status access test (API) | 332 passed, 16 skipped | Observed |
| `pnpm --filter @876/projects-api exec vitest run` | 7627 passed, 90 failed, 467 skipped; the same 90 fail on `main` | Observed |
| `pnpm --filter @876/projects exec vitest run` | 2942 passed, 2 failed; the same 2 fail on `main` | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run` | 1239 passed, 17 failed; the same 17 fail on `main` | Observed |
| `pnpm --filter @876/agent-runtime exec vitest run` | Last run 2432 passed, 73 failed, 1 skipped; `main` 2388 passed, 76 failed | Observed |
| CLI failures seen only on the branch in the last full run (two) | One also fails on `main` when repeated; the other passed each time it ran alone | Observed |
| `src/daemon/commands.test.ts` and `daemon.integration.test.ts`, repeated | Intermittent failures on the branch and on `main` | Observed |
| Typecheck of `@876/projects`, `@876/projects-mcp`, `@876/agent-runtime` | Passed | Observed |
| `pnpm --filter @876/projects-api typecheck` | Passed with `--max-old-space-size=12288`; runs out of memory at the default, as on `main` | Observed |
| Web app `pnpm exec tsc --noEmit` | Passed | Observed |
| Web app presence tests | 221 passed | Observed |
| `pnpm check:architecture` | Passed | Observed |
| ESLint on changed files | 10 errors, the same as on `main` (`any` in `issue-claim.service.test.ts`) | Observed |
| Prettier on changed files | Files that were clean on `main` and new files are clean; files already unformatted on `main` were left alone | Observed |
| `git diff --cached --check` | Passed | Observed |
| Two-machine Codex sign-in, real provider turns, Windows | Not run | Not run |

The CLI failures shared with `main` include 39 in
`src/daemon/delegate-cli.test.ts`.

## Deviations and known limitations

Deviations:

- `git add` was used on resolved files, because the next cherry-pick cannot start
  while files are unmerged. The changes are therefore staged.
- `git cherry-pick --quit` was needed only after the first one; `--no-commit`
  left no state after the others.
- Pull request 506's way of ending a refused worker was not added (see
  PROJ-1081).
- The relaunch test from pull request 516 runs on Linux only, because a live
  process cannot be detected the same way elsewhere.
- This harness has no todo tool, so the plan was kept on the 876 session.

Known limitations:

- A service credential with no user sees every live agent's details.
- The live view reads 200 sessions before filtering to the caller's own.
- The active session count does not account for replaced copies.
- A Rex recipe worker still waiting on another has no process yet, so cleanup may
  not see its worktree as in use.
- Worktrees created before this change have no recorded start commit, and plan
  files restored into a worktree keep it from being released.
- A printed native or recipe command works once. A prompt for a command that is
  never run stays for up to seven days.
- A Rex launch aimed at another machine would not find its prompt file there.
  Nothing found in the code does this today.
- A limit explanation reads the newest 200 root sessions, and Executions do not
  record which account they used.
- Worker instructions ask for `eight76 check` even in repositories that do not
  use pnpm, where it only reports a failure.
- The doctor's sign-in check compares file links and modification times, so a
  copy with a changed time or in an unreported folder goes unnoticed.
- The fleet quota text still shows one install's sign-in refusal against the
  whole account, as on `main`.
- The SDK now requires `state` and `ageSeconds` on board claims, so it needs the
  matching API.
- 876 did not show project or Run detail to the delegated credential.

## Follow-up actions

- The orchestrator reviews the staged changes, then commits, pushes and merges.
- The test failures and the API typecheck memory use on `main` remain to be
  dealt with.
