# Cleanup of idle agent processes

## Objective

Processes that agents leave behind are ended, by proof of who owns them and that nobody uses them.

## Scope

- `cli/src/daemon/cleanup.ts` (`decideOrphans`, `sweepLeftovers`, `stopCandidates`, `CleanupService`), its stop rules, `cli/src/daemon/agy-hub-cleanup.test.ts`
- `cli/src/daemon/lock.ts` and `index.ts`, for a second daemon
- `sdk/src/machines.ts` (`stopCandidateSchema`, `cleanupReportSchema`)

## Requirements

### 1. What stays today

Read the current rules first, and write in the report which of these cases they already cover. Add only what is missing.

| Case | Proof that is needed | Action |
| --- | --- | --- |
| Child of a worker that ended | The scope or the process group of the worker, and its end | End it |
| `opencode serve` without a client | Started by a worker that ended, or no connection and no busy session for 30 minutes | End its sessions, then the process |
| Antigravity hub or language server | No `agy` process uses it, and no activity for 30 minutes | End it |
| Bare agent at its prompt | Started by 876, and its session ended | End it |
| MCP server | Its parent is gone | End it |
| Development server | Started by a worker that ended | End it after 10 minutes |
| Development server started by a person | | Never |
| Second 876 daemon | It does not hold `daemon.lock`, and has no worker | End it |
| Scope `876-heavy-*` without a process | | Remove it |
| Database, SSH, Docker, a service of systemd | | Never |

"No activity" means no processor time and no change in connections, measured with `IdleTracker`.

### 2. Rules

- Never decide by a name alone. Each action names its proof in the cleanup report.
- Read the start time of the process again right before the signal.
- SIGTERM first, SIGKILL after the existing grace time.
- A process with an unknown owner is listed as a proposal, and never ended.

### 3. Worktrees

`classifyWorktree` stays as it is: only merged and clean ones are removed. Add one case to the report of a machine: a worktree with uncommitted changes whose session ended more than 24 hours ago, with its path, branch and last session.

### 4. Modes

| Mode | Cleanup |
| --- | --- |
| `off` | As today |
| `watch` | The new cases are listed as proposals |
| `on` | The new cases are carried out |

## Constraints

- Nothing is ended because of its memory. That is the task of Phase 2.

## Out of scope

Removing worktrees with changes, and restarting sessions.

## Verification

- A test for each row of the table that adds a rule, with a process table as the other cleanup tests use. Include a process id that was reused, and a development server of a person.
- The tests of `cleanup` and `lock`, and the typecheck of `cli`.

## Deliverables

The code, a changeset, and `reports/09-idle-process-cleanup.md`.
