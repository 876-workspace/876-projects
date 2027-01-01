# @876/agent-runtime

876-owned agent runtime: harness detection, Projects MCP reconciliation, and
cross-harness delegation launch. Agents never edit harness configuration
directly; they invoke this trusted layer instead.

## CLI

```bash
eight76 connect [--url <origin>] [--device]
eight76 login --org <organizationId> --project <projectKey>
eight76 setup
eight76 doctor
eight76 mcp discover
eight76 mcp sync
eight76 mcp ensure codex
eight76 resume <executionId> [--print]
eight76 t3 connect --url <environment url> --pairing-code <code>
eight76 guidance import-repo --project <id|key> [--repo <path>]
eight76 plans import <folder> --project <id|key> [--issue <key>] [--dry-run]
eight76 plans export <planId> <folder> --project <id|key> [--force]
```

Sign in to Codex separately on every machine with `codex login --device-auth`.
Never copy or synchronize Codex `auth.json` between machines. A shared refresh
token can be revoked when another machine refreshes it.

`connect` is the one-step setup: it discovers the authorization server at
`<origin>/.well-known/oauth-authorization-server` (RFC 8414), signs the user
in with **one browser login** — authorization code + PKCE against a
`127.0.0.1` loopback callback (RFC 8252) — or the RFC 8628 device grant when
the machine is headless (`--device` or no TTY), then configures every
detected harness (non-interactive `setup`) and prints a `doctor` summary.
No platform keys are ever requested; the published skill file
(the agent-connect skill) tells agents to run `npx -y
@876/projects@latest connect` and then `doctor`.

Login saves credentials and an optional default project in `~/.config/876/credentials.json` with mode 0600. It prompts for the default project interactively. Hook auto-start uses explicit PROJECTS_PROJECT_ID or PROJECTS_PROJECT_KEY first, then the saved default. Setup installs MCP entries and session/todo hooks for selected supported harnesses. In Claude Code, Codex, agy and Gemini CLI it also installs `eight76 hook record-check`, which refuses a `projects_write` of a Goal or Issue that lacks what `projects_describe` names as needed. Users must re-run `eight76 setup` after upgrading eight76 to install new hook entries (such as notice injection and context hooks). Hooks start assigned work on the first nonempty todo write in that project, then mirror changes including clears. Connection and prompt events do not create cards; prompts reuse an existing binding and record activity without publishing chat text. Review/trust the new hooks in the harness when required. See the agent guide for the per-harness mappings and platform limits.

The credential file is versioned. Version 1 is the legacy flat platform-key
shape written by `login`; version 2 adds an OAuth `connect` session (per-user
per-device access + refresh tokens) and keeps any legacy fields readable for
pre-2.0 consumers. Hook and MCP credential reads should use
`readConnectAccessToken(homeDir)`, which refreshes the access token on
expiry and persists the rotation (still 0600), and
`createConnectServiceCredential` for token-based Projects clients. The key
flow stays available as a fallback while `connect` server endpoints are not
deployed.

Hooks pick their credential in this order: a delegation token
(`PROJECTS_DELEGATION_TOKEN` with `PROJECTS_API_URL` and
`PROJECTS_ORGANIZATION_ID`), then the legacy platform key, then the `connect`
session. All three build the same hook client (`createHookClient`), which
attaches the per-session `agentSessionId` to each update and end call.

All commands accept `--json` for agent consumption. `discover`/`status`/
`doctor` are read-only. `sync`/`ensure` merge the canonical registration
into each harness's native config, back up before the first write, refuse
unparseable configs, and support `--dry-run` and `--force` (rewrite
mismatched entries).

## Request deadlines

A Projects API request gives up after 15 s. `eight76 run finalize` waits up to
5 minutes and plan import waits according to its size.
`PROJECTS_API_TIMEOUT_MS` sets the ordinary deadline in milliseconds; for the
long operations it can only raise it. Node's `fetch` itself stops waiting at 5
minutes. If finalize loses the server's answer, rerun the same command: it
resumes where it stopped.

## Agent daemon

For automatic software catalog sync in a local tools checkout without
`.876/project.json`, set `EIGHT76_LOCAL_TOOLS_PROJECT` in the daemon's environment
to the destination Project ID or key. This overrides the project in the
manifest. A missing project does not prevent local tool builds.

`eight76 daemon` is an optional local service that notices within seconds when
a registered agent process ends. It never blocks or denies anything: with
`PROJECTS_DAEMON=off`, or when the daemon is not running, hooks and every CLI
command still work.

```bash
eight76 daemon run        # foreground (the service entry point is dist/daemon.js)
eight76 daemon start      # ensure it is running, print the pid
eight76 daemon stop
eight76 daemon restart    # stop, then start the installed build; does nothing when that build does not run
eight76 daemon status [--json]
eight76 daemon install    # systemd user unit, or a launchd agent on macOS
eight76 daemon uninstall
eight76 wait <executionId> | --any [--timeout <ms>] [--json]
eight76 children [--parent <executionId>] [--json]
eight76 cancel <executionId> [--reason <text>]
```

What it does:

- **Watches** processes that harness hooks register (`~/.876/pids/`, scanned
  every 10 s, plus `watch.register` over the socket), polling every 2 s. On the
  first sight of an execution it creates an `observed` runtime binding and sets
  `running`; it heartbeats live processes every 60 s.
- **Runs** managed launches (`launch`): own process group, output in
  `runs/<executionId>.log`, admission on worker slots and `after` dependencies, `maxRuntimeMs`, `cancel`, and a startup window that only
  journals `startup.unconfirmed` (it never kills).
- **Finalizes** every process that ends: waits up to 30 s for a worker report,
  otherwise writes a synthetic recovery report (exit, diff since the baseline,
  scope check against the Brief, redacted output tail), sends the terminal
  runtime update, and ends the session if it is still open.
- **Survives** restarts and an unreachable API: a journal and an outbox with
  retry (1 s to 60 s, dropped after 24 h) live in `~/.876/daemon/`
  (`PROJECTS_DAEMON_DIR` overrides it). A process that ended while the daemon
  was down is finalized as `lost`.

Set `maxWorkers` in `~/.876/machine.json` to a positive integer, for example
`{"maxWorkers":3}`. Preserve any other fields in the file. The daemon reloads
the limit during admission and reports it in `eight76 daemon status`.
Remove `maxWorkers` to restore the machine's default. Lowering the limit lets
running workers finish and queues new launches until a slot is available.
Managed launches from `eight76 run` and `eight76 delegate` share this limit.
To opt in to reading non-token sign-in metadata, set `fleet.readSignInFiles`
to `true` in the same file. Set `fleet.showAccountNames` to `true` as well to
send masked account names to Fleet. Both settings default to false.
For interactive work, the `eight76 run --attach` option starts a tmux session
directly and registers it with the daemon for observation.
Queued launches survive daemon restarts and can start when capacity and their
dependencies allow.

`wait` blocks on the daemon's next terminal event and falls back to polling the
API every 5 s. It prints one line, `<executionId> <status> reason=<endReason|none>
report=<reportId|none>`, and exits 0, or 2 on timeout. The daemon is a separate
bundle (`dist/daemon.js`) so its idle memory stays below 80 MB; hooks start it
with `ensureDaemon` from `@876/projects/agent-daemon`.

## Delegation and installs

### `eight76 delegate`

Delegate a task or Brief to a background worker managed by the 876 daemon. 876 creates or reuses the Brief, runs preflight checks without calling a model, selects a healthy route, launches the worker, and tracks its lifecycle.

```bash
eight76 delegate --task <text>|--brief <id> \
  [--type implementer|researcher|reviewer|verifier|planner|documenter|writer|orchestrator|<custom>] \
  [--harness <harness>] [--model <model>] [--effort <effort>] [--account <account>] \
  [--machine <name|id>] [--dry-run] \
  [--cwd <path>] \
  [--scope <glob>…] [--forbid <glob>…] \
  [--after <id>…] [--max-wait <duration>] \
  [--max-runtime <ms>] \
  [--wait [--timeout <ms>]] \
  [--install | --no-install] \
  [--json]
```

- `--task <text>`: Prompt / task instructions for the worker. Creates a new Brief when `--brief` is omitted.
- `--brief <id>`: Existing Brief ID to (re)attempt.
- `--type`: Agent type. Its definition in `sdk/src/agent-types.ts` decides the instructions, Git rights, package need and parent. Without it the Brief's kind decides; a task is an implementer. `writer` means `documenter`. Custom types come from the `delegation.agentTypes` setting.
- `--harness`, `--model`, `--effort`, `--account`: Direct route and local install override.
- `--access trusted`: Accepted and changes nothing: a launched worker has full access. `--access standard` is refused.
- `--machine`: Start the worker on another machine of the fleet. Its daemon runs the launch there, and your session stays the parent. `--cwd` and `--worktree` then name folders of that machine. The answer is `waiting`, with a `commandId`, when that daemon has not answered in time: the worker may still start, so do not launch it again.
- `--dry-run`: Show the machine, route and admission of a launch, or why it would be refused. Creates nothing.
- `--cwd`: Working directory (defaults to current directory).
- `--scope`, `--forbid`: Allowed and forbidden file paths / globs.
- `--after`: Child task IDs that must finish before this worker starts, on any machine. The launch asks Projects about each one, so a worker that has finished already does not hold it. One that ended failed or does not exist stops the launch.
- `--max-wait`: How long `--after` may take, such as `90s`, `20m` or `2h` (at most 24h, which is also the default). When it runs out the launch is refused and its execution ended.
- `--max-runtime`: Longest runtime in milliseconds, counted from the start. The daemon of the worker's machine stops it then, with the reason `max-runtime`, also after the daemon restarted. Without it a worker has no time limit.
- `--runtime rex|t3`: Launch through Rex (the default) or prepare a T3 thread launch.
- `--wait`: Block until completion or timeout (default 600,000 ms, max 1,800,000 ms).
- `--install`, `--no-install`: Install the project's packages first, with its own package manager, or start without them. Without either, the `delegation.packageInstall` setting decides for types that need packages.
- `--json`: Output structured JSON.

### `eight76 accounts`

Manage host-local accounts and harness installs configured in `~/.876/accounts.json`.

```bash
eight76 accounts list [--json]
eight76 accounts detect [--apply] [--json]
eight76 accounts add <accountKey> --provider <provider> --kind <subscription|api|free>
eight76 accounts map <instanceId> --harness <harness> --account <accountKey> [--config-dir <dir>] [--api-key-env <NAME>] [--env-file <path>] [--usage-source vercel-ai-gateway]
```

- `list`: Show all configured accounts and local harness installs.
- `detect`: Discover local harness installs and accounts on this machine.
- `add`: Register an account entry in `~/.876/accounts.json`.
- `map`: Map a local harness install instance to an account and config directory. Mapping the same install to the same account again keeps every setting you do not pass. `--usage-source vercel-ai-gateway` reads usage from the Vercel AI Gateway with the key named by `--api-key-env`, which `--env-file` can hold.

## Build and install

`eight76`, the hooks and the MCP server run prebuilt bundles; nothing compiles
at runtime. Build both from the repository root with `pnpm agent-tools:build`
(DTS off, bounded heap, `dist/build-info.json` written), and install the
wrappers with `scripts/agent-tools/install.sh`. `eight76 doctor` reports each
bundle's provenance and whether it is `current` or `stale`; non-hook commands
print one stderr warning for a stale CLI build. Hooks never build, never print
build messages and never deny a tool call. See
[../scripts/agent-tools/README.md](../scripts/agent-tools/README.md).

## Delegation architecture

`eight76 delegate` and the `delegate.start` MCP tool build a launch recipe and start the worker in Rex. A launch waits for the workers of `--after`, then issues the worker's credential, writes its settings file and starts. The 876 daemon follows the Rex block, reports its state and files a recovery report when it ends without one. With `--machine` the daemon of that machine builds the recipe and starts the worker there.

The daemon of the worker's machine owns the worker until it ends: it renews the credential in place, stops the worker at its longest runtime and carries out a cancel, also a cancel of a start that still installs packages. What it needs is kept in files with mode 0600 and holds no credential. A machine without a running daemon does neither. When a renewal fails for good, the session says when the access ends.

Related commands:

- `eight76 delegate`: Launch a managed worker.
- `eight76 handoff`: Give Briefs to a cloud agent that cannot run `eight76`, and follow its work.
- `eight76 wait`: Block asynchronously on the next terminal child event.
- `eight76 children`: List child executions and their runtime status.
- `eight76 live [--team] [--project <id>] [--machine <id>] [--harness <name>]`: List running and queued orchestrators with the counts of their agents and todos. `--team` shows everyone's in the Projects you can read.
- `eight76 live <id> [--state <state>]... [--todos]`: The agents of an orchestrator, or the todos of an agent. `--todos` reads the todos of either. Every form of `eight76 live` takes `--limit <n>`, `--after <id>`, `--expand <path>` and `--json`, which prints the list object of the API.
- `eight76 executions show|report <id> [--json]`: One execution, or its last report with checks and changed files.
- `eight76 cancel`: Cancel a managed execution.
- `eight76 daemon`: Manage the background daemon service.
- `eight76 accounts`: Configure host-local accounts and harness installs in `~/.876/accounts.json`.

See Agent delegation architecture for full design and lifecycle rules.

## Local installs (`~/.876/accounts.json`)

Host-local installs configure harness config directories, access permissions, environment overrides, and auth checks for delegated workers in `~/.876/accounts.json` (permissions `0600`). Machines that still have a legacy `~/.876/profiles.json` are migrated automatically when the daemon starts.

```bash
# Detect and list local accounts and installs
eight76 accounts detect --apply
eight76 accounts list [--json]

# Launch with explicit model, effort, harness, or account
eight76 delegate --task "Run tests" --model gpt-6.2-sol --effort medium --harness codex
eight76 delegate --task "Review diff" --model claude-sonnet-5-6 --effort high --account claude2
```

### Preflight checks

Preflight validates prerequisites before launching a delegated worker without invoking paid model APIs:

- Workspace existence and dependency installation (`package.json` with `node_modules`)
- Route health and active suspension status (`route-suspended`)
- Harness binary installation and version compatibility (`harness-unavailable`)
- Model validation against harness listing commands and the AI catalog (`invalid-model`)
- Access mode compatibility (`standard` vs `trusted`) (`access-unsupported`)
- Authentication verification via install `authCheck` commands (`auth-required`)
- Projects MCP server responsiveness (`mcp-unavailable`)

## Library

```ts
import {
  discoverHarnesses,
  hostEnvironmentFromProcess,
} from '@876/agent-runtime'

const detections = await discoverHarnesses(hostEnvironmentFromProcess())
```

`CANONICAL_PROJECTS_MCP` is the 876-owned source of truth for the Projects
MCP registration; adapters translate it into each harness's native format.

## Instruction archive

`eight76 guidance import-repo --project <id|key> [--repo <path>]`

Archives the repository's `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, and `.agents/rules/**` / `.agents/skills/**` markdown files in 876 as project-scope guidance mirrored from git `HEAD`. Mirrored guidance is archived for reference and never delivered to agents. Files containing secrets or exceeding 128 KiB are skipped locally.

## Commit attribution

`eight76 commits record [<sha>] --run <runId>`

Records the files a commit touched, so 876 can show which agent changed them.

## Planning folders

`eight76 plans import <folder> --project <id|key> [--issue <key>] [--dry-run]`
`eight76 plans export <planId> <folder> --project <id|key> [--force]`
`eight76 plans approve <plan> --said "<words>" [--except <number>…] [--project <id|key>]`

`plans approve` records the words with which the person approved a Plan in their
chat with this session. It accepts the agreed Decisions of the Plan, never
merges or deploy. A worker cannot record one, and 876 shows the record as given
in a chat, recorded by that session.

Import a planning folder into 876 as a Plan with phases, Briefs, Decisions, and Execution Reports. Write a Plan and its Briefs, Decisions, and manifest back to a planning folder.

## Supported harnesses

Claude Code, Codex, OpenCode, Cline, Antigravity (`agy`).
Detection combines CLI binary presence with known config paths;
registration checks are name-based and version-tolerant by design.
Antigravity uses the global `~/.gemini/config/mcp_config.json`
(`mcpServers` key, also managed by `agy mcp`).
Setup installs its named `eight76` hook group in `~/.gemini/config/hooks.json`.
SessionStart injects the existing execution ID; PreInvocation and Stop observe
model identity. Antigravity has no documented native todo, child lifecycle,
compaction or conversation-end hook: use `session_update` and `session_end`;
managed delegations (`eight76 delegate`) supply the worker protocol and reconcile
process termination.
`GEMINI.md` remains supported alongside `AGENTS.md`.

```bash
eight76 setup --dry-run
eight76 delegate --task "Implement the assigned issue" \
  --harness agy --model <model> --effort high
```
