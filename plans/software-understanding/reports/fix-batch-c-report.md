# Fix Batch C — Daemon and CLI Reliability Fixes

**Brief:** `fix-these-876-projects-issues-in-the-daemon-and-1a889426e8` (`impbrf_fb1b51bc3b3f43219970fe1a889426e8`)
**Execution:** `agex_a759948d88f64d7389443ac1076008fd`
**Scope:** `cli/**`, `sdk/src/agent-daemon/**`, `sdk/src/delegations.ts`, `plans/software-understanding/reports/fix-batch-c-report.md`

---

## Outcome

**Completed (in-scope daemon, CLI, and SDK fixes implemented and verified; out-of-scope API/MCP causes and proposed changes documented below).**

All eight assigned Issues (**PROJ-107**, **PROJ-108**, **PROJ-109**, **PROJ-115**, **PROJ-116**, **PROJ-117**, **PROJ-118**, **PROJ-160**) were investigated against the codebase. Every in-scope daemon/CLI/SDK bug was fixed with at least one dedicated unit/regression test per fix. Root causes that reside outside allowed scope (`apps/api/**` and `mcp/**`) were not edited and are documented with exact file/line references and proposed changes in **Not done** and **Notes for the orchestrator**.

Note on Issue lookup: `projects_read` for `PROJ-107`, `PROJ-108`, `PROJ-109`, `PROJ-115`, `PROJ-116`, `PROJ-117`, `PROJ-118`, and `PROJ-160` was refused (`not found` under the brief-scoped delegated credential); per the Brief, work proceeded from the Issue titles and direct inspection of the codebase.

---

## Work performed

### PROJ-107 — Closing an Issue ends live executions
- **Reproduced in daemon/CLI:**
  1. `cli/src/daemon/engine.ts`: Once a managed worker connected (`this.connected.has(entry.id)`), `watchStartup()` returned immediately and `poll()` never checked `api.session(entry.executionId)` again. If the server ended or cancelled an execution (e.g., Issue closed -> `endReason: { reason: 'auto-ended', detail: 'Issue closed' }`, `outcome: 'cancelled'`, or `processStatus: 'cancelled'`), the daemon kept running the worker indefinitely. `admitQueued()` also spawned queued entries without checking whether the server had already ended/cancelled them.
  2. `cli/src/daemon/commands.ts`: `terminalLine()` evaluated `session.processStatus ?? (session.endedAt ? 'exited' : null)`. When server reconciliation ended a session on a closed Issue without updating `executionRuntimeBinding.runtimeStatus`, `processStatus` stayed `'running'`/`'connected'` while `endedAt` was set, so `terminalLine()` returned `null`.
- **Fixed in scope:**
  - Added `serverCancellationReason(session)` in `cli/src/daemon/engine.ts` to recognize external server cancellation / auto-end (`processStatus === 'cancelled'`, `outcome === 'cancelled'`, `endReason.reason === 'canceled' | 'auto-ended'`) while never interrupting normal worker self-completion (`outcome: 'completed' | 'handed_off'`).
  - Added periodic `watchServerCancel()` polling (`timing.sessionPollMs`, default `15_000` ms) in `Engine.poll()`, wired cancellation checks into `watchStartup()`, and added a pre-spawn server-state check in `admitQueued()`.
  - Fixed `terminalLine()` in `cli/src/daemon/commands.ts` to treat `session.endedAt != null || session.state === 'ended'` as terminal even if `session.processStatus` is still a live state, mapping cancelled sessions to `'cancelled'` and others to `'exited'`.
- **Out-of-scope (`apps/api`) cause:** Documented in **Not done** (`issues.service.ts` eager cascade + `agent-session.repository.ts` `closed` predicate and `runtimeBinding` update).

### PROJ-108 — Daemon survives its starting session (remaining gaps after `5ed284fb`)
- **Checked what commit `5ed284fb` already fixed:** `Restart=always`, `KillMode=process`, `UnsetEnvironment=...` in `cli/src/daemon/service.ts`; `KeepAlive=true` in launchd plist; `cleanDaemonEnv` in `sdk/src/agent-daemon/clean-env.ts`; and `systemd-run --scope` wrapping for workers in `cli/src/daemon/processes.ts`.
- **Remaining gaps found and fixed in scope:**
  1. `sdk/src/agent-daemon/client.ts` (`ensureDaemon`): Spawned `[process.execPath, daemonEntry]` directly with `{ detached: true }`, which only calls `setsid()` and stays inside the starting SSH session or worker cgroup (`session-N.scope` / `eight76-worker-*.scope`). Added shared scope helper `sdk/src/agent-daemon/scope.ts` (`detectScopeSupport`, `scopedUnitCommand`) and `daemonSpawnCommand()` so `ensureDaemon()` wraps daemon startup in `systemd-run [--user] --scope --quiet --collect --unit=eight76-daemon-<suffix> --` when systemd scopes are available (skipping when `PROJECTS_DAEMON_DIR` is set for isolated test dirs unless overridden), with automatic fallback to direct detached `spawn` on `systemd-run` error or non-zero exit.
  2. `cli/src/daemon/commands.ts` (`daemon run`): Ignored `SIGHUP` for the daemon's lifetime (`process.on('SIGHUP', ...)` removed in `finally`) so terminal/session hangup cannot kill a daemon started without systemd.
  3. `cli/src/daemon/commands.ts` (`daemon start`): On Linux when an installed user unit (`~/.config/systemd/user/eight76-daemon.service`) exists and `PROJECTS_DAEMON_DIR` is unset, starts via `systemctl --user start eight76-daemon.service` before falling back to `ensureDaemon()`.
  4. `cli/src/daemon/service.ts` (`installService`): Runs `loginctl enable-linger <user>` (best-effort so non-logind environments do not fail install) so `systemd --user` survives SSH logout, and sets default `XDG_RUNTIME_DIR=/run/user/<uid>` in `execRunner` when unset and present.

### PROJ-109 — Executions end when process and daemon are gone
- **Reproduced in daemon:**
  1. `cli/src/daemon/engine.ts` (`scan()`): When a PID registry file in `~/.876/pids/<pid>.json` belonged to a dead process unknown to `this.state.entries`, `scan()` silently deleted the PID file and skipped finalizing `registered.executionId`, leaving the server Execution open.
  2. `cli/src/daemon/engine.ts` (`finalizeEntry()`): Guarded `end-session` enqueue with `if (session && session.endedAt === null && session.state !== 'ended')`. When `api.session()` transiently returned `null` during an outage/timeout, `end-session` was never enqueued into the durable outbox.
  3. Fresh/restarted daemon with missing journal/PID state had no reconciliation path for server-live executions still bound to its `machineId` whose PIDs had already exited.
- **Fixed in scope:**
  - In `Engine.scan()`: dead unknown PID registry entries carrying an `executionId` now check the API session and, when open (or unreachable), recover and finalize them as `lost` (`runtime-update` `lost`, recovery report if applicable, and `end-session`) via `recoverLostEntry()` before removing the PID file.
  - In `Engine.finalizeEntry()`: changed guard to `if (!session || (session.endedAt == null && session.state !== 'ended'))` so transient read failures still enqueue `end-session` for durable outbox delivery.
  - Added optional `liveSessions?()` on `DaemonApi` (`GET /delivery/agent-sessions?state=live&limit=200`) and `Engine.reconcileOrphanedSessions()` on `Engine.start()` to finalize dead non-T3 bindings belonging to `this.options.machineId` that are absent from the local journal/PID registry.
- **Out-of-scope (`apps/api`) cause:** Documented in **Not done** (`agent-session.repository.ts` `lostBinding` and `stale` reconciliation gaps + `listDelegations` not calling `reconcile`).

### PROJ-115 — Profiles checked before launch
- **Reproduced in CLI/daemon:**
  1. `eight76 delegate` (`cli/src/cli.ts`) and non-attach `eight76 run` (`cli/src/daemon/run-command.ts`) called `api.projects.delivery.delegations.create(...)` before checking whether the named local `--profile` existed or was valid, leaving orphan queued/`startup_failed` Executions on the server.
  2. `eight76 run --attach` only checked `stat(cwd)` and `findBinary()`, skipping access-mode, model-token, custom `HOME`, and `authCheck` validation.
  3. `launchOffline()` (`cli/src/daemon/offline-launch.ts`) skipped access-mode, model-token, custom `HOME`, and `authCheck` checks.
  4. `probeHarnessVersion()` (`cli/src/daemon/preflight.ts`) ignored `profile.env` (custom `PATH`/`HOME`).
  5. `eight76 profiles check` did not display warnings (such as missing MCP tools or unknown models) when `result.ok` was true and did not support `--cwd`.
- **Fixed in scope:**
  - Added `checkLocalProfileBeforeLaunch()` in `cli/src/daemon/preflight.ts` validating named profile existence (`profile-not-found`), known harness, valid model token (`invalid-model`), existing custom `HOME` directory (`workspace-missing`), supported access mode (`access-unsupported`), binary availability (respecting `profile.env.PATH`), and `profile.authCheck` (respecting `profile.env`).
  - Wired `checkLocalProfileBeforeLaunch()` BEFORE `delegations.create` in `commandDelegate`, `commandRun` (both regular and `--attach`), and before process spawn in `launchOffline`.
  - Updated `probeHarnessVersion()` to pass `profileEnv` (`PATH` prepended and env merged) and updated `runPreflight()` to validate custom `profile.env.HOME` existence and pass `profile.env` to `probeVersion`.
  - Updated `eight76 profiles check` to print `result.warning` and accept `--cwd <dir>`.

### PROJ-116 — Isolated worktree with dependencies
- **Reproduced:** `LaunchProfileEntry.workspaceStrategy: 'worktree'` existed in `cli/src/daemon/profiles.ts` but was only passed to T3, completely ignored for local process launches; neither `eight76 delegate`, `eight76 run`, nor `delegation.start` could create an isolated local git worktree with dependencies installed and tracked for cleanup.
- **Fixed in scope:**
  - Created `cli/src/daemon/worktree.ts` (`prepareIsolatedWorktree`, `detectWorktreeInstallCommand`):
    - Resolves git top-level root and `HEAD` using non-interactive git env, preserves nested subdirectories relative to repo root, creates `<homeDir>/.876/worktrees/<repo>-<execId>` on branch `eight76/<execId>`.
    - Registers the created worktree in `OwnedWorktrees` (`owned-worktrees.json`, reusing `cli/src/daemon/cleanup.ts`) so daemon cleanup and `eight76 run finalize` safely manage its lifecycle.
    - Detects lockfile (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `bun.lockb`/`bun.lock`, or `package.json` with dependencies) and runs offline-first dependency installation (`pnpm install --frozen-lockfile --prefer-offline`, etc.) with `nonInteractiveGitEnv`.
    - Rolls back the worktree, branch, and ownership entry if dependency installation fails.
  - Added `worktree?: boolean` to `delegation.start` params and `cwd?: string` to `DelegationStartResult` (`sdk/src/agent-daemon/protocol.ts`).
  - Wired `--worktree` on `eight76 delegate`, `eight76 run` (delegated, `--attach`, and offline), and honored `profile.workspaceStrategy === 'worktree'` for local process profiles in `startDelegation()`.
  - Added `skipWorkspaceInstallCheck` to `RunPreflightOptions` so worktree launches validate policy/quota/profile before spending time creating a worktree and installing dependencies.

### PROJ-117 — Non-interactive SSH
- **Reproduced:** `GIT_SSH_COMMAND` and `BatchMode=yes` appeared nowhere in `cli/src` or `sdk/src`. `local-tools-refresh.ts`, `baseline.ts`, `machine.ts`, and `release.ts` omitted both `GIT_TERMINAL_PROMPT=0` and SSH batch options; `remote-job.ts` and `cleanup.ts` set `GIT_TERMINAL_PROMPT=0` only, which SSH ignores on `git@...` remotes. Headless worker subprocesses also inherited no non-interactive SSH defaults.
- **Fixed in scope:**
  - Created `cli/src/daemon/git-env.ts` (`nonInteractiveSshCommand`, `nonInteractiveGitEnv`) setting `GIT_TERMINAL_PROMPT=0`, `GIT_ASKPASS=''` (when unset), `SSH_ASKPASS_REQUIRE=never`, and `GIT_SSH_COMMAND='ssh -o BatchMode=yes -o ConnectTimeout=15'` (preserving any caller-supplied `GIT_SSH_COMMAND` while ensuring `-o BatchMode=yes` is present once).
  - Applied `nonInteractiveGitEnv` across `local-tools-refresh.ts`, `remote-job.ts`, `cleanup.ts`, `baseline.ts`, `machine.ts`, `release.ts`, `preflight.ts` (`runWorkspaceInstall`), `worktree.ts`, and as base env defaults for headless workers in `delegations.ts` and `offline-launch.ts` (overridable via `profile.env`).

### PROJ-118 — Reliable wait
- **Reproduced in daemon/CLI:**
  1. `cli/src/daemon/server.ts` + `engine.ts`: When an `events.next` client disconnected mid-wait, the waiter remained registered in `Engine.waiters`. When a child later finalized, the dead waiter consumed and advanced `this.consumed.set(cursorKey, event.seq)`, then `server.ts` dropped the frame on the destroyed socket — permanently losing the event for the next real waiter.
  2. `cli/src/daemon/commands.ts` (`commandWait --any`): After child 1 finished and was consumed, a subsequent `eight76 wait --any` fell back to `apiTerminal()`, which scanned all `parent.children` without a baseline and immediately returned already-finished child 1 repeatedly instead of waiting for child 2.
  3. `commandWait --any` hung for the full timeout (30 min default) when all API children were already terminal and none were live on the daemon.
  4. `commandWait` slept the full 5s poll slice inside `.catch()` when the daemon was unreachable BEFORE checking `apiTerminal()`, and did not validate invalid `--timeout` values or handle `timeoutMs === 0`.
  5. `terminalLine()` failed to detect ended sessions whose `processStatus` remained live (also fixed under PROJ-107).
  6. `Engine.admitQueued()` had a re-entrancy race (`if (this.busy) return`) where concurrent `launch()` calls could return before newly queued entries were evaluated (exposed by `daemon.integration.test.ts`).
- **Fixed in scope:**
  - Propagated per-connection `AbortSignal` (`DaemonHandlerContext`) from `cli/src/daemon/server.ts` through `cli/src/daemon/index.ts` into `Engine.nextEvent(params, signal?)`. Aborted waiters are immediately removed without advancing `this.consumed`.
  - Handled finalized entries with `seq === null` cleanly in `Engine.nextEvent` and short-circuited `timeoutMs <= 0`.
  - Updated `commandWait`: validates `--timeout`, performs a non-blocking daemon peek (`timeoutMs: 0`) on `--any`, snapshots already-terminal API children into `baselineApiTerminal` so they are never returned repeatedly, exits 2 immediately when all children are already terminal with none live, checks `apiTerminal` immediately on daemon error before sleeping, and executes at least one check even when `timeoutMs === 0`.
  - Serialized `Engine.admitQueued()` with a follow-up rerun flag (`admitRunning` / `admitAgain`) so concurrent calls await completion instead of dropping wakeups.
- **Out-of-scope (`mcp`) observations:** Documented in **Not done** (`mcp/src/delegate-tools.ts`).

### PROJ-160 — Profile with its own HOME (e.g. `agy3` on `foxy-boxy`) has no 876 tools or address
- **Reproduced:**
  1. `cli/src/daemon/delegations.ts` (`startDelegation`) and `cli/src/daemon/run-command.ts` (`runAttached`) injected `PROJECTS_DELEGATION_TOKEN`, `PROJECTS_EXECUTION_ID`, `PROJECTS_RUN_ID`, and `PROJECTS_BRIEF_ID`, but **omitted `PROJECTS_API_URL` and `PROJECTS_ORGANIZATION_ID`** (and `PROJECTS_DAEMON_DIR` when `profile.env.HOME` differed from host home). With a custom `HOME` like `/root/agy3-home`, `876-projects-mcp` could not read `~/.config/876/credentials.json` and failed startup on missing `PROJECTS_ORGANIZATION_ID` or defaulted `PROJECTS_API_URL` to production instead of the host's configured API.
  2. `cli/src/daemon/preflight.ts` only checked Claude's config (`claudeProfileMissingMcp`) and said nothing when no config file existed, completely missing custom-HOME `agy` (`.gemini/config/mcp_config.json`), `codex`, `opencode`, `cursor`, `cline`, etc.
  3. `buildWorkerPreamble()` never included `brief.bodyMarkdown`, so a worker launched without 876 MCP tools could not read its full Brief.
- **Fixed in scope:**
  - Added `baseUrl?: string` on `DelegationApi` (populated from `credentials.baseUrl` in `resolveDelegationApi`).
  - Injected `PROJECTS_API_URL`, `PROJECTS_ORGANIZATION_ID`, `PROJECTS_DELEGATION_TOKEN`, and (when `profile.env.HOME` differs from host home and `PROJECTS_DAEMON_DIR` is unset) `PROJECTS_DAEMON_DIR` in both `startDelegation` and `runAttached` (automatically forwarded to Codex MCP via `forwardCodexMcpEnv`).
  - Added `checkProfileMcpTools(profile, cwd, host)` in `cli/src/daemon/preflight.ts` covering all MCP-capable harnesses via `harnessConfigPaths` + `registrationStatus` (with custom `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and Claude `.mcp.json` support). Always judges profiles with an explicit custom `HOME` even when no config file exists yet, setting `PreflightResult.mcpToolsMissing = true` and emitting a clear warning. Preserved `claudeProfileMissingMcp` for existing contract tests.
  - Updated `buildWorkerPreamble()` (`includeBriefBody?: boolean`), `startDelegation()`, and `runAttached()` to include `brief.bodyMarkdown` inline in the prompt when 876 MCP tools are missing or broken.

---

## Changes

### Modified files
- `sdk/src/agent-daemon/index.ts` — export `./scope.js`.
- `sdk/src/agent-daemon/client.ts` — add `daemonSpawnCommand()`; update `ensureDaemon()` to spawn inside a transient systemd scope on Linux with fallback to direct detached spawn; injectable `scopeSupport`/`spawn` for testing.
- `sdk/src/agent-daemon/client.test.ts` — tests for `daemonSpawnCommand` and `ensureDaemon` systemd scope launch + fallback.
- `sdk/src/agent-daemon/protocol.ts` — add `worktree?: boolean` to `delegation.start` params and `cwd?: string` to `DelegationStartResult`.
- `cli/src/cli.ts` — wire `--worktree` on `eight76 delegate`, run `checkLocalProfileBeforeLaunch()` before `delegations.create`, display warnings and support `--cwd` in `eight76 profiles check`.
- `cli/src/release.ts` — apply `nonInteractiveGitEnv()` to `defaultGit` and `defaultGitBuffer`.
- `cli/src/daemon/api.ts` — add optional `liveSessions?()` on `DaemonApi` (`GET /delivery/agent-sessions?state=live&limit=200`).
- `cli/src/daemon/baseline.ts` — apply `nonInteractiveGitEnv()` to `git()`.
- `cli/src/daemon/cleanup.ts` — apply `nonInteractiveGitEnv()` to `runGit()`.
- `cli/src/daemon/commands.ts` — ignore `SIGHUP` in `daemon run`; prefer installed systemd user service in `daemon start`; export and fix `terminalLine()`; add `WaitDeps`, timeout validation, `--any` baseline/no-live short-circuit, and immediate API fallback on daemon error in `commandWait()`.
- `cli/src/daemon/commands.test.ts` — regression tests for `terminalLine`, `--any` baseline/all-done behavior, unreachable-daemon immediate API check, invalid `--timeout`, and disconnected socket waiter not stealing events.
- `cli/src/daemon/delegate-cli.test.ts` — seed local profile for valid `--profile` test; add tests for pre-create profile refusal and `--worktree` forwarding.
- `cli/src/daemon/delegations.ts` — add `baseUrl` to `DelegationApi`, inline `bodyMarkdown` in `buildWorkerPreamble()` when `includeBriefBody` is true (`TODO(guidance)` marked), pass `PROJECTS_API_URL`/`PROJECTS_ORGANIZATION_ID`/`PROJECTS_DAEMON_DIR` and `nonInteractiveGitEnv`, support `worktree: true` and `profile.workspaceStrategy === 'worktree'`.
- `cli/src/daemon/delegations.test.ts` — add tests for custom-HOME `agy` profile (address, org, token, daemon dir, non-interactive SSH env, missing-MCP detection, inline `bodyMarkdown`) and isolated worktree launch.
- `cli/src/daemon/engine.ts` — add `serverCancellationReason()`, `sessionPollMs`, `watchServerCancel()`, pre-spawn cancellation check in `admitQueued()`, dead-PID and orphaned-server-session recovery (`recoverLostEntry`, `reconcileOrphanedSessions`), outbox `end-session` on null session read, abortable `nextEvent(params, signal?)`, and serialized `admitQueued()`.
- `cli/src/daemon/engine.test.ts` — regression tests for Issue-closure cancellation (without killing normal completion), dead-PID + orphaned-server-session `lost` recovery + `end-session`, and aborted `nextEvent` waiter not advancing cursor.
- `cli/src/daemon/index.ts` — forward `worktree` in `delegation.start` and `context?.signal` in `events.next`.
- `cli/src/daemon/local-tools-refresh.ts` — apply `nonInteractiveGitEnv()` in `execCommandRunner`.
- `cli/src/daemon/machine.ts` — apply `nonInteractiveGitEnv()` in `warmCheckouts`.
- `cli/src/daemon/offline-launch.ts` — run `checkLocalProfileBeforeLaunch()`, apply `nonInteractiveGitEnv()`, and support `--worktree` / `workspaceStrategy: 'worktree'`.
- `cli/src/daemon/preflight.ts` — pass `profileEnv` into `probeHarnessVersion()`, validate custom `profile.env.HOME`, add `skipWorkspaceInstallCheck`, add `checkProfileMcpTools()` and `checkLocalProfileBeforeLaunch()`, apply `nonInteractiveGitEnv()` in `runWorkspaceInstall()`.
- `cli/src/daemon/preflight.test.ts` — tests for custom-HOME `agy` MCP detection (missing vs registered), `probeHarnessVersion` with `profile.env.PATH`, and `checkLocalProfileBeforeLaunch` refusals.
- `cli/src/daemon/processes.ts` — reuse and re-export `detectScopeSupport` / `scopedUnitCommand` from `@876/projects/agent-daemon`.
- `cli/src/daemon/remote-job.ts` — apply `nonInteractiveGitEnv()` in `execGit()`.
- `cli/src/daemon/run-command.ts` — support `--worktree`, validate local profiles before `delegations.create`, inject `PROJECTS_API_URL`/`PROJECTS_ORGANIZATION_ID`/`PROJECTS_DAEMON_DIR` and check MCP tools / inline Brief body in `runAttached()`.
- `cli/src/daemon/run-command.test.ts` — verify `PROJECTS_API_URL`/`PROJECTS_ORGANIZATION_ID` on `--attach`, pre-create refusal for unknown non-attach profile, and `--worktree` forwarding.
- `cli/src/daemon/server.ts` — pass per-socket `AbortSignal` (`DaemonHandlerContext`) to handlers and abort on socket `close`/`error`.
- `cli/src/daemon/service.ts` — enable user lingering (`loginctl enable-linger`) on Linux in `installService()` (best-effort) and default `XDG_RUNTIME_DIR` in `execRunner`.
- `cli/src/daemon/service.test.ts` — verify `loginctl enable-linger` invocation and graceful tolerance when `loginctl` fails.

### Added files
- `sdk/src/agent-daemon/scope.ts` — canonical systemd transient scope detection and command wrapper shared by SDK client and CLI daemon.
- `cli/src/daemon/git-env.ts` — canonical non-interactive git/SSH environment builder (`BatchMode=yes`, `ConnectTimeout=15`, `GIT_TERMINAL_PROMPT=0`, `SSH_ASKPASS_REQUIRE=never`).
- `cli/src/daemon/git-env.test.ts` — unit and real `git fetch` + fake-SSH tests for PROJ-117.
- `cli/src/daemon/worktree.ts` — isolated git worktree creation, lockfile-aware dependency install, `OwnedWorktrees` registration, and failure rollback for PROJ-116.
- `cli/src/daemon/worktree.test.ts` — real git repository tests for worktree isolation, dependency setup, ownership tracking, and rollback on install failure.

---

## How it works now

1. **Daemon survival (PROJ-108):** `eight76 daemon install` enables `loginctl enable-linger` on Linux alongside `Restart=always` and `KillMode=process`. `eight76 daemon start` prefers the installed systemd user unit when available; ad-hoc `ensureDaemon()` wraps daemon startup in `systemd-run [--user] --scope --quiet --collect --unit=eight76-daemon-<id> --` (falling back to detached spawn if `systemd-run` fails), and `eight76 daemon run` ignores `SIGHUP`.
2. **Issue closure & lost-process reconciliation (PROJ-107, PROJ-109):** `Engine` periodically checks connected managed workers and queued entries before spawn against `api.session()`, cancelling them when the server marks them cancelled or auto-ended (e.g. Issue closed) while leaving normal worker completion untouched. On startup and scan, dead PID files unknown to the journal and server-live non-T3 bindings on this `machineId` whose PIDs are gone are recovered and finalized as `lost`, and `end-session` is enqueued even if `api.session()` transiently fails.
3. **Pre-launch profile & tool validation + custom HOME (PROJ-115, PROJ-160):** `eight76 delegate`, `eight76 run` (delegated and `--attach`), and `launchOffline` validate local profiles before creating server Executions. `checkProfileMcpTools()` checks the profile's effective `HOME`/`CLAUDE_CONFIG_DIR`/`CODEX_HOME` across all MCP-capable harnesses. Every worker receives `PROJECTS_API_URL`, `PROJECTS_ORGANIZATION_ID`, `PROJECTS_DELEGATION_TOKEN`, and (for custom `HOME`) `PROJECTS_DAEMON_DIR` regardless of `HOME`; when 876 MCP tools are missing/broken, preflight warns and the launcher appends `brief.bodyMarkdown` to the worker prompt.
4. **Isolated worktrees with dependencies (PROJ-116):** Passing `--worktree` (or setting `workspaceStrategy: 'worktree'` on a local profile) runs policy/quota/profile preflight first, then creates an isolated branch + worktree under `~/.876/worktrees/`, registers it in `owned-worktrees.json`, installs dependencies using the repo's lockfile with `--prefer-offline`, and rolls back cleanly if install fails.
5. **Non-interactive SSH (PROJ-117):** All daemon/CLI git commands and headless worker base environments include `GIT_TERMINAL_PROMPT=0`, `SSH_ASKPASS_REQUIRE=never`, and `GIT_SSH_COMMAND` with `-o BatchMode=yes`, failing fast rather than hanging on interactive SSH prompts.
6. **Reliable wait (PROJ-118):** `server.ts` aborts in-flight `events.next` waiters when a socket disconnects so events are never consumed and lost. `commandWait` treats ended sessions as terminal regardless of stale `processStatus`, excludes baseline already-terminal API children on `--any`, short-circuits when all children are already done with none live, checks the API immediately if the daemon is down, and rejects invalid `--timeout`.

---

## Contracts added or changed

- **SDK (`sdk/src/agent-daemon/protocol.ts`):**
  - `DaemonMethods['delegation.start']['params']`: added optional `worktree?: boolean`.
  - `DelegationStartResult` (ok branch): added optional `cwd?: string` (set when an isolated worktree was provisioned).
- **SDK (`sdk/src/agent-daemon/scope.ts`, `client.ts`):**
  - Exported `ScopeSupport`, `detectScopeSupport`, `scopedUnitCommand`, `daemonSpawnCommand`.
  - Extended `ensureDaemon` options with optional `scopeSupport` and `spawn` (non-breaking).
- **CLI flags:**
  - `eight76 delegate`: added `--worktree`.
  - `eight76 run`: added `--worktree`.
  - `eight76 profiles check`: added optional `--cwd <dir>` and now prints warnings on `OK` profiles.
- **Internal daemon interfaces:**
  - `DaemonApi.liveSessions?(): Promise<AgentSession[] | null>` (`cli/src/daemon/api.ts`).
  - `DelegationApi.baseUrl?: string` (`cli/src/daemon/delegations.ts`).
  - `DaemonHandlerContext { signal: AbortSignal }` optional second param on `DaemonHandlers` (`cli/src/daemon/server.ts`).
  - `PreflightResult.mcpToolsMissing?: boolean` and `RunPreflightOptions.skipWorkspaceInstallCheck?: boolean` (`cli/src/daemon/preflight.ts`).

---

## Decisions taken and deviations

- **Owner search before adding helpers (per `00-shared-rules.md`):**
  - Searched `cli/src` and `sdk/src` for systemd scope helpers: found `detectScopeSupport` / `scopedWorkerCommand` in `cli/src/daemon/processes.ts`. Moved the shared core into `sdk/src/agent-daemon/scope.ts` and re-exported/reused it from `cli/src/daemon/processes.ts` so SDK `ensureDaemon` and CLI worker launching share one owner.
  - Searched `cli/src` and `sdk/src` for `GIT_SSH_COMMAND` / `BatchMode`: 0 matches existed. Added `cli/src/daemon/git-env.ts` as the single shared helper.
  - Searched `cli/src` for worktree ownership and MCP config inspection: reused `OwnedWorktrees` (`cli/src/daemon/cleanup.ts`), `harnessConfigPaths` (`cli/src/harnesses/adapters.ts`), `registrationStatus` (`cli/src/registration.ts`), and `findBinary` (`cli/src/harnesses/shared.ts`).
- **Existing `PREFLIGHT_ERROR_CODES` contract:** Reused existing `'workspace-missing'` (`projects/workspace-missing`) when `profile.env.HOME` points to a non-existent directory instead of adding an undocumented error code, keeping `guidance/errors.md` contract tests green.
- **Agent-facing text `TODO(guidance)`:**
  - `cli/src/daemon/delegations.ts` (`buildWorkerPreamble`, around line 198): added framing line `'Full Brief (included because 876 MCP tools are not configured for this profile):'` before `brief.bodyMarkdown` when `includeBriefBody` is true, marked with `// TODO(guidance): framing line introducing inline Brief body when 876 MCP tools are missing from the profile (PROJ-160).` because the Brief did not specify verbatim framing prose. All other existing `guidance/runtime-text.md §2` lines remain byte-identical when 876 tools are available.

---

## Verification

All scoped test files were run individually with `--maxWorkers=1`. Live daemon start/stop and `pnpm agent-tools:build` were intentionally not run per Brief constraints.

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| SDK daemon client & scope tests | `pnpm --filter @876/projects exec vitest run src/agent-daemon/client.test.ts --maxWorkers=1` | Passed (7/7 tests) | observed |
| Daemon service tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/service.test.ts --maxWorkers=1` | Passed (4/4 tests) | observed |
| Worker scopes tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/processes.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Non-interactive git/SSH tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/git-env.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Isolated worktree tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/worktree.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Claude profile MCP contract tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/claude-profile-mcp.test.ts --maxWorkers=1` | Passed (3/3 tests) | observed |
| Preflight & custom-HOME MCP tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/preflight.test.ts --maxWorkers=1` | Passed (31/31 tests) | observed |
| Daemon commands & wait tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/commands.test.ts --maxWorkers=1` | Passed (14/14 tests) | observed |
| Daemon engine tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/engine.test.ts --maxWorkers=1` | Passed (31/31 tests) | observed |
| Managed delegations tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` | Passed (33/33 tests) | observed |
| Delegate CLI tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/delegate-cli.test.ts --maxWorkers=1` | Passed (10/10 tests) | observed |
| Run CLI & `--attach` tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/run-command.test.ts --maxWorkers=1` | Passed (35/35 tests) | observed |
| Profiles CLI tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/profiles-cli.test.ts --maxWorkers=1` | Passed (8/8 tests) | observed |
| Local tools refresh tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/local-tools-refresh.test.ts --maxWorkers=1` | Passed (6/6 tests) | observed |
| Remote heavy job tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/remote-job.test.ts --maxWorkers=1` | Passed (34/34 tests) | observed |
| Offline launch tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/offline-launch.test.ts --maxWorkers=1` | Passed (4/4 tests) | observed |
| Daemon integration tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/daemon.integration.test.ts --maxWorkers=1` | Passed (12/12 tests) | observed |
| Cleanup service tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/cleanup.test.ts --maxWorkers=1` | Passed (24/24 tests) | observed |
| Baseline git capture tests | `pnpm --filter @876/agent-runtime exec vitest run src/daemon/baseline.test.ts --maxWorkers=1` | Passed (8/8 tests) | observed |
| ESLint (changed SDK files) | `pnpm --filter @876/projects exec eslint src/agent-daemon/scope.ts src/agent-daemon/index.ts src/agent-daemon/client.ts src/agent-daemon/client.test.ts src/agent-daemon/protocol.ts` | Passed (0 errors, 0 warnings) | observed |
| ESLint (changed CLI files) | `pnpm --filter @876/agent-runtime exec eslint <changed cli files>` (plus re-run on `engine.ts`, `commands.ts`, `run-command.test.ts`) | 0 errors/warnings in our changes; 3 pre-existing issues outside our edits (`index.ts:168-169` `prefer-const`, `delegations.ts:82` unused `usageAccountLabel`) | observed |
| Typecheck SDK (`agent-daemon`) | `NODE_OPTIONS=--max-old-space-size=2048 pnpm --filter @876/projects exec tsc --noEmit 2>&1 \| grep -E 'agent-daemon\|Found [0-9]+ error'` | 0 errors in `sdk/src/agent-daemon/**` (default heap without `NODE_OPTIONS` hit OOM exit 134) | observed |
| Typecheck CLI | `pnpm --filter @876/agent-runtime run typecheck` | 0 errors in our changed files; 1 error in untouched `cli/src/daemon/offline-executions.ts:223` (`brief.data.runId` is `string \| null` from concurrent worker edits in `sdk/src/types.ts`) | observed |
| Live daemon restart / `pnpm agent-tools:build` | — | Forbidden by Brief scope rules | not run |

---

## Not done (Out-of-scope causes and proposed changes)

The following root causes live in `apps/api/**` and `mcp/**`, which are outside this Brief's edit scope. They were **not edited** and require follow-up in their owning Briefs/PRs:

### 1. PROJ-107 — API side (`apps/api`)
- **Causes:**
  1. `apps/api/src/modules/issues/issues.service.ts` (`update()`, `archiveIssue()`, `remove()`): Transitioning an Issue to `done`/`canceled`, archiving it, or deleting it does **not** eagerly end live Executions linked to that Issue. Executions only end lazily when `agent-session.repository.ts` `reconcile()` runs, and `reconcile()` is only called from `agent-sessions.list`/`retrieve` (not from `delivery.managed-delegation-service.ts` `listDelegations`).
  2. `apps/api/src/modules/agent-sessions/agent-session.repository.ts:311-314, 384-394`: The `closed` predicate reuses `open`, which restricts to `status: 'running'` AND `run: { ...sessionRun, ...closedIssue }` (`sessionTitle: { not: null }`). This misses: (a) `queued` executions, (b) executions with `sessionTitle: null`, (c) executions whose `assignedIssueId` is the closed Issue while `run.issueId` differs, and (d) it never updates `executionRuntimeBinding.runtimeStatus` to `'cancelled'`, leaving `processStatus` stuck as `'running'`/`'connected'`.
- **Proposed change:**
  - Add a shared helper (e.g. `endLiveExecutionsForIssue(organizationId, issueId, reason, detail)`) invoked from `issues.service.ts` on transitions into `done`/`canceled`, `archiveIssue()`, and `remove()` (before delete).
  - Match all open executions (`status: { in: ['queued', 'running'] }`, `finishedAt: null`) where `assignedIssueId === issueId` OR `run.issueId === issueId` (without requiring `sessionTitle !== null`).
  - Atomically mark matched executions `status: 'canceled'`, `sessionOutcome: 'cancelled'`, `finishedAt: now`, `terminationReason: 'auto-ended: Issue closed'`, and update their `executionRuntimeBinding` to `runtimeStatus: 'cancelled'` (so the daemon's `watchServerCancel` and `terminalLine` immediately terminate and reflect them).
  - Apply the same expanded predicate + binding update in `agent-session.repository.ts` `reconcile()`.

### 2. PROJ-109 — API side (`apps/api`)
- **Causes:**
  1. `apps/api/src/modules/agent-sessions/agent-session.repository.ts:315-358`:
     - `lostBinding` excludes `provider: 'local'` and only matches `heartbeatAt <= lostCutoff` OR (`heartbeatAt: null && pid != null && runtimeUpdatedAt <= lostCutoff`). Bindings with `provider: 'local'` OR bindings with `pid: null, heartbeatAt: null` (e.g. daemon crashed after creating binding before spawning) never expire in `lostBinding` and do not match `stale` (which requires `runtimeBinding: null`), staying open forever when both process and daemon are gone.
     - `stale` skips sub-agents (`parentExecutionId: null`) while their parent is still open, so orphaned child executions with no `runtimeBinding` remain live as long as the parent lives.
  2. `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` (`listDelegations`): Does not run `reconcile()`, so `GET /delivery/delegations` continues reporting stale/lost executions as live if nobody queries `/delivery/agent-sessions`.
- **Proposed change:**
  - In `agent-session.repository.ts` `reconcile()`: include `provider: 'local'` bindings in `lostBinding` when `heartbeatAt <= lostCutoff` or (`heartbeatAt == null && runtimeUpdatedAt <= lostCutoff`) regardless of whether `pid` is null; also expire orphaned `queued`/`running` child executions whose `runtimeBinding` is null and whose `updatedAt`/`startedAt` exceeds a stale cutoff (with no recent activity).
  - Trigger `reconcile()` (throttled per organization) in `listDelegations` and/or a periodic background sweep so executions end even when neither the process nor the daemon returns.

### 3. PROJ-118 — MCP side (`mcp/src/delegate-tools.ts`)
- **Causes:**
  1. `mcp/src/delegate-tools.ts:161-247` (`waitForDelegationTerminal`): A single transient `list()` API error throws out of the wait loop immediately instead of retrying until `timeoutMs`.
  2. `daemonClient` is resolved once before calling `waitForDelegationTerminal`, so if the local daemon restarts mid-wait (or starts after wait begins), the loop never reconnects to the daemon socket.
- **Proposed change:**
  - Wrap `list()` inside the wait loop with transient-error backoff until `timeoutMs` expires, and pass a `getDaemonClient` callback (or reconnect on socket error) so MCP `delegate.wait` survives daemon restarts and transient API blips.

---

## Notes for the orchestrator

1. **Out-of-scope follow-ups:** Schedule the `apps/api` fixes for PROJ-107 and PROJ-109 and the `mcp/src/delegate-tools.ts` resilience fix for PROJ-118 described above.
2. **Guidance review:** Review the single `TODO(guidance)` line in `cli/src/daemon/delegations.ts` (`buildWorkerPreamble`) for the inline Brief body header when 876 MCP tools are missing from a worker profile (PROJ-160).
3. **Concurrent edit note:** Another worker's change to `Brief['runId']` (`string | null` in `sdk/src/types.ts`) currently causes a TS error in untouched `cli/src/daemon/offline-executions.ts:223`; our changed files have 0 TS errors.
4. **Rebuild after merge:** Run `pnpm agent-tools:build` and restart/reinstall the daemon after merging so machines (including `foxy-boxy` with `agy3`) pick up the updated CLI, daemon, and SDK builds.
